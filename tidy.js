'use strict';
// Loose ends: what is left to put right once the shelves have been scanned, on one page.
//
//   Possible doubles     two entries that look like one book, one of them added in the app
//   Shelves not finished books put on a shelf since its last check
//   Shelves not checked  a shelf with books on it, in a bookcase where scanning has begun
//   Never scanned        a book listed on a checked shelf and not found there
//   Not on a shelf       Misplaced, and anything else without a place
//   Thin details         a book added in the app without its author or binding
//   Without an ISBN      books that have a place and no ISBN yet
//
// Every row has its own way out: merge, mark done, place it, look it up, or say it is fine.

// ---- What counts as each -----------------------------------------------------------------------
const noPlace = ['Misplaced', 'Unplaced', 'Not Shelved'];
/** Whether a book stands on a shelf of a bookcase. */
const hasPlace = (r) =>
  !!r.data['Shelf Code'] && !!r.data['Shelf Area'] && !noPlace.includes(r.data['Shelf Area']);
/** Whether a copy was added in the app, and not listed in the catalog the library began with. */
const addedHere = (r) => r.id.startsWith('copy-');
const formatKnown = (r) => binding(r.data) !== 'Unknown';
const blank = (v) => v === null || v === undefined || String(v).trim() === '';
/**
 * What a book's entry lacks, of 'Title' (written untidily), 'Author' and 'Format'. Only a
 * book added in the app is held to its title and author: the catalog's own entries were
 * written by hand, and a Bible has no author to find.
 */
function thinDetails(r) {
  const missing = [];
  if (addedHere(r) && tidyTitle(r.data.Title) !== String(r.data.Title ?? '')) missing.push('Title');
  if (addedHere(r) && blank(r.data.Author)) missing.push('Author');
  if (!formatKnown(r) && (addedHere(r) || canonicalISBN(r.data.ISBN))) missing.push('Format');
  return missing;
}
/**
 * Whether two entries look like one book: the same title, or one within the other, or a
 * slip apart, and nothing that says they are two (another ISBN, binding or edition).
 */
function looksTheSame(a, b) {
  const like = titleLikeness(a.data.Title, b.data.Title),
    wa = titleWords(a.data.Title),
    wb = titleWords(b.data.Title),
    fa = wa.join(''),
    fb = wb.join(''),
    agrees = sameAuthor(a.data.Author, b.data.Author),
    close =
      like === 3 ||
      // A longer name for the same book, unless another author says it is another book.
      (like === 2 && (agrees !== false || Math.min(wa.length, wb.length) >= 3)) ||
      (like === 1 && agrees !== false) ||
      (Math.min(fa.length, fb.length) >= 5 &&
        sameNumbers(a.data.Title, b.data.Title) &&
        slipsBetween(fa, fb, 2) <= 1);
  if (!close) return false;
  const differ = (x, y) => !!x && !!y && x !== y,
    format = (r) => (formatKnown(r) ? r.data.Format : ''),
    edition = (r) => norm(r.data['Edition / Cover'] || '').trim();
  return (
    !differ(canonicalISBN(a.data.ISBN), canonicalISBN(b.data.ISBN)) &&
    !differ(format(a), format(b)) &&
    !differ(edition(a), edition(b))
  );
}
const pairKey = (a, b) => [a.id, b.id].sort().join('|');
/**
 * Pairs of entries that look like one book. One of each pair was added in the app: two
 * entries the catalog itself lists are two copies, and are left alone. `notDoubles` are the
 * pairs someone has said are two books. Each pair is [the one to keep, the other].
 */
function possibleDoubles(records, notDoubles = []) {
  const said = new Set(notDoubles),
    seen = new Set(),
    pairs = [];
  for (const a of records.filter(addedHere))
    for (const b of records) {
      if (a === b || a.loan || b.loan) continue;
      const key = pairKey(a, b);
      if (said.has(key) || seen.has(key) || !looksTheSame(a, b)) continue;
      seen.add(key);
      const { keep, extra } = mergePlan(a, b);
      pairs.push([keep, extra]);
    }
  return pairs.sort((x, y) => String(x[0].data.Title).localeCompare(String(y[0].data.Title)));
}
/**
 * What merging two entries keeps: { keep, extra, data }. The catalog's own entry is kept,
 * or the fuller of two; it takes what it lacks from the other, and stands where the one
 * added in the app was put, since that one was put there by hand.
 */
