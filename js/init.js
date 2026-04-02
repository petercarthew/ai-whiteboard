// ── App-level wiring and initialisation ──────────────────────────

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

// ── Auth init ─────────────────────────────────────────────────────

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
