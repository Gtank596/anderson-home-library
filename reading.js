'use strict';
// Facts about particular series come with the catalog: how many volumes a series
// runs to (with the publisher's page), and which volumes a collected edition holds.
const seriesEnds = new Map(Object.entries(LIBRARY_DATA.seriesEnds || {}));
const collectedVolumes = LIBRARY_DATA.collectedVolumes || [];
function volumePositions(book) {
  const position = String(book['Series #'] ?? '').trim();
  const range =
    /\bvol(?:ume)?s\.?\s*(\d+)\s*[-–—]\s*(\d+)/i.exec(book.Title) ||
    /^(\d+)\s*[-–—]\s*(\d+)$/.exec(position);
  if (range) {
    const first = Number(range[1]),
      last = Number(range[2]);
    if (last >= first && last <= 1000)
      return Array.from({ length: last - first + 1 }, (_, i) => String(first + i));
    return [];
  }
  if (/omnibus/i.test(book.Title + ' ' + book['Edition / Cover'])) return [];
  return position ? [position] : [];
}
function seriesGuide(records, name) {
  const slots = new Map(),
    other = [];
  for (const record of records.filter((r) => r.data.Series === name)) {
    let positions = volumePositions(record.data);
    if (!positions.length)
      positions =
        collectedVolumes.find(
          (c) =>
            c.series === name &&
            norm(record.data['Edition / Cover']).includes(norm(c.editionIncludes)),
        )?.volumes || [];
    if (!positions.length) other.push(record);
    for (const pos of positions) {
      if (!slots.has(pos)) slots.set(pos, []);
      slots.get(pos).push(record);
    }
  }
  const numbers = [...slots.keys()]
    .map((s) => /^(\d+(?:\.\d+)?)(?:, part \d+)?$/i.exec(s))
    .filter(Boolean)
    .map((m) => Number(m[1]))
    .filter((n) => n <= 1000);
  const end = seriesEnds.get(name);
  const max = end?.[0] ?? Math.floor(Math.max(0, ...numbers));
  for (let i = 1; i <= max; i++) if (!numbers.includes(i)) slots.set(String(i), []);
  return {
    rows: [...slots].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })),
    other,
    end,
  };
}
const readerKey = (name) => norm(name).trim();
const workKey = (b) => JSON.stringify([norm(b.Title).trim(), norm(b.Author).trim()]);
function genresOf(b) {
  return [b.Genre, b['Other Genre']]
    .filter(Boolean)
    .flatMap((g) => String(g).split('/'))
    .map((g) => g.trim())
    .filter(Boolean);
}
function tonightPicks(records, reader, genre, includeUnknown) {
  const groups = new Map();
  for (const r of records) {
    const key = workKey(r.data);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const choices = [];
  for (const copies of groups.values()) {
    const statuses = copies
      .map((r) => {
        const entry = (r.readers || []).find((n) => readerKey(n.name) === readerKey(reader));
        if (entry?.status) return norm(entry.status);
        if (!reader || readerKey(reader) === readerKey(r.data['Owned By']))
          return norm(r.data['Read Status']);
        return '';
      })
      .filter(Boolean);
    if (statuses.some((s) => !['unread', 'want to read', 'to read'].includes(s))) continue;
    if (!statuses.length && !includeUnknown) continue;
    const record = copies.find((r) => !r.loan && (!genre || genresOf(r.data).includes(genre)));
    if (record)
      choices.push({
        record,
        known: statuses.length > 0,
        notes: copies.flatMap((r) => r.readers || []).filter((n) => n.note),
      });
  }
  for (let i = choices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [choices[i], choices[j]] = [choices[j], choices[i]];
  }
  return choices.slice(0, 3);
}
function copyLink(r) {
  return (
    '<button class="copy-link" data-copy="' +
    esc(r.id) +
    '">' +
    esc(r.data.Title) +
    ' · ' +
    (r.loan
      ? 'Out on loan'
      : esc(r.data['Shelf Code'] || r.data.location || 'Location unrecorded')) +
    '</button>'
  );
}
function drawPicks() {
  const picks = tonightPicks(
    active(),
    $('#reader-name').value,
    $('#pick-genre').value,
    $('#unknown-status').checked,
  );
  $('#pick-list').innerHTML =
    picks
      .map(
        ({ record, known, notes }) =>
          '<li>' +
          copyLink(record) +
          '<p>' +
          esc(record.data.Author || 'Author unknown') +
          ' · ' +
          (known ? 'Unread' : 'Reading status unrecorded') +
          '</p>' +
          notes
            .map((n) => '<p>' + esc(n.name) + ' recommends it · ' + esc(n.note) + '</p>')
            .join('') +
          '</li>',
      )
      .join('') ||
    '<li>No matching titles. Try another genre or include unrecorded reading statuses.</li>';
}
function updateReadingMenus() {
  if (typeof activityMenus === 'function') activityMenus();
  const records = active();
  const menus = [
    ['#pick-genre', records.flatMap((r) => genresOf(r.data))],
    [
      '#reader-names',
      [
        ...records.flatMap((r) => [r.data['Owned By'], ...(r.readers || []).map((n) => n.name)]),
        ...state.history
          .filter(
            (h) =>
              ['create reader', 'reader pick'].includes(h?.action) && typeof h.reader === 'string',
          )
          .map((h) => h.reader),
      ],
    ],
  ];
  for (const [id, values] of menus) {
    const select = $(id),
      previous = select.value;
    select.innerHTML =
      (id === '#pick-genre' ? '<option value="">Any genre</option>' : '') +
      [...new Set(values.filter(Boolean))]
        .sort((a, b) => a.localeCompare(b))
        .map((v) => '<option value="' + esc(v) + '">' + esc(v) + '</option>')
        .join('');
    if (previous && [...select.options].some((o) => o.value === previous)) select.value = previous;
  }
}
/**
 * A reader's entry for a copy with some of it changed. What is not changed is kept. The
 * day a book was finished (see markFinished in reading-room.js) is kept only while the
 * book is still marked finished.
 */
function readerEntry(old, name, changes) {
  const all = {
    name: old?.name || String(name).trim(),
    status: old?.status || '',
    note: old?.note || '',
    rating: old?.rating,
    finished: old?.finished,
    review: old?.review,
    spoiler: old?.spoiler,
    ...changes,
  };
  // The day a review was written, or last changed (reviews.js).
  const reviewed =
    all.review && all.review === old?.review ? old?.reviewed : changes.reviewed || localDay();
  return {
    name: all.name,
    status: all.status,
    note: all.note,
    ...(all.rating ? { rating: all.rating } : {}),
    ...(all.finished && all.status === 'Finished' ? { finished: all.finished } : {}),
    // What they wrote about it at length (reviews.js).
    ...(all.review ? { review: all.review } : {}),
    ...(all.review && reviewed ? { reviewed } : {}),
    ...(all.review && all.spoiler ? { spoiler: true } : {}),
  };
}
/** Whether a reader's entry says anything at all: one that does not is not kept. */
const readerSays = (entry) => !!(entry.status || entry.note || entry.rating || entry.review);
function readerForm(id) {
  const form = $('#reader-form');
  const record = state.records.find((r) => r.id === id);
  updateReadingMenus();
  form.elements.reader.value = $('#reader-name').value;
  function loadEntry() {
    const entry = (record.readers || []).find(
      (n) => readerKey(n.name) === readerKey(form.elements.reader.value),
    );
    form.elements.status.value = entry?.status || '';
    form.elements.rating.value = entry?.rating || '';
    form.elements.note.value = entry?.note || '';
    form.elements.review.value = entry?.review || '';
    form.elements.spoiler.checked = !!entry?.spoiler;
  }
  loadEntry();
  form.elements.reader.oninput = loadEntry;
  form.onsubmit = (e) => {
    e.preventDefault();
    const name = form.elements.reader.value.trim();
    if (!name) return;
    const next = structuredClone(state),
      copy = next.records.find((r) => r.id === id);
    const before = copy.readers || [],
      old = before.find((n) => readerKey(n.name) === readerKey(name));
    copy.readers = before.filter((n) => n !== old);
    const status = form.elements.status.value,
      rating = Number(form.elements.rating.value),
      note = form.elements.note.value.trim(),
      review = reviewText(form.elements.review.value),
      entry = readerEntry(old, name, {
        name,
        status,
        note,
        rating: rating || undefined,
        review: review || undefined,
        spoiler: form.elements.spoiler.checked || undefined,
      });
    if (readerSays(entry)) copy.readers.push(entry);
    next.history.push({
      id,
      action: 'reader note',
      at: new Date().toISOString(),
      before,
      after: copy.readers,
    });
    if (commit(next)) {
      if (typeof toast === 'function') toast('Reader note saved.');
      $('#reader-name').value = name;
      updateReadingMenus();
      drawProfile();
      drawPicks();
      detail(id);
    }
  };
}
document.querySelector('#reading').onclick = (e) => {
  const button = e.target.closest('[data-copy]');
  if (button) detail(button.dataset.copy);
};
$('#pick-again').onclick = drawPicks;
$('#pick-genre').onchange = drawPicks;
$('#reader-name').onchange = () => {
  drawProfile();
  drawPicks();
};
$('#unknown-status').onchange = drawPicks;

function profileLists(records, name) {
  const lists = new Map([
    ['Want to read', []],
    ['Reading', []],
    ['Finished', []],
  ]);
  const notes = [];
  for (const record of records) {
    const entry = (record.readers || []).find((n) => readerKey(n.name) === readerKey(name));
    const imported =
      readerKey(record.data['Owned By']) === readerKey(name) ? record.data['Read Status'] : '';
    const status = entry?.status || imported;
    const shelf = [...lists.keys()].find((key) => readerKey(key) === readerKey(status));
    if (shelf) lists.get(shelf).push(record);
    if (entry?.note) notes.push({ record, note: entry.note });
  }
  for (const list of lists.values())
    list.sort((a, b) => String(a.data.Title).localeCompare(String(b.data.Title)));
  return { lists, notes };
}
/** Draws the chosen reader's page. The drawing itself is in reading-room.js. */
function drawProfile() {
  if (typeof drawReadingRoom === 'function') drawReadingRoom();
}
/**
 * Makes a reader the one this device belongs to: the home page is theirs, and the
 * Reading room opens on their profile. A name not seen before becomes a new reader.
 * An empty name gives the device back to the whole family.
 */
function chooseReader(name) {
  name = name.trim();
  // A kid's device may be made someone's once, by choosing a reader the library knows.
  // Changing whose it is afterwards, or adding a reader, takes a parent (parent-code.js).
  if (typeof deviceIsParent === 'function' && !deviceIsParent()) {
    const known =
      typeof knownReaders === 'function' &&
      knownReaders().some((reader) => readerKey(reader) === readerKey(name));
    if (devicePref('reader') || !known) {
      askParent(devicePref('reader') ? 'Changing whose device this is' : 'Adding a reader');
      return false;
    }
  }
  if (
    name &&
    !state.history.some(
      (h) => h?.action === 'create reader' && readerKey(h.reader) === readerKey(name),
    )
  ) {
    const next = structuredClone(state);
    next.history.push({ action: 'create reader', reader: name, at: new Date().toISOString() });
    if (!commit(next)) return false;
  }
  const before = bookmarkReader();
  setDevicePref('reader', name);
  // Bookmarks made before the device had a reader come along (see cards.js).
  if (typeof adoptBookmarks === 'function') adoptBookmarks(before);
  // The look is each reader's own (look.js).
  if (typeof applyLook === 'function') applyLook();
  $('#reader-name').value = name;
  updateReadingMenus();
  drawProfile();
  drawPicks();
  return true;
}
/**
 * Saves one reader's status for one copy, keeping any note they left on it. Returns
 * whether anything changed. The change can be undone from the message that follows.
 */
function setReaderStatus(id, name, status) {
  const next = structuredClone(state),
    copy = next.records.find((r) => r.id === id);
  if (!copy || !String(name || '').trim()) return false;
  const before = copy.readers || [];
  const old = before.find((n) => readerKey(n.name) === readerKey(name));
  if ((old?.status || '') === status) return false;
  const who = old?.name || name.trim();
  const entry = readerEntry(old, name, { status });
  copy.readers = [
    ...before.filter((n) => readerKey(n.name) !== readerKey(name)),
    // With no status, no note, no rating and no review there is nothing left to keep.
    ...(readerSays(entry) ? [entry] : []),
  ];
  next.history.push({
    id,
    action: 'reader note',
    at: new Date().toISOString(),
    before,
    after: copy.readers,
  });
  const title = copy.data.Title || 'this copy';
  const saved = commit(
    next,
    'reading status of ' + title,
    who +
      ' \u00b7 ' +
      title +
      (status === 'Want to read'
        ? ' put on the list'
        : status
          ? ' marked as ' +
            // A film is watched and a puzzle completed (see doneWords in together.js).
            (status === 'Finished' && typeof doneWords === 'function'
              ? doneWords(copy).done
              : status
            ).toLowerCase()
          : ' taken off the list') +
      '.',
  );
  // A book just finished is the moment to ask how it was (reading-room.js).
  if (saved && status === 'Finished' && !old?.rating && typeof rateToast === 'function')
    rateToast(id, who);
  return saved;
}
/**
 * Saves one reader's rating of one copy, one to five stars; 0 takes it away. Their
 * status and note are kept. Returns whether anything changed. `quiet` saves it without
 * a message, for when the stars that were pressed already show it.
 */
function setReaderRating(id, name, rating, quiet = false) {
  const next = structuredClone(state),
    copy = next.records.find((r) => r.id === id);
  if (!copy || !String(name || '').trim() || ![0, 1, 2, 3, 4, 5].includes(rating)) return false;
  const before = copy.readers || [];
  const old = before.find((n) => readerKey(n.name) === readerKey(name));
  if ((old?.rating || 0) === rating) return false;
  const who = old?.name || name.trim();
  const entry = readerEntry(old, name, { rating: rating || undefined });
  copy.readers = [
    ...before.filter((n) => readerKey(n.name) !== readerKey(name)),
    // A reader with no status, no note, no rating and no review has nothing left to say.
    ...(readerSays(entry) ? [entry] : []),
  ];
  next.history.push({
    id,
    action: 'reader note',
    at: new Date().toISOString(),
    before,
    after: copy.readers,
  });
  const title = (typeof copyTitle === 'function' && copyTitle(copy)) || copy.data.Title;
  if (quiet) return commit(next);
  return commit(
    next,
    'rating of ' + title,
    rating
      ? who + ' \u00b7 ' + title + ' rated ' + rating + (rating === 1 ? ' star.' : ' stars.')
      : who + ' \u00b7 rating of ' + title + ' removed.',
  );
}
$('#profile-form').onsubmit = (e) => {
  e.preventDefault();
  // A kid's device that is someone's shows another reader's room without becoming theirs.
  if (typeof deviceIsParent === 'function' && !deviceIsParent() && devicePref('reader'))
    return drawProfile();
  chooseReader($('#reader-name').value);
};
$('#reader-name').value = devicePref('reader') || '';
