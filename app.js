'use strict';
const original = LIBRARY_DATA.books;
const audits = {
  ...LIBRARY_DATA.audits,
  ...(HANDOFF.revision
    ? {
        [HANDOFF.revision + ' field corrections']: HANDOFF.changes,
        [HANDOFF.revision + ' owner confirmations']: HANDOFF.ownerDetails,
        [HANDOFF.revision + ' display notes']: HANDOFF.displayNotes,
        [HANDOFF.revision + ' review needed']: HANDOFF.review,
      }
    : {}),
};
// The fields every book has. A loaded catalog may add more of its own.
const bookFields = [
  'Title',
  'Author',
  'Genre',
  'Series',
  'Series #',
  'Shelf Look',
  'Shelf Area',
  'Shelf Code',
  'Read Status',
  'Owned By',
  'Format',
  'Edition / Cover',
  'Condition',
  'Other Genre',
  'ISBN',
  'Notes',
  'Date Added',
];
const fields = [
  ...new Set([...bookFields, ...HANDOFF.records.flatMap((r) => Object.keys(r.data))]),
].filter((k) => k !== '_source_row');
const KEY = 'anderson-library-v1';
// These are needed as soon as this file runs, to check the library saved on the device.
/**
 * The parts of the library that are lists of things with an `id`, besides the copies,
 * the wishes and the collections. Each is shared between devices thing by thing, and a
 * backup's are merged in the same way.
 */
const sharedParts = [
  'shelves',
  'bookmarks',
  'lists',
  'listItems',
  'goals',
  'profiles',
  'layouts',
  // The parent code, scrambled (parent-code.js).
  'locks',
  // What to buy, and what is for dinner on which day (kitchen.js).
  'shopping',
  'meals',
];
// How the library can be made to look, and the panels of the home page by name.
const lookChoices = {
  theme: ['dark', 'light'],
  accent: ['violet', 'blue', 'teal', 'green', 'amber', 'rose'],
  size: ['small', 'normal', 'large', 'larger'],
  // A whole look over the light or dark theme, or one that follows the device by day and
  // by night; the type of the headlines; and how closely things are set (look.js).
  palette: ['none', 'paper', 'sepia', 'forest', 'midnight', 'auto'],
  heads: ['serif', 'sans', 'typed'],
  density: ['comfortable', 'compact'],
};
const homePanelNames = {
  review: 'Year in review (December and January)',
  pick: 'Today’s pick',
  collections: 'Your collections',
  next: 'What next?',
  tonight: 'Tonight',
  dinner: 'Dinner and shopping',
  goal: 'Reading goal',
  due: 'Due back',
  reading: 'Reading now',
  list: 'Your list',
  picked: 'Picked for you',
  reviews: 'Family reviews',
  series: 'Nearly complete',
  pins: 'What you pinned',
  shelves: 'Your shelves',
  week: 'This week in the library',
  strip: 'New on the shelves',
};
const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const $ = (s) => document.querySelector(s);
const sourceId = (r) => 'source-row-' + r._source_row;
const binding = (r) =>
  ['Hardcover', 'Paperback', 'Spiral-bound'].includes(r.Format) ? r.Format : 'Unknown';
// What boot.js found saved on this device, when it ran (it does not in the tests).
const deviceCatalog = typeof storedCatalog === 'undefined' ? null : storedCatalog;
// The fingerprint of the catalog file this device holds, when it came from the repository.
const catalogSha = deviceCatalog?.sha || null;
let state = {
  version: 1,
  records: structuredClone(HANDOFF.records),
  history: [],
  catalogRevision: HANDOFF.revision,
  ...(catalogSha ? { catalogSha } : {}),
};
let storageError = false;
// What was last handed to the vault, to tell whether an undo still applies.
let lastSaved = null;
/** Saves the library on this device, sealed. The save follows a moment behind the edit. */
function persist(text) {
  lastSaved = text;
  deviceVault.saveState(text).catch(() => {
    $('#storage-status').textContent =
      'Changes could not be saved on this device. Download a backup now, then reload the page.';
    $('#storage-status').hidden = false;
    if (!persist.warned) alert($('#storage-status').textContent);
    persist.warned = true;
  });
}
// Small settings kept on this device only: the last collection, the last reader, ISBNs to look up.
const devicePref = (name) => deviceVault.prefs[name];
function setDevicePref(name, value) {
  deviceVault.prefs[name] = value;
  deviceVault.savePrefs().catch(() => {});
}
try {
  const raw = deviceVault.stateText;
  lastSaved = raw;
  if (raw) {
    const parsed = JSON.parse(raw);
    validateBackup(parsed);
    state = parsed;
    // With no catalog on this device, saved records are shown as they are. They are
    // brought up to date once a catalog is loaded.
    const newDate = parsed.catalogRevision !== HANDOFF.revision;
    // The same date with different contents is a corrected catalog.
    const newContents =
      !newDate && !!catalogSha && !!parsed.catalogSha && parsed.catalogSha !== catalogSha;
    if (HANDOFF.revision && (newDate || newContents)) {
      deviceVault.keepBefore(HANDOFF.revision, raw).catch(() => {});
      // The catalog these copies were based on, if this device kept it. It tells the
      // reader's own edits apart from values the older catalog supplied.
      const earlier = deviceCatalog?.previous;
      const based =
        earlier &&
        (parsed.catalogSha
          ? earlier.sha === parsed.catalogSha
          : earlier.revision === parsed.catalogRevision);
      const upgraded = migrateHandoff(parsed, based ? earlier.records : null, true);
      if (catalogSha) upgraded.catalogSha = catalogSha;
      else delete upgraded.catalogSha;
      persist(JSON.stringify(upgraded));
      state = upgraded;
    } else if (HANDOFF.revision && catalogSha && parsed.catalogSha !== catalogSha) {
      // The first time this device learns its catalog's fingerprint: note it.
      state = { ...parsed, catalogSha };
      persist(JSON.stringify(state));
    }
  }
} catch (e) {
  storageError = true;
  $('#storage-status').textContent =
    'Saved browser data could not be loaded. Available catalog shown; saving is disabled to protect your existing data. Export it or use another browser.';
  $('#storage-status').hidden = false;
}
// A sealed device is opened by signing in before the app starts (boot.js), so the
// library is already open here. A device not yet sealed stays behind the sign-in screen
// until GitHub accepts the password. If the saved data could not be read, the library
// opens at once so that what is left can be exported.
let appLocked = !storageError && deviceVault.status !== 'open';
// Saved records can carry fields that only a loaded catalog would otherwise supply.
for (const r of state.records)
  if (!r.collectionId)
    for (const k of Object.keys(r.data))
      if (k !== '_source_row' && !fields.includes(k)) fields.push(k);
