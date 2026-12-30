'use strict';
// Each page has its own address: #/ is the home screen, #/store is Bookstore
// mode, and so on. Addresses from before the home screen existed (#store) still work.
//
// The bar at the bottom of the screen holds the main pages and, under More, the
// rest. The settings button in the header leads to the housekeeping pages, each
// of which links back to Settings.
//
// Until someone signs in, every address shows the sign-in screen instead. Signing in
// then opens the page that was asked for.
const siteTitle = document.title;
// Page name -> the title shown at the top of that page. Home has its own heading.
const screens = {
  home: '',
  catalog: 'The collection',
  pretty: 'Bookcases',
  store: 'Bookstore mode',
  reading: 'Reading room',
  loans: 'Out on loan',
  activity: 'Latest activity',
  bookmarks: 'Bookmarks',
  series: 'Series',
  review: 'Year in review',
  tidy: 'Loose ends',
  libraries: 'Other libraries',
  wishes: 'Wish list',
  explore: 'Explore',
  join: 'Add a device',
  settings: 'Settings',
  checkup: 'Check-up',
  profile: 'Profile',
  history: 'Corrections & archives',
  backup: 'Backups & sharing',
};
// The pages under More in the bottom bar, and the ones Settings leads to.
const morePages = [
  'bookmarks',
  'wishes',
  'series',
  'pretty',
  'reading',
  'review',
  'tidy',
  'libraries',
];
const settingsPages = ['checkup', 'profile', 'activity', 'backup', 'join', 'history'];
// The page to open once the library is unlocked.
let wantedScreen = 'home';
function screenFor(hash) {
  // A printed shelf label (#shelf=P01) opens its shelf check over the collection.
  if (hash.startsWith('#shelf=')) return 'catalog';
  const name = hash.replace(/^#\/?/, '');
  // The charts that were the Insights page are the review's "All time" (review.js).
  if (name === 'insights') {
    reviewAll = true;
    return 'review';
  }
  if (name === 'review') reviewAll = false;
  return Object.hasOwn(screens, name) ? name : 'home';
}
function selectView(name) {
  const asked = Object.hasOwn(screens, name) ? name : 'home';
  if (appLocked) wantedScreen = asked;
  view = appLocked ? 'signin' : asked;
  // The Collection opens as far down as it was left (endless.js).
  page = typeof collectionPlacePage === 'function' ? collectionPlacePage(view) : 0;
  const home = view === 'home',
    signin = view === 'signin';
  const browsing = view === 'catalog' || view === 'pretty';
  const title = signin ? 'Sign in' : screens[view];
  // The sign-in screen has no header; the library's mark sits above the form instead.
  $('header').hidden = signin;
  $('#signin-mark').hidden = !signin;
  // A page reached from Settings shows the way back there in place of the library's name.
  const underSettings = settingsPages.includes(view);
  $('#brand').hidden = underSettings;
  $('#back-link').hidden = !underSettings;
  $('#open-settings').toggleAttribute('aria-current', view === 'settings' || underSettings);
  // The bottom bar marks where you are; a page under More marks More.
  $('#tabbar').hidden = signin;
  for (const tab of document.querySelectorAll('.tab[data-tab]'))
    if (tab.dataset.tab === view) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  $('#tab-more').toggleAttribute('aria-current', view === 'explore' || morePages.includes(view));
  $('#screen-title').hidden = home;
  // On the sign-in screen the title is for screen readers only: the form says it all.
  // So it is on the Collection page, where the collection's own name is the heading.
  $('#screen-title').classList.toggle('visually-hidden', signin || view === 'catalog');
  document.body.classList.toggle('signing-in', signin);
  $('#screen-title').textContent = title;
  document.title = home ? siteTitle : title + ' · ' + siteTitle;
  $('#home').hidden = !home;
  $('.tools').hidden = !browsing;
  $('#catalog').hidden = !browsing;
  $('#bookstore').hidden = view !== 'store';
  $('#reading').hidden = view !== 'reading';
  $('#loans').hidden = view !== 'loans';
  $('#activity').hidden = view !== 'activity';
  $('#wishes').hidden = view !== 'wishes';
  $('#explore').hidden = view !== 'explore';
  $('#join').hidden = view !== 'join';
  $('#bookmarks').hidden = view !== 'bookmarks';
  $('#series').hidden = view !== 'series';
  $('#review').hidden = view !== 'review';
  $('#tidy').hidden = view !== 'tidy';
  $('#libraries').hidden = view !== 'libraries';
  $('#settings').hidden = view !== 'settings';
  $('#profile').hidden = view !== 'profile';
  $('#history').hidden = view !== 'history';
  $('#checkup').hidden = view !== 'checkup';
  $('#backup-page').hidden = view !== 'backup';
  // The sign-in form is the same one Backups & sharing uses to connect.
  $('#sync-panel').hidden = !signin && view !== 'backup';
  // Signing in shows the bare form; the explanations come with the library.
  for (const id of ['sync-heading', 'sync-intro', 'sync-help', 'sync-now', 'sync-off'])
    document.getElementById(id).hidden = signin;
  if (view !== 'store') {
    stopBookCamera();
    cancelLookup();
  }
  if (view === 'reading') {
    updateReadingMenus();
    drawPicks();
  }
  if (view === 'history') renderHistory();
  // What is kept of the linked libraries is shown, and looked at again (libraries.js).
  if (view === 'libraries' && typeof openLibrariesPage === 'function') openLibrariesPage();
  if (view === 'profile') {
    // The names to choose from are the readers the library already knows.
    updateReadingMenus();
    $('#whoami').value = devicePref('reader') || '';
  }
  render();
}
// Shows a page from its top, and moves focus to its heading so screen readers announce it.
// A different page slides in: from the right going deeper, from the left going back
// (home, or from one of its pages to Settings).
// The stylesheet leaves the movement out for anyone who has asked for reduced motion.
function showScreen(name) {
  const from = view;
  // Leaving the activity page: what was marked new there has now been seen.
  if (from === 'activity' && name !== from) activitySeen();
  // Each visit to the home page shuffles its strip of new arrivals afresh.
  if (name === 'home' && from !== 'home') newHomeVisit();
  if (typeof keepCollectionPlace === 'function') keepCollectionPlace(name);
  selectView(name);
  if (view !== from) {
    const main = $('main');
    delete main.dataset.enter;
    // Reading a layout value restarts the animation when two changes follow closely.
    void main.offsetWidth;
    const back =
      view === 'home' ||
      (view === 'settings' && settingsPages.includes(from)) ||
      (view === 'explore' && morePages.includes(from));
    main.dataset.enter = back ? 'back' : 'forward';
  }
  window.scrollTo(0, 0);
  if (typeof returnToCollectionPlace === 'function') returnToCollectionPlace();
  // The first visit to a page whose rows swipe: one of them shows how (gestures.js).
  if (typeof nudgeSoon === 'function') nudgeSoon();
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
// A sealed device is opened by signing in before the app starts (boot.js), so the
// library arrives here already open. A device not yet sealed shows the sign-in
// screen until GitHub accepts the password, which is also when it is sealed.

/** Opens the library, on the page that was asked for before signing in. */
function unlockApp() {
  if (!appLocked) return;
  appLocked = false;
  showScreen(wantedScreen);
  // A shelf label's address waited behind the sign-in screen.
  shelfRoute();
}
/**
 * Closes the library again. A sealed device forgets its key by reloading the page,
 * which returns to the sign-in screen with nothing readable left in memory.
 */
function lockApp() {
  if (appLocked) return;
  if (deviceVault.status === 'open') {
    location.reload();
    return;
  }
  appLocked = true;
  document.querySelectorAll('dialog[open]').forEach((dialog) => dialog.close());
  showScreen(view);
}

$('#catalog-scan').onclick = () => {
  navigate('store');
  startBookCamera();
};
window.addEventListener('hashchange', () => showScreen(screenFromAddress()));
selectView(screenFromAddress());
// A printed shelf label may be what opened the library.
shelfRoute();
