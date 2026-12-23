'use strict';
// Keeping: the things that keep a library safe and that nobody remembers by themselves.
//
//   - When this device last downloaded a backup, and how much has changed since.
//   - The day this device's password (its GitHub token) runs out. GitHub does not let a
//     web page read that day, so the device is told it once and counts from there.
//   - The check-up: one page that says how everything stands, each line with the button
//     that puts it right.
//
// All of it is kept on the device (its preferences), is about this device, and is sent
// nowhere. Nothing here is a secret: a day is not a password.

// ---- Backups -----------------------------------------------------------------------------------

// A backup is asked for after a month with this many changes, or after this many whatever
// the time; a device that has never made one, after the first few.
const backupAfterDays = 30,
  backupAfterChanges = 25,
  backupAfterMany = 300;
/**
 * How this device stands with its backups: { at, days, changes, due }. `at` is when it
 * last downloaded one ('' for never) and `days` how long ago (null for never); `changes`
 * is how many entries the history has gained since, from any device.
 */
function backupStanding(noted, history, now = Date.now()) {
  const at = typeof noted?.at === 'string' && Number.isFinite(Date.parse(noted.at)) ? noted.at : '';
  let changes = 0;
  for (const h of history)
    if (h && typeof h.at === 'string' && h.at.length > 10 && (!at || h.at > at)) changes++;
  const days = at ? Math.max(0, Math.floor((now - Date.parse(at)) / 86400000)) : null;
  return {
    at,
    days,
    changes,
    due: at
      ? (days >= backupAfterDays && changes >= backupAfterChanges) || changes >= backupAfterMany
      : changes >= backupAfterChanges,
  };
}
const changesWords = (n) => n + (n === 1 ? ' change' : ' changes');
const keepingDay = (at) =>
  new Date(at).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
/** The same in a sentence. */
function backupWords(standing, dayWords = keepingDay) {
  if (!standing.at)
    return standing.changes
      ? 'This device has no backup on record yet. The library’s history holds ' +
          changesWords(standing.changes) +
          '.'
      : 'This device has no backup on record yet.';
  return (
    'The last backup from this device was on ' +
    dayWords(standing.at) +
    (standing.changes
      ? ': ' + changesWords(standing.changes) + ' since.'
      : ', and nothing has changed since.')
  );
}
/** Called when a backup has been downloaded (archive.js). */
function noteBackup() {
  setDevicePref('backup', { at: new Date().toISOString() });
  drawKeeping();
  if (typeof drawSettingsHints === 'function') drawSettingsHints();
  if (view === 'home' && typeof drawToday === 'function') drawToday();
  if (view === 'checkup') drawCheckup();
}

// ---- The password's last day -----------------------------------------------------------------

const passwordSoonDays = 14;
/**
 * How this device's password stands: { day, left, level }, or null when the device has not
 * been told the day. `left` is the days still to go, below 0 once it has run out; `level`
 * is 'fine', 'soon' (two weeks or less) or 'gone'.
 */
function passwordStanding(day, today) {
  if (typeof day !== 'string' || !validLoanDate(day)) return null;
  const left = daysBetween(today, day);
  return { day, left, level: left < 0 ? 'gone' : left <= passwordSoonDays ? 'soon' : 'fine' };
}
/** The same in a sentence. `dayWords` turns 2026-12-25 into words. */
function passwordWords(standing, dayWords = loanDayWords) {
  if (!standing) return 'This device has not been told when its password runs out.';
  const day = dayWords(standing.day);
  if (standing.level === 'gone')
    return 'This device’s password ran out on ' + day + '. It needs a new one to sync.';
  if (standing.left === 0) return 'This device’s password runs out today.';
  if (standing.level === 'soon')
    return (
      'This device’s password runs out ' +
      (standing.left === 1 ? 'tomorrow' : 'in ' + standing.left + ' days') +
      ', on ' +
      day +
      '.'
    );
  return 'This device’s password is good until ' + day + '.';
}
/** Called when the device has been locked again under a new password (family-sync.js). */
function noteNewPassword() {
  if (!devicePref('passwordDay')) return;
  setDevicePref('passwordDay', '');
  drawKeeping();
  toast('This device has a new password. Say when the new one runs out.', {
    action: 'Set the day',
    onAction: () => navigate('backup'),
    timeout: 12000,
  });
}

// ---- The check-up ------------------------------------------------------------------------------