function validateBackup(x) {
  if (x.version !== 1 || !Array.isArray(x.records) || !Array.isArray(x.history))
    throw Error('Expected a version 1 library backup.');
  for (const h of x.history) {
    if (!h || typeof h !== 'object') throw Error('Invalid history entry.');
    if (
      h.action === 'family activity' &&
      (!validLoanDate(h.date) || ['people', 'note', 'photo'].some((k) => typeof h[k] !== 'string'))
    )
      throw Error('Invalid activity.');
    // A puzzle put on the table (puzzle-log.js), and a recipe cooked (kitchen.js).
    if (
      h.action === 'puzzle started' &&
      (!validLoanDate(h.date) || typeof h.people !== 'string' || typeof h.at !== 'string')
    )
      throw Error('Invalid puzzle start.');
    if (
      h.action === 'cooked' &&
      (typeof h.id !== 'string' || typeof h.at !== 'string' || !Number.isFinite(Date.parse(h.at)))
    )
      throw Error('Invalid cooking.');
    if (
      h.action === 'shelf check' &&
      (typeof h.at !== 'string' ||
        typeof h.location !== 'string' ||
        ['present', 'loaned', 'missing'].some(
          (k) => !Array.isArray(h[k]) || h[k].some((id) => typeof id !== 'string'),
        ))
    )
      throw Error('Invalid shelf check.');
  }
  validateWishes(x.wishes);
  validateShelves(x.shelves);
  validateBookmarks(x.bookmarks);
  validateLists(x.lists, x.listItems);
  validateGoals(x.goals);
  validateProfiles(x.profiles);
  validateLayouts(x.layouts);
  validateLocks(x.locks);
  validateKitchen(x.shopping, x.meals);
  validateCatalogs(x);
  const seen = new Set();
  for (const r of x.records) {
    if (
      typeof r.id !== 'string' ||
      !r.id ||
      seen.has(r.id) ||
      !r.data ||
      typeof r.data !== 'object' ||
      Array.isArray(r.data) ||
      typeof r.deleted !== 'boolean'
    )
      throw Error('Invalid or duplicate copy ID.');
    if (
      r.readers !== undefined &&
      (!Array.isArray(r.readers) ||
        r.readers.some(
          (n) =>
            !n ||
            typeof n.name !== 'string' ||
            typeof n.note !== 'string' ||
            !['', 'Unread', 'Want to read', 'Reading', 'Finished'].includes(n.status) ||
            // A reader may also rate a copy, one to five stars.
            (n.rating !== undefined &&
              (!Number.isInteger(n.rating) || n.rating < 1 || n.rating > 5)) ||
            // Write what they thought of it at more length (reviews.js).
            (n.review !== undefined &&
              (typeof n.review !== 'string' || !n.review.trim() || n.review.length > 4000)) ||
            // With the day it was written, and whether it gives the story away.
            (n.reviewed !== undefined && !validLoanDate(n.reviewed)) ||
            (n.spoiler !== undefined && n.spoiler !== true) ||
            // And say the year, or the day, they finished it.
            (n.finished !== undefined &&
              !(
                typeof n.finished === 'string' &&
                (/^\d{4}$/.test(n.finished) || validLoanDate(n.finished))
              )),
        ))
    )
      throw Error('Invalid reader notes.');
    if (
      r.loan != null &&
      (typeof r.loan.borrower !== 'string' ||
        !r.loan.borrower.trim() ||
        !validLoanDate(r.loan.date) ||
        (r.loan.due !== undefined && !validLoanDate(r.loan.due)))
    )
      throw Error('Invalid loan.');
    seen.add(r.id);
    for (const [k, v] of Object.entries(r.data)) {
      if (v !== null && !['string', 'number', 'boolean'].includes(typeof v))
        throw Error('Invalid field value: ' + k);
    }
    // Checked against the catalog, so only when this device has one.
    if (
      original.length &&
      r.id.startsWith('source-row-') &&
      (!original.some((b) => sourceId(b) === r.id) || sourceId(r.data) !== r.id)
    )
      throw Error('Source row identity does not match.');
  }
  return x;
}
// The last change that offered an undo: { label, before, after }, both whole states.
let undoChange = null;
/** The parts of the library an undo puts back. The history and the sync bookkeeping stay. */
const undoParts = ['records', 'wishes', 'collections', 'shelves', 'layouts', 'shopping', 'meals'];
/**
 * Takes back the last change that offered an undo. It still applies after the change has
 * been shared, as long as nothing else has changed the library since.
 */
function undoLast(change = undoChange, quiet = false) {
  if (!change) return;
  undoChange = null;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if (undoParts.some((part) => !same(state[part], change.after[part]))) {
    if (typeof toast === 'function')
      toast('That can no longer be undone: the library has changed since.');
    return;
  }
  const next = { ...state };
  for (const part of undoParts)
    if (change.before[part] === undefined) delete next[part];
    else next[part] = change.before[part];
  next.history = [
    ...state.history,
    { action: 'undo', at: new Date().toISOString(), label: change.label },
  ];
  if (commit(next)) {
    options();
    render();
    $('#loan-notice').textContent = '';
    // A page that shows the change going back itself asks for no message.
    if (!quiet && typeof toast === 'function') toast('Undone.');
  }
}
/**
 * Marks the history entries a change adds with this device's name, when it has one
 * (see activity.js), so the family can see where a change was made.
 */
