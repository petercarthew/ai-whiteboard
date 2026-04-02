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
        <span class="fb-entry-date">${formatTimestamp(e.timestamp, true)}</span>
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
