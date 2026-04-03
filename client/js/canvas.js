// ── Canvas element, drawing state, undo/redo, placeholder ─────────

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

let tool = 'pen';
let drawing = false;
let lastX = 0, lastY = 0;
let penSize    = 4;
let eraserSize = 20;
let lastStroke = null;

function getBrushSize() {
  return tool === 'eraser' ? eraserSize : penSize;
}
let _canvasHasContent = false;

// ── Undo / Redo history ───────────────────────────────────────────

const HISTORY_MAX = 50;
let _history      = [];
let _historyIndex = -1;

// ── Conversation history ─────────────────────────────────────────

const HISTORY_MAX_PAIRS = 6; // 6 user + 6 assistant = 12 messages max
let conversationHistory = [];

function resetConversationHistory() {
  conversationHistory = [];
}

// ── Canvas placeholder ─────────────────────────────────────────

function drawPlaceholder() {
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  ctx.save();
  ctx.fillStyle = '#CCCCCC';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('Draw anything', cx, cy - 18);
  ctx.font = '16px sans-serif';
  ctx.fillText('Then press Snap to clean it up with AI', cx, cy + 16);
  ctx.restore();
}

function _drawIfEmpty() {
  if (!_canvasHasContent) drawPlaceholder();
}

// ── Canvas resize ──────────────────────────────────────────────

function resizeCanvas() {
  const toolbar         = document.getElementById('toolbar');
  const authNotice      = document.getElementById('auth-notice');
  const feedbackBar     = document.getElementById('feedback-bar');
  const instructionBar  = document.getElementById('instruction-bar');
  const margin  = 12;
  const w = Math.min(window.innerWidth - 32, 1400);
  const h = window.innerHeight - toolbar.offsetHeight - authNotice.offsetHeight - (feedbackBar ? feedbackBar.offsetHeight : 0) - instructionBar.offsetHeight - margin * 2;

  const imageData = _canvasHasContent ? ctx.getImageData(0, 0, canvas.width, canvas.height) : null;
  canvas.width  = w;
  canvas.height = h;
  if (imageData) ctx.putImageData(imageData, 0, 0);

  // History ImageData objects are sized to the old dimensions — reset on resize.
  _history = [];
  _historyIndex = -1;
  _pushHistory();
  _drawIfEmpty();
}

// ── Undo / Redo functions ─────────────────────────────────────────

function _pushHistory() {
  // Discard any redo states ahead of the current position
  _history = _history.slice(0, _historyIndex + 1);
  _history.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
  if (_history.length > HISTORY_MAX) _history.shift();
  else _historyIndex++;
  _updateUndoRedoBtns();
}

function _updateUndoRedoBtns() {
  const u = document.getElementById('undo-btn');
  const r = document.getElementById('redo-btn');
  if (u) u.disabled = _historyIndex <= 0;
  if (r) r.disabled = _historyIndex >= _history.length - 1;
}

function undo() {
  // If an animation is running, cancel it and restore the pre-snap
  // sketch (which is still the current history entry) — don't undo further.
  // _animationInProgress and _cancelAnimation are defined in renderer.js (loaded after canvas.js)
  // but are accessible at call time since all scripts will have loaded by then.
  if (_animationInProgress) {
    _cancelAnimation(true);
    _canvasHasContent = _historyIndex > 0;
    _drawIfEmpty();
    _updateUndoRedoBtns();
    return;
  }
  if (_historyIndex <= 0) return;
  _historyIndex--;
  ctx.putImageData(_history[_historyIndex], 0, 0);
  _canvasHasContent = _historyIndex > 0;
  _drawIfEmpty();
  if (!_canvasHasContent) _stopSnapPulse(); // _stopSnapPulse defined in snap.js
  _updateUndoRedoBtns();
  scheduleSave(); // scheduleSave defined in auth-ui.js
}

function redo() {
  if (_historyIndex >= _history.length - 1) return;
  _historyIndex++;
  ctx.putImageData(_history[_historyIndex], 0, 0);
  _canvasHasContent = true;
  _updateUndoRedoBtns();
  scheduleSave(); // scheduleSave defined in auth-ui.js
}

// ── Drawing tools ──────────────────────────────────────────────