/**
 * The check-up's lines, from what is known: [{ key, state, title, words, label, go, act }].
 * `state` is 'look' for what needs someone, 'note' for what is worth knowing and 'good'
 * for what is in order. `go` is a page to open and `act` something the page does itself;
 * `label` is the button's words. A kid's device has only the lines about the device.
 *
 * facts: { kid, sync: { signedIn, unreachable, error, waiting, last }, newer, version,
 *   backup, backupQuiet, password, space, kept, code, notes, overdue, loose }
 */
function checkupLines(facts, dayWords) {
  const lines = [],
    add = (key, state, title, words, label = '', go = '', act = '') =>
      lines.push({ key, state, title, words, label, go, act });
  const sync = facts.sync || {},
    waiting = sync.waiting || 0;
  if (!sync.signedIn)
    add(
      'sync',
      'look',
      'Not signed in',
      'This device is not connected to the family’s library just now.' +
        (waiting ? ' ' + changesWords(waiting) + ' wait here until it is.' : ''),
      'Sign in',
      'backup',
    );
  else if (sync.error && !sync.unreachable)
    add('sync', 'look', 'Syncing has a problem', sync.error, 'Open sharing', 'backup');
  else if (sync.unreachable)
    add(
      'sync',
      'note',
      'Offline',
      waiting
        ? changesWords(waiting) + ' wait on this device and are sent when it is back online.'
        : 'Everything here has been shared. It catches up when it is back online.',
    );
  else if (waiting)
    add(
      'sync',
      'note',
      changesWords(waiting) + ' waiting to be sent',
      'They go by themselves in a few seconds.',
      'Sync now',
      '',
      'sync',
    );
  else
    add(
      'sync',
      'good',
      'Everything is shared',
      'What is on this device has reached the family’s library' +
        (sync.last ? ', last checked ' + sync.last : '') +
        '.',
    );

  if (facts.newer)
    add(
      'version',
      'look',
      'A newer version is ready',
      'This device is running the version of ' + (facts.version || 'an earlier day') + '.',
      'Take it now',
      '',
      'reload',
    );
  else
    add(
      'version',
      'good',
      'This device has the newest version it has seen',
      (facts.version ? 'The version of ' + facts.version + '. ' : '') +
        'Every device takes a new version by itself, at the latest when it next syncs with a library a newer one has saved.',
      'Check again',
      '',
      'version',
    );

  if (!facts.kid && facts.backup) {
    const due = facts.backup.due;
    add(
      'backup',
      due ? (facts.backupQuiet ? 'note' : 'look') : 'good',
      due ? 'Time for a backup' : 'Backed up',
      backupWords(facts.backup, dayWords?.backup) +
        (due && facts.backupQuiet ? ' This device was told not to ask.' : ''),
      'Back up now',
      'backup',
      'backup',
    );
  }

  const password = facts.password;
  if (!password)
    add(
      'password',
      'note',
      'The password’s last day is not known',
      'Tell this device when its password runs out and it will say so two weeks before. GitHub does not let the app read the day.',
      'Set the day',
      'backup',
    );
  else
    add(
      'password',
      password.level === 'fine' ? 'good' : 'look',
      password.level === 'gone'
        ? 'The password has run out'
        : password.level === 'soon'
          ? 'The password runs out soon'
          : 'The password is good',
      passwordWords(password, dayWords?.password),
      password.level === 'fine' ? '' : 'How to replace it',
      password.level === 'fine' ? '' : 'backup',
    );

  if (facts.space && facts.space.total !== null) {
    const share = facts.space.share;
    add(
      'space',
      share >= 0.8 ? 'look' : 'good',
      share >= 1
        ? 'The repository is past 1 GB'
        : share >= 0.8
          ? 'Space is getting close'
          : 'Plenty of space',
      spaceWords(facts.space),
      share >= 0.8 ? 'See the largest photos' : '',
      share >= 0.8 ? 'backup' : '',
    );
  } else if (!facts.kid)
    add(
      'space',
      'note',
      'Space has not been measured yet',
      'It is measured at the next sync.',
      'Open Backups & sharing',
      'backup',
    );

  if (facts.kept === false)
    add(
      'kept',
      'note',
      'This browser may clear the library from the device',
      'When a device runs short of room, a browser may clear what a page has saved. Nothing is lost, because the family’s repository has it, but the device would have to load it all again.',
      'Ask it to keep it',
      '',
      'persist',
    );
  else if (facts.kept === true)
    add(
      'kept',
      'good',
      'The browser keeps the library on this device',
      'It has promised not to clear it when the device runs short of room.',
    );

  if (facts.kid) return lines;

  if (facts.code)
    add(
      'code',
      'good',
      'A parent code is set',
      'Only a device it was entered on can change the library.',
    );
  else
    add(
      'code',
      'note',
      'There is no parent code',
      'Every signed-in device can change the library. A six-digit code makes the others kids’ devices.',
      'Set one',
      'profile',
    );
  if (facts.notes)
    add(
      'notes',
      'note',
      facts.notes === 1
        ? 'A note to a parent is waiting'
        : facts.notes + ' notes to a parent are waiting',
      'They are on the home page, each with Done and Not now.',
      'Open the home page',
      'home',
    );
  if (facts.overdue)
    add(
      'overdue',
      'note',
      facts.overdue === 1 ? '1 copy is overdue' : facts.overdue + ' copies are overdue',
      'Each borrower’s page has a reminder ready to copy.',
      'Open the loans',
      'loans',
    );
  if (Number.isInteger(facts.loose))
    if (facts.loose)
      add(
        'loose',
        'note',
        facts.loose === 1 ? '1 loose end' : facts.loose + ' loose ends',
        facts.looseWords || 'Possible doubles, shelves not checked and thin details.',
        'Open Loose ends',
        'tidy',
      );
    else
      add(
        'loose',
        'good',
        'No loose ends',
        'Nothing is doubled, unchecked or missing its details.',
      );
  return lines;
}
/** How many of the lines need someone, and the words for it. */
const checkupNeeds = (lines) => lines.filter((line) => line.state === 'look').length;
function checkupWords(lines) {
  const n = checkupNeeds(lines);
  return n ? (n === 1 ? '1 thing needs you' : n + ' things need you') : 'Everything is in order';
}

