'use strict';
// "Latest activity": the change history in plain words, newest first, and the
// pointing-out of copies another device has just changed.
//
// The history is the one every device already keeps and shares. Each entry says what
// happened to which copy and when. A device that has been given a name also signs the
// entries it adds (see signHistory in app.js), so the family can tell where a change
// was made.

// Which group each kind of entry is filed under on the page.
const activityGroups = {
  shelving: ['move shelf'],
  loans: ['lend', 'return', 'loan due date'],
  reading: ['reader note', 'reader pick', 'create reader'],
  catalog: [
    'add',
    'edit',
    'archive',
    'import',
    'CSV import',
    'batch barcode add',
    'save scanned ISBN',
    'undo',
  ],
  checks: ['shelf check', 'family activity', 'missing piece', 'found piece'],
};
const locationFields = ['Shelf Area', 'Shelf Code'];
/** Where a set of fields says a book is: "Pretty Side · P12". */
const placeOf = (data) =>
  locationFields
    .map((f) => data?.[f])
    .filter(Boolean)
    .join(' · ') || 'no recorded shelf';
/** The fields that differ between two versions of a copy. */
function changedFields(before, after) {
  return [...new Set([...Object.keys(before || {}), ...Object.keys(after || {})])].filter(
    (f) => JSON.stringify(before?.[f] ?? null) !== JSON.stringify(after?.[f] ?? null),
  );
}
/**
 * One history entry in plain words: { text, group }, or null for an entry that is not
 * shown. `title` is the copy's title as it is now.
 */
function describeChange(h, title = 'a copy', collectionId = '') {
  const t = title || 'a copy';
  const say = (text, group) => ({ text, group });
  switch (h.action) {
    case 'add':
      return say('Added ' + t, 'catalog');
    case 'edit': {
      const changed = changedFields(h.before, h.after);
      const moved = changed.some((f) => locationFields.includes(f));
      const others = changed.filter((f) => !locationFields.includes(f));
      const list =
        others.slice(0, 3).join(', ') +
        (others.length > 3 ? ' and ' + (others.length - 3) + ' more' : '');
      if (moved)
        return say(
          'Moved ' +
            t +
            ' from ' +
            placeOf(h.before) +
            ' to ' +
            placeOf(h.after) +
            (others.length ? ', and edited ' + list : ''),
          'shelving',
        );
      return say('Edited ' + t + (others.length ? ': ' + list : ''), 'catalog');
    }
    case 'archive':
      return say('Archived ' + t, 'catalog');
    case 'lend':
      return say(
        'Lent ' +
          t +
          ' to ' +
          (h.after?.borrower || 'someone') +
          (h.after?.due ? ', due ' + h.after.due : ''),
        'loans',
      );
    case 'return':
      return say(
        t + ' came back' + (h.before?.borrower ? ' from ' + h.before.borrower : ''),
        'loans',
      );
    case 'loan due date':
      return say(
        h.after?.due ? t + ' is now due back ' + h.after.due : 'Due date removed for ' + t,
        'loans',
      );
    case 'reader note': {
      const was = new Map((h.before || []).map((n) => [readerKey(n.name), n]));
      const now = new Map((h.after || []).map((n) => [readerKey(n.name), n]));
      for (const [key, entry] of now) {
        const old = was.get(key);
        if (entry.status && entry.status !== old?.status)
          return say(entry.name + ' marked ' + t + ' as ' + entry.status.toLowerCase(), 'reading');
        if (entry.rating && entry.rating !== old?.rating)
          return say(
            entry.name +
              ' rated ' +
              t +
              ' ' +
              entry.rating +
              (entry.rating === 1 ? ' star' : ' stars'),
            'reading',
          );
        if (entry.note && entry.note !== old?.note)
          return say(entry.name + ' left a note on ' + t, 'reading');
      }
      for (const [key, old] of was)
        if (!now.has(key)) return say(old.name + '’s note on ' + t + ' was cleared', 'reading');
      return say('Reader notes on ' + t + ' were updated', 'reading');
    }
    case 'reader pick':
      return say(
        (h.sender || 'Someone') + ' picked ' + t + ' for ' + (h.reader || 'a reader'),
        'reading',
      );
    case 'create reader':
      return say('New reader: ' + (h.reader || 'unnamed'), 'reading');
    case 'move shelf':
      return say(
        'Moved ' + t + ' from ' + (h.before || 'no recorded shelf') + ' to ' + h.after,
        'shelving',
      );
    case 'shelf check':
      return say(
        'Checked ' +
          h.location +
          ': ' +
          h.present.length +
          ' present, ' +
          h.missing.length +
          ' unconfirmed' +
          (h.loaned.length ? ', ' + h.loaned.length + ' on loan' : ''),
        'checks',
      );
    case 'family activity':
      return say(
        (collectionId === 'set-movies'
          ? 'Watched '
          : collectionId === 'set-puzzles'
            ? 'Finished the puzzle '
            : 'Activity with ') +
          t +
          (h.people ? ' · ' + h.people : ''),
        'checks',
      );
    case 'missing piece':
      return say('A missing piece was noted for ' + t, 'checks');
    case 'found piece':
      return say('A missing piece of ' + t + ' was found', 'checks');
    case 'import':
      return say('Restored ' + t + ' from a backup', 'catalog');
    case 'CSV import':
      return say('Imported ' + t + ' from a spreadsheet', 'catalog');
    case 'batch barcode add':
      return say('Added ' + t + ' by barcode', 'catalog');
    case 'save scanned ISBN':
      return say('Saved the ISBN of ' + t, 'catalog');
    case 'undo':
      return say('Undid: ' + (h.label || 'a change'), 'catalog');
    // A catalog update touches hundreds of copies at once; it is listed under Corrections.
    case 'handoff update':
      return null;
  }
  return typeof h.action === 'string' ? say(h.action + ': ' + t, 'catalog') : null;
}
// Several copies changed in one step are shown as one line. How that line reads:
const manyWords = {
  lend: (n, h) => 'Lent ' + n + ' copies to ' + (h.after?.borrower || 'someone'),
  return: (n, h) =>
    n + ' copies came back' + (h.before?.borrower ? ' from ' + h.before.borrower : ''),
  'move shelf': (n, h) => 'Moved ' + n + ' copies to ' + h.after,
  'batch barcode add': (n) => 'Added ' + n + ' copies by barcode',
  'CSV import': (n) => 'Imported ' + n + ' copies from a spreadsheet',
  import: (n) => 'Restored ' + n + ' copies from a backup',
  add: (n) => 'Added ' + n + ' copies',
  archive: (n) => 'Archived ' + n + ' copies',
};
/**
 * The history as the page shows it, newest first: a list of
 * { at, by, text, group, ids, key } where `ids` are the copies concerned. Entries made in
 * one step (the same moment, kind and device) are gathered into one.
 */
