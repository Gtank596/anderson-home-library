'use strict';
// One card for one physical copy, in every collection, and the bookmarks kept on them.
//
// A card has the copy's picture on the left (its cover photo, or a coloured tile carrying
// its title) and, beside it, where it lives, what it is, what is going on with it, and
// one button for the obvious next step. The same card is used for the books, for any
// other collection, for the Pretty Side and for a search across everything.
//
// A bookmark belongs to the reader a device is set to (see the Profile page), or to the
// family when the device has none. Bookmarks are shared with the family's other devices,
// so a reader finds theirs on every device set to their name. They have a page of
// their own under More in the bottom bar.

// ---- Pictures ------------------------------------------------------------------------
/** A number that is the same all day and different from one day to the next. */
function dayNumber(day) {
  let n = 0;
  for (const c of day) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return n;
}
/** What a copy is called: a book's title, or whichever field its collection uses as one. */
function copyTitle(r) {
  const schema = r.collectionId ? catalogSchema(r.collectionId) : null;
  const field = schema?.fields.find((f) => f.id === schema.title);
  return String((field && fieldDisplay(field, r.data[field.id])) || r.data.Title || 'Untitled');
}
/** The picture a copy has on this device, as an image, or '' when it has none. */
function copyPicture(r) {
  if (!r.collectionId) return typeof copyThumbnail === 'function' ? copyThumbnail(r.id) : '';
  const cover = catalogSchema(r.collectionId)?.cover;
  const url = cover && typeof photoUrls !== 'undefined' && photoUrls.get(r.data[cover]);
  return url ? '<img class="copy-thumbnail" src="' + url + '" alt="">' : '';
}
/**
 * A copy as a small picture: its photo, or a coloured tile carrying its title, and its
 * collection's icon when it is not a book. A copy keeps the same colour wherever it is shown.
 */
function coverTile(
  r,
  title = copyTitle(r),
  icon = (r.collectionId && catalogSchema(r.collectionId)?.icon) || '',
) {
  return (
    '<span class="tile tile-' +
    (dayNumber(r.id || title) % 6) +
    '">' +
    (copyPicture(r) ||
      (icon
        ? '<svg class="ui-icon tile-icon" aria-hidden="true"><use href="#icon-' +
          esc(icon) +
          '"></use></svg>'
        : '') +
        '<span class="tile-title">' +
        esc(title) +
        '</span>') +
    '</span>'
  );
}

// ---- Bookmarks -----------------------------------------------------------------------
/** The copies a reader has bookmarked, the latest first. */
function bookmarksOf(records, reader = bookmarkReader()) {
  const byId = new Map(records.map((r) => [r.id, r]));
  return (state.bookmarks || [])
    .filter((b) => b.reader === reader && byId.has(b.copy))
    .map((b) => byId.get(b.copy))
    .reverse();
}
/**
 * Adds a bookmark for this device's reader, or takes it away. Says which happened:
 * true for added, false for removed, null when it could not be saved.
 */
function toggleBookmark(id, reader = bookmarkReader()) {
  if (!state.records.some((r) => r.id === id)) return null;
  const key = id + '|' + reader,
    next = structuredClone(state),
    had = (next.bookmarks || []).some((b) => b.id === key);
  next.bookmarks = (next.bookmarks || []).filter((b) => b.id !== key);
  if (!had) next.bookmarks.push({ id: key, copy: id, reader });
  if (!next.bookmarks.length) delete next.bookmarks;
  return commit(next) ? !had : null;
}
/**
 * When a device that had no reader is given one, that reader starts with the family's
 * bookmarks, unless they already have some of their own. Otherwise the bookmarks made
 * before saying whose device it is would seem to vanish. Returns how many were copied.
 */
