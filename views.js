'use strict';
// The parts of the library a reader sets up for themselves, beyond the look (look.js):
//
// - how the Collection is shown: as cards, as a wall of covers, or as a compact list;
// - which filters stand over the Collection, and in what order;
// - which three pages sit in the bottom bar between Home and More.
//
// Each choice is kept in the reader's profile, so it follows them to every device set to
// their name; devices that belong to nobody in particular share one set.

// ---- Three ways to see the Collection -----------------------------------------------------
// Each view's name, and how many copies it shows on a page.
const collectionViews = {
  cards: ['Cards', 24],
  covers: ['Covers', 60],
  list: ['List', 50],
};
/** The view this device's reader has chosen; cards until they choose. */
function collectionView(reader = bookmarkReader()) {
  const chosen = profileOf(reader)?.view;
  return Object.hasOwn(collectionViews, chosen) ? chosen : 'cards';
}
/** How many copies one page of the Collection holds in the view in use. */
const collectionPageSize = () => collectionViews[collectionView()][1];
/** Marks the view in use on its buttons and on every list of cards the Collection has. */
function drawViewSwitch() {
  const mode = collectionView();
  $('#view-switch').innerHTML = Object.entries(collectionViews)
    .map(
      ([key, [label]]) =>
        '<button type="button" class="chip" data-view="' +
        key +
        '" aria-pressed="' +
        (key === mode) +
        '">' +
        label +
        '</button>',
    )
    .join('');
  for (const id of ['#cards', '#custom-cards', '#global-cards'])
    $(id).className = 'cards cards--' + mode;
}
$('#view-switch').onclick = (e) => {
  const key = e.target.closest('[data-view]')?.dataset.view;
  if (!key || key === collectionView()) return;
  saveProfile({ view: key });
  page = 0;
  render();
};

// ---- Pages by number ------------------------------------------------------------------------
/**
 * What stands between the arrows, for page `at` of `pages` (both counted from 0): page
 * numbers, and { from, to } for a run left out. There are always seven places when there
 * are more than seven pages, so nothing moves under the finger from one page to the next.
 */
function pageSlots(at, pages) {
  const run = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i),
    last = pages - 1;
  if (pages <= 7) return run(0, last);
  if (at < 4) return [...run(0, 4), { from: 5, to: last - 1 }, last];
  if (at > last - 4) return [0, { from: 1, to: last - 5 }, ...run(last - 4, last)];
  return [0, { from: 1, to: at - 2 }, at - 1, at, at + 1, { from: at + 2, to: last - 1 }, last];
}
/** What is on a page, from its first copy to its last: "P08 to P11". '' when sorted by rating. */
function pageSpan(records, sort) {
  const field = { shelf: 'Shelf Code', title: 'Title', author: 'Author' }[sort];
  if (!field || !records.length) return '';
  const name = (r) =>
    String(r.data[field] ?? '')
      .trim()
      .slice(0, 14)
      .trim() || (sort === 'shelf' ? 'no shelf code' : 'not recorded');
  const from = name(records[0]),
    to = name(records.at(-1));
  return from === to ? from : from + ' to ' + to;
}
function drawPager(result, perPage, sort) {
  const pages = Math.max(1, Math.ceil(result.length / perPage)),
    span = (n) => pageSpan(result.slice(n * perPage, (n + 1) * perPage), sort);
  $('#pager').hidden = pages < 2;
  $('#prev').disabled = page === 0;
  $('#next').disabled = page >= pages - 1;
  $('#page').innerHTML = pageSlots(page, pages)
    .map((slot) => {
      if (typeof slot !== 'number')
        // The pages left out: a menu of them, each with what is on it.
        return (
          '<select class="page-gap" aria-label="Go to a page from ' +
          (slot.from + 1) +
          ' to ' +
          (slot.to + 1) +
          '" title="More pages"><option value="" selected hidden>…</option>' +
          Array.from({ length: slot.to - slot.from + 1 }, (_, i) => slot.from + i)
            .map((n) => {
              const on = span(n);
              return (
                '<option value="' + n + '">' + (n + 1) + (on ? ' · ' + esc(on) : '') + '</option>'
              );
            })
            .join('') +
          '</select>'
        );
      return (
        '<button type="button" data-page="' +
        slot +
        '" aria-label="Page ' +
        (slot + 1) +
        ' of ' +
        pages +
        '"' +
        (slot === page ? ' aria-current="page"' : '') +
        ' title="' +
        esc(span(slot)) +
        '">' +
        (slot + 1) +
        '</button>'
      );
    })
    .join('');
}
/** Shows another page of copies, from its top. */
function goToPage(n) {
  page = Math.max(0, n);
  render();
  const bar = $('#count').closest('.resultbar');
  if (bar.getBoundingClientRect().top < 0) bar.scrollIntoView({ block: 'start' });
  // The numbers were drawn afresh; the keyboard stays where it was among them.
  if (document.activeElement === document.body)
    $('#page').querySelector('[aria-current]')?.focus({ preventScroll: true });
}
$('#prev').onclick = () => goToPage(page - 1);
$('#next').onclick = () => goToPage(page + 1);
$('#page').onclick = (e) => {
  const n = e.target.closest('[data-page]')?.dataset.page;
  if (n !== undefined) goToPage(Number(n));
};
$('#page').onchange = (e) => {
  if (e.target.value !== '') goToPage(Number(e.target.value));
};

