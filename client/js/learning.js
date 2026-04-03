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
      statUpdated.textContent = 'Updated ' + formatTimestamp(docData.lastUpdated, false);
    } else if (statUpdated) {
      statUpdated.textContent = '';
    }
  } else {
    if (statCount) statCount.textContent = 'No data yet';
    if (statUpdated) statUpdated.textContent = '';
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
