'use strict';
// What makes the library a reader's own, beyond its colours: the things they love, a line
// of their own on their home page, and whatever they chose to keep there.
//
// All of it is part of the reader's profile (look.js), so it follows them to every device
// set to their name, and a device that is nobody's has the family's. A reader's favourites
// are a list of copies; their pins are a list of things to show on the home page, each a
// series, a collection, a bookcase or a shelf (a saved search).

const favouriteLimit = 60,
  pinLimit = 12,
  lineLimit = 80;

// ---- Favourites ---------------------------------------------------------------------------------
/** The copies a reader has given a heart, the latest first, leaving out what has gone. */
function favouritesOf(reader = bookmarkReader(), records = lendable()) {
  const byId = new Map(records.map((r) => [r.id, r]));
  return (profileOf(reader)?.favourites || [])
    .filter((id) => typeof id === 'string' && byId.has(id))
    .map((id) => byId.get(id));
}
const isFavourite = (id, reader = bookmarkReader()) =>
  (profileOf(reader)?.favourites || []).includes(id);
/**
 * Gives a copy this device's reader's heart, or takes it back. Says which happened: true
 * for given, false for taken back, null when it could not be saved.
 */
function toggleFavourite(id, reader = bookmarkReader()) {
  if (!state.records.some((r) => r.id === id)) return null;
  const had = (profileOf(reader)?.favourites || []).filter((x) => typeof x === 'string'),
    now = had.includes(id) ? had.filter((x) => x !== id) : [id, ...had].slice(0, favouriteLimit);
  return saveProfile({ favourites: now }, reader) ? !had.includes(id) : null;
}
/** The heart on a copy's own page. */
function heartButton(r) {
  const on = isFavourite(r.id);
  return (
    '<button type="button" class="mark-button heart-button" data-heart aria-pressed="' +
    on +
    '"><span class="heart" aria-hidden="true">' +
    (on ? '♥' : '♡') +
    '</span><span>' +
    (on ? 'A favourite' : 'Favourite') +
    '</span></button>'
  );
}

// ---- A line of your own -------------------------------------------------------------------------
/** The line a reader wrote for under their greeting, or ''. */
const ownLine = (reader = bookmarkReader()) => {
  const line = profileOf(reader)?.line;
  return typeof line === 'string' ? line.trim().slice(0, lineLimit) : '';
};
const saveOwnLine = (text, reader = bookmarkReader()) =>
  saveProfile(
    {
      line: String(text || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, lineLimit),
    },
    reader,
  );

// ---- Pins ---------------------------------------------------------------------------------------
const pinKinds = ['series', 'collection', 'bookcase', 'shelf'];
/** A reader's pins, in their order: [{ kind, key }], leaving out what is not one. */
function pinsOf(reader = bookmarkReader()) {
  const seen = new Set();
  return (profileOf(reader)?.pins || []).filter((pin) => {
    const id = pin && pinKinds.includes(pin.kind) && typeof pin.key === 'string' && pin.key;
    if (!id || seen.has(pin.kind + '|' + pin.key)) return false;
    seen.add(pin.kind + '|' + pin.key);
    return true;
  });
}
const isPinned = (kind, key, reader = bookmarkReader()) =>
  pinsOf(reader).some((pin) => pin.kind === kind && pin.key === key);
/** Pins something to the reader's home page, or takes it off. True for pinned, false for taken off. */
function togglePin(kind, key, reader = bookmarkReader()) {
  if (!pinKinds.includes(kind) || !key) return null;
  const had = pinsOf(reader),
    on = had.some((pin) => pin.kind === kind && pin.key === key),
    now = on
      ? had.filter((pin) => !(pin.kind === kind && pin.key === key))
      : [...had, { kind, key }].slice(-pinLimit);
  return saveProfile({ pins: now }, reader) ? !on : null;
}
/** Moves a pin one place up the home page. */
function raisePin(kind, key, reader = bookmarkReader()) {
  const pins = pinsOf(reader),
    at = pins.findIndex((pin) => pin.kind === kind && pin.key === key);
  if (at < 1) return false;
  [pins[at - 1], pins[at]] = [pins[at], pins[at - 1]];
  return saveProfile({ pins }, reader);
}
/**
 * What a pin shows: { title, note, records, address }, or null when what it stood for has
 * gone. `records` are in the order the thing has them; `address` is the page it opens.
 */
