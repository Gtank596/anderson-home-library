'use strict';
// "Latest activity": the change history in plain words, newest first, and the
// pointing-out of copies another device has just changed.
//
// The history is the one every device already keeps and shares. Each entry says what
// happened to which copy and when. A device that has been given a name also signs the
// entries it adds (see signHistory in app.js), so the family can tell where a change
// was made.
//
// The page tells it as a story: changes of one kind made in one sitting, on one device,
// are one line ("Moved 14 copies to Pretty Side · P08") that opens to show the copies.
// The faces at the top narrow the page to the changes about one reader. The home page
// has the last seven days in a few lines.

// Which group each kind of entry is filed under on the page.
const activityGroups = {
  shelving: ['move shelf'],
  loans: ['lend', 'return', 'loan due date'],
  reading: ['reader note', 'read before', 'reader pick', 'create reader'],
  catalog: [
    'add',
    'edit',
    'archive',
    'restore',
    'import',
    'CSV import',
    'batch barcode add',
    'save scanned ISBN',
    'undo',
  ],
  checks: [
    'shelf check',
    'family activity',
    'missing piece',
    'found piece',
    'cooked',
    'puzzle started',
    'puzzle put away',
  ],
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
    case 'add item':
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
    case 'edit item':
      return say('Edited ' + t, 'catalog');
    case 'archive':
      return say('Archived ' + t, 'catalog');
    // Brought back from the Archive (mending.js).
    case 'restore':
      return say('Brought ' + t + ' back from the Archive', 'catalog');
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
        if (entry.review && entry.review !== old?.review)
          return say(entry.name + ' reviewed ' + t, 'reading');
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
    case 'cooked':
      return say('Cooked ' + t, 'checks');
    case 'puzzle started':
      return say('Started the puzzle ' + t + (h.people ? ' · ' + h.people : ''), 'checks');
    case 'puzzle put away':
      return say('Put the puzzle ' + t + ' away unfinished', 'checks');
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
    // A book read some time ago, when is not known (the quick pass, quick-pass.js).
    case 'read before':
      return say((h.reader || 'Someone') + ' had read ' + t + ' before', 'reading');
    case 'undo':
      return say('Undid: ' + (h.label || 'a change'), 'catalog');
    // A note to a parent, and what was said to it (parent-code.js). Putting one away is
    // not worth a line.
    case 'ask':
      return say(
        (h.from || 'Someone') + ' asked a parent: \u201c' + (h.text || '') + '\u201d',
        'checks',
      );
    case 'answer':
      return h.how === 'done'
        ? say('A parent did what a note asked', 'checks')
        : h.how === 'no'
          ? say('A parent answered a note: not this time', 'checks')
          : null;
    // Where a cleared history stood (freshStart in history-store.js).
    case 'history summary':
      return say(
        'Earlier history was cleared: ' +
          (Number(h.entries) || 0) +
          ' entries from ' +
          h.year +
          ', kept as numbers in the Year in review',
        'catalog',
      );
    // A catalog update touches hundreds of copies at once; it is listed under Corrections.
    case 'handoff update':
      return null;
  }
  return typeof h.action === 'string' ? say(h.action + ': ' + t, 'catalog') : null;
}
/**
 * What a change has in common with others like it made in the same sitting:
 * { run, many }, where changes with the same `run` belong together and `many(n)` is the
 * line for n copies. Null for a change that is always worth a line of its own.
 */
