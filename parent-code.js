'use strict';
// The parent code: six digits that make a device a parent's.
//
// Once the library has a code, every device is a kid's device until the code is entered on
// it. A kid's device reads everything and keeps what is its reader's own: their reading,
// ratings and notes, their bookmarks, goals and look, and wishes. It cannot change the
// library itself: copies, shelves, loans, collections, bookcases, backups. The check is
// made where everything is saved (commit in app.js), so it holds whichever button was
// pressed, and the main buttons a kid's device cannot use are left off the page.
//
// The code itself is kept nowhere. The library holds it scrambled, with a salt and many
// rounds, and a device holds only which code it was opened with. This is a guard rail in
// the app and not a lock on the repository: every signed-in device holds the same GitHub
// password. Whoever owns the repository can take the code away there, should it be forgotten.

// How many rounds the scrambling takes: one try is a moment's wait on a phone.
const lockRounds = 600000;
/** Whether some text can be a code: six digits. */
const validCode = (code) => /^\d{6}$/.test(String(code));
const codeText = (bytes) => btoa(String.fromCharCode(...bytes));
const codeBytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
/** A code scrambled with a salt, as bytes. */
async function lockHash(code, salt, rounds) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(code)),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds },
      key,
      256,
    ),
  );
}
/** What the library keeps of a new code: { id, key, salt, hash, rounds, at }. */
async function makeLock(code, rounds = lockRounds) {
  if (!validCode(code)) throw Error('A parent code is six digits.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return {
    id: 'parent',
    // Says which code a device was opened with: a new code closes every other device.
    key: codeText(crypto.getRandomValues(new Uint8Array(12))),
    salt: codeText(salt),
    hash: codeText(await lockHash(code, salt, rounds)),
    rounds,
    at: new Date().toISOString(),
  };
}
/** Whether a code is the one a lock was made from. */
async function opensLock(lock, code) {
  if (!lock || !validCode(code)) return false;
  const mine = await lockHash(code, codeBytes(lock.salt), lock.rounds),
    theirs = codeBytes(lock.hash);
  let differ = mine.length ^ theirs.length;
  for (let i = 0; i < mine.length; i++) differ |= mine[i] ^ theirs[i];
  return differ === 0;
}
/** The library's parent code, scrambled, or null when it has none. */
const parentLock = (library = state) =>
  (library.locks || []).find((lock) => lock.id === 'parent') || null;
/**
 * Whether this device may change the library itself. Every device may while there is no
 * code; with one, a device that was opened with that very code, for as long as it was
 * opened for: `parentUntil` is when that ends, or nothing when it has no end.
 */
function deviceIsParent(now = Date.now()) {
  const lock = parentLock(),
    until = devicePref('parentUntil');
  return !lock || (devicePref('parentOf') === lock.key && (!until || now < until));
}
/** How many minutes are left of an opening that has an end; 0 when there is none to count. */
function parentMinutesLeft(now = Date.now()) {
  const until = devicePref('parentUntil');
  return parentLock() && until && deviceIsParent(now) ? Math.ceil((until - now) / 60000) : 0;
}

// ---- What a kid's device may save ----------------------------------------------------------------
// The kinds of history entry that go with what it may save.
const kidHistory = [
  'reader note',
  'read before',
  'reader pick',
  'family activity',
  'undo',
  // A note to a parent (below). Answering one is a parent's; saying one was seen is anyone's.
  'ask',
  // A recipe cooked to its last step (cooking.js), and a puzzle on the table (puzzle-log.js).
  'cooked',
  'puzzle started',
  'puzzle put away',
];
/**
 * Why a kid's device may not save a change, in a few words; '' for a change it may make.
 * `before` and `after` are the library either side of the change, `reader` whose device it
 * is. It may change its reader's own entry on any copy (a device with no reader, any
 * reader's), its reader's bookmarks and the family's, its reader's goals and look, and a
 * wish its reader asked for; and it may add a wish, an activity or a pick. Anything else
 * is the library's.
 */