function signHistory(next) {
  const name = devicePref('deviceName');
  if (!name) return;
  for (let i = state.history.length; i < next.history.length; i++) {
    const entry = next.history[i];
    if (entry && typeof entry === 'object' && !entry.by) entry.by = name;
  }
}
/**
 * Saves a new state of the library.
 * `undoLabel` names the change ("return of 2 copies") and offers to undo it; `message`
 * replaces the words shown with that offer. `foreign` marks a state put together from
 * another device's changes or from a backup: its history is not this device's to sign,
 * and it leaves a pending undo alone.
 */
function commit(next, undoLabel, message, foreign = false) {
  if (storageError) {
    alert('Saving is disabled because the previous browser data could not be loaded.');
    return false;
  }
  // A kid's device saves only what is its reader's own (parent-code.js). What arrives from
  // other devices was allowed where it was made.
  if (!foreign && typeof kidRefuses === 'function' && !deviceIsParent()) {
    const why = kidRefuses(state, next);
    if (why) {
      askParent(why);
      return false;
    }
  }
  // Something wished for that has just been added is ticked off the wish list (wish-hand.js).
  const ticked = !foreign && typeof tickWishes === 'function' ? tickWishes(state, next) : [];
  try {
    if (!foreign) signHistory(next);
    // A standard collection that has just been used is written down (collections-model.js).
    keepStandardSets(next);
    const saved = JSON.stringify(next);
    const change = undoLabel ? { label: undoLabel, before: state, after: next } : null;
    if (!foreign) undoChange = change;
    state = next;
    persist(saved);
    // Lets the sync code show that there is something new to share (family-sync.js).
    if (typeof syncStateChanged === 'function') syncStateChanged();
    if (undoLabel && typeof toast === 'function')
      toast(message || 'Saved: ' + undoLabel + '.', {
        action: 'Undo',
        // The offer is for this change, even if another one has been saved since.
        onAction: () => undoLast(change),
        timeout: 10000,
      });
    if (ticked.length && typeof toast === 'function')
      toast(
        'Off the wish list: ' +
          ticked.slice(0, 3).join(', ') +
          (ticked.length > 3 ? ' and ' + (ticked.length - 3) + ' more' : '') +
          '.',
      );
    return true;
  } catch (e) {
    alert(
      'Could not save changes. Your previous data is unchanged. Export a backup and check browser storage.',
    );
    return false;
  }
}
let view = 'catalog',
  page = 0,
  editing = null,
  pendingImport = null;
const lendable = () => state.records.filter((r) => !r.deleted && !r.historicalOnly);
const active = () => lendable().filter((r) => !r.collectionId);
function contained(b) {
  const source = original.find((r) => r._source_row === b._source_row) || b;
  if (!/reader.s digest/i.test(source.Title ?? '')) return [];
  const m = String(source.Title).match(/(\d{4}) Vol\. (\d+)/);
  return m
    ? (audits['Readers Digest Verified'] || []).filter(
        (a) =>
          String(a.Year) === m[1] && String(a.Volume) === m[2] && a.Shelf === source['Shelf Code'],
      )
    : [];
}
function near(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    // Two neighbouring letters the wrong way round: "Tolkein" for "Tolkien".
    let at = 0;
    while (at < a.length && a[at] === b[at]) at++;
    if (
      at < a.length - 1 &&
      a[at] === b[at + 1] &&
      a[at + 1] === b[at] &&
      a.slice(at + 2) === b.slice(at + 2)
    )
      return true;
  }
  let i = 0,
    j = 0,
    e = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else {
      if (++e > 1) return false;
      if (a.length >= b.length) i++;
      if (b.length >= a.length) j++;
    }
  }
  return e + (i < a.length || j < b.length ? 1 : 0) <= 1;
}
// What a copy can be found by, worked out once per copy: its text, and that text's words.
// A copy that is edited gets a new set of fields, so nothing here goes stale.
const searchable = new WeakMap();
function matches(b, q) {
  let found = searchable.get(b);
  if (!found) {
    const text = norm(
      Object.values(b).join(' ') +
        ' ' +
        contained(b)
          .map((a) => a['Contained works'])
          .join(' '),
    );
    found = { text, words: null };
    searchable.set(b, found);
  }
  return norm(q)
    .trim()
    .split(/\s+/)
    .every(
      (token) =>
        found.text.includes(token) ||
        (token.length >= 5 &&
          (found.words ||= found.text.split(/[^\p{L}\p{N}]+/u)).some((w) => near(w, token))),
    );
}
/**
 * Whether every word typed is in a name or a line of text, or within a slip of the finger
 * of one of its words. The same forgiveness matches() gives a book's own fields.
 */
function nameMatches(text, typed) {
  const found = norm(text);
  let words = null;
  return norm(typed)
    .trim()
    .split(/\s+/)
    .every(
      (token) =>
        found.includes(token) ||
        (token.length >= 5 &&
          (words ||= found.split(/[^\p{L}\p{N}]+/u)).some((w) => near(w, token))),
    );
}
// ---- Narrowing the collection --------------------------------------------------
// A query is how the collection is narrowed: { search, quality, sort, fields }, where
// `fields` maps a filter's field to the value chosen for it. The page's search box and
// menus hold the current one; a saved shelf (smart-shelves.js) is a query with a name.
/** The value a filter compares for one copy. */
const filterValue = (b, field) =>
  field === 'Format' ? binding(b) : String(b[field] ?? '') || 'Unspecified';
