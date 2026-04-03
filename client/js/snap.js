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

// ── Snap loading overlay ───────────────────────────────────────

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

// ── Snap orchestration ─────────────────────────────────────────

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
    if (typeof broadcastSnapResult === 'function') broadcastSnapResult(svg);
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