function kidRefuses(before, after, reader = devicePref('reader') || '') {
  const own = readerKey(reader),
    same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null),
    byId = (list) => new Map((list || []).map((item) => [item.id, item]));
  // Each thing of a list that differs: [before, after], either of them undefined.
  const changed = (part) => {
    const was = byId(before[part]),
      now = byId(after[part]);
    return [...new Set([...was.keys(), ...now.keys()])]
      .filter((id) => !same(was.get(id), now.get(id)))
      .map((id) => [was.get(id), now.get(id)]);
  };
  for (const [old, copy] of changed('records')) {
    if (!old) return 'Adding to the library';
    if (!copy) return 'Taking something out of the library';
    const { readers: mine = [], ...rest } = copy,
      { readers: theirs = [], ...was } = old;
    if (!same(rest, was))
      return !same(rest.loan, was.loan)
        ? 'Lending and returning'
        : rest.deleted !== was.deleted
          ? 'Archiving'
          : ['Shelf Area', 'Shelf Code', 'location'].some(
                (field) => rest.data?.[field] !== was.data?.[field],
              )
            ? 'Moving something'
            : 'Changing the details';
    const a = new Map(theirs.map((n) => [readerKey(n.name), n])),
      b = new Map(mine.map((n) => [readerKey(n.name), n]));
    for (const name of new Set([...a.keys(), ...b.keys()]))
      if (!same(a.get(name), b.get(name)) && own && name !== own)
        return 'Changing another reader’s reading';
  }
  for (const [old, wish] of changed('wishes'))
    if (old && !(own && readerKey(old.wanter || '') === own))
      return wish ? 'Changing someone else’s wish' : 'Taking a wish off the list';
  for (const [old, mark] of changed('bookmarks')) {
    const whose = (old || mark).reader;
    if (whose && whose !== own) return 'Changing another reader’s bookmarks';
  }
  for (const [old, goal] of changed('goals'))
    if (!own || readerKey((old || goal).reader) !== own) return 'Changing another reader’s goal';
  for (const [old, profile] of changed('profiles'))
    if (readerKey((old || profile).reader) !== own) return 'Changing another reader’s look';
  for (const [part, words] of [
    ['collections', 'Changing a collection'],
    ['shelves', 'Changing the saved shelves'],
    ['lists', 'Changing the family’s lists'],
    ['listItems', 'Changing the family’s lists'],
    ['layouts', 'Changing a bookcase'],
    ['locks', 'Changing the parent code'],
    ['shopping', 'Changing the shopping list'],
    ['meals', 'Changing the week’s meals'],
  ])
    if (changed(part).length) return words;
  // The history may only grow, and by what goes with the above.
  const was = before.history || [],
    now = after.history || [];
  if (now.length < was.length) return 'Changing the history';
  for (const entry of now.slice(was.length))
    if (
      !kidHistory.includes(entry?.action) &&
      !(entry?.action === 'answer' && entry.how === 'seen')
    )
      return entry?.action === 'answer'
        ? 'Answering a note'
        : entry?.action === 'shelf check'
          ? 'Checking a shelf'
          : entry?.action === 'create reader'
            ? 'Adding a reader'
            : 'Changing the library';
  return '';
}
/** Says that something needs a parent, and offers the two ways on: the code, or a note. */
function askParent(what = 'That') {
  toast(what + ' needs a parent.', {
    kind: 'problem',
    action: 'Ask or unlock',
    onAction: () => openParentCode(what),
    timeout: 8000,
  });
}
/**
 * For what a kid's device may not do that is not a change to the library: signing out,
 * naming the device, taking a photo. True when this device may not, having said so.
 */
function parentOnly(what) {
  if (deviceIsParent()) return false;
  askParent(what);
  return true;
}

// ---- The code on this device ---------------------------------------------------------------------
// Wrong tries are counted on the device, and after five each one has to wait.
const codeTries = () => devicePref('codeTries') || { count: 0, at: 0 };
/** How many seconds this device must wait before the next try. */
function codeWait(now = Date.now(), tries = codeTries()) {
  if (tries.count < 5) return 0;
  const wait = Math.min(300, 30 * (tries.count - 4)) * 1000;
  return Math.max(0, Math.ceil((tries.at + wait - now) / 1000));
}
/**
 * Tries a code on this device. Resolves to '' when it opened it, or what went wrong.
 * `minutes` is how long it stays open; 0 for until it is locked again.
 */
