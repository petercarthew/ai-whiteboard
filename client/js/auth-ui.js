// ── Auth UI, file management, save/load ──────────────────────────

let _saveTimer         = null;
let _currentSketchId   = null;
let _currentSketchName = 'Untitled';

// ── Helpers ─────────────────────────────────────────────────────

function setSaveStatus(msg) {
  const el = document.getElementById('save-status');
  if (el) el.textContent = msg;
}

function setSketchNameDisplay(name) {
  const el = document.getElementById('sketch-name-display');
  if (el) el.textContent = name;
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
  const user = firebase.auth().currentUser;
  if (!user || user.isAnonymous || !_currentSketchId) return;
  setSaveStatus('unsaved');
  clearTimeout(_saveTimer);
  _saveTimer = setTimeout(doSave, 2000);
}

async function doSave() {
  const user = firebase.auth().currentUser;
  if (!user || user.isAnonymous) return;
  const btn = document.getElementById('save-btn');
  if (btn) btn.disabled = true;
  setSaveStatus('saving\u2026');
  try {
    const dataURL = canvas.toDataURL('image/png');
    if (_currentSketchId) {
      await SketchStorage.save(_currentSketchId, _currentSketchName, dataURL);
    } else {
      const input = prompt('Name this sketch:', _currentSketchName);
      if (input === null) { setSaveStatus(''); return; }
      const name   = input.trim() || 'Untitled';
      const sketch = await SketchStorage.create(name, dataURL);
      _currentSketchId   = sketch.id;
      _currentSketchName = sketch.name;
      setSketchNameDisplay(sketch.name);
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

// Open a specific sketch by Firestore document ID
async function openSketch(fileId, name) {
  if (_currentSketchId && _currentSketchId !== fileId) {
    clearTimeout(_saveTimer);
    await doSave();
  }
  setSaveStatus('loading\u2026');
  try {
    const dataURL = await SketchStorage.load(fileId);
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

function handleLogin()  { openAuthModal(); }
function handleSave()   { clearTimeout(_saveTimer); doSave(); }

function handleLogout() {
  clearTimeout(_saveTimer);
  firebase.auth().signOut();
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
  const user = firebase.auth().currentUser;
  if (!user || user.isAnonymous) return;
  const newName = prompt('Sketch name:', _currentSketchName);
  if (!newName || newName.trim() === _currentSketchName) return;
  const name = newName.trim();
  _currentSketchName = name;
  setSketchNameDisplay(name);
  if (_currentSketchId) {
    try { await SketchStorage.rename(_currentSketchId, name); }
    catch (e) { console.error('[Storage] Rename failed:', e); }
  }
}

// ── Files panel ──────────────────────────────────────────────────

async function openFilesPanel() {
  document.getElementById('files-modal').style.display = 'flex';
  document.getElementById('files-list').innerHTML = '<p class="files-msg">Loading\u2026</p>';
  try {
    renderFilesList(await SketchStorage.list());
  } catch (e) {
    const msg = e.message || 'Failed to load sketches.';
    document.getElementById('files-list').innerHTML = `<p class="files-msg">${msg}</p>`;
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
        <span class="sketch-item-date">${formatTimestamp(s.updatedAt)}</span>
      </div>
      <button class="sketch-del-btn" data-action="delete" title="Delete">\uD83D\uDDD1</button>
    </div>`).join('');
}

async function handleDeleteSketch(fileId, name) {
  if (!confirm(`Delete "${name}"?\nThis cannot be undone.`)) return;
  try {
    await SketchStorage.remove(fileId);
    if (fileId === _currentSketchId) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      _currentSketchId   = null;
      _currentSketchName = 'Untitled';
      setSketchNameDisplay('Untitled');
    }
    renderFilesList(await SketchStorage.list());
  } catch (e) {
    alert('Delete failed: ' + e.message);
  }
}

// ── Auth UI ──────────────────────────────────────────────────────

function updateAuthUI(user) {
  const authArea = document.getElementById('auth-area');
  const loginBtn = document.getElementById('login-btn');
  const userInfo = document.getElementById('user-info');
  const avatarImg     = document.getElementById('user-avatar');
  const avatarInitial = document.getElementById('user-avatar-initial');
  const notice   = document.getElementById('auth-notice');

  if (authArea) authArea.style.display = 'flex';
  document.getElementById('auth-sep').style.display = '';

  if (user && !user.isAnonymous) {
    loginBtn.style.display = 'none';
    userInfo.style.display = 'flex';
    const displayName = user.displayName || user.email || 'User';
    document.getElementById('user-name').textContent     = displayName;
    document.getElementById('storage-label').textContent = '\u2601 Firestore';
    if (user.photoURL) {
      avatarImg.src = user.photoURL;
      avatarImg.style.display = '';
      if (avatarInitial) avatarInitial.style.display = 'none';
    } else {
      avatarImg.style.display = 'none';
      if (avatarInitial) {
        avatarInitial.textContent = (displayName[0] || 'U').toUpperCase();
        avatarInitial.style.display = '';
      }
    }
    setSketchNameDisplay(_currentSketchName);
    if (notice) { notice.textContent = ''; notice.style.display = 'none'; }
    // Enable collaboration button
    const collabBtn = document.getElementById('collab-btn');
    if (collabBtn) { collabBtn.disabled = false; collabBtn.title = ''; collabBtn.style.opacity = ''; }
  } else {
    loginBtn.style.display = '';
    userInfo.style.display = 'none';
    setSaveStatus('');
    _currentSketchId   = null;
    _currentSketchName = 'Untitled';
    if (notice) {
      notice.textContent = 'You are using the whiteboard anonymously. Sign in to save sketches and collaborate.';
      notice.className   = 'auth-anon';
      notice.style.display = 'block';
    }
    // Disable collaboration button for signed-out users
    const collabBtn = document.getElementById('collab-btn');
    if (collabBtn) {
      collabBtn.disabled = true;
      collabBtn.title = 'Sign in to collaborate';
      collabBtn.style.opacity = '0.4';
    }
  }
  resizeCanvas();
}
