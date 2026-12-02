'use strict';
// Each page has its own address: #/ is the home screen, #/store is Bookstore
// mode, and so on. The home screen links to every page and every page links
// back. Addresses from before the home screen existed (#store) still work.
//
// Until someone signs in (see family-sync.js), every address shows the sign-in
// screen instead. Signing in then opens the page that was asked for.
const siteTitle = document.title;
// Page name -> the title shown at the top of that page. Home has its own heading.
const screens = {
  home: '',
  catalog: 'The collection',
  pretty: 'Pretty Side',
  store: 'Bookstore mode',
  reading: 'Reading room',
  loans: 'Out on loan',
  history: 'Corrections & archives',
  backup: 'Backups & sharing',
};
// The page to open once the library is unlocked.
let wantedScreen = 'home';
function screenFor(hash) {
  // A printed shelf label (#shelf=P01) opens its shelf check over the collection.
  if (hash.startsWith('#shelf=')) return 'catalog';
  const name = hash.replace(/^#\/?/, '');
  return Object.hasOwn(screens, name) ? name : 'home';
}
function selectView(name) {
  const asked = Object.hasOwn(screens, name) ? name : 'home';
  if (appLocked) wantedScreen = asked;
  view = appLocked ? 'signin' : asked;
  page = 0;
  const home = view === 'home',
    signin = view === 'signin';
  const browsing = view === 'catalog' || view === 'pretty';
  const title = signin ? 'Sign in' : screens[view];
  // The sign-in screen has no header; the library's mark sits above the form instead.
  $('header').hidden = signin;
  $('#signin-mark').hidden = !signin;
  $('#brand').hidden = !home;
  $('#back-home').hidden = home || signin;
  $('#screen-title').hidden = home;
  // On the sign-in screen the title is for screen readers only: the form says it all.
  $('#screen-title').classList.toggle('visually-hidden', signin);
  document.body.classList.toggle('signing-in', signin);
  $('#screen-title').textContent = title;
  document.title = home ? siteTitle : title + ' · ' + siteTitle;
  $('#home').hidden = !home;
  $('.tools').hidden = !browsing;
  $('#catalog').hidden = !browsing;
  $('#bookstore').hidden = view !== 'store';
  $('#reading').hidden = view !== 'reading';
  $('#loans').hidden = view !== 'loans';
  $('#history').hidden = view !== 'history';
  $('#backup-page').hidden = view !== 'backup';
  // The sign-in form is the same one Backups & sharing uses to connect.
  $('#sync-panel').hidden = !signin && view !== 'backup';
  // Signing in shows the bare form; the explanations and the footer come with the library.
  for (const id of ['sync-heading', 'sync-intro', 'sync-help', 'sync-now', 'sync-off'])
    document.getElementById(id).hidden = signin;
  $('footer').hidden = signin;
  showOfflineEntry();
  if (view !== 'store') {
    stopBookCamera();
    cancelLookup();
  }
  if (view === 'reading') {
    updateReadingMenus();
    drawSeries();
    drawPicks();
  }
  if (view === 'history') renderHistory();
  render();
}
// Shows a page from its top, and moves focus to its heading so screen readers announce it.
function showScreen(name) {
  selectView(name);
  window.scrollTo(0, 0);
  if (document.querySelector('dialog[open]')) return;
  const heading = view === 'home' ? $('#home h1') : $('#screen-title');
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}
const addressOf = (name) => '#/' + (name === 'home' ? '' : name);
function navigate(name) {
  if (location.hash !== addressOf(name)) history.pushState(null, '', addressOf(name));
  showScreen(name);
}
// The page the address bar asks for. An older or unknown address is rewritten in
// the current form, which also stops the browser from scrolling down to the page
// section that happens to share its name (#reading).
function screenFromAddress() {
  const name = screenFor(location.hash);
  if (location.hash && !location.hash.startsWith('#shelf=') && location.hash !== addressOf(name)) {
    history.replaceState(null, '', addressOf(name));
    // The browser may already have that scroll queued; undo it once it has happened.
    setTimeout(() => window.scrollTo(0, 0), 0);
  }
  return name;
}

// ---- Signing in ----------------------------------------------------------
// The library opens once a sign-in to the family's private repository has been
// accepted. This is a screen, not encryption: what the device has saved stays in
// the browser's storage.

/** Opens the library, on the page that was asked for before signing in. */
function unlockApp() {
  if (!appLocked) return;
  appLocked = false;
  showScreen(wantedScreen);
  // A shelf label's address waited behind the sign-in screen.
  shelfRoute();
}
/** Closes the library again and returns to the sign-in screen. */
function lockApp() {
  if (appLocked) return;
  appLocked = true;
  document.querySelectorAll('dialog[open]').forEach((dialog) => dialog.close());
  showScreen(view);
}
// A device that has signed in before may be used without a connection, so the
// library still works in a shop. Edits wait on the device until the next sign-in.
const knownDevice = () =>
  !!state.syncRepo || (!!storedCatalog?.source && storedCatalog.source !== 'backup');
let githubUnreachable = false;
// When offline entry is on offer, Use offline takes the place of Sign In.
function showOfflineEntry() {
  const offline = appLocked && knownDevice() && (navigator.onLine === false || githubUnreachable);
  $('#use-offline').hidden = !offline;
  $('#sync-submit').hidden = offline;
}
/** Called when a sign-in could not reach GitHub at all. */
function offerOffline() {
  githubUnreachable = true;
  showOfflineEntry();
}
$('#use-offline').onclick = () => {
  $('#sync-status').textContent =
    'Offline. Edits are saved on this device. Sign in on Backups & sharing to sync them.';
  unlockApp();
};
window.addEventListener('online', () => {
  githubUnreachable = false;
  showOfflineEntry();
});
window.addEventListener('offline', showOfflineEntry);

$('#catalog-scan').onclick = () => {
  navigate('store');
  startBookCamera();
};
window.addEventListener('hashchange', () => showScreen(screenFromAddress()));
selectView(screenFromAddress());