function mergePlan(a, b) {
  const filled = (r) => Object.values(r.data).filter((v) => !blank(v)).length,
    [keep, extra] =
      addedHere(a) !== addedHere(b)
        ? addedHere(a)
          ? [b, a]
          : [a, b]
        : filled(a) >= filled(b)
          ? [a, b]
          : [b, a],
    data = structuredClone(keep.data),
    own = ['Shelf Area', 'Shelf Code', 'Shelf Sequence', '_source_row', 'Title', 'Date Added'];
  for (const [field, value] of Object.entries(extra.data))
    if (!own.includes(field) && blank(data[field]) && !blank(value)) data[field] = value;
  if (!formatKnown(keep) && formatKnown(extra)) data.Format = extra.data.Format;
  if (hasPlace(extra) && (addedHere(extra) || !hasPlace(keep))) {
    data['Shelf Area'] = extra.data['Shelf Area'];
    data['Shelf Code'] = extra.data['Shelf Code'];
  }
  return { keep, extra, data };
}
/**
 * Makes two entries one. The other is archived, not erased: it can be brought back from
 * Corrections & archives. Its bookmarks and its places on lists pass to the one kept, and
 * the shelf check that found it now names the one kept.
 */
function mergeDoubles(aId, bId) {
  const find = (id) => state.records.find((r) => r.id === id && !r.deleted),
    a = find(aId),
    b = find(bId);
  if (!a || !b || a === b || a.loan || b.loan || a.collectionId || b.collectionId) return false;
  const { keep, extra, data } = mergePlan(a, b),
    next = structuredClone(state),
    at = new Date().toISOString(),
    kept = next.records.find((r) => r.id === keep.id),
    gone = next.records.find((r) => r.id === extra.id),
    before = kept.data,
    from = homeShelf(kept);
  kept.data = data;
  if (homeShelf(kept) !== from)
    next.history.push({
      id: kept.id,
      action: 'move shelf',
      at,
      before: from,
      after: homeShelf(kept),
    });
  // Apart from where it stands, which the line above records.
  const was = { ...before, 'Shelf Area': data['Shelf Area'], 'Shelf Code': data['Shelf Code'] };
  if (JSON.stringify(was) !== JSON.stringify(data))
    next.history.push({
      id: kept.id,
      at,
      action: 'edit',
      before: was,
      after: structuredClone(data),
    });
  if (!kept.readers?.length && gone.readers?.length) kept.readers = gone.readers;
  next.history.push({ id: gone.id, at, action: 'archive', before: structuredClone(gone.data) });
  gone.deleted = true;
  // A bookmark or a place on a list is for the book, whichever entry it was put on.
  const pass = (items, idOf) => {
    const byId = new Map();
    for (const item of items) {
      const moved = item.copy === gone.id ? { ...item, copy: kept.id } : item;
      moved.id = idOf(moved);
      if (!byId.has(moved.id)) byId.set(moved.id, moved);
    }
    return [...byId.values()];
  };
  if (next.bookmarks) next.bookmarks = pass(next.bookmarks, (i) => i.copy + '|' + i.reader);
  if (next.listItems) next.listItems = pass(next.listItems, (i) => i.list + '|' + i.copy);
  for (const list of next.lists || [])
    if (list.order)
      list.order = [...new Set(list.order.map((id) => (id === gone.id ? kept.id : id)))];
  const check = lastCheck(next.history, homeShelf(kept));
  if (check?.present.includes(gone.id) || check?.missing.includes(kept.id))
    next.history.push({
      action: 'shelf check',
      at,
      location: check.location,
      present: [...new Set(check.present.map((id) => (id === gone.id ? kept.id : id)))],
      loaned: check.loaned.filter((id) => id !== gone.id),
      missing: check.missing.filter((id) => id !== gone.id && id !== kept.id),
    });
  return commit(next);
}

