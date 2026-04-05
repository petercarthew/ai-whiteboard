// firebase.js — Firebase initialisation, instruction logging, and periodic style analysis.
// Requires: Firebase compat SDK scripts (app + auth + firestore) loaded before this file,
//           and firebaseConfig + ANTHROPIC_API_KEY from config.js.
//
// Respects the learningStrategy setting (localStorage key "learningStrategy"):
//   "shared" — existing behaviour: instructions logged, guidelines synced from Firestore
//   "manual" — no Firebase reads/writes; guidelines come from localStorage "manualGuidelines"
//   "off"    — no Firebase reads/writes; no guidelines applied to any Snap

// ── Session ID ────────────────────────────────────────────────────
let _sessionId;
try {
  _sessionId = (crypto.randomUUID ?? (() => Math.random().toString(36).slice(2)))();
} catch (e) {
  _sessionId = Math.random().toString(36).slice(2);
}

// ── State ─────────────────────────────────────────────────────────
let _db              = null;
let _guidelines      = '';      // shared guidelines cache (strategy "shared" only)
let _sharedDocData   = null;    // full styleGuidelines/current doc data (for stats display)
let _authPromise     = null;
let _analysisRunning = false;

const ANALYSIS_INTERVAL = 5;

// ── Strategy helpers ──────────────────────────────────────────────
function getLearningStrategy() {
  return localStorage.getItem('learningStrategy') || 'shared';
}

function getContributeToShared() {
  const v = localStorage.getItem('contributeToShared');
  return v === null ? true : v === 'true';
}

function getSharedDocData() { return _sharedDocData; }

// ── Init ──────────────────────────────────────────────────────────
(function _init() {
  if (!firebaseConfig?.projectId) return;
  try {
    firebase.initializeApp(firebaseConfig);
    _db = firebase.firestore();

    window._fbAuth = firebase.auth();
    window._googleProvider = new firebase.auth.GoogleAuthProvider();
    _googleProvider.addScope('email');
    _googleProvider.addScope('profile');

    _authPromise = new Promise(resolve => {
      const unsub = firebase.auth().onAuthStateChanged(user => {
        unsub();
        if (user) {
          console.log('[Firebase] Auth state: signed in as', user.uid, user.isAnonymous ? '(anonymous)' : user.email);
          resolve(user);
        } else {
          firebase.auth().signInAnonymously()
            .then(cred => { console.log('[Firebase] Anonymous auth succeeded, uid:', cred.user.uid); resolve(cred.user); })
            .catch(e => { console.warn('[Firebase] Anonymous auth failed:', e.message); resolve(null); });
        }
      });
    });

    // Load existing guidelines immediately — no need to wait for auth since
    // Firestore rules allow public reads. Auth is only required for writes.
    _db.collection('styleGuidelines').doc('current').get()
      .then(doc => {
        if (doc && doc.exists) {
          _guidelines    = doc.data().guidelines || '';
          _sharedDocData = doc.data();
          updateLearningLabel();
          console.log('[Firebase] Loaded existing guidelines from Firestore.');
        }
      })
      .catch(e => console.warn('[Firebase] Failed to load existing guidelines:', e.message));

  } catch (e) {
    console.warn('[Firebase] Init failed — logging disabled:', e.message);
  }
}());

// ── Toolbar label ─────────────────────────────────────────────────
// Called from firebase.js (on guidelines load/update) and from whiteboard.js
// (on strategy change, on manual guidelines edit, on page load).
function updateLearningLabel() {
  const label = document.getElementById('guidelines-label');
  if (!label) return;
  const strategy = getLearningStrategy();

  let text, active;
  if (strategy === 'shared') {
    text   = _guidelines ? 'Learning: shared' : 'Learning: building';
    active = !!_guidelines;
  } else if (strategy === 'manual') {
    const manual = (localStorage.getItem('manualGuidelines') || '').trim();
    text   = 'Learning: manual';
    active = !!manual;
  } else {
    text   = 'Learning: off';
    active = false;
  }

  label.textContent = text;
  label.className   = active ? 'guidelines-label-active' : 'guidelines-label-inactive';
}

// ── Guidelines getter (called per-Snap from whiteboard.js) ────────
function getStyleGuidelines() {
  const strategy = getLearningStrategy();
  if (strategy === 'shared') return _guidelines;
  if (strategy === 'manual') return (localStorage.getItem('manualGuidelines') || '').trim();
  return '';
}

