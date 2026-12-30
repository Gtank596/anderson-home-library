'use strict';
// Shares photos between the family's devices, through the private repository.
//
// Each photo is one file in the repository's `photos` folder. A sync compares
// three lists of fingerprints: the photos on this device, the files in the
// folder, and what the two held the last time they agreed. From those it works
// out which photos to send and which to fetch. A photo missing on one side is
// copied across, with one exception: a photo of something from another collection
// that no copy uses any more, because a new one took its place, is taken out of the
// folder and off every device. (A book's photo keeps its name when it is replaced, so
// the new one simply takes over the file.) GitHub keeps what a file used to be in the
// repository's history all the same, so a new photo waits two minutes before it is
// sent: one taken again straight away never gets there.
//
// While nothing has changed on either side, a sync asks GitHub for nothing extra.
const photoFolder = 'photos';
const photoBatch = 60; // photos sent or fetched in one sync; the rest follow in the next

/** The file a photo is kept in: its key, made safe for a file name. */
function photoFileName(key) {
  const text = btoa(String.fromCharCode(...new TextEncoder().encode(key)));
  return text.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') + '.jpg';
}
/** The photo key a file stands for, or null when the file is not one of ours. */
function photoKeyFromFile(name) {
  const match = /^([A-Za-z0-9_-]+)\.jpg$/.exec(name);
  if (!match) return null;
  try {
    const text = atob(match[1].replace(/-/g, '+').replace(/_/g, '/'));
    const key = new TextDecoder('utf-8', { fatal: true }).decode(
      Uint8Array.from(text, (c) => c.charCodeAt(0)),
    );
    return key && photoFileName(key) === name ? key : null;
  } catch {
    return null;
  }
}
/** The fingerprint Git gives a file's contents, so local photos can be compared with the repository's. */
async function gitBlobSha(bytes) {
  const head = new TextEncoder().encode('blob ' + bytes.length + '\0');
  const all = new Uint8Array(head.length + bytes.length);
  all.set(head);
  all.set(bytes, head.length);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', all));
  return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('');
}
/**
 * Which photos to send and which to fetch. Each argument maps file name to fingerprint:
 * `local` is this device, `remote` the repository, `base` what both held when last in step.
 */
function photoPlan(local, remote, base) {
  const upload = [],
    download = [];
  for (const name of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const mine = local[name],
      theirs = remote[name],
      before = base[name];
    if (mine === theirs) continue;
    if (mine === undefined) download.push(name);
    else if (theirs === undefined) upload.push(name);
    else if (mine === before) download.push(name);
    else if (theirs === before) upload.push(name);
    // Both sides replaced the picture: the shared one wins, so every device ends up the same.
    else download.push(name);
  }
  return { upload: upload.sort(), download: download.sort() };
}

/** The photos that copies from other collections use, archived copies included. */
function itemPhotosInUse(records) {
  const used = new Set();
  for (const r of records)
    if (r.collectionId)
      for (const value of Object.values(r.data || {}))
        if (typeof value !== 'string') continue;
        // A photo field holds the key itself; a recipe's text names its photos among the
        // lines (recipes.js).
        else if (value.startsWith('item-photo/')) used.add(value);
        else for (const key of value.match(/item-photo\/[0-9a-f-]{36}/g) || []) used.add(key);
  return used;
}
/** Whether a photo has been replaced and nothing uses it. A book's photo never is. */
const isSparePhoto = (key, used) => key.startsWith('item-photo/') && !used.has(key);

// A new session compares once; after that, only when something changed.
let photosDirty = true;
const photoShas = new Map();
// The photos saved on this device and not sent yet, with when each was saved.
const photosFresh = new Map();
const photoWait = 120000;
const photoIsFresh = (key, now = Date.now()) => now - (photosFresh.get(key) ?? 0) < photoWait;
/** Called whenever a photo is saved on this device. */
function photosChanged(key) {
  photosDirty = true;
  if (key) {
    photoShas.delete(key);
    photosFresh.set(key, Date.now());
  } else photoShas.clear();
  if (typeof syncStateChanged === 'function') syncStateChanged();
}
const storePhoto = (db, key, blob) => storePhotos(db, [[key, blob]]);
/**
 * Brings this device's photos and the repository's `photos` folder into step.
 * `api` reaches the repository ({ repo, get(path), put(path, body), remove(path, body) });
 * `listing` is the repository's top-level file list, already fetched by the sync; `say`
 * reports progress; `now` sends new photos without their usual wait.
 * Resolves to { sent, fetched, more }, or null when there was nothing to compare.
 *
 * It runs once the catalog is in step, and the file list is older than that catalog. So
 * every photo in the folder was already in use by the catalog this device has just read,
 * unless it has been replaced since.
 */
