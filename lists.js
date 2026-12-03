'use strict';
// Named lists, and the Bookmarks page that shows them beside the bookmarks.
//
// A list has a name and holds any copies, from any collection: "Summer reads",
// "To donate". Unlike a saved shelf it does not fill itself: a copy is on it because
// someone put it there. Lists belong to the whole family and are shared between
// devices; bookmarks stay each reader's own (see cards.js).
//
// The library keeps a list's name in `lists`, and one entry in `listItems` for every
// copy on a list. An entry is the same to the letter on every device, so two devices
// adding to the same list never disagree.

const savedLists = () => state.lists || [];
const listEntries = () => state.listItems || [];
/** The copies on one list, the latest addition first. */
function listCopies(listId, records) {
  const byId = new Map(records.map((r) => [r.id, r]));
  return listEntries()
    .filter((i) => i.list === listId && byId.has(i.copy))
    .map((i) => byId.get(i.copy))
    .reverse();
}
/** The ids of the lists a copy is on. */
function listsHolding(copyId) {
  return new Set(
    listEntries()
      .filter((i) => i.copy === copyId)
      .map((i) => i.list),
  );
}
/** Puts copies on a list, or takes them off it. Returns how many that changed. */
function setListed(listId, copyIds, on) {
  if (!savedLists().some((l) => l.id === listId)) return 0;
  const next = structuredClone(state);
  const have = new Set((next.listItems || []).filter((i) => i.list === listId).map((i) => i.copy));
  const known = new Set(state.records.map((r) => r.id));
  const changing = [...new Set(copyIds)].filter((id) => known.has(id) && have.has(id) !== on);
  if (!changing.length) return 0;
  if (on)
    next.listItems = [
      ...(next.listItems || []),
      ...changing.map((copy) => ({ id: listId + '|' + copy, list: listId, copy })),
    ];
  else {
    const gone = new Set(changing);
    next.listItems = next.listItems.filter((i) => i.list !== listId || !gone.has(i.copy));
    if (!next.listItems.length) delete next.listItems;
  }
  return commit(next) ? changing.length : 0;
}
/**
 * Makes a new list (no `id`), or renames one. Returns the list's id, or '' when the
 * name is empty or another list already has it.
 */
function saveList(id, name) {
  name = String(name || '').trim();
  if (!name || savedLists().some((l) => l.id !== id && norm(l.name).trim() === norm(name)))
    return '';
  if (id && !savedLists().some((l) => l.id === id)) return '';
  const next = structuredClone(state),
    list = { id: id || 'list-' + crypto.randomUUID(), name };
  next.lists = id ? next.lists.map((l) => (l.id === id ? list : l)) : [...(next.lists || []), list];
  return commit(next) ? list.id : '';
}
/**
 * Removes a list and everything on it; the copies themselves are untouched. Returns
 * what was removed, which restoreList() puts back.
 */
function removeList(id) {
  const list = savedLists().find((l) => l.id === id);
  if (!list) return null;
  const next = structuredClone(state),
    items = listEntries().filter((i) => i.list === id);
  next.lists = next.lists.filter((l) => l.id !== id);
  if (!next.lists.length) delete next.lists;
  if (next.listItems) {
    next.listItems = next.listItems.filter((i) => i.list !== id);
    if (!next.listItems.length) delete next.listItems;
  }
  return commit(next) ? { list, items } : null;
}
function restoreList({ list, items }) {
  if (savedLists().some((l) => l.id === list.id)) return false;
  const next = structuredClone(state);
  next.lists = [...(next.lists || []), list];
  if (items.length) next.listItems = [...(next.listItems || []), ...items];
  return commit(next);
}

