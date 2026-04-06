// collaboration.js — Socket.io room management and real-time sync.
// Loaded after socket.io client library. All collaboration is opt-in;
// single-user mode is completely unaffected when no room is active.

let _socket           = null;
let _roomCode         = null;
let _isPresenter      = false;
let isViewer          = false;   // read by canvas.js to block drawing
let _writeAccessOn    = false;   // presenter's toggle state
let _isWriteGranted   = false;

// ── Connection ────────────────────────────────────────────────────

function collab_connect() {
  if (_socket) return;
  _socket = io();

  _socket.on('room-created', ({ roomCode }) => {
    _roomCode    = roomCode;
    _isPresenter = true;
    _updateCollabUI();
    _showRoomCode(roomCode);
    _saveActiveRoom(roomCode, 'owner');
    _addParticipantToPanel({
      uid: _socket.userId || 'you',
      displayName: (firebase.auth().currentUser && firebase.auth().currentUser.displayName) || 'You',
      role: 'owner',
    });
  });

  _socket.on('room-joined', ({ roomCode, viewerCount, participants }) => {
    _roomCode    = roomCode;
    _isPresenter = false;
    isViewer     = true;
    _applyViewerMode();
    _updateCollabUI();
    _setParticipantCount(viewerCount);
    _saveActiveRoom(roomCode, 'read');
    if (participants) {
      Object.entries(participants).forEach(([uid, p]) => {
        _addParticipantToPanel({ uid, displayName: p.displayName || 'User', photoURL: p.photoURL, role: p.role });
      });
    }
  });

  _socket.on('room-error', ({ message }) => {
    const el = document.getElementById('collab-join-error');
    if (el) { el.textContent = message; el.style.display = 'block'; }
  });

  _socket.on('viewer-joined', ({ viewerCount }) => {
    _setParticipantCount(viewerCount);
  });

  _socket.on('viewer-count', ({ viewerCount }) => {
    _setParticipantCount(viewerCount);
  });

  _socket.on('remote-stroke', (stroke) => {
    if (typeof drawRemoteStroke === 'function') drawRemoteStroke(stroke);
  });

  _socket.on('remote-snap', ({ svgString }) => {
    if (typeof renderSVGToCanvas === 'function') renderSVGToCanvas(svgString);
  });

  _socket.on('remote-clear', () => {
    if (typeof clearCanvas === 'function') clearCanvas(false);
  });

  _socket.on('write-granted', () => {
    isViewer = false;
    const canvas = document.getElementById('canvas');
    if (canvas) canvas.style.pointerEvents = 'auto';
    const eraserBtn = document.getElementById('eraser-btn');
    if (eraserBtn) { eraserBtn.disabled = false; eraserBtn.style.opacity = ''; }
    if (typeof setTool === 'function') setTool('pen');
    const banner = document.getElementById('collab-viewer-banner');
    if (banner) {
      const span = banner.querySelector('span');
      if (span) span.textContent = '\u270F\uFE0F Drawing enabled \u2014 you can draw on the board';
    }
  });

  _socket.on('write-revoked', () => {
    isViewer = true;
    const canvas = document.getElementById('canvas');
    if (canvas) canvas.style.pointerEvents = 'none';
    const eraserBtn = document.getElementById('eraser-btn');
    if (eraserBtn) { eraserBtn.disabled = true; eraserBtn.style.opacity = '0.35'; }
    const banner = document.getElementById('collab-viewer-banner');
    if (banner) {
      const span = banner.querySelector('span');
      if (span) span.textContent = '\uD83D\uDC41 Viewing \u2014 you are in read-only mode';
    }
  });

  _socket.on('participant-joined', ({ uid, displayName, photoURL, role, viewerCount }) => {
    _setParticipantCount(viewerCount);
    _addParticipantToPanel({ uid, displayName, photoURL, role });
  });

  _socket.on('permission-updated', ({ targetUid, role, all }) => {
    if (all || targetUid === _socket.userId) {
      if (role === 'write') {
        // This is handled by write-granted
      }
    }
    _refreshParticipantRoles({ targetUid, role, all });
  });

  _socket.on('access-revoked', () => {
    alert('You have been removed from this session.');
    collab_leave();
  });

  _socket.on('auth-error', ({ message }) => {
    console.error('[Collab] Auth error:', message);
  });
}

// ── Room actions ──────────────────────────────────────────────────

function createRoom() {
  collab_connect();
  const code = 'WB-' + Math.floor(1000 + Math.random() * 9000);
  const user = firebase.auth().currentUser;
  if (user && !user.isAnonymous) {
    user.getIdToken().then(token => {
      _socket.emit('authenticate', { token, roomCode: code, action: 'create' });
    });
  } else {
    _socket.emit('create-room', code);
  }
}

function joinRoom(roomCode) {
  if (!roomCode || !roomCode.trim()) return;
  collab_connect();
  const code = roomCode.trim().toUpperCase();
  const user = firebase.auth().currentUser;
  if (user && !user.isAnonymous) {
    user.getIdToken().then(token => {
      _socket.emit('authenticate', { token, roomCode: code, action: 'join' });
    });
  } else {
    _socket.emit('join-room', code);
  }
}

// ── Broadcasting (presenter only) ─────────────────────────────────

function broadcastStroke(stroke) {
  if (!_socket || !_roomCode || isViewer) return;
  _socket.emit('stroke', { roomCode: _roomCode, stroke });
}

function broadcastSnapResult(svgString) {
  if (!_socket || !_roomCode || isViewer) return;
  _socket.emit('snap-result', { roomCode: _roomCode, svgString });
}

function broadcastClear() {
  if (!_socket || !_roomCode || isViewer) return;
  _socket.emit('canvas-cleared', { roomCode: _roomCode });
}

