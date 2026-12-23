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
// Selecting several cards at once (see select.js): whether that is going on, the copies
// picked so far, and every copy the current search and filters show.
let selecting = false,
  shownIds = [];
const selection = new Set();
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
    tags = [],
    // A film is watched, a puzzle completed: each collection's own words (together.js).
    words =
      typeof doneWords === 'function' ? doneWords(r) : { done: 'Finished', did: 'You finished it' };
  if (qualityTests.recent(r, info.context)) tags.push(cardTag('New', 'tag--new'));
  if (mine?.status === 'Reading') tags.push(cardTag('You’re reading', 'tag--you'));
  else if (mine?.status === 'Want to read') tags.push(cardTag('On your list', 'tag--you'));
  else if (mine?.status === 'Finished') tags.push(cardTag(words.did));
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
        ? r.collectionId
          ? // Outside the books there is no "reading": what is on the list is simply done.
            cardAction('data-finish', r.id, words.done, ' data-reader="' + esc(mine.name) + '"')
          : cardAction('data-begin', r.id, 'Start')
        : '';
  return { tags, line, action };
}
/** The parts every card shares, around what is particular to its collection. */
function cardShell(r, info, { kind, key, picture, where, title, body, tags }) {
  const status = cardStatus(r, info),
    all = [...status.tags, ...tags],
    rating = copyRating(r),
    picked = selecting && selection.has(r.id);
  // While cards are being selected, a press picks the card and its own buttons are put away.
  const actions = selecting
    ? ''
    : status.action +
      (info.listId
        ? cardAction(
            'data-unlist',
            r.id,
            'Remove from list',
            ' data-list="' + esc(info.listId) + '"',
          )
        : '');
  return (
    '<article class="card ' +
    kind +
    (picked ? ' selected' : '') +
    '" ' +
    key +
    '="' +
    esc(r.id) +
    '"><span class="card-cover">' +
    picture +
    '</span><div class="card-text"><span class="location">' +
    esc(r.loan ? 'Out on loan' : where) +
    '</span><h3><button type="button" class="card-open" ' +
    (selecting
      ? 'data-pick="' + esc(r.id) + '" aria-pressed="' + picked + '"'
      : 'data-open="' + esc(r.id) + '"') +
    '><span class="card-title">' +
    esc(title) +
    '</span></button></h3>' +
    body +
    (rating.count ? '<span class="card-stars">' + esc(ratingWords(r, true)) + '</span>' : '') +
    (status.line ? '<p class="card-loan">' + status.line + '</p>' : '') +
    (all.length ? '<span class="card-tags">' + all.join('') + '</span>' : '') +
    (actions ? '<div class="card-actions">' + actions + '</div>' : '') +
    '</div>' +
    (selecting
      ? '<span class="card-check" aria-hidden="true">' + (picked ? '✓' : '') + '</span>'
      : bookmarkButton(r, info.marks.has(r.id))) +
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
  if (selecting) {
    // Any part of a card picks it, or lets it go.
    const card = e.target.closest('.card');
    const id = card?.dataset.id || card?.dataset.item;
    if (id) pickCard(id);
    else if (e.target.closest('[data-clear]')) applyQuery({ sort: $('#sort').value });
    return;
  }
  const button = e.target.closest('button');
  if (!button) return;
  const d = button.dataset;
  if (d.open) detail(d.open);
  else if (d.bookmark) pressBookmark(button);
  else if (d.unlist) {
    const list = d.list,
      id = d.unlist;
    if (!setListed(list, [id], false)) return;
    render();
    toast('Taken off the list.', {
      action: 'Undo',
      onAction: () => {
        if (setListed(list, [id], true)) render();
      },
    });
  } else if (d.return) {
    if (saveLoans([d.return], null)) render();
  } else if (d.finish) {
    if (setReaderStatus(d.finish, d.reader, 'Finished')) render();
  } else if (d.begin) {
    if (setReaderStatus(d.begin, devicePref('reader') || '', 'Reading')) render();
  } else if (button.hasAttribute('data-clear')) applyQuery({ sort: $('#sort').value });
}
$('#cards').onclick = cardClick;

// ---- A copy's own page: its bookmark, its lists, its rating --------------------------
/** A copy's rating in words: "★ 4.5 from 2 readers", or for a card "★ 4.5 · 2 ratings". */
function ratingWords(r, brief = false) {
  const { count, average } = copyRating(r);
  if (!count) return '';
  const figure = '★ ' + Math.round(average * 10) / 10;
  return brief
    ? figure + (count > 1 ? ' · ' + count + ' ratings' : '')
    : figure + ' from ' + count + (count === 1 ? ' reader' : ' readers');
}
/** Five stars to press, showing what one reader gave. Pressing their rating again clears it. */
function starPicker(r, reader) {
  const key = norm(reader).trim(),
    mine = (r.readers || []).find((n) => norm(n.name).trim() === key)?.rating || 0;
  return (
    '<span class="stars" role="group" aria-label="' +
    esc(reader + '’s rating') +
    '">' +
    [1, 2, 3, 4, 5]
      .map(
        (n) =>
          '<button type="button" class="star" data-rate="' +
          n +
          '" aria-pressed="' +
          (n <= mine) +
          '" aria-label="' +
          n +
          (n === 1 ? ' star' : ' stars') +
          '" title="' +
          (n === mine ? 'Remove your rating' : n + (n === 1 ? ' star' : ' stars')) +
          '">★</button>',
      )
      .join('') +
    '</span>'
  );
}
/** The rows under a copy's title: bookmark, lists, where it is, and its rating. */
function detailMarksInner(r) {
  const reader = devicePref('reader') || '',
    lists = typeof listsHolding === 'function' ? listsHolding(r.id).size : 0,
    glyph = (name) =>
      '<svg class="ui-icon" aria-hidden="true" focusable="false"><use href="#icon-' +
      name +
      '"></use></svg>',
    // Every shelf area has a bookcase (bookcase.js), so any shelved book has a place on one.
    onMap = !r.collectionId && !!r.data['Shelf Area'] && !!r.data['Shelf Code'];
  return (
    '<div class="detail-mark">' +
    bookmarkButton(r, bookmarkedIds().has(r.id), true) +
    (typeof heartButton === 'function' ? heartButton(r) : '') +
    '<button type="button" class="mark-button" data-lists>' +
    glyph('list') +
    '<span>Lists' +
    (lists ? ' · ' + lists : '') +
    '</span></button>' +
    (onMap
      ? '<button type="button" class="mark-button" data-map>' +
        glyph('shelves') +
        '<span>Show on its bookcase</span></button>'
      : '') +
    (!r.collectionId && r.data.Series
      ? '<button type="button" class="mark-button" data-series-page="' +
        esc(r.data.Series) +
        '">' +
        glyph('collection') +
        '<span>The series</span></button>'
      : '') +
    '</div>' +
    (reader ? statusButtons(r, reader) : '') +
    '<div class="detail-rating">' +
    (reader ? '<span>Your rating</span>' + starPicker(r, reader) : '') +
    (reader && typeof finishedLine === 'function' ? finishedLine(r, reader) : '') +
    '<span class="rating-words">' +
    esc(ratingWords(r)) +
    '</span></div>'
  );
}
/**
 * One press to say where this device's reader stands with a copy: on their list, being
 * read, or done. Pressing the one that is set takes it away again.
 */
function statusButtons(r, reader) {
  const words = doneWords(r),
    mine = (r.readers || []).find((n) => norm(n.name).trim() === norm(reader).trim())?.status || '';
  return (
    '<div class="detail-status" role="group" aria-label="' +
    esc(reader + '’s status') +
    '">' +
    [
      ['Want to read', words.want],
      ...(r.collectionId ? [] : [['Reading', 'Reading']]),
      ['Finished', words.done],
    ]
      .map(
        ([status, label]) =>
          '<button type="button" class="look-option" data-status="' +
          status +
          '" aria-pressed="' +
          (mine === status) +
          '">' +
          esc(label) +
          '</button>',
      )
      .join('') +
    '</div>'
  );
}
function detailMarks(r) {
  return '<div class="detail-marks" data-for="' + esc(r.id) + '">' + detailMarksInner(r) + '</div>';
}
/** Redraws those rows on the copy's page that is open, after something about them changed. */
function refreshDetailMarks() {
  const box = $('#detail-body').querySelector?.('.detail-marks');
  const record = box && state.records.find((r) => r.id === box.dataset.for);
  if (record) box.innerHTML = detailMarksInner(record);
}
$('#detail-body').onclick = (e) => {
  // Another copy, or a list, from the Related section (copy-page.js).
  if (typeof relatedClick === 'function' && relatedClick(e)) return;
  const button = e.target.closest('button'),
    id = button?.closest('.detail-marks')?.dataset.for;
  if (!id) return;
  const d = button.dataset;
  if (d.bookmark) pressBookmark(button);
  else if (d.status) {
    const reader = devicePref('reader') || '',
      record = state.records.find((r) => r.id === id),
      mine =
        (record.readers || []).find((n) => norm(n.name).trim() === norm(reader).trim())?.status ||
        '';
    if (setReaderStatus(id, reader, mine === d.status ? '' : d.status)) {
      render();
      // The whole page is redrawn: the reader notes further down say the status too.
      detail(id);
    }
  } else if (d.rate) {
    const reader = devicePref('reader') || '',
      record = state.records.find((r) => r.id === id),
      mine =
        (record.readers || []).find((n) => norm(n.name).trim() === norm(reader).trim())?.rating ||
        0,
      stars = Number(d.rate);
    if (setReaderRating(id, reader, stars === mine ? 0 : stars)) {
      refreshDetailMarks();
      render();
    }
  } else if (button.hasAttribute('data-heart')) {
    // A heart of this device's reader's own (personal.js).
    if (toggleFavourite(id) !== null) {
      refreshDetailMarks();
      render();
    }
  } else if (button.hasAttribute('data-lists')) openListPicker([id]);
  else if (button.hasAttribute('data-when')) openFinished([id], devicePref('reader') || '');
  else if (button.hasAttribute('data-map')) showOnMap(id);
  else if (d.seriesPage) {
    $('#detail').close();
    openSeries(d.seriesPage);
  }
};

// ---- Titles that fit ---------------------------------------------------------------------
// Every card keeps the same room for its title, so a long one does not make its whole row
// taller. A title too long for one line is set a little smaller, until two lines of it fit
// in that room; the very longest end in an ellipsis. The stylesheet has the sizes (fit-1
// to fit-3 in more.css).
const titleSteps = ['fit-1', 'fit-2', 'fit-3'];
function fitTitles() {
  let titles = [
    ...document.querySelectorAll('.cards:not(.cards--covers, .cards--list) .card h3'),
  ].filter((h) => h.clientHeight);
  for (const h of titles) h.classList.remove(...titleSteps);
  for (const [i, step] of titleSteps.entries()) {
    // All are measured before any is changed, so the page is laid out once for each size.
    titles = titles.filter(
      (h) => (h.querySelector('.card-title') || h).scrollHeight > h.clientHeight + 1,
    );
    for (const h of titles) {
      if (i) h.classList.remove(titleSteps[i - 1]);
      h.classList.add(step);
    }
  }
}
if (typeof MutationObserver === 'function') {
  // Cards are drawn in several places; wherever new ones appear, their titles are fitted
  // before they are seen.
  new MutationObserver(fitTitles).observe($('main'), { childList: true, subtree: true });
  window.addEventListener('resize', () => requestAnimationFrame(fitTitles));
}