function runOf(h) {
  const copies = (n) => n + ' copies';
  const run = (name, many) => ({ run: name, many });
  switch (h.action) {
    case 'add':
    case 'add item':
      return run('add', (n) => 'Added ' + copies(n));
    case 'batch barcode add':
      return run('barcode', (n) => 'Added ' + copies(n) + ' by barcode');
    case 'CSV import':
      return run('csv', (n) => 'Imported ' + copies(n) + ' from a spreadsheet');
    case 'import':
      return run('restore', (n) => 'Restored ' + copies(n) + ' from a backup');
    case 'archive':
      return run('archive', (n) => 'Archived ' + copies(n));
    case 'read before':
      return run(
        'read before|' + readerKey(h.reader || ''),
        (n) => (h.reader || 'Someone') + ' had read ' + copies(n) + ' before',
      );
    case 'save scanned ISBN':
      return run('isbn', (n) => 'Saved the ISBNs of ' + copies(n));
    case 'edit item':
      return run('edit', (n) => 'Edited ' + copies(n));
    case 'edit': {
      const place = placeOf(h.after);
      return changedFields(h.before, h.after).some((f) => locationFields.includes(f))
        ? run('move|' + place, (n) => 'Moved ' + copies(n) + ' to ' + place)
        : run('edit', (n) => 'Edited ' + copies(n));
    }
    case 'move shelf':
      return run('move|' + h.after, (n) => 'Moved ' + copies(n) + ' to ' + h.after);
    case 'lend': {
      const who = h.after?.borrower || 'someone';
      return run('lend|' + who, (n) => 'Lent ' + copies(n) + ' to ' + who);
    }
    case 'return': {
      const who = h.before?.borrower || '';
      return run('return|' + who, (n) => copies(n) + ' came back' + (who ? ' from ' + who : ''));
    }
    case 'reader note': {
      const was = new Map((h.before || []).map((n) => [readerKey(n.name), n]));
      for (const entry of h.after || []) {
        const key = readerKey(entry.name),
          old = was.get(key);
        if (entry.status && entry.status !== old?.status)
          return run(
            'status|' + key + '|' + entry.status,
            (n) => entry.name + ' marked ' + copies(n) + ' as ' + entry.status.toLowerCase(),
          );
        if (entry.rating && entry.rating !== old?.rating)
          return run('rated|' + key, (n) => entry.name + ' rated ' + copies(n));
        if (entry.review && entry.review !== old?.review)
          return run('reviewed|' + key, (n) => entry.name + ' reviewed ' + copies(n));
        if (entry.note && entry.note !== old?.note)
          return run('noted|' + key, (n) => entry.name + ' left notes on ' + copies(n));
      }
      return null;
    }
  }
  return null;
}
/** The readers a change is about, as their keys: whose reading it records, who it was lent to. */
function entryReaders(h) {
  const keys = (names) => [...new Set(names.map((n) => readerKey(n || '')).filter(Boolean))];
  switch (h.action) {
    case 'reader note': {
      const by = (entries) =>
        new Map((Array.isArray(entries) ? entries : []).map((n) => [readerKey(n.name), n]));
      const was = by(h.before),
        now = by(h.after);
      return [...new Set([...was.keys(), ...now.keys()])].filter(
        (key) =>
          key && JSON.stringify(was.get(key) ?? null) !== JSON.stringify(now.get(key) ?? null),
      );
    }
    case 'reader pick':
      return keys([h.sender, h.reader]);
    case 'create reader':
    case 'read before':
      return keys([h.reader]);
    case 'family activity':
    case 'puzzle started':
      return keys(String(h.people || '').split(/,|&|\band\b/i));
    case 'cooked':
      return keys([h.by]);
    case 'lend':
      return keys([h.after?.borrower]);
    case 'return':
      return keys([h.before?.borrower]);
  }
  return [];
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
 * one step (the same moment, kind and device) are gathered into one. Each row also has
 * what activityStory() goes by: `run` and `many` (see runOf), `all` (every copy's id,
 * whether or not the copy is still there), `who` (the readers it is about) and `keys`.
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
      last.all.push(h.id);
      last.entries.push(h);
      last.keys.push(activityKey(h));
      last.who = [...new Set([...last.who, ...entryReaders(h)])];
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
      ...runOf(h),
      all: [h.id],
      // The entries themselves, for putting the change back (mending.js).
      entries: [h],
      who: entryReaders(h),
      keys: [activityKey(h)],
    });
  }
  return rows.sort((a, b) => b.time - a.time);
}
/**
 * The feed told as a story. Rows that follow one another, of the same run, from the same
 * device, on the same day and no more than `gap` apart, become one row about all their
 * copies. The same copy changed again and again is still one copy, and keeps its own line.
 */
