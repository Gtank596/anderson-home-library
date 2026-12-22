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
