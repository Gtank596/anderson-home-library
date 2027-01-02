'use strict';
// A copy's own page.
//
// At the top, what the copy is and what can be done with it in one press: its picture,
// where it lives, its title, and the bookmark, lists, status and rating. Then three short
// sections: About (what is recorded, the filled-in fields only), Reading (who has read
// it and what they said) and Related (the rest of its series, the author's other books,
// the lists it is on).
//
// Its history and the catalog's own records are part of the page but not of the normal
// view: each is folded away until someone opens it.

// The fields the top of the page already says, and so the About section leaves out.
const heroFields = ['Title', 'Author', 'Series', 'Series #', 'Shelf Area', 'Shelf Code'];
/**
 * What is recorded about a book beyond its title and place: [[field, value], ...]. Only
 * the fields every book has; what a catalog adds for its own bookkeeping (when a shelf
 * was last confirmed, what a record used to say) is under Records with everything else.
 */
function keyFacts(book) {
  return Object.entries(book).filter(
    ([field, value]) =>
      bookFields.includes(field) &&
      !heroFields.includes(field) &&
      value !== null &&
      value !== undefined &&
      String(value).trim() !== '',
  );
}
/**
 * A copy's history as lines anyone can read, the latest first: [{ at, text, by }].
 * The words are the ones Latest activity uses (see describeChange in activity.js).
 */
function copyTimeline(history, record) {
  const title = copyTitle(record);
  return history
    .filter((h) => h && h.id === record.id && typeof (h.at || h.date) === 'string')
    .map((h) => ({
      at: h.at || h.date,
      text: describeChange(h, title, record.collectionId)?.text || String(h.action || 'Changed'),
      by: typeof h.by === 'string' ? h.by : '',
      entry: h,
    }))
    .sort((a, b) => b.at.localeCompare(a.at));
}
/**
 * What goes with a book: { series, volumes, author, others, lists }. `volumes` are the
 * other copies of its series in reading order, `others` the author's other books, and
 * `lists` the named lists it is on.
 */
function relatedCopies(records, record, limit = 12) {
  const book = record.data,
    mine = workKey(book),
    seen = new Set([mine]),
    fresh = (r) => {
      const key = workKey(r.data);
      if (r.id === record.id || seen.has(key)) return false;
      seen.add(key);
      return true;
    };
  const volumes = book.Series
    ? seriesGuide(records, book.Series)
        .rows.flatMap(([, copies]) => copies.slice(0, 1))
        .filter((r, i, all) => all.indexOf(r) === i)
        .filter(fresh)
        .slice(0, limit)
    : [];
  const author = norm(book.Author || '').trim();
  const others = author
    ? records
        .filter((r) => !r.collectionId && norm(r.data.Author || '').trim() === author)
        .sort((a, b) =>
          String(a.data.Title).localeCompare(String(b.data.Title), undefined, { numeric: true }),
        )
        .filter(fresh)
        .slice(0, limit)
    : [];
  const on = typeof listsHolding === 'function' ? listsHolding(record.id) : new Set();
  return {
    series: book.Series || '',
    volumes,
    author: book.Author || '',
    others,
    lists: (state.lists || []).filter((l) => on.has(l.id)),
  };
}
/** What each reader has said about a copy, one line each. */
function readerLines(record) {
  const words = doneWords(record);
  return (record.readers || [])
    .map((n) => {
      const when = n.status === 'Finished' ? finishedWhen(record.id, n.name) : null;
      return (
        '<li>' +
        (typeof faceHtml === 'function' ? faceHtml(n.name) + ' ' : '') +
        '<strong>' +
        esc(n.name) +
        '</strong> ' +
        esc(
          [
            n.status === 'Finished'
              ? words.done
              : n.status === 'Want to read'
                ? words.want
                : n.status,
            n.rating ? '★'.repeat(n.rating) : '',
            when ? finishedWords(when) : '',
          ]
            .filter(Boolean)
            .join(' · '),
        ) +
        (n.note ? '<p>' + esc(n.note) + '</p>' : '') +
        '</li>'
      );
    })
    .join('');
}