function activityStory(rows, gap = 30 * 60000) {
  const story = [];
  for (const row of rows) {
    const last = story.at(-1);
    if (
      last &&
      row.run &&
      last.run === row.run &&
      last.by === row.by &&
      localDay(new Date(last.time)) === localDay(new Date(row.time)) &&
      last.oldest - row.time <= gap
    ) {
      last.ids = [...new Set([...last.ids, ...row.ids])];
      last.all = [...new Set([...last.all, ...row.all])];
      last.who = [...new Set([...last.who, ...row.who])];
      last.keys.push(...row.keys);
      last.entries.push(...row.entries);
      last.oldest = row.time;
      if (last.all.length > 1) last.text = last.many(last.all.length);
      continue;
    }
    story.push({
      ...row,
      ids: [...row.ids],
      all: [...row.all],
      keys: [...row.keys],
      entries: [...row.entries],
      oldest: row.time,
    });
  }
  return story;
}
/** The last seven days: { rows, counts, lines }, the counts by group and the story's latest lines. */
function weekSummary(history, records, now = Date.now()) {
  const rows = activityFeed(history, records).filter(
      (row) => row.time > now - 7 * 86400000 && row.time <= now + 60000,
    ),
    counts = new Map();
  for (const row of rows)
    counts.set(row.group, (counts.get(row.group) || 0) + Math.max(1, row.all.length));
  return { rows, counts, lines: activityStory(rows).slice(0, 3) };
}
/** The home page's "This week in the library", or '' when nothing has changed in a week. */
function weekBlock() {
  const { rows, counts, lines } = weekSummary(state.history, state.records);
  if (!rows.length) return '';
  const copies = new Map(state.records.map((r) => [r.id, r]));
  return (
    '<p class="week-counts">' +
    esc(
      Object.keys(arrivalWords)
        .filter((group) => counts.has(group))
        .map(
          (group) => counts.get(group) + ' ' + arrivalWords[group][counts.get(group) === 1 ? 0 : 1],
        )
        .join(' · '),
    ) +
    '</p><ul class="activity-day">' +
    lines.map((row) => activityLine(row, false, copies, true)).join('') +
    '</ul>'
  );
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
let activityLimit = 60,
  // The reader the page is narrowed to, as their key; '' for everyone.
  activityWho = '';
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
    // A change that can still be put back says so (mending.js).
    (!brief && typeof backButton === 'function' ? backButton(row) : '') +
    '</div></li>'
  );
}
function drawActivity() {
  const kind = $('#activity-kind').value,
    copies = new Map(state.records.map((r) => [r.id, r])),
    arrived = arrivedKeys(),
    today = localDay();
  const all = activityFeed(state.history, state.records);
  // The readers the history says something about, each with their face.
  const names = (typeof readerNames === 'function' ? readerNames() : []).filter((name) =>
    all.some((row) => row.who.includes(readerKey(name))),
  );
  if (activityWho && !names.some((name) => readerKey(name) === activityWho)) activityWho = '';
  const whose = names.find((name) => readerKey(name) === activityWho) || '';
  const chip = (key, label) =>
    '<button type="button" class="chip shelf-chip" data-who="' +
    esc(key) +
    '" aria-pressed="' +
    (key === activityWho) +
    '">' +
    label +
    '</button>';
  $('#activity-who').hidden = !names.length;
  $('#activity-who').innerHTML =
    chip('', 'Everyone') +
    names.map((name) => chip(readerKey(name), faceHtml(name) + ' ' + esc(name))).join('');
  const rows = all.filter(
    (row) => (!kind || row.group === kind) && (!activityWho || row.who.includes(activityWho)),
  );
  const lines = activityStory(rows);
  const fresh = all.filter((row) => arrived.has(row.key)).length;
  $('#activity-summary').textContent = !all.length
    ? 'Nothing has been changed yet. Edits, moves, loans and reading notes will be listed here.'
    : rows.length +
      (rows.length === 1 ? ' change' : ' changes') +
      (kind ? ' of this kind' : ' recorded') +
      (whose ? ' about ' + whose : '') +
      (fresh ? ' · ' + fresh + ' new from other devices' : '') +
      '.';
  let html = '',
    heading = '';
  for (const row of lines.slice(0, activityLimit)) {
    const day = dayHeading(row.time, today);
    if (day !== heading) {
      html += (heading ? '</ul>' : '') + '<h2>' + esc(day) + '</h2><ul class="activity-day">';
      heading = day;
    }
    html += activityLine(
      row,
      row.keys.some((key) => arrived.has(key)),
      copies,
    );
  }
  $('#activity-list').innerHTML = html + (heading ? '</ul>' : '');
  $('#activity-more').hidden = lines.length <= activityLimit;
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
  // What the check-up would say needs someone (keeping.js).
  const lines = typeof checkupLines === 'function' ? checkupLines(checkupFacts()) : [],
    needs = lines.filter((line) => line.state === 'look').length;
  if ($('#checkup-hint')) $('#checkup-hint').textContent = lines.length ? checkupWords(lines) : '';
  $('#settings-badge').hidden = !fresh && !needs;
  $('#profile-hint').textContent =
    [reader, name ? 'signs changes \u201c' + name + '\u201d' : '']
      .filter(Boolean)
      .join(' \u00b7 ') || 'Say who you are and name this device';
}
$('#activity-kind').onchange = () => {
  activityLimit = 60;
  drawActivity();
};
$('#activity-who').onclick = (e) => {
  const button = e.target.closest('[data-who]');
  if (!button) return;
  activityWho = button.dataset.who;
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
  if (typeof parentOnly === 'function' && parentOnly('Naming this device')) {
    $('#device-name').value = devicePref('deviceName') || '';
    return;
  }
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