// ---- Choosing lists for one copy, or for several ---------------------------------------
/** Opens the lists to choose from for these copies. Pressing a list adds or removes them. */
function openListPicker(copyIds) {
  const dialog = $('#list-pick'),
    form = $('#list-new-form'),
    ids = [...new Set(copyIds)];
  if (!ids.length) return;
  const one = ids.length === 1 ? state.records.find((r) => r.id === ids[0]) : null;
  $('#list-pick-what').textContent = one
    ? copyTitle(one)
    : ids.length + ' copies. A list you press takes them all.';
  function draw() {
    const lists = savedLists();
    $('#list-pick-lists').innerHTML =
      lists
        .map((l) => {
          const on = listEntries().filter((i) => i.list === l.id && ids.includes(i.copy)).length;
          return (
            '<button type="button" class="chip shelf-chip" data-list="' +
            esc(l.id) +
            '" aria-pressed="' +
            (on === ids.length) +
            '">' +
            esc(l.name) +
            (on && on < ids.length ? ' <span class="chip-count">' + on + ' on it</span>' : '') +
            '</button>'
          );
        })
        .join('') || '<p class="small">There are no lists yet. Name the first one below.</p>';
  }
  $('#list-pick-lists').onclick = (e) => {
    const button = e.target.closest('[data-list]');
    if (!button) return;
    // Pressed already means every one of them is on it: pressing again takes them off.
    setListed(button.dataset.list, ids, button.getAttribute('aria-pressed') !== 'true');
    draw();
    render();
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const id = saveList(null, form.elements.name.value);
    if (!id) {
      $('#list-new-note').textContent = form.elements.name.value.trim()
        ? 'There is already a list with that name.'
        : 'Give the list a name.';
      return;
    }
    setListed(id, ids, true);
    form.elements.name.value = '';
    $('#list-new-note').textContent = '';
    draw();
    render();
  };
  form.elements.name.value = '';
  $('#list-new-note').textContent = '';
  draw();
  // On top of a copy's own page when that is where it was asked for.
  if (!dialog.open) dialog.showModal();
}
/** Names a new, empty list, or renames or removes one. */
function editList(id) {
  const existing = savedLists().find((l) => l.id === id),
    dialog = $('#list-edit'),
    form = $('#list-edit-form');
  $('#list-edit-heading').textContent = existing ? 'Rename or remove this list' : 'New list';
  $('#list-edit-note').textContent = '';
  form.elements.name.value = existing?.name || '';
  $('#list-delete').hidden = !existing;
  form.onsubmit = (e) => {
    e.preventDefault();
    const saved = saveList(existing?.id || null, form.elements.name.value);
    if (!saved) {
      $('#list-edit-note').textContent = form.elements.name.value.trim()
        ? 'There is already a list with that name.'
        : 'Give the list a name.';
      return;
    }
    listView = saved;
    dialog.close();
    render();
    toast(existing ? 'List renamed.' : 'List made. Add to it from any copy’s page.');
  };
  $('#list-delete').onclick = () => {
    const removed = removeList(existing.id);
    if (!removed) return;
    listView = '';
    dialog.close();
    render();
    toast('List removed. Its books are untouched.', {
      action: 'Undo',
      onAction: () => {
        if (restoreList(removed)) {
          listView = removed.list.id;
          render();
        }
      },
      timeout: 10000,
    });
  };
  dialog.showModal();
  form.elements.name.focus();
}

// A copy's own page says how many lists it is on.
$('#list-pick').onclose = () => refreshDetailMarks();

// ---- The Bookmarks page ------------------------------------------------------------
// What the page is showing: '' for the bookmarks, or a list's id.
let listView = '';
/** This device's reader's bookmarks, or one of the family's lists, as cards. */
function drawBookmarks() {
  const reader = devicePref('reader') || '',
    everything = lendable(),
    lists = savedLists();
  if (listView && !lists.some((l) => l.id === listView)) listView = '';
  const list = lists.find((l) => l.id === listView);
  const marked = bookmarksOf(everything);
  const chip = (id, name, count) =>
    '<button type="button" class="chip shelf-chip" data-list="' +
    esc(id) +
    '" aria-pressed="' +
    (id === listView) +
    '">' +
    esc(name) +
    ' <span class="chip-count">' +
    count +
    '</span></button>';
  $('#bookmark-lists').innerHTML =
    chip('', 'Bookmarks', marked.length) +
    lists.map((l) => chip(l.id, l.name, listCopies(l.id, everything).length)).join('') +
    (list
      ? '<button type="button" class="chip chip--plain" data-list-edit="' +
        esc(list.id) +
        '">Rename or remove</button>'
      : '') +
    '<button type="button" class="chip chip--plain" data-list-new>New list</button>';
  const shown = list ? listCopies(list.id, everything) : marked;
  $('#bookmark-whose').innerHTML = list
    ? 'A list the whole family shares, the latest addition first. Add to it from any copy’s ' +
      'page, or with <strong>Select</strong> on the Collection.'
    : reader
      ? esc('These are ' + reader + '’s bookmarks, the latest first.')
      : 'These are the family’s bookmarks, the latest first. ' +
        '<a href="#/profile">Tell this device who you are</a> to keep a list of your own.';
  $('#bookmark-count').textContent = shown.length
    ? shown.length + (shown.length === 1 ? ' copy' : ' copies')
    : '';
  const info = { ...cardInfo(), listId: list?.id || '' };
  $('#bookmark-cards').innerHTML =
    shown.map((r) => anyCard(r, info, true)).join('') ||
    '<div class="empty"><p>' +
      (list
        ? 'Nothing is on this list yet. Open any copy and press <strong>Lists</strong> to add it.'
        : 'Nothing is bookmarked yet. Press the bookmark in the corner of any card to keep it here.') +
      '</p><a href="#/catalog">Open the collection</a></div>';
}
$('#bookmark-lists').onclick = (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  if (button.hasAttribute('data-list-new')) editList(null);
  else if (button.dataset.listEdit) editList(button.dataset.listEdit);
  else if (button.dataset.list !== undefined) {
    listView = button.dataset.list;
    render();
  }
};
$('#bookmark-cards').onclick = cardClick;