/** The "Show only" choices: each tests one copy. `context` comes from queryContext(). */
const qualityTests = {
  unknown: (r) => !r.data.Author || binding(r.data) === 'Unknown',
  uncertain: (r) =>
    /unverified|uncertain|verify|unknown|provisional/i.test(
      String(r.data.Notes) + ' ' + String(r.data['Edition / Cover']),
    ),
  missing: (r) => /missing/i.test(r.data.Notes ?? ''),
  onloan: (r) => !!r.loan,
  longloan: (r, context) => !!r.loan && daysBetween(r.loan.date, context.today) > 30,
  overdue: (r, context) => daysOverdue(r.loan, context.today) > 0,
  // A date still in the future (a mistyped one, or a clock set wrong) is not "recent".
  recent: (r, context) => {
    const age = context.added.has(r.id) ? daysBetween(context.added.get(r.id), context.today) : -1;
    return age >= 0 && age <= 30;
  },
  noisbn: (r) => !String(r.data.ISBN ?? '').trim(),
  nophoto: (r) =>
    typeof photoUrls !== 'undefined' && !photoTypes.some((t) => photoUrls.has(photoKey(r.id, t))),
  bookmarked: (r, context) => !!context.bookmarks?.has(r.id),
  toprated: (r) => copyRating(r).average >= 4,
};
/** Whose bookmarks this device shows: its reader's, or the family's when it has none. */
const bookmarkReader = () => norm(devicePref('reader') || '').trim();
/** The IDs of the copies a reader has bookmarked. '' stands for the family's own list. */
function bookmarkedIds(reader = bookmarkReader()) {
  return new Set((state.bookmarks || []).filter((b) => b.reader === reader).map((b) => b.copy));
}
/** Today as YYYY-MM-DD, in this device's own time zone. */
function localDay(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}
/**
 * The day each copy was added, by copy ID. A copy added through the app has the day in
 * its history. A copy the catalog lists as an acquisition carries its own date. The
 * catalog's original copies have no day of their own, so they are never "recent".
 */
function addedDates() {
  const added = new Map();
  for (const r of state.records) {
    const day = String(r.data['Date Added'] ?? '').slice(0, 10);
    if (!r.id.startsWith('source-row-') && validLoanDate(day)) added.set(r.id, day);
  }
  for (const h of state.history)
    if (
      h &&
      ['add', 'batch barcode add', 'CSV import'].includes(h.action) &&
      typeof h.id === 'string' &&
      typeof h.at === 'string' &&
      Number.isFinite(Date.parse(h.at))
    )
      added.set(h.id, localDay(new Date(h.at)));
  return added;
}
/** What the "Show only" tests need to know besides the copy itself. */
function queryContext() {
  return { today: localDay(), added: addedDates(), bookmarks: bookmarkedIds() };
}
// The ways to sort, the usual one first. A shelf saved with an order that is no longer
// offered (the original shelf order) is shown in the usual one.
const sortOrders = ['shelf', 'title', 'author', 'rating'];
const sortOf = (name) => (sortOrders.includes(name) ? name : sortOrders[0]);
/** Puts copies in one of those orders. A copy with nothing recorded there comes last. */
function sortCopies(records, sort) {
  if (sort === 'rating')
    // The best rated first; a copy nobody has rated comes after every one that has been.
    return records.sort(
      (a, b) =>
        copyRating(b).average - copyRating(a).average || copyRating(b).count - copyRating(a).count,
    );
  const by = (a, b, field) => {
    const x = String(a.data[field] ?? '').trim(),
      y = String(b.data[field] ?? '').trim();
    return Number(!x) - Number(!y) || x.localeCompare(y, undefined, { numeric: true });
  };
  // Within one shelf the copies keep the order they were recorded in, which is how they stand.
  if (sort === 'shelf')
    return records.sort((a, b) => by(a, b, 'Shelf Code') || by(a, b, 'Shelf Area'));
  return records.sort((a, b) => by(a, b, sort === 'title' ? 'Title' : 'Author'));
}
/** How the collection is being narrowed right now, read from the page. */
function currentQuery() {
  const fields = {};
  for (const s of $('#filters').querySelectorAll('select'))
    if (s.value) fields[s.dataset.field] = s.value;
  return {
    search: $('#search').value || '',
    quality: $('#quality').value || '',
    sort: sortOf($('#sort').value),
    fields,
  };
}
/** Sets the search box and every menu from a query, and draws the result. */
function applyQuery(query) {
  $('#search').value = query.search || '';
  $('#quality').value = query.quality || '';
  $('#sort').value = sortOf(query.sort);
  for (const s of $('#filters').querySelectorAll('select'))
    s.value = query.fields?.[s.dataset.field] || '';
  page = 0;
  render();
}
/**
 * Whether a copy passes a query. `except` leaves one part of the query out ('search',
 * 'quality' or a field's name), which is how a menu counts what each of its own choices
 * would show.
 */
