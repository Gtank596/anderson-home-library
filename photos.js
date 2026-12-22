'use strict';
const photoTypes = ['Cover', 'Spine', 'Sprayed edges'];
const photoUrls = new Map();
const photoKey = (id, type) => id + '/' + type;
function copyThumbnail(id) {
  for (const type of photoTypes) {
    const url = photoUrls.get(photoKey(id, type));
    if (url) return '<img class="copy-thumbnail" src="' + url + '" alt="' + esc(type) + ' photo">';
  }
  return '';
}
function photoDatabase() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('anderson-copy-photos', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('photos');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}
/** Every entry in the photo store exactly as stored: [key, value] pairs. */
function storedPhotos(db) {
  return new Promise((resolve, reject) => {
    const entries = [],
      tx = db.transaction('photos'),
      request = tx.objectStore('photos').openCursor();
    request.onsuccess = () => {
      const c = request.result;
      if (c) {
        entries.push([c.key, c.value]);
        c.continue();
      }
    };
    tx.oncomplete = () => resolve(entries);
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}
/** Every photo on this device as a picture: [key, Blob] pairs. */
async function readPhotos(db) {
  const photos = [];
  for (const [key, value] of await storedPhotos(db))
    photos.push([key, await deviceVault.openPhoto(key, value)]);
  return photos;
}
/**
 * Puts pictures in the photo store, sealed. Sealing takes a moment and a storage
 * transaction will not wait for it, so everything is sealed before the transaction opens.
 */
async function storePhotos(db, entries) {
  const sealed = [];
  for (const [key, blob] of entries) sealed.push([key, await deviceVault.sealPhoto(key, blob)]);
  await new Promise((resolve, reject) => {
    const tx = db.transaction('photos', 'readwrite'),
      store = tx.objectStore('photos');
    for (const [key, value] of sealed) store.put(value, key);
    tx.oncomplete = resolve;
    tx.onabort = tx.onerror = () => reject(tx.error || Error('Photos could not be saved.'));
  });
}
/** Takes photos off this device. */
async function dropPhotos(db, keys) {
  if (!keys.length) return;
  await new Promise((resolve, reject) => {
    const tx = db.transaction('photos', 'readwrite'),
      store = tx.objectStore('photos');
    for (const key of keys) store.delete(key);
    tx.oncomplete = resolve;
    tx.onabort = tx.onerror = () => reject(tx.error || Error('A photo could not be removed.'));
  });
  for (const key of keys) {
    const url = photoUrls.get(key);
    photoUrls.delete(key);
    if (url) URL.revokeObjectURL(url);
    if (typeof photoShas !== 'undefined') photoShas.delete(key);
    if (typeof photosFresh !== 'undefined') photosFresh.delete(key);
  }
}
/** Seals any photo still stored readable, from before this device was sealed. */
async function sealStoredPhotos() {
  const db = await photoReady;
  if (!db || deviceVault.status !== 'open') return;
  const plain = (await storedPhotos(db)).filter(([, value]) => value instanceof Blob);
  if (plain.length) await storePhotos(db, plain);
}
const photoReady = photoDatabase()
  .then(async (db) => {
    for (const [key, blob] of await readPhotos(db)) photoUrls.set(key, URL.createObjectURL(blob));
    if (photoUrls.size) render();
    return db;
  })
  .catch(() => null);
photoReady.then(() => sealStoredPhotos()).catch(() => {});
async function resizePhoto(file) {
  const img = new Image(),
    url = URL.createObjectURL(file);
  try {
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(Error())), 'image/jpeg', 0.85),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
function showCopyPhotos(id) {
  const panel = $('#copy-photos');
  panel.innerHTML =
    '<div class="edition-gallery"></div><details><summary>Add an edition photo</summary><form class="photo-form"><label>Photo of<select name="kind">' +
    photoTypes.map((k) => '<option>' + k + '</option>').join('') +
    '</select></label><button type="button" class="snap-button" data-camera>Use the camera</button><label>Or choose a picture<input name="image" type="file" accept="image/*" required></label><button>Save photo</button><p class="small">Family backups include photos saved on this device. Select a photo to download it individually.</p></form></details><p role="status"></p>';
  const form = panel.querySelector('form'),
    status = panel.querySelector('[role=status]');
  function gallery() {
    panel.querySelector('.edition-gallery').innerHTML = photoTypes
      .map((type) => {
        const url = photoUrls.get(photoKey(id, type));
        return url
          ? '<a href="' +
              url +
              '" download="' +
              esc(id + '-' + type) +
              '.jpg"><img src="' +
              url +
              '" alt="' +
              esc(type) +
              '"><span>' +
              esc(type) +
              '</span></a>'
          : '';
      })
      .join('');
  }
  photoReady.then(gallery);
  if (typeof offerCover === 'function') photoReady.then(() => offerCover(id, panel, gallery));
  // The library's own camera (camera.js); the photo is saved as soon as it is used.
  form.querySelector('[data-camera]').onclick = () => {
    const copy = state.records.find((r) => r.id === id);
    cameraInto(
      form.elements.image,
      { title: copyTitle(copy), kinds: photoTypes, kind: form.elements.kind.value },
      (kind) => {
        form.elements.kind.value = kind;
        form.requestSubmit();
      },
    );
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const file = form.elements.image.files[0];
    if (!file) return;
    if (typeof parentOnly === 'function' && parentOnly('Changing a photo')) return form.reset();
    const key = photoKey(id, form.elements.kind.value);
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      const db = await photoReady;
      if (!db) throw Error();
      const blob = await resizePhoto(file);
      await storePhotos(db, [[key, blob]]);
      const old = photoUrls.get(key);
      photoUrls.set(key, URL.createObjectURL(blob));
      if (old) URL.revokeObjectURL(old);
      gallery();
      if (typeof photosChanged === 'function') photosChanged(key);
      form.reset();
      status.textContent = 'Photo saved on this device.';
      render();
    } catch {
      status.textContent = 'Could not save this photo. Try a JPEG or PNG and check device storage.';
    } finally {
      button.disabled = false;
    }
  };
}
