require('dotenv').config();
const express   = require('express');
const http      = require('http');
const { Server } = require('socket.io');
const path      = require('path');

const snapRoute   = require('./routes/snap');
const healthRoute = require('./routes/health');
const { admin }   = require('./middleware/auth');

const app    = express();
const server = http.createServer(app);
const io     = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});

const PORT = process.env.PORT || 3000;

// ── Middleware ────────────────────────────────────────────────────

app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, '../client')));

// ── Routes ────────────────────────────────────────────────────────

app.use('/api/snap', snapRoute);
app.use('/health',   healthRoute);

// Serve whiteboard.html for all unmatched GET routes (SPA fallback)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../client/whiteboard.html'));
});

// ── In-memory room state ──────────────────────────────────────────
const _rooms = {}; // { roomCode: { ownerId, participants: { uid: { role, socketId, displayName } } } }

io.on('connection', (socket) => {
  console.log('[Socket.io] Client connected:', socket.id);

  socket.on('authenticate', async ({ token, roomCode, action }) => {
    try {
      let uid, displayName, photoURL;

      // Verify Firebase token if Admin SDK is available
      if (admin.apps.length && token) {
        const decoded   = await admin.auth().verifyIdToken(token);
        uid             = decoded.uid;
        displayName     = decoded.name || decoded.email || 'User';
        photoURL        = decoded.picture || null;
      } else {
        // Fallback: use provided displayName or generate anonymous ID
        uid         = 'anon-' + socket.id;
        displayName = 'User';
        photoURL    = null;
      }

      socket.userId      = uid;
      socket.displayName = displayName;
      socket.photoURL    = photoURL;
      socket.roomCode    = roomCode;

      if (action === 'create') {
        socket.join(roomCode);
        _rooms[roomCode] = {
          ownerId: uid,
          participants: {
            [uid]: { role: 'owner', socketId: socket.id, displayName, photoURL, online: true },
          },
        };
        socket.emit('room-created', { roomCode });
        console.log('[Socket.io] Room created:', roomCode, 'by', uid);

      } else if (action === 'join') {
        const room = io.sockets.adapter.rooms.get(roomCode);
        if (!room) {
          socket.emit('room-error', { message: 'Room not found' });
          return;
        }
        socket.join(roomCode);

        // Default role is 'read'; owner can upgrade to 'write'
        if (!_rooms[roomCode]) {
          _rooms[roomCode] = { ownerId: '', participants: {} };
        }
        _rooms[roomCode].participants[uid] = {
          role: 'read',
          socketId: socket.id,
          displayName,
          photoURL,
          online: true,
        };

        const participants = _rooms[roomCode].participants;
        const viewerCount  = Object.keys(participants).length;

        socket.emit('room-joined', { roomCode, viewerCount, participants });
        socket.to(roomCode).emit('participant-joined', { uid, displayName, photoURL, role: 'read', viewerCount });
        console.log('[Socket.io] Client joined room:', roomCode, '— uid:', uid);
      }

    } catch (err) {
      console.error('[Socket.io] Authentication failed:', err.message);
      socket.emit('auth-error', { message: 'Authentication failed' });
    }
  });

  // Legacy create/join-room support (no auth token) — kept for backwards compat
  socket.on('create-room', (roomCode) => {
    socket.join(roomCode);
    socket.roomCode = roomCode;
    socket.userId   = socket.userId || 'anon-' + socket.id;
    if (!_rooms[roomCode]) {
      _rooms[roomCode] = {
        ownerId: socket.userId,
        participants: { [socket.userId]: { role: 'owner', socketId: socket.id, displayName: 'Host', online: true } },
      };
    }
    socket.emit('room-created', { roomCode });
    console.log('[Socket.io] Room created (legacy):', roomCode);
  });

  socket.on('join-room', (roomCode) => {
    const room = io.sockets.adapter.rooms.get(roomCode);
    if (!room) { socket.emit('room-error', { message: 'Room not found' }); return; }
    socket.join(roomCode);
    socket.roomCode = roomCode;
    socket.userId   = socket.userId || 'anon-' + socket.id;
    if (!_rooms[roomCode]) _rooms[roomCode] = { ownerId: '', participants: {} };
    _rooms[roomCode].participants[socket.userId] = { role: 'read', socketId: socket.id, online: true };
    const viewerCount = Object.keys(_rooms[roomCode].participants).length;
    io.to(roomCode).emit('viewer-joined', { viewerCount });
    socket.emit('room-joined', { roomCode, viewerCount, participants: _rooms[roomCode].participants });
    console.log('[Socket.io] Client joined room (legacy):', roomCode, '— viewers:', viewerCount);
  });

  socket.on('stroke', ({ roomCode, stroke }) => {
    const room = _rooms[roomCode];
    const uid  = socket.userId;
    if (!room) return;
    const p = room.participants[uid];
    if (!p || (p.role !== 'write' && p.role !== 'owner')) return;
    socket.to(roomCode).emit('remote-stroke', stroke);
  });

  socket.on('snap-result', ({ roomCode, svgString }) => {
    const room = _rooms[roomCode];
    const uid  = socket.userId;
    if (!room) return;
    const p = room.participants[uid];
    if (!p || (p.role !== 'write' && p.role !== 'owner')) return;
    socket.to(roomCode).emit('remote-snap', { svgString });
  });

  socket.on('canvas-cleared', ({ roomCode }) => {
    socket.to(roomCode).emit('remote-clear');
  });

  socket.on('grant-write', ({ roomCode }) => {
    const room = _rooms[roomCode];
    if (!room || room.ownerId !== socket.userId) return;
    // Grant write to all non-owner participants
    Object.entries(room.participants).forEach(([uid, p]) => {
      if (p.role !== 'owner') {
        p.role = 'write';
      }
    });
    socket.to(roomCode).emit('write-granted');
    io.to(roomCode).emit('permission-updated', { role: 'write', all: true });
  });

  socket.on('revoke-write', ({ roomCode }) => {
    const room = _rooms[roomCode];
    if (!room || room.ownerId !== socket.userId) return;
    Object.entries(room.participants).forEach(([uid, p]) => {
      if (p.role !== 'owner') p.role = 'read';
    });
    socket.to(roomCode).emit('write-revoked');
    io.to(roomCode).emit('permission-updated', { role: 'read', all: true });
  });

  socket.on('grant-permission', ({ roomCode, targetUid, role }) => {
    const room = _rooms[roomCode];
    if (!room || room.ownerId !== socket.userId) return;
    if (room.participants[targetUid]) {
      room.participants[targetUid].role = role;
    }
    io.to(roomCode).emit('permission-updated', { targetUid, role });
  });

  socket.on('revoke-access', ({ roomCode, targetUid }) => {
    const room = _rooms[roomCode];
    if (!room || room.ownerId !== socket.userId) return;
    // Find and kick the target socket
    const targetSocket = [...io.sockets.sockets.values()].find(s => s.userId === targetUid);
    if (targetSocket) {
      targetSocket.emit('access-revoked');
      targetSocket.leave(roomCode);
    }
    delete room.participants[targetUid];
    io.to(roomCode).emit('participant-left', { uid: targetUid });
  });

  socket.on('disconnect', () => {
    console.log('[Socket.io] Client disconnected:', socket.id);
    const roomCode = socket.roomCode;
    if (roomCode && _rooms[roomCode]) {
      const room = _rooms[roomCode];
      if (socket.userId && room.participants[socket.userId]) {
        room.participants[socket.userId].online = false;
      }
      const viewerCount = Object.keys(room.participants).length;
      io.to(roomCode).emit('viewer-count', { viewerCount });
    }
  });
});

// ── Start ─────────────────────────────────────────────────────────

server.listen(PORT, () => {
  console.log(`[Server] Smart Whiteboard running on http://localhost:${PORT}`);
});
