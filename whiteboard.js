const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

let tool = 'pen';
let drawing = false;
let lastX = 0, lastY = 0;
let penSize    = 4;
let eraserSize = 20;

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

// ── Snap presets ────────────────────────────────────────────────

const SNAP_PRESETS = [
  {
    id: 'general',
    label: 'General',
    description: 'No subject bias — clean, professional SVG from any sketch.',
    promptAddition: '',
  },
  {
    id: 'mathematics',
    label: 'Mathematics',
    description: 'Geometric shapes, labelled axes, function graphs, and mathematical notation.',
    promptAddition: 'This sketch is mathematical. Prioritise: precisely straight lines and exact geometric shapes, coordinate axes with labels, function curves, mathematical symbols (∑ ∫ √ ∈ ≤ ≥ ∞ θ π), fractions rendered with a horizontal bar, and neatly formatted equations.',
  },
  {
    id: 'chemistry',
    label: 'Chemistry',
    description: 'Molecular structures, reaction arrows, benzene rings, and chemical equations.',
    promptAddition: 'This sketch is chemical. Prioritise: bond lines at correct angles (120° for sp2 carbons), benzene rings with alternating bonds or a central circle, reaction arrows (single, double-headed, curved), element symbols with subscript/superscript numbers, and wedge/dash bonds for stereochemistry where present.',
  },
  {
    id: 'physics',
    label: 'Physics',
    description: 'Force diagrams, vectors, circuit schematics, and ray diagrams.',
    promptAddition: 'This sketch is from physics. Prioritise: labelled force and velocity vectors with clean arrowheads, standard circuit schematic symbols (resistors, capacitors, batteries, switches, bulbs), ray lines with directional arrows, free-body diagrams, and measurement annotations with units.',
  },
  {
    id: 'biology',
    label: 'Biology',
    description: 'Cell diagrams, anatomical sketches, and biological process flows.',
    promptAddition: 'This sketch is biological. Prioritise: smooth organic curves for cell membranes and tissue boundaries, labelled organelles and anatomical structures with leader lines, flow diagrams for biological processes (e.g. cell cycle, photosynthesis), and readable label text visually separated from the structures they name.',
  },
  {
    id: 'cs',
    label: 'Computer Science',
    description: 'Flowcharts, UML diagrams, binary trees, network diagrams, and pseudocode.',
    promptAddition: 'This sketch is from computer science. Prioritise: standard flowchart shapes (rectangles for processes, diamonds for decisions, rounded rectangles for start/end), UML class and sequence diagram conventions, tree structures with clearly connected nodes, network topology with labelled nodes and edges, and monospace-style boxes for pseudocode or code snippets.',
  },
  {
    id: 'custom',
    label: 'Custom',
    description: 'Write your own prompt addition to guide Claude.',
    promptAddition: null,
  },
];

const _PRESET_KEY      = 'wbSnapPresetId';
const _CUSTOM_TEXT_KEY = 'wbCustomPromptText';

let _activePresetId = localStorage.getItem(_PRESET_KEY) || 'general';

function getActivePreset() {
  return SNAP_PRESETS.find(p => p.id === _activePresetId) ?? SNAP_PRESETS[0];
}

function getSnapPromptAddition() {
  const preset = getActivePreset();
  if (preset.id === 'custom') return (localStorage.getItem(_CUSTOM_TEXT_KEY) || '').trim();
  return preset.promptAddition;
}

function updateModeLabel() {
  const el = document.getElementById('mode-label');
  if (el) el.textContent = 'Mode: ' + getActivePreset().label;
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
  if (!_canvasHasContent) _stopSnapPulse();
  _updateUndoRedoBtns();
  scheduleSave();
}

function redo() {
  if (_historyIndex >= _history.length - 1) return;
  _historyIndex++;
  ctx.putImageData(_history[_historyIndex], 0, 0);
  _canvasHasContent = true;
  _updateUndoRedoBtns();
  scheduleSave();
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

function clearCanvas() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  _canvasHasContent = false;
  resetConversationHistory();
  _pushHistory();
  drawPlaceholder();
  _stopSnapPulse();
  scheduleSave();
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
  lastX = pos.x;
  lastY = pos.y;
}

function stopDraw() {
  if (drawing) _pushHistory();
  drawing = false;
  if (_canvasHasContent) _scheduleSnapPulse();
  scheduleSave();
}

// ── Snap pulse ─────────────────────────────────────────────────

let _snapPulseTimer = null;

function _scheduleSnapPulse() {
  clearTimeout(_snapPulseTimer);
  document.getElementById('snap-btn').classList.remove('pulsing');
  _snapPulseTimer = setTimeout(() => {
    if (_canvasHasContent) {
      document.getElementById('snap-btn').classList.add('pulsing');
    }
  }, 30000);
}

function _stopSnapPulse() {
  clearTimeout(_snapPulseTimer);
  _snapPulseTimer = null;
  document.getElementById('snap-btn').classList.remove('pulsing');
}

// ── Snap progress message ──────────────────────────────────────

let _snapProgressTimer1 = null;
let _snapProgressTimer2 = null;

function _setSnapProgress(msg) {
  const el = document.getElementById('snap-progress-msg');
  if (el) el.textContent = msg || '';
}

function _startSnapProgress() {
  _setSnapProgress('Reading your sketch\u2026');
  _snapProgressTimer1 = setTimeout(() => _setSnapProgress('Generating clean output\u2026'), 2000);
  _snapProgressTimer2 = setTimeout(() => _setSnapProgress('Almost done\u2026'), 5000);
}

function _clearSnapProgress() {
  clearTimeout(_snapProgressTimer1);
  clearTimeout(_snapProgressTimer2);
  _setSnapProgress('');
}

