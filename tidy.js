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
  // `into` says which entry this one was merged into, for the Archive (mending.js).
  next.history.push({
    id: gone.id,
    at,
    action: 'archive',
    before: structuredClone(gone.data),
    into: kept.id,
  });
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

// ---- A whole series at once -------------------------------------------------------------------
/** A book's place in its series as a number, or null when it carries none. */
function volumeNumber(r) {
  const n = parseFloat(String(r.data['Series #'] ?? ''));
  return Number.isFinite(n) ? n : null;
}
/**
 * The unshelved books that belong together: [{ series, copies }] for every series with two
 * or more of them waiting, the longest first, each in the order of its volumes.
 */
function unshelvedSeries(misplaced) {
  const groups = new Map();
  for (const r of misplaced) {
    const series = String(r.data.Series || '').trim();
    if (!series) continue;
    if (!groups.has(series)) groups.set(series, []);
    groups.get(series).push(r);
  }
  return [...groups]
    .filter(([, copies]) => copies.length > 1)
    .map(([series, copies]) => ({
      series,
      copies: copies.sort(
        (a, b) =>
          (volumeNumber(a) ?? 1e9) - (volumeNumber(b) ?? 1e9) ||
          String(a.data.Title ?? '').localeCompare(String(b.data.Title ?? ''), undefined, {
            numeric: true,
          }),
      ),
    }))
    .sort((a, b) => b.copies.length - a.copies.length || a.series.localeCompare(b.series));
}
/** "volumes 1 to 14", "volume 3", or '' when the books carry no numbers. */
function volumeSpan(copies) {
  const numbers = copies.map(volumeNumber);
  if (!copies.length || numbers.some((n) => n === null)) return '';
  const first = numbers[0],
    last = numbers[numbers.length - 1];
  return first === last ? 'volume ' + first : 'volumes ' + first + ' to ' + last;
}
/**
 * The bookcase a series most likely goes in: the one that already holds some of it, or
 * else the one with the fewest books, which is the one being filled.
 */
function seriesBookcase(books, series, areas) {
  const held = (area, test) => books.filter((r) => r.data['Shelf Area'] === area && test(r)).length;
  const home = areas
    .map((area) => [area, held(area, (r) => String(r.data.Series || '').trim() === series)])
    .sort((a, b) => b[1] - a[1])[0];
  if (home?.[1]) return home[0];
  return [...areas].sort((a, b) => held(a, () => true) - held(b, () => true))[0] || '';
}
/**
 * Puts copies on one shelf, as one change. Returns the change, so that it can be taken
 * back, or null when nothing moved.
 */
function placeTogether(ids, area, code) {
  const next = structuredClone(state),
    at = new Date().toISOString(),
    wanted = new Set(ids);
  let moved = 0;
  for (const copy of next.records) {
    if (!wanted.has(copy.id) || copy.collectionId || copy.deleted || copy.historicalOnly) continue;
    const before = homeShelf(copy);
    copy.data['Shelf Area'] = area;
    copy.data['Shelf Code'] = code;
    if (before === homeShelf(copy)) continue;
    next.history.push({ id: copy.id, action: 'move shelf', at, before, after: homeShelf(copy) });
    moved++;
  }
  if (!moved) return null;
  const change = { label: 'placing of ' + moved + ' on ' + code, before: state, after: next };
  return commit(next) ? { ...change, moved } : null;
}

// ---- The page -------------------------------------------------------------------------------------
// The sections left open, what each lookup found (id -> { state, changes }), the book
// being given a place, and whether a run of lookups is going on.
const tidyOpen = new Set(['doubles', 'unfinished']),
  tidyFound = new Map();
let tidyPlacing = '',
  tidyRun = false;
// The series being placed: its name, the bookcase shown, and the latest press, to take back.
let seriesPlacing = null;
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
/** How many a section has left, or the tick of one with nothing left. */
const tidyTally = (count) =>
  count
    ? '<span class="chip-count">' + count + '</span>'
    : '<span class="chip-count tidy-tick"><span aria-hidden="true">✓</span><span class="visually-hidden">all done</span></span>';