async function enterParentCode(code, minutes = 0) {
  const lock = parentLock();
  if (!lock) return '';
  const wait = codeWait();
  if (wait) return 'Too many tries. Wait ' + wait + ' seconds and try again.';
  if (!validCode(code)) return 'The code is six digits.';
  if (!(await opensLock(lock, code))) {
    setDevicePref('codeTries', { count: codeTries().count + 1, at: Date.now() });
    return 'That is not the code.';
  }
  setDevicePref('codeTries', { count: 0, at: 0 });
  setDevicePref('parentOf', lock.key);
  setDevicePref('parentUntil', minutes > 0 ? Date.now() + minutes * 60000 : 0);
  return '';
}
/**
 * Sets the library's parent code, or changes it, from a parent's device. This device stays
 * a parent's; every other device is a kid's until the new code is entered on it.
 * Resolves to '' when it is set, or what went wrong.
 */
async function setParentCode(code, again = code) {
  if (!deviceIsParent()) return 'Only a parent’s device can change the code.';
  if (!validCode(code)) return 'Choose six digits.';
  if (code !== again) return 'The two do not match.';
  const lock = await makeLock(code),
    next = structuredClone(state);
  next.locks = [lock];
  // Saved while this is still a parent's device by the code before, if there was one; then
  // the device is marked as opened with the new one.
  if (!commit(next)) return 'The code could not be saved.';
  setDevicePref('parentOf', lock.key);
  setDevicePref('parentUntil', 0);
  return '';
}
/** Takes the parent code away: every device may change the library again. */
function removeParentCode() {
  if (!deviceIsParent() || !parentLock()) return false;
  const next = structuredClone(state);
  delete next.locks;
  return commit(next);
}
/** Makes this a kid's device again, until the code is next entered on it. */
function makeKidDevice() {
  setDevicePref('parentOf', '');
  setDevicePref('parentUntil', 0);
}
/**
 * Hands a parent's device to a kid in one step: it becomes that reader's, with the face
 * chosen for them if one was, and a kid's device. A name the library does not know becomes
 * a new reader. Returns '' when it is done, or what is wrong.
 */
function handToKid(name, mark = '') {
  const reader = String(name || '').trim();
  if (!parentLock()) return 'Set a parent code first.';
  if (!deviceIsParent()) return 'Only a parent’s device can do this.';
  if (!reader) return 'Say whose device it will be.';
  if (!chooseReader(reader)) return 'The reader could not be saved.';
  // The reader is marked as a kid, which is what a parent's home page goes by (kidsGlance).
  if (typeof saveProfile === 'function')
    saveProfile({ kid: true, ...(mark ? { face: mark } : {}) });
  makeKidDevice();
  return '';
}
/**
 * The kids at a glance, for a parent's home page: [{ name, words }], a line for each reader
 * a device was handed to. It says what they are reading, how their year is going against
 * their goal when they have one, and whether a note of theirs is waiting. Nothing on a
 * kid's device, or while there is no code.
 */
function kidsGlance(records = lendable(), today = localDay()) {
  if (!parentLock() || !deviceIsParent()) return [];
  const year = Number(today.slice(0, 4)),
    waiting = parentNotes().filter((n) => !n.answer),
    plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  return knownReaders()
    .filter((name) =>
      (state.profiles || []).some((p) => p.reader === readerKey(name) && p.kid === true),
    )
    .map((name) => {
      const key = readerKey(name),
        reading = records.filter((r) =>
          (r.readers || []).some((n) => readerKey(n.name) === key && n.status === 'Reading'),
        ),
        done = booksFinishedIn(state.history, records, year, name).length,
        goal = (state.goals || []).find((g) => g.reader === key && g.year === year && !g.set),
        notes = waiting.filter((n) => readerKey(n.from) === key).length;
      return {
        name,
        words: [
          reading.length
            ? 'Reading ' +
              copyTitle(reading[0]) +
              (reading.length > 1 ? ' and ' + (reading.length - 1) + ' more' : '')
            : 'Nothing on the go',
          goal
            ? done + ' of ' + goal.target + ' books this year'
            : plural(done, 'book', 'books') + ' finished this year',
          notes ? plural(notes, 'note', 'notes') + ' waiting' : '',
        ]
          .filter(Boolean)
          .join(' \u00b7 '),
      };
    });
}