// ---- Drawing -----------------------------------------------------------------------
const pageDate = (at) => {
  const time = Date.parse(at.length === 10 ? at + 'T12:00:00' : at);
  return Number.isFinite(time)
    ? new Date(time).toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : at;
};
/** The top of the page: the picture, where it lives, what it is, and the one-press buttons. */
function copyHero(r, where, title, byline) {
  return (
    '<div class="copy-hero"><span class="copy-hero-cover">' +
    coverTile(r) +
    '</span><div class="copy-hero-text"><p class="eyebrow">' +
    esc(where) +
    '</p><h2>' +
    esc(title) +
    '</h2>' +
    (byline ? '<p class="copy-by">' + esc(byline) + '</p>' : '') +
    (r.historicalOnly || r.deleted ? '' : detailMarks(r)) +
    '</div></div>'
  );
}
/** The history, folded away: readable lines, and under them the entries as recorded. */
function historyFold(record) {
  const lines = copyTimeline(state.history, record),
    raw = state.history.filter((h) => h && h.id === record.id);
  return (
    '<details class="copy-fold"><summary>History' +
    (lines.length ? ' · ' + lines.length + (lines.length === 1 ? ' change' : ' changes') : '') +
    '</summary>' +
    (lines.length
      ? '<ol class="timeline">' +
        lines
          .map(
            (line) =>
              '<li><time>' +
              esc(pageDate(line.at)) +
              '</time><span>' +
              esc(line.text) +
              (line.by ? '<small>' + esc(line.by) + '</small>' : '') +
              // A change that can still be put back says so (mending.js).
              (typeof backButton === 'function'
                ? backButton({ key: 'copy|' + activityKey(line.entry), entries: [line.entry] })
                : '') +
              '</span></li>',
          )
          .join('') +
        '</ol><details class="history-row"><summary>The entries as recorded</summary><pre>' +
        esc(JSON.stringify(raw, null, 2)) +
        '</pre></details>'
      : '<p>Nothing has been changed since the catalog was loaded.</p>') +
    '</details>'
  );
}
const strip = (label, records, note) =>
  '<h4>' +
  esc(label) +
  '</h4><div class="book-strip" tabindex="0" role="group" aria-label="' +
  esc(label + '. Scroll sideways for more.') +
  '">' +
  records
    .map(
      (r) =>
        '<button type="button" class="book-tile" data-copy="' +
        esc(r.id) +
        '">' +
        coverTile(r) +
        '<strong>' +
        esc(copyTitle(r)) +
        '</strong><small>' +
        esc(note(r)) +
        '</small></button>',
    )
    .join('') +
  '</div>';
/** What goes with a book, when there is anything. */
function relatedSection(record) {
  const related = relatedCopies(active(), record);
  if (!related.volumes.length && !related.others.length && !related.lists.length) return '';
  const place = (r) => (r.loan ? 'Out on loan' : r.data['Shelf Code'] || 'Shelf unknown');
  return (
    '<section class="copy-part copy-related"><h3>Related</h3>' +
    (related.volumes.length
      ? strip('The rest of ' + related.series, related.volumes, (r) =>
          r.data['Series #'] ? 'Vol. ' + r.data['Series #'] + ' · ' + place(r) : place(r),
        )
      : '') +
    (related.others.length ? strip('More by ' + related.author, related.others, place) : '') +
    (related.lists.length
      ? '<h4>On these lists</h4><div class="today-shelves">' +
        related.lists
          .map(
            (l) =>
              '<button type="button" class="chip" data-open-list="' +
              esc(l.id) +
              '">' +
              esc(l.name) +
              '</button>',
          )
          .join('') +
        '</div>'
      : '') +
    '</section>'
  );
}
const readerFormMarkup =
  '<details class="copy-inline"><summary>Add or change a reader’s note</summary><form id="reader-form"><label>Reader<input name="reader" list="reader-names" maxlength="80" required></label><label>Reading status<select name="status"><option value="">Unrecorded</option><option>Want to read</option><option>Unread</option><option>Reading</option><option>Finished</option></select></label><label>Rating<select name="rating"><option value="">Not rated</option><option value="5">★★★★★</option><option value="4">★★★★</option><option value="3">★★★</option><option value="2">★★</option><option value="1">★</option></select></label><label>Family recommendation<input name="note" maxlength="280"></label><label>Review<textarea name="review" rows="4" maxlength="2000"></textarea></label><label class="check-line"><input type="checkbox" name="spoiler"> The review gives the story away</label><button>Save reader note</button></form></details>';
