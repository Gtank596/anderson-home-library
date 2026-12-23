'use strict';
let restorePhotos = [],
  restoreCatalog = null,
  importing = false;
function photoDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
// Downloading a backup first offers to protect it with a password.
$('#backup').onclick = () => {
  $('#backup-form').reset();
  $('#backup-message').textContent = '';
  $('#backup-dialog').showModal();
};
$('#backup-form').onsubmit = async (e) => {
  e.preventDefault();
  const form = e.currentTarget,
    password = form.elements.password.value,
    again = form.elements.again.value,
    message = $('#backup-message'),
    button = $('#backup-save');
  if (password || again) {
    if (password !== again) {
      message.textContent = 'The two passwords do not match.';
      return;
    }
    if (password.length < 8) {
      message.textContent = 'Use at least 8 characters, or leave both empty.';
      return;
    }
    if (!globalThis.crypto?.subtle) {
      message.textContent = 'Password protection is not available in this browser.';
      return;
    }
  }
  button.disabled = true;
  message.textContent = password ? 'Protecting the backup…' : '';
  try {
    if (await saveBackup(password)) {
      $('#backup-dialog').close();
      // This device has a backup as of now (keeping.js).
      if (typeof noteBackup === 'function') noteBackup();
    } else message.textContent = '';
  } catch (error) {
    message.textContent = 'Backup could not be created. ' + error.message;
  } finally {
    button.disabled = false;
  }
};
/** Builds the backup and saves it, encrypted when a password is given. Resolves to false if cancelled. */
async function saveBackup(password) {
  const db = await photoReady;
  let name = 'anderson-family-backup-' + todayForLoan(),
    photos;
  if (db) {
    photos = [];
    for (const [key, blob] of await readPhotos(db))
      photos.push({ key, image: await photoDataURL(blob) });
  } else {
    if (!confirm('Photos could not be read on this device. Download a catalog-only backup?'))
      return false;
    name = 'anderson-catalog-only';
  }
  const text = JSON.stringify({
    ...structuredClone(state),
    exportedAt: new Date().toISOString(),
    catalog: storedCatalog?.catalog,
    ...(photos ? { photos } : {}),
  });
  if (password)
    download(name + '.encrypted', await encryptBackup(text, password), 'application/octet-stream');
  else download(name + '.json', text, 'application/json');
  return true;
}
/** Asks for the password of a protected backup. Resolves to '' when the reader cancels. */
function askBackupPassword(problem) {
  const dialog = $('#unlock-dialog'),
    form = $('#unlock-form');
  form.reset();
  $('#unlock-message').textContent = problem || '';
  return new Promise((done) => {
    let answer = '';
    form.onsubmit = (e) => {
      e.preventDefault();
      answer = form.elements.password.value;
      dialog.close();
    };
    dialog.onclose = () => done(answer);
    dialog.showModal();
    form.elements.password.focus();
  });
}
/** The text of a chosen backup file, asking for its password if it is protected. Resolves to null if cancelled. */
async function readBackupFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isEncryptedBackup(bytes)) return new TextDecoder().decode(bytes);
  let problem = '';
  for (;;) {
    const password = await askBackupPassword(problem);
    if (!password) return null;
    try {
      return await decryptBackup(bytes, password);
    } catch (error) {
      problem = error.message;
    }
  }
}
async function decodeBackupPhotos(entries) {
  if (entries === undefined) return [];
  if (!Array.isArray(entries)) throw Error('Invalid photo list.');
  const seen = new Set(),
    photos = [];
  for (const p of entries) {
    if (
      typeof p?.key !== 'string' ||
      !p.key ||
      seen.has(p.key) ||
      typeof p.image !== 'string' ||
      !p.image.startsWith('data:image/jpeg;base64,')
    )
      throw Error('Invalid or duplicate photo entry.');
    seen.add(p.key);
    const raw = atob(p.image.slice('data:image/jpeg;base64,'.length));
    const blob = new Blob([Uint8Array.from(raw, (c) => c.charCodeAt(0))], { type: 'image/jpeg' });
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
    } finally {
      URL.revokeObjectURL(url);
    }
    photos.push([p.key, blob]);
  }
  return photos;
}
function archiveCounts(backup) {
  const sets = catalogSchemas(backup.collections);
  const names = new Map([['books', 'Books'], ...sets.map((s) => [s.id, s.name])]);
  const counts = new Map([...names.keys()].map((id) => [id, 0]));
  for (const r of backup.records)
    if (!r.deleted && !r.historicalOnly) {
      const id = r.collectionId || 'books';
      counts.set(id, counts.get(id) + 1);
    }
  return [...counts].map(([id, n]) => names.get(id) + ' · ' + n).join(' / ');
}
$('#import').onchange = async (e) => {
  const input = e.target,
    file = input.files[0];
  if (!file) return;
  if (typeof parentOnly === 'function' && parentOnly('Restoring a backup')) {
    input.value = '';
    return;
  }
  input.disabled = true;
  pendingImport = null;
  restorePhotos = [];
  try {
    const text = await readBackupFile(file);
    if (text === null) return;
    const backup = validateBackup(JSON.parse(text));
    const images = await decodeBackupPhotos(backup.photos);
    delete backup.photos;
    // A backup carries the catalog. It is loaded only onto a device that has none.
    restoreCatalog = !HANDOFF.revision && validCatalog(backup.catalog) ? backup.catalog : null;
    delete backup.catalog;
    const current = new Map(state.records.map((r) => [r.id, r]));
    const added = backup.records.filter((r) => !current.has(r.id));
    const changes = backup.records.filter(
      (r) => current.has(r.id) && JSON.stringify(r) !== JSON.stringify(current.get(r.id)),
    );
    const existing = images.filter(([key]) => photoUrls.has(key)).length;
    $('#import-summary').textContent =
      archiveCounts(backup) +
      ' / Photos · ' +
      images.length +
      '. ' +
      added.length +
      ' new copies and ' +
      changes.length +
      ' updated copies. ' +
      existing +
      ' existing photos share a key and will be replaced.' +
      (restoreCatalog ? ' The catalog in this backup will be loaded onto this device.' : '');
    $('#import-preview').textContent = JSON.stringify(
      {
        collections: backup.collections || [],
        wishes: backup.wishes || [],
        newCopies: added,
        updates: changes.map((r) => ({ before: current.get(r.id), after: r })),
      },
      null,
      2,
    );
    restorePhotos = images;
    pendingImport = backup;
    $('#import-dialog').showModal();
  } catch (error) {
    alert('Import rejected. ' + error.message);
  } finally {
    input.disabled = false;
    input.value = '';
  }
};
// A backup's photos are stored first, sealed, and its copies after them. If the photos
// cannot be stored, nothing of the backup is merged.
async function commitArchive(next, photos) {
  if (!photos.length) return commit(next);
  const db = await photoReady;
  if (!db) throw Error('Photo storage is unavailable.');
  // Their copies are saved a moment later, so a sync meanwhile leaves these alone.
  for (const [key] of photos) photosFresh.set(key, Date.now());
  await storePhotos(db, photos);
  if (!commit(next)) return false;
  for (const [key, blob] of photos) {
    const old = photoUrls.get(key);
    photoUrls.set(key, URL.createObjectURL(blob));
    if (old) URL.revokeObjectURL(old);
  }
  if (typeof photosChanged === 'function') photosChanged();
  return true;
}
$('#confirm-import').onclick = async () => {
  if (importing || !pendingImport) return;
  if (typeof parentOnly === 'function' && parentOnly('Restoring a backup')) return;
  const dialog = $('#import-dialog'),
    close = dialog.querySelector('.close'),
    button = $('#confirm-import');
  const block = (e) => e.preventDefault();
  dialog.addEventListener('cancel', block);
  importing = close.disabled = button.disabled = true;
  try {
    const next = mergedBackup();
    validateBackup(next);
    if (await commitArchive(next, restorePhotos)) {
      if (restoreCatalog) {
        await writeStoredCatalog({
          sha: null,
          source: 'backup',
          savedAt: new Date().toISOString(),
          catalog: restoreCatalog,
        });
        location.reload();
        return;
      }
      dialog.close();
      options();
      render();
    }
  } catch (error) {
    alert('Could not restore backup. ' + error.message);
  } finally {
    importing = close.disabled = button.disabled = false;
    dialog.removeEventListener('cancel', block);
  }
};
$('#import-dialog').addEventListener('close', () => {
  pendingImport = null;
  restorePhotos = [];
  restoreCatalog = null;
});