/** One section of the page: its name, how many, a line of explanation, and its rows. */
function tidySection(key, title, count, words, body) {
  return (
    '<details class="tidy-section" data-section="' +
    key +
    '"' +
    (count && tidyOpen.has(key) ? ' open' : '') +
    '><summary><span>' +
    esc(title) +
    '</span>' +
    tidyTally(count) +
    '</summary>' +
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

// ---- How far along, the kinds as chips, and one at a time ------------------------------------------
// The page as a list of sections, or one loose end at a time.
let tidyMode = 'list',
  // The loose end the card showed last: a new one slides in.
  tidyOneKey = '';
// The ones passed over in "one at a time", until the page is left for good.
const tidySkipped = new Set();
const tidyKinds = [
  ['doubles', 'Doubles'],
  ['unfinished', 'Shelves'],
  ['unscanned', 'Never scanned'],
  ['misplaced', 'Not on a shelf'],
  ['thin', 'Thin details'],
  ['noIsbn', 'No ISBN'],
];
/** How many loose ends each section has, by its key. */
function tidyCounts(ends) {
  return {
    doubles: ends.doubles.length,
    unfinished: ends.unfinished.length + ends.unchecked.length,
    unscanned: ends.unscanned.length,
    misplaced: ends.misplaced.length,
    thin: ends.thin.length,
    noIsbn: ends.noIsbn.length,
  };
}
/**
 * How far the clearing has come: { most, cleared }. `most` is the most there have been
 * since the page was last clear, which this device remembers; with nothing left it
 * starts again from nothing.
 */
function tidyProgress(total, most = 0) {
  const top = total ? Math.max(total, Number(most) || 0) : 0;
  return { most: top, cleared: top - total };
}
/** A ring that empties as the loose ends are cleared. */
function tidyRing(left, most) {
  const share = most ? Math.min(100, (left / most) * 100) : 0;
  return (
    '<svg class="ring" viewBox="0 0 100 100" role="img" aria-label="' +
    esc(left + ' left of ' + most) +
    '"><circle class="ring-track" cx="50" cy="50" r="42" pathLength="100"></circle>' +
    (share
      ? '<circle class="ring-mark" cx="50" cy="50" r="42" pathLength="100" stroke-dasharray="' +
        share.toFixed(2) +
        ' 100" transform="rotate(-90 50 50)"></circle>'
      : '') +
    '<text class="ring-figure" x="50" y="53" text-anchor="middle">' +
    left +
    '</text><text class="ring-of" x="50" y="68" text-anchor="middle">left</text></svg>'
  );
}
function drawTidyHead(ends, total) {
  const { most, cleared } = tidyProgress(total, devicePref('tidyMost')),
    counts = tidyCounts(ends),
    parent = typeof deviceIsParent !== 'function' || deviceIsParent();
  if ((devicePref('tidyMost') || 0) !== most) setDevicePref('tidyMost', most);
  if (!total || !parent) tidyMode = 'list';
  $('#tidy-ring').innerHTML = total
    ? tidyRing(total, most)
    : '<span class="tidy-clear" aria-hidden="true">✓</span>';
  $('#tidy-left').textContent = total
    ? tidyPlural(total, 'loose end', 'loose ends') + ' left'
    : 'Nothing left to put right';
  $('#tidy-summary').textContent = total
    ? (cleared ? cleared + ' put right since there were ' + most + '. ' : '') +
      'Each one has its own way out; nothing here is urgent.'
    : 'Every scanned shelf is accounted for.';
  const mode = $('#tidy-mode');
  mode.hidden = !total;
  mode.textContent = tidyMode === 'one' ? 'Back to the list' : 'One at a time';
  mode.setAttribute('aria-pressed', tidyMode === 'one');
  $('#tidy-chips').hidden = tidyMode === 'one';
  $('#tidy-sections').hidden = tidyMode === 'one';
  $('#tidy-one').hidden = tidyMode !== 'one';
  $('#tidy-chips').innerHTML = tidyKinds
    .map(
      ([key, label]) =>
        '<button type="button" class="chip shelf-chip' +
        (counts[key] ? '' : ' is-clear') +
        '" data-jump="' +
        key +
        '">' +
        label +
        ' ' +
        tidyTally(counts[key]) +
        '</button>',
    )
    .join('');
}
/**
 * The loose ends to go through one at a time: [{ key, kind, … }]. The ones a press
 * answers come first and the books that need a shelf chosen last. A book without an
 * ISBN is not one of them, as it is not counted.
 */
function tidyQueue(ends) {
  return [
    ...ends.doubles.map(([keep, extra]) => ({
      key: 'double ' + pairKey(keep, extra),
      kind: 'double',
      keep,
      extra,
    })),
    ...ends.unfinished.map((s) => ({
      key: 'finish ' + s.area + '|' + s.code,
      kind: 'finish',
      ...s,
    })),
    ...ends.unchecked.map((s) => ({ key: 'scan ' + s.area + '|' + s.code, kind: 'scan', ...s })),
    ...ends.unscanned.map((record) => ({ key: 'here ' + record.id, kind: 'here', record })),
    ...ends.thin.map((record) => ({ key: 'thin ' + record.id, kind: 'thin', record })),
    ...ends.misplaced.map((record) => ({ key: 'place ' + record.id, kind: 'place', record })),
  ];
}
/** Whose turn it is: { item, waiting, skipped }, the item null when none waits. */
function tidyTurn(queue, skipped) {
  const waiting = queue.filter((item) => !skipped.has(item.key));
  return {
    item: waiting[0] || null,
    waiting: waiting.length,
    skipped: queue.length - waiting.length,
  };
}
/** One loose end as a card: what it is, what is the matter, and its answers as buttons. */
function tidyOneCard(item) {
  const cover = (r) =>
      '<button type="button" class="one-cover" data-copy="' +
      esc(r.id) +
      '" aria-label="' +
      esc('Open ' + (r.data.Title || 'Untitled')) +
      '">' +
      coverTile(r) +
      '</button>',
    // The answer a swipe to the right gives is marked data-yes.
    yes = (name, value, label) =>
      tidyButton(name, value, label, true).replace('<button ', '<button data-yes '),
    title = (r) => esc(r?.data.Title || 'Untitled'),
    place = (s) => JSON.stringify([s.area, s.code]),
    shelf = (s) => '<span class="one-shelf" aria-hidden="true">' + esc(s.code) + '</span>';
  let eyebrow, pictures, heading, lines, answers;
  if (item.kind === 'double') {
    const { keep, extra } = item,
      after = { ...keep, data: mergePlan(keep, extra).data };
    eyebrow = 'Possible double';
    pictures = cover(keep) + cover(extra);
    heading = 'Are these one book?';
    lines = [
      title(keep) + ' · ' + esc(bookLine(keep)),
      title(extra) + ' · ' + esc(bookLine(extra)),
      '<strong>Merged:</strong> ' + title(after) + ' · ' + esc(bookLine(after)),
    ];
    answers =
      yes('merge', pairKey(keep, extra), 'Merge') +
      tidyButton('two', pairKey(keep, extra), 'They are two books');
  } else if (item.kind === 'finish') {
    eyebrow = 'Shelf to finish';
    pictures = shelf(item);
    heading = esc(item.code);
    lines = [
      esc(item.area),
      esc(
        tidyPlural(item.ids.length, 'book', 'books') + ' put here, and the shelf not checked off.',
      ),
    ];
    answers =
      yes('finish', place(item), 'Mark it done') + tidyButton('scan', place(item), 'Open it');
  } else if (item.kind === 'scan') {
    eyebrow = 'Shelf never checked';
    pictures = shelf(item);
    heading = esc(item.code);
    lines = [
      esc(item.area),
      esc(tidyPlural(item.count, 'book', 'books') + ' listed here, and the shelf never checked.'),
    ];
    answers = yes('scan', place(item), 'Scan it');
  } else if (item.kind === 'here') {
    const r = item.record;
    eyebrow = 'Never scanned';
    pictures = cover(r);
    heading = title(r);
    lines = [
      esc(r.data.Author || ''),
      esc('Listed on ' + homeShelf(r) + ', and not found there when the shelf was checked.'),
    ];
    answers = yes('here', r.id, 'It is here') + tidyButton('lost', r.id, 'Misplaced');
  } else if (item.kind === 'place') {
    const r = item.record,
      // Where its series or its author's other books stand, as the shelf offered first.
      hint =
        typeof suggestShelf === 'function'
          ? suggestShelf(
              active().filter((other) => other.id !== r.id && hasPlace(other)),
              r.data,
            )
          : null,
      choices = shelfChoices(),
      offered = hint ? 'value="' + esc(JSON.stringify([hint.area, hint.code])) + '"' : '',
      known = !!offered && choices.includes(offered);
    eyebrow = 'Not on a shelf';
    pictures = cover(r);
    heading = title(r);
    lines = [
      esc(r.data.Author || ''),
      esc(
        r.data['Shelf Area']
          ? 'It is in ' + r.data['Shelf Area'] + '.'
          : 'It has no place recorded.',
      ),
      known ? esc(hint.code + ' is offered: ' + hint.why + '.') : '',
    ];
    // Placing is never a swipe: the shelf has to be looked at first.
    answers =
      '<form class="tidy-place" data-place-form="' +
      esc(r.id) +
      '"><label>It goes on<select name="where">' +
      (known ? choices.replace(offered, offered + ' selected') : choices) +
      '</select></label><button class="chip bookcase-done">Put it there</button></form>' +
      tidyButton('shelving', '', 'Shelve by scanning');
  } else {
    const r = item.record,
      found = tidyFound.get(r.id),
      offer = Object.entries(proposal(r))
        .map(([field, value]) => esc((field === 'Format' ? 'Binding' : field) + ': ' + value))
        .join(' · '),
      lacks = thinDetails(r)
        .map(
          (f) => ({ Title: 'its title is untidy', Author: 'no author', Format: 'no binding' })[f],
        )
        .join(', '),
      canLook = canonicalISBN(r.data.ISBN) && !found;
    eyebrow = 'Thin details';
    pictures = cover(r);
    heading = title(r);
    lines = [
      esc([r.data.Author, homeShelf(r)].filter(Boolean).join(' · ')),
      esc(lacks ? lacks[0].toUpperCase() + lacks.slice(1) + '.' : ''),
      offer
        ? '<strong>Would become:</strong> ' + offer
        : found?.state === 'wait'
          ? 'Looking it up…'
          : found?.state === 'none'
            ? 'Open Library has nothing more.'
            : found?.state === 'failed'
              ? 'Open Library could not be reached.'
              : '',
    ];
    answers =
      (offer ? yes('save', r.id, 'Save') : canLook ? yes('look', r.id, 'Look it up') : '') +
      tidyButton('edit', r.id, 'Edit');
  }
  return (
    '<article class="one-card" data-kind="' +
    item.kind +
    '"><div class="one-pictures">' +
    pictures +
    '</div><div class="one-text"><p class="eyebrow">' +
    eyebrow +
    '</p><h2>' +
    heading +
    '</h2>' +
    lines
      .filter(Boolean)
      .map((line) => '<p>' + line + '</p>')
      .join('') +
    '</div><div class="one-answers">' +
    answers +
    '</div><div class="one-foot">' +
    tidyButton('one-skip', item.key, 'Skip') +
    '</div></article>'
  );
}
function drawTidyOne(ends) {
  const box = $('#tidy-one');
  if (tidyMode !== 'one') {
    tidyOneKey = '';
    box.innerHTML = '';
    return;
  }
  const { item, waiting, skipped } = tidyTurn(tidyQueue(ends), tidySkipped),
    // Whoever was answering with the keyboard goes on answering.
    within = typeof document !== 'undefined' && !!box.contains?.(document.activeElement);
  box.innerHTML =
    '<p class="one-count" role="status">' +
    (item ? waiting + ' to go' : 'That is all of them') +
    (skipped ? ' · ' + skipped + ' skipped' : '') +
    '</p>' +
    (item
      ? tidyOneCard(item)
      : '<div class="one-card one-end"><p>' +
        (skipped
          ? 'You have been through every one but the ' +
            (skipped === 1 ? 'one' : skipped) +
            ' you skipped.'
          : 'Nothing left to put right.') +
        '</p><div class="one-answers">' +
        (skipped ? tidyButton('one-again', '', 'Go through those', true) : '') +
        '</div></div>');
  const card = box.querySelector?.('.one-card'),
    fresh = (item?.key || '') !== tidyOneKey;
  tidyOneKey = item?.key || '';
  if (!card) return;
  if (within) card.querySelector('.one-answers button, .one-answers select')?.focus();
  if (
    fresh &&
    typeof stillMotion === 'function' &&
    !stillMotion() &&
    typeof card.animate === 'function'
  )
    card.animate(
      [
        { opacity: 0, translate: '48px 0' },
        { opacity: 1, translate: '0 0' },
      ],
      { duration: 220, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' },
    );
}
function drawTidy() {
  const ends = looseEnds(),
    total = looseEndCount(ends),
    top = (list) => list.slice(0, tidyShown);
  drawTidyHead(ends, total);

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
  const together = unshelvedSeries(ends.misplaced);
  const misplaced =
    '<p>' +
    tidyButton('shelving', '', 'Shelve by scanning') +
    '</p>' +
    (together.length
      ? '<ul class="tidy-list tidy-series">' +
        together
          .map(
            ({ series, copies }) =>
              '<li class="tidy-row"><div><strong>' +
              esc(series) +
              '</strong><small>' +
              esc(
                [tidyPlural(copies.length, 'book', 'books') + ' waiting', volumeSpan(copies)]
                  .filter(Boolean)
                  .join(' · '),
              ) +
              '</small></div><div class="tidy-actions">' +
              tidyButton('series', series, 'Place the series', true) +
              '</div></li>',
          )
          .join('') +
        '</ul>'
      : '') +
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
      'In Misplaced, or with no place recorded. Scan them onto their shelf, place a whole series with one press, or place one by hand.',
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
  drawTidyOne(ends);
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
function tidyPlaceSubmit(e) {
  const id = e.target.dataset.placeForm;
  if (!id) return;
  e.preventDefault();
  const [area, code] = JSON.parse(e.target.elements.where.value);
  tidyPlacing = '';
  if (moveToCubby(id, code, area)) options();
  render();
}
function tidyPress(e) {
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
  if (d.series) return openSeriesPlace(d.series);
  if (d.place !== undefined) tidyPlacing = d.place;
  else if (d.oneSkip) tidySkipped.add(d.oneSkip);
  else if (d.oneAgain !== undefined) tidySkipped.clear();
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
}
for (const box of [$('#tidy-sections'), $('#tidy-one')]) {
  box.onclick = tidyPress;
  box.onsubmit = tidyPlaceSubmit;
}
$('#tidy-mode').onclick = () => {
  tidyMode = tidyMode === 'one' ? 'list' : 'one';
  drawTidy();
};
// A chip opens its section, alone, and goes to it.
$('#tidy-chips').onclick = (e) => {
  const key = e.target.closest('[data-jump]')?.dataset.jump;
  if (!key) return;
  tidyMode = 'list';
  tidyOpen.clear();
  tidyOpen.add(key);
  drawTidy();
  $('#tidy-sections')
    .querySelector('[data-section="' + key + '"]')
    ?.scrollIntoView({
      block: 'start',
      behavior: typeof stillMotion === 'function' && !stillMotion() ? 'smooth' : 'auto',
    });
};

// ---- Placing a series: a bookcase to press a cubby of ---------------------------------------------
/** The books of the series being placed that still wait, in the order of their volumes. */
function seriesWaiting() {
  return (
    unshelvedSeries(looseEnds().misplaced).find((g) => g.series === seriesPlacing?.series)
      ?.copies ||
    // The last one of a series is no longer a group of its own.
    looseEnds().misplaced.filter(
      (r) => String(r.data.Series || '').trim() === seriesPlacing?.series,
    )
  );
}
function openSeriesPlace(series) {
  const books = active(),
    areas = shelfAreas(books).filter((area) => !noBookcase.includes(area));
  if (!areas.length) {
    toast('There is no bookcase to put them in yet. Add one on the Bookcases page.');
    return;
  }
  seriesPlacing = { series, area: seriesBookcase(books, series, areas), last: null, said: '' };
  drawSeriesPlace();
  $('#series-place').showModal();
}
function drawSeriesPlace() {
  const books = active(),
    waiting = seriesWaiting(),
    areas = shelfAreas(books).filter((area) => !noBookcase.includes(area)),
    layout = bookcaseLayout(books, undefined, seriesPlacing.area),
    upto = $('#series-place-upto');
  $('#series-place-heading').textContent = 'Place ' + seriesPlacing.series;
  $('#series-place-what').textContent = waiting.length
    ? [tidyPlural(waiting.length, 'book', 'books') + ' waiting', volumeSpan(waiting)]
        .filter(Boolean)
        .join(' · ')
    : 'All of them have a shelf now.';
  $('#series-place-said').textContent = seriesPlacing.said;
  $('#series-place-undo').hidden = !seriesPlacing.last;
  $('#series-place-area').innerHTML = areas
    .map((area) => optionTag(area, area, seriesPlacing.area))
    .join('');
  // How far along the run the next press goes: all of it, unless a shorter run is chosen.
  $('#series-place-upto-label').hidden = waiting.length < 2;
  upto.innerHTML = waiting
    .map((r, i) =>
      optionTag(
        String(i + 1),
        i === waiting.length - 1
          ? 'all ' + waiting.length
          : (volumeNumber(r) !== null ? 'volume ' + volumeNumber(r) : r.data.Title || 'Untitled') +
              ' (' +
              tidyPlural(i + 1, 'book', 'books') +
              ')',
        String(waiting.length),
      ),
    )
    .join('');
  const grid = $('#series-place-grid');
  grid.hidden = !waiting.length;
  $('#series-place-tools').hidden = !waiting.length;
  $('#series-place-hint').hidden = !waiting.length;
  grid.innerHTML = layout.cells
    .map((code) => {
      if (!code) return '<span class="cubby-gap" aria-hidden="true"></span>';
      if (layout.notBooks.includes(code))
        return (
          '<span class="series-cubby series-cubby--other"><strong>' +
          esc(code) +
          '</strong><small>Not books</small></span>'
        );
      const held = cubbyCopies(books, seriesPlacing.area, code).length;
      return (
        '<button type="button" class="series-cubby" data-code="' +
        esc(code) +
        '" aria-label="' +
        esc(code + ', ' + (held ? tidyPlural(held, 'book', 'books') : 'empty')) +
        '"><strong>' +
        esc(code) +
        '</strong><small>' +
        (held
          ? held +
            '<span class="series-cubby-word">' +
            (held === 1 ? ' book' : ' books') +
            '</span>'
          : 'Empty') +
        '</small></button>'
      );
    })
    .join('');
  grid.style.gridTemplateColumns = 'repeat(' + layout.columns + ', minmax(0, 1fr))';
  // Many cubbies across leave room for a number only on a narrow screen.
  grid.classList.toggle('series-place-grid--tight', layout.columns > 4);
}
$('#series-place-area').onchange = (e) => {
  if (!seriesPlacing) return;
  seriesPlacing.area = e.target.value;
  drawSeriesPlace();
};
$('#series-place-grid').onclick = (e) => {
  const code = e.target.closest('[data-code]')?.dataset.code;
  if (!code || !seriesPlacing) return;
  const waiting = seriesWaiting(),
    run = waiting.slice(0, Number($('#series-place-upto').value) || waiting.length),
    change = placeTogether(
      run.map((r) => r.id),
      seriesPlacing.area,
      code,
    );
  if (!change) return;
  seriesPlacing.last = change;
  seriesPlacing.said =
    [tidyPlural(change.moved, 'book', 'books'), volumeSpan(run)].filter(Boolean).join(', ') +
    ' put on ' +
    code +
    '.';
  drawSeriesPlace();
};
$('#series-place-undo').onclick = () => {
  if (!seriesPlacing?.last) return;
  undoLast(seriesPlacing.last, true);
  seriesPlacing.last = null;
  seriesPlacing.said = '';
  drawSeriesPlace();
};
$('#series-place-done').onclick = () => $('#series-place').close();
$('#series-place').addEventListener('close', () => {
  seriesPlacing = null;
  options();
  render();
});