/** Everything left to put right, by kind. */
function looseEnds() {
  const books = active(),
    history = state.history,
    areas = shelfAreas(books).filter((a) => !noBookcase.includes(a) && areaScanned(history, a)),
    unfinished = [],
    unchecked = [],
    unscanned = [];
  for (const area of areas) {
    const open = unfinishedShelves(books, history, area),
      openIds = new Set(open.flatMap((s) => s.ids)),
      openCodes = new Set(open.map((s) => s.code));
    for (const shelf of open) unfinished.push({ area, ...shelf });
    for (const code of bookcaseLayout(books, undefined, area).strays)
      unscanned.push(...cubbyCopies(books, area, code).filter((r) => !r.loan));
    for (const code of realShelves(books, area)) {
      const check = lastCheck(history, cubbyPlace(area, code)),
        here = cubbyCopies(books, area, code).filter((r) => !r.loan);
      if (!check) {
        if (here.length && !openCodes.has(code)) unchecked.push({ area, code, count: here.length });
        continue;
      }
      const found = new Set(check.present);
      unscanned.push(...here.filter((r) => !found.has(r.id) && !openIds.has(r.id)));
    }
  }
  return {
    doubles: possibleDoubles(books, devicePref('notDoubles') || []),
    unfinished,
    unchecked,
    unscanned,
    misplaced: books.filter((r) => !hasPlace(r) && !r.loan && r.data['Shelf Area'] !== 'In Use'),
    thin: books.filter((r) => thinDetails(r).length),
    noIsbn: books.filter((r) => hasPlace(r) && !canonicalISBN(r.data.ISBN)),
  };
}
/** How many loose ends there are. A book without an ISBN is not one: many never have one. */
const looseEndCount = (ends) =>
  ends.doubles.length +
  ends.unfinished.length +
  ends.unchecked.length +
  ends.unscanned.length +
  ends.misplaced.length +
  ends.thin.length;
/** A line for the Explore page: the two largest kinds, or that all is well. */
function looseEndLine(ends = looseEnds()) {
  const kinds = [
    [ends.doubles.length, 'possible double', 'possible doubles'],
    [ends.unfinished.length + ends.unchecked.length, 'shelf to finish', 'shelves to finish'],
    [ends.unscanned.length, 'book never scanned', 'books never scanned'],
    [ends.misplaced.length, 'book not on a shelf', 'books not on a shelf'],
    [ends.thin.length, 'entry with thin details', 'entries with thin details'],
  ]
    .filter(([n]) => n)
    .sort((a, b) => b[0] - a[0])
    .slice(0, 2);
  return kinds.length
    ? kinds.map(([n, one, many]) => n + ' ' + (n === 1 ? one : many)).join(' · ')
    : 'Nothing left to put right';
}

// ---- Putting one right ---------------------------------------------------------------------------
/** Records that a book listed on a shelf is there after all, in a check of that shelf. */
function markHere(id) {
  const copy = active().find((r) => r.id === id);
  if (!copy || !hasPlace(copy)) return false;
  const area = copy.data['Shelf Area'],
    code = copy.data['Shelf Code'],
    check = lastCheck(state.history, cubbyPlace(area, code)),
    came = unfinishedShelves(active(), state.history, area).find((s) => s.code === code);
  return saveCubbyCheck(area, code, [...(check?.present || []), ...(came?.ids || []), id], true);
}
/** What a lookup would add to an entry: only what it lacks. */
function detailsFrom(r, found) {
  const missing = thinDetails(r),
    changes = {};
  if (missing.includes('Title'))
    changes.Title =
      found && shelveNear([r], found.title, '', {}, new Set()).length
        ? tidyTitle(found.title)
        : tidyTitle(r.data.Title);
  if (found && missing.includes('Author') && tidyAuthor(found.author))
    changes.Author = tidyAuthor(found.author);
  if (found && missing.includes('Format') && bindingOf(found.binding))
    changes.Format = bindingOf(found.binding);
  for (const field of Object.keys(changes))
    if (changes[field] === r.data[field]) delete changes[field];
  return changes;
}
/** Saves details onto an entry, with a line in the history like any other edit. */
function saveDetails(id, changes) {
  const next = structuredClone(state),
    copy = next.records.find((r) => r.id === id);
  if (!copy || !Object.keys(changes).length) return false;
  const before = structuredClone(copy.data);
  Object.assign(copy.data, changes);
  next.history.push({
    id,
    at: new Date().toISOString(),
    action: 'edit',
    before,
    after: structuredClone(copy.data),
  });
  return commit(next, 'details of ' + (copy.data.Title || 'a book'), 'Details saved.');
}

// ---- The page -------------------------------------------------------------------------------------
// The sections left open, what each lookup found (id -> { state, changes }), the book
// being given a place, and whether a run of lookups is going on.
const tidyOpen = new Set(['doubles', 'unfinished']),
  tidyFound = new Map();
let tidyPlacing = '',
  tidyRun = false;