// ---- Notes to a parent ---------------------------------------------------------------------------
// A kid's device that is refused may leave a note instead: what it wanted, in a line. The
// note shows on every parent's device until one of them answers it, and the answer shows
// where it was asked until it has been seen. Notes are entries in the history: an 'ask',
// and an 'answer' that names it and says how: 'done', 'no', or 'seen' to put it away.
/**
 * Every note that is not put away, the oldest first:
 * [{ ask, from, text, id, at, answer }], where `answer` is 'done', 'no' or '' while it waits.
 */
function parentNotes(history = state.history) {
  const answers = new Map();
  for (const h of history)
    if (h?.action === 'answer' && typeof h.ask === 'string') {
      const had = answers.get(h.ask) || { how: '', seen: false };
      if (h.how === 'seen') had.seen = true;
      else if (h.how === 'done' || h.how === 'no') had.how = h.how;
      answers.set(h.ask, had);
    }
  return history
    .filter(
      (h) =>
        h?.action === 'ask' &&
        typeof h.ask === 'string' &&
        typeof h.text === 'string' &&
        h.text.trim() &&
        !answers.get(h.ask)?.seen,
    )
    .map((h) => ({
      ask: h.ask,
      from: typeof h.from === 'string' ? h.from : '',
      text: h.text.trim().slice(0, 300),
      id: typeof h.id === 'string' ? h.id : '',
      at: h.at,
      answer: answers.get(h.ask)?.how || '',
    }));
}
/** Leaves a note for a parent, about a copy when `id` names one. Returns whether it was saved. */
function leaveNote(text, id = '') {
  const words = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
  if (!words) return false;
  const next = structuredClone(state);
  next.history.push({
    action: 'ask',
    ask: crypto.randomUUID(),
    ...(id && state.records.some((r) => r.id === id) ? { id } : {}),
    from: devicePref('reader') || '',
    text: words,
    at: new Date().toISOString(),
  });
  return commit(next);
}
/** Answers a note ('done' or 'no', a parent's to say), or puts it away ('seen'). */
function answerNote(ask, how) {
  if (!['done', 'no', 'seen'].includes(how) || !parentNotes().some((n) => n.ask === ask))
    return false;
  const next = structuredClone(state);
  next.history.push({ action: 'answer', ask, how, at: new Date().toISOString() });
  return commit(next);
}
/**
 * The notes this device has something to do about: { toAnswer, mine }. A parent's device
 * answers the ones that wait; any device shows its own reader's, with the answer once
 * there is one. A device that is nobody's shows those nobody signed.
 */
function notesHere(reader = devicePref('reader') || '') {
  const own = readerKey(reader),
    notes = parentLock() ? parentNotes() : [];
  return {
    toAnswer: deviceIsParent() ? notes.filter((n) => !n.answer) : [],
    mine: notes.filter((n) => readerKey(n.from) === own && (n.answer || !deviceIsParent())),
  };
}

// ---- On the page ---------------------------------------------------------------------------------
/** Marks the page as a kid's device or a parent's, for what the stylesheet leaves off. */
let roleDrawn = null;
function drawDeviceRole() {
  roleDrawn = deviceIsParent();
  document.body?.classList.toggle('kid-device', !roleDrawn);
  if (view === 'profile') drawParentCard();
}
// An opening that has an end ends by itself: the page is looked at again now and then.
if (typeof setInterval === 'function')
  setInterval(() => {
    if (appLocked || roleDrawn === null) return;
    if (deviceIsParent() !== roleDrawn) {
      render();
      if (!roleDrawn) toast('This is a kid’s device again.');
    } else if (parentMinutesLeft() && typeof drawReaderChip === 'function') drawReaderChip();
  }, 10000);
