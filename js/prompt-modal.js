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
