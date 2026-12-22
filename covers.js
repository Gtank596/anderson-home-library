'use strict';
// Book covers from Open Library.
//
// A cover is fetched once, by ISBN, and saved as that copy's own "Cover" photo.
// From then on it is one of this device's photos: it shows without a
// connection, is included in backups and is shared with the family's other
// photos. Open Library is asked about each ISBN once, not every time a page
// is drawn.
const coverUrl = (isbn) => 'https://covers.openlibrary.org/b/isbn/' + isbn + '-L.jpg?default=false';
const hasCover = (id) => photoUrls.has(photoKey(id, 'Cover'));
/** Books that have an ISBN but no Cover photo on this device. */
function coversMissing(records) {
  return records.filter((r) => !r.collectionId && canonicalISBN(r.data.ISBN) && !hasCover(r.id));
}
/** Saves a picture in this device's photo store and shows it straight away. */
async function savePhotoBlob(key, blob) {
  // The library's pictures are a parent's to change (parent-code.js).
  if (typeof parentOnly === 'function' && parentOnly('Changing a photo'))
    throw Error('Changing a photo needs a parent.');
  const db = await photoReady;
  if (!db) throw Error('Photo storage is unavailable.');
  await storePhotos(db, [[key, blob]]);
  const old = photoUrls.get(key);
  photoUrls.set(key, URL.createObjectURL(blob));
  if (old) URL.revokeObjectURL(old);
  if (typeof photosChanged === 'function') photosChanged(key);
}
/**
 * Fetches and saves the cover for one copy.
 * Resolves to 'saved', 'has' (already has a cover), 'no-isbn' or 'none' (Open
 * Library has no cover). Rejects when Open Library cannot be reached or says to slow down.
 */
async function addCover(id) {
  if (hasCover(id)) return 'has';
  const isbn = canonicalISBN(state.records.find((r) => r.id === id)?.data.ISBN);
  if (!isbn) return 'no-isbn';
  const response = await fetch(coverUrl(isbn), {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(12000),
  });
  if (response.status === 404) return 'none';
  if (!response.ok) throw Error('Open Library returned ' + response.status + '.');
  const picture = await response.blob();
  if (!picture.type.startsWith('image/') || picture.size < 200) return 'none';
  // The same resizing and JPEG conversion a photo taken on this device gets.
  await savePhotoBlob(photoKey(id, 'Cover'), await resizePhoto(picture));
  return 'saved';
}
/** Fetches covers for books that lack one, a few at a time and unhurriedly. */
async function getMissingCovers(limit, progress) {
  const todo = coversMissing(active()).slice(0, limit);
  let saved = 0,
    none = 0;
  for (const [i, copy] of todo.entries()) {
    progress('Getting cover ' + (i + 1) + ' of ' + todo.length + '…');
    const outcome = await addCover(copy.id);
    if (outcome === 'saved') saved++;
    else if (outcome === 'none') none++;
    // Open Library limits how fast covers may be asked for by ISBN.
    if (i < todo.length - 1) await new Promise((resolve) => setTimeout(resolve, 1200));
  }
  return { saved, none, asked: todo.length };
}
/** The line and button in Bookstore mode. */
function drawCoverHint() {
  const missing = coversMissing(active()).length;
  $('#covers-count').textContent = missing
    ? missing +
      (missing === 1 ? ' book has' : ' books have') +
      ' an ISBN but no cover picture on this device.'
    : '';
  $('#covers-start').hidden = !missing;
}
$('#covers-start').onclick = async () => {
  const button = $('#covers-start'),
    status = $('#covers-status');
  button.disabled = true;
  try {
    const { saved, none, asked } = await getMissingCovers(40, (text) => {
      status.textContent = text;
    });
    status.textContent =
      saved +
      (saved === 1 ? ' cover' : ' covers') +
      ' saved' +
      (none ? '; Open Library has none for ' + none : '') +
      '.' +
      (coversMissing(active()).length ? ' Choose the button again for more.' : '');
    if (!asked) status.textContent = '';
  } catch (error) {
    status.textContent =
      error instanceof TypeError || error.name === 'TimeoutError'
        ? 'Could not reach Open Library. Try again when you are connected.'
        : error.message + ' Try again in a few minutes.';
  } finally {
    button.disabled = false;
    render();
  }
};
/** In a copy's photos: offer to fetch its cover when it has an ISBN and no Cover photo. */
function offerCover(id, panel, redraw) {
  const copy = state.records.find((r) => r.id === id);
  if (!copy || copy.collectionId || !canonicalISBN(copy.data.ISBN) || hasCover(id)) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Get cover from Open Library';
  button.className = 'cover-offer';
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  panel.prepend(button, status);
  button.onclick = async () => {
    button.disabled = true;
    try {
      const outcome = await addCover(id);
      status.textContent =
        outcome === 'saved' ? 'Cover saved on this device.' : 'Open Library has no cover for it.';
      if (outcome === 'saved') {
        button.remove();
        redraw();
        render();
      }
    } catch {
      status.textContent = 'Could not get the cover. Try again when you are connected.';
    } finally {
      button.disabled = false;
    }
  };
}
