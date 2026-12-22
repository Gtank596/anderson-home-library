'use strict';
// The quick pass: a pile gone through one thing at a time, with one press for each.
//
// For books it asks a reader what they have read, shelf by shelf in the order the books
// stand. For a collection whose things have a Status (games, films) it asks how far along
// each one is. Whatever has an answer leaves the pile, so a pass can be left at any point
// and picked up again. What was skipped is remembered on this device only.

// ---- The pile ---------------------------------------------------------------------------------
/** Where each shelf comes in a walk along the bookcases: "Area · Code" -> its number. */
function shelfWalk(books = active()) {
  const order = new Map();
  for (const area of shelfAreas(books).filter((a) => !noBookcase.includes(a)))
    for (const code of realShelves(books, area)) order.set(cubbyPlace(area, code), order.size);
  return order;
}
/**
 * The books a reader has said nothing about, in the order they stand on the shelves, then
 * those without a shelf. One copy stands for every copy of the same book, and a book is
 * left out once any copy of it has an answer. So is what `skipped` lists.
 */
function passBooks(records, reader, walk = new Map(), skipped = []) {
  const key = readerKey(reader),
    skip = new Set(skipped),
    answered = new Set(),
    seen = new Set();
  const books = records.filter((r) => !r.collectionId && !r.deleted);
  for (const r of books)
    if ((r.readers || []).some((n) => readerKey(n.name) === key && n.status))
      answered.add(workKey(r.data));
  const name = (text) => String(text ?? '');
  const place = (r) => walk.get(cubbyPlace(r.data['Shelf Area'], r.data['Shelf Code'])) ?? 1e9;
  return books
    .filter((r) => !answered.has(workKey(r.data)))
    .sort(
      (a, b) =>
        place(a) - place(b) ||
        // On one shelf a series stays together, in the order of its volumes.
        name(a.data.Series || a.data.Title).localeCompare(name(b.data.Series || b.data.Title)) ||
        (volumeNumber(a) ?? 1e9) - (volumeNumber(b) ?? 1e9) ||
        name(a.data.Title).localeCompare(name(b.data.Title), undefined, { numeric: true }),
    )
    .filter((r) => {
      const work = workKey(r.data);
      if (seen.has(work)) return false;
      seen.add(work);
      return !skip.has(r.id);
    });
}
/** The other books of a book's series that are still in the pile. */
function passSeries(pile, r) {
  const series = String(r.data.Series || '').trim();
  return series
    ? pile.filter((x) => x.id !== r.id && String(x.data.Series || '').trim() === series)
    : [];
}
/** The things of a collection with no stage yet, by title, leaving out what was skipped. */
function passItems(rows, schema, skipped = []) {
  const stage = stageField(schema),
    skip = new Set(skipped);
  if (!stage) return [];
  return sortItems(
    rows.filter((r) => !stage.choices.includes(r.data[stage.id]) && !skip.has(r.id)),
    schema,
    '',
  );
}
/** The tick that marks a favourite, in a collection that has one. */
const favouriteField = (schema) =>
  schema?.fields.find((f) => f.id === 'favourite' && f.type === 'checkbox' && !f.hidden) || null;

// ---- Saving an answer -------------------------------------------------------------------------
/**
 * A reader's answer for books: 'year' (finished this year), 'before' (finished some time
 * ago, no one knows when), 'Reading' or 'Want to read'. Their notes and ratings are kept.
 * A book read before counts towards no year's goal: its history says "read before", which
 * the count of a year does not look at. Returns the change, to be undone, or null.
 */
function passMark(ids, reader, how, today = localDay()) {
  const name = String(reader || '').trim(),
    chosen = new Set(ids);
  if (!name || !['year', 'before', 'Reading', 'Want to read'].includes(how)) return null;
  const next = structuredClone(state),
    at = new Date().toISOString();
  let changed = 0;
  for (const copy of next.records) {
    if (!chosen.has(copy.id) || copy.deleted || copy.historicalOnly || copy.collectionId) continue;
    const before = copy.readers || [],
      old = before.find((n) => readerKey(n.name) === readerKey(name)),
      entry = readerEntry(
        old,
        name,
        how === 'year'
          ? { status: 'Finished', finished: today.slice(0, 4) }
          : how === 'before'
            ? { status: 'Finished', finished: undefined }
            : { status: how },
      );
    if (JSON.stringify(old) === JSON.stringify(entry)) continue;
    copy.readers = [...before.filter((n) => n !== old), entry];
    next.history.push(
      how === 'before'
        ? { id: copy.id, action: 'read before', at, reader: entry.name }
        : { id: copy.id, action: 'reader note', at, before, after: copy.readers },
    );
    changed++;
  }
  if (!changed) return null;
  const change = { label: 'quick pass', before: state, after: next };
  return commit(next) ? change : null;
}
/** A thing's stage, and a tick as a favourite with it. Returns the change, or null. */
function passSetItem(id, value, favourite = false) {
  const next = structuredClone(state),
    r = next.records.find((x) => x.id === id && x.collectionId && !x.deleted),
    schema = r && catalogSchema(r.collectionId),
    stage = schema && stageField(schema);
  if (!stage || !stage.choices.includes(value)) return null;
  r.data[stage.id] = value;
  if (favourite && favouriteField(schema)) r.data.favourite = true;
  next.history.push({ id, action: 'edit item', at: new Date().toISOString() });
  const change = { label: 'quick pass', before: state, after: next };
  return commit(next) ? change : null;
}

