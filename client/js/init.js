// ── App-level wiring and initialisation ──────────────────────────

// ── ⋯ More panel ─────────────────────────────────────────────────

function toggleMorePanel() {
  const panel = document.getElementById('more-panel');
  const btn   = document.getElementById('more-btn');
  if (!panel || !btn) return;
  const open = panel.style.display === 'none';
  if (open) {
    const rect = btn.getBoundingClientRect();
    panel.style.top     = (rect.bottom + 8) + 'px';
    panel.style.left    = rect.left + 'px';
    panel.style.display = 'block';
    // clamp so panel never overflows right edge
    const panelW  = panel.offsetWidth;
    const maxLeft = window.innerWidth - panelW - 8;
    if (rect.left > maxLeft) panel.style.left = Math.max(8, maxLeft) + 'px';
  } else {
    panel.style.display = 'none';
  }
}

function closeMorePanel() {
  const panel = document.getElementById('more-panel');
  if (panel) panel.style.display = 'none';
}

function openCollabFromMenu() {
  closeMorePanel();
  const panel     = document.getElementById('collab-panel');
  const collabBtn = document.getElementById('collab-btn');
  const moreBtn   = document.getElementById('more-btn');
  if (!panel) return;
  const visible = collabBtn && getComputedStyle(collabBtn).display !== 'none';
  const refBtn  = visible ? collabBtn : moreBtn;
  const rect    = refBtn.getBoundingClientRect();
  panel.style.top  = (rect.bottom + 8) + 'px';
  panel.style.left = Math.min(rect.left, window.innerWidth - 360) + 'px';
  panel.style.display = 'block';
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

// ── User preferences (Firestore) ─────────────────────────────────

let _prefSaveTimer = null;

async function _loadUserPreferences(uid) {
  try {
    const doc = await _db.collection('users').doc(uid).get();
    if (!doc.exists) return {};
    const prefs = doc.data().preferences || {};

    // Apply saved preset
    if (prefs.presetId) {
      try { selectPresetById(prefs.presetId); } catch (e) { /* ignore */ }
    }

    // Apply learning strategy
    if (prefs.learningStrategy) {
      localStorage.setItem('learningStrategy', prefs.learningStrategy);
      try { selectLearningStrategy(prefs.learningStrategy); } catch (e) { /* ignore */ }
    }

    // Apply manual guidelines
    if (prefs.manualGuidelines !== undefined) {
      localStorage.setItem('manualGuidelines', prefs.manualGuidelines);
    }

    // Apply LLM config
    if (prefs.llmConfig) {
      localStorage.setItem('llmConfig', JSON.stringify(prefs.llmConfig));
    }

    // Apply contribute toggle
    if (prefs.contributeToShared !== undefined) {
      localStorage.setItem('contributeToShared', String(prefs.contributeToShared));
      const toggle = document.getElementById('contribute-toggle');
      if (toggle) toggle.checked = !!prefs.contributeToShared;
    }

    updateLearningLabel();
    return prefs;
  } catch (e) {
    console.warn('[Prefs] Failed to load preferences:', e.message);
    return {};
  }
}

function _saveUserPreferences() {
  const user = firebase.auth().currentUser;
  if (!user || user.isAnonymous || !_db) return;
  clearTimeout(_prefSaveTimer);
  _prefSaveTimer = setTimeout(async () => {
    try {
      const config = getLLMConfig();
      const prefs = {
        learningStrategy:  localStorage.getItem('learningStrategy') || 'shared',
        manualGuidelines:  localStorage.getItem('manualGuidelines') || '',
        contributeToShared: getContributeToShared(),
        llmConfig: {
          provider:    config.provider,
          endpointUrl: config.endpointUrl,
          modelName:   config.modelName,
        },
      };
      const activePreset = document.querySelector('.preset-item.active');
      if (activePreset) prefs.presetId = activePreset.dataset.id;
      await _db.collection('users').doc(user.uid).set(
        { preferences: prefs },
        { merge: true }
      );
    } catch (e) {
      console.warn('[Prefs] Failed to save preferences:', e.message);
    }
  }, 1000);
}

// ── Auth init ─────────────────────────────────────────────────────

window.addEventListener('load', () => {
  // Auth is always shown (Firebase Auth replaces STORAGE_PROVIDER check)
  document.getElementById('auth-area').style.display = 'flex';
  document.getElementById('auth-sep').style.display  = '';

  // Close ⋯ more panel and collab panel when clicking outside
  document.addEventListener('click', e => {
    const moreWrap  = document.getElementById('more-wrap');
    if (moreWrap && !moreWrap.contains(e.target)) closeMorePanel();
    const collabWrap = document.getElementById('collab-wrap');
    const collabPanel = document.getElementById('collab-panel');
    if (collabPanel && collabWrap && !collabWrap.contains(e.target)) {
      collabPanel.style.display = 'none';
    }
  });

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

  // Close auth modal on backdrop click
  document.getElementById('auth-modal').addEventListener('click', e => {
    if (e.target.id === 'auth-modal') closeAuthModal();
  });

  // Watch Firebase auth state
  firebase.auth().onAuthStateChanged(async user => {
    const isRealUser = user && !user.isAnonymous;
    updateAuthUI(isRealUser ? user : null);

    // Sync More menu account section
    const _moreSignedIn  = document.getElementById('more-signed-in-row');
    const _moreSignedOut = document.getElementById('more-signed-out-row');
    const _moreSignout   = document.getElementById('more-signout-row');
    if (_moreSignedIn)  _moreSignedIn.style.display  = isRealUser ? ''     : 'none';
    if (_moreSignedOut) _moreSignedOut.style.display = isRealUser ? 'none' : '';
    if (_moreSignout)   _moreSignout.style.display   = isRealUser ? ''     : 'none';

    if (isRealUser) {
      // Load preferences from Firestore
      const prefs = await _loadUserPreferences(user.uid);

      // Attempt to rejoin active collaboration room
      if (prefs && prefs.activeRoomCode) {
        const code = prefs.activeRoomCode;
        setTimeout(() => {
          try { joinRoom(code); } catch (e) { /* ignore */ }
        }, 1000);
      }

      // Load most recent sketch
      setSaveStatus('loading\u2026');
      try {
        const sketches = await SketchStorage.list();
        if (sketches.length) await openSketch(sketches[0].id, sketches[0].name);
        else setSaveStatus('');
      } catch (e) {
        console.error('[Storage] Init load failed:', e);
        setSaveStatus('');
      }
    }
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
    if (e.key === 'Escape') {
      closeMorePanel();
      const cp = document.getElementById('collab-panel');
      if (cp) cp.style.display = 'none';
      return;
    }
    if (!mod) return;
    if (!e.shiftKey && e.key === 'z') { e.preventDefault(); undo(); }
    if ((e.shiftKey && e.key === 'z') || e.key === 'y') { e.preventDefault(); redo(); }
  });
});

// ── Prompt + learning + onboarding init ──────────────────────────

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
    if (item) {
      selectPresetById(item.dataset.id);
      _saveUserPreferences();
    }
  });

  // Persist custom text as the user types
  document.getElementById('custom-prompt-input').addEventListener('input', e => {
    localStorage.setItem(_CUSTOM_TEXT_KEY, e.target.value.trim());
  });

  // Contribute-to-shared toggle
  document.getElementById('contribute-toggle').addEventListener('change', e => {
    localStorage.setItem('contributeToShared', String(e.target.checked));
    _saveUserPreferences();
  });

  // ── API settings event wiring ──────────────────────────────────
  document.querySelectorAll('input[name="llm-provider"]').forEach(radio => {
    radio.addEventListener('change', () => {
      _updateEndpointField(radio.value);
      _saveApiSettings();
      _saveUserPreferences();
    });
  });

  document.getElementById('llm-endpoint').addEventListener('input', () => { _saveApiSettings(); _saveUserPreferences(); });
  document.getElementById('llm-apikey').addEventListener('input',   _saveApiSettings);
  document.getElementById('llm-model').addEventListener('input',    () => { _saveApiSettings(); _saveUserPreferences(); });

  document.getElementById('llm-apikey-toggle').addEventListener('click', () => {
    const input  = document.getElementById('llm-apikey');
    const toggle = document.getElementById('llm-apikey-toggle');
    const show   = input.type === 'password';
    input.type   = show ? 'text' : 'password';
    toggle.textContent = show ? 'Hide' : 'Show';
  });
});

// Patch setSketchNameDisplay to keep More menu sketch label in sync
(function () {
  const _orig = window.setSketchNameDisplay;
  window.setSketchNameDisplay = function (name) {
    _orig.call(this, name);
    const el = document.getElementById('more-sketch-name');
    if (el) el.textContent = (name || 'Untitled') + ' \u270F';
  };
}());
