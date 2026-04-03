// collaboration.js — Socket.io room management and real-time sync.
// Loaded after socket.io client library. All collaboration is opt-in;
// single-user mode is completely unaffected when no room is active.

let _socket       = null;
let _roomCode     = null;
let _isPresenter  = false;
let isViewer      = false;   // read by canvas.js to block drawing

// ── Connection ────────────────────────────────────────────────────

function collab_connect() {
  if (_socket) return;
  _socket = io();

  _socket.on('room-created', ({ roomCode }) => {
    _roomCode    = roomCode;
    _isPresenter = true;
    _updateCollabUI();
    _showRoomCode(roomCode);
  });

  _socket.on('room-joined', ({ roomCode, viewerCount }) => {
    _roomCode    = roomCode;
    _isPresenter = false;
    isViewer     = true;
    _applyViewerMode();
    _updateCollabUI();
    _setParticipantCount(viewerCount);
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
}

// ── Room actions ──────────────────────────────────────────────────

function createRoom() {
  collab_connect();
  const code = 'WB-' + Math.floor(1000 + Math.random() * 9000);
  _socket.emit('create-room', code);
}

function joinRoom(roomCode) {
  if (!roomCode || !roomCode.trim()) return;
  collab_connect();
  _socket.emit('join-room', roomCode.trim().toUpperCase());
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

  // Replace the Collaborate toolbar button with a Leave session button
  const collabBtn = document.getElementById('collab-btn');
  if (collabBtn) {
    collabBtn.textContent = 'Leave session';
    collabBtn.style.borderColor = '#e55';
    collabBtn.style.color = '#e55';
    collabBtn.onclick = collab_leave;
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
  if (el) el.textContent = `👥 ${count} connected`;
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
  if (!panel) return;
  const isOpen = panel.style.display !== 'none';
  panel.style.display = isOpen ? 'none' : 'block';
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

function collab_leave() {
  location.reload();
}
