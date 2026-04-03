// ── Auth UI, file management, save/load ──────────────────────────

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
