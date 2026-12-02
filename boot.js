'use strict';
// Starts the app.
//
// The catalog is private, so it is not part of the published site. Each device
// keeps its own copy, loaded from the family's private repository or from a
// backup, and keeps it sealed (see vault.js). This script signs the reader in
// when the device is sealed, reads the device's copy, then runs the app's
// scripts in the order index.html lists them.
//
// A device that holds nothing yet, or holds a library saved before sealing
// existed, starts the app straight away. The app then shows its own sign-in
// screen, and seals the device once GitHub has accepted the password.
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
/** The catalog saved on this device: { sha, source, savedAt, catalog }, or null. */
const readStoredCatalog = () => readDeviceNote('current');
/** Saves a catalog on this device. It takes effect the next time the page loads. */
const writeStoredCatalog = (entry) => writeDeviceNote('current', entry);
// What this device has saved, for the sync and backup code to compare against.
let storedCatalog = null;

/**
 * Asks for the password of a sealed device, using the sign-in form already on the page.
 * Resolves once the device is open. A reset reloads the page instead.
 */
function signInToOpen() {
  const find = (selector) => document.querySelector(selector);
  const form = find('#sync-form'),
    status = find('#sync-status'),
    button = find('#sync-submit'),
    title = document.title;
  document.title = 'Sign in · ' + title;
  find('#sync-repo').value = deviceVault.repo;
  // The catalog was just loaded and the page reloaded itself: say why it asks again.
  try {
    if (sessionStorage.getItem(legacyStateKey + '-catalog-loaded')) {
      sessionStorage.removeItem(legacyStateKey + '-catalog-loaded');
      status.textContent = 'Catalog loaded. Sign in once more to open the library.';
    }
  } catch {}
  // Signing in opens the device with or without a connection; the button says which.
  const label = () => {
    button.textContent = navigator.onLine === false ? 'Use offline' : 'Sign In';
  };
  label();
  addEventListener('online', label);
  addEventListener('offline', label);
  find('#reset-device-button').onclick = async () => {
    const waiting = deviceVault.pending
      ? ' ' +
        deviceVault.pending +
        (deviceVault.pending === 1 ? ' change' : ' changes') +
        ' made on this device had not been shared and will be lost.'
      : '';
    if (
      !confirm(
        'Reset this device? Its saved library and photos are removed, and loaded again from the family’s repository at the next sign-in.' +
          waiting,
      )
    )
      return;
    await deviceVault.reset();
    location.reload();
  };
  return new Promise((resolve) => {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const password = find('#sync-token').value.trim();
      if (!password) return;
      button.disabled = true;
      status.textContent = 'Opening the library…';
      let opened = false;
      try {
        opened = await deviceVault.unlock(password);
      } catch {}
      button.disabled = false;
      if (!opened) {
        status.textContent = 'That password does not open the library saved on this device.';
        find('#reset-device').hidden = false;
        return;
      }
      find('#sync-token').value = '';
      find('#reset-device').hidden = true;
      status.textContent = '';
      removeEventListener('online', label);
      removeEventListener('offline', label);
      button.textContent = 'Sign In';
      form.onsubmit = null;
      document.title = title;
      resolve();
    };
  });
}

(async () => {
  await deviceVault.start();
  if (deviceVault.status === 'locked') await signInToOpen();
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
  // Anything still stored readable from before sealing existed is sealed now.
  if (deviceVault.status === 'open') deviceVault.finishSealing().catch(() => {});
})();