function activityFeed(history, records) {
  const copies = new Map(records.map((r) => [r.id, r]));
  const rows = [];
  for (const h of history) {
    if (!h || typeof h !== 'object' || typeof h.at !== 'string') continue;
    const time = Date.parse(h.at);
    // A plain date (a catalog update's) is not a moment something was done on a device.
    if (!Number.isFinite(time) || h.at.length <= 10) continue;
    const copy = copies.get(h.id);
    const said = describeChange(h, copy?.data.Title, copy?.collectionId);
    if (!said) continue;
    const last = rows.at(-1);
    if (
      last &&
      last.at === h.at &&
      last.action === h.action &&
      last.by === (h.by || '') &&
      manyWords[h.action] &&
      (h.action !== 'move shelf' || last.first.after === h.after)
    ) {
      last.ids.push(h.id);
      last.text = manyWords[h.action](last.ids.length, last.first);
      continue;
    }
    rows.push({
      at: h.at,
      time,
      by: h.by || '',
      action: h.action,
      first: h,
      text: said.text,
      group: said.group,
      ids: copy ? [h.id] : [],
      key: activityKey(h),
    });
  }
  return rows.sort((a, b) => b.time - a.time);
}
/** A short name for one entry, to remember which ones arrived from another device. */
const activityKey = (h) => h.at + '|' + h.action + '|' + (h.id || '');

// ---- Changes that arrived from another device ---------------------------------------
// The sync (family-sync.js) reports what it brought in. Entries stay marked "New" until
// the page has been looked at; copies are pointed out for a few seconds wherever shown.
const arrivedKeys = () => new Set(devicePref('arrived') || []);
function noteArrivals(entries) {
  if (!entries.length) return;
  setDevicePref('arrived', [...arrivedKeys(), ...entries.map(activityKey)].slice(-300));
}
/** Called when the reader leaves the page: what was new has been seen. */
function activitySeen() {
  if ((devicePref('arrived') || []).length) setDevicePref('arrived', []);
}
const changedLately = new Map();
/** Copies to point out for the next few seconds. */
function noteChanged(ids) {
  const until = Date.now() + 6000;
  for (const id of ids) changedLately.set(id, until);
  setTimeout(() => {
    for (const [id, end] of changedLately) if (end <= Date.now()) changedLately.delete(id);
    document
      .querySelectorAll('.just-changed')
      .forEach((element) => element.classList.remove('just-changed'));
  }, 6100);
}
/** Marks, wherever a pointed-out copy is on the page, the element showing it. */
function flashChanged() {
  if (!changedLately.size) return;
  for (const element of document.querySelectorAll('[data-id], [data-copy], [data-item]')) {
    const id = element.dataset.id || element.dataset.copy || element.dataset.item;
    if (changedLately.get(id) > Date.now()) element.classList.add('just-changed');
  }
}

