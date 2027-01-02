'use strict';
// The sync status in the header, opened up: what this device has not shared yet, when it
// last did, and a button to do it now.
//
// The syncing itself is in family-sync.js, which says how things stand through
// syncStanding() and asks for this panel to be drawn again whenever that changes.

/** What happened to a copy since it was last shared, in a few words. `was` is undefined for a new one. */
function waitingWords(was, now) {
  if (!now) return 'removed';
  if (!was) return 'added';
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null),
    fields = changedFields(was.data, now.data),
    words = [];
  if (!same(was.deleted || false, now.deleted || false))
    words.push(now.deleted ? 'archived' : 'brought back');
  if (!same(was.loan, now.loan))
    words.push(
      now.loan ? (was.loan ? 'loan changed' : 'lent to ' + now.loan.borrower) : 'returned',
    );
  if (!same(was.readers, now.readers)) words.push('reading notes');
  if (fields.some((f) => locationFields.includes(f))) words.push('moved to ' + homeShelf(now));
  if (fields.some((f) => !locationFields.includes(f))) words.push('details edited');
  return words.join(', ') || 'changed';
}
// What else the library shares, by the name it goes by there.
const waitingParts = {
  wishes: 'The wish list',
  collections: 'How a collection is set up',
  shelves: 'Saved shelves',
  bookmarks: 'Bookmarks',
  lists: 'The names or order of lists',
  listItems: 'What is on the lists',
  goals: 'Goals',
  profiles: 'A reader’s look and choices',
  layouts: 'How a bookcase is arranged',
  locks: 'The parent code',
  shopping: 'The shopping list',
  meals: 'The week’s meals',
};
/**
 * Everything waiting to be shared, a line each. `mine` and `base` are what this device
 * would share and what was last shared; `before(id)` is a copy as the catalog has it.
 */
function waitingLines(mine, base, records, before) {
  const same = (a, b) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []),
    byId = (list) => new Map((list || []).map((r) => [r.id, r])),
    a = byId(mine.records),
    b = byId(base.records),
    now = byId(records),
    lines = [];
  for (const id of new Set([...a.keys(), ...b.keys()])) {
    if (same(a.get(id), b.get(id))) continue;
    const copy = now.get(id);
    lines.push(
      (copy ? copyTitle(copy) : 'A copy') + ': ' + waitingWords(b.get(id) || before(id), copy),
    );
  }
  for (const [part, words] of Object.entries(waitingParts))
    if (!same(mine[part], base[part])) lines.push(words);
  // A shelf check or an evening with a puzzle adds to the history without changing a copy.
  if (!lines.length && mine.history.length !== base.history.length)
    lines.push('A shelf check or an activity');
  return lines;
}
// ---- The last syncs, for when one goes wrong --------------------------------------------------------
/**
 * The list of the last syncs with one more: `entry` is { at, ms, read, wrote, arrived,
 * problem }. A sync that read nothing, wrote nothing and had no trouble is not kept, and the
 * list is returned as it was. The same trouble again is counted on the line it already has.
 */
