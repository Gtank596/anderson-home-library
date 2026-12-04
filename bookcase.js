'use strict';
// The Pretty Side drawn as the bookcase it is.
//
// Each cubby is a box with its books standing in it as spines, in the order the shelves
// were last confirmed. Pressing a cubby opens it underneath, as a list. A book is moved
// by dragging its spine, or its name, onto another cubby (shelf-drag.js).
//
// The bookcase is laid out by whoever owns it: how many cubbies across, which cubby sits
// where, and the empty spaces the furniture has. The layout is part of the library, so
// every device draws the same bookcase. A cubby that holds books but was never placed is
// added at the end, so nothing can go missing from the picture.

/** The bookcase before anyone arranges it: P01 to P24, four across. */
function usualLayout() {
  return {
    columns: 4,
    cells: Array.from({ length: 24 }, (_, i) => 'P' + String(i + 1).padStart(2, '0')),
  };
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
    new Set(layout.cells.filter(Boolean)).size === layout.cells.filter(Boolean).length
  );
}
/**
 * The layout to draw: the one saved with the library, or the usual one, followed by any
 * Pretty Side cubby that holds books and has no place in it yet.
 */
function bookcaseLayout(
  records = active(),
  saved = (state.layouts || []).find((l) => l.id === 'pretty'),
) {
  const base = validLayout(saved) ? saved : usualLayout(),
    cells = [...base.cells],
    placed = new Set(cells.filter(Boolean));
  const strays = [
    ...new Set(
      records
        .filter((r) => r.data['Shelf Area'] === 'Pretty Side' && r.data['Shelf Code'])
        .map((r) => r.data['Shelf Code']),
    ),
  ]
    .filter((code) => !placed.has(code))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return { columns: base.columns, cells: [...cells, ...strays] };
}
/** Saves a layout for every device. The usual one is not kept: it is what is drawn anyway. */
function saveLayout(layout) {
  if (!validLayout(layout)) return false;
  // Empty spaces at the end are nothing.
  const cells = [...layout.cells];
  while (cells.length && cells[cells.length - 1] === null) cells.pop();
  const tidy = { id: 'pretty', columns: layout.columns, cells },
    usual = usualLayout(),
    next = structuredClone(state);
  next.layouts = (next.layouts || []).filter((l) => l.id !== 'pretty');
  if (tidy.columns !== usual.columns || JSON.stringify(cells) !== JSON.stringify(usual.cells))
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

// ---- Drawing -----------------------------------------------------------------------------
// The cubby that is open underneath, the copy being pointed out, and the arranging in hand.
let openCubby = '',
  foundCopy = '',
  arranging = null,
  pickedCell = -1;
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
  return (
    '<button type="button" class="spine placement-link tile-' +
    (dayNumber(record.id) % 6) +
    (dim ? ' dim' : '') +
    (record.id === foundCopy ? ' found' : '') +
    (record.loan ? ' out' : '') +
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
function drawBookcase(records, query) {
  // Off the page, there is nothing to draw, and nothing is being pointed out or arranged.
  if (view !== 'pretty') {
    foundCopy = '';
    arranging = null;
    pickedCell = -1;
    return;
  }
  const grid = $('#shelf-map-grid'),
    layout = arranging || bookcaseLayout(records),
    typed = String(query || '').trim();
  const hit = ({ placement, record }) =>
    !typed ||
    (placement && norm(Object.values(placement).join(' ')).includes(norm(typed))) ||
    (record && matches(record.data, typed));
  if (openCubby && !layout.cells.includes(openCubby)) openCubby = '';
  grid.innerHTML = layout.cells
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
          (code ? '<span class="cubby-code">' + esc(code) + '</span>' : 'Empty space') +
          '</button>'
        );
      if (!code) return '<div class="cubby-gap" aria-hidden="true"></div>';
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
  drawOpenCubby(records, hit, typed);
  drawBookcaseTools(layout);
}
/** The open cubby's books as a list, with what the last confirmation of the shelves said. */
function drawOpenCubby(records, hit, typed) {
  const box = $('#cubby-open');
  box.hidden = !openCubby || !!arranging;
  if (box.hidden) return;
  const { rows, copies, unmatched, left } = cubbyContents(openCubby, records),
    shown = rows.filter(hit);
  box.innerHTML =
    '<h3>' +
    esc(openCubby) +
    ' <small>' +
    copies +
    (copies === 1 ? ' copy' : ' copies') +
    (unmatched ? ' · ' + unmatched + ' unmatched' : '') +
    '</small></h3><ol>' +
    (shown
      .map(({ placement: x, record }) => {
        const title = record?.data.Title || x.title;
        return (
          '<li' +
          (x?.sequence ? ' value="' + x.sequence + '"' : '') +
          '>' +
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
            ? ' · placed here since the shelves were last confirmed'
            : x.sequence === null
              ? ' · within-cubby order unconfirmed'
              : '') +
          (x?.edition_or_cover ? ' · ' + esc(x.edition_or_cover) : '') +
          '</small>' +
          (x?.review ? '<p class="small">' + esc(x.review) + '</p>' : '') +
          '</li>'
        );
      })
      .join('') || '<li>' + (typed ? 'No search matches' : 'Nothing here') + '</li>') +
    '</ol>' +
    (left
      ? '<p class="small">' +
        left +
        (left === 1 ? ' copy' : ' copies') +
        ' confirmed here ' +
        (left === 1 ? 'has' : 'have') +
        ' since moved.</p>'
      : '');
}
/** The buttons over the bookcase: "Arrange", or while arranging, what can be done. */
function drawBookcaseTools(layout) {
  const tools = $('#bookcase-tools');
  if (!arranging) {
    tools.innerHTML =
      '<button type="button" class="chip chip--plain" data-arrange="start">Arrange the bookcase</button>';
    return;
  }
  const picked = pickedCell >= 0 ? layout.cells[pickedCell] : undefined,
    // An empty space can go, and so can a cubby with nothing in it.
    removable =
      pickedCell >= 0 &&
      (picked === null || !active().some((r) => r.data['Shelf Code'] === picked));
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
    '</div><form id="cubby-add" class="bookcase-buttons"><label>New cubby<input name="code" maxlength="8" placeholder="P25" autocapitalize="characters" autocomplete="off"></label><button class="chip">Add the cubby</button></form>' +
    '<div class="bookcase-buttons">' +
    button('usual', 'The usual layout') +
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
$('#bookcase-tools').onclick = (e) => {
  const action = e.target.closest('button[data-arrange]')?.dataset.arrange;
  if (!action) return;
  if (action === 'start') {
    arranging = bookcaseLayout();
    pickedCell = -1;
    openCubby = '';
  } else if (action === 'cancel') arranging = null;
  else if (action === 'done') {
    const layout = arranging;
    arranging = null;
    saveLayout(layout);
  } else if (action === 'usual') {
    arranging = bookcaseLayout(active(), null);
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
  if (book) detail(book.dataset.copy);
  else if (head) {
    foundCopy = '';
    openCubby = openCubby === head.dataset.cubby ? '' : head.dataset.cubby;
    render();
  }
};
$('#cubby-open').onclick = (e) => {
  const book = e.target.closest('[data-copy]');
  if (book) detail(book.dataset.copy);
};
/** Opens the Pretty Side with a copy's cubby open and the copy pointed out. */
function showOnMap(id) {
  const copy = state.records.find((r) => r.id === id),
    code = copy?.data['Shelf Code'];
  if (!copy || !code) return;
  if ($('#detail').open) $('#detail').close();
  arranging = null;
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
