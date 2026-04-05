// storage.js — delegates to SketchStorage (Firestore-backed)
// The DriveStorage implementation has been removed.
// SketchStorage is defined in sketch-storage.js.

const Storage = {
  list()                       { return SketchStorage.list(); },
  create(name, dataURL)        { return SketchStorage.create(name, dataURL); },
  save(fileId, name, dataURL)  { return SketchStorage.save(fileId, name, dataURL); },
  load(fileId)                 { return SketchStorage.load(fileId); },
  rename(fileId, name)         { return SketchStorage.rename(fileId, name); },
  remove(fileId)               { return SketchStorage.remove(fileId); },
};
