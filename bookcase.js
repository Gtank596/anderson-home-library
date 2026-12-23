'use strict';
// The shelves drawn as the bookcases they are.
//
// Every shelf area the books name (the Pretty Side, the main shelves, any other room)
// has a bookcase of its own. Each cubby is a box with its books standing in it as
// spines. Pressing a cubby opens it underneath, as a list. A book is moved by dragging
// its spine, or its name, onto another cubby (shelf-drag.js).
//
// A bookcase is laid out by whoever owns it: how many cubbies across, which cubby sits
// where, and the empty spaces the furniture has. The layout is part of the library, so
// every device draws the same bookcase. A cubby that holds books but was never placed is
// added at the end, so nothing can go missing from the picture.
//
// A new bookcase is made here too: its name, how many cubbies across and down, and it is
// ready to have its books scanned onto it. A cubby that holds something else (puzzles,
// games) is marked so, and is not counted among the shelves to check.
//
// An open cubby can be checked against the shelf itself, spine by spine, and emptied
// into another cubby in one move.

const prettyArea = 'Pretty Side';
// The bookcase the page is showing.
let bookcaseArea = prettyArea;
/** The name a bookcase's layout is saved under. The Pretty Side's came first. */
const layoutId = (area) => (area === prettyArea ? 'pretty' : 'area:' + area);
/**
 * The shelf areas that have a bookcase, the Pretty Side first: every one a shelved book
 * names, and every one whose shelves have been set out, though it stands empty. That is
 * how a new bookcase begins: its shelves first, and then the books scanned onto them.
 */
function shelfAreas(records = active()) {
  const counts = new Map();
  for (const l of state.layouts || [])
    if (l.id.startsWith('area:') && validLayout(l) && l.cells.some(Boolean))
      counts.set(l.id.slice(5), 0);
  for (const r of records)
    if (!r.collectionId && r.data['Shelf Code'] && r.data['Shelf Area'])
      counts.set(r.data['Shelf Area'], (counts.get(r.data['Shelf Area']) || 0) + 1);
  // After the Pretty Side, the fullest first.
  const areas = [...counts.keys()].sort(
    (a, b) => counts.get(b) - counts.get(a) || a.localeCompare(b),
  );
  return [prettyArea, ...areas.filter((a) => a !== prettyArea)];
}
/** The shelf codes in use in one area, in order. */
function areaCodes(records, area) {
  return [
    ...new Set(
      records
        .filter((r) => r.data['Shelf Area'] === area && r.data['Shelf Code'])
        .map((r) => r.data['Shelf Code']),
    ),
  ].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}
/**
 * A bookcase before anyone arranges it. The Pretty Side is P01 to P24, four across; any
 * other area is the shelf codes its books use, six across.
 */
function usualLayout(area = prettyArea, records = []) {
  if (area === prettyArea)
    return {
      columns: 4,
      cells: Array.from({ length: 24 }, (_, i) => 'P' + String(i + 1).padStart(2, '0')),
    };
  const cells = areaCodes(records, area);
  return { columns: Math.min(6, Math.max(1, cells.length)), cells };
}
/** Whether a layout can be drawn: 1 to 12 across, each cell a cubby's code or an empty space. */
function validLayout(layout) {
  return (
    !!layout &&
    Number.isInteger(layout.columns) &&
    layout.columns >= 1 &&
    layout.columns <= 12 &&
    Array.isArray(layout.cells) &&
    layout.cells.length <= 400 &&
    layout.cells.every((c) => c === null || (typeof c === 'string' && c.trim() !== '')) &&
    new Set(layout.cells.filter(Boolean)).size === layout.cells.filter(Boolean).length &&
    (layout.notBooks === undefined ||
      (Array.isArray(layout.notBooks) &&
        layout.notBooks.every((c) => typeof c === 'string' && layout.cells.includes(c))))
  );
}
/**
 * The layout to draw for an area: the one saved with the library, or the usual one,
 * followed by any cubby of that area that holds books and has no place in it yet. Once
 * someone has said what shelves there are, those last ones are `strays`: books listed on a
 * shelf the bookcase does not have. They are kept apart from the real ones wherever the
 * bookcase is shown. `saved` may be given; null means "as if nothing were saved".
 */
