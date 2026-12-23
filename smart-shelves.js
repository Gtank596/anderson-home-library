'use strict';
// Three things that keep the collection page in step with the library as it changes:
//
//   - every filter menu says how many copies each of its choices would show;
//   - the filters in use are listed above the results, each with a way to drop it;
//   - a set of filters can be saved under a name, as a shelf that keeps itself up to
//     date. Saved shelves are shared with the family like the wish list is.
//
// A query, and what passes one, are defined in app.js ("Narrowing the collection").

const qualityLabels = {
  bookmarked: 'Bookmarked',
  toprated: 'Rated four stars or more',
  onloan: 'Out on loan',
  overdue: 'Overdue',
  longloan: 'Lent out over a month',
  recent: 'Added in the last 30 days',
  noisbn: 'No ISBN yet',
  nophoto: 'No photo yet',
  unknown: 'Unknown author or binding',
  uncertain: 'Notes mention uncertainty',
  missing: 'Notes mention missing location',
};

// ---- Menus that count ------------------------------------------------------------
/** How many copies each choice of one filter would show, with the rest of the query applied. */
function facetCounts(pool, query, context, field) {
  const counts = new Map();
  for (const r of pool)
    if (recordPasses(r, query, context, field)) {
      const value = filterValue(r.data, field);
      counts.set(value, (counts.get(value) || 0) + 1);
    }
  return counts;
}
/** The same for the "Show only" menu: how many copies each of its tests would leave. */
function qualityCounts(pool, query, context) {
  const rest = pool.filter((r) => recordPasses(r, query, context, 'quality'));
  return new Map(
    Object.entries(qualityTests).map(([key, test]) => [
      key,
      rest.filter((r) => test(r, context)).length,
    ]),
  );
}
function drawFilterCounts(pool, query, context) {
  const label = (option, text, n) => {
    option.textContent = text + ' (' + n + ')';
    // A choice that would show nothing cannot be picked, unless it is the one in use.
    option.disabled = !n && !option.selected;
  };
  for (const select of $('#filters').querySelectorAll('select')) {
    const counts = facetCounts(pool, query, context, select.dataset.field);
    for (const option of select.options)
      if (option.value) label(option, option.value, counts.get(option.value) || 0);
  }
  const counts = qualityCounts(pool, query, context);
  for (const option of $('#quality').options || [])
    if (option.value)
      label(option, qualityLabels[option.value] || option.value, counts.get(option.value) || 0);
  drawActiveFilters(query);
}

// ---- The filters in use ------------------------------------------------------------
/** A query in a few words: "Search “dune” · Genre: Fantasy · Out on loan". */
function queryWords(query) {
  return [
    query.search.trim() ? 'Search “' + query.search.trim() + '”' : '',
    ...Object.entries(query.fields).map(([field, value]) => field + ': ' + value),
    query.quality ? qualityLabels[query.quality] || query.quality : '',
  ].filter(Boolean);
}
const queryIsEmpty = (query) => !queryWords(query).length;
function drawActiveFilters(query) {
  const parts = [
    ...(query.search.trim() ? [['search', 'Search “' + query.search.trim() + '”']] : []),
    ...Object.entries(query.fields).map(([field, value]) => [
      'field:' + field,
      field + ': ' + value,
    ]),
    ...(query.quality ? [['quality', qualityLabels[query.quality] || query.quality]] : []),
  ];
  const box = $('#active-filters');
  box.hidden = !parts.length;
  box.innerHTML =
    parts
      .map(
        ([key, text]) =>
          '<button type="button" class="chip" data-drop="' +
          esc(key) +
          '"><span class="visually-hidden">Remove filter: </span>' +
          esc(text) +
          ' <span aria-hidden="true">×</span></button>',
      )
      .join('') +
    (parts.length > 1
      ? '<button type="button" class="chip chip--plain" data-drop="all">Clear all</button>'
      : '');
}
$('#active-filters').onclick = (e) => {
  const key = e.target.closest('[data-drop]')?.dataset.drop;
  if (!key) return;
  const query = currentQuery();
  if (key === 'all') return applyQuery({ sort: query.sort });
  if (key === 'search') query.search = '';
  else if (key === 'quality') query.quality = '';
  else delete query.fields[key.slice(6)];
  applyQuery(query);
};