function recordPasses(r, query, context, except) {
  if (except !== 'search' && query.search && !matches(r.data, query.search)) return false;
  for (const [field, value] of Object.entries(query.fields || {}))
    if (field !== except && filterValue(r.data, field) !== value) return false;
  const test = except !== 'quality' && qualityTests[query.quality];
  return !test || test(r, context);
}
const filterFields = [
  'Format',
  'Genre',
  'Series',
  'Owned By',
  'Read Status',
  'Shelf Area',
  'Shelf Code',
  'Shelf Look',
];
function options() {
  const root = $('#filters');
  const values = Object.fromEntries(
    [...root.querySelectorAll('select')].map((e) => [e.dataset.field, e.value]),
  );
  const order =
    typeof filterLayout === 'function' ? filterLayout().map((x) => x.name) : filterFields;
  root.innerHTML = order
    .map((f, i) => {
      const vals = [...new Set(active().map((r) => filterValue(r.data, f)))].sort();
      return `<label>${esc(f)}<select data-field="${esc(f)}"><option value="">All</option>${vals.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('')}</select></label>`;
    })
    .join('');
  root.querySelectorAll('select').forEach((s) => {
    s.value = values[s.dataset.field] || '';
    s.onchange = () => {
      page = 0;
      render();
    };
  });
}
function render() {
  // The look is this device's reader's own (look.js); it may have changed with the reader.
  if (typeof applyLook === 'function') applyLook();
  // And so are the bottom bar, the Collection's view and its filters (views.js).
  if (typeof drawTabbar === 'function') {
    drawTabbar();
    drawViewSwitch();
  }
  // Whose device this is, in the header (faces.js).
  if (typeof drawReaderChip === 'function') drawReaderChip();
  // And whether it is a parent's or a kid's (parent-code.js).
  if (typeof drawDeviceRole === 'function') drawDeviceRole();
  // What the last syncs did, on Backups & sharing (sync-panel.js).
  if (view === 'backup' && typeof drawSyncReport === 'function') drawSyncReport();
  if (view === 'backup' && typeof drawSpace === 'function') {
    drawSpace();
    spaceLook();
  }
  // Cards are only being selected on the pages that have them (select.js).
  if (typeof selecting !== 'undefined' && selecting && view !== 'catalog' && view !== 'pretty') {
    selecting = false;
    selection.clear();
  }
  if (typeof renderCollections === 'function') renderCollections();
  if (view === 'loans') drawLoans();
  if (view === 'history' && typeof drawArchive === 'function') drawArchive();
  // Backups, the password's last day and the check-up (keeping.js).
  if (view === 'backup' && typeof drawKeeping === 'function') drawKeeping();
  if (view === 'checkup' && typeof drawCheckup === 'function') drawCheckup();
  if (view === 'wishes' && typeof drawWishPage === 'function') drawWishPage();
  if (view === 'explore' && typeof drawExplore === 'function') drawExplore();
  if (view === 'join' && typeof drawJoin === 'function') drawJoin();
  if (view === 'store' && typeof drawIsbnHint === 'function') drawIsbnHint();
  if (view === 'store' && typeof drawCoverHint === 'function') drawCoverHint();
  if (view === 'reading') {
    drawProfile();
    if (typeof activityMenus === 'function') {
      activityMenus();
      if (!$('#custom-activity').hidden) pickActivity();
    }
  }
  if (view === 'store' && ($('#store-title').value || $('#store-isbn').value))
    showBookstoreResults();
  renderHandoff();
  const records = active();
  if (typeof drawLoanHint === 'function') drawLoanHint();
  if (typeof drawSettingsHints === 'function') drawSettingsHints();
  const query = currentQuery(),
    context = queryContext();
  // The Bookcases page shows one shelf area at a time; everything below narrows this pool.
  const shownArea = typeof bookcaseArea === 'string' ? bookcaseArea : 'Pretty Side',
    perPage = typeof collectionPageSize === 'function' ? collectionPageSize() : 24;
  const pool =
    view === 'pretty' ? records.filter((r) => r.data['Shelf Area'] === shownArea) : records;
  let result = pool.filter((r) => recordPasses(r, query, context));
  // The menus say how many copies each choice would show, and saved shelves their totals.
  if (typeof drawFilterCounts === 'function') drawFilterCounts(pool, query, context);
  if (typeof drawShelfChips === 'function') drawShelfChips(pool, query, context);
  sortCopies(result, query.sort);
  page = Math.min(page, Math.max(0, Math.ceil(result.length / perPage) - 1));
  $('#count').textContent =
    `${result.length} physical ${result.length === 1 ? 'copy' : 'copies'}${view === 'pretty' ? ' in ' + shownArea : ''}`;
  // The cards are drawn by cards.js, which loads after this file.
  const info = typeof cardInfo === 'function' ? cardInfo(context) : null;
  // Every copy the books' search and filters show, for "Select all".
  if (info && !$('#catalog').hidden) shownIds = result.map((r) => r.id);
  const narrowed = query.search.trim() || query.quality || Object.keys(query.fields).length;
  // The Collection is one long list, drawn a screenful further each time its end comes
  // near (endless.js); without that script it is turned by pages (views.js).
  const endless = typeof drawShelfScroll === 'function',
    slid = endless ? cardsBefore() : null;
  $('#cards').innerHTML =
    (info
      ? result
          .slice(endless ? 0 : page * perPage, page * perPage + perPage)
          .map((r) => bookCard(r, info))
          .join('')
      : '') ||
    '<div class="empty"><p>No matching copies. Try fewer filters or a different search.</p>' +
      (narrowed
        ? '<button type="button" class="row-action" data-clear>Clear the filters</button>'
        : '') +
      '</div>';
  if (endless) {
    drawShelfScroll(result, perPage, query.sort, info);
    cardsAfter(slid);
  } else if (typeof drawPager === 'function') drawPager(result, perPage, query.sort);
  if (typeof drawFilterBar === 'function') drawFilterBar();
  if (view === 'home' && typeof drawToday === 'function') drawToday();
  if (view === 'activity' && typeof drawActivity === 'function') drawActivity();
  if (view === 'bookmarks' && typeof drawBookmarks === 'function') drawBookmarks();
  if (view === 'series' && typeof drawSeriesPage === 'function') drawSeriesPage();
  if (view === 'review' && typeof drawReview === 'function') drawReview();
  if (view === 'tidy' && typeof drawTidy === 'function') drawTidy();
  if (view === 'profile' && typeof drawLook === 'function') {
    drawGoalForm();
    drawLook();
    if (typeof drawBarChooser === 'function') drawBarChooser();
    if (typeof drawFacePicker === 'function') drawFacePicker();
    if (typeof drawOwnLine === 'function') drawOwnLine();
  }
  if (typeof drawSelection === 'function') drawSelection();
  // Copies another device has just changed are pointed out wherever they are shown.
  if (typeof flashChanged === 'function') flashChanged();
}
function dl(obj) {
  return (
    '<dl>' +
    Object.entries(obj)
      .map(
        ([k, v]) =>
          `<dt>${esc(k)}</dt><dd>${v === null || v === '' ? '<em>Unknown / not recorded</em>' : esc(v)}</dd>`,
      )
      .join('') +
    '</dl>'
  );
}
function related(b) {
  return Object.entries(audits).flatMap(([section, rows]) =>
    rows
      .filter((a) => ['Book row', 'Books row'].some((k) => a[k] === b._source_row))
      .map((a) => ({ section, ...a })),
  );
}
/** Opens a copy's own page. The page itself is drawn by copy-page.js. */
function detail(id) {
  const r = state.records.find((x) => x.id === id);
  if (!r || typeof drawCopyPage !== 'function') return;
  drawCopyPage(r);
  // The search starts with the copies this device opened last (finder.js).
  if (typeof noteOpened === 'function') noteOpened(id);
  if (!$('#detail').open) $('#detail').showModal();
}
function edit(id = null, prefill = {}, continuing = false) {
  editing = id;
  const r = id ? state.records.find((x) => x.id === id).data : prefill;
  $('#editor-title').textContent = id ? 'Edit this physical copy' : 'Add a separate physical copy';
  // The few fields that matter first, the rest behind "More details" (adding.js).
  $('#edit-fields').innerHTML =
    typeof editFieldsMarkup === 'function'
      ? editFieldsMarkup(r, !id)
      : fields
          .map((f) => `<label>${esc(f)}<input name="${esc(f)}" value="${esc(r[f])}"></label>`)
          .join('');
  if (!continuing)
    setupStack(
      'book',
      fields.map((id) => ({ id, label: id, type: 'text' })),
      !!id,
    );
  // The next copy usually goes on the same shelf, so that much is kept unless unticked.
  if (!id && !continuing)
    for (const box of $('#book-keep').querySelectorAll('input'))
      if (['Shelf Code', 'Shelf Area'].includes(box.value)) box.checked = true;
  $('#book-stack-status').textContent = continuing ? 'Copy saved. Ready for the next book.' : '';
  if (typeof drawAddHints === 'function') drawAddHints();
  if (!$('#editor').open) $('#editor').showModal();
}
$('#edit-form').onsubmit = (e) => {
  e.preventDefault();
  const next = structuredClone(state);
  let r = next.records.find((x) => x.id === editing);
  const before = r ? structuredClone(r.data) : null;
  const data = before ? structuredClone(before) : {};
  for (const f of fields) {
    const v = e.target.elements.namedItem(f).value;
    if (v !== String(data[f] ?? '')) data[f] = v === '' ? null : v;
    else if (!before) data[f] = v || null;
  }
  if (!String(data.Title ?? '').trim()) {
    alert('Enter a title.');
    return;
  }
  if (!r) {
    r = { id: 'copy-' + crypto.randomUUID(), data, deleted: false };
    next.records.push(r);
  } else r.data = data;
  next.history.push({
    id: r.id,
    at: new Date().toISOString(),
    action: before ? 'edit' : 'add',
    before,
    after: structuredClone(data),
  });
  if (commit(next)) {
    options();
    render();
    if (typeof toast === 'function') toast(before ? 'Copy saved.' : 'Copy added.');
    if (!before && e.submitter?.id === 'book-another') {
      edit(null, stackValues('book', data), true);
      e.target.elements.namedItem('Title').focus();
    } else {
      $('#editor').close();
      detail(r.id);
    }
  }
};
function renderHistory() {
  let selected = $('#audit-section').value;
  let rows = audits[selected] || [];
  if ($('#unresolved').checked) {
    selected = 'Identification Queue';
    rows = (audits[selected] || []).filter((r) => r.Status === 'Needs photo');
  }
  const q = norm($('#audit-search').value);
  rows = rows.filter((r) => norm(Object.values(r).join(' ')).includes(q));
  $('#audit-results').innerHTML =
    `<p>${rows.length} reference entries · ${esc(selected)}. Historical source status, not a new verification judgment.</p>` +
    rows
      .map(
        (r) =>
          `<details class="history-row"><summary>${esc(r.Title || r['Visible item'] || r['Old entry / issue'] || r['Catalog entry / issue'] || r['Title / issue'] || r['Catalog title'] || r['Contained works'] || 'Source row ' + r._source_row)} ${r.Status ? ' · ' + esc(r.Status) : ''}</summary>${dl(r)}</details>`,
      )
      .join('');
}
function download(name, contents, type) {
  const u = URL.createObjectURL(new Blob([contents], { type }));
  const a = document.createElement('a');
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}