function bookcaseLayout(records = active(), saved, area = prettyArea) {
  if (saved === undefined) saved = (state.layouts || []).find((l) => l.id === layoutId(area));
  const base = validLayout(saved) ? saved : usualLayout(area, records),
    cells = [...base.cells],
    placed = new Set(cells.filter(Boolean)),
    more = areaCodes(records, area).filter((code) => !placed.has(code));
  return {
    columns: base.columns,
    cells: [...cells, ...more],
    strays: base === saved ? more : [],
    // Cubbies that hold something other than books, while no book stands in them.
    notBooks: (base.notBooks || []).filter(
      (code) =>
        !records.some((r) => r.data['Shelf Area'] === area && r.data['Shelf Code'] === code),
    ),
  };
}
/** The shelves a bookcase really has for books, in order. */
function realShelves(records, area) {
  const { cells, strays, notBooks } = bookcaseLayout(records, undefined, area);
  return cells.filter((code) => code && !strays.includes(code) && !notBooks.includes(code));
}
const noBookcase = ['Misplaced', 'Unplaced', 'Not Shelved', 'In Use'];
/**
 * A new bookcase: its name, and its cubbies across and down, named with a letter or two and
 * a number (A01, A02, …) from the top left. Returns '' when it is made, or what is wrong.
 */
function newBookcase(name, across, down, letter = '') {
  const area = String(name || '')
      .replace(/\s+/g, ' ')
      .trim(),
    taken = [...shelfAreas(), ...noBookcase].map((a) => norm(a));
  if (!area) return 'Give the bookcase a name.';
  if (area.length > 40 || area.includes('·')) return 'Give it a shorter, plainer name.';
  if (taken.includes(norm(area))) return 'There is already a place called ' + area + '.';
  if (!Number.isInteger(across) || across < 1 || across > 12) return 'Across is 1 to 12.';
  if (!Number.isInteger(down) || down < 1 || down > 30) return 'Down is 1 to 30.';
  // The letters its cubbies begin with: the name's first, unless another bookcase's cubbies
  // begin so. Then its initials, or its first letters, so that "G08" is one place only.
  const letters = area.replace(/[^\p{L} ]/gu, '').toUpperCase(),
    words = letters.split(' ').filter(Boolean),
    squeezed = words.join(''),
    inUse = (prefix) =>
      shelfAreas().some((other) =>
        bookcaseLayout(active(), undefined, other).cells.some(
          (code) => code && code.startsWith(prefix) && /^\d/.test(code.slice(prefix.length)),
        ),
      ),
    first =
      [
        String(letter).toUpperCase(),
        squeezed.slice(0, 1),
        words.length > 1 ? words.map((w) => w[0]).join('') : '',
        squeezed.slice(0, 2),
        squeezed.slice(0, 3),
      ].find((prefix) => prefix && !inUse(prefix)) || 'S',
    cells = Array.from({ length: across * down }, (_, i) => first + String(i + 1).padStart(2, '0'));
  return saveLayout({ columns: across, cells }, area) ? '' : 'That could not be saved.';
}
/** Takes away a bookcase that stands empty. One with books on it stays. */
function removeBookcase(area) {
  if (area === prettyArea || active().some((r) => r.data['Shelf Area'] === area)) return false;
  return saveLayout({ columns: 1, cells: [] }, area);
}
/** Gives a shelf a place at the end of a bookcase whose shelves have been set out. */
function addShelf(area, code) {
  const saved = (state.layouts || []).find((l) => l.id === layoutId(area));
  if (!saved || saved.cells.includes(code)) return;
  saveLayout({ columns: saved.columns, cells: [...saved.cells, code] }, area);
}
/** Saves a layout for every device. The usual one is not kept: it is what is drawn anyway. */
function saveLayout(layout, area = prettyArea) {
  if (!validLayout(layout)) return false;
  // Empty spaces at the end are nothing.
  const cells = [...layout.cells];
  while (cells.length && cells[cells.length - 1] === null) cells.pop();
  const id = layoutId(area),
    notBooks = (layout.notBooks || []).filter((code) => cells.includes(code)),
    tidy = { id, columns: layout.columns, cells, ...(notBooks.length ? { notBooks } : {}) },
    usual = usualLayout(area, active()),
    next = structuredClone(state);
  next.layouts = (next.layouts || []).filter((l) => l.id !== id);
  if (
    tidy.columns !== usual.columns ||
    JSON.stringify(cells) !== JSON.stringify(usual.cells) ||
    notBooks.length
  )
    next.layouts.push(tidy);
  if (!next.layouts.length) delete next.layouts;
  if (JSON.stringify(next.layouts) === JSON.stringify(state.layouts)) return true;
  return commit(next, 'new arrangement of the bookcase', 'Bookcase arranged.');
}
/** A layout with two of its cells changed places. */
function swapCells(layout, a, b) {
  const cells = [...layout.cells];
  while (cells.length <= Math.max(a, b)) cells.push(null);
  [cells[a], cells[b]] = [cells[b], cells[a]];
  return { ...layout, cells };
}

