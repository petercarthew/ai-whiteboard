// collaboration.js — Socket.io room management and real-time sync.
// Loaded after socket.io client library. All collaboration is opt-in;
// single-user mode is completely unaffected when no room is active.

let _socket           = null;
let _roomCode         = null;
let _isPresenter      = false;
let isViewer          = false;   // read by canvas.js to block drawing
let _writeAccessOn    = false;   // presenter's toggle state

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

  _socket.on('write-granted', () => {
    isViewer = false;
    const canvas = document.getElementById('canvas');
    if (canvas) canvas.style.pointerEvents = 'auto';
    const penBtn = document.getElementById('pen-btn');
    if (penBtn) { penBtn.disabled = false; penBtn.style.opacity = ''; }
    const eraserBtn = document.getElementById('eraser-btn');
    if (eraserBtn) { eraserBtn.disabled = false; eraserBtn.style.opacity = ''; }
    const banner = document.getElementById('collab-viewer-banner');
    if (banner) {
      const span = banner.querySelector('span');
      if (span) span.textContent = '✏️ Drawing enabled — you can draw on the board';
    }
  });

  _socket.on('write-revoked', () => {
    isViewer = true;
    const canvas = document.getElementById('canvas');
    if (canvas) canvas.style.pointerEvents = 'none';
    const penBtn = document.getElementById('pen-btn');
    if (penBtn) { penBtn.disabled = true; penBtn.style.opacity = '0.35'; }
    const eraserBtn = document.getElementById('eraser-btn');
    if (eraserBtn) { eraserBtn.disabled = true; eraserBtn.style.opacity = '0.35'; }
    const banner = document.getElementById('collab-viewer-banner');
    if (banner) {
      const span = banner.querySelector('span');
      if (span) span.textContent = '👁 Viewing — you are in read-only mode';
    }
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

function collab_leave() {
  location.reload();
}