function setTool(t) {
  tool = t;
  document.getElementById('pen-btn').classList.toggle('active', t === 'pen');
  document.getElementById('eraser-btn').classList.toggle('active', t === 'eraser');
  canvas.style.cursor = t === 'eraser' ? 'cell' : 'crosshair';

  const slider = document.getElementById('size-slider');
  if (t === 'eraser') {
    slider.min = 10; slider.max = 80; slider.value = eraserSize;
  } else {
    slider.min = 1;  slider.max = 20; slider.value = penSize;
  }
  document.getElementById('size-display').textContent = slider.value;
}

function updateSize(val) {
  if (tool === 'eraser') eraserSize = +val;
  else penSize = +val;
  document.getElementById('size-display').textContent = val;
}

function clearCanvas(broadcast = true) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  _canvasHasContent = false;
  resetConversationHistory();
  _pushHistory();
  drawPlaceholder();
  _stopSnapPulse(); // _stopSnapPulse defined in snap.js
  if (broadcast && typeof broadcastClear === 'function') broadcastClear();
  scheduleSave();   // scheduleSave defined in auth-ui.js
}

function getPos(e) {
  const rect = canvas.getBoundingClientRect();
  if (e.touches) {
    return { x: e.touches[0].clientX - rect.left, y: e.touches[0].clientY - rect.top };
  }
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function startDraw(e) {
  e.preventDefault();
  drawing = true;
  if (!_canvasHasContent) {
    // Clear placeholder before first stroke
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  _canvasHasContent = true;
  const pos = getPos(e);
  lastX = pos.x;
  lastY = pos.y;
  ctx.beginPath();
  ctx.arc(lastX, lastY, getBrushSize() / 2, 0, Math.PI * 2);
  ctx.fillStyle = tool === 'eraser' ? '#fff' : '#000';
  ctx.fill();
  // Broadcast the initial dot (same start/end position signals a dot to the receiver)
  if (typeof broadcastStroke === 'function') {
    broadcastStroke({ x1: lastX, y1: lastY, x2: lastX, y2: lastY, size: getBrushSize(), tool, isDot: true });
  }
}

function draw(e) {
  e.preventDefault();
  if (!drawing) return;
  const pos = getPos(e);
  ctx.beginPath();
  ctx.moveTo(lastX, lastY);
  ctx.lineTo(pos.x, pos.y);
  ctx.strokeStyle = tool === 'eraser' ? '#fff' : '#000';
  ctx.lineWidth = getBrushSize();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
  lastStroke = { x1: lastX, y1: lastY, x2: pos.x, y2: pos.y, size: getBrushSize(), tool };
  // Broadcast every segment so viewers see a smooth stroke, not just the final dot
  if (typeof broadcastStroke === 'function') broadcastStroke(lastStroke);
  lastX = pos.x;
  lastY = pos.y;
}

function stopDraw() {
  if (drawing) _pushHistory();
  drawing = false;
  if (_canvasHasContent) _scheduleSnapPulse(); // _scheduleSnapPulse defined in snap.js
  scheduleSave(); // scheduleSave defined in auth-ui.js
}

// ── Canvas event listeners ─────────────────────────────────────

canvas.addEventListener('mousedown', startDraw);
canvas.addEventListener('mousemove', draw);
canvas.addEventListener('mouseup', stopDraw);
canvas.addEventListener('mouseleave', stopDraw);
canvas.addEventListener('touchstart', startDraw, { passive: false });
canvas.addEventListener('touchmove',  draw,      { passive: false });
canvas.addEventListener('touchend',   stopDraw);

window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// ── Remote stroke (collaboration) ────────────────────────────────

function drawRemoteStroke(stroke) {
  // Clear placeholder on first remote stroke
  if (!_canvasHasContent) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    _canvasHasContent = true;
  }
  // stroke: { x1, y1, x2, y2, size, tool, isDot? }
  if (stroke.isDot) {
    ctx.beginPath();
    ctx.arc(stroke.x1, stroke.y1, stroke.size / 2, 0, Math.PI * 2);
    ctx.fillStyle = stroke.tool === 'eraser' ? '#fff' : '#000';
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(stroke.x1, stroke.y1);
    ctx.lineTo(stroke.x2, stroke.y2);
    ctx.strokeStyle = stroke.tool === 'eraser' ? '#fff' : '#000';
    ctx.lineWidth   = stroke.size;
    ctx.lineCap     = 'round';
    ctx.lineJoin    = 'round';
    ctx.stroke();
  }
}