function adoptBookmarks(previous, reader = bookmarkReader()) {
  if (previous || !reader || bookmarkedIds(reader).size) return 0;
  const family = (state.bookmarks || []).filter((b) => b.reader === '');
  if (!family.length) return 0;
  const next = structuredClone(state);
  next.bookmarks.push(...family.map((b) => ({ id: b.copy + '|' + reader, copy: b.copy, reader })));
  return commit(next) ? family.length : 0;
}
/** The button that bookmarks a copy. `words` spells the state out beside the icon. */
function bookmarkButton(r, on, words = false) {
  return (
    '<button type="button" class="bookmark' +
    (words ? ' bookmark--words' : '') +
    '" data-bookmark="' +
    esc(r.id) +
    '" aria-pressed="' +
    !!on +
    '" aria-label="' +
    esc('Bookmark ' + copyTitle(r)) +
    '" title="' +
    (on ? 'Remove the bookmark' : 'Bookmark') +
    '"><svg class="ui-icon" aria-hidden="true" focusable="false"><use href="#icon-bookmark"></use></svg>' +
    (words ? '<span>' + (on ? 'Bookmarked' : 'Bookmark') + '</span>' : '') +
    '</button>'
  );
}
/** What a press on a bookmark button does, wherever the button is. */
function pressBookmark(button) {
  const id = button.dataset.bookmark,
    added = toggleBookmark(id);
  if (added === null) return;
  // Inside the copy's own page the button changes in place: a form there may be half filled in.
  if (button.classList.contains('bookmark--words')) {
    button.setAttribute('aria-pressed', String(added));
    button.title = added ? 'Remove the bookmark' : 'Bookmark';
    button.querySelector('span').textContent = added ? 'Bookmarked' : 'Bookmark';
  }
  render();
  if (!added)
    toast('Bookmark removed.', {
      action: 'Undo',
      onAction: () => {
        if (!bookmarkedIds().has(id) && toggleBookmark(id)) render();
      },
    });
  else if (!devicePref('bookmarkTip')) {
    // Said once on each device: where bookmarks can be found again.
    setDevicePref('bookmarkTip', true);
    toast('Bookmarked. Find your bookmarks under More, at the bottom of the screen.');
  }
}

// ---- Cards -----------------------------------------------------------------------------
/** What every card on a page needs to know, worked out once: see cardInfo(). */
function cardInfo(context = queryContext()) {
  return { context, marks: context.bookmarks || bookmarkedIds(), reader: bookmarkReader() };
}
const cardTag = (text, kind = '') =>
  '<span class="tag' + (kind ? ' ' + kind : '') + '">' + esc(text) + '</span>';
const cardAction = (attribute, value, label, extra = '') =>
  '<button type="button" class="row-action" ' +
  attribute +
  '="' +
  esc(value) +
  '"' +
  extra +
  '>' +
  esc(label) +
  '</button>';
/**
 * What is going on with a copy, for its card: { tags, line, action }. `tags` are short
 * labels, `line` says who has it and when it is due, and `action` is one button.
 */
function cardStatus(r, info) {
  const today = info.context.today,
    notes = r.readers || [],
    mine = info.reader ? notes.find((n) => norm(n.name).trim() === info.reader) : null,
    others = notes.filter((n) => n !== mine && n.status === 'Reading'),
    tags = [];
  if (qualityTests.recent(r, info.context)) tags.push(cardTag('New', 'tag--new'));
  if (mine?.status === 'Reading') tags.push(cardTag('You’re reading', 'tag--you'));
  else if (mine?.status === 'Want to read') tags.push(cardTag('On your list', 'tag--you'));
  else if (mine?.status === 'Finished') tags.push(cardTag('You finished it'));
  if (others.length)
    tags.push(
      cardTag(
        others.length === 1
          ? others[0].name + ' is reading'
          : others.length + ' readers are reading',
      ),
    );
  const line = r.loan
    ? (daysOverdue(r.loan, today) ? cardTag('Overdue', 'overdue') + ' ' : '') +
      esc(r.loan.borrower + ' · ' + loanTiming(r.loan, today))
    : '';
  const action = r.loan
    ? cardAction('data-return', r.id, 'Returned')
    : mine?.status === 'Reading'
      ? cardAction('data-finish', r.id, 'Finished', ' data-reader="' + esc(mine.name) + '"')
      : mine?.status === 'Want to read'
        ? cardAction('data-begin', r.id, 'Start')
        : '';
  return { tags, line, action };
}
/** The parts every card shares, around what is particular to its collection. */
function cardShell(r, info, { kind, key, picture, where, title, body, tags }) {
  const status = cardStatus(r, info);
  const all = [...status.tags, ...tags];
  return (
    '<article class="card ' +
    kind +
    '" ' +
    key +
    '="' +
    esc(r.id) +
    '"><span class="card-cover">' +
    picture +
    '</span><div class="card-text"><span class="location">' +
    esc(r.loan ? 'Out on loan' : where) +
    '</span><h3><button type="button" class="card-open" data-open="' +
    esc(r.id) +
    '">' +
    esc(title) +
    '</button></h3>' +
    body +
    (status.line ? '<p class="card-loan">' + status.line + '</p>' : '') +
    (all.length ? '<span class="card-tags">' + all.join('') + '</span>' : '') +
    (status.action ? '<div class="card-actions">' + status.action + '</div>' : '') +
    '</div>' +
    bookmarkButton(r, info.marks.has(r.id)) +
    '</article>'
  );
}
/** A book as a card. */
function bookCard(r, info) {
  const b = r.data;
  return cardShell(r, info, {
    kind: 'book-card' + (b['Shelf Area'] === 'Pretty Side' ? ' pretty' : ''),
    key: 'data-id',
    picture: coverTile(r),
    where: (b['Shelf Code'] || 'Shelf unknown') + ' · ' + (b['Shelf Area'] || 'Area unknown'),
    title: b.Title || 'Untitled',
    body:
      '<p>' +
      esc(b.Author || 'Author unspecified') +
      '</p><span class="meta">' +
      esc(binding(b) + ' · ' + (b.Genre || 'Genre unspecified')) +
      '</span>',
    tags: [
      b['Shelf Look'] === 'Showpiece' ? cardTag('Showpiece') : '',
      /missing/i.test(b.Notes ?? '') ? cardTag('Location note: missing') : '',
      contained(b).length ? cardTag('Contained works searchable') : '',
    ].filter(Boolean),
  });
}
/** The lines of a card in another collection: the fields its layout names. */
function itemLines(schema, data) {
  const visible = schema.fields.filter((f) => !f.hidden);
  return schema.details
    .map((id) => visible.find((f) => f.id === id))
    .filter(Boolean)
    .map((f) => {
      const value = fieldDisplay(f, data[f.id]);
      return value ? '<p><span>' + esc(f.label) + '</span> ' + esc(value) + '</p>' : '';
    })
    .join('');
}
/**
 * Something from another collection as a card. `extra` adds labels of its own, and
 * `named` puts the collection's name where the storage place would be (for a search
 * across everything).
 */