canvas.addEventListener('mousedown', startDraw);
canvas.addEventListener('mousemove', draw);
canvas.addEventListener('mouseup', stopDraw);
canvas.addEventListener('mouseleave', stopDraw);
canvas.addEventListener('touchstart', startDraw, { passive: false });
canvas.addEventListener('touchmove',  draw,      { passive: false });
canvas.addEventListener('touchend',   stopDraw);

window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// ── Snap ───────────────────────────────────────────────────────

async function snapDrawing() {
  const instructionText = document.getElementById('instruction-input').value.trim();

  // Nothing to work with — show friendly guard message (Change 6)
  if (!_canvasHasContent && !instructionText) {
    _setSnapProgress('Draw something first, or type an instruction above');
    clearTimeout(_snapProgressTimer1);
    clearTimeout(_snapProgressTimer2);
    _snapProgressTimer1 = setTimeout(() => _setSnapProgress(''), 3000);
    return;
  }

  _stopSnapPulse();
  _startSnapProgress();
  logInstruction(instructionText); // fire-and-forget — never affects Snap

  setSnapLoading(true);

  const basePrompt = `You are a whiteboard-to-SVG converter for a ${canvas.width}x${canvas.height} canvas. When given a sketch, recreate it as clean, professional SVG — crisp lines, exact geometric shapes, legible text, polished composition. The SVG must have width="${canvas.width}" height="${canvas.height}" and a white background rectangle. When given a follow-up instruction (with or without a new sketch), modify your previous SVG output accordingly. Keep the SVG concise and avoid unnecessary detail or decorative elements. Prioritise clean structure over complexity. The SVG must be complete with a proper closing tag. Return ONLY the raw SVG markup — no explanation, no markdown fences, nothing before <svg or after </svg>.`;
  const addition    = getSnapPromptAddition();

  // Defensively retrieve guidelines — guard against null/undefined/non-string values
  // that could corrupt the prompt if the Firebase fetch is mid-flight or failed.
  const rawGuidelines = getStyleGuidelines();
  const guidelines    = (typeof rawGuidelines === 'string') ? rawGuidelines.trim() : '';
  const guidelinesPrefix = guidelines ? `Apply these learned style preferences to all drawings: ${guidelines}\n\n` : '';

  // ── Fetch feedback context (2 s timeout) ──────────────────────
  const activePreset = getActivePreset();
  let feedbackContext = '';
  try {
    const feedbackEntries = await Promise.race([
      getRecentFeedback(activePreset.label, 4),
      new Promise(resolve => setTimeout(() => resolve([]), 2000)),
    ]);
    feedbackContext = _buildFeedbackContext(feedbackEntries);
  } catch (e) {
    // fail silently — feedback never blocks a Snap
  }

  const systemPrompt = guidelinesPrefix + feedbackContext + (addition ? `${basePrompt} ${addition}` : basePrompt);
  console.log('[Snap] Assembled system prompt:', systemPrompt);

  // Build the content blocks for this turn
  const userContent = [];
  if (_canvasHasContent) {
    const base64 = canvas.toDataURL('image/png').split(',')[1];
    userContent.push({
      type: 'image',
      source: { type: 'base64', media_type: 'image/png', data: base64 }
    });
  }
  if (instructionText) {
    userContent.push({ type: 'text', text: instructionText });
  }

  // Trim oldest exchange if at cap, then append the new user turn
  while (conversationHistory.length >= HISTORY_MAX_PAIRS * 2) {
    conversationHistory.splice(0, 2);
  }
  conversationHistory.push({ role: 'user', content: userContent });

  let _wasTruncated = false;
  try {
    const rawText = await _callLLMWithRetry(conversationHistory, systemPrompt);
    console.log('[Snap] Raw Claude response:', rawText);
    let svg = rawText.trim();

    // Strip markdown fences if Claude included them anyway
    svg = svg.replace(/^```(?:svg|xml)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();

    // Extract the <svg>...</svg> block in case Claude added any preamble or trailing text.
    // This is the most robust guard against "malformed SVG" parse errors.
    const svgMatch = svg.match(/<svg[\s\S]*<\/svg>/i);
    if (svgMatch) {
      svg = svgMatch[0];
    }

    // Detect truncation: response ends without a closing </svg> tag.
    if (!/<\/svg>\s*$/i.test(svg)) {
      console.warn('[Snap] Claude SVG response appears truncated — missing closing tag');
      _wasTruncated = true;
      svg += '</svg>';
    }

    // Append assistant reply so the next turn has full context
    conversationHistory.push({ role: 'assistant', content: svg });

    await renderSVGToCanvas(svg);
    _clearSnapProgress();
    showFeedbackBar(svg.length, activePreset.label, instructionText);

  } catch (err) {
    // Roll back the user message so history stays consistent
    conversationHistory.pop();
    const msg = _wasTruncated
      ? 'The drawing was too complex to clean up in one go, try snapping a smaller section at a time'
      : _isOverloadedError(err)
        ? 'The Anthropic API is temporarily overloaded. Please wait a moment and try again.'
        : 'Snap failed: ' + err.message;
    clearTimeout(_snapProgressTimer1);
    clearTimeout(_snapProgressTimer2);
    _setSnapProgress(msg);
  } finally {
    setSnapLoading(false);
  }
}

// ── Animated SVG reveal ────────────────────────────────────────────

let _animationInProgress = false;
let _animationTimeouts   = [];
let _animationContainer  = null;

// Cancel any running animation. Pass restore=true to redraw the
// pre-snap canvas state from history (e.g. when undo interrupts);
// pass false when a new snap will immediately overwrite the canvas.
function _cancelAnimation(restore) {
  _animationTimeouts.forEach(id => clearTimeout(id));
  _animationTimeouts = [];
  if (_animationContainer) {
    _animationContainer.remove();
    _animationContainer = null;
  }
  if (restore && _history[_historyIndex]) {
    ctx.putImageData(_history[_historyIndex], 0, 0);
  }
  _animationInProgress = false;
}

// Draw svgText to the canvas using a plain Image — no animation.
// Commits _canvasHasContent and _pushHistory when done.
function _renderSVGInstant(svgText) {
  const dataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      _canvasHasContent = true;
      _pushHistory();
      resolve();
    };
    img.onerror = () => {
      console.error('[Snap] Browser refused to render SVG. Raw SVG:\n', svgText);
      reject(new Error('Could not render the SVG returned by Claude — see console for details.'));
    };
    img.src = dataUrl;
  });
}

// Flatten svgText back onto the canvas (used at the end of animation).
// Does NOT push history — caller does that.
function _flattenSVGToCanvas(svgText) {
  const dataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve();
    };
    img.onerror = reject;
    img.src = dataUrl;
  });
}

// Decide which SVG children to animate.
// — If the SVG has a single child, recurse one level deeper.
// — Text/tspan elements are moved to the end of the queue.
function _getAnimationTargets(svgEl) {
  let children = Array.from(svgEl.children);
  if (children.length === 1 && children[0].children.length > 0) {
    children = Array.from(children[0].children);
  }
  const isText = el => el.tagName === 'text' || el.tagName === 'tspan';
  return [...children.filter(el => !isText(el)), ...children.filter(isText)];
}

// Full animated path. Assumes svgText is already validated and
// `parsed` is the DOMParser result.
function _renderSVGAnimated(svgText, parsed) {
  _animationInProgress = true;
  const canvasWrap = document.getElementById('canvas-wrap');

  return new Promise((resolve, reject) => {

    // ── Step 1: Fade out the current sketch ──────────────────────
    const fadeOverlay = document.createElement('div');
    fadeOverlay.style.cssText =
      'position:absolute;inset:0;background:#fff;opacity:0;' +
      'pointer-events:none;z-index:10;transition:opacity 350ms ease-in;';
    canvasWrap.appendChild(fadeOverlay);
    void fadeOverlay.offsetWidth;          // force reflow
    fadeOverlay.style.opacity = '1';

    const t0 = setTimeout(() => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      fadeOverlay.remove();

      // ── Step 2: Prepare SVG overlay ───────────────────────────
      const svgEl = parsed.documentElement;
      svgEl.setAttribute('width',  '100%');
      svgEl.setAttribute('height', '100%');

      const targets = _getAnimationTargets(svgEl);
      targets.forEach(el => {
        el.style.opacity   = '0';
        el.style.transform = 'translateY(4px)';
      });

      const container = document.createElement('div');
      container.style.cssText =
        'position:absolute;inset:0;pointer-events:none;z-index:10;';
      container.appendChild(svgEl);
      canvasWrap.appendChild(container);
      _animationContainer = container;

      // ── Step 3: Staggered element reveal ──────────────────────
      const stagger = targets.length > 20 ? 30 : 75;

      targets.forEach((el, i) => {
        const tid = setTimeout(() => {
          el.style.transition = 'opacity 280ms ease-out, transform 280ms ease-out';
          el.style.opacity    = '1';
          el.style.transform  = 'translateY(0px)';
        }, i * stagger);
        _animationTimeouts.push(tid);
      });

      // ── Step 4: Flatten to canvas and clean up ────────────────
      const totalMs = (Math.max(targets.length - 1, 0)) * stagger + 280 + 50;
      const tEnd = setTimeout(async () => {
        if (!_animationInProgress) return; // cancelled externally
        try {
          await _flattenSVGToCanvas(svgText);
          if (_animationContainer) {
            _animationContainer.remove();
            _animationContainer = null;
          }
          _canvasHasContent = true;
          _pushHistory();
          _animationInProgress = false;
          resolve();
        } catch (err) {
          _cancelAnimation(false);
          reject(err);
        }
      }, totalMs);
      _animationTimeouts.push(tEnd);

    }, 350);
    _animationTimeouts.push(t0);
  });
}

// Public entry point — replaces the old renderSVGToCanvas.
function renderSVGToCanvas(svgText) {
  // Ensure xmlns is present
  if (!svgText.includes('xmlns')) {
    svgText = svgText.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  // Validate
  const parsed = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const parseErr = parsed.querySelector('parsererror');
  if (parseErr) {
    console.error('[Snap] Invalid SVG returned by Claude:\n', svgText);
    return Promise.reject(new Error('Claude returned malformed SVG — see console for details.'));
  }

  // If a previous animation is still running, cancel it and fall back to instant.
  if (_animationInProgress) {
    _cancelAnimation(false);
    return _renderSVGInstant(svgText);
  }

  // Respect reduced-motion preference or very large SVG.
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced || svgText.length > 50000) {
    return _renderSVGInstant(svgText);
  }

  return _renderSVGAnimated(svgText, parsed);
}

function setSnapLoading(on, msg) {
  document.getElementById('snap-overlay').classList.toggle('visible', on);
  document.getElementById('snap-btn').disabled = on;
  if (msg) document.getElementById('snap-msg').textContent = msg;
  else if (!on) document.getElementById('snap-msg').textContent = 'Cleaning up your sketch...';
}

// ── LLM call with retry on 529 Overloaded ────────────────────────

function _isOverloadedError(err) {
  const msg = (err.message || '').toLowerCase();
  return msg.includes('overloaded') || msg.includes('529');
}

async function _callLLMWithRetry(messages, systemPrompt, maxRetries = 2) {
  const RETRY_DELAY_MS = 3000;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await callLLM(messages, systemPrompt);
    } catch (err) {
      if (_isOverloadedError(err) && attempt < maxRetries) {
        const remaining = maxRetries - attempt;
        setSnapLoading(true, `Server busy — retrying… (${remaining} attempt${remaining > 1 ? 's' : ''} left)`);
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
        setSnapLoading(true, 'Cleaning up your sketch...');
      } else {
        throw err;
      }
    }
  }
}

// ── Feedback bar ──────────────────────────────────────────────────

let _feedbackBarTimer    = null;
let _pendingFeedbackMeta = null;  // { svgLength, preset, instruction }
let _sessionFeedbackPos  = 0;
let _sessionFeedbackNeg  = 0;

function showFeedbackBar(svgLength, preset, instruction) {
  _pendingFeedbackMeta = { svgLength, preset, instruction };

  // Reset state
  document.getElementById('fb-thumbs-up').classList.remove('fb-selected-pos');
  document.getElementById('fb-thumbs-down').classList.remove('fb-selected-neg');
  document.getElementById('fb-comment-wrap').style.display = 'none';
  document.getElementById('fb-comment-input').value = '';

  const bar = document.getElementById('feedback-bar');
  bar.style.display = 'flex';
  bar.classList.remove('fb-fade-in');
  void bar.offsetWidth; // force reflow so animation replays
  bar.classList.add('fb-fade-in');
  resizeCanvas();

  clearTimeout(_feedbackBarTimer);
  _feedbackBarTimer = setTimeout(hideFeedbackBar, 15000);
}

function hideFeedbackBar() {
  clearTimeout(_feedbackBarTimer);
  const bar = document.getElementById('feedback-bar');
  bar.style.display = 'none';
  bar.classList.remove('fb-fade-in');
  _pendingFeedbackMeta = null;
  resizeCanvas();
}

function onFeedbackThumbsUp() {
  if (!_pendingFeedbackMeta) return;
  document.getElementById('fb-thumbs-up').classList.add('fb-selected-pos');
  document.getElementById('fb-thumbs-down').classList.remove('fb-selected-neg');
  document.getElementById('fb-comment-wrap').style.display = 'none';
  _doSubmitFeedback('positive', '');
}

function onFeedbackThumbsDown() {
  if (!_pendingFeedbackMeta) return;
  document.getElementById('fb-thumbs-down').classList.add('fb-selected-neg');
  document.getElementById('fb-thumbs-up').classList.remove('fb-selected-pos');
  document.getElementById('fb-comment-wrap').style.display = 'flex';
  // User is interacting — cancel auto-dismiss
  clearTimeout(_feedbackBarTimer);
}

function submitFeedback() {
  const comment = document.getElementById('fb-comment-input').value.trim();
  _doSubmitFeedback('negative', comment);
}

function _doSubmitFeedback(rating, comment) {
  if (!_pendingFeedbackMeta) return;
  logSnapFeedback({ ..._pendingFeedbackMeta, rating, comment });
  if (rating === 'positive') _sessionFeedbackPos++;
  else _sessionFeedbackNeg++;
  updateFeedbackIndicator();
  hideFeedbackBar();
}

function updateFeedbackIndicator() {
  const el = document.getElementById('feedback-indicator');
  if (!el) return;
  if (_sessionFeedbackPos === 0 && _sessionFeedbackNeg === 0) {
    el.textContent = '';
    return;
  }
  el.textContent = `Feedback: ${_sessionFeedbackPos} 👍 ${_sessionFeedbackNeg} 👎`;
}

// ── Feedback prompt context builder ──────────────────────────────

function _buildFeedbackContext(entries) {
  if (!entries || entries.length === 0) return '';

  const positives = entries.filter(e => e.rating === 'positive' && e.instruction).slice(0, 2);
  const negatives = entries.filter(e => e.rating === 'negative').slice(0, 2);

  if (positives.length === 0 && negatives.length === 0) return '';

  let posText = '';
  if (positives.length > 0) {
    posText = 'Previous instructions that produced good results for this subject:\n' +
      positives.map(e => `- ${e.instruction}`).join('\n') + '\n\n';
  }

  let negText = '';
  for (const e of negatives) {
    if (e.comment) {
      negText += `A previous attempt was rated poorly — user noted: ${e.comment}. Try a different approach.\n`;
    } else if (e.instruction) {
      negText += `A previous attempt with the instruction '${e.instruction}' was rated poorly. Try a different visual approach.\n`;
    }
  }
  if (negText) negText += '\n';

  let combined = posText + negText;

  if (combined.length > 300) {
    // Truncate to single most-recent positive and negative
    let singlePos = '';
    let singleNeg = '';
    if (positives[0]) {
      singlePos = 'Previous instructions that produced good results for this subject:\n- ' + positives[0].instruction + '\n\n';
    }
    if (negatives[0]) {
      const e = negatives[0];
      if (e.comment) {
        singleNeg = `A previous attempt was rated poorly — user noted: ${e.comment}. Try a different approach.\n\n`;
      } else if (e.instruction) {
        singleNeg = `A previous attempt with the instruction '${e.instruction}' was rated poorly. Try a different visual approach.\n\n`;
      }
    }
    combined = singlePos + singleNeg;
  }

  return combined;
}

// ── Feedback history panel ────────────────────────────────────────

async function openFeedbackPanel() {
  document.getElementById('feedback-modal').style.display = 'flex';
  const list = document.getElementById('feedback-list');
  list.innerHTML = '<p class="files-msg"><span class="fb-list-spinner"></span> Loading…</p>';
  try {
    const entries = await getAllFeedback(50);
    _renderFeedbackList(entries);
  } catch (e) {
    list.innerHTML = '<p class="files-msg">Failed to load feedback.</p>';
  }
}

function closeFeedbackPanel() {
  document.getElementById('feedback-modal').style.display = 'none';
}

function _formatFeedbackDate(ts) {
  try {
    const d = ts && ts.toDate ? ts.toDate() : (ts ? new Date(ts) : null);
    if (!d || isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) +
      ', ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    return '';
  }
}

function _renderFeedbackList(entries) {
  const list = document.getElementById('feedback-list');
  if (!entries || entries.length === 0) {
    list.innerHTML = '<p class="files-msg">No feedback recorded yet. Use the thumbs up and down buttons after a Snap to help the system learn your preferences.</p>';
    return;
  }
  list.innerHTML = entries.map(e => `
    <div class="feedback-entry">
      <span class="fb-entry-icon">${e.rating === 'positive' ? '👍' : '👎'}</span>
      <div class="fb-entry-details">
        <span class="fb-entry-preset">${escapeHtml(e.preset || '')}</span>
        <span class="fb-entry-instruction">${escapeHtml(e.instruction || 'No instruction')}</span>
        ${e.comment ? `<span class="fb-entry-comment">"${escapeHtml(e.comment)}"</span>` : ''}
        <span class="fb-entry-date">${_formatFeedbackDate(e.timestamp)}</span>
      </div>
    </div>
  `).join('');
}

async function clearMyFeedback() {
  if (!confirm('Clear all your feedback for this session? This cannot be undone.')) return;
  const btn = document.getElementById('clear-feedback-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Clearing…'; }
  try {
    await clearUserFeedback(getSessionId());
    _sessionFeedbackPos = 0;
    _sessionFeedbackNeg = 0;
    updateFeedbackIndicator();
    const entries = await getAllFeedback(50);
    _renderFeedbackList(entries);
  } catch (e) {
    console.error('[Feedback] clearMyFeedback failed:', e);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Clear my feedback'; }
  }
}

function newSession() {
  resetConversationHistory();
  const btn = document.getElementById('new-session-btn');
  btn.textContent = 'Session reset';
  btn.classList.add('flash');
  setTimeout(() => { btn.textContent = 'New Session'; btn.classList.remove('flash'); }, 1200);
}

function updateSnapBtnIndicator() {
  const hasText = document.getElementById('instruction-input').value.trim().length > 0;
  document.getElementById('snap-btn').classList.toggle('has-instruction', hasText);
  document.getElementById('instruction-clear-btn').classList.toggle('visible', hasText);
}

// ── Prompt modal ────────────────────────────────────────────────

function openPromptModal() {
  renderPresetList();
  document.getElementById('custom-area').style.display = _activePresetId === 'custom' ? 'flex' : 'none';
  document.getElementById('custom-prompt-input').value = localStorage.getItem(_CUSTOM_TEXT_KEY) || '';
  _renderLearningSection();
  _loadApiSettings();
  document.getElementById('prompt-modal').style.display = 'flex';
}

function closePromptModal() {
  if (_activePresetId === 'custom') {
    localStorage.setItem(_CUSTOM_TEXT_KEY, document.getElementById('custom-prompt-input').value.trim());
  }
  document.getElementById('prompt-modal').style.display = 'none';
}

function renderPresetList() {
  document.getElementById('preset-list').innerHTML = SNAP_PRESETS.map(p => `
    <div class="preset-item${p.id === _activePresetId ? ' active' : ''}" data-id="${p.id}">
      <input type="radio" class="preset-radio" name="preset" value="${p.id}"${p.id === _activePresetId ? ' checked' : ''} tabindex="-1">
      <div class="preset-info">
        <span class="preset-label">${p.label}</span>
        <span class="preset-desc">${p.description}</span>
      </div>
    </div>
  `).join('');
}

function selectPresetById(id) {
  _activePresetId = id;
  localStorage.setItem(_PRESET_KEY, id);
  updateModeLabel();
  document.querySelectorAll('.preset-item').forEach(el => {
    const match = el.dataset.id === id;
    el.classList.toggle('active', match);
    el.querySelector('input[type="radio"]').checked = match;
  });
  document.getElementById('custom-area').style.display = id === 'custom' ? 'flex' : 'none';
}

// ── Auth & Storage ──────────────────────────────────────────────

let _saveTimer         = null;
let _currentSketchId   = null;
let _currentSketchName = 'Untitled';

// ── Helpers ─────────────────────────────────────────────────────

function providerLabel() {
  if (STORAGE_PROVIDER === 'google-drive') return '☁ Google Drive';
  return STORAGE_PROVIDER;
}

function setSaveStatus(msg) {
  const el = document.getElementById('save-status');
  if (el) el.textContent = msg;
}

function setSketchNameDisplay(name) {
  const el = document.getElementById('sketch-name-display');
  if (el) el.textContent = name;
}

function escapeHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function relativeTime(iso) {
  const mins = Math.floor((Date.now() - new Date(iso)) / 60000);
  if (mins < 1)  return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const h = Math.floor(mins / 60);
  if (h < 24)    return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function renderImageToCanvas(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      _canvasHasContent = true;
      resolve();
    };
    img.onerror = reject;
    img.src = src;
  });
}

// ── Save / load ──────────────────────────────────────────────────

function scheduleSave() {
  // Only auto-save sketches that already exist in storage.
  // New sketches require an explicit Save so the user can name them.
  if (!Auth.signedIn() || !_currentSketchId) return;
  setSaveStatus('unsaved');
  clearTimeout(_saveTimer);
  _saveTimer = setTimeout(doSave, 2000);
}

async function doSave() {
  const btn = document.getElementById('save-btn');
  if (btn) btn.disabled = true;
  setSaveStatus('saving…');
  try {
    const dataURL = canvas.toDataURL('image/png');
    if (_currentSketchId) {
      await Storage.save(_currentSketchId, dataURL);
    } else {
      const input = prompt('Name this sketch:', _currentSketchName);
      if (input === null) { setSaveStatus(''); return; } // user cancelled
      const name   = input.trim() || 'Untitled';
      const sketch = await Storage.create(name, dataURL);
      _currentSketchId   = sketch.id;
      _currentSketchName = name;
      setSketchNameDisplay(name);
    }
    setSaveStatus('saved');
    setTimeout(() => setSaveStatus(''), 2000);
  } catch (e) {
    console.error('[Storage] Save failed:', e);
    setSaveStatus('save failed');
  } finally {
    if (btn) btn.disabled = false;
  }
}

// Open a specific sketch by Drive file ID
async function openSketch(fileId, name) {
  if (_currentSketchId && _currentSketchId !== fileId) {
    clearTimeout(_saveTimer);
    await doSave();
  }
  setSaveStatus('loading…');
  try {
    const dataURL = await Storage.load(fileId);
    if (dataURL) await renderImageToCanvas(dataURL);
    else ctx.clearRect(0, 0, canvas.width, canvas.height);
    _currentSketchId   = fileId;
    _currentSketchName = name;
    setSketchNameDisplay(name);
    setSaveStatus('');
    closeFilesPanel();
  } catch (e) {
    console.error('[Storage] Load failed:', e);
    setSaveStatus('load failed');
  }
}

// ── File management ──────────────────────────────────────────────

function handleLogin()  { Auth.signIn(); }
function handleSave()   { clearTimeout(_saveTimer); doSave(); }

function handleLogout() {
  clearTimeout(_saveTimer);
  Auth.signOut();
  _currentSketchId   = null;
  _currentSketchName = 'Untitled';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  updateAuthUI(null);
}

async function newSketch() {
  if (_currentSketchId) { clearTimeout(_saveTimer); await doSave(); }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  _currentSketchId   = null;
  _currentSketchName = 'Untitled';
  setSketchNameDisplay('Untitled');
  setSaveStatus('');
  closeFilesPanel();
}

async function renameCurrentSketch() {
  if (!Auth.signedIn()) return;
  const newName = prompt('Sketch name:', _currentSketchName);
  if (!newName || newName.trim() === _currentSketchName) return;
  const name = newName.trim();
  _currentSketchName = name;
  setSketchNameDisplay(name);
  if (_currentSketchId) {
    try { await Storage.rename(_currentSketchId, name); }
    catch (e) { console.error('[Storage] Rename failed:', e); }
  }
}

// ── Files panel ──────────────────────────────────────────────────

async function openFilesPanel() {
  document.getElementById('files-modal').style.display = 'flex';
  document.getElementById('files-list').innerHTML = '<p class="files-msg">Loading…</p>';
  try {
    renderFilesList(await Storage.list());
  } catch (e) {
    document.getElementById('files-list').innerHTML = '<p class="files-msg">Failed to load sketches.</p>';
    console.error(e);
  }
}

function closeFilesPanel() {
  document.getElementById('files-modal').style.display = 'none';
}

function renderFilesList(sketches) {
  const list = document.getElementById('files-list');
  if (!sketches.length) {
    list.innerHTML = '<p class="files-msg">No saved sketches yet. Start drawing and click Save!</p>';
    return;
  }
  list.innerHTML = sketches.map(s => `
    <div class="sketch-item${s.id === _currentSketchId ? ' active' : ''}"
         data-id="${escapeHtml(s.id)}" data-name="${escapeHtml(s.name)}">
      <div class="sketch-info">
        <span class="sketch-item-name">${escapeHtml(s.name)}</span>
        <span class="sketch-item-date">${relativeTime(s.modifiedTime)}</span>
      </div>
      <button class="sketch-del-btn" data-action="delete" title="Delete">🗑</button>
    </div>`).join('');
}

async function handleDeleteSketch(fileId, name) {
  if (!confirm(`Delete "${name}"?\nThis cannot be undone.`)) return;
  try {
    await Storage.remove(fileId);
    if (fileId === _currentSketchId) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      _currentSketchId   = null;
      _currentSketchName = 'Untitled';
      setSketchNameDisplay('Untitled');
    }
    renderFilesList(await Storage.list()); // refresh in-place
  } catch (e) {
    alert('Delete failed: ' + e.message);
  }
}

// ── Auth UI ──────────────────────────────────────────────────────

function updateAuthUI(user) {
  const loginBtn = document.getElementById('login-btn');
  const userInfo = document.getElementById('user-info');
  const avatar   = document.getElementById('user-avatar');
  const notice   = document.getElementById('auth-notice');

  if (user) {
    loginBtn.style.display = 'none';
    userInfo.style.display = 'flex';
    document.getElementById('user-name').textContent     = user.name || user.email || 'User';
    document.getElementById('storage-label').textContent = providerLabel();
    if (user.picture) { avatar.src = user.picture; avatar.style.display = ''; }
    else avatar.style.display = 'none';
    setSketchNameDisplay(_currentSketchName);
    if (notice) {
      notice.textContent = `Signed in as ${user.name || user.email || 'User'}. Your sketches are saved to Google Drive.`;
      notice.className = 'auth-signed';
      notice.style.display = 'block';
    }
  } else {
    loginBtn.style.display = '';
    userInfo.style.display = 'none';
    setSaveStatus('');
    if (notice) {
      notice.textContent = 'You are using the whiteboard anonymously. Your drawings will not be saved between sessions. Sign in with Google to save your work to Drive.';
      notice.className = 'auth-anon';
      notice.style.display = 'block';
    }
  }
  resizeCanvas();
}

// ── Init ─────────────────────────────────────────────────────────

window.addEventListener('load', () => {
  const authEnabled = typeof STORAGE_PROVIDER !== 'undefined' && STORAGE_PROVIDER !== 'none';
  document.getElementById('auth-area').style.display = authEnabled ? 'flex' : 'none';
  document.getElementById('auth-sep').style.display  = authEnabled ? ''     : 'none';
  if (!authEnabled) return;

  // Show the anonymous notice by default; updateAuthUI() will update it on sign-in/out
  updateAuthUI(null);

  // Close modal when clicking the backdrop
  document.getElementById('files-modal').addEventListener('click', e => {
    if (e.target.id === 'files-modal') closeFilesPanel();
  });

  // Event delegation for sketch list (open / delete)
  document.getElementById('files-list').addEventListener('click', async e => {
    const item = e.target.closest('.sketch-item');
    if (!item) return;
    if (e.target.closest('[data-action="delete"]')) {
      await handleDeleteSketch(item.dataset.id, item.dataset.name);
    } else {
      await openSketch(item.dataset.id, item.dataset.name);
    }
  });

  Auth.init({
    onSignIn: async (user) => {
      updateAuthUI(user);
      setSaveStatus('loading…');
      try {
        const sketches = await Storage.list();
        if (sketches.length) await openSketch(sketches[0].id, sketches[0].name);
        else setSaveStatus('');
      } catch (e) {
        console.error('[Storage] Init load failed:', e);
        setSaveStatus('');
      }
    },
    onSignOut: () => updateAuthUI(null),
  });
});

// ── Instruction bar init ─────────────────────────────────────────

window.addEventListener('load', () => {
  const instructionInput = document.getElementById('instruction-input');
  const instructionClearBtn = document.getElementById('instruction-clear-btn');

  instructionInput.addEventListener('input', updateSnapBtnIndicator);

  instructionClearBtn.addEventListener('click', () => {
    instructionInput.value = '';
    updateSnapBtnIndicator();
    instructionInput.focus();
  });

  document.getElementById('new-session-btn').addEventListener('click', newSession);

  document.addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    if (!e.shiftKey && e.key === 'z') { e.preventDefault(); undo(); }
    if ((e.shiftKey && e.key === 'z') || e.key === 'y') { e.preventDefault(); redo(); }
  });
});

// ── Onboarding overlay ────────────────────────────────────────────

function openOnboarding() {
  document.getElementById('onboarding-overlay').classList.add('visible');
}

function closeOnboarding() {
  document.getElementById('onboarding-overlay').classList.remove('visible');
  localStorage.setItem('hasSeenOnboarding', 'true');
  canvas.focus();
}

// ── Prompt preset init ───────────────────────────────────────────

window.addEventListener('load', () => {
  updateModeLabel();
  updateLearningLabel();

  // Show onboarding on first visit
  if (!localStorage.getItem('hasSeenOnboarding')) {
    openOnboarding();
  }

  document.getElementById('onboarding-overlay').addEventListener('click', e => {
    if (e.target.id === 'onboarding-overlay') closeOnboarding();
  });

  // Close modals when clicking their backdrop
  document.getElementById('prompt-modal').addEventListener('click', e => {
    if (e.target.id === 'prompt-modal') closePromptModal();
  });
  document.getElementById('feedback-modal').addEventListener('click', e => {
    if (e.target.id === 'feedback-modal') closeFeedbackPanel();
  });

  // Load session feedback counts from Firestore
  (async () => {
    try {
      const counts = await getSessionFeedbackCounts(getSessionId());
      _sessionFeedbackPos = counts.positive;
      _sessionFeedbackNeg = counts.negative;
      updateFeedbackIndicator();
    } catch (e) {
      // fail silently
    }
  })();

  // Event delegation for preset selection
  document.getElementById('preset-list').addEventListener('click', e => {
    const item = e.target.closest('.preset-item');
    if (item) selectPresetById(item.dataset.id);
  });

  // Persist custom text as the user types
  document.getElementById('custom-prompt-input').addEventListener('input', e => {
    localStorage.setItem(_CUSTOM_TEXT_KEY, e.target.value.trim());
  });

  // Contribute-to-shared toggle
  document.getElementById('contribute-toggle').addEventListener('change', e => {
    localStorage.setItem('contributeToShared', String(e.target.checked));
  });

  // ── API settings event wiring ──────────────────────────────────
  document.querySelectorAll('input[name="llm-provider"]').forEach(radio => {
    radio.addEventListener('change', () => {
      _updateEndpointField(radio.value);
      _saveApiSettings();
    });
  });

  document.getElementById('llm-endpoint').addEventListener('input', _saveApiSettings);
  document.getElementById('llm-apikey').addEventListener('input',   _saveApiSettings);
  document.getElementById('llm-model').addEventListener('input',    _saveApiSettings);

  document.getElementById('llm-apikey-toggle').addEventListener('click', () => {
    const input  = document.getElementById('llm-apikey');
    const toggle = document.getElementById('llm-apikey-toggle');
    const show   = input.type === 'password';
    input.type   = show ? 'text' : 'password';
    toggle.textContent = show ? 'Hide' : 'Show';
  });
});

// ── API settings ──────────────────────────────────────────────────

function toggleApiSettings() {
  const body    = document.getElementById('api-settings-body');
  const chevron = document.getElementById('api-settings-chevron');
  const isOpen  = body.style.display !== 'none';
  body.style.display    = isOpen ? 'none' : 'block';
  chevron.textContent   = isOpen ? '▶' : '▼';
}

function _updateEndpointField(provider) {
  const input = document.getElementById('llm-endpoint');
  if (provider === 'anthropic') {
    input.disabled     = true;
    input.placeholder  = 'https://api.anthropic.com/v1/messages';
  } else {
    input.disabled     = false;
    input.placeholder  = 'http://localhost:11434/v1/chat/completions';
  }
}

function _loadApiSettings() {
  const defaults = {
    provider:    'anthropic',
    endpointUrl: '',
    apiKey:      (typeof ANTHROPIC_API_KEY !== 'undefined') ? ANTHROPIC_API_KEY : '',
    modelName:   'claude-opus-4-6',
  };
  let config = defaults;
  try {
    const stored = localStorage.getItem('llmConfig');
    if (stored) config = { ...defaults, ...JSON.parse(stored) };
  } catch (e) {}

  const radioEl = document.querySelector(`input[name="llm-provider"][value="${config.provider}"]`);
  if (radioEl) radioEl.checked = true;
  document.getElementById('llm-endpoint').value = config.endpointUrl;
  document.getElementById('llm-apikey').value   = config.apiKey;
  document.getElementById('llm-model').value    = config.modelName;
  _updateEndpointField(config.provider);
}

function _saveApiSettings() {
  const providerEl = document.querySelector('input[name="llm-provider"]:checked');
  const config = {
    provider:    providerEl ? providerEl.value : 'anthropic',
    endpointUrl: document.getElementById('llm-endpoint').value.trim(),
    apiKey:      document.getElementById('llm-apikey').value,
    modelName:   document.getElementById('llm-model').value.trim(),
  };
  localStorage.setItem('llmConfig', JSON.stringify(config));
}

async function testLLMConnection() {
  _saveApiSettings();
  const btn    = document.getElementById('llm-test-btn');
  const result = document.getElementById('llm-test-result');
  btn.disabled        = true;
  result.textContent  = 'Testing…';
  result.className    = '';
  try {
    await callLLM([{ role: 'user', content: 'Hello' }]);
    result.textContent = 'Connected';
    result.className   = 'llm-test-ok';
  } catch (e) {
    result.textContent = 'Failed: ' + e.message;
    result.className   = 'llm-test-fail';
  } finally {
    btn.disabled = false;
  }
}

// ── Learning strategy section ──────────────────────────────────────

function toggleLearningSection() {
  const body    = document.getElementById('learning-body');
  const chevron = document.getElementById('learning-chevron');
  const isOpen  = body.style.display !== 'none';
  body.style.display  = isOpen ? 'none' : 'block';
  chevron.textContent = isOpen ? '▶' : '▼';
}

function expandLearningSection() {
  const body    = document.getElementById('learning-body');
  const chevron = document.getElementById('learning-chevron');
  body.style.display  = 'block';
  chevron.textContent = '▼';
}

function toggleLearningHowto() {
  const body = document.getElementById('learning-howto-body');
  body.style.display = body.style.display === 'none' ? 'block' : 'none';
}

function selectLearningStrategy(strategy) {
  localStorage.setItem('learningStrategy', strategy);

  document.querySelectorAll('.strategy-tile').forEach(tile => {
    tile.classList.toggle('active', tile.dataset.strategy === strategy);
  });

  document.getElementById('learning-shared-controls').style.display = strategy === 'shared' ? 'block' : 'none';
  document.getElementById('learning-manual-controls').style.display = strategy === 'manual' ? 'block' : 'none';
  document.getElementById('learning-off-controls').style.display    = strategy === 'off'    ? 'block' : 'none';

  if (strategy === 'shared') _populateSharedControls();
  updateLearningLabel();
}

function _renderLearningSection() {
  const strategy = localStorage.getItem('learningStrategy') || 'shared';

  document.querySelectorAll('.strategy-tile').forEach(tile => {
    tile.classList.toggle('active', tile.dataset.strategy === strategy);
  });

  document.getElementById('learning-shared-controls').style.display = strategy === 'shared' ? 'block' : 'none';
  document.getElementById('learning-manual-controls').style.display = strategy === 'manual' ? 'block' : 'none';
  document.getElementById('learning-off-controls').style.display    = strategy === 'off'    ? 'block' : 'none';

  if (strategy === 'shared') {
    _populateSharedControls();
    // Auto-fetch if data hasn't loaded yet or guidelines are still empty
    if (!getSharedDocData() || !getStyleGuidelines()) refreshSharedGuidelines();
  }

  const manualText  = localStorage.getItem('manualGuidelines') || '';
  const manualInput = document.getElementById('manual-guidelines-input');
  const manualCount = document.getElementById('manual-char-count');
  if (manualInput) manualInput.value = manualText;
  if (manualCount) manualCount.textContent = manualText.length + ' characters';

  const toggle = document.getElementById('contribute-toggle');
  if (toggle) toggle.checked = getContributeToShared();
}

function _populateSharedControls() {
  const display     = document.getElementById('shared-guidelines-display');
  const statCount   = document.getElementById('learning-stat-count');
  const statUpdated = document.getElementById('learning-stat-updated');
  const docData     = getSharedDocData();

  if (display) {
    const guidelines = getLearningStrategy() === 'shared' ? getStyleGuidelines() : '';
    display.value = guidelines || '';
  }

  if (docData) {
    const count = docData.totalCount || 0;
    if (statCount) statCount.textContent = count + ' instruction' + (count === 1 ? '' : 's') + ' submitted';
    if (statUpdated && docData.lastUpdated) {
      statUpdated.textContent = 'Updated ' + _formatRelativeDate(docData.lastUpdated);
    } else if (statUpdated) {
      statUpdated.textContent = '';
    }
  } else {
    if (statCount) statCount.textContent = 'No data yet';
    if (statUpdated) statUpdated.textContent = '';
  }
}

function _formatRelativeDate(ts) {
  try {
    const d    = ts.toDate ? ts.toDate() : new Date(ts);
    const mins = Math.floor((Date.now() - d) / 60000);
    if (mins < 1)  return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const h = Math.floor(mins / 60);
    if (h < 24)    return `${h}h ago`;
    return `${Math.floor(h / 24)}d ago`;
  } catch (e) {
    return '';
  }
}

async function refreshSharedGuidelines() {
  const btn = document.getElementById('learning-refresh-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Refreshing…'; }
  try {
    await fetchSharedGuidelinesDoc();
    _populateSharedControls();
  } catch (e) {
    console.error('[Learning] Refresh failed:', e);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Refresh'; }
  }
}

let _manualSaveTimer = null;

function _onManualGuidelinesInput() {
  const input = document.getElementById('manual-guidelines-input');
  const count = document.getElementById('manual-char-count');
  const text  = input ? input.value : '';
  if (count) count.textContent = text.length + ' characters';
  clearTimeout(_manualSaveTimer);
  _manualSaveTimer = setTimeout(() => {
    localStorage.setItem('manualGuidelines', text);
    updateLearningLabel();
  }, 400);
}

function clearManualGuidelines() {
  const input = document.getElementById('manual-guidelines-input');
  const count = document.getElementById('manual-char-count');
  if (input) input.value = '';
  if (count) count.textContent = '0 characters';
  localStorage.removeItem('manualGuidelines');
  updateLearningLabel();
}

function openModalToLearning() {
  openPromptModal();
  expandLearningSection();
  setTimeout(() => {
    const el = document.getElementById('learning-area');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, 50);
}