/**
 * Opens the way past a refusal: the code, or a note for a parent. `what` is what was
 * refused, which the note starts from.
 */
function openParentCode(what = '') {
  if (deviceIsParent()) return;
  const dialog = $('#parent-dialog'),
    form = $('#parent-form'),
    note = $('#note-form');
  // The copy whose page is open, if one is: the note is about it.
  const open = $('#detail').open ? $('#detail-body').querySelector('.detail-marks') : null,
    copy = open && state.records.find((r) => r.id === open.dataset.for);
  $('#parent-why').textContent = what ? what + ' needs a parent.' : '';
  $('#parent-note').textContent = '';
  form.elements.code.value = '';
  form.elements.how.value = '10';
  note.dataset.copy = copy ? copy.id : '';
  note.elements.text.value = what ? what + (copy ? ': ' + copyTitle(copy) : '') : '';
  $('#note-said').textContent = '';
  if (!dialog.open) dialog.showModal();
  form.elements.code.focus();
}
$('#note-form').onsubmit = (e) => {
  e.preventDefault();
  const form = e.target;
  if (!leaveNote(form.elements.text.value, form.dataset.copy)) {
    $('#note-said').textContent = 'Say in a few words what you would like.';
    return;
  }
  $('#parent-dialog').close();
  render();
  toast('Your note is with the parents now.');
};
$('#parent-form').onsubmit = async (e) => {
  e.preventDefault();
  const form = e.target,
    button = form.querySelector('button');
  if (button.disabled) return;
  button.disabled = true;
  $('#parent-note').textContent = 'Checking…';
  let problem;
  try {
    problem = await enterParentCode(
      form.elements.code.value.trim(),
      Number(form.elements.how.value) || 0,
    );
  } catch {
    problem = 'The code could not be checked on this device.';
  }
  button.disabled = false;
  form.elements.code.value = '';
  $('#parent-note').textContent = problem;
  if (problem) return form.elements.code.focus();
  $('#parent-dialog').close();
  render();
  const minutes = parentMinutesLeft();
  toast(
    minutes
      ? 'Unlocked for ' + minutes + ' minutes. Then it is a kid’s device again.'
      : 'This is a parent’s device now.',
  );
};
/**
 * In the list of readers the face in the header opens: what kind of device this is, and
 * the one thing to do about it.
 */
