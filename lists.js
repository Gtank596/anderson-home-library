'use strict';
// Named lists, and the Bookmarks page that shows them beside the bookmarks.
//
// A list has a name and holds any copies, from any collection: "Summer reads",
// "To donate". Unlike a saved shelf it does not fill itself: a copy is on it because
// someone put it there. Lists belong to the whole family and are shared between
// devices; bookmarks stay each reader's own (see cards.js).
//
// The library keeps a list's name in `lists`, and one entry in `listItems` for every
// copy on a list. Two devices adding to the same list make the same entry, so they
// never disagree.
//
// A list can be put in order, by dragging a row or with the arrow keys: the order is
// kept with the list, as the ids of its copies. An entry can carry a few words about
// why the copy is there. The page says how far through the list this device's reader
// is, and which copy comes next. A list can be saved as a picture or printed.

const savedLists = () => state.lists || [];
const listEntries = () => state.listItems || [];
/**
 * The copies on one list: in the order the list was put in, followed by any added since,
 * the latest first. A list nobody has put in order is the latest addition first.
 */
function listCopies(listId, records) {
  const byId = new Map(records.map((r) => [r.id, r])),
    on = listEntries()
      .filter((i) => i.list === listId && byId.has(i.copy))
      .map((i) => i.copy),
    here = new Set(on),
    placed = (savedLists().find((l) => l.id === listId)?.order || []).filter((id) => here.has(id)),
    seen = new Set(placed);
  return [...placed, ...on.filter((id) => !seen.has(id)).reverse()].map((id) => byId.get(id));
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
    const gone = new Set(changing),
      list = next.lists.find((l) => l.id === listId);
    next.listItems = next.listItems.filter((i) => i.list !== listId || !gone.has(i.copy));
    if (!next.listItems.length) delete next.listItems;
    if (list.order) {
      list.order = list.order.filter((id) => !gone.has(id));
      if (!list.order.length) delete list.order;
    }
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
    // A renamed list keeps the order it was put in.
    list = {
      ...savedLists().find((l) => l.id === id),
      id: id || 'list-' + crypto.randomUUID(),
      name,
    };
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

// ---- Order, notes and progress -------------------------------------------------------
/** Puts a list in an order: the ids of its copies, first to last. Returns whether it changed. */
function saveListOrder(listId, ids) {
  const list = savedLists().find((l) => l.id === listId);
  if (!list) return false;
  const on = new Set(
      listEntries()
        .filter((i) => i.list === listId)
        .map((i) => i.copy),
    ),
    order = [...new Set(ids)].filter((id) => on.has(id));
  if (JSON.stringify(order) === JSON.stringify(list.order || [])) return false;
  const next = structuredClone(state),
    mine = next.lists.find((l) => l.id === listId);
  if (order.length) mine.order = order;
  else delete mine.order;
  return commit(next);
}
/** Moves one copy a place up (-1) or down (1) its list. */
function moveInList(listId, copyId, by) {
  const ids = listCopies(listId, lendable()).map((r) => r.id),
    at = ids.indexOf(copyId),
    to = at + by;
  if (at < 0 || to < 0 || to >= ids.length) return false;
  [ids[at], ids[to]] = [ids[to], ids[at]];
  return saveListOrder(listId, ids);
}
/** A few words about why a copy is on a list. No words takes them away. */
function setListNote(listId, copyId, note) {
  const id = listId + '|' + copyId,
    words = String(note || '')
      .trim()
      .slice(0, 200),
    old = listEntries().find((i) => i.id === id);
  if (!old || (old.note || '') === words) return false;
  const next = structuredClone(state),
    entry = next.listItems.find((i) => i.id === id);
  if (words) entry.note = words;
  else delete entry.note;
  return commit(next);
}
/** The note on each copy of a list: Map(copy id -> words). */
function listNotes(listId) {
  return new Map(
    listEntries()
      .filter((i) => i.list === listId && i.note)
      .map((i) => [i.copy, i.note]),
  );
}
/**
 * How far through a list a reader is, or the family when no reader is given:
 * { total, done, finished, next } where `finished` is the ids of the copies that are
 * done and `next` the first copy, in the list's order, that is not.
 */
function listProgress(listId, records, reader = '') {
  const key = readerKey(reader),
    copies = listCopies(listId, records),
    isDone = (r) =>
      (r.readers || []).some((n) => n.status === 'Finished' && (!key || readerKey(n.name) === key)),
    done = copies.filter(isDone);
  return {
    total: copies.length,
    done: done.length,
    finished: new Set(done.map((r) => r.id)),
    next: copies.find((r) => !isDone(r)) || null,
  };
}
/** "4 of 9 done by Ann". */
function progressWords({ total, done }, reader = '') {
  const whose = reader ? ' by ' + reader : ' by someone in the family';
  if (!total) return 'Nothing on it yet';
  if (!done) return 'None of the ' + total + ' done' + (reader ? whose : ' yet');
  return (
    (done === total
      ? total === 1
        ? 'Done'
        : 'All ' + total + ' done'
      : done + ' of ' + total + ' done') + whose
  );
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
    ? 'A list the whole family shares. Drag a row by its handle to put the list in order, ' +
      'and add a few words to any row. Add to the list from any copy’s page, or with ' +
      '<strong>Select</strong> on the Collection.'
    : reader
      ? esc('These are ' + reader + '’s bookmarks, the latest first.')
      : 'These are the family’s bookmarks, the latest first. ' +
        '<a href="#/profile">Tell this device who you are</a> to keep a list of your own.';
  $('#bookmark-count').textContent = shown.length
    ? shown.length + (shown.length === 1 ? ' copy' : ' copies')
    : '';
  $('#list-head').hidden = $('#list-rows').hidden = !list || !shown.length;
  $('#bookmark-cards').hidden = !!list && !!shown.length;
  if (list && shown.length) return drawListRows(list, shown, reader);
  const info = { ...cardInfo(), listId: '' };
  $('#bookmark-cards').innerHTML =
    shown.map((r) => anyCard(r, info, true)).join('') ||
    '<div class="empty"><p>' +
      (list
        ? 'Nothing is on this list yet. Open any copy and press <strong>Lists</strong> to add it.'
        : 'Nothing is bookmarked yet. Press the bookmark in the corner of any card to keep it here.') +
      '</p><a href="#/catalog">Open the collection</a></div>';
}
/** One list as numbered rows in its own order, with how far through it the reader is. */
function drawListRows(list, copies, reader) {
  const progress = listProgress(list.id, lendable(), reader),
    notes = listNotes(list.id);
  $('#list-head').innerHTML =
    '<p class="list-progress"><strong>' +
    esc(progressWords(progress, reader)) +
    '</strong>' +
    (progress.next && progress.done
      ? ' <span>Next: ' + esc(copyTitle(progress.next)) + '</span>'
      : '') +
    '</p><progress class="list-meter" max="' +
    progress.total +
    '" value="' +
    progress.done +
    '" aria-label="How much of the list is done"></progress><div class="list-actions"><button type="button" class="row-action" data-list-picture>Save as a picture</button><button type="button" class="row-action" data-list-print>Print</button></div>';
  $('#list-rows').innerHTML = copies
    .map((r, i) => {
      const title = copyTitle(r),
        done = progress.finished.has(r.id),
        next = progress.next?.id === r.id && progress.done > 0,
        note = notes.get(r.id) || '',
        words = typeof doneWords === 'function' ? doneWords(r) : { done: 'Finished' };
      return (
        '<li class="list-row' +
        (done ? ' is-done' : '') +
        (next ? ' is-next' : '') +
        '" data-copy="' +
        esc(r.id) +
        '"><button type="button" class="list-grip" data-grip aria-label="' +
        esc('Move ' + title + '. Drag it, or use the up and down arrow keys.') +
        '" title="Drag to move"><svg class="ui-icon" aria-hidden="true" focusable="false"><use href="#icon-grip"></use></svg></button><span class="list-place">' +
        (i + 1) +
        '</span><span class="list-cover">' +
        coverTile(r) +
        '</span><div class="list-text"><button type="button" class="copy-link" data-open="' +
        esc(r.id) +
        '">' +
        esc(title) +
        '</button><small>' +
        esc(listLine(r)) +
        '</small><button type="button" class="list-note' +
        (note ? '' : ' is-empty') +
        '" data-note="' +
        esc(r.id) +
        '">' +
        esc(note || 'Add a note') +
        '</button></div><span class="list-marks">' +
        (done
          ? '<span class="tag">' + esc(words.done) + '</span>'
          : next
            ? '<span class="tag new-tag">Next</span>'
            : '') +
        '<button type="button" class="row-action" data-off="' +
        esc(r.id) +
        '" aria-label="' +
        esc('Take ' + title + ' off the list') +
        '">Take off</button></span></li>'
      );
    })
    .join('');
}
/** Whose it is and where it is: "Ursula K. Le Guin · Pretty Side · P08". */
function listLine(r) {
  return [
    r.collectionId ? catalogSchema(r.collectionId)?.name : r.data.Author,
    r.loan ? 'Out on loan' : homeShelf(r),
  ]
    .filter(Boolean)
    .join(' · ');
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

// ---- A list's rows: opening, notes, taking off, and putting in order -------------------
$('#list-rows').onclick = (e) => {
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  if (d.open) detail(d.open);
  else if (d.note) openListNote(listView, d.note);
  else if (d.off) {
    const list = listView,
      copy = d.off,
      order = listCopies(list, lendable()).map((r) => r.id),
      note = listNotes(list).get(copy) || '';
    if (!setListed(list, [copy], false)) return;
    render();
    toast('Taken off the list.', {
      action: 'Undo',
      onAction: () => {
        // Back where it was, with its note.
        if (!setListed(list, [copy], true)) return;
        if (note) setListNote(list, copy, note);
        saveListOrder(list, order);
        render();
      },
      timeout: 10000,
    });
  }
};
/** Asks for the few words that go with one copy on a list. */
function openListNote(listId, copyId) {
  const dialog = $('#list-note-dialog'),
    form = $('#list-note-form'),
    copy = state.records.find((r) => r.id === copyId),
    old = listNotes(listId).get(copyId) || '';
  if (!copy) return;
  $('#list-note-what').textContent = copyTitle(copy);
  form.elements.note.value = old;
  $('#list-note-clear').hidden = !old;
  const save = (words) => {
    setListNote(listId, copyId, words);
    dialog.close();
    render();
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    save(form.elements.note.value);
  };
  $('#list-note-clear').onclick = () => save('');
  dialog.showModal();
  form.elements.note.focus();
}
// Dragging a row by its handle. The rows move as the pointer does; letting go keeps the
// order they are then in. The list holds the pointer, since a row that is moved in the
// page would lose it.
let listDrag = null;
$('#list-rows').onpointerdown = (e) => {
  const grip = e.target.closest('[data-grip]');
  if (!grip || e.button > 0) return;
  const rows = $('#list-rows');
  listDrag = { row: grip.closest('li'), pointer: e.pointerId, moved: false };
  listDrag.row.classList.add('is-dragging');
  rows.setPointerCapture(e.pointerId);
  e.preventDefault();
};
$('#list-rows').onpointermove = (e) => {
  if (!listDrag || e.pointerId !== listDrag.pointer) return;
  const rows = $('#list-rows'),
    row = listDrag.row;
  // The first other row whose middle is below the pointer comes after the one dragged.
  const after = [...rows.children].find((li) => {
    if (li === row) return false;
    const box = li.getBoundingClientRect();
    return e.clientY < box.top + box.height / 2;
  });
  if (after ? row.nextElementSibling !== after : rows.lastElementChild !== row) {
    rows.insertBefore(row, after || null);
    listDrag.moved = true;
  }
  // Near the top or bottom of the window, the page follows.
  if (e.clientY < 90) window.scrollBy(0, -14);
  else if (e.clientY > window.innerHeight - 90) window.scrollBy(0, 14);
};
function endListDrag(e) {
  if (!listDrag || e.pointerId !== listDrag.pointer) return;
  const { row, moved } = listDrag;
  listDrag = null;
  row.classList.remove('is-dragging');
  if (moved && e.type === 'pointerup')
    saveListOrder(
      listView,
      [...$('#list-rows').children].map((li) => li.dataset.copy),
    );
  render();
}
$('#list-rows').onpointerup = endListDrag;
$('#list-rows').onpointercancel = endListDrag;
// The same with the keyboard: the arrow keys move the row whose handle has the focus.
$('#list-rows').onkeydown = (e) => {
  const grip = e.target.closest('[data-grip]'),
    by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
  if (!grip || !by) return;
  e.preventDefault();
  const copy = grip.closest('li').dataset.copy;
  if (!moveInList(listView, copy, by)) return;
  render();
  [...$('#list-rows').children]
    .find((li) => li.dataset.copy === copy)
    ?.querySelector('[data-grip]')
    .focus();
};

// ---- A list to hand over: as a picture, or printed ----------------------------------------
$('#list-head').onclick = async (e) => {
  const button = e.target.closest('button'),
    list = savedLists().find((l) => l.id === listView);
  if (!button || !list) return;
  const reader = devicePref('reader') || '',
    copies = listCopies(list.id, lendable()),
    words = progressWords(listProgress(list.id, lendable(), reader), reader);
  if (button.hasAttribute('data-list-print')) return printList(list, copies);
  if (!button.hasAttribute('data-list-picture')) return;
  const canvas = await listPicture(list, copies, words);
  canvas.toBlob((blob) => {
    if (!blob) return toast('The picture could not be made on this device.', { kind: 'problem' });
    const url = URL.createObjectURL(blob),
      link = document.createElement('a');
    link.href = url;
    link.download =
      'list-' +
      (norm(list.name)
        .trim()
        .replace(/[^a-z0-9]+/g, '-') || 'books') +
      '.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('List saved as a picture.');
  }, 'image/png');
};
/** How many of a list's copies fit in its picture. */
const listPictureRows = 7;
/** A list as a picture to send: its name, how far along it is, and its first copies with their notes. */
async function listPicture(list, copies, words) {
  const canvas = document.createElement('canvas'),
    ctx = canvas.getContext('2d'),
    style = getComputedStyle(document.documentElement),
    colour = (name) => style.getPropertyValue(name).trim(),
    notes = listNotes(list.id);
  const w = (canvas.width = 1080),
    h = (canvas.height = 1350),
    pad = 90,
    inner = w - pad * 2;
  ctx.fillStyle = colour('--bg');
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = colour('--panel');
  ctx.fillRect(pad / 2, pad / 2, w - pad, h - pad);
  ctx.textBaseline = 'top';
  let y = pad + 10;
  const text = (line, font, fill, gap, x = pad, width = inner) => {
    ctx.font = font;
    ctx.fillStyle = fill;
    ctx.fillText(fitText(ctx, line, width), x, y);
    y += gap;
  };
  text('A LIST', '600 30px system-ui, sans-serif', colour('--accent'), 56);
  text(list.name, '72px Georgia, serif', colour('--text'), 104);
  text(
    copies.length + (copies.length === 1 ? ' copy' : ' copies') + ' · ' + words,
    '28px system-ui, sans-serif',
    colour('--muted'),
    64,
  );
  const cw = 72,
    ch = 108,
    left = pad + cw + 28,
    width = inner - cw - 28;
  for (const [i, r] of copies.slice(0, listPictureRows).entries()) {
    const top = y,
      image = await coverImage(r);
    if (image) {
      // Fill the frame, cropping what does not fit, as the tiles on the page do.
      const scale = Math.max(cw / image.naturalWidth, ch / image.naturalHeight),
        sw = cw / scale,
        sh = ch / scale;
      ctx.drawImage(
        image,
        (image.naturalWidth - sw) / 2,
        (image.naturalHeight - sh) / 2,
        sw,
        sh,
        pad,
        top,
        cw,
        ch,
      );
    } else {
      const [from, to] = tileColours[dayNumber(r.id) % 6],
        fill = ctx.createLinearGradient(pad, top, pad + cw, top + ch);
      fill.addColorStop(0, from);
      fill.addColorStop(1, to);
      ctx.fillStyle = fill;
      ctx.fillRect(pad, top, cw, ch);
    }
    y = top + 2;
    text(i + 1 + '. ' + copyTitle(r), '36px Georgia, serif', colour('--text'), 46, left, width);
    const by = (r.collectionId ? catalogSchema(r.collectionId)?.name : r.data.Author) || '';
    if (by) text(by, '24px system-ui, sans-serif', colour('--muted'), 32, left, width);
    if (notes.get(r.id))
      text(
        '“' + notes.get(r.id) + '”',
        'italic 24px Georgia, serif',
        colour('--accent'),
        0,
        left,
        width,
      );
    y = top + ch + 12;
  }
  ctx.font = '26px system-ui, sans-serif';
  ctx.fillStyle = colour('--muted');
  ctx.fillText(
    [
      copies.length > listPictureRows ? 'and ' + (copies.length - listPictureRows) + ' more' : '',
      typeof siteTitle === 'string' ? siteTitle : '',
    ]
      .filter(Boolean)
      .join(' · '),
    pad,
    h - pad - 36,
  );
  return canvas;
}
/** A list on paper: every copy with its picture, its note, where it is, and a box to tick. */
function printList(list, copies) {
  const notes = listNotes(list.id);
  $('#print-sheet').innerHTML =
    '<h1>' +
    esc(list.name) +
    '</h1><p>' +
    copies.length +
    (copies.length === 1 ? ' copy' : ' copies') +
    '</p><ol>' +
    copies
      .map(
        (r) =>
          '<li><span class="print-cover">' +
          coverTile(r) +
          '</span><div><strong>' +
          esc(copyTitle(r)) +
          '</strong><span>' +
          esc(listLine(r)) +
          '</span>' +
          (notes.get(r.id) ? '<em>' + esc(notes.get(r.id)) + '</em>' : '') +
          '</div><span class="print-tick" aria-hidden="true"></span></li>',
      )
      .join('') +
    '</ol>';
  // Only the sheet is printed (see more.css); the page comes back when printing is over.
  document.body.classList.add('printing-sheet');
  window.print();
}
window.addEventListener('afterprint', () => {
  document.body.classList.remove('printing-sheet');
  $('#print-sheet').innerHTML = '';
});