const tidyShown = 60;
const tidyPlural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
function tidyRow(r, words, buttons) {
  return (
    '<li class="tidy-row"><div><button type="button" class="placement-link" data-copy="' +
    esc(r.id) +
    '">' +
    esc(r.data.Title || 'Untitled') +
    '</button><small>' +
    esc(words) +
    '</small></div><div class="tidy-actions">' +
    buttons +
    '</div></li>'
  );
}
const tidyButton = (name, value, label, main = false) =>
  '<button type="button" class="chip' +
  (main ? ' bookcase-done' : '') +
  '" data-' +
  name +
  '="' +
  esc(value) +
  '">' +
  esc(label) +
  '</button>';
const bookLine = (r) =>
  [
    r.data.Author,
    formatKnown(r) ? r.data.Format : '',
    homeShelf(r),
    r.data.ISBN && 'ISBN ' + r.data.ISBN,
  ]
    .filter(Boolean)
    .join(' · ');
/** One section of the page: its name, how many, a line of explanation, and its rows. */
function tidySection(key, title, count, words, body) {
  return (
    '<details class="tidy-section" data-section="' +
    key +
    '"' +
    (count && tidyOpen.has(key) ? ' open' : '') +
    '><summary><span>' +
    esc(title) +
    '</span><span class="chip-count">' +
    count +
    '</span></summary>' +
    (count
      ? '<p class="small">' + esc(words) + '</p>' + body
      : '<p class="small">Nothing here.</p>') +
    '</details>'
  );
}
const tidyList = (rows, total) =>
  '<ul class="tidy-list">' +
  rows.join('') +
  '</ul>' +
  (total > rows.length ? '<p class="small">And ' + (total - rows.length) + ' more.</p>' : '');