$('#csv').onclick = () =>
  download('anderson-library-current.csv', catalogCSV(), 'text/csv;charset=utf-8');

function mergedBackup() {
  const next = structuredClone(state);
  for (const incoming of pendingImport.records) {
    const index = next.records.findIndex((r) => r.id === incoming.id);
    const before = index < 0 ? null : next.records[index];
    if (before?.loan && !Object.hasOwn(incoming, 'loan')) incoming.loan = before.loan;
    if (JSON.stringify(before) !== JSON.stringify(incoming)) {
      next.history.push({
        id: incoming.id,
        at: new Date().toISOString(),
        action: 'import',
        before,
        after: incoming,
      });
      if (index < 0) next.records.push(incoming);
      else next.records[index] = incoming;
    }
  }
  next.collections = mergeImportedWishes(next.collections, pendingImport.collections);
  next.wishes = mergeImportedWishes(next.wishes, pendingImport.wishes);
  // A restored backup never changes the parent code: the one in force stays.
  for (const part of sharedParts)
    if (part !== 'locks' && (next[part] || pendingImport[part]))
      next[part] = mergeImportedWishes(next[part], pendingImport[part]);
  for (const h of pendingImport.history) {
    if (!next.history.some((old) => JSON.stringify(old) === JSON.stringify(h)))
      next.history.push(h);
  }
  return next;
}
document
  .querySelectorAll('dialog .close')
  .forEach((b) => (b.onclick = () => b.closest('dialog').close()));
$('#search').oninput = () => {
  page = 0;
  render();
};
$('#sort').onchange = () => {
  page = 0;
  render();
};
$('#quality').onchange = () => {
  page = 0;
  render();
};
$('#clear').onclick = () => applyQuery({ sort: $('#sort').value });
$('#add').onclick = () => edit();
$('#audit-section').innerHTML = Object.keys(audits)
  .map((k) => `<option>${esc(k)}</option>`)
  .join('');
