require('dotenv').config();
const express   = require('express');
const http      = require('http');
const { Server } = require('socket.io');
const path      = require('path');

const snapRoute   = require('./routes/snap');
const healthRoute = require('./routes/health');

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

// ── Socket.io rooms ───────────────────────────────────────────────

io.on('connection', (socket) => {
  console.log('[Socket.io] Client connected:', socket.id);

  socket.on('create-room', (roomCode) => {
    socket.join(roomCode);
    socket.emit('room-created', { roomCode });
    console.log('[Socket.io] Room created:', roomCode);
  });

  socket.on('join-room', (roomCode) => {
    const room = io.sockets.adapter.rooms.get(roomCode);
    if (!room) {
      socket.emit('room-error', { message: 'Room not found' });
      return;
    }
    socket.join(roomCode);
    const viewerCount = room.size;
    io.to(roomCode).emit('viewer-joined', { viewerCount });
    socket.emit('room-joined', { roomCode, viewerCount });
    console.log('[Socket.io] Client joined room:', roomCode, '— viewers:', viewerCount);
  });

  socket.on('stroke', ({ roomCode, stroke }) => {
    socket.to(roomCode).emit('remote-stroke', stroke);
  });

  socket.on('snap-result', ({ roomCode, svgString }) => {
    socket.to(roomCode).emit('remote-snap', { svgString });
  });

  socket.on('canvas-cleared', ({ roomCode }) => {
    socket.to(roomCode).emit('remote-clear');
  });

  socket.on('grant-write', ({ roomCode }) => {
    socket.to(roomCode).emit('write-granted');
  });

  socket.on('revoke-write', ({ roomCode }) => {
    socket.to(roomCode).emit('write-revoked');
  });

  socket.on('disconnect', () => {
    console.log('[Socket.io] Client disconnected:', socket.id);
    socket.rooms.forEach((roomCode) => {
      if (roomCode !== socket.id) {
        const room = io.sockets.adapter.rooms.get(roomCode);
        const viewerCount = room ? room.size : 0;
        io.to(roomCode).emit('viewer-count', { viewerCount });
      }
    });
  });
});

// ── Start ─────────────────────────────────────────────────────────

server.listen(PORT, () => {
  console.log(`[Server] Smart Whiteboard running on http://localhost:${PORT}`);
});
