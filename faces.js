'use strict';
// A face for each reader, and the chip in the header that says who the device is set to.
//
// A face is a small coloured circle with a mark in it: the reader's initial until they
// choose something else. It stands beside the reader's name wherever the library speaks
// of them. A reader chooses their own mark and colour on the Profile page; the choice
// is part of their profile, so it is the same on every device.
//
// The chip in the header shows the face of whoever the device is set to. Pressing it
// lists the readers the library knows, and one press changes whose device this is, or
// gives it back to the whole family.

// The marks offered besides the reader's own initial, and how many colours there are.
const faceMarks = ['🦊', '🐻', '🐼', '🦉', '🐱', '🐶', '🐸', '🦄', '🌙', '⭐', '🌻', '📚'];
const faceColours = 8;
/**
 * A reader's face: { mark, colour }. Their own choice where they made one; otherwise
 * their initial, in a colour their name decides, so it is the same everywhere.
 */
function readerFace(name) {
  const key = readerKey(name || ''),
    profile = key ? profileOf(key) : null,
    initial = (String(name || '').trim()[0] || '?').toUpperCase();
  let n = 0;
  for (const c of key) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return {
    mark: (typeof profile?.face === 'string' && profile.face) || initial,
    colour:
      Number.isInteger(profile?.faceColour) &&
      profile.faceColour >= 0 &&
      profile.faceColour < faceColours
        ? profile.faceColour
        : n % faceColours,
  };
}
/** A reader's face as a small circle. With no reader, the whole family's. */
function faceHtml(name) {
  if (!String(name || '').trim())
    return '<span class="face face-family" aria-hidden="true"><svg class="ui-icon" focusable="false"><use href="#icon-collection"></use></svg></span>';
  // A photo, when the reader chose one and this device has it (personal.js).
  const photo = typeof facePhoto === 'function' ? facePhoto(name) : '';
  if (photo)
    return (
      '<span class="face face-photo" aria-hidden="true"><img src="' + photo + '" alt=""></span>'
    );
  const face = readerFace(name);
  return (
    '<span class="face face-' + face.colour + '" aria-hidden="true">' + esc(face.mark) + '</span>'
  );
}
// The readers' names, worked out once for each state of the library.
let namesFor = { state: null, names: [] };
function readerNames() {
  if (namesFor.state !== state) namesFor = { state, names: knownReaders() };
  return namesFor.names;
}
/** The face of the reader a line of text begins with, as the activity list's lines do; or ''. */
function faceForText(text) {
  const name = readerNames()
    .filter((n) => text.startsWith(n + ' ') || text.startsWith(n + '’'))
    .sort((a, b) => b.length - a.length)[0];
  return name ? faceHtml(name) + ' ' : '';
}

// ---- The chip in the header ------------------------------------------------------------
function drawReaderChip() {
  const reader = devicePref('reader') || '',
    chip = $('#reader-chip');
  // A kid's device carries a lock; one opened for a while, the minutes it has left
  // (parent-code.js).
  const coded = typeof parentLock === 'function' && !!parentLock(),
    kid = coded && !deviceIsParent(),
    minutes = coded ? parentMinutesLeft() : 0;
  chip.hidden = appLocked;
  chip.innerHTML =
    faceHtml(reader) +
    (kid
      ? '<span class="chip-lock" aria-hidden="true"><svg class="ui-icon" focusable="false"><use href="#icon-lock"></use></svg></span>'
      : minutes
        ? '<span class="chip-lock chip-minutes" aria-hidden="true">' + minutes + 'm</span>'
        : '') +
    '<span>' +
    esc(reader || 'Family') +
    '</span>';
  chip.title =
    (reader ? 'This device is ' + reader + '’s.' : 'This device is the whole family’s.') +
    (kid
      ? ' It is a kid’s device. Press to enter the parent code.'
      : minutes
        ? ' Unlocked for ' + minutes + ' more minutes.'
        : reader
          ? ' Press to change.'
          : ' Press to say who is using it.');
}
function drawReaderChoices() {
  const reader = readerKey(devicePref('reader') || '');
  const choice = (name, label) =>
    '<button type="button" class="reader-choice" data-reader="' +
    esc(name) +
    '" aria-pressed="' +
    (readerKey(name) === reader) +
    '">' +
    faceHtml(name) +
    '<span>' +
    esc(label) +
    '</span></button>';
  $('#reader-choices').innerHTML =
    readerNames()
      .map((name) => choice(name, name))
      .join('') + choice('', 'The whole family');
}
/** Sets whose device this is, from the chip. */
function switchReader(name) {
  if (!chooseReader(name)) return;
  if ($('#whoami')) $('#whoami').value = name.trim();
  $('#reader-dialog').close();
  render();
  toast(
    name.trim()
      ? 'This device is now ' + name.trim() + '’s.'
      : 'This device is the whole family’s again.',
  );
}
$('#reader-chip').onclick = () => {
  // On a kid's device that is already someone's, the face leads to the parent code: whose
  // it is takes a parent to change.
  if (typeof deviceIsParent === 'function' && !deviceIsParent() && devicePref('reader'))
    return openParentCode();
  drawReaderChoices();
  if (typeof drawReaderRole === 'function') drawReaderRole();
  $('#reader-new').elements.name.value = '';
  $('#reader-dialog').showModal();
};
$('#reader-choices').onclick = (e) => {
  const button = e.target.closest('[data-reader]');
  if (button) switchReader(button.dataset.reader);
};
$('#reader-new').onsubmit = (e) => {
  e.preventDefault();
  const name = e.target.elements.name.value.trim();
  if (name) switchReader(name);
};

