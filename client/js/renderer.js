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
