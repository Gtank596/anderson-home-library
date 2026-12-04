'use strict';
// Giving the books their pictures, a cubby at a time.
//
// The photo run: standing at a shelf, the camera opens for each book in turn. Take its
// spine or its cover, or skip it, and the next one comes up. Each picture is saved as
// that copy's own photo, so it shows in the bookcase at once, works without a
// connection, and is shared with the family's other photos.
//
// Finding covers: for books that have no cover picture, Open Library is asked for one
// by title and author, and each candidate is shown to accept or turn down. That sends
// those titles and authors to Open Library, so it only happens when someone asks for it.

/** Whether a copy has a picture of its own on this device. */
function hasPicture(id) {
  return (
    typeof photoUrls !== 'undefined' &&
    ['Spine', 'Cover'].some((type) => photoUrls.has(photoKey(id, type)))
  );
}
/** The order a cubby is photographed in: the books with no picture first, then the rest. */
function photoQueue(records, pictured = hasPicture) {
  return [...records.filter((r) => !pictured(r.id)), ...records.filter((r) => pictured(r.id))];
}

// ---- The photo run ----------------------------------------------------------------------
// The books being photographed, where the run has got to, and how many it has taken.
let photoRun = null;
function drawPhotoRun() {
  const { queue, at, taken } = photoRun,
    book = queue[at],
    left = queue.filter((r) => !hasPicture(r.id)).length;
  $('#photo-run-count').textContent =
    'Book ' +
    (at + 1) +
    ' of ' +
    queue.length +
    ' · ' +
    (left ? left + ' without a picture' : 'every one has a picture') +
    (taken ? ' · ' + taken + ' taken' : '');
  $('#photo-run-book').innerHTML =
    '<span class="photo-run-tile">' +
    coverTile(book) +
    '</span><div><h3>' +
    esc(book.data.Title || 'Untitled') +
    '</h3><p>' +
    esc(book.data.Author || 'Author unspecified') +
    '</p><p class="small">' +
    esc(hasPicture(book.id) ? 'Has a picture. A new one replaces it.' : 'No picture yet.') +
    '</p></div>';
  $('#photo-run-back').disabled = at === 0;
  $('#photo-run-skip').textContent = at === queue.length - 1 ? 'Finish' : 'Skip';
}
/** Opens the camera for each of these books in turn. */
function openPhotoRun(records, title) {
  const queue = photoQueue(records.filter((r) => !r.collectionId));
  if (!queue.length) return;
  photoRun = { queue, at: 0, taken: 0 };
  $('#photo-run-heading').textContent = title || 'Photograph these books';
  $('#photo-run-status').textContent = '';
  drawPhotoRun();
  $('#photo-run').showModal();
}
function photoRunStep(by) {
  const next = photoRun.at + by;
  if (next >= photoRun.queue.length) {
    const taken = photoRun.taken;
    $('#photo-run').close();
    toast(
      taken ? taken + (taken === 1 ? ' picture' : ' pictures') + ' saved.' : 'No pictures taken.',
    );
    return;
  }
  photoRun.at = Math.max(0, next);
  drawPhotoRun();
}
/** Saves the picture just taken for the book in hand, and moves on to the next. */
async function photoRunTake(input, type) {
  const file = input.files[0],
    book = photoRun?.queue[photoRun.at];
  input.value = '';
  if (!file || !book) return;
  const status = $('#photo-run-status');
  status.textContent = 'Saving…';
  try {
    await savePhotoBlob(photoKey(book.id, type), await resizePhoto(file));
    photoRun.taken++;
    status.textContent = type + ' saved for ' + (book.data.Title || 'this book') + '.';
    render();
    photoRunStep(1);
  } catch {
    status.textContent = 'Could not save this photo. Try again, and check device storage.';
  }
}
$('#photo-run-spine').onchange = (e) => photoRunTake(e.target, 'Spine');
$('#photo-run-cover').onchange = (e) => photoRunTake(e.target, 'Cover');
$('#photo-run-skip').onclick = () => photoRunStep(1);
$('#photo-run-back').onclick = () => photoRunStep(-1);

// ---- Finding covers by title -------------------------------------------------------------
/** The address that asks Open Library for a book by its title and author. */
function coverSearchUrl(book) {
  const query = new URLSearchParams({
    title: String(book.Title || '').trim(),
    limit: '5',
    fields: 'title,author_name,cover_i',
  });
  if (String(book.Author || '').trim()) query.set('author', String(book.Author).trim());
  return 'https://openlibrary.org/search.json?' + query;
}
/**
 * Of what Open Library found, the first that has a cover and whose title is this book's:
 * { cover, title, author } or null.
 */
