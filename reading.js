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
function drawSeries() {
  const name = $('#series-name').value;
  const guide = seriesGuide(active(), name);
  const missing = guide.rows.find(([, copies]) => !copies.length);
  $('#series-summary').textContent = missing
    ? 'First unaccounted volume · ' + missing[0]
    : 'No numbered gaps in the range shown.';
  $('#series-list').innerHTML = guide.rows
    .map(
      ([n, copies]) =>
        '<li><strong>Volume ' +
        esc(n) +
        '</strong> ' +
        (copies.length ? copies.map(copyLink).join(' ') : 'No numbered copy recorded') +
        '</li>',
    )
    .join('');
  $('#series-other').innerHTML =
    (guide.other.length
      ? '<h3>Order or contents unconfirmed</h3>' + guide.other.map(copyLink).join(' ')
      : '') +
    (guide.end
      ? '<p>Main series ends at volume ' +
        guide.end[0] +
        '. <a href="' +
        guide.end[1] +
        '">Publisher listing</a></p>'
      : '<p>Gaps are checked up to the highest recorded number. Unnumbered copies may contain additional volumes.</p>');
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
    ['#series-name', records.map((r) => r.data.Series)],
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
  }
  loadEntry();
  form.elements.reader.oninput = loadEntry;
  form.onsubmit = (e) => {
    e.preventDefault();
    const name = form.elements.reader.value.trim();
    if (!name) return;
    const next = structuredClone(state),
      copy = next.records.find((r) => r.id === id);
    const before = copy.readers || [];
    copy.readers = before.filter((n) => readerKey(n.name) !== readerKey(name));
    const status = form.elements.status.value,
      rating = Number(form.elements.rating.value),
      note = form.elements.note.value.trim();
    if (status || note || rating)
      copy.readers.push({ name, status, note, ...(rating ? { rating } : {}) });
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
$('#series-name').onchange = drawSeries;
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
function drawProfile() {
  const name = $('#reader-name').value.trim(),
    panel = $('#profile-lists');
  if (!name) {
    panel.textContent = 'Choose a reader to see their lists and recommendations.';
    return;
  }
  const records = active(),
    { lists, notes } = profileLists(records, name);
  panel.innerHTML =
    '<h3>' +
    esc(name) +
    '</h3>' +
    // This year's reading goal, when the reader has set one (goals.js).
    (typeof goalBlock === 'function' ? goalBlock(name, localDay()) : '') +
    '<div class="profile-shelves">' +
    [...lists]
      .map(
        ([label, list]) =>
          '<section><h4>' +
          label +
          ' (' +
          list.length +
          ')</h4>' +
          (list.length
            ? '<ul>' + list.map((r) => '<li>' + copyLink(r) + '</li>').join('') + '</ul>'
            : '<p>No books yet.</p>') +
          '</section>',
      )
      .join('') +
    '</div><p>Open a book and save a reading status to update these lists.</p>' +
    profileDiscoveries(records, name, lists.get('Finished')) +
    (notes.length
      ? '<h4>Family recommendations</h4><ul>' +
        notes
          .map(({ record, note }) => '<li>' + copyLink(record) + ' ' + esc(note) + '</li>')
          .join('') +
        '</ul>'
      : '');
}
/**
 * Makes a reader the one this device belongs to: the home page is theirs, and the
 * Reading room opens on their profile. A name not seen before becomes a new reader.
 * An empty name gives the device back to the whole family.
 */
function chooseReader(name) {
  name = name.trim();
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
  if (old?.status === status) return false;
  const who = old?.name || name.trim();
  copy.readers = [
    ...before.filter((n) => readerKey(n.name) !== readerKey(name)),
    { name: who, status, note: old?.note || '', ...(old?.rating ? { rating: old.rating } : {}) },
  ];
  next.history.push({
    id,
    action: 'reader note',
    at: new Date().toISOString(),
    before,
    after: copy.readers,
  });
  const title = copy.data.Title || 'this copy';
  return commit(
    next,
    'reading status of ' + title,
    who + ' \u00b7 ' + title + ' marked as ' + status.toLowerCase() + '.',
  );
}
/**
 * Saves one reader's rating of one copy, one to five stars; 0 takes it away. Their
 * status and note are kept. Returns whether anything changed.
 */
function setReaderRating(id, name, rating) {
  const next = structuredClone(state),
    copy = next.records.find((r) => r.id === id);
  if (!copy || !String(name || '').trim() || ![0, 1, 2, 3, 4, 5].includes(rating)) return false;
  const before = copy.readers || [];
  const old = before.find((n) => readerKey(n.name) === readerKey(name));
  if ((old?.rating || 0) === rating) return false;
  const who = old?.name || name.trim();
  const entry = {
    name: who,
    status: old?.status || '',
    note: old?.note || '',
    ...(rating ? { rating } : {}),
  };
  copy.readers = [
    ...before.filter((n) => readerKey(n.name) !== readerKey(name)),
    // A reader with no status, no note and no rating has nothing left to say.
    ...(entry.status || entry.note || rating ? [entry] : []),
  ];
  next.history.push({
    id,
    action: 'reader note',
    at: new Date().toISOString(),
    before,
    after: copy.readers,
  });
  const title = (typeof copyTitle === 'function' && copyTitle(copy)) || copy.data.Title;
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
  chooseReader($('#reader-name').value);
};
$('#reader-name').value = devicePref('reader') || '';