function drawBookPage(r) {
  const id = r.id,
    b = r.data,
    src = original.find((x) => sourceId(x) === id),
    facts = keyFacts(b),
    readers = readerLines(r),
    identities = HANDOFF.identityGroups.filter(
      (g) => g.currentIds.includes(id) || g.historicalIds.includes(id),
    ),
    corrections = HANDOFF.changes.filter((c) => c['Copy ID'] === id),
    audits = related(b);
  $('#detail-body').innerHTML =
    copyHero(
      r,
      r.loan
        ? 'Out on loan'
        : (b['Shelf Code'] || 'Shelf unknown') + ' · ' + (b['Shelf Area'] || 'Area unknown'),
      b.Title || 'Untitled',
      [b.Author, b.Series ? b.Series + (b['Series #'] ? ' #' + b['Series #'] : '') : '']
        .filter(Boolean)
        .join(' · '),
    ) +
    (r.historicalOnly
      ? '<p class="notice">Historical identity only; excluded from the physical-copy count. Which current copy it corresponds to is unresolved.</p>'
      : '') +
    '<section class="copy-part"><h3>About</h3>' +
    (facts.length
      ? '<dl class="copy-facts">' +
        facts.map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>').join('') +
        '</dl>'
      : '<p>Nothing more is recorded about this copy yet.</p>') +
    contained(b)
      .map(
        (a) =>
          '<div class="notice"><h4>Contained works · part of this volume</h4>' + dl(a) + '</div>',
      )
      .join('') +
    '<div id="copy-discovery"></div></section>' +
    '<section class="copy-part"><h3>Reading</h3>' +
    (readers
      ? '<ul class="reader-lines">' + readers + '</ul>'
      : '<p>Nobody has said anything about this one yet.</p>') +
    reviewsHolder(r) +
    readerFormMarkup +
    '<div id="loan-controls"></div></section>' +
    relatedSection(r) +
    historyFold(r) +
    '<details class="copy-fold"><summary>Records</summary><p class="small">One physical volume · ' +
    esc(id) +
    '</p><details class="history-row"><summary>Every field, filled in or not</summary>' +
    dl(b) +
    '</details>' +
    (src
      ? '<details class="history-row"><summary>Unchanged imported record</summary>' +
        dl(src) +
        '</details>'
      : '') +
    identities
      .map(
        (g) =>
          '<h4>Unresolved historical identity</h4><p>' +
          esc(g.individualMatch) +
          '</p>' +
          g.historicalIds
            .map(
              (h) =>
                '<details class="history-row"><summary>' +
                esc(h) +
                ' · historical record</summary>' +
                dl(state.records.find((x) => x.id === h)?.data || {}) +
                '</details>',
            )
            .join(''),
      )
      .join('') +
    '<h4>Handoff corrections</h4>' +
    (corrections.map((c) => dl(c)).join('') || '<p>No changes to an original record.</p>') +
    (audits.length
      ? '<h4>Audits explicitly referencing this source row</h4>' + audits.map((a) => dl(a)).join('')
      : '') +
    '<p class="small">Other historical corrections are searchable in Corrections & archives. Shelf or title similarities are not treated as proof that an audit belongs to this copy.</p></details>' +
    '<div class="copy-actions">' +
    (r.deleted
      ? '<p class="small">This copy is in the Archive.</p><button id="restore-copy">Bring this copy back</button>'
      : '<button id="edit-copy">Edit this copy</button><button id="remove-copy">Archive this copy</button>') +
    '</div>';
  if (typeof setupCopyDiscovery === 'function') setupCopyDiscovery(r);
  if (typeof setupLoan === 'function') setupLoan(r);
  if (typeof readerForm === 'function') readerForm(id);
  if (r.deleted) {
    $('#restore-copy').onclick = () => {
      if (restoreCopy(id)) detail(id);
    };
    return;
  }
  $('#edit-copy').onclick = () => {
    $('#detail').close();
    edit(id);
  };
  $('#remove-copy').onclick = () => {
    if (
      !confirm(
        'Archive this physical copy in this browser? The original and change history remain preserved.',
      )
    )
      return;
    const next = structuredClone(state);
    next.records.find((x) => x.id === id).deleted = true;
    next.history.push({ id, at: new Date().toISOString(), action: 'archive', before: b });
    if (commit(next, 'archiving of ' + (b.Title || 'this copy'), 'Copy archived.')) {
      $('#detail').close();
      options();
      render();
    }
  };
}
/** Something from another collection: the same page, with that collection's own fields. */
function drawItemPage(copy) {
  // A recipe has a page of its own shape (recipes.js).
  if (typeof isRecipeSet === 'function' && isRecipeSet(catalogSchema(copy.collectionId)))
    return drawRecipePage(copy, catalogSchema(copy.collectionId));
  const schema = catalogSchema(copy.collectionId),
    visible = schema.fields.filter((f) => !f.hidden && f.id !== schema.title),
    place = homeShelf(copy),
    readers = readerLines(copy);
  const row = (f) => {
    const v = copy.data[f.id];
    const photo = f.type === 'photo' && photoUrls.get(v);
    const value =
      f.type === 'lines'
        ? v
          ? '<span class="long-text">' + esc(photoLinesShown(v).text) + '</span>'
          : ''
        : f.type !== 'photo'
          ? esc(fieldDisplay(f, v))
          : photo
            ? '<a download="' +
              esc(copy.id + '-' + f.id) +
              '.jpg" href="' +
              photo +
              '"><img class="item-photo" src="' +
              photo +
              '" alt="' +
              esc(f.label) +
              '"></a>'
            : v
              ? 'Not on this device yet. It arrives as the library syncs.'
              : '';
    return value ? '<dt>' + esc(f.label) + '</dt><dd>' + value + '</dd>' : '';
  };
  // A Steam app ID is shown as the way to the game on Steam, not as a number. Only a
  // computer has the Steam program to open the game in; a phone gets the pages on the web.
  const steam = steamLinks(copy.data),
    phone =
      steam &&
      typeof matchMedia === 'function' &&
      matchMedia('(hover: none) and (pointer: coarse)').matches;
  const facts = visible
    .filter((f) => !(steam && f.id === 'steamId'))
    .map(row)
    .join('');
  // How far along it is, changed in one press: the choices of its Status, the one that is
  // set pressed in.
  const stage = visible.find((f) => f.id === 'status' && f.type === 'choice'),
    stages = stage
      ? '<div class="status-chips" role="group" aria-label="' +
        esc(stage.label) +
        '">' +
        stage.choices
          .map(
            (choice) =>
              '<button type="button" class="chip" data-status="' +
              esc(choice) +
              '" aria-pressed="' +
              (copy.data.status === choice) +
              '">' +
              esc(choice) +
              '</button>',
          )
          .join('') +
        '</div>'
      : '';
  $('#detail-body').innerHTML =
    copyHero(
      copy,
      // What is kept nowhere (a game bought to download) has no place to name.
      schema.name +
        (copy.loan
          ? ' · Out on loan'
          : place !== 'Location unrecorded'
            ? ' · ' + place
            : keptSomewhere(schema)
              ? ' · No place recorded'
              : ''),
      copyTitle(copy),
      '',
    ) +
    stages +
    '<section class="copy-part"><h3>About</h3>' +
    (facts
      ? '<dl class="copy-facts">' + facts + '</dl>'
      : '<p>Nothing more is recorded about this one yet.</p>') +
    '</section><section class="copy-part"><h3>' +
    esc(doneWords(copy).done) +
    '</h3>' +
    (readers
      ? '<ul class="reader-lines">' + readers + '</ul>'
      : '<p>Nobody has said anything about this one yet.</p>') +
    reviewsHolder(copy) +
    '<div id="loan-controls"></div></section>' +
    historyFold(copy) +
    '<div class="copy-actions">' +
    (copy.deleted
      ? '<p class="small">This is in the Archive.</p><button id="restore-copy">Bring it back</button>'
      : '<button id="edit-item">' +
        collectionGlyph('edit') +
        ' Edit item</button><button id="remove-item">Archive this item</button>') +
    (steam
      ? (phone ? '' : '<a class="link-button" href="' + steam.app + '">Open in Steam</a>') +
        [
          [steam.store, 'Steam store page'],
          [steam.news, 'Steam news'],
        ]
          .map(
            ([href, label]) =>
              '<a class="link-button" href="' +
              href +
              '" target="_blank" rel="noopener noreferrer">' +
              label +
              '</a>',
          )
          .join('')
      : '') +
    '</div>';
  if (copy.deleted)
    $('#restore-copy').onclick = () => {
      if (restoreCopy(copy.id)) detail(copy.id);
    };
  else {
    $('#edit-item').onclick = () => {
      $('#detail').close();
      openItemEditor(schema, copy);
    };
    $('#remove-item').onclick = () => {
      if (archiveItem(copy.id)) $('#detail').close();
    };
  }
  // Only the chips of the thing's own status: the reader's marks above carry the same
  // attribute, and are the reader's own (cards.js).
  for (const chip of $('#detail-body').querySelectorAll('.status-chips [data-status]'))
    chip.onclick = () => {
      // Pressing the one that is set takes it away again.
      const to = chip.dataset.status === copy.data.status ? '' : chip.dataset.status;
      if (!setMany([copy.id], 'status', to)) return;
      render();
      drawCopyPage(state.records.find((r) => r.id === copy.id));
    };
  // Nor can it be lent: there is nothing to hand over.
  if (keptSomewhere(schema) || copy.loan) setupLoan(copy);
  activityLog(copy);
  puzzleCondition(copy);
  // When it was started and who is doing it, while it is on the table (puzzle-log.js).
  if (typeof puzzleTablePart === 'function') puzzleTablePart(copy);
}
/** Draws a copy's page into the dialog. Opening the dialog is detail()'s business (app.js). */
function drawCopyPage(r) {
  if (r.collectionId) drawItemPage(r);
  else drawBookPage(r);
  // What readers wrote about it, and the way to write one (reviews.js).
  if (typeof wireReviews === 'function') wireReviews();
  // A new copy starts from the top, not from wherever the last one was left.
  $('#detail').scrollTop = 0;
}
/** A press in the Related section: another copy, or a list. Returns whether it was one. */
function relatedClick(e) {
  const button = e.target.closest('.copy-related button');
  if (!button) return false;
  if (button.dataset.copy) detail(button.dataset.copy);
  else if (button.dataset.openList) {
    $('#detail').close();
    listView = button.dataset.openList;
    navigate('bookmarks');
  }
  return true;
}