function pinShows(pin, records = lendable(), context = queryContext()) {
  const books = records.filter((r) => !r.collectionId);
  const count = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  if (pin.kind === 'series') {
    const volumes = books
      .filter((r) => r.data.Series === pin.key)
      .sort(
        (a, b) =>
          (parseFloat(a.data['Series #']) || 1e9) - (parseFloat(b.data['Series #']) || 1e9) ||
          String(a.data.Title).localeCompare(String(b.data.Title), undefined, { numeric: true }),
      );
    return volumes.length
      ? {
          title: pin.key,
          note: 'Series · ' + count(volumes.length, 'volume', 'volumes'),
          records: volumes,
          address: '#/series',
        }
      : null;
  }
  if (pin.kind === 'collection') {
    const schema = catalogSchema(pin.key);
    if (!schema) return null;
    const items = sortItems(
      records.filter((r) => r.collectionId === pin.key),
      schema,
      '',
    );
    return {
      title: schema.name,
      note: 'Collection · ' + items.length,
      records: items,
      address: '#/catalog',
    };
  }
  if (pin.kind === 'bookcase') {
    const here = books.filter((r) => r.data['Shelf Area'] === pin.key);
    return shelfAreas(books).includes(pin.key)
      ? {
          title: pin.key,
          note: 'Bookcase · ' + count(here.length, 'book', 'books'),
          records: here,
          address: '#/pretty',
        }
      : null;
  }
  const shelf = [...builtInShelves, ...savedShelves()].find((s) => s.id === pin.key);
  if (!shelf) return null;
  const found = books.filter((r) => recordPasses(r, shelf.query, context));
  return {
    title: shelf.name,
    note: 'Shelf · ' + count(found.length, 'book', 'books'),
    records: found,
    address: '#/catalog',
  };
}
/** Opens what a pin stands for. */
function openPin(kind, key) {
  if (kind === 'series') return openSeries(key);
  if (kind === 'bookcase') return showCubby(key);
  navigate('catalog');
  if (kind === 'collection') return chooseCollection(key);
  if (selectedSet !== 'books') chooseCollection('books');
  openShelf(key);
}
/** A button that pins a thing or takes it off, wherever that thing is shown. */
function pinButton(kind, key, extra = '') {
  const on = isPinned(kind, key);
  return (
    '<button type="button" class="chip chip--plain pin-button' +
    extra +
    '" data-pin="' +
    kind +
    '" data-key="' +
    esc(key) +
    '" aria-pressed="' +
    on +
    '">' +
    (on ? 'On your home page · take it off' : 'Pin to your home page') +
    '</button>'
  );
}
/** Answers a press on any pin button. Returns whether it was one. */
function pinPressed(e) {
  const button = e.target.closest('button[data-pin]');
  if (!button) return false;
  const on = togglePin(button.dataset.pin, button.dataset.key);
  if (on !== null) {
    toast(on ? 'Pinned to your home page.' : 'Taken off your home page.');
    render();
  }
  return true;
}

// ---- A face that is a photo ---------------------------------------------------------------------
/** The photo a reader's face is kept under. One a reader: a new one takes the old one's place. */
const facePhotoKey = (reader) => 'face-photo/' + readerKey(reader);
/** The picture of a reader's face, when they chose a photo and this device has it. */
function facePhoto(reader) {
  const key = readerKey(reader || '');
  return key && profileOf(key)?.facePhoto === true && typeof photoUrls !== 'undefined'
    ? photoUrls.get(facePhotoKey(key)) || ''
    : '';
}
/** A picture cut square from its middle and made small, for a face. */
async function faceCut(file, side = 192) {
  const img = new Image(),
    url = URL.createObjectURL(file);
  try {
    img.src = url;
    await img.decode();
    const from = Math.min(img.naturalWidth, img.naturalHeight),
      canvas = document.createElement('canvas');
    canvas.width = canvas.height = side;
    canvas
      .getContext('2d')
      .drawImage(
        img,
        (img.naturalWidth - from) / 2,
        (img.naturalHeight - from) / 2,
        from,
        from,
        0,
        0,
        side,
        side,
      );
    return await new Promise((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(Error())), 'image/jpeg', 0.85),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
/** Makes a photo this device's reader's face. Resolves to '' when done, or what went wrong. */
async function saveFacePhoto(file, reader = devicePref('reader') || '') {
  if (!readerKey(reader)) return 'Say who uses this device first.';
  try {
    await savePhotoBlob(facePhotoKey(reader), await faceCut(file));
  } catch (error) {
    return /parent/.test(error?.message || '')
      ? 'A photo takes a parent.'
      : 'That picture could not be used.';
  }
  saveProfile({ facePhoto: true });
  return '';
}

// ---- On the page --------------------------------------------------------------------------------
/** The line of one's own, on Profile: filled in unless it is being typed. */
function drawOwnLine() {
  const input = $('#own-line');
  if (document.activeElement !== input) input.value = ownLine();
}
$('#line-form').onsubmit = (e) => {
  e.preventDefault();
  saveOwnLine($('#own-line').value);
  $('#own-line').value = ownLine();
  toast(ownLine() ? 'Your line is on your home page.' : 'Your home page has its usual line again.');
};
// The pin on the Bookcases page, beside the bookcase's name.
$('#bookcase-pin').onclick = (e) => void pinPressed(e);