function noteSyncReport(log, entry, keep = 10) {
  const quiet = !entry.read.length && !entry.wrote.length && !entry.problem,
    last = log.at(-1);
  if (quiet) return log;
  if (
    entry.problem &&
    last?.problem === entry.problem &&
    !entry.wrote.length &&
    JSON.stringify(last.read) === JSON.stringify(entry.read)
  )
    return [...log.slice(0, -1), { ...last, times: (last.times || 1) + 1, lastAt: entry.at }];
  return [...log, entry].slice(-keep);
}
/** One sync in a line: when, how long it took, what it read and wrote, and any trouble. */
function syncReportLine(entry) {
  const when = new Date(entry.at),
    parts = [
      isNaN(when)
        ? entry.at
        : when.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }),
      (Math.round((entry.ms || 0) / 100) / 10).toFixed(1) + ' s',
      entry.read.length ? 'read ' + entry.read.join(', ') : '',
      entry.wrote.length ? 'wrote ' + entry.wrote.join(', ') : '',
      entry.arrived
        ? entry.arrived + (entry.arrived === 1 ? ' change' : ' changes') + ' arrived'
        : '',
      entry.problem
        ? 'stopped: ' + entry.problem + (entry.times > 1 ? ' (' + entry.times + ' times)' : '')
        : '',
    ];
  return parts.filter(Boolean).join(' \u00b7 ');
}
/** The whole report as text to copy: what this device runs, then a line a sync, the latest first. */
function syncReportText(log, about = []) {
  return [...about, ...[...log].reverse().map(syncReportLine)].join('\n');
}
/** What the report says about this device itself. Nothing in it names the repository or the reader. */
function syncReportAbout() {
  return [
    'Anderson Home Library \u00b7 version ' +
      (typeof appVersion === 'object' ? appVersion.id : 'unknown') +
      ' \u00b7 layout ' +
      sharedLayout,
    (typeof parentLock === 'function' && parentLock()
      ? 'Parent code set \u00b7 this is a ' +
        (deviceIsParent() ? 'parent' : 'kid') +
        '\u2019s device'
      : 'No parent code') +
      ' \u00b7 ' +
      state.records.length +
      ' copies \u00b7 ' +
      state.history.length +
      ' history entries',
  ];
}
function drawSyncReport() {
  const log = devicePref('syncLog') || [],
    box = $('#sync-report');
  box.hidden = appLocked || !log.length;
  $('#sync-report-list').innerHTML = [...log]
    .reverse()
    .map((entry) => '<li>' + esc(syncReportLine(entry)) + '</li>')
    .join('');
}
$('#sync-report-copy').onclick = async () => {
  const text = syncReportText(devicePref('syncLog') || [], syncReportAbout());
  try {
    await navigator.clipboard.writeText(text);
    toast('The report is copied.');
  } catch {
    toast('It could not be copied here. Select the lines and copy them by hand.');
  }
};
/** How long ago something was, in words: "just now", "5 minutes ago", "on Thursday, December 3". */
function agoWords(at, now = Date.now()) {
  const minutes = Math.floor((now - Date.parse(at)) / 60000);
  if (!Number.isFinite(minutes)) return '';
  if (minutes < 1) return 'just now';
  if (minutes < 60) return minutes + (minutes === 1 ? ' minute ago' : ' minutes ago');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + (hours === 1 ? ' hour ago' : ' hours ago');
  return (
    'on ' +
    new Date(at).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
  );
}
/** How things stand, as a heading and a sentence: [heading, words]. */
function standingWords({ signedIn, unreachable, busy, error, waiting }) {
  const n = waiting.length;
  if (!signedIn)
    return [
      'Not signed in',
      'This device is not connected to the family’s library just now. ' +
        (n ? 'Its changes are kept here until it is.' : 'Sign in under Backups & sharing.'),
    ];
  if (busy) return ['Syncing…', 'Sending what is new here and fetching what is new elsewhere.'];
  if (unreachable)
    return [
      'You are offline',
      n
        ? 'Keep using the library as usual. What you change is safe on this device, and is sent by itself when you are back online.'
        : 'Everything here has been shared. Keep using the library as usual; it catches up when you are back online.',
    ];
  if (error) return ['There is a problem', error];
  if (n)
    return [
      n + (n === 1 ? ' change' : ' changes') + ' waiting',
      'Changes are sent by themselves a few seconds after they are made.',
    ];
  return ['Everything is shared', 'What is on this device has reached the family’s library.'];
}
function drawSyncPanel() {
  const standing = syncStanding(),
    { signedIn, busy, error, unreachable, waiting, last } = standing,
    [heading, words] = standingWords(standing),
    shown = waiting.slice(0, 8);
  $('#sync-panel-heading').textContent = heading;
  $('#sync-panel-words').textContent = words;
  $('#sync-panel-waiting').hidden = !waiting.length;
  $('#sync-panel-waiting').innerHTML = waiting.length
    ? '<h3>Waiting to be shared</h3><ul>' +
      shown.map((line) => '<li>' + esc(line) + '</li>').join('') +
      (waiting.length > shown.length
        ? '<li class="small">and ' + (waiting.length - shown.length) + ' more</li>'
        : '') +
      '</ul>'
    : '';
  $('#sync-panel-last').textContent = last
    ? 'This device last synced ' + agoWords(last) + '.'
    : 'This device has not synced yet.';
  const now = $('#sync-panel-now');
  now.hidden = !signedIn;
  now.disabled = busy;
  now.textContent = busy
    ? 'Syncing…'
    : !unreachable && /^Two devices changed /.test(error)
      ? 'Review the two versions'
      : 'Sync now';
}
$('#sync-chip').onclick = () => {
  drawSyncPanel();
  if (!$('#sync-dialog').open) $('#sync-dialog').showModal();
};
$('#sync-panel-now').onclick = () => syncNow();
$('#sync-panel-more').onclick = () => $('#sync-dialog').close();