// ---- Saved shelves -------------------------------------------------------------------
const shelfQuery = (parts) => ({
  search: '',
  quality: '',
  sort: sortOrders[0],
  fields: {},
  ...parts,
});
// Shelves every library has. They are shown only while they hold something.
const builtInShelves = [
  { id: 'builtin-bookmarked', name: 'Bookmarked', query: shelfQuery({ quality: 'bookmarked' }) },
  { id: 'builtin-onloan', name: 'Out on loan', query: shelfQuery({ quality: 'onloan' }) },
  { id: 'builtin-overdue', name: 'Overdue', query: shelfQuery({ quality: 'overdue' }) },
  { id: 'builtin-recent', name: 'Added this month', query: shelfQuery({ quality: 'recent' }) },
];
const savedShelves = () => state.shelves || [];
/** Whether two queries narrow the collection the same way. The sort order is not part of that. */
function sameQuery(a, b) {
  const fields = (q) => JSON.stringify(Object.entries(q.fields || {}).sort());
  return (
    (a.search || '').trim() === (b.search || '').trim() &&
    (a.quality || '') === (b.quality || '') &&
    fields(a) === fields(b)
  );
}
/** Every shelf with the number of copies on it now: [{ shelf, count, builtIn }]. */
function shelfSummaries(records, context) {
  const count = (shelf) => records.filter((r) => recordPasses(r, shelf.query, context)).length;
  return [
    ...builtInShelves
      .map((shelf) => ({ shelf, count: count(shelf), builtIn: true }))
      .filter((s) => s.count),
    ...savedShelves().map((shelf) => ({ shelf, count: count(shelf), builtIn: false })),
  ];
}
function drawShelfChips(records, query, context) {
  const box = $('#shelf-chips');
  const shelves = shelfSummaries(records, context);
  const current = shelves.find((s) => sameQuery(s.shelf.query, query));
  const narrowing = !queryIsEmpty(query);
  box.hidden = !shelves.length && !narrowing;
  box.innerHTML =
    shelves
      .map(
        ({ shelf, count }) =>
          '<button type="button" class="chip shelf-chip" data-shelf="' +
          esc(shelf.id) +
          '" aria-pressed="' +
          (shelf === current?.shelf) +
          '">' +
          esc(shelf.name) +
          ' <span class="chip-count">' +
          count +
          '</span></button>',
      )
      .join('') +
    (current && typeof pinButton === 'function' ? pinButton('shelf', current.shelf.id) : '') +
    (current && !current.builtIn
      ? '<button type="button" class="chip chip--plain" data-shelf-edit="' +
        esc(current.shelf.id) +
        '">Rename or remove</button>'
      : narrowing && !current
        ? '<button type="button" class="chip chip--plain" data-shelf-save>Save this view as a shelf</button>'
        : '');
}
/** Shows the collection narrowed to one shelf. Choosing the shelf in use clears it. */
function openShelf(id, toggle = false) {
  const shelf = [...builtInShelves, ...savedShelves()].find((s) => s.id === id);
  if (!shelf) return;
  if (toggle && sameQuery(shelf.query, currentQuery()))
    return applyQuery({ sort: currentQuery().sort });
  applyQuery(shelf.query);
}
$('#shelf-chips').onclick = (e) => {
  if (typeof pinPressed === 'function' && pinPressed(e)) return;
  const button = e.target.closest('button');
  if (!button) return;
  if (button.dataset.shelf) openShelf(button.dataset.shelf, true);
  else if (button.dataset.shelfEdit) editShelf(button.dataset.shelfEdit);
  else if (button.hasAttribute('data-shelf-save')) editShelf(null);
};
/** Names a new shelf for the filters in use, or renames or removes a saved one. */
function editShelf(id) {
  const existing = savedShelves().find((s) => s.id === id),
    dialog = $('#shelf-dialog'),
    form = $('#shelf-form'),
    query = existing ? existing.query : currentQuery();
  $('#shelf-heading').textContent = existing
    ? 'Rename or remove this shelf'
    : 'Save this view as a shelf';
  $('#shelf-summary').textContent =
    queryWords(query).join(' · ') +
    '. The shelf keeps itself up to date as the library changes, and is shared with the family.';
  form.elements.name.value = existing?.name || '';
  $('#shelf-delete').hidden = !existing;
  form.onsubmit = (e) => {
    e.preventDefault();
    const name = form.elements.name.value.trim();
    if (!name) return;
    const next = structuredClone(state);
    const shelf = { id: existing?.id || 'shelf-' + crypto.randomUUID(), name, query };
    next.shelves = [...(next.shelves || []).filter((s) => s.id !== shelf.id), shelf];
    if (commit(next)) {
      dialog.close();
      render();
      toast(existing ? 'Shelf renamed.' : 'Shelf saved. It is on the home page too.');
    }
  };
  $('#shelf-delete').onclick = () => {
    const next = structuredClone(state);
    next.shelves = next.shelves.filter((s) => s.id !== existing.id);
    if (
      commit(
        next,
        'removal of the shelf ' + existing.name,
        'Shelf removed. Its books are untouched.',
      )
    ) {
      dialog.close();
      render();
    }
  };
  dialog.showModal();
  form.elements.name.focus();
}