// ---- Filters you choose and arrange ---------------------------------------------------------
/**
 * The Collection's filters for a reader, in their order: [{ name, shown }]. A filter the
 * reader never placed keeps its usual position after the ones they did.
 */
function filterLayout(reader = bookmarkReader()) {
  const profile = profileOf(reader) || {},
    placed = (profile.filterOrder || []).filter(
      (n, i, all) => filterFields.includes(n) && all.indexOf(n) === i,
    ),
    hidden = new Set(profile.filterHide || []);
  return [...placed, ...filterFields.filter((n) => !placed.includes(n))].map((name) => ({
    name,
    shown: !hidden.has(name),
  }));
}
/**
 * Shows the filters the reader chose. One they left out still appears while it is
 * narrowing the list, as when a saved shelf uses it, so nothing filters out of sight.
 */
function drawFilterBar() {
  const shown = new Set(
    filterLayout()
      .filter((f) => f.shown)
      .map((f) => f.name),
  );
  for (const select of $('#filters').querySelectorAll('select')) {
    const label = select.closest('label');
    if (label) label.hidden = !shown.has(select.dataset.field) && !select.value;
  }
}
function drawFilterChooser() {
  const layout = filterLayout();
  $('#filter-layout').innerHTML = layout
    .map(
      ({ name, shown }, i) =>
        '<li><label><input type="checkbox" data-filter="' +
        esc(name) +
        '"' +
        (shown ? ' checked' : '') +
        '> ' +
        esc(name) +
        '</label><span class="layout-moves"><button type="button" data-move="-1" data-filter="' +
        esc(name) +
        '" aria-label="' +
        esc('Move ' + name + ' up') +
        '" title="Move up"' +
        (i ? '' : ' disabled') +
        '>↑</button><button type="button" data-move="1" data-filter="' +
        esc(name) +
        '" aria-label="' +
        esc('Move ' + name + ' down') +
        '" title="Move down"' +
        (i === layout.length - 1 ? ' disabled' : '') +
        '>↓</button></span></li>',
    )
    .join('');
}
/** Redraws the filters themselves after the reader has changed which ones there are. */
function filtersChanged() {
  options();
  render();
  drawFilterChooser();
}
$('#filters-arrange').onclick = () => {
  drawFilterChooser();
  $('#filter-dialog').showModal();
};
$('#filter-layout').onchange = (e) => {
  const name = e.target.dataset.filter;
  if (!name) return;
  saveProfile({
    filterHide: filterLayout()
      .filter((f) => (f.name === name ? !e.target.checked : !f.shown))
      .map((f) => f.name),
  });
  filtersChanged();
};
$('#filter-layout').onclick = (e) => {
  const button = e.target.closest('button[data-move]');
  if (!button) return;
  const order = filterLayout().map((f) => f.name),
    from = order.indexOf(button.dataset.filter),
    to = from + Number(button.dataset.move);
  if (from < 0 || to < 0 || to >= order.length) return;
  [order[from], order[to]] = [order[to], order[from]];
  saveProfile({ filterOrder: order });
  filtersChanged();
};

