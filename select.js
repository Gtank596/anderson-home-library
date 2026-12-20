'use strict';
// Selecting several cards at once on the Collection page and the Pretty Side, to lend,
// return, move, bookmark or list them in one go.
//
// "Select" turns the mode on: a press on a card then picks it instead of opening it,
// and a bar above the bottom bar says how many are picked and what can be done with
// them. The picks are kept while the search, the filters or the page of results change,
// so copies can be gathered from several places. Every action is one change to the
// library, with one Undo.

// Whether the mode is on, what is picked, and what is shown, are kept in cards.js.
const canSelect = () => view === 'catalog' || view === 'pretty';
function setSelecting(on) {
  selecting = on;
  if (!on) selection.clear();
  render();
}
/** Picks a copy, or lets it go. */
function pickCard(id) {
  if (selection.has(id)) selection.delete(id);
  else selection.add(id);
  render();
}
/** The copies picked that are still in the library. */
function pickedCopies() {
  return lendable().filter((r) => selection.has(r.id));
}
/** What the picks allow: how many could be lent, returned or bookmarked. */
function selectionSummary(copies = pickedCopies(), marks = bookmarkedIds()) {
  return {
    count: copies.length,
    lendable: copies.filter((r) => !r.loan).map((r) => r.id),
    out: copies.filter((r) => r.loan).map((r) => r.id),
    unmarked: copies.filter((r) => !marks.has(r.id)).map((r) => r.id),
    books: copies.filter((r) => !r.collectionId).map((r) => r.id),
  };
}
/** Bookmarks several copies for this device's reader in one change. Returns how many. */
function bookmarkMany(ids, reader = bookmarkReader()) {
  const have = bookmarkedIds(reader),
    known = new Set(state.records.map((r) => r.id)),
    fresh = [...new Set(ids)].filter((id) => known.has(id) && !have.has(id));
  if (!fresh.length) return 0;
  const next = structuredClone(state);
  next.bookmarks = [
    ...(next.bookmarks || []),
    ...fresh.map((copy) => ({ id: copy + '|' + reader, copy, reader })),
  ];
  return commit(next) ? fresh.length : 0;
}
/** The fields of a collection that several things can be given at once: a choice, or a tick. */
const settableFields = (schema) =>
  schema ? schema.fields.filter((f) => !f.hidden && ['choice', 'checkbox'].includes(f.type)) : [];
/** The one collection every picked thing is in, when it has such fields; or null. */
function setableCollection(copies) {
  const ids = new Set(copies.map((r) => r.collectionId || ''));
  const schema = ids.size === 1 && copies.length ? catalogSchema([...ids][0]) : null;
  return settableFields(schema).length ? schema : null;
}
/**
 * Gives several things the same value in one field: a status, a genre, a tick. A choice
 * must be one the field lists, or '' to clear it; a tick is true or false. One change,
 * with one Undo. Returns how many were changed.
 */