function itemCard(schema, r, info, extra = [], named = false) {
  const place = homeShelf(r);
  return cardShell(r, info, {
    kind: 'item-card',
    key: 'data-item',
    picture: coverTile(r),
    where: named
      ? schema.name + (place === 'Location unrecorded' ? '' : ' · ' + place)
      : place === 'Location unrecorded'
        ? schema.name
        : place,
    title: copyTitle(r),
    body: itemLines(schema, r.data),
    tags: extra,
  });
}
/** Any copy as a card, whichever collection it is in. */
function anyCard(r, info, named = false) {
  const schema = r.collectionId ? catalogSchema(r.collectionId) : null;
  return schema ? itemCard(schema, r, info, [], named) : bookCard(r, info);
}
/** A press anywhere in a list of cards: open the copy, bookmark it, or its one button. */
function cardClick(e) {
  const button = e.target.closest('button');
  if (!button) return;
  const d = button.dataset;
  if (d.open) detail(d.open);
  else if (d.bookmark) pressBookmark(button);
  else if (d.return) {
    if (saveLoans([d.return], null)) render();
  } else if (d.finish) {
    if (setReaderStatus(d.finish, d.reader, 'Finished')) render();
  } else if (d.begin) {
    if (setReaderStatus(d.begin, devicePref('reader') || '', 'Reading')) render();
  } else if (button.hasAttribute('data-clear')) applyQuery({ sort: $('#sort').value });
}
$('#cards').onclick = cardClick;

// ---- The Bookmarks page ------------------------------------------------------------
/** Everything this device's reader has bookmarked, in every collection, the latest first. */
function drawBookmarks() {
  const reader = devicePref('reader') || '',
    marked = bookmarksOf(lendable()),
    info = cardInfo();
  $('#bookmark-whose').innerHTML = reader
    ? esc('These are ' + reader + '’s bookmarks, the latest first.')
    : 'These are the family’s bookmarks, the latest first. ' +
      '<a href="#/profile">Tell this device who you are</a> to keep a list of your own.';
  $('#bookmark-count').textContent = marked.length
    ? marked.length + (marked.length === 1 ? ' bookmark' : ' bookmarks')
    : '';
  $('#bookmark-cards').innerHTML =
    marked.map((r) => anyCard(r, info, true)).join('') ||
    '<div class="empty"><p>Nothing is bookmarked yet. Press the bookmark in the corner of ' +
      'any card to keep it here.</p><a href="#/catalog">Open the collection</a></div>';
}
$('#bookmark-cards').onclick = cardClick;
// The copy's own page has a bookmark button too.
$('#detail-body').onclick = (e) => {
  const button = e.target.closest('button[data-bookmark]');
  if (button) pressBookmark(button);
};
