'use strict';
// Starts the app.
//
// The catalog is private, so it is not part of the published site. Each device
// keeps its own copy, loaded from the family's private repository or from a
// backup (see Backups & sharing). This script reads that copy from the
// device's storage, then runs the app's scripts in the order index.html lists
// them. With no copy on the device, the app starts with an empty library.
const catalogDatabase = 'anderson-library-catalog';
function openCatalogStore() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(catalogDatabase, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('catalog');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}
/** Something this device keeps for itself under a name, or null. */
async function readDeviceNote(name) {
  const db = await openCatalogStore();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction('catalog').objectStore('catalog').get(name);
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}
async function writeDeviceNote(name, value) {
  const db = await openCatalogStore();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction('catalog', 'readwrite');
      tx.objectStore('catalog').put(value, name);
      tx.oncomplete = resolve;
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
/** The catalog saved on this device: { sha, source, savedAt, catalog }, or null. */
const readStoredCatalog = () => readDeviceNote('current');
/** Saves a catalog on this device. It takes effect the next time the page loads. */
const writeStoredCatalog = (entry) => writeDeviceNote('current', entry);
/** Whether a value has the shape of a catalog file (anderson-library-catalog.json). */
function validCatalog(c) {
  const lists = ['placements', 'review', 'ownerDetails', 'displayNotes', 'historicalOnly', 'added'];
  return (
    !!c &&
    c.version === 1 &&
    Array.isArray(c.library?.books) &&
    c.library.books.every((b) => b && typeof b === 'object' && Number.isInteger(b._source_row)) &&
    !!c.library.audits &&
    typeof c.library.audits === 'object' &&
    Array.isArray(c.library.files) &&
    typeof c.handoff?.revision === 'string' &&
    !!c.handoff.rows &&
    typeof c.handoff.rows === 'object' &&
    lists.every((key) => Array.isArray(c.handoff[key]))
  );
}
const emptyCatalog = () => ({
  version: 1,
  library: { books: [], audits: {}, files: [] },
  handoff: {
    revision: null,
    rows: {},
    historicalOnly: [],
    added: [],
    placements: [],
    review: [],
    ownerDetails: [],
    displayNotes: [],
    directOwnerConfirmation: null,
    identityGroups: [],
  },
});
// What this device has saved, for the sync and backup code to compare against.
let storedCatalog = null;
(async () => {
  try {
    const entry = await readStoredCatalog();
    if (entry && validCatalog(entry.catalog)) storedCatalog = entry;
  } catch {
    // Storage is unavailable (a private window, for instance): start empty.
  }
  const catalog = storedCatalog?.catalog ?? emptyCatalog();
  globalThis.LIBRARY_DATA = catalog.library;
  globalThis.HANDOFF_OVERLAY = catalog.handoff;
  // The scripts are listed in index.html as preload links, so they are already
  // downloading. `async = false` runs them in that order.
  for (const link of document.querySelectorAll('link[rel="preload"][as="script"]')) {
    const script = document.createElement('script');
    script.src = link.getAttribute('href');
    script.async = false;
    document.head.append(script);
  }
})();