function pickCoverDoc(docs, book) {
  const doc = (Array.isArray(docs) ? docs : []).find(
    (d) =>
      d &&
      Number.isInteger(d.cover_i) &&
      typeof d.title === 'string' &&
      (wordMatch(book.Title, d.title) || wordMatch(d.title, book.Title)),
  );
  return doc
    ? {
        cover: doc.cover_i,
        title: doc.title,
        author: Array.isArray(doc.author_name) ? doc.author_name.filter(Boolean).join(', ') : '',
      }
    : null;
}
/** Asks Open Library for one book's cover: { picture, title, author } or null. */
async function findCover(book) {
  const ask = {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(12000),
  };
  const found = await fetch(coverSearchUrl(book), ask);
  if (!found.ok) throw Error('Open Library returned ' + found.status + '.');
  const doc = pickCoverDoc((await found.json()).docs, book);
  if (!doc) return null;
  const image = await fetch('https://covers.openlibrary.org/b/id/' + doc.cover + '-L.jpg', ask);
  if (!image.ok) return null;
  const picture = await image.blob();
  if (!picture.type.startsWith('image/') || picture.size < 200) return null;
  return { picture, title: doc.title, author: doc.author };
}
// The books being looked up, and what was found for each: Map(id -> { picture, url, ... }).
let coverHunt = null;
function drawCoverHunt() {
  const { books, found, asked } = coverHunt;
  $('#cover-finder-results').innerHTML = books
    .slice(0, asked)
    .map((r) => {
      const hit = found.get(r.id);
      return (
        '<div class="cover-result"><span class="cover-result-picture">' +
        (hit?.url ? '<img src="' + hit.url + '" alt="">' : coverTile(r)) +
        '</span><div><strong>' +
        esc(r.data.Title || 'Untitled') +
        '</strong><small>' +
        esc(
          hit === undefined
            ? 'Looking…'
            : hit === null
              ? 'Open Library has no cover for it.'
              : hit.saved
                ? 'Cover saved.'
                : hit.refused
                  ? 'Left as it was.'
                  : 'Found: ' + hit.title + (hit.author ? ' · ' + hit.author : ''),
        ) +
        '</small>' +
        (hit && !hit.saved && !hit.refused
          ? '<div class="cover-result-actions"><button type="button" class="row-action" data-use="' +
            esc(r.id) +
            '">Use it</button><button type="button" class="row-action" data-refuse="' +
            esc(r.id) +
            '">Not this one</button></div>'
          : '') +
        '</div></div>'
      );
    })
    .join('');
}
/** Offers to look up covers for the books among these that have none. */
function openCoverFinder(records, title) {
  const books = records
    .filter((r) => !r.collectionId && r.data.Title && !photoUrls.has(photoKey(r.id, 'Cover')))
    .slice(0, 12);
  coverHunt = { books, found: new Map(), asked: 0, running: false };
  $('#cover-finder-heading').textContent = title || 'Find covers';
  $('#cover-finder-intro').textContent = books.length
    ? 'This asks Open Library for a cover for ' +
      (books.length === 1 ? 'one book' : books.length + ' books') +
      ', by title and author. Those titles and authors are sent to Open Library; nothing else is. You choose which covers to keep.'
    : 'Every book here already has a cover picture.';
  $('#cover-finder-start').hidden = !books.length;
  $('#cover-finder-start').disabled = false;
  $('#cover-finder-status').textContent = '';
  $('#cover-finder-results').innerHTML = '';
  $('#cover-finder').showModal();
}
$('#cover-finder-start').onclick = async () => {
  const hunt = coverHunt;
  if (!hunt || hunt.running) return;
  hunt.running = true;
  $('#cover-finder-start').disabled = true;
  const status = $('#cover-finder-status');
  try {
    for (const [i, book] of hunt.books.entries()) {
      // Closing the dialog, or opening it for another cubby, stops the asking.
      if (coverHunt !== hunt || !$('#cover-finder').open) return;
      hunt.asked = i + 1;
      status.textContent = 'Asking about ' + (i + 1) + ' of ' + hunt.books.length + '…';
      drawCoverHunt();
      const hit = await findCover(book.data);
      hunt.found.set(book.id, hit ? { ...hit, url: URL.createObjectURL(hit.picture) } : null);
      drawCoverHunt();
      // Open Library asks not to be hurried.
      if (i < hunt.books.length - 1) await new Promise((resolve) => setTimeout(resolve, 1200));
    }
    const offered = [...hunt.found.values()].filter(Boolean).length;
    status.textContent = offered
      ? offered + (offered === 1 ? ' cover' : ' covers') + ' found. Keep the ones that are right.'
      : 'Open Library had no covers for these.';
  } catch (error) {
    status.textContent =
      error instanceof TypeError || error.name === 'TimeoutError'
        ? 'Could not reach Open Library. Try again when you are connected.'
        : error.message + ' Try again in a few minutes.';
    $('#cover-finder-start').disabled = false;
  } finally {
    hunt.running = false;
  }
};
$('#cover-finder-results').onclick = async (e) => {
  const d = e.target.closest('button')?.dataset;
  if (!d || !coverHunt) return;
  const id = d.use || d.refuse,
    hit = coverHunt.found.get(id);
  if (!hit) return;
  if (d.refuse) hit.refused = true;
  else
    try {
      await savePhotoBlob(photoKey(id, 'Cover'), await resizePhoto(hit.picture));
      hit.saved = true;
      render();
    } catch {
      $('#cover-finder-status').textContent = 'Could not save that cover. Check device storage.';
    }
  drawCoverHunt();
};
