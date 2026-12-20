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
/** The bar that offers the new release, and the lines in Settings. */
function drawUpdate(words) {
  $('#update-bar').hidden = !newVersion || newVersion.id === updatePutOff;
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
  location.reload();
}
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
// Soon after opening, whenever the library comes back into view after a while, and every
// half hour that it stays open.
if (runningVersion && typeof setInterval === 'function' && /^https?:$/.test(location.protocol)) {
  setTimeout(() => void checkForUpdate(), 8000);
  setInterval(() => void checkForUpdate(), 1800000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - updateChecked > 600000) void checkForUpdate();
  });
}