// ---- The dialog -------------------------------------------------------------------------------
// The pass that is open: the collection it goes through ('' for books), whose reading it
// asks about, how many were in the pile at the start, how many have had an answer, and
// what can be taken back, the latest last.
let pass = null;
const passSkips = () => devicePref('passSkipped') || {};
const passKey = () => pass.set || 'books:' + readerKey(pass.reader);
const passSkipped = () => passSkips()[passKey()] || [];
const setPassSkipped = (ids) => setDevicePref('passSkipped', { ...passSkips(), [passKey()]: ids });
function passPile() {
  if (!pass.set) return passBooks(active(), pass.reader, shelfWalk(), passSkipped());
  const schema = catalogSchema(pass.set);
  return schema
    ? passItems(
        lendable().filter((r) => r.collectionId === pass.set),
        schema,
        passSkipped(),
      )
    : [];
}
/** How many things a pass of a collection, or of a reader's books, would go through. */
function passCount(set = '', reader = '') {
  const was = pass;
  pass = { set, reader };
  try {
    return passPile().length + passSkipped().length;
  } finally {
    pass = was;
  }
}
/**
 * Opens the pass: for a collection with a Status, or with '' for the books of a reader.
 * Without a reader named it is the one this device belongs to, or the only one there is.
 */
function openPass(set = '', reader = '') {
  // A kid's device sorts its own reader's books, and leaves a collection to a parent.
  const kid = typeof deviceIsParent === 'function' && !deviceIsParent();
  if (kid && set) return void askParent('Sorting a collection');
  if (kid && devicePref('reader')) reader = devicePref('reader');
  const known = knownReaders();
  if (!set) {
    reader = String(reader || devicePref('reader') || (known.length === 1 ? known[0] : '')).trim();
    if (!reader && !known.length) {
      toast('First say who reads here: Profile, under Settings.');
      return;
    }
    if (!reader) reader = known[0];
  }
  pass = { set, reader: set ? '' : reader, start: 0, done: 0, undo: [] };
  pass.start = passPile().length;
  const who = $('#pass-who');
  $('#pass-who-label').hidden = !!set || known.length < 2 || (kid && !!devicePref('reader'));
  who.innerHTML = known
    .map((name) =>
      optionTag(
        name,
        name,
        known.find((k) => readerKey(k) === readerKey(reader)),
      ),
    )
    .join('');
  $('#pass-heading').textContent = set
    ? 'Quick pass · ' + (catalogSchema(set)?.name || 'Collection')
    : 'Quick pass · what ' + reader + ' has read';
  drawPass();
  $('#pass-dialog').showModal();
}
function drawPass() {
  const pile = passPile(),
    r = pile[0],
    skipped = passSkipped().length,
    schema = pass.set ? catalogSchema(pass.set) : null,
    total = Math.max(pass.start, pass.done + pile.length, 1);
  $('#pass-progress').textContent =
    (pass.done ? pass.done + ' sorted · ' : '') +
    (pile.length ? pile.length + ' to go' : 'none left') +
    (skipped ? ' · ' + skipped + ' skipped' : '');
  $('#pass-bar').style.width = Math.round(((total - pile.length) / total) * 100) + '%';
  $('#pass-back').disabled = !pass.undo.length;
  $('#pass-skip').hidden = !r;
  if (!r) {
    $('#pass-card').innerHTML =
      '<p class="pass-end">' +
      (pass.done || skipped
        ? 'That is the whole pile.'
        : pass.set
          ? 'Everything here has a status already.'
          : 'Every book has an answer already.') +
      '</p>' +
      (skipped
        ? '<p><button type="button" class="chip" data-again>Go through the ' +
          skipped +
          ' skipped again</button></p>'
        : '');
    $('#pass-buttons').innerHTML =
      '<button type="button" class="pass-answer" data-finish>Done</button>';
    return;
  }
  const others = pass.set ? [] : passSeries(pile, r),
    details = pass.set
      ? schema.details
          .map((id) => schema.fields.find((f) => f.id === id))
          .filter((f) => f && f.type !== 'photo')
          .map((f) => fieldDisplay(f, r.data[f.id]))
          .filter(Boolean)
      : [r.data.Author, r.data.Series && r.data.Series + ' ' + (r.data['Series #'] ?? '')];
  $('#pass-card').innerHTML =
    '<div class="pass-cover">' +
    coverTile(r) +
    '</div><div class="pass-words"><h3>' +
    esc(copyTitle(r)) +
    '</h3><p>' +
    esc(
      details
        .filter(Boolean)
        .map((d) => String(d).trim())
        .join(' · '),
    ) +
    '</p>' +
    (pass.set ? '' : '<p class="small">' + esc(homeShelf(r) || 'No shelf recorded') + '</p>') +
    (others.length
      ? '<label class="pass-tick"><input type="checkbox" id="pass-series"> The same for the other ' +
        (others.length === 1 ? 'one' : others.length) +
        ' of ' +
        esc(r.data.Series) +
        '</label>'
      : '') +
    (favouriteField(schema)
      ? '<label class="pass-tick"><input type="checkbox" id="pass-favourite"> A favourite</label>'
      : '') +
    '</div>';
  const answers = pass.set
    ? stageField(schema).choices.map((choice) => [choice, choice])
    : [
        ['year', 'Read this year'],
        ['before', 'Read before'],
        ['Reading', 'Reading now'],
        ['Want to read', 'Want to read'],
      ];
  $('#pass-buttons').innerHTML = answers
    .map(
      ([value, label]) =>
        '<button type="button" class="pass-answer" data-answer="' +
        esc(value) +
        '">' +
        esc(label) +
        '</button>',
    )
    .join('');
}
/** Saves the answer pressed for the thing on top of the pile. */
function passAnswer(value) {
  const pile = passPile(),
    r = pile[0];
  if (!r) return;
  const ids =
    !pass.set && $('#pass-series')?.checked
      ? [r.id, ...passSeries(pile, r).map((x) => x.id)]
      : [r.id];
  const change = pass.set
    ? passSetItem(r.id, value, !!$('#pass-favourite')?.checked)
    : passMark(ids, pass.reader, value);
  if (!change) return;
  pass.done += ids.length;
  pass.undo.push({ change, count: ids.length });
  drawPass();
}
/** Takes back the latest answer, or the latest skip. */
function passBack() {
  const last = pass.undo.pop();
  if (!last) return;
  if (last.skip) setPassSkipped(passSkipped().filter((id) => id !== last.skip));
  else {
    const was = state;
    undoLast(last.change, true);
    // Only what was put back is taken off the count. When the library has changed since,
    // nothing earlier can be taken back either.
    if (state === was) pass.undo.length = 0;
    else pass.done -= last.count;
  }
  drawPass();
}
$('#pass-buttons').onclick = (e) => {
  const button = e.target.closest('button');
  if (!button || !pass) return;
  if (button.dataset.answer !== undefined) passAnswer(button.dataset.answer);
  else $('#pass-dialog').close();
};
$('#pass-card').onclick = (e) => {
  if (!e.target.closest('[data-again]') || !pass) return;
  setPassSkipped([]);
  pass.start = passPile().length;
  pass.undo = pass.undo.filter((u) => !u.skip);
  drawPass();
};
$('#pass-skip').onclick = () => {
  const r = pass && passPile()[0];
  if (!r) return;
  setPassSkipped([...passSkipped(), r.id]);
  pass.undo.push({ skip: r.id });
  drawPass();
};
$('#pass-back').onclick = () => pass && passBack();
// From the Reading room: the reader whose profile is open, or this device's own.
$('#pass-books').onclick = () => openPass('', $('#reader-name').value.trim());
$('#pass-who').onchange = (e) => {
  if (!pass || pass.set) return;
  $('#pass-dialog').close();
  openPass('', e.target.value);
};
// The answers are also the keys 1 to 5, for a pass made at a keyboard.
$('#pass-dialog').addEventListener('keydown', (e) => {
  if (e.target.closest('select, input') || e.ctrlKey || e.metaKey || e.altKey) return;
  const button = /^[1-9]$/.test(e.key) && $('#pass-buttons').children[Number(e.key) - 1];
  if (button) button.click();
});
$('#pass-dialog').addEventListener('close', () => {
  const done = pass?.done || 0,
    books = pass && !pass.set;
  pass = null;
  options();
  render();
  if (done > 0)
    toast(
      done + (books ? (done === 1 ? ' book' : ' books') : ' sorted') + (books ? ' sorted.' : '.'),
    );
});
