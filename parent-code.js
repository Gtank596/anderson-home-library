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
 * code; with one, a device that was opened with that very code.
 */
function deviceIsParent() {
  const lock = parentLock();
  return !lock || devicePref('parentOf') === lock.key;
}

// ---- What a kid's device may save ----------------------------------------------------------------
// The kinds of history entry that go with what it may save.
const kidHistory = ['reader note', 'read before', 'reader pick', 'family activity', 'undo'];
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
  ])
    if (changed(part).length) return words;
  // The history may only grow, and by what goes with the above.
  const was = before.history || [],
    now = after.history || [];
  if (now.length < was.length) return 'Changing the history';
  for (const entry of now.slice(was.length))
    if (!kidHistory.includes(entry?.action))
      return entry?.action === 'shelf check'
        ? 'Checking a shelf'
        : entry?.action === 'create reader'
          ? 'Adding a reader'
          : 'Changing the library';
  return '';
}
/** Says that something needs a parent, and offers to enter the code. */
function askParent(what = 'That') {
  toast(what + ' needs a parent.', {
    kind: 'problem',
    action: 'Enter the code',
    onAction: () => openParentCode(),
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
/** Tries a code on this device. Resolves to '' when it opened it, or what went wrong. */
async function enterParentCode(code) {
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
}

// ---- On the page ---------------------------------------------------------------------------------
/** Marks the page as a kid's device or a parent's, for what the stylesheet leaves off. */
function drawDeviceRole() {
  document.body?.classList.toggle('kid-device', !deviceIsParent());
  if (view === 'profile') drawParentCard();
}
function openParentCode(why = '') {
  if (deviceIsParent()) return;
  const dialog = $('#parent-dialog'),
    form = $('#parent-form');
  $('#parent-why').textContent = why;
  $('#parent-note').textContent = '';
  form.elements.code.value = '';
  if (!dialog.open) dialog.showModal();
  form.elements.code.focus();
}
$('#parent-form').onsubmit = async (e) => {
  e.preventDefault();
  const form = e.target,
    button = form.querySelector('button');
  if (button.disabled) return;
  button.disabled = true;
  $('#parent-note').textContent = 'Checking…';
  let problem;
  try {
    problem = await enterParentCode(form.elements.code.value.trim());
  } catch {
    problem = 'The code could not be checked on this device.';
  }
  button.disabled = false;
  form.elements.code.value = '';
  $('#parent-note').textContent = problem;
  if (problem) return form.elements.code.focus();
  $('#parent-dialog').close();
  render();
  toast('This is a parent’s device now.');
};
/** The card on Profile, under This device: what there is to do about the code here. */
function drawParentCard() {
  const lock = parentLock(),
    parent = deviceIsParent(),
    card = $('#parent-card'),
    // Drawn again only when what it says has changed, so a code being typed is left alone.
    saying = (lock ? lock.key : '') + '|' + parent;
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
      ? '<p><strong>This is a parent’s device.</strong> It can change the library.</p>' +
        '<p><button type="button" class="chip bookcase-done" data-code="kid">Make it a kid’s device</button></p>' +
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