// ── Firestore fetch (used by the modal Refresh button) ────────────
async function fetchSharedGuidelinesDoc() {
  if (!_db) return null;
  const doc = await _db.collection('styleGuidelines').doc('current').get();
  if (doc && doc.exists) {
    _guidelines    = doc.data().guidelines || '';
    _sharedDocData = doc.data();
    updateLearningLabel();
    return doc.data();
  }
  return null;
}

// ── Analysis ──────────────────────────────────────────────────────
async function _checkAndMaybeAnalyse() {
  if (!_db || _analysisRunning) return;
  try {
    await _authPromise;

    const guidelinesDoc = await _db.collection('styleGuidelines').doc('current').get();
    const totalCount    = guidelinesDoc.exists ? (guidelinesDoc.data().totalCount || 0) : 0;
    const lastCount     = parseInt(localStorage.getItem('lastAnalysisCount') || '0', 10);

    console.log(`[Firebase] Count check — totalCount: ${totalCount}, lastAnalysisCount: ${lastCount}, gap: ${totalCount - lastCount}, threshold: ${ANALYSIS_INTERVAL}`);

    if (totalCount - lastCount < ANALYSIS_INTERVAL) {
      console.log('[Firebase] Gap has not reached threshold yet — skipping analysis.');
      return;
    }

    console.log('[Firebase] Threshold reached — triggering style analysis.');
    _analysisRunning = true;
    try {
      await _runAnalysis(totalCount);
    } finally {
      _analysisRunning = false;
    }
  } catch (e) {
    _analysisRunning = false;
    console.error('[Firebase] _checkAndMaybeAnalyse failed:', e.message, e);
  }
}