// ---- A bottom bar you arrange ---------------------------------------------------------------
// The pages that can sit in the bar: what the tab says, and its icon.
const barPages = {
  catalog: ['Collection', 'collection'],
  store: ['Bookstore', 'store'],
  loans: ['Loans', 'loans'],
  reading: ['Reading', 'reading'],
  pretty: ['Bookcases', 'shelves'],
  bookmarks: ['Bookmarks', 'bookmark'],
  wishes: ['Wishes', 'star'],
  series: ['Series', 'series'],
  review: ['Review', 'calendar'],
};
const usualBar = ['catalog', 'store', 'loans'];
/** The three pages between Home and More for a reader; the usual three until they choose. */
function barFor(reader = bookmarkReader()) {
  const chosen = profileOf(reader)?.bar;
  return Array.isArray(chosen) &&
    chosen.length === 3 &&
    new Set(chosen).size === 3 &&
    chosen.every((p) => Object.hasOwn(barPages, p))
    ? chosen
    : usualBar;
}
/**
 * The bar as this device shows it. A kid's device has no use for Loans, so the Reading
 * room, or the next page that is not in the bar already, stands in its place.
 */
function barShown(pages = barFor()) {
  if (typeof deviceIsParent !== 'function' || deviceIsParent() || !pages.includes('loans'))
    return pages;
  const spare = ['reading', 'bookmarks', 'wishes', 'series'].find((p) => !pages.includes(p));
  return pages.map((p) => (p === 'loans' ? spare : p));
}
// What the bar was last drawn from, so it is only rebuilt when that changes.
let barDrawn = '';
/**
 * Draws the bottom bar and marks the page that is open. More is marked for any page
 * that is not in the bar itself. The count of overdue loans rides on the Loans tab, or
 * on More when Loans is not in the bar.
 */
function drawTabbar() {
  const pages = barShown(),
    inner = $('.tabbar-inner');
  if (!inner) return;
  if (barDrawn !== pages.join()) {
    barDrawn = pages.join();
    const badge = '<span id="loans-badge" class="tab-badge" hidden></span>';
    const tab = (page, address, label, icon, extra = '', id = '') =>
      '<a class="tab"' +
      (id ? ' id="' + id + '"' : ' data-tab="' + page + '"') +
      ' href="' +
      address +
      '"><svg class="ui-icon" aria-hidden="true" focusable="false"><use href="#icon-' +
      icon +
      '"></use></svg><span>' +
      label +
      '</span>' +
      extra +
      '</a>';
    inner.innerHTML =
      tab('home', '#/', 'Home', 'home') +
      pages
        .map((p) => tab(p, '#/' + p, barPages[p][0], barPages[p][1], p === 'loans' ? badge : ''))
        .join('') +
      tab('explore', '#/explore', 'More', 'more', pages.includes('loans') ? '' : badge, 'tab-more');
  }
  const here = ['home', ...pages].includes(view);
  for (const tab of inner.querySelectorAll('.tab[data-tab]'))
    if (tab.dataset.tab === view) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  $('#tab-more').toggleAttribute(
    'aria-current',
    !here &&
      ![
        'settings',
        'signin',
        ...(typeof settingsPages === 'undefined' ? [] : settingsPages),
      ].includes(view),
  );
}
/** The bar's three places as menus, on the Profile page. */
function drawBarChooser() {
  const pages = barFor();
  $('#bar-choices').innerHTML = pages
    .map(
      (chosen, i) =>
        '<label>Place ' +
        (i + 1) +
        '<select data-place="' +
        i +
        '">' +
        Object.entries(barPages)
          .map(([key, [label]]) => optionTag(key, label, chosen))
          .join('') +
        '</select></label>',
    )
    .join('');
}
$('#bar-choices').onchange = (e) => {
  const place = Number(e.target.dataset.place),
    pages = [...barFor()],
    other = pages.indexOf(e.target.value);
  if (!Number.isInteger(place)) return;
  // A page already in the bar changes places with the one it replaces.
  if (other >= 0) pages[other] = pages[place];
  pages[place] = e.target.value;
  saveProfile({ bar: pages.join() === usualBar.join() ? [] : pages });
  render();
  drawBarChooser();
};