// ---- Checking a cubby, and emptying one ------------------------------------------------
/** What a shelf check calls a cubby: the same words a copy's home shelf is written in. */
const cubbyPlace = (area, code) => [area, code].filter(Boolean).join(' · ');
/** The copies whose own record puts them in a cubby. */
function cubbyCopies(records, area, code) {
  return records.filter(
    (r) => !r.collectionId && r.data['Shelf Area'] === area && r.data['Shelf Code'] === code,
  );
}
/**
 * Every cubby by the name a location or a printed label has for it: Map("Pretty Side ·
 * P08" -> { area, code }). A place that also holds something from another collection is
 * left out, since the check here goes by books alone.
 */
function bookcasePlaces() {
  const books = active(),
    others = new Set(
      lendable()
        .filter((r) => r.collectionId)
        .map(homeShelf),
    ),
    places = new Map();
  for (const area of shelfAreas(books))
    for (const code of bookcaseLayout(books, undefined, area).cells)
      if (code && !others.has(cubbyPlace(area, code)))
        places.set(cubbyPlace(area, code), { area, code });
  return places;
}
/** The last check of a cubby, as the history has it, or null. */
function lastCheck(history, place) {
  return history.filter((h) => h?.action === 'shelf check' && h.location === place).at(-1) || null;
}
/**
 * Records a check of one cubby: which of its copies were seen there. A copy out on loan
 * is counted as such, and any other copy not seen is recorded as unconfirmed.
 */
function saveCubbyCheck(area, code, seen, evenEmpty = false) {
  const expected = cubbyCopies(active(), area, code);
  // A shelf scanned and found empty is checked too; a cubby opened by hand has nothing to check.
  if (!expected.length && !evenEmpty) return false;
  const here = new Set(seen),
    next = structuredClone(state);
  next.history.push({
    action: 'shelf check',
    at: new Date().toISOString(),
    location: cubbyPlace(area, code),
    present: expected.filter((r) => !r.loan && here.has(r.id)).map((r) => r.id),
    loaned: expected.filter((r) => r.loan).map((r) => r.id),
    missing: expected.filter((r) => !r.loan && !here.has(r.id)).map((r) => r.id),
  });
  return commit(next);
}
/** Moves every book in one cubby to another, as one change. Returns how many moved. */
function moveCubby(area, from, to) {
  if (!to || from === to) return 0;
  const next = structuredClone(state),
    at = new Date().toISOString();
  let moved = 0;
  for (const copy of next.records) {
    if (copy.collectionId || copy.deleted || copy.historicalOnly) continue;
    if (copy.data['Shelf Area'] !== area || copy.data['Shelf Code'] !== from) continue;
    const before = homeShelf(copy);
    copy.data['Shelf Code'] = to;
    next.history.push({ id: copy.id, action: 'move shelf', at, before, after: homeShelf(copy) });
    moved++;
  }
  if (!moved) return 0;
  const words = moved + (moved === 1 ? ' book' : ' books');
  return commit(
    next,
    'move of ' + words + ' to ' + to,
    words + ' moved from ' + from + ' to ' + to + '.',
  )
    ? moved
    : 0;
}

// ---- Drawing -----------------------------------------------------------------------------
// The cubby that is open underneath, the copy being pointed out, the arranging in hand,
// and the check in hand: { code, seen } with the copies ticked so far.
let openCubby = '',
  foundCopy = '',
  // Whether a new bookcase is being described.
  addingCase = false,
  arranging = null,
  pickedCell = -1,
  checking = null;
