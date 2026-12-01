'use strict';
// Each page has its own address: #/ is the home screen, #/store is Bookstore
// mode, and so on. The home screen links to every page and every page links
// back. Addresses from before the home screen existed (#store) still work.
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
function screenFor(hash) {
  // A printed shelf label (#shelf=P01) opens its shelf check over the collection.
  if (hash.startsWith('#shelf=')) return 'catalog';
  const name = hash.replace(/^#\/?/, '');
  return Object.hasOwn(screens, name) ? name : 'home';
}
function selectView(name) {
  view = Object.hasOwn(screens, name) ? name : 'home';
  page = 0;
  const home = view === 'home';
  const browsing = view === 'catalog' || view === 'pretty';
  $('#brand').hidden = !home;
  $('#back-home').hidden = home;
  $('#screen-title').hidden = home;
  $('#screen-title').textContent = screens[view];
  document.title = home ? siteTitle : screens[view] + ' · ' + siteTitle;
  $('#home').hidden = !home;
  $('.tools').hidden = !browsing;
  $('#catalog').hidden = !browsing;
  $('#bookstore').hidden = view !== 'store';
  $('#reading').hidden = view !== 'reading';
  $('#loans').hidden = view !== 'loans';
  $('#history').hidden = view !== 'history';
  $('#backup-page').hidden = view !== 'backup';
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
$('#catalog-scan').onclick = () => {
  navigate('store');
  startBookCamera();
};
window.addEventListener('hashchange', () => showScreen(screenFromAddress()));
selectView(screenFromAddress());