// ---- The page ------------------------------------------------------------------------
let activityLimit = 60;
function dayHeading(time, today) {
  const date = new Date(time),
    day = localDay(date);
  if (day === today) return 'Today';
  if (daysBetween(day, today) === 1) return 'Yesterday';
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  });
}
/**
 * One line of the feed. With `brief`, as the home page shows it: without the day
 * headings around it, so an older line gives its date in place of its time.
 */
function activityLine(row, fresh, copies, brief = false) {
  const date = new Date(row.time);
  const when =
    brief && localDay(date) !== localDay()
      ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
      : date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const one = row.ids.length === 1 && copies.has(row.ids[0]);
  const words = one
    ? '<button type="button" class="copy-link" data-copy="' +
      esc(row.ids[0]) +
      '">' +
      esc(row.text) +
      '</button>'
    : esc(row.text);
  const many =
    row.ids.length > 1 && !brief
      ? '<details><summary>Which copies</summary><ul>' +
        row.ids
          .filter((id) => copies.has(id))
          .map(
            (id) =>
              '<li><button type="button" class="copy-link" data-copy="' +
              esc(id) +
              '">' +
              esc(copies.get(id).data.Title) +
              '</button></li>',
          )
          .join('') +
        '</ul></details>'
      : '';
  return (
    '<li class="activity-row' +
    (fresh ? ' is-new' : '') +
    '"><time datetime="' +
    esc(row.at) +
    '">' +
    esc(when) +
    '</time><div>' +
    (fresh ? '<span class="tag new-tag">New</span> ' : '') +
    // A line about a reader begins with their face (faces.js).
    (typeof faceForText === 'function' ? faceForText(row.text) : '') +
    words +
    (row.by ? '<small>' + esc(row.by) + '</small>' : '') +
    many +
    '</div></li>'
  );
}
function drawActivity() {
  const kind = $('#activity-kind').value,
    copies = new Map(state.records.map((r) => [r.id, r])),
    arrived = arrivedKeys(),
    today = localDay();
  const all = activityFeed(state.history, state.records);
  const rows = all.filter((row) => !kind || row.group === kind);
  const fresh = all.filter((row) => arrived.has(row.key)).length;
  $('#activity-summary').textContent = !all.length
    ? 'Nothing has been changed yet. Edits, moves, loans and reading notes will be listed here.'
    : rows.length +
      (rows.length === 1 ? ' change' : ' changes') +
      (kind ? ' of this kind' : ' recorded') +
      (fresh ? ' · ' + fresh + ' new from other devices' : '') +
      '.';
  let html = '',
    heading = '';
  for (const row of rows.slice(0, activityLimit)) {
    const day = dayHeading(row.time, today);
    if (day !== heading) {
      html += (heading ? '</ul>' : '') + '<h2>' + esc(day) + '</h2><ul class="activity-day">';
      heading = day;
    }
    html += activityLine(row, arrived.has(row.key), copies);
  }
  $('#activity-list').innerHTML = html + (heading ? '</ul>' : '');
  $('#activity-more').hidden = rows.length <= activityLimit;
}
/**
 * What the Settings page says under Profile and Latest activity, and the dot on the
 * settings button while changes from other devices are waiting to be looked at.
 */
function drawSettingsHints() {
  const fresh = (devicePref('arrived') || []).length,
    name = devicePref('deviceName'),
    reader = devicePref('reader');
  $('#activity-hint').textContent = fresh
    ? fresh + ' new from other devices'
    : 'Who added, moved, lent or finished what';
  $('#settings-badge').hidden = !fresh;
  $('#profile-hint').textContent =
    [reader, name ? 'signs changes \u201c' + name + '\u201d' : '']
      .filter(Boolean)
      .join(' \u00b7 ') || 'Say who you are and name this device';
}
$('#activity-kind').onchange = () => {
  activityLimit = 60;
  drawActivity();
};
$('#activity-more').onclick = () => {
  activityLimit += 60;
  drawActivity();
};
$('#activity-list').onclick = (e) => {
  const id = e.target.closest('[data-copy]')?.dataset.copy;
  if (id) detail(id);
};
// This device's name, for signing the changes made on it. It is set on the Profile page.
$('#device-name').value = devicePref('deviceName') || '';
$('#device-form').onsubmit = (e) => {
  e.preventDefault();
  const name = $('#device-name').value.trim();
  $('#device-name').value = name;
  setDevicePref('deviceName', name);
  drawSettingsHints();
  toast(
    name
      ? 'Changes made on this device are now signed \u201c' + name + '\u201d.'
      : 'Changes made on this device are no longer signed.',
  );
};
