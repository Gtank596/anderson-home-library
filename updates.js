'use strict';
// Noticing a new release, and taking it.
//
// The app keeps a copy of itself on the device, so that it opens without a connection. A
// new release therefore reaches a device a little after it is published, and without a
// word: the page that is open goes on being the old one. So the app looks now and then at
// the published version.js, and when it carries another stamp than its own, says so and
// offers to reload. Settings shows which release this device is running.

/** The stamp in the text of a version.js: { id, at }, or null. */
function versionFrom(text) {
  const found =
    /appVersion\s*=\s*\{\s*id:\s*'([0-9a-f]{6,64})',\s*at:\s*'([0-9T:.Z-]{10,30})'/.exec(
      String(text),
    );
  return found ? { id: found[1], at: found[2] } : null;
}
/** A release in words: the day and time it was made, and the start of its stamp. */
function versionWords(version) {
  if (!version) return 'not known';
  const made = new Date(version.at);
  return (
    (isNaN(made)
      ? version.at
      : made.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })) +
    ' · ' +
    version.id.slice(0, 7)
  );
}
const runningVersion = typeof appVersion === 'object' ? appVersion : null;
// The release found to be newer than this one, the one the reader said "later" to, and
// when the published stamp was last read.
let newVersion = null,
  updatePutOff = '',
  updateChecked = 0;
/** Whether a published stamp is another release than the one running. */
const isNewer = (published, running = runningVersion) =>
  !!published && !!running && published.id !== running.id;
/** Reads the published stamp. Quietly: without a connection there is nothing to say. */
async function checkForUpdate(asked = false) {
  updateChecked = Date.now();
  let words = '';
  try {
    const response = await fetch('version.js?at=' + updateChecked, { cache: 'no-store' });
    const published = response.ok ? versionFrom(await response.text()) : null;
    if (isNewer(published)) newVersion = published;
    else if (published) words = 'This is the newest version.';
    else words = 'The published version could not be read.';
  } catch {
    words = 'The published version could not be reached.';
  }
  if (asked) updatePutOff = '';
  drawUpdate(asked ? words : '');
}
// ---- A release this device cannot do without -------------------------------------------------------
// The shared library may have been saved by a newer release than this one, which this one
// then refuses to read (history-store.js). There is nothing to decide: the device takes the
// new release by itself, once nobody is in the middle of something.
let updateNeeded = false,
  // When the page was last touched, so that a reload does not take a word half typed.
  lastTouched = 0;
/** The release this device last took by itself. One it took and is still not running is not taken again. */
const autoTaken = () => {
  try {
    return sessionStorage.getItem('library-auto-update') || '';
  } catch {
    return '';
  }
};
/** Whether nobody is in the middle of something: nothing open, nothing being typed. */
function pageQuiet(now = Date.now(), touched = lastTouched, doc = document) {
  if (doc.querySelector('dialog[open]')) return false;
  const at = doc.activeElement,
    typing = !!at && /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName || '') && !!at.value;
  return !typing && now - touched > 4000;
}
/**
 * Called by the sync when the shared library is from a newer release. Looks for that release
 * and takes it when the page is quiet. True when this device can do so by itself; false
 * when it runs no release it knows, or has taken the newest and still cannot read.
 */
function updateRequired() {
  if (!runningVersion || !/^https?:$/.test(location.protocol)) return false;
  if (newVersion && autoTaken() === newVersion.id) return false;
  if (updateNeeded) return true;
  updateNeeded = true;
  const attempt = async () => {
    if (!newVersion) await checkForUpdate();
    if (!newVersion || autoTaken() === newVersion.id) {
      // Not published yet, or taken already: the bar and the sync say what there is to say.
      updateNeeded = false;
      drawUpdate();
      return;
    }
    drawUpdate();
    if (!pageQuiet()) return void setTimeout(attempt, 3000);
    try {
      sessionStorage.setItem('library-auto-update', newVersion.id);
    } catch {}
    void applyUpdate();
  };
  setTimeout(attempt, 0);
  return true;
}
if (typeof document.addEventListener === 'function')
  for (const kind of ['keydown', 'pointerdown', 'input'])
    document.addEventListener(kind, () => (lastTouched = Date.now()), true);