function setMany(ids, fieldId, value) {
  const wanted = new Set(ids),
    next = structuredClone(state),
    at = new Date().toISOString();
  let changed = 0;
  for (const r of next.records) {
    if (!wanted.has(r.id) || !r.collectionId || r.deleted) continue;
    const field = settableFields(catalogSchema(r.collectionId)).find((f) => f.id === fieldId);
    if (!field) continue;
    const tick = field.type === 'checkbox',
      to = tick ? value === true : String(value ?? ''),
      now = tick ? r.data[fieldId] === true : String(r.data[fieldId] ?? '');
    if (to === now || (!tick && to && !field.choices.includes(to))) continue;
    if (to === '' || to === false) delete r.data[fieldId];
    else r.data[fieldId] = to;
    next.history.push({ id: r.id, action: 'edit item', at });
    changed++;
  }
  if (!changed) return 0;
  const words = changed + (changed === 1 ? ' item' : ' items');
  return commit(next, 'change to ' + words, words + ' changed.') ? changed : 0;
}
const copiesWord = (n) => n + (n === 1 ? ' copy' : ' copies');
/** Draws the bar, and the buttons that turn the mode on and off. Called with every redraw. */
function drawSelection() {
  if (selecting && !canSelect()) {
    selecting = false;
    selection.clear();
  }
  // A copy that has left the library since it was picked is no longer picked.
  const copies = pickedCopies();
  if (copies.length !== selection.size) {
    selection.clear();
    for (const r of copies) selection.add(r.id);
  }
  $('main').classList.toggle('selecting', selecting);
  for (const id of ['#select-books', '#select-items']) {
    $(id).textContent = selecting ? 'Done selecting' : 'Select';
    $(id).setAttribute('aria-pressed', String(selecting));
  }
  // An open cubby on the Bookcases page has its own way to be photographed.
  $('#photograph-books').hidden = selecting || !shownIds.length || view === 'pretty';
  // A search of everything shows copies from several collections, each with its own photos.
  $('#photograph-items').hidden =
    selecting || !shownIds.length || $('#search-scope').value === 'all';
  const bar = $('#select-bar');
  bar.hidden = !selecting;
  if (!selecting) return;
  const s = selectionSummary(copies);
  $('#select-count').textContent = s.count
    ? copiesWord(s.count) + ' selected'
    : 'Press the cards to select them.';
  const all = shownIds.length && shownIds.every((id) => selection.has(id));
  const set = (action, label, enabled) => {
    const button = bar.querySelector('[data-do="' + action + '"]');
    if (!button) return;
    button.textContent = label;
    button.disabled = !enabled;
  };
  set('all', all ? 'Select none' : 'Select all ' + shownIds.length, shownIds.length > 0);
  set('lend', 'Lend' + (s.lendable.length ? ' ' + s.lendable.length : ''), s.lendable.length > 0);
  set('return', 'Returned' + (s.out.length ? ' ' + s.out.length : ''), s.out.length > 0);
  set('move', 'Move', s.count > 0);
  set('bookmark', 'Bookmark', s.unmarked.length > 0);
  set('lists', 'Lists', s.count > 0);
  set('finished', 'Finished…', s.books.length > 0);
  // One value for all of them, when they are of one collection that has choices or ticks.
  const settable = !!setableCollection(copies),
    setButton = bar.querySelector('[data-do="set"]');
  if (setButton) setButton.hidden = !settable;
  set('set', 'Set…', settable);
}
/** Asks which field and which value, and gives it to everything picked. */
function openSetMany() {
  const copies = pickedCopies(),
    schema = setableCollection(copies),
    dialog = $('#bulk-set'),
    form = $('#bulk-set-form');
  if (!schema) return;
  const fields = settableFields(schema),
    values = (field) =>
      field.type === 'checkbox'
        ? [
            ['yes', 'Yes'],
            ['', 'No'],
          ]
        : [...field.choices.map((c) => [c, c]), ['', '(nothing)']];
  const drawValues = () => {
    const field = fields.find((f) => f.id === form.elements.field.value) || fields[0];
    form.elements.value.innerHTML = values(field)
      .map(([value, label]) => '<option value="' + esc(value) + '">' + esc(label) + '</option>')
      .join('');
  };
  $('#bulk-set-what').textContent =
    copies.length + (copies.length === 1 ? ' item' : ' items') + ' in ' + schema.name;
  form.elements.field.innerHTML = fields
    .map((f) => '<option value="' + esc(f.id) + '">' + esc(f.label) + '</option>')
    .join('');
  // A status is what is most often set for many at once.
  if (fields.some((f) => f.id === 'status')) form.elements.field.value = 'status';
  drawValues();
  form.elements.field.onchange = drawValues;
  form.onsubmit = (event) => {
    event.preventDefault();
    const field = fields.find((f) => f.id === form.elements.field.value),
      value = form.elements.value.value;
    setMany(
      copies.map((r) => r.id),
      field.id,
      field.type === 'checkbox' ? value === 'yes' : value,
    );
    dialog.close();
    setSelecting(false);
  };
  dialog.showModal();
}
$('#select-books').onclick = $('#select-items').onclick = () => setSelecting(!selecting);
$('#select-bar').onclick = (e) => {
  const action = e.target.closest('button')?.dataset.do;
  if (!action) return;
  const s = selectionSummary();
  if (action === 'done') setSelecting(false);
  else if (action === 'all') {
    if (shownIds.every((id) => selection.has(id))) for (const id of shownIds) selection.delete(id);
    else for (const id of shownIds) selection.add(id);
    render();
  } else if (action === 'return') {
    if (saveLoans(s.out, null)) setSelecting(false);
  } else if (action === 'bookmark') {
    const added = bookmarkMany(s.unmarked);
    if (added) {
      toast(copiesWord(added) + ' bookmarked.');
      setSelecting(false);
    }
  } else if (action === 'set') openSetMany();
  else if (action === 'lists') openListPicker([...selection]);
  // Marks the books as finished by one reader, now or in a year gone by (reading-room.js).
  else if (action === 'finished') openFinished(s.books, devicePref('reader') || '');
  else if (action === 'move') {
    const ids = [...selection];
    setSelecting(false);
    moveStack(ids);
  } else if (action === 'lend') {
    const dialog = $('#bulk-lend'),
      form = $('#bulk-lend-form');
    $('#bulk-lend-what').textContent =
      copiesWord(s.lendable.length) +
      (s.out.length === 1
        ? '. The one already out on loan is left as it is.'
        : s.out.length
          ? '. The ' + s.out.length + ' already out on loan are left as they are.'
          : '.');
    form.elements.borrower.value = '';
    form.elements.due.value = '';
    form.elements.date.max = form.elements.date.value = todayForLoan();
    form.onsubmit = (event) => {
      event.preventDefault();
      const borrower = form.elements.borrower.value.trim();
      if (!borrower) return form.elements.borrower.focus();
      if (
        saveLoans(s.lendable, newLoan(borrower, form.elements.date.value, form.elements.due.value))
      ) {
        dialog.close();
        setSelecting(false);
      } else
        $('#bulk-lend-note').textContent =
          'Check the dates: a loan cannot start in the future or be due before it starts.';
    };
    $('#bulk-lend-note').textContent = '';
    dialog.showModal();
    form.elements.borrower.focus();
  }
};