/** Every shelf a book can be put on, as the choices of one menu. */
function shelfChoices() {
  const books = active();
  return shelfAreas(books)
    .filter((area) => !noBookcase.includes(area))
    .map(
      (area) =>
        '<optgroup label="' +
        esc(area) +
        '">' +
        realShelves(books, area)
          .map(
            (code) =>
              '<option value="' +
              esc(JSON.stringify([area, code])) +
              '">' +
              esc(code) +
              '</option>',
          )
          .join('') +
        '</optgroup>',
    )
    .join('');
}
function drawTidy() {
  const ends = looseEnds(),
    total = looseEndCount(ends),
    top = (list) => list.slice(0, tidyShown);
  $('#tidy-summary').textContent = total
    ? tidyPlural(total, 'loose end', 'loose ends') +
      '. Each row has its own way out; nothing here is urgent.'
    : 'Nothing left to put right. Every scanned shelf is accounted for.';

  const doubles = tidyList(
    top(ends.doubles).map(([keep, extra]) => {
      const { data } = mergePlan(keep, extra),
        after = { ...keep, data };
      return (
        '<li class="tidy-row tidy-pair"><div><button type="button" class="placement-link" data-copy="' +
        esc(keep.id) +
        '">' +
        esc(keep.data.Title || 'Untitled') +
        '</button><small>' +
        esc(bookLine(keep)) +
        '</small><button type="button" class="placement-link" data-copy="' +
        esc(extra.id) +
        '">' +
        esc(extra.data.Title || 'Untitled') +
        '</button><small>' +
        esc(bookLine(extra)) +
        '</small><small class="tidy-after">Merged: ' +
        esc((keep.data.Title || 'Untitled') + ' · ' + bookLine(after)) +
        '</small></div><div class="tidy-actions">' +
        tidyButton('merge', pairKey(keep, extra), 'Merge', true) +
        tidyButton('two', pairKey(keep, extra), 'They are two books') +
        '</div></li>'
      );
    }),
    ends.doubles.length,
  );

  const shelves = tidyList(
    [
      ...ends.unfinished.map(
        ({ area, code, ids }) =>
          '<li class="tidy-row"><div><strong>' +
          esc(code) +
          '</strong><small>' +
          esc(
            area + ' · ' + tidyPlural(ids.length, 'book', 'books') + ' put here, not checked off',
          ) +
          '</small></div><div class="tidy-actions">' +
          tidyButton('finish', JSON.stringify([area, code]), 'Mark it done', true) +
          tidyButton('scan', JSON.stringify([area, code]), 'Open it') +
          '</div></li>',
      ),
      ...ends.unchecked.map(
        ({ area, code, count }) =>
          '<li class="tidy-row"><div><strong>' +
          esc(code) +
          '</strong><small>' +
          esc(area + ' · ' + tidyPlural(count, 'book', 'books') + ' listed, shelf never checked') +
          '</small></div><div class="tidy-actions">' +
          tidyButton('scan', JSON.stringify([area, code]), 'Scan it', true) +
          '</div></li>',
      ),
    ],
    ends.unfinished.length + ends.unchecked.length,
  );

  const unscanned = tidyList(
    top(ends.unscanned).map((r) =>
      tidyRow(
        r,
        'Listed on ' + homeShelf(r) + (r.data.Author ? ' · ' + r.data.Author : ''),
        tidyButton('here', r.id, 'It is here', true) + tidyButton('lost', r.id, 'Misplaced'),
      ),
    ),
    ends.unscanned.length,
  );

  const choices = tidyPlacing ? shelfChoices() : '';
  const misplaced =
    '<p>' +
    tidyButton('shelving', '', 'Shelve by scanning') +
    '</p>' +
    tidyList(
      top(ends.misplaced).map((r) =>
        r.id === tidyPlacing
          ? '<li class="tidy-row"><form class="tidy-place" data-place-form="' +
            esc(r.id) +
            '"><label>' +
            esc(r.data.Title || 'Untitled') +
            ' goes on<select name="where">' +
            choices +
            '</select></label><button class="chip bookcase-done">Put it there</button>' +
            tidyButton('place', '', 'Cancel') +
            '</form></li>'
          : tidyRow(
              r,
              [r.data.Author, r.data['Shelf Area'] || 'No place recorded']
                .filter(Boolean)
                .join(' · '),
              tidyButton('place', r.id, 'Place it'),
            ),
      ),
      ends.misplaced.length,
    );

  const canLook = ends.thin.filter((r) => canonicalISBN(r.data.ISBN)),
    ready = ends.thin.filter((r) => Object.keys(proposal(r)).length);
  const thin =
    '<p>' +
    (canLook.length
      ? tidyButton(
          'look-all',
          '',
          tidyRun ? 'Looking them up…' : 'Look up all ' + canLook.length + ' with an ISBN',
        )
      : '') +
    (ready.length > 1 ? tidyButton('save-all', '', 'Save all ' + ready.length + ' found') : '') +
    '</p>' +
    tidyList(
      top(ends.thin).map((r) => {
        const lacks = thinDetails(r)
            .map((f) => ({ Title: 'title untidy', Author: 'no author', Format: 'no binding' })[f])
            .join(' · '),
          found = tidyFound.get(r.id),
          changes = proposal(r),
          offer = Object.entries(changes)
            .map(([field, value]) => (field === 'Format' ? 'Binding' : field) + ': ' + value)
            .join(' · ');
        return tidyRow(
          r,
          offer
            ? 'Would become: ' + offer
            : found?.state === 'wait'
              ? 'Looking it up…'
              : found?.state === 'none'
                ? lacks + ' · Open Library has nothing more'
                : found?.state === 'failed'
                  ? lacks + ' · Open Library could not be reached'
                  : lacks + ' · ' + homeShelf(r),
          (offer ? tidyButton('save', r.id, 'Save', true) : '') +
            (canonicalISBN(r.data.ISBN) && !found ? tidyButton('look', r.id, 'Look it up') : '') +
            tidyButton('edit', r.id, 'Edit'),
        );
      }),
      ends.thin.length,
    );

  const noIsbn =
    '<p>' +
    tidyButton('isbns', '', 'Add ISBNs shelf by shelf') +
    '</p>' +
    tidyList(
      top(ends.noIsbn).map((r) =>
        tidyRow(
          r,
          [r.data.Author, homeShelf(r)].filter(Boolean).join(' · '),
          tidyButton('edit', r.id, 'Edit'),
        ),
      ),
      ends.noIsbn.length,
    );

  $('#tidy-sections').innerHTML =
    tidySection(
      'doubles',
      'Possible doubles',
      ends.doubles.length,
      'Two entries that look like one book. Merging keeps the fuller entry, the shelf it was scanned on and its ISBN. The other is archived, and can be brought back.',
      doubles,
    ) +
    tidySection(
      'unfinished',
      'Shelves to finish',
      ends.unfinished.length + ends.unchecked.length,
      'Shelves with books put on them since their last check, or never checked. Marking one done records every book placed there as found.',
      shelves,
    ) +
    tidySection(
      'unscanned',
      'Never scanned',
      ends.unscanned.length,
      'Listed on a shelf that was checked, and not found there. Scanning one anywhere moves it by itself.',
      unscanned,
    ) +
    tidySection(
      'misplaced',
      'Not on a shelf',
      ends.misplaced.length,
      'In Misplaced, or with no place recorded. Scan them onto their shelf, or place one by hand.',
      misplaced,
    ) +
    tidySection(
      'thin',
      'Thin details',
      ends.thin.length,
      'Missing an author or a binding, or with a title written untidily. A lookup fills in what Open Library knows; nothing is saved until you say so.',
      thin,
    ) +
    tidySection(
      'noIsbn',
      'Without an ISBN',
      ends.noIsbn.length,
      'These have a place and no ISBN yet. Older books never have one, so this is not counted above.',
      noIsbn,
    );
}
/** What would be saved onto a thin entry: what its lookup found, or its own title tidied. */
function proposal(r) {
  const found = tidyFound.get(r.id);
  return found?.state === 'found' ? found.changes : found ? {} : detailsFrom(r, null);
}
async function tidyLookUp(id) {
  const copy = active().find((r) => r.id === id),
    isbn = canonicalISBN(copy?.data.ISBN);
  if (!isbn) return;
  tidyFound.set(id, { state: 'wait' });
  if (view === 'tidy') drawTidy();
  let found = null,
    failed = false;
  try {
    found = await lookUpIsbn(isbn);
  } catch {
    failed = true;
  }
  const now = active().find((r) => r.id === id),
    changes = now && !failed ? detailsFrom(now, found) : {};
  tidyFound.set(
    id,
    failed
      ? { state: 'failed' }
      : Object.keys(changes).length
        ? { state: 'found', changes }
        : { state: 'none' },
  );
  if (view === 'tidy') drawTidy();
}
/** Looks up every thin entry that has an ISBN, one after another, while the page is open. */
async function tidyLookUpAll() {
  if (tidyRun) return;
  tidyRun = true;
  try {
    for (const r of looseEnds().thin) {
      if (view !== 'tidy') break;
      if (!canonicalISBN(r.data.ISBN) || tidyFound.get(r.id)?.state === 'found') continue;
      await tidyLookUp(r.id);
      await new Promise((done) => setTimeout(done, 350));
    }
  } finally {
    tidyRun = false;
    if (view === 'tidy') drawTidy();
  }
}
// A section stays open, or shut, as it was left.
$('#tidy-sections').addEventListener(
  'toggle',
  (e) => {
    const key = e.target.dataset?.section;
    if (!key) return;
    if (e.target.open) tidyOpen.add(key);
    else tidyOpen.delete(key);
  },
  true,
);
$('#tidy-sections').onsubmit = (e) => {
  const id = e.target.dataset.placeForm;
  if (!id) return;
  e.preventDefault();
  const [area, code] = JSON.parse(e.target.elements.where.value);
  tidyPlacing = '';
  if (moveToCubby(id, code, area)) options();
  render();
};
$('#tidy-sections').onclick = (e) => {
  const button = e.target.closest('button'),
    d = button?.dataset;
  // A form's own button is the form's to answer.
  if (!d || button.type === 'submit') return;
  const pair = (key) => key.split('|');
  if (d.copy) return detail(d.copy);
  if (d.edit) return edit(d.edit);
  if (d.shelving !== undefined) return openShelving();
  if (d.isbns !== undefined) return isbnPass();
  if (d.scan) return openShelving(...JSON.parse(d.scan));
  if (d.look) return void tidyLookUp(d.look);
  if (d.lookAll !== undefined) return void tidyLookUpAll();
  if (d.place !== undefined) tidyPlacing = d.place;
  else if (d.merge) {
    if (mergeDoubles(...pair(d.merge)))
      toast('Merged. The other entry is in Corrections & archives.');
  } else if (d.two) setDevicePref('notDoubles', [...(devicePref('notDoubles') || []), d.two]);
  else if (d.finish) {
    const [area, code] = JSON.parse(d.finish);
    if (finishShelf(area, code)) toast(code + ' is marked done.');
  } else if (d.here) {
    if (markHere(d.here)) toast('Recorded as found on its shelf.');
  } else if (d.lost) misplace([d.lost]);
  else if (d.save) {
    const copy = active().find((r) => r.id === d.save);
    if (copy && saveDetails(d.save, proposal(copy))) tidyFound.delete(d.save);
  } else if (d.saveAll !== undefined) {
    let saved = 0;
    for (const r of looseEnds().thin) {
      const changes = proposal(r);
      if (Object.keys(changes).length && saveDetails(r.id, changes)) {
        tidyFound.delete(r.id);
        saved++;
      }
    }
    toast(tidyPlural(saved, 'entry', 'entries') + ' filled in.');
  }
  options();
  render();
};