// ── Viewer mode ───────────────────────────────────────────────────

function _applyViewerMode() {
  // Disable canvas pointer events
  const canvas = document.getElementById('canvas');
  if (canvas) canvas.style.pointerEvents = 'none';

  // Hide/disable presenter-only toolbar elements
  ['snap-btn', 'eraser-btn', 'undo-btn'].forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.disabled = true; el.style.opacity = '0.35'; }
  });

  // Hide instruction bar
  const instructionBar = document.getElementById('instruction-bar');
  if (instructionBar) instructionBar.style.display = 'none';

  // Show viewer banner
  const banner = document.getElementById('collab-viewer-banner');
  if (banner) { banner.style.display = 'flex'; }
}

// ── Participant panel ─────────────────────────────────────────────

function _addParticipantToPanel(p) {
  const container = document.getElementById('collab-participants-list');
  if (!container) return;
  container.style.display = '';
  const safeId   = (p.uid || '').replace(/[^a-zA-Z0-9]/g, '_');
  const existing = document.getElementById('collab-participant-' + safeId);
  const initial  = (p.displayName || 'U')[0].toUpperCase();
  const roleText = p.role === 'owner' ? 'Owner' : (p.role === 'write' ? 'Can edit' : 'View only');
  const html = `
    <div class="collab-participant" id="collab-participant-${safeId}">
      <span class="collab-p-avatar">${initial}</span>
      <span class="collab-p-name">${escapeHtml(p.displayName || 'User')}</span>
      <span class="collab-p-role collab-role-${p.role}">${roleText}</span>
    </div>`;
  if (existing) existing.outerHTML = html;
  else container.insertAdjacentHTML('beforeend', html);
}

function _refreshParticipantRoles({ targetUid, role, all }) {
  if (all) {
    document.querySelectorAll('.collab-participant .collab-p-role').forEach(el => {
      if (!el.classList.contains('collab-role-owner')) {
        const roleText = role === 'write' ? 'Can edit' : 'View only';
        el.textContent = roleText;
        el.className = 'collab-p-role collab-role-' + role;
      }
    });
  } else if (targetUid) {
    const safeId = targetUid.replace(/[^a-zA-Z0-9]/g, '_');
    const el = document.querySelector('#collab-participant-' + safeId + ' .collab-p-role');
    if (el && !el.classList.contains('collab-role-owner')) {
      const roleText = role === 'write' ? 'Can edit' : 'View only';
      el.textContent = roleText;
      el.className = 'collab-p-role collab-role-' + role;
    }
  }
}

// ── UI helpers ────────────────────────────────────────────────────

function _showRoomCode(code) {
  const display = document.getElementById('collab-room-code-display');
  const input   = document.getElementById('collab-room-code-input');
  const section = document.getElementById('collab-active-section');
  const create  = document.getElementById('collab-create-section');
  if (display) display.textContent = code;
  if (input)   input.value = code;
  if (section) section.style.display = 'block';
  if (create)  create.style.display  = 'none';
}

function _setParticipantCount(count) {
  const el = document.getElementById('collab-participant-count');
  if (el) el.textContent = '\uD83D\uDC65 ' + count + ' connected';
}

function _updateCollabUI() {
  const panel = document.getElementById('collab-panel');
  if (!panel) return;
  // Collapse the panel options once in a session
  const options = document.getElementById('collab-options');
  if (options) options.style.display = 'none';
}

function toggleCollabPanel() {
  const panel = document.getElementById('collab-panel');
  const btn   = document.getElementById('collab-btn');
  if (!panel) return;
  const isOpen = panel.style.display !== 'none';
  if (isOpen) {
    panel.style.display = 'none';
  } else {
    const rect = btn.getBoundingClientRect();
    panel.style.top  = (rect.bottom + 8) + 'px';
    panel.style.left = Math.min(rect.left, window.innerWidth - 360) + 'px';
    panel.style.display = 'block';
  }
}

function collab_copyCode() {
  const code = document.getElementById('collab-room-code-display');
  if (!code) return;
  navigator.clipboard.writeText(code.textContent).then(() => {
    const btn = document.getElementById('collab-copy-btn');
    if (btn) { btn.textContent = 'Copied!'; setTimeout(() => btn.textContent = 'Copy code', 1500); }
  });
}

function collab_joinSubmit() {
  const input = document.getElementById('collab-join-input');
  if (input) joinRoom(input.value);
}

function collab_toggleWriteAccess() {
  if (!_socket || !_roomCode || !_isPresenter) return;
  _writeAccessOn = !_writeAccessOn;
  const btn = document.getElementById('collab-write-btn');
  if (_writeAccessOn) {
    _socket.emit('grant-write', { roomCode: _roomCode });
    if (btn) { btn.textContent = 'Revoke drawing'; btn.style.borderColor = '#e55'; btn.style.color = '#e55'; }
  } else {
    _socket.emit('revoke-write', { roomCode: _roomCode });
    if (btn) { btn.textContent = 'Allow drawing'; btn.style.borderColor = '#10b981'; btn.style.color = '#10b981'; }
  }
}

// ── Active room persistence ───────────────────────────────────────

function _saveActiveRoom(roomCode, role) {
  const user = firebase.auth().currentUser;
  if (!user || user.isAnonymous || !_db) return;
  _db.collection('users').doc(user.uid).set(
    { preferences: { activeRoomCode: roomCode, activeRoomRole: role } },
    { merge: true }
  ).catch(() => {});
}

function collab_leave() {
  const user = firebase.auth().currentUser;
  if (user && !user.isAnonymous && _db) {
    _db.collection('users').doc(user.uid).set(
      { preferences: { activeRoomCode: null, activeRoomRole: null } },
      { merge: true }
    ).catch(() => {});
  }
  location.reload();
}
