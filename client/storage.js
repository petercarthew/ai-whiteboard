// storage.js — Persistent storage providers
// Requires: Auth from auth.js, STORAGE_PROVIDER from config.js.
//
// To add a new provider:
//   1. Implement an object with { list, create, save, load, rename, remove }
//   2. Add a case to Storage._p() below.

// ── Google Drive (appDataFolder) ─────────────────────────────────
// Each sketch is a separate Drive file tagged with appProperties so
// they can be listed without downloading their content.

const DriveStorage = (() => {
  const PROP_KEY = 'wbSketch';
  const PROP_VAL = 'true';

  function h(extra = {}) {
    return { Authorization: 'Bearer ' + Auth.token(), ...extra };
  }

  // Returns [{ id, name, modifiedTime }] sorted newest-first
  async function list() {
    const qs = new URLSearchParams({
      spaces:   'appDataFolder',
      q:        `appProperties has { key='${PROP_KEY}' and value='${PROP_VAL}' }`,
      fields:   'files(id,name,modifiedTime)',
      orderBy:  'modifiedTime desc',
      pageSize: '100',
    });
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files?${qs}`,
      { headers: h() },
    );
    if (!res.ok) throw new Error('Drive list failed: ' + res.status);
    return (await res.json()).files ?? [];
  }

  // Create a new sketch file; returns { id, name, modifiedTime }
  async function create(name, dataURL) {
    const payload  = JSON.stringify({ v: 2, image: dataURL });
    const boundary = 'wbnd';
    const meta     = JSON.stringify({
      name,
      parents:       ['appDataFolder'],
      appProperties: { [PROP_KEY]: PROP_VAL },
    });
    const body = [
      `--${boundary}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      meta,
      `--${boundary}`,
      'Content-Type: application/json',
      '',
      payload,
      `--${boundary}--`,
    ].join('\r\n');

    const res = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime',
      { method: 'POST', headers: h({ 'Content-Type': `multipart/related; boundary=${boundary}` }), body },
    );
    if (!res.ok) throw new Error('Drive create failed: ' + res.status);
    return res.json();
  }

  // Overwrite the image data of an existing sketch
  async function save(fileId, dataURL) {
    const payload = JSON.stringify({ v: 2, image: dataURL });
    const res = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media`,
      { method: 'PATCH', headers: h({ 'Content-Type': 'application/json' }), body: payload },
    );
    if (!res.ok) throw new Error('Drive save failed: ' + res.status);
  }

  // Returns the dataURL string, or null if not found
  async function load(fileId) {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
      { headers: h() },
    );
    if (!res.ok) return null;
    const data = await res.json();
    return data.image ?? null;
  }

  // Rename a sketch (updates the Drive file's display name)
  async function rename(fileId, newName) {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${fileId}`,
      { method: 'PATCH', headers: h({ 'Content-Type': 'application/json' }), body: JSON.stringify({ name: newName }) },
    );
    if (!res.ok) throw new Error('Drive rename failed: ' + res.status);
  }

  // Permanently delete a sketch
  async function remove(fileId) {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${fileId}`,
      { method: 'DELETE', headers: h() },
    );
    if (!res.ok) throw new Error('Drive delete failed: ' + res.status);
  }

  return { list, create, save, load, rename, remove };
})();

// ── Storage facade ────────────────────────────────────────────────

const Storage = {
  _p() {
    if (typeof STORAGE_PROVIDER === 'undefined' || STORAGE_PROVIDER === 'none') return null;
    if (STORAGE_PROVIDER === 'google-drive') return DriveStorage;
    console.warn('[Storage] Unknown STORAGE_PROVIDER:', STORAGE_PROVIDER);
    return null;
  },
  list()                 { return this._p()?.list()                   ?? Promise.resolve([]); },
  create(name, dataURL)  { return this._p()?.create(name, dataURL); },
  save(fileId, dataURL)  { return this._p()?.save(fileId, dataURL); },
  load(fileId)           { return this._p()?.load(fileId); },
  rename(fileId, name)   { return this._p()?.rename(fileId, name); },
  remove(fileId)         { return this._p()?.remove(fileId); },
};