/** The bar that offers the new release, and the lines in Settings. */
function drawUpdate(words) {
  $('#update-bar').hidden = !newVersion || (!updateNeeded && newVersion.id === updatePutOff);
  $('#update-words').textContent = updateNeeded
    ? 'This device needs the new version to sync. It reloads by itself in a moment.'
    : 'A new version of the library is ready.';
  $('#update-later').hidden = updateNeeded;
  $('#version-line').textContent =
    'This device is running the version of ' +
    versionWords(runningVersion) +
    '.' +
    (newVersion ? ' A newer one is ready: ' + versionWords(newVersion) + '.' : '');
  $('#version-reload').hidden = !newVersion;
  if (words !== undefined) $('#version-status').textContent = words;
}
/**
 * Takes the new release: asks for every file afresh, so that the copy kept on the device is
 * the new one, and reloads. What the library holds is saved as it changes, so nothing is lost.
 */
async function applyUpdate() {
  for (const button of [$('#update-now'), $('#version-reload')]) {
    button.disabled = true;
    button.textContent = 'Getting it…';
  }
  try {
    const home = new URL('index.html', location.href).href,
      page = await fetch(home, { cache: 'reload' }),
      files = page.ok
        ? [...(await page.text()).matchAll(/(?:src|href)="([\w-]+\.(?:js|css))"/g)].map(
            (m) => new URL(m[1], home).href,
          )
        : [];
    // Each is fetched through the offline worker, which saves what the network answers.
    // A slow answer may come after the wait, so the stamp is read again before going on.
    for (let round = 0; round < 3; round++) {
      await Promise.all(files.map((url) => fetch(url, { cache: 'reload' }).catch(() => null)));
      const now = versionFrom(await (await fetch('version.js?at=' + Date.now())).text());
      if (!newVersion || now?.id === newVersion.id) break;
      await new Promise((done) => setTimeout(done, 2000));
    }
  } catch {}
  // The sign-in goes with the reload, so that the library opens again without asking.
  await deviceVault.leaveForReload?.();
  location.reload();
}

// ---- What is new ------------------------------------------------------------------------------------
/** The notes of the releases made after a day ('' for every one), the newest first. */
const notesSince = (seen, notes = typeof releaseNotes === 'object' ? releaseNotes : []) =>
  notes.filter((n) => !seen || n.at > seen).sort((a, b) => b.at.localeCompare(a.at));
/** Shows what changed: since this device last looked, or the last few releases when asked. */
function showWhatsNew(asked = false) {
  const all = notesSince(''),
    seen = devicePref('notesSeen'),
    // A device that has never looked is shown the newest release only.
    fresh = asked ? all.slice(0, 4) : seen ? notesSince(seen) : all.slice(0, 1);
  if (all.length && all[0].at !== seen) setDevicePref('notesSeen', all[0].at);
  if (!fresh.length) return false;
  $('#whats-new-body').innerHTML = fresh
    .map(
      (release) =>
        '<h3>' +
        esc(
          new Date(release.at).toLocaleDateString(undefined, {
            month: 'long',
            day: 'numeric',
          }),
        ) +
        '</h3><ul>' +
        release.notes.map((note) => '<li>' + esc(note) + '</li>').join('') +
        '</ul>',
    )
    .join('');
  if (!$('#whats-new').open) $('#whats-new').showModal();
  return true;
}
$('#whats-new-show').onclick = () => showWhatsNew(true);
$('#whats-new-done').onclick = () => $('#whats-new').close();
$('#update-bar').onclick = (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  if (button.id === 'update-now') void applyUpdate();
  else {
    updatePutOff = newVersion?.id || '';
    drawUpdate();
  }
};
$('#version-check').onclick = () => void checkForUpdate(true);
$('#version-reload').onclick = () => void applyUpdate();
drawUpdate();
// Once the library is open on a release this device has not seen, what changed is shown.
if (runningVersion && typeof setInterval === 'function')
  setTimeout(() => {
    if (!appLocked && !document.querySelector('dialog[open]')) showWhatsNew();
  }, 1500);
// Soon after opening, whenever the library comes back into view after a while, and every
// half hour that it stays open.
if (runningVersion && typeof setInterval === 'function' && /^https?:$/.test(location.protocol)) {
  setTimeout(() => void checkForUpdate(), 8000);
  setInterval(() => void checkForUpdate(), 1800000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - updateChecked > 600000) void checkForUpdate();
  });
}