$('#audit-section').onchange = renderHistory;
$('#audit-search').oninput = renderHistory;
$('#unresolved').onchange = renderHistory;
// The original files are private too. They are linked in the family's private
// repository on GitHub, which opens only for people invited to it.
function renderPrivateFiles() {
  const repo = /^[a-z0-9-]+\/[a-z0-9_.-]+$/i.test(state.syncRepo || '') ? state.syncRepo : '';
  const link = (path, label) =>
    repo
      ? `<a target="_blank" rel="noopener" href="https://github.com/${repo}/blob/HEAD/${path}">${esc(label)}</a>`
      : `<span>${esc(label)}</span>`;
  $('#private-files-note').textContent = !HANDOFF.revision
    ? 'No catalog is loaded on this device.'
    : repo
      ? 'These open in the private repository ' + repo + ', for people invited to it.'
      : 'These are kept in the family\u2019s private repository. Connect on Backups & sharing to link them here.';
  $('#handoff-files').innerHTML = HANDOFF.revision
    ? link('handoff-source.zip', 'Unchanged ' + HANDOFF.revision + ' handoff') +
      link('reconciliation.json', 'Complete reconciliation and shelf map')
    : '';
  $('#files').innerHTML = LIBRARY_DATA.files
    .map((f) => link('source/' + encodeURIComponent(f), f))
    .join('');
}
renderPrivateFiles();
$('#catalog-missing').hidden = !!HANDOFF.revision || state.records.length > 0;
options();
render();
renderHistory();
function validLoanDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
// A loan may carry the date the copy is due back: { borrower, date, due }.
/** Whole days from one YYYY-MM-DD date to another. */
function daysBetween(from, to) {
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000);
}
/** How many days past its due date a loan is; 0 when it is not overdue or has no due date. */
function daysOverdue(loan, today) {
  return loan?.due && loan.due < today ? daysBetween(loan.due, today) : 0;
}
/** Overdue loans first (longest overdue leading), then by due date, then by how long they have been out. */
function loanOrder(today) {
  return (a, b) =>
    daysOverdue(b.loan, today) - daysOverdue(a.loan, today) ||
    (a.loan.due || '9999').localeCompare(b.loan.due || '9999') ||
    a.loan.date.localeCompare(b.loan.date);
}
/** "Lent 3 days ago · due 2026-12-14", with the overdue count when it applies. */
function loanTiming(loan, today) {
  const out = daysBetween(loan.date, today);
  const late = daysOverdue(loan, today);
  return (
    (out <= 0 ? 'Lent today' : 'Out ' + out + (out === 1 ? ' day' : ' days')) +
    (late
      ? ' · overdue by ' + late + (late === 1 ? ' day' : ' days')
      : loan.due
        ? ' · due ' + loan.due
        : '')
  );
}
function validateWishes(items) {
  if (items === undefined) return;
  if (!Array.isArray(items)) throw Error('Invalid wish list.');
  const ids = new Set();
  for (const item of items) {
    if (
      !item ||
      !['id', 'title', 'author', 'edition', 'reason'].every((k) => typeof item[k] === 'string') ||
      (item.isbn !== undefined && typeof item.isbn !== 'string') ||
      // Who wants it, and whether it is at the top of the list.
      (item.wanter !== undefined && typeof item.wanter !== 'string') ||
      (item.top !== undefined && typeof item.top !== 'boolean') ||
      !item.title.trim() ||
      !item.id ||
      ids.has(item.id) ||
      typeof item.found !== 'boolean'
    )
      throw Error('Invalid wish list entry.');
    ids.add(item.id);
  }
}
/** Saved shelves: each a named query (see "Narrowing the collection" above). */
function validateShelves(items) {
  if (items === undefined) return;
  if (!Array.isArray(items)) throw Error('Invalid saved shelves.');
  const ids = new Set();
  for (const item of items) {
    const q = item?.query;
    if (
      !item ||
      typeof item.id !== 'string' ||
      !item.id ||
      ids.has(item.id) ||
      typeof item.name !== 'string' ||
      !item.name.trim() ||
      !q ||
      typeof q !== 'object' ||
      ['search', 'quality', 'sort'].some((k) => typeof q[k] !== 'string') ||
      !q.fields ||
      typeof q.fields !== 'object' ||
      Array.isArray(q.fields) ||
      Object.values(q.fields).some((v) => typeof v !== 'string')
    )
      throw Error('Invalid saved shelf.');
    ids.add(item.id);
  }
}
/**
 * Bookmarks: each says which copy, and whose bookmark it is. `reader` is a reader's name
 * as readerKey() writes it, or '' for the family's own list. Nothing else is kept, so two
 * devices that bookmark the same copy for the same reader agree to the letter.
 */
function validateBookmarks(items) {
  if (items === undefined) return;
  if (!Array.isArray(items)) throw Error('Invalid bookmarks.');
  const ids = new Set();
  for (const item of items) {
    if (
      !item ||
      typeof item.copy !== 'string' ||
      !item.copy ||
      typeof item.reader !== 'string' ||
      item.id !== item.copy + '|' + item.reader ||
      ids.has(item.id)
    )
      throw Error('Invalid bookmark.');
    ids.add(item.id);
  }
}
function uniqueIds(items, what, valid) {
  if (!Array.isArray(items)) throw Error('Invalid ' + what + 's.');
  const ids = new Set();
  for (const item of items) {
    if (!item || typeof item.id !== 'string' || !item.id || ids.has(item.id) || !valid(item))
      throw Error('Invalid ' + what + '.');
    ids.add(item.id);
  }
  return ids;
}
/**
 * Named lists, which the whole family shares: `lists` holds each list's name, and
 * `listItems` says which copies are on which list, one entry per copy and list.
 */