// ---- On the pages ------------------------------------------------------------------------------

// Whether the browser has promised to keep what the library saves: true, false, or null
// until it has answered (and where it cannot be asked).
let storageKept = null;
if (typeof navigator !== 'undefined' && navigator.storage?.persisted)
  navigator.storage.persisted().then(
    (kept) => {
      storageKept = kept;
      if (view === 'checkup') drawCheckup();
    },
    () => {},
  );
/** What the check-up goes by, gathered from this device. `loose` also counts the loose ends, which takes longer. */
function checkupFacts(loose = false) {
  const kid = typeof deviceIsParent === 'function' && !deviceIsParent(),
    today = todayForLoan(),
    standing = typeof syncStanding === 'function' ? syncStanding() : null,
    ends = loose && !kid && typeof looseEnds === 'function' ? looseEnds() : null;
  return {
    kid,
    sync: standing
      ? {
          signedIn: standing.signedIn,
          unreachable: standing.unreachable,
          error: standing.error,
          waiting: standing.waiting.length,
          last: standing.last && typeof agoWords === 'function' ? agoWords(standing.last) : '',
        }
      : { signedIn: false },
    newer: typeof newVersion !== 'undefined' && !!newVersion,
    version:
      typeof versionWords === 'function' && typeof runningVersion !== 'undefined'
        ? versionWords(runningVersion)
        : '',
    backup: backupStanding(devicePref('backup'), state.history),
    backupQuiet: !!devicePref('backupQuiet'),
    password: passwordStanding(devicePref('passwordDay'), today),
    space:
      typeof spaceSummary === 'function' ? spaceSummary(devicePref('space'), spaceNames) : null,
    kept: storageKept,
    code: typeof parentLock === 'function' && !!parentLock(),
    notes:
      typeof parentNotes === 'function' ? parentNotes().filter((note) => !note.answer).length : 0,
    overdue: lendable().filter((r) => r.loan && daysOverdue(r.loan, today)).length,
    loose: ends ? looseEndCount(ends) : null,
    looseWords: ends ? looseEndLine(ends) : '',
  };
}
const checkupMarks = { good: ['✓', 'In order'], look: ['!', 'Needs you'], note: ['i', 'To know'] };
function drawCheckup() {
  const lines = checkupLines(checkupFacts(true)),
    needs = checkupNeeds(lines);
  $('#checkup-summary').textContent = needs
    ? checkupWords(lines) + ' on this device. The rest is in order or only worth knowing.'
    : 'Everything is in order on this device.';
  // What needs someone first, then what is worth knowing, then what is in order.
  const order = ['look', 'note', 'good'];
  $('#checkup-list').innerHTML = [...lines]
    .sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state))
    .map(
      (line) =>
        '<li class="checkup-line" data-state="' +
        line.state +
        '"><span class="checkup-mark" aria-hidden="true">' +
        checkupMarks[line.state][0] +
        '</span><div><strong><span class="visually-hidden">' +
        checkupMarks[line.state][1] +
        ': </span>' +
        esc(line.title) +
        '</strong><p>' +
        esc(line.words) +
        '</p>' +
        (line.label
          ? '<button type="button" class="chip" data-checkup="' +
            esc(line.key) +
            '" data-go="' +
            esc(line.go) +
            '" data-act="' +
            esc(line.act) +
            '">' +
            esc(line.label) +
            '</button>'
          : '') +
        '</div></li>',
    )
    .join('');
}
/** Does what a check-up button, or a line on the home page, stands for. */
function keepingAct(act, go) {
  if (go) navigate(go);
  if (act === 'backup') $('#backup').click();
  else if (act === 'sync' && typeof syncNow === 'function') syncNow();
  else if (act === 'reload') $('#version-reload').click();
  else if (act === 'version') {
    $('#version-check').click();
    setTimeout(() => view === 'checkup' && drawCheckup(), 2500);
  } else if (act === 'persist' && navigator.storage?.persist)
    navigator.storage.persist().then((kept) => {
      storageKept = kept;
      toast(
        kept
          ? 'The browser will keep the library on this device.'
          : 'The browser did not promise. Installing the library as an app usually makes it keep it.',
      );
      if (view === 'checkup') drawCheckup();
    });
}
if ($('#checkup-list'))
  $('#checkup-list').onclick = (e) => {
    const button = e.target.closest('[data-checkup]');
    if (button) keepingAct(button.dataset.act, button.dataset.go);
  };

