// sketch-storage.js — Firestore-backed sketch persistence
// Requires: _db from firebase.js, firebase.auth() for current user

const SketchStorage = (() => {

  function _uid() {
    const u = firebase.auth().currentUser;
    if (!u || u.isAnonymous) throw new Error('Must be signed in to save sketches');
    return u.uid;
  }

  function _userName() {
    const u = firebase.auth().currentUser;
    return (u && u.displayName) || (u && u.email) || 'User';
  }

  // Returns [{ id, name, updatedAt, ownerId }] sorted by updatedAt desc
  async function list() {
    const uid = _uid();
    const owned = await _db.collection('sketches')
      .where('ownerId', '==', uid)
      .orderBy('updatedAt', 'desc')
      .get();
    const collab = await _db.collection('sketches')
      .where('collaborators', 'array-contains', uid)
      .orderBy('updatedAt', 'desc')
      .get();
    const seen = new Set();
    const results = [];
    [...owned.docs, ...collab.docs].forEach(doc => {
      if (!seen.has(doc.id)) {
        seen.add(doc.id);
        results.push({ id: doc.id, ...doc.data() });
      }
    });
    results.sort((a, b) => {
      const ta = a.updatedAt && a.updatedAt.toMillis ? a.updatedAt.toMillis() : 0;
      const tb = b.updatedAt && b.updatedAt.toMillis ? b.updatedAt.toMillis() : 0;
      return tb - ta;
    });
    return results;
  }

  // Create a new sketch; returns { id, name }
  async function create(name, canvasDataUrl) {
    const uid = _uid();
    const ref = _db.collection('sketches').doc();
    const now = firebase.firestore.FieldValue.serverTimestamp();
    await ref.set({
      ownerId:            uid,
      ownerName:          _userName(),
      title:              name,
      name:               name,
      canvasDataUrl,
      createdAt:          now,
      updatedAt:          now,
      collaborators:      [],
      collaboratorRoles:  {},
    });
    return { id: ref.id, name };
  }

  // Update canvas data (and name) of existing sketch
  async function save(sketchId, name, canvasDataUrl) {
    await _db.collection('sketches').doc(sketchId).update({
      canvasDataUrl,
      name,
      title:     name,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
  }

  // Returns the canvasDataUrl or null
  async function load(sketchId) {
    const doc = await _db.collection('sketches').doc(sketchId).get();
    if (!doc.exists) return null;
    return doc.data().canvasDataUrl || null;
  }

  async function rename(sketchId, newName) {
    await _db.collection('sketches').doc(sketchId).update({
      name:      newName,
      title:     newName,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
  }

  async function remove(sketchId) {
    await _db.collection('sketches').doc(sketchId).delete();
  }

  return { list, create, save, load, rename, remove };
})();