function drawReaderRole() {
  const box = $('#reader-role'),
    minutes = parentMinutesLeft();
  box.hidden = !parentLock();
  box.innerHTML = !parentLock()
    ? ''
    : !deviceIsParent()
      ? '<span>This is a kid’s device.</span><button type="button" class="chip" data-role="enter">Enter the parent code</button>'
      : '<span>' +
        (minutes
          ? 'Unlocked for ' + minutes + (minutes === 1 ? ' more minute.' : ' more minutes.')
          : 'This is a parent’s device.') +
        '</span><button type="button" class="chip" data-role="kid">' +
        (minutes ? 'Lock it now' : 'Make it a kid’s device') +
        '</button>';
}
$('#reader-role').onclick = (e) => {
  const action = e.target.closest('button[data-role]')?.dataset.role;
  if (!action) return;
  $('#reader-dialog').close();
  if (action === 'enter') return openParentCode();
  makeKidDevice();
  render();
  toast('This is a kid’s device now.');
};
/** The card on Profile, under This device: what there is to do about the code here. */
function drawParentCard() {
  const lock = parentLock(),
    parent = deviceIsParent(),
    card = $('#parent-card'),
    // Drawn again only when what it says has changed, so a code being typed is left alone.
    timed = !!parentMinutesLeft(),
    saying =
      (lock ? lock.key : '') + '|' + parent + '|' + timed + '|' + (devicePref('reader') || '');
  if (card.dataset.saying === saying) return;
  card.dataset.saying = saying;
  const field = (name, label) =>
    '<label>' +
    label +
    '<input name="' +
    name +
    '" class="code-input" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" required></label>';
  const what =
    'A kid’s device can read and search everything and keep what is its reader’s own: their reading, ratings, bookmarks, goals and wishes. It cannot change the library itself.';
  card.innerHTML = !lock
    ? '<p>There is no parent code, so every device can change the library.</p><p class="small">' +
      'With a code, every device is a kid’s device until the code is entered on it. ' +
      what +
      '</p><form data-code="set">' +
      field('code', 'A code of six digits') +
      field('again', 'The same again') +
      '<button>Set the parent code</button></form>'
    : parent
      ? '<p><strong>This is a parent’s device' +
        (timed ? ' for now' : '') +
        '.</strong> It can change the library' +
        (timed ? ', and is a kid’s device again when the time is up.' : '.') +
        '</p><p><button type="button" class="chip bookcase-done" data-code="kid">' +
        (timed ? 'Lock it now' : 'Make it a kid’s device') +
        '</button></p><form data-code="hand" class="hand-form"><h3>Hand it to a kid</h3><p class="small">In one step: the device becomes theirs, and a kid’s device. A new name becomes a new reader.</p><label>Whose it will be<input name="kid" list="reader-names" maxlength="80" autocomplete="off" required></label><div class="look-options" role="group" aria-label="Their face">' +
        ['', ...faceMarks]
          .map(
            (mark, i) =>
              '<button type="button" class="look-option" data-mark="' +
              esc(mark) +
              '" aria-pressed="' +
              (i === 0) +
              '">' +
              esc(mark || 'As it is') +
              '</button>',
          )
          .join('') +
        '</div><button>Make it theirs</button></form>' +
        '<details><summary>Change or remove the code</summary><p class="small">A new code makes every other device a kid’s device until it is entered there.</p><form data-code="set">' +
        field('code', 'A new code of six digits') +
        field('again', 'The same again') +
        '<button>Change the code</button></form><p><button type="button" class="chip" data-code="remove">Remove the code</button></p></details>'
      : '<p><strong>This is a kid’s device.</strong> ' +
        what +
        '</p><p><button type="button" class="chip bookcase-done" data-code="enter">Enter the parent code</button></p>';
  $('#parent-card-note').textContent = '';
}
$('#parent-card').onsubmit = async (e) => {
  const hand = e.target.closest('form[data-code="hand"]');
  if (hand) {
    e.preventDefault();
    const name = hand.elements.kid.value.trim(),
      problem = handToKid(
        name,
        hand.querySelector('[data-mark][aria-pressed="true"]')?.dataset.mark,
      );
    $('#parent-card-note').textContent = problem;
    if (problem) return;
    if ($('#whoami')) $('#whoami').value = name;
    render();
    toast('This device is ' + name + '’s now, and a kid’s device.', { timeout: 8000 });
    return;
  }
  const form = e.target.closest('form[data-code="set"]');
  if (!form) return;
  e.preventDefault();
  const button = form.querySelector('button');
  if (button.disabled) return;
  button.disabled = true;
  const changing = !!parentLock();
  $('#parent-card-note').textContent = 'Saving…';
  let problem;
  try {
    problem = await setParentCode(form.elements.code.value, form.elements.again.value);
  } catch {
    problem = 'The code could not be made on this device.';
  }
  button.disabled = false;
  if (problem) {
    $('#parent-card-note').textContent = problem;
    return;
  }
  render();
  toast(
    changing
      ? 'The parent code is changed. Other devices need the new one.'
      : 'The parent code is set. This is a parent’s device; every other device is a kid’s until the code is entered on it.',
    { timeout: 9000 },
  );
};
$('#parent-card').onclick = (e) => {
  // The face to give a kid: one is pressed at a time.
  const mark = e.target.closest('.hand-form [data-mark]');
  if (mark) {
    for (const other of mark.parentElement.children)
      other.setAttribute('aria-pressed', String(other === mark));
    return;
  }
  const action = e.target.closest('button[data-code]')?.dataset.code;
  if (action === 'enter') openParentCode();
  else if (action === 'kid') {
    makeKidDevice();
    render();
    toast('This is a kid’s device now.');
  } else if (
    action === 'remove' &&
    confirm('Remove the parent code? Every device will be able to change the library.')
  ) {
    if (removeParentCode()) toast('The parent code is removed.');
    render();
  }
};