/**
 * The line a home page shows when this device should be backed up or its password is
 * about to run out, or '' when neither. A kid's device is not asked for backups.
 */
function keepingPanel() {
  const kid = typeof deviceIsParent === 'function' && !deviceIsParent(),
    password = passwordStanding(devicePref('passwordDay'), todayForLoan()),
    backup = backupStanding(devicePref('backup'), state.history);
  let html = '';
  if (password && password.level !== 'fine')
    html +=
      '<section class="today-panel today-wide keeping-line"><p><strong>' +
      esc(passwordWords(password)) +
      '</strong>' +
      (kid ? ' Tell a parent.' : '') +
      '</p><p><a class="row-action link-button" href="#/backup">How to replace it</a></p></section>';
  if (!kid && backup.due && !devicePref('backupQuiet'))
    html +=
      '<section class="today-panel today-wide keeping-line"><p><strong>Time for a backup.</strong> ' +
      esc(backupWords(backup)) +
      '</p><p><button type="button" class="row-action" data-keep="backup">Back up now</button> ' +
      '<button type="button" class="row-action" data-keep="quiet">Not on this device</button></p></section>';
  return html;
}
$('#today').addEventListener('click', (e) => {
  const keep = e.target.closest('[data-keep]')?.dataset.keep;
  if (keep === 'backup') keepingAct('backup', 'backup');
  else if (keep === 'quiet') {
    setDevicePref('backupQuiet', true);
    if (typeof drawSettingsHints === 'function') drawSettingsHints();
    drawToday();
    toast('This device will not ask again. The check-up still says how long it has been.');
  }
});

/** The lines about backups and the password on Backups & sharing. */
function drawKeeping() {
  const words = $('#backup-standing');
  if (!words) return;
  words.textContent = backupWords(backupStanding(devicePref('backup'), state.history));
  const quiet = !!devicePref('backupQuiet');
  $('#backup-ask').hidden = !quiet;
  const day = devicePref('passwordDay') || '',
    password = passwordStanding(day, todayForLoan());
  $('#password-box').hidden =
    view !== 'backup' || (typeof syncStanding === 'function' && !syncStanding().signedIn);
  $('#password-words').textContent = passwordWords(password);
  $('#password-box').dataset.level = password ? password.level : 'none';
  if (document.activeElement !== $('#password-day')) $('#password-day').value = day;
  $('#password-clear').hidden = !day;
}
if ($('#password-form')) {
  $('#password-form').onsubmit = (e) => {
    e.preventDefault();
    const day = $('#password-day').value;
    if (!validLoanDate(day)) return $('#password-day').focus();
    setDevicePref('passwordDay', day);
    drawKeeping();
    if (typeof drawSettingsHints === 'function') drawSettingsHints();
    toast(passwordWords(passwordStanding(day, todayForLoan())));
  };
  $('#password-clear').onclick = () => {
    setDevicePref('passwordDay', '');
    $('#password-day').value = '';
    drawKeeping();
    if (typeof drawSettingsHints === 'function') drawSettingsHints();
  };
  $('#backup-ask').onclick = () => {
    setDevicePref('backupQuiet', false);
    drawKeeping();
    if (typeof drawSettingsHints === 'function') drawSettingsHints();
    toast('This device will say when it is time for a backup.');
  };
}