// ---- Choosing a face (the Profile page) ---------------------------------------------------
function drawFacePicker() {
  const reader = devicePref('reader') || '',
    box = $('#face-picker');
  box.hidden = !reader;
  if (!reader) return;
  const face = readerFace(reader),
    initial = reader.trim()[0].toUpperCase(),
    pictured = typeof facePhoto === 'function' && !!facePhoto(reader),
    listed = [initial, ...faceMarks].includes(face.mark);
  box.innerHTML =
    '<h2>Your face</h2><p class="small">It stands beside your name wherever the library mentions you, on every device.</p><div class="face-now">' +
    faceHtml(reader) +
    '<span>' +
    esc(reader) +
    '</span></div><div class="look-options" role="group" aria-label="Mark">' +
    [initial, ...faceMarks]
      .map(
        (mark, i) =>
          '<button type="button" class="look-option" data-mark="' +
          esc(i ? mark : '') +
          '" aria-pressed="' +
          (!pictured && face.mark === mark) +
          '">' +
          esc(mark) +
          '</button>',
      )
      .join('') +
    '</div><form class="face-own" data-face-own><label>Or any emoji<input name="mark" maxlength="8" autocomplete="off" placeholder="🙂" value="' +
    esc(!pictured && !listed ? face.mark : '') +
    '"></label><button>Use it</button></form><p class="face-photo-row"><label class="chip face-photo-pick">' +
    (pictured ? 'Another photo' : 'Use a photo') +
    '<input type="file" accept="image/*" capture="user" data-face-file hidden></label>' +
    (pictured
      ? '<button type="button" class="chip chip--plain" data-face-mark>Use the mark instead</button>'
      : '') +
    '</p><p class="small" role="status" data-face-said></p><div class="look-options" role="group" aria-label="Colour">' +
    Array.from(
      { length: faceColours },
      (_, i) =>
        '<button type="button" class="look-option face-swatch" data-colour="' +
        i +
        '" aria-pressed="' +
        (face.colour === i) +
        '" aria-label="Colour ' +
        (i + 1) +
        '"><span class="face face-' +
        i +
        '" aria-hidden="true"></span></button>',
    ).join('') +
    '</div>';
}
$('#face-picker').onclick = (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  // A mark takes the place of a photo, if there was one.
  if (button.dataset.mark !== undefined)
    saveProfile({ face: button.dataset.mark, facePhoto: false });
  else if (button.hasAttribute('data-face-mark')) saveProfile({ facePhoto: false });
  else if (button.closest('[data-face-own]')) return;
  else if (button.dataset.colour !== undefined)
    saveProfile({ faceColour: Number(button.dataset.colour) });
  else return;
  render();
};
// Any emoji, typed; or a photo, cut square and made small (personal.js).
$('#face-picker').onsubmit = (e) => {
  const form = e.target.closest('[data-face-own]');
  if (!form) return;
  e.preventDefault();
  const mark = form.elements.mark.value.trim();
  if (!mark) return;
  saveProfile({ face: mark.slice(0, 8), facePhoto: false });
  render();
};
$('#face-picker').onchange = async (e) => {
  const input = e.target.closest('[data-face-file]'),
    file = input?.files[0];
  if (!file) return;
  const said = $('#face-picker').querySelector('[data-face-said]');
  if (said) said.textContent = 'Making it your face…';
  const problem = await saveFacePhoto(file);
  input.value = '';
  render();
  const now = $('#face-picker').querySelector('[data-face-said]');
  if (now) now.textContent = problem;
};