async function _runAnalysis(totalCount) {
  console.log('[Firebase] Fetching all instructions from styleInstructions...');
  let snapshot;
  try {
    snapshot = await _db.collection('styleInstructions').get();
  } catch (e) {
    console.error('[Firebase] Failed to fetch styleInstructions:', e.message, e);
    return;
  }

  const instructions = snapshot.docs.map(d => d.data().instruction).filter(Boolean);
  console.log(`[Firebase] Running analysis on ${instructions.length} instructions:`, instructions);
  if (instructions.length === 0) {
    console.warn('[Firebase] No valid instructions found — aborting analysis.');
    return;
  }

  const prompt =
    'The following is a complete list of every instruction ever submitted by any user of this whiteboard application. ' +
    'Each instruction represents something a user typed to adjust or correct an AI-generated drawing — for example changing line thickness, resizing elements, adjusting positioning, or modifying font size. ' +
    'This is the full history of all user corrections across all sessions. ' +
    'Analyse this list and identify any recurring visual preferences around things like line thickness, shape size, font size, positioning, spacing, and layout. ' +
    'Ignore any instructions that are content-specific such as plot values or subject-specific requests. ' +
    'Return only a short paragraph of general style guidelines that should be applied to all future drawings by default — for example: ' +
    '\'Users consistently prefer thicker strokes, larger overall diagram size, and clearly legible font sizes. Diagrams should be centred with generous spacing between elements.\' ' +
    'Do not include any preamble or explanation, just the guidelines paragraph.\n\n' +
    instructions.map((inst, i) => `${i + 1}. ${inst}`).join('\n');

  console.log('[Firebase] Calling Claude API for style analysis...');
  let res;
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 300,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
  } catch (e) {
    console.error('[Firebase] Claude API fetch threw an error:', e.message, e);
    return;
  }

  if (!res.ok) {
    const errText = await res.text();
    console.error('[Firebase] Claude API returned an error — status:', res.status, 'body:', errText);
    return;
  }

  const data = await res.json();
  console.log('[Firebase] Claude raw response:', JSON.stringify(data));
  const newGuidelines = data.content[0].text.trim();
  console.log('[Firebase] Claude produced guidelines:', newGuidelines);

  console.log('[Firebase] Writing guidelines to styleGuidelines/current...');
  try {
    await _db.collection('styleGuidelines').doc('current').set({
      guidelines:  newGuidelines,
      lastUpdated: firebase.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
  } catch (e) {
    console.error('[Firebase] Failed to write styleGuidelines/current:', e.message, e);
    return;
  }

  _guidelines = newGuidelines;
  localStorage.setItem('lastAnalysisCount', String(totalCount));
  updateLearningLabel();
  console.log('[Firebase] Style guidelines updated successfully.');
}

// ── Session ID getter ─────────────────────────────────────────────
function getSessionId() { return _sessionId; }

// ── Snap Feedback ─────────────────────────────────────────────────

async function logSnapFeedback(entry) {
  if (!_db) return;
  try {
    await _authPromise;
    await _db.collection('snapFeedback').add({
      instruction: entry.instruction || '',
      preset:      entry.preset      || '',
      svgLength:   entry.svgLength   || 0,
      rating:      entry.rating,
      comment:     entry.comment     || '',
      sessionId:   _sessionId,
      timestamp:   firebase.firestore.FieldValue.serverTimestamp(),
    });
  } catch (e) {
    console.warn('[Firebase] logSnapFeedback failed silently:', e.message);
  }
}

async function getRecentFeedback(preset, limit) {
  if (!_db) return [];
  try {
    const snapshot = await _db.collection('snapFeedback')
      .where('preset', '==', preset)
      .orderBy('timestamp', 'desc')
      .limit(limit)
      .get();
    return snapshot.docs.map(d => d.data());
  } catch (e) {
    console.warn('[Firebase] getRecentFeedback failed silently:', e.message);
    return [];
  }
}

async function getAllFeedback(limit) {
  if (!_db) return [];
  try {
    const snapshot = await _db.collection('snapFeedback')
      .orderBy('timestamp', 'desc')
      .limit(limit)
      .get();
    return snapshot.docs.map(d => d.data());
  } catch (e) {
    console.warn('[Firebase] getAllFeedback failed silently:', e.message);
    return [];
  }
}

async function clearUserFeedback(sessionId) {
  if (!_db) return;
  try {
    await _authPromise;
    const snapshot = await _db.collection('snapFeedback')
      .where('sessionId', '==', sessionId)
      .get();
    const batch = _db.batch();
    snapshot.docs.forEach(doc => batch.delete(doc.ref));
    await batch.commit();
  } catch (e) {
    console.warn('[Firebase] clearUserFeedback failed silently:', e.message);
  }
}

async function getSessionFeedbackCounts(sessionId) {
  if (!_db) return { positive: 0, negative: 0 };
  try {
    const snapshot = await _db.collection('snapFeedback')
      .where('sessionId', '==', sessionId)
      .get();
    let positive = 0, negative = 0;
    snapshot.docs.forEach(d => {
      if (d.data().rating === 'positive') positive++;
      else negative++;
    });
    return { positive, negative };
  } catch (e) {
    return { positive: 0, negative: 0 };
  }
}

// ── Firebase diagnostics (call debugFirebase() from browser console) ──
async function debugFirebase() {
  console.group('[Firebase] Diagnostic');
  console.log('_db initialised:', !!_db);
  console.log('sessionId:', _sessionId);

  const user = firebase.auth().currentUser;
  console.log('currentUser:', user ? `uid=${user.uid} isAnonymous=${user.isAnonymous}` : 'null — NOT signed in');

  if (!user) {
    console.warn('Auth is null — this is why writes fail. Try: await firebase.auth().signInAnonymously()');
    console.groupEnd();
    return;
  }

  console.log('Attempting test write to snapFeedback...');
  try {
    const ref = await _db.collection('snapFeedback').add({
      instruction: '__debug_test__',
      preset: 'General',
      svgLength: 0,
      rating: 'positive',
      comment: '',
      sessionId: _sessionId,
      timestamp: firebase.firestore.FieldValue.serverTimestamp(),
    });
    console.log('Write SUCCEEDED — doc id:', ref.id);
    await ref.delete();
    console.log('Cleanup delete SUCCEEDED');
  } catch (e) {
    console.error('Write FAILED:', e.message);
  }
  console.groupEnd();
}

// ── Instruction logging ───────────────────────────────────────────
function logInstruction(instruction) {
  if (!instruction) return;
  // Only log when strategy is "shared" AND the user has opted in to contributing
  if (getLearningStrategy() !== 'shared') return;
  if (!getContributeToShared()) return;
  if (!_db) { console.warn('[Firebase] _db is null — not initialised'); return; }
  console.log('[Firebase] Attempting to log instruction:', instruction);

  _authPromise
    .then(() => {
      console.log('[Firebase] Auth ready — writing to styleInstructions...');
      return _db.collection('styleInstructions').add({
        instruction,
        sessionId: _sessionId,
        timestamp: firebase.firestore.FieldValue.serverTimestamp(),
      });
    })
    .then(() => {
      console.log('[Firebase] styleInstructions write succeeded — incrementing totalCount...');
      return _db.collection('styleGuidelines').doc('current').set(
        { totalCount: firebase.firestore.FieldValue.increment(1) },
        { merge: true }
      );
    })
    .then(() => {
      console.log('[Firebase] totalCount incremented — checking analysis threshold...');
      _checkAndMaybeAnalyse();
    })
    .catch(err => {
      console.error('[Firebase] logInstruction failed:', err.message, err);
    });
}