function validateLists(lists, items) {
  const known =
    lists === undefined
      ? new Set()
      : uniqueIds(
          lists,
          'list',
          (l) =>
            typeof l.name === 'string' &&
            !!l.name.trim() &&
            // The order someone put the list in: the copies' ids, each once.
            (l.order === undefined ||
              (Array.isArray(l.order) &&
                l.order.length <= 5000 &&
                l.order.every((id) => typeof id === 'string' && !!id) &&
                new Set(l.order).size === l.order.length)),
        );
  if (items !== undefined)
    uniqueIds(
      items,
      'list entry',
      (i) =>
        typeof i.copy === 'string' &&
        !!i.copy &&
        typeof i.list === 'string' &&
        i.id === i.list + '|' + i.copy &&
        // A few words about why it is on the list.
        (i.note === undefined || (typeof i.note === 'string' && !!i.note && i.note.length <= 200)),
    );
  return known;
}
/**
 * The kitchen's two lists (kitchen.js). `shopping` is what to buy, a line each, with the
 * recipe it is for and whether it is in the basket. `meals` is what is for dinner on which
 * day: a recipe, or a few words for a meal that has none.
 */
function validateKitchen(shopping, meals) {
  if (shopping !== undefined)
    uniqueIds(
      shopping,
      'shopping list line',
      (s) =>
        typeof s.text === 'string' &&
        !!s.text.trim() &&
        s.text.length <= 200 &&
        (s.recipe === undefined || (typeof s.recipe === 'string' && !!s.recipe)) &&
        (s.got === undefined || s.got === true),
    );
  if (meals !== undefined)
    uniqueIds(
      meals,
      'meal',
      (m) =>
        validLoanDate(m.day) &&
        (typeof m.recipe === 'string' && !!m.recipe
          ? m.words === undefined && m.id === m.day + '|' + m.recipe
          : typeof m.words === 'string' &&
            !!m.words.trim() &&
            m.words.length <= 80 &&
            m.recipe === undefined &&
            m.id.startsWith(m.day + '|w|')),
    );
}
/** Reading goals: how many books one reader means to finish in one year. */
function validateGoals(items) {
  if (items !== undefined)
    uniqueIds(
      items,
      'reading goal',
      (g) =>
        typeof g.reader === 'string' &&
        !!g.reader &&
        Number.isInteger(g.year) &&
        // A goal for books, or for another collection, which it then names.
        (g.set === undefined || /^set-[\w-]+$/.test(g.set)) &&
        g.id === g.reader + '|' + g.year + (g.set ? '|' + g.set : '') &&
        Number.isInteger(g.target) &&
        g.target >= 1 &&
        g.target <= 1000,
    );
}
/**
 * How one reader likes the library to look, and which panels their home page shows:
 * { id: 'reader:' + reader, reader, theme, accent, size, hide, order }. `reader` is ''
 * for the devices that belong to nobody in particular.
 */
function validateProfiles(items) {
  const names = (list) =>
    list === undefined || (Array.isArray(list) && list.every((n) => typeof n === 'string'));
  if (items !== undefined)
    uniqueIds(
      items,
      'profile',
      (p) =>
        typeof p.reader === 'string' &&
        p.id === 'reader:' + p.reader &&
        Object.entries(lookChoices).every(
          ([key, choices]) => p[key] === undefined || choices.includes(p[key]),
        ) &&
        names(p.hide) &&
        names(p.order) &&
        // How the Collection is shown, its filters, and the bottom bar (views.js).
        (p.view === undefined || ['cards', 'covers', 'list'].includes(p.view)) &&
        names(p.filterOrder) &&
        names(p.filterHide) &&
        names(p.bar) &&
        // The reader's face: a mark and one of a few colours (faces.js).
        (p.face === undefined || (typeof p.face === 'string' && p.face.length <= 8)) &&
        (p.faceColour === undefined ||
          (Number.isInteger(p.faceColour) && p.faceColour >= 0 && p.faceColour < 8)),
    );
}
/**
 * How a bookcase is laid out (see bookcase.js): how many cubbies across, and which cubby,
 * or an empty space, is in each place.
 */
function validateLayouts(items) {
  if (items !== undefined)
    uniqueIds(
      items,
      'bookcase layout',
      (l) =>
        Number.isInteger(l.columns) &&
        l.columns >= 1 &&
        l.columns <= 12 &&
        Array.isArray(l.cells) &&
        l.cells.length <= 400 &&
        l.cells.every((c) => c === null || (typeof c === 'string' && !!c.trim())) &&
        new Set(l.cells.filter(Boolean)).size === l.cells.filter(Boolean).length &&
        // The cubbies that hold something other than books.
        (l.notBooks === undefined ||
          (Array.isArray(l.notBooks) &&
            l.notBooks.every((c) => typeof c === 'string' && l.cells.includes(c)))),
    );
}
/** A copy's rating: the average of its readers' stars, and how many rated it. */
function copyRating(r) {
  const stars = (r.readers || []).map((n) => n.rating).filter((n) => Number.isInteger(n));
  return {
    count: stars.length,
    average: stars.length ? stars.reduce((sum, n) => sum + n, 0) / stars.length : 0,
  };
}
/**
 * The parent code (parent-code.js): at most one, and never the code itself. What is kept is
 * the code scrambled with a salt, many rounds over, and a key that says which code a device
 * was opened with.
 */
function validateLocks(items) {
  const text = (value, min, max) =>
    typeof value === 'string' && value.length >= min && value.length <= max;
  if (items === undefined) return;
  if (
    !Array.isArray(items) ||
    items.length > 1 ||
    items.some(
      (lock) =>
        !lock ||
        lock.id !== 'parent' ||
        !text(lock.key, 8, 64) ||
        !/^[A-Za-z0-9+/]{22}==$/.test(lock.salt) ||
        !/^[A-Za-z0-9+/]{43}=$/.test(lock.hash) ||
        !Number.isInteger(lock.rounds) ||
        lock.rounds < 100000 ||
        lock.rounds > 10000000 ||
        !text(lock.at, 10, 40),
    )
  )
    throw Error('Invalid parent code.');
}
function mergeImportedWishes(current = [], incoming = []) {
  return [...new Map([...current, ...incoming].map((item) => [item.id, item])).values()];
}
