'use strict';
// Giving the books their pictures, a cubby at a time.
//
// The photo run: standing at a shelf, the camera opens for each book in turn. Take its
// spine or its cover, or skip it, and the next one comes up. The same run works through
// the copies shown on any collection's page, films, games and puzzles included; those
// have one photo each, the one on their card. Each picture is saved as
// that copy's own photo, so it shows in the bookcase at once, works without a
// connection, and is shared with the family's other photos.
//
// Finding covers: for books that have no cover picture, Open Library is asked for one
// by title and author, and each candidate is shown to accept or turn down. That sends
// those titles and authors to Open Library, so it only happens when someone asks for it.

/** Whether a copy has a picture of its own on this device. */
function hasPicture(r) {
  if (typeof photoUrls === 'undefined') return false;
  // Something from another collection has the one photo its card shows.
  if (r.collectionId) return photoUrls.has(r.data?.[catalogSchema(r.collectionId)?.cover]);
  return ['Spine', 'Cover'].some((type) => photoUrls.has(photoKey(r.id, type)));
}
/** The order copies are photographed in: the ones with no picture first, then the rest. */
function photoQueue(records, pictured = hasPicture) {
  return [...records.filter((r) => !pictured(r)), ...records.filter((r) => pictured(r))];
}

// ---- The photo run ----------------------------------------------------------------------
// The books being photographed, where the run has got to, and how many it has taken.
let photoRun = null;
function drawPhotoRun() {
  const { queue, at, taken } = photoRun,
    book = queue[at],
    schema = book.collectionId ? catalogSchema(book.collectionId) : null,
    left = queue.filter((r) => !hasPicture(r)).length;
  $('#photo-run-count').textContent =
    (schema ? '' : 'Book ') +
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
    esc(copyTitle(book)) +
    '</h3><p>' +
    esc(schema ? schema.name : book.data.Author || 'Author unspecified') +
    '</p><p class="small">' +
    esc(hasPicture(book) ? 'Has a picture. A new one replaces it.' : 'No picture yet.') +
    '</p></div>';
  // A book has a spine and a cover; anything else has its one photo.
  $('#photo-run-spine').hidden = !!schema;
  $('#photo-run-cover').textContent = schema ? 'Take its photo' : 'Take its cover';
  $('#photo-run-back').disabled = at === 0;
  $('#photo-run-skip').textContent = at === queue.length - 1 ? 'Finish' : 'Skip';
}
/** Opens the camera for each of these books in turn. */
function openPhotoRun(records, title) {
  const schema = records[0]?.collectionId ? catalogSchema(records[0].collectionId) : null;
  if (schema && !schema.cover) {
    toast('The cards of ' + schema.name + ' have no photo yet. Give them a cover image first.', {
      action: 'Edit collection',
      onAction: () => openBuilder(schema),
      timeout: 10000,
    });
    return;
  }
  const queue = photoQueue(records);
  if (!queue.length) return;
  photoRun = { queue, at: 0, taken: 0 };
  $('#photo-run-heading').textContent = title || 'Photograph these';
  $('#photo-run-status').textContent = '';
  drawPhotoRun();
  $('#photo-run').showModal();
}
/** Goes to another copy. Returns whether the run goes on. */
function photoRunStep(by) {
  const next = photoRun.at + by;
  if (next >= photoRun.queue.length) {
    const taken = photoRun.taken;
    $('#photo-run').close();
    toast(
      taken ? taken + (taken === 1 ? ' picture' : ' pictures') + ' saved.' : 'No pictures taken.',
    );
    return false;
  }
  photoRun.at = Math.max(0, next);
  drawPhotoRun();
  return true;
}
/** Saves a picture as the photo on the card of something from another collection. */
async function saveCardPhoto(id, file) {
  const key = await saveItemPhoto(file),
    next = structuredClone(state),
    copy = next.records.find((r) => r.id === id),
    field = copy && catalogSchema(copy.collectionId)?.cover;
  if (!field) throw Error('This copy has no card photo.');
  const old = copy.data[field];
  copy.data[field] = key;
  next.history.push({ id, action: 'edit item', at: new Date().toISOString() });
  if (!commit(next)) throw Error('The library could not be saved.');
  await dropReplaced([old]);
}
/** Saves a picture of the copy in hand. */
async function photoRunSave(blob, type) {
  const book = photoRun.queue[photoRun.at];
  if (book.collectionId) await saveCardPhoto(book.id, blob);
  else await savePhotoBlob(photoKey(book.id, type), await resizePhoto(blob));
  photoRun.taken++;
  $('#photo-run-status').textContent =
    (book.collectionId ? 'Photo' : type) + ' saved for ' + copyTitle(book) + '.';
  render();
  // A card's photo is part of the copy's own record, so the copies in hand are read afresh.
  const now = new Map(state.records.map((r) => [r.id, r]));
  photoRun.queue = photoRun.queue.map((r) => now.get(r.id) || r);
}
/** What the camera is to take of the copy in hand (camera.js). */
function photoRunShot() {
  const { queue, at } = photoRun,
    book = queue[at];
  return {
    title: copyTitle(book),
    where: at + 1 + ' of ' + queue.length,
    kinds: book.collectionId
      ? [cardPhotoKind(catalogSchema(book.collectionId))]
      : ['Spine', 'Cover'],
  };
}
/** Opens the camera on the copy in hand; it stays open from one copy to the next. */
function photoRunCamera(kind) {
  const goOn = () => (photoRunStep(1) ? photoRunShot() : null);
  openCamera({
    ...photoRunShot(),
    kind,
    // A book's other side can be taken before going on to the next book.
    also: (taken) => ({ Spine: 'Cover', Cover: 'Spine' })[taken] || '',
    save: async (blob, type, also) => {
      await photoRunSave(blob, type);
      if (!also) return goOn();
      drawPhotoRun();
      return { ...photoRunShot(), kind: also };
    },
    skip: goOn,
  });
}
// On any collection's page: the copies shown there, as they are narrowed now.
$('#photograph-books').onclick = $('#photograph-items').onclick = () => {
  const ids = new Set(shownIds);
  openPhotoRun(lendable().filter((r) => ids.has(r.id)));
};
$('#photo-run-spine').onclick = () => photoRunCamera('Spine');
$('#photo-run-cover').onclick = () => photoRunCamera(photoRunShot().kinds.at(-1));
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