/** One book standing in its cubby: its spine or cover photo, or a coloured spine. */
function spine(record, placement, dim) {
  const title = record?.data.Title || placement?.title || 'Unidentified';
  if (!record)
    return (
      '<span class="spine spine--unknown" title="' +
      esc(title + ' · not matched to a copy') +
      '"></span>'
    );
  const photo =
    typeof photoUrls !== 'undefined' &&
    (photoUrls.get(photoKey(record.id, 'Spine')) || photoUrls.get(photoKey(record.id, 'Cover')));
  const ticked = checking?.code === record.data['Shelf Code'] && checking.seen.has(record.id);
  return (
    '<button type="button" class="spine placement-link tile-' +
    (dayNumber(record.id) % 6) +
    (dim ? ' dim' : '') +
    (record.id === foundCopy ? ' found' : '') +
    (record.loan ? ' out' : '') +
    (ticked ? ' seen' : '') +
    '" data-copy="' +
    esc(record.id) +
    '" title="' +
    esc(title + (record.loan ? ' · out on loan' : '')) +
    '" aria-label="' +
    esc(title) +
    '">' +
    (photo ? '<img src="' + photo + '" alt="">' : '') +
    '</button>'
  );
}
function drawBookcase(all, query) {
  // Off the page, there is nothing to draw, and nothing is being pointed out or arranged.
  if (view !== 'pretty') {
    foundCopy = '';
    addingCase = false;
    arranging = null;
    checking = null;
    pickedCell = -1;
    return;
  }
  const areas = shelfAreas(all);
  if (!areas.includes(bookcaseArea)) bookcaseArea = areas[0];
  const records = all.filter((r) => r.data['Shelf Area'] === bookcaseArea),
    grid = $('#shelf-map-grid'),
    layout = arranging || bookcaseLayout(all, undefined, bookcaseArea),
    typed = String(query || '').trim();
  const hit = ({ placement, record }) =>
    !typed ||
    (placement && norm(Object.values(placement).join(' ')).includes(norm(typed))) ||
    (record && matches(record.data, typed));
  if (openCubby && !layout.cells.includes(openCubby)) openCubby = '';
  if (checking && checking.code !== openCubby) checking = null;
  // Which bookcase: one chip for each shelf area.
  $('#bookcase-areas').hidden = areas.length < 2 || !!arranging;
  $('#bookcase-areas').innerHTML = areas
    .map(
      (area) =>
        '<button type="button" class="chip shelf-chip" data-area="' +
        esc(area) +
        '" aria-pressed="' +
        (area === bookcaseArea) +
        '">' +
        esc(area) +
        ' <span class="chip-count">' +
        all.filter((r) => r.data['Shelf Area'] === area).length +
        '</span></button>',
    )
    .join('');
  $('#bookcase-title').textContent = bookcaseArea;
  // The way to keep this bookcase on one's home page (personal.js).
  $('#bookcase-pin').innerHTML =
    typeof pinButton === 'function' ? pinButton('bookcase', bookcaseArea) : '';
  if (bookcaseArea !== prettyArea)
    $('#shelf-map-note').textContent =
      records.length +
      (records.length === 1 ? ' copy' : ' copies') +
      ' in ' +
      layout.cells.filter(Boolean).length +
      (layout.cells.filter(Boolean).length === 1 ? ' cubby' : ' cubbies') +
      '. Press a cubby to open it, and a spine to open the book.';
  // Books listed on a shelf this bookcase does not have, under it and not among its shelves.
  const strays = (!arranging && layout.strays) || [];
  $('#shelf-strays').hidden = !strays.length;
  $('#shelf-strays').innerHTML = strays.length
    ? '<span>Listed on shelves that are not here:</span>' +
      strays
        .map(
          (code) =>
            '<button type="button" class="chip" data-stray="' +
            esc(code) +
            '" aria-pressed="' +
            (code === openCubby) +
            '">' +
            esc(code) +
            ' <span class="chip-count">' +
            cubbyCopies(records, bookcaseArea, code).length +
            '</span></button>',
        )
        .join('')
    : '';
  grid.innerHTML = layout.cells
    .filter((code) => !strays.includes(code))
    .map((code, i) => {
      if (arranging)
        return (
          '<button type="button" class="' +
          (code ? 'cubby' : 'cubby-gap') +
          (i === pickedCell ? ' picked' : '') +
          '" data-cell="' +
          i +
          '" aria-pressed="' +
          (i === pickedCell) +
          '">' +
          (code
            ? '<span class="cubby-code">' +
              esc(code) +
              '</span>' +
              (layout.notBooks?.includes(code) ? ' <small>Not books</small>' : '')
            : 'Empty space') +
          '</button>'
        );
      if (!code) return '<div class="cubby-gap" aria-hidden="true"></div>';
      if (layout.notBooks?.includes(code))
        return (
          '<div class="cubby cubby--other" data-shelf="' +
          esc(code) +
          '"><span class="cubby-head"><span class="cubby-code">' +
          esc(code) +
          '</span><span class="cubby-count">Not books</span></span></div>'
        );
      const { rows, copies, unmatched } = cubbyContents(code, records),
        hits = typed ? rows.filter(hit).length : 0;
      return (
        '<div class="cubby' +
        (code === openCubby ? ' open' : '') +
        (typed && hits ? ' has-hit' : '') +
        '" data-shelf="' +
        esc(code) +
        '"><button type="button" class="cubby-head" data-cubby="' +
        esc(code) +
        '" aria-expanded="' +
        (code === openCubby) +
        '"><span class="cubby-code">' +
        esc(code) +
        '</span><span class="cubby-count">' +
        copies +
        (unmatched ? ' + ' + unmatched : '') +
        '</span></button><div class="cubby-spines">' +
        rows.map((row) => spine(row.record, row.placement, typed && !hit(row))).join('') +
        '</div></div>'
      );
    })
    .join('');
  // The grid's width is the reader's own choice, so it is set here and not in a stylesheet.
  grid.style.gridTemplateColumns = 'repeat(' + layout.columns + ', minmax(0, 1fr))';
  drawOpenCubby(records, hit, typed, layout);
  drawBookcaseTools(layout);
}
/** The open cubby's books as a list, with its last check and what can be done with it. */
function drawOpenCubby(records, hit, typed, layout) {
  const box = $('#cubby-open');
  box.hidden = !openCubby || !!arranging;
  if (box.hidden) return;
  const { rows, copies, unmatched, left } = cubbyContents(openCubby, records),
    shown = rows.filter(hit),
    last = lastCheck(state.history, cubbyPlace(bookcaseArea, openCubby)),
    others = layout.cells.filter(
      (code) => code && code !== openCubby && !layout.strays?.includes(code),
    );
  const typing = document.activeElement?.id === 'cubby-find';
  // How many of the books here have no picture yet (pictures.js).
  const bare =
    typeof hasPicture === 'function'
      ? rows.filter((r) => r.record && !hasPicture(r.record)).length
      : 0;
  const row = ({ placement: x, record }) => {
    const title = record?.data.Title || x.title,
      ticked = checking && record && checking.seen.has(record.id);
    return (
      '<li' +
      (x?.sequence ? ' value="' + x.sequence + '"' : '') +
      '>' +
      (checking && record && !record.loan
        ? '<button type="button" class="check-tick" data-seen="' +
          esc(record.id) +
          '" aria-pressed="' +
          !!ticked +
          '">' +
          (ticked ? '✓ Here' : 'Here?') +
          '</button> '
        : '') +
      (record
        ? '<button class="placement-link' +
          (record.id === foundCopy ? ' found' : '') +
          '" data-copy="' +
          esc(record.id) +
          '">' +
          esc(title) +
          '</button>'
        : '<strong>' + esc(title) + '</strong>') +
      '<small>' +
      esc(x?.binding || (record ? binding(record.data) : '')) +
      (record?.loan ? ' · out on loan' : '') +
      (!x
        ? bookcaseArea === prettyArea
          ? ' · placed here since the shelves were last confirmed'
          : ''
        : x.sequence === null
          ? ' · within-cubby order unconfirmed'
          : '') +
      (x?.edition_or_cover ? ' · ' + esc(x.edition_or_cover) : '') +
      '</small>' +
      (x?.review ? '<p class="small">' + esc(x.review) + '</p>' : '') +
      '</li>'
    );
  };
  box.innerHTML =
    '<h3>' +
    esc(openCubby) +
    ' <small>' +
    copies +
    (copies === 1 ? ' copy' : ' copies') +
    (unmatched ? ' · ' + unmatched + ' unmatched' : '') +
    '</small></h3>' +
    (last
      ? '<p class="small">Last checked ' +
        esc(last.at.slice(0, 10)) +
        ': ' +
        last.present.length +
        ' here, ' +
        last.missing.length +
        ' unconfirmed, ' +
        last.loaned.length +
        ' on loan.</p>'
      : '') +
    (checking
      ? '<p class="small">Press each book you can see on the shelf, here or on its spine above. ' +
        'What is not pressed is recorded as unconfirmed.</p>'
      : '') +
    '<ol>' +
    (shown.map(row).join('') || '<li>' + (typed ? 'No search matches' : 'Nothing here') + '</li>') +
    '</ol>' +
    (left
      ? '<p class="small">' +
        left +
        (left === 1 ? ' copy' : ' copies') +
        ' confirmed here ' +
        (left === 1 ? 'has' : 'have') +
        ' since moved.</p>'
      : '') +
    (checking
      ? '<label class="cubby-find">Found one that belongs elsewhere?<input type="search" id="cubby-find" placeholder="Its title, to move it here" autocomplete="off" value="' +
        esc(checking.find || '') +
        '"></label><div id="cubby-found" class="bookcase-buttons"></div>' +
        '<div class="bookcase-buttons"><button type="button" class="chip bookcase-done" data-check="save">Save the check · ' +
        checking.seen.size +
        ' here</button><button type="button" class="chip" data-check="all">All here</button><button type="button" class="chip" data-shelve>Scan barcodes instead</button><button type="button" class="chip" data-check="cancel">Cancel</button></div>'
      : copies
        ? '<div class="bookcase-buttons"><button type="button" class="chip bookcase-done" data-shelve>Shelve by scanning</button><button type="button" class="chip" data-check="start">Check this cubby</button>' +
          '<button type="button" class="chip" data-pictures="run">Photograph it' +
          (bare ? ' · ' + bare + ' to do' : '') +
          '</button><button type="button" class="chip" data-pictures="find">Find covers</button><button type="button" class="chip" data-label>Print its label</button>' +
          (others.length
            ? '<form id="cubby-move" class="bookcase-buttons"><label>Move everything here to<select name="to">' +
              others.map((code) => '<option>' + esc(code) + '</option>').join('') +
              '</select></label><button class="chip">Move</button></form>'
            : '') +
          '</div>'
        : '<div class="bookcase-buttons"><button type="button" class="chip bookcase-done" data-shelve>Shelve by scanning</button><button type="button" class="chip" data-label>Print its label</button></div>');
  const find = checking && $('#cubby-find');
  if (find) {
    find.oninput = () => {
      checking.find = find.value;
      drawCubbyFound();
    };
    drawCubbyFound();
    // The page may be drawn again while a title is being typed, as when a sync comes in.
    if (typing) {
      find.focus();
      find.setSelectionRange(find.value.length, find.value.length);
    }
  }
  const move = $('#cubby-move');
  if (move)
    move.onsubmit = (e) => {
      e.preventDefault();
      const from = openCubby,
        to = e.target.elements.to.value;
      if (!moveCubby(bookcaseArea, from, to)) return;
      openCubby = to;
      options();
      render();
    };
}
/** Books that are somewhere else and match a few words, for a check that turns one up. */
function booksElsewhere(records, area, code, typed) {
  if (typed.trim().length < 2) return [];
  return records.filter(
    (r) =>
      !r.loan &&
      (r.data['Shelf Code'] !== code || r.data['Shelf Area'] !== area) &&
      matches(r.data, typed),
  );
}
function drawCubbyFound() {
  const typed = checking.find || '',
    found = booksElsewhere(active(), bookcaseArea, openCubby, typed).slice(0, 6);
  $('#cubby-found').innerHTML =
    found
      .map(
        (r) =>
          '<button type="button" class="chip" data-bring="' +
          esc(r.id) +
          '">Move here: ' +
          esc((r.data.Title || 'Untitled') + ' · ' + homeShelf(r)) +
          '</button>',
      )
      .join('') ||
    (typed.trim().length < 2 ? '' : '<p class="small">No book elsewhere matches that.</p>');
}
/** The buttons over the bookcase: "Arrange", or while arranging, what can be done. */
function drawBookcaseTools(layout) {
  const tools = $('#bookcase-tools');
  if (addingCase) {
    tools.innerHTML =
      '<form id="bookcase-new" class="bookcase-new"><p><strong>A new bookcase</strong></p><p class="small">Its cubbies are named from the top left with a letter or two and a number: A01, A02, and so on. You can rearrange it afterwards.</p><label>Name<input name="name" required maxlength="40" placeholder="Anime Shelf" autocomplete="off"></label><label>Cubbies across<input name="across" type="number" min="1" max="12" value="3" required inputmode="numeric"></label><label>Cubbies down<input name="down" type="number" min="1" max="30" value="4" required inputmode="numeric"></label><p id="bookcase-new-wrong" class="small" role="alert"></p><div class="bookcase-buttons"><button class="chip bookcase-done">Add the bookcase</button><button type="button" class="chip" data-arrange="new-cancel">Cancel</button></div></form>';
    $('#bookcase-new').onsubmit = (e) => {
      e.preventDefault();
      const f = e.target.elements,
        name = f.name.value.replace(/\s+/g, ' ').trim(),
        wrong = newBookcase(name, Number(f.across.value), Number(f.down.value));
      if (wrong) {
        $('#bookcase-new-wrong').textContent = wrong;
        return;
      }
      addingCase = false;
      bookcaseArea = name;
      openCubby = '';
      render();
      toast(name + ' is ready. Shelve by scanning to put its books on it.');
    };
    return;
  }
  if (!arranging) {
    tools.innerHTML =
      '<button type="button" class="chip chip--plain" data-shelving>Shelve by scanning</button> <button type="button" class="chip chip--plain" data-arrange="start">Arrange the bookcase</button> <button type="button" class="chip chip--plain" data-labels>Print every label</button> <button type="button" class="chip chip--plain" data-arrange="new">Add a bookcase</button>';
    return;
  }
  const picked = pickedCell >= 0 ? layout.cells[pickedCell] : undefined,
    // An empty space can go, and so can a cubby with nothing in it.
    removable =
      pickedCell >= 0 && (picked === null || !cubbyCopies(active(), bookcaseArea, picked).length),
    other = !!picked && !!layout.notBooks?.includes(picked),
    // A whole bookcase can go while nothing stands on it.
    bare =
      bookcaseArea !== prettyArea && !active().some((r) => r.data['Shelf Area'] === bookcaseArea);
  const button = (action, label, off = false) =>
    '<button type="button" class="chip" data-arrange="' +
    action +
    '"' +
    (off ? ' disabled' : '') +
    '>' +
    label +
    '</button>';
  tools.innerHTML =
    '<p class="small">Press a cubby, then the place it should go: the two change places. ' +
    'Empty spaces stand for the gaps your bookcase has.</p><div class="bookcase-buttons">' +
    button('narrower', 'Fewer across', layout.columns <= 1) +
    '<span class="bookcase-across">' +
    layout.columns +
    ' across</span>' +
    button('wider', 'More across', layout.columns >= 12) +
    button('space', 'Add an empty space') +
    button('remove', 'Remove what is picked', !removable) +
    button(
      'other',
      other ? 'It holds books after all' : 'It holds other things',
      !picked || !removable,
    ) +
    '</div><form id="cubby-add" class="bookcase-buttons"><label>New cubby<input name="code" maxlength="8" placeholder="P25" autocapitalize="characters" autocomplete="off"></label><button class="chip">Add the cubby</button></form>' +
    '<div class="bookcase-buttons">' +
    button('usual', 'The usual layout') +
    (bare ? button('gone', 'Remove this bookcase') : '') +
    button('cancel', 'Cancel') +
    '<button type="button" class="chip bookcase-done" data-arrange="done">Done</button></div>';
  $('#cubby-add').onsubmit = (e) => {
    e.preventDefault();
    const code = e.target.elements.code.value.trim().toUpperCase();
    if (!code || arranging.cells.includes(code)) {
      toast(code ? 'There is already a cubby called ' + code + '.' : 'Give the cubby a code.');
      return;
    }
    arranging = { ...arranging, cells: [...arranging.cells, code] };
    render();
  };
}
$('#bookcase-areas').onclick = (e) => {
  const area = e.target.closest('[data-area]')?.dataset.area;
  if (!area || area === bookcaseArea) return;
  bookcaseArea = area;
  openCubby = foundCopy = '';
  checking = null;
  page = 0;
  render();
};
$('#bookcase-tools').onclick = (e) => {
  if (e.target.closest('[data-shelving]')) return openShelving(bookcaseArea);
  if (e.target.closest('[data-labels]')) {
    // Every cubby of this bookcase, in the order they stand in it.
    const places = realShelves(active(), bookcaseArea).map((code) =>
      cubbyPlace(bookcaseArea, code),
    );
    return printShelfLabels(places, places);
  }
  const action = e.target.closest('button[data-arrange]')?.dataset.arrange;
  if (!action) return;
  if (action === 'new' || action === 'new-cancel') {
    addingCase = action === 'new';
    openCubby = '';
  } else if (action === 'start') {
    // Only its real shelves are arranged; any other can be given a place as a new cubby.
    const { columns, cells, strays, notBooks } = bookcaseLayout(active(), undefined, bookcaseArea);
    arranging = { columns, cells: cells.filter((code) => !strays.includes(code)), notBooks };
    pickedCell = -1;
    openCubby = '';
  } else if (action === 'cancel') arranging = null;
  else if (action === 'gone') {
    const area = bookcaseArea;
    arranging = null;
    if (removeBookcase(area)) toast(area + ' is removed.');
  } else if (action === 'other' && pickedCell >= 0) {
    const code = arranging.cells[pickedCell],
      marked = arranging.notBooks || [];
    arranging = {
      ...arranging,
      notBooks: marked.includes(code) ? marked.filter((c) => c !== code) : [...marked, code],
    };
    pickedCell = -1;
  } else if (action === 'done') {
    const layout = arranging;
    arranging = null;
    saveLayout(layout, bookcaseArea);
  } else if (action === 'usual') {
    arranging = bookcaseLayout(active(), null, bookcaseArea);
    pickedCell = -1;
  } else if (action === 'wider') arranging = { ...arranging, columns: arranging.columns + 1 };
  else if (action === 'narrower') arranging = { ...arranging, columns: arranging.columns - 1 };
  else if (action === 'space') arranging = { ...arranging, cells: [...arranging.cells, null] };
  else if (action === 'remove' && pickedCell >= 0) {
    arranging = { ...arranging, cells: arranging.cells.filter((_, i) => i !== pickedCell) };
    pickedCell = -1;
  }
  render();
};
/** While a cubby is being checked, a press on one of its books ticks it. */
function tickSeen(id) {
  if (checking.seen.has(id)) checking.seen.delete(id);
  else checking.seen.add(id);
  render();
}
$('#shelf-map-grid').onclick = (e) => {
  if (arranging) {
    const cell = e.target.closest('[data-cell]');
    if (!cell) return;
    const index = Number(cell.dataset.cell);
    if (pickedCell < 0) pickedCell = index;
    else {
      if (pickedCell !== index) arranging = swapCells(arranging, pickedCell, index);
      pickedCell = -1;
    }
    render();
    return;
  }
  const book = e.target.closest('[data-copy]'),
    head = e.target.closest('[data-cubby]');
  if (book) {
    const inChecked =
      checking &&
      book.closest('.cubby')?.dataset.shelf === checking.code &&
      !book.classList.contains('out');
    if (inChecked) tickSeen(book.dataset.copy);
    else detail(book.dataset.copy);
  } else if (head) {
    foundCopy = '';
    checking = null;
    openCubby = openCubby === head.dataset.cubby ? '' : head.dataset.cubby;
    render();
  }
};
$('#shelf-strays').onclick = (e) => {
  const code = e.target.closest('[data-stray]')?.dataset.stray;
  if (!code) return;
  foundCopy = '';
  checking = null;
  openCubby = openCubby === code ? '' : code;
  render();
};
$('#cubby-open').onclick = (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  const d = button.dataset;
  if (d.seen) tickSeen(d.seen);
  else if (d.label !== undefined) printShelfLabels(cubbyPlace(bookcaseArea, openCubby));
  else if (d.shelve !== undefined) {
    checking = null;
    openShelving(bookcaseArea, openCubby);
  } else if (d.bring) {
    // It belongs here from now on, and has just been seen here.
    if (!moveToCubby(d.bring, openCubby, bookcaseArea)) return;
    checking.seen.add(d.bring);
    checking.find = '';
    render();
  } else if (d.copy) detail(d.copy);
  else if (d.pictures) {
    // The books of this cubby, in the order they stand in it.
    const here = cubbyContents(
      openCubby,
      active().filter((r) => r.data['Shelf Area'] === bookcaseArea),
    )
      .rows.map((r) => r.record)
      .filter(Boolean);
    if (d.pictures === 'run') openPhotoRun(here, 'Photograph ' + openCubby);
    else openCoverFinder(here, 'Find covers for ' + openCubby);
  } else if (d.check === 'start') {
    checking = { code: openCubby, seen: new Set() };
    render();
  } else if (d.check === 'all') {
    for (const r of cubbyCopies(active(), bookcaseArea, openCubby))
      if (!r.loan) checking.seen.add(r.id);
    render();
  } else if (d.check === 'cancel') {
    checking = null;
    render();
  } else if (d.check === 'save') {
    const seen = [...checking.seen];
    if (!saveCubbyCheck(bookcaseArea, openCubby, seen)) return;
    checking = null;
    render();
    toast('Shelf check saved for ' + openCubby + '.');
  }
};
/** Opens an area's bookcase, with one of its cubbies open when one is named. */
function showCubby(area, code = '') {
  if ($('#detail').open) $('#detail').close();
  arranging = checking = null;
  bookcaseArea = area;
  openCubby = code;
  foundCopy = '';
  navigate('pretty');
  // With nothing narrowing the page, every book in the cubby is in the picture.
  applyQuery({ sort: $('#sort').value });
  if (code)
    [...$('#shelf-map-grid').querySelectorAll('.cubby')]
      .find((c) => c.dataset.shelf === code)
      ?.scrollIntoView({ block: 'center' });
}
/** Opens a cubby with its check begun, as scanning its label does. */
function checkCubby(area, code) {
  showCubby(area, code);
  if (!cubbyCopies(active(), area, code).length) return;
  checking = { code, seen: new Set() };
  render();
  $('#cubby-open').scrollIntoView({ block: 'start' });
}
/** Opens the bookcase a copy lives in, with its cubby open and the copy pointed out. */
function showOnMap(id) {
  const copy = state.records.find((r) => r.id === id),
    code = copy?.data['Shelf Code'],
    area = copy?.data['Shelf Area'];
  if (!copy || !code || !area) return;
  if ($('#detail').open) $('#detail').close();
  arranging = checking = null;
  bookcaseArea = area;
  openCubby = code;
  foundCopy = id;
  navigate('pretty');
  // With nothing narrowing the page, every book in the cubby is in the picture.
  applyQuery({ sort: $('#sort').value });
  [...$('#shelf-map-grid').querySelectorAll('.cubby')]
    .find((c) => c.dataset.shelf === code)
    ?.scrollIntoView({ block: 'center' });
  toast((copy.data.Title || 'This copy') + ' is in ' + code + '.');
}