async function syncPhotos(api, listing, say, now = false) {
  const db = await photoReady;
  if (!db) return null;
  const folder = Array.isArray(listing)
    ? listing.find((f) => f.name === photoFolder && f.type === 'dir')
    : null;
  let base = await readDeviceNote('photo-sync').catch(() => null);
  if (!base || base.repo !== api.repo) base = { repo: api.repo, tree: null, files: {} };
  if (!photosDirty && (folder?.sha ?? null) === base.tree) return null;

  const remote = {};
  if (folder) {
    const tree = await api.get('/git/trees/' + folder.sha);
    if (tree.truncated) throw Error('There are too many photos to list.');
    for (const f of tree.tree)
      if (f.type === 'blob' && photoKeyFromFile(f.path)) remote[f.path] = f.sha;
  }
  const local = {},
    blobs = new Map();
  for (const [key, blob] of await readPhotos(db)) {
    let sha = photoShas.get(key);
    if (!sha) {
      sha = await gitBlobSha(new Uint8Array(await blob.arrayBuffer()));
      photoShas.set(key, sha);
    }
    local[photoFileName(key)] = sha;
    blobs.set(photoFileName(key), blob);
  }

  // What has been replaced goes from the folder and from this device, and is never sent.
  const used = itemPhotosInUse(state.records),
    spare = (name) => isSparePhoto(photoKeyFromFile(name), used);
  let removed = 0,
    left = 0;
  for (const name of Object.keys(remote).filter(spare)) {
    if (removed < photoBatch) {
      await api.remove('/contents/' + photoFolder + '/' + name, {
        message: 'Remove a replaced library photo',
        sha: remote[name],
      });
      removed++;
    } else left++;
    delete remote[name];
  }
  const gone = Object.keys(local).filter(spare);
  for (const name of gone) delete local[name];
  // One saved a moment ago may belong to a copy that is just being saved.
  await dropPhotos(
    db,
    gone.map(photoKeyFromFile).filter((key) => !photoIsFresh(key)),
  );

  const plan = photoPlan(local, remote, base.files);
  const waiting = plan.upload.filter((name) => !now && photoIsFresh(photoKeyFromFile(name)));
  plan.upload = plan.upload.filter((name) => !waiting.includes(name));
  const total = plan.upload.length + plan.download.length;
  const files = {};
  // A photo has been shared, unless it was taken again while that was happening.
  const shared = (name) => {
    const key = photoKeyFromFile(name);
    if (photoShas.get(key) === local[name]) photosFresh.delete(key);
  };
  for (const name of Object.keys(local))
    if (local[name] === remote[name]) {
      files[name] = local[name];
      shared(name);
    }
  let step = 0,
    sent = 0,
    fetched = 0;
  for (const name of plan.download.slice(0, photoBatch)) {
    say('Sharing photos: ' + ++step + ' of ' + total + '…');
    const file = await api.get('/git/blobs/' + remote[name]);
    if (file.encoding !== 'base64') continue;
    const bytes = Uint8Array.from(atob(file.content.replace(/\s/g, '')), (c) => c.charCodeAt(0));
    const key = photoKeyFromFile(name),
      blob = new Blob([bytes], { type: 'image/jpeg' });
    await storePhoto(db, key, blob);
    const old = photoUrls.get(key);
    photoUrls.set(key, URL.createObjectURL(blob));
    if (old) URL.revokeObjectURL(old);
    photoShas.set(key, remote[name]);
    files[name] = remote[name];
    fetched++;
  }
  for (const name of plan.upload.slice(0, photoBatch - fetched)) {
    say('Sharing photos: ' + ++step + ' of ' + total + '…');
    await api.put('/contents/' + photoFolder + '/' + name, {
      message: 'Add a library photo',
      content: (await photoDataURL(blobs.get(name))).split(',')[1],
      ...(remote[name] ? { sha: remote[name] } : {}),
    });
    files[name] = local[name];
    shared(name);
    sent++;
  }
  const more = sent + fetched < total || left > 0 || waiting.length > 0;
  // A replacement that has not been sent yet is measured against what it replaces next
  // time too; without that, the old picture would come back over it.
  for (const name of [...waiting, ...plan.upload, ...plan.download])
    if (!files[name] && base.files[name]) files[name] = base.files[name];
  // After sending, the folder's own fingerprint has changed; the next sync reads it afresh.
  await writeDeviceNote('photo-sync', {
    repo: api.repo,
    tree: sent || removed || more ? null : (folder?.sha ?? null),
    files,
  });
  // A photo saved while this was running is still to be sent.
  photosDirty = more || photosFresh.size > 0;
  if (fetched) render();
  return { sent, fetched, more };
}
