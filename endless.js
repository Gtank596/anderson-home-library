'use strict';
// The Collection as one long shelf, in place of pages turned by number (views.js).
//
//   - More copies are drawn as the end of the list comes near, a screenful at a time. A
//     button does the same for a keyboard, and a line says how many are shown.
//   - A rail down the side jumps along the list: by letter when it is sorted by title or
//     author, by shelf when it is sorted by shelf. It marks where the reader is.
//   - When a filter or the search changes what is shown, the cards that stay slide to their
//     new places and the new ones fade in, so the eye can follow what happened.
//   - Leaving the Collection and coming back finds it where it was left.
//
// `page` (app.js) keeps its name and now counts the screenfuls drawn so far, less one.

// What render() last drew: every copy that passes, what the cards need to know, and the sort.
let shelfShown = { result: [], info: null, sort: 'shelf', perPage: 24 };

// ---- The rail ----------------------------------------------------------------------------------
/** What a copy is filed under along the rail: its shelf code, or the first letter of its title or author. */
function railKey(record, sort) {
  if (sort === 'shelf') return String(record.data['Shelf Code'] ?? '').trim() || '–';
  const field = { title: 'Title', author: 'Author' }[sort];
  if (!field) return '';
  const text = String(record.data[field] ?? '').trim();
  if (!text) return '–';
  const letter = text[0]
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  return /^[A-Z]$/.test(letter) ? letter : '#';
}
/**
 * The marks of the rail for a sorted list: [{ label, at }], where `at` is the place of the
 * first copy filed under that label. No more than `max` of them: of too many (a mark for
 * every shelf), an even choice that keeps the first and the last. None when the list is
 * sorted by rating, which has nothing to file under.
 */
function railMarks(records, sort, max = 28) {
  const marks = [];
  records.forEach((record, at) => {
    const label = railKey(record, sort);
    if (label && label !== marks.at(-1)?.label) marks.push({ label, at });
  });
  if (marks.length < 2) return [];
  if (marks.length <= max) return marks;
  const limit = Math.max(2, max),
    chosen = new Set(
      Array.from({ length: limit }, (_, i) => Math.round((i * (marks.length - 1)) / (limit - 1))),
    );
  return marks.filter((_, i) => chosen.has(i));
}
/** Which mark a place in the list is under: the last one at or before it. -1 before the first. */
function railMarkAt(marks, at) {
  let found = -1;
  marks.forEach((mark, i) => {
    if (mark.at <= at) found = i;
  });
  return found;
}
/** How many marks fit down the side of this screen. */
const railRoom = () =>
  Math.max(
    8,
    Math.min(28, Math.floor(((typeof innerHeight === 'number' ? innerHeight : 800) - 250) / 17)),
  );
let railDrawn = [];
function drawRail() {
  const rail = $('#rail');
  if (!rail) return;
  const { result, sort, perPage } = shelfShown;
  railDrawn =
    result.length > perPage && !$('#catalog').hidden ? railMarks(result, sort, railRoom()) : [];
  rail.hidden = !railDrawn.length;
  rail.innerHTML = railDrawn
    .map(
      (mark, i) =>
        '<button type="button" data-rail="' +
        i +
        '" aria-label="' +
        esc('Jump to ' + (mark.label === '–' ? 'the ones with nothing recorded' : mark.label)) +
        '">' +
        esc(mark.label) +
        '</button>',
    )
    .join('');
  markRail();
}
/** The place in the list of the first card in view under the header. */
function firstCardInView() {
  const cards = $('#cards').children,
    top = ($('header')?.getBoundingClientRect?.().bottom || 0) + 4;
  let low = 0,
    high = cards.length - 1,
    found = 0;
  // The cards stand in rows down the page, so the first one in view is found by halving.
  while (low <= high) {
    const mid = (low + high) >> 1;
    const box = cards[mid].getBoundingClientRect();
    // A card more than half under the header has been passed.
    if (box.top + box.height / 2 > top) {
      found = mid;
      high = mid - 1;
    } else low = mid + 1;
  }
  return found;
}
function markRail() {
  if (!railDrawn.length || $('#rail').hidden) return;
  // The rail is for the list: it waits aside while the search and the filters fill the screen.
  const list = $('#cards').getBoundingClientRect();
  $('#rail').classList.toggle(
    'rail--aside',
    list.top > innerHeight * 0.55 || list.bottom < innerHeight * 0.3,
  );
  const on = railMarkAt(railDrawn, firstCardInView());
  for (const button of $('#rail').children)
    if (Number(button.dataset.rail) === on) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
}
/** Shows the copy at a place in the list at the top of the page, drawing as far as it first. */
function jumpToCard(at) {
  const need = Math.floor(at / shelfShown.perPage);
  if (need > page) {
    page = need;
    render();
  }
  const card = $('#cards').children[at];
  if (card) card.scrollIntoView({ block: 'start' });
  markRail();
}
/** The mark under a point of the screen, while a finger runs down the rail. */
function railPress(e) {
  const button = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-rail]');
  if (!button || button.dataset.rail === $('#rail').dataset.at) return;
  $('#rail').dataset.at = button.dataset.rail;
  const mark = railDrawn[Number(button.dataset.rail)];
  if (!mark) return;
  const bubble = $('#rail-bubble');
  bubble.textContent = mark.label;
  bubble.hidden = false;
  bubble.style.top = button.getBoundingClientRect().top + 'px';
  jumpToCard(mark.at);
}
if ($('#rail')) {
  const rail = $('#rail');
  rail.onclick = (e) => {
    // A press of the keyboard: a finger or the mouse has already been followed below.
    const button = e.target.closest('[data-rail]');
    if (button && e.detail === 0) jumpToCard(railDrawn[Number(button.dataset.rail)].at);
  };
  rail.addEventListener('pointerdown', (e) => {
    // So the finger can run off the rail's edge and still be followed.
    try {
      rail.setPointerCapture(e.pointerId);
    } catch {
      // A pointer the browser no longer knows: the press itself still counts.
    }
    rail.dataset.at = '';
    railPress(e);
  });
  rail.addEventListener('pointermove', (e) => {
    if (e.buttons || e.pointerType === 'touch') if (rail.dataset.at !== undefined) railPress(e);
  });
  const letGo = () => {
    delete rail.dataset.at;
    $('#rail-bubble').hidden = true;
  };
  rail.addEventListener('pointerup', letGo);
  rail.addEventListener('pointercancel', letGo);
  rail.addEventListener('lostpointercapture', letGo);
}

// ---- More as it scrolls ----------------------------------------------------------------------
function drawMoreLine() {
  const { result, perPage } = shelfShown,
    shown = Math.min(result.length, (page + 1) * perPage),
    box = $('#more-cards');
  if (!box) return;
  box.hidden = result.length <= perPage;
  $('#more-line').textContent =
    shown < result.length
      ? 'Showing ' + shown + ' of ' + result.length + '.'
      : 'That is all ' + result.length + '.';
  $('#more-button').hidden = shown >= result.length;
}
/** Draws the next screenful under the ones that are there. Returns whether there was one. */
function showMoreCards() {
  const { result, info, perPage } = shelfShown,
    from = (page + 1) * perPage;
  if (!info || from >= result.length || $('#catalog').hidden) return false;
  page++;
  $('#cards').insertAdjacentHTML(
    'beforeend',
    result
      .slice(from, from + perPage)
      .map((r) => bookCard(r, info))
      .join(''),
  );
  drawMoreLine();
  watchForMore();
  return true;
}
// The end of the list coming near is what asks for more.
const moreWatcher =
  typeof IntersectionObserver === 'function' && $('#more-cards')
    ? new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) showMoreCards();
        },
        { rootMargin: '900px 0px' },
      )
    : null;
/** Looks again at how near the end is: after more was drawn it may still be in reach. */
function watchForMore() {
  if (!moreWatcher) return;
  moreWatcher.unobserve($('#more-cards'));
  if (!$('#more-cards').hidden && !$('#more-button').hidden) moreWatcher.observe($('#more-cards'));
}
if ($('#more-button')) $('#more-button').onclick = () => showMoreCards();
/** Called by render() in place of the pager: the line, the rail, and the watch for more. */
function drawShelfScroll(result, perPage, sort, info) {
  shelfShown = { result, info, sort, perPage };
  $('#pager').hidden = true;
  drawMoreLine();
  drawRail();
  watchForMore();
}
let railTick = 0;
if (typeof addEventListener === 'function')
  addEventListener(
    'scroll',
    () => {
      if (railTick || !railDrawn.length) return;
      railTick = requestAnimationFrame(() => {
        railTick = 0;
        markRail();
      });
    },
    { passive: true },
  );

// ---- Cards that slide to their new places -----------------------------------------------------
const stillMotion = () =>
  typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;
const cardKey = (card) => card.dataset.id || card.dataset.item || '';
let slideView = '';
/**
 * Where the cards in view stand, before render() draws them afresh: a Map from copy to
 * { left, top }, or null when nothing should move (another page was just opened, the
 * device asked for less motion, the page is not being looked at).
 */
function cardsBefore() {
  const same = slideView === view;
  slideView = view;
  if (!same || stillMotion() || document.hidden || $('#catalog').hidden) return null;
  const places = new Map(),
    height = innerHeight;
  for (const card of $('#cards').children) {
    const box = card.getBoundingClientRect();
    if (box.bottom < -200) continue;
    if (box.top > height + 200) break;
    if (cardKey(card)) places.set(cardKey(card), { left: box.left, top: box.top });
  }
  return places.size ? places : null;
}
/** After the draw: each card in view moves from where it stood, and a new one fades in. */
function cardsAfter(places) {
  if (!places) return;
  const height = innerHeight,
    moves = [];
  for (const card of $('#cards').children) {
    const box = card.getBoundingClientRect();
    if (box.bottom < 0) continue;
    if (box.top > height) break;
    moves.push([card, box, places.get(cardKey(card))]);
  }
  // Nothing moved and nothing is new: an ordinary redraw, which should not flicker.
  if (
    moves.every(
      ([, box, was]) => was && Math.abs(was.left - box.left) < 2 && Math.abs(was.top - box.top) < 2,
    )
  )
    return;
  for (const [card, box, was] of moves.slice(0, 60)) {
    if (typeof card.animate !== 'function') return;
    if (was)
      card.animate(
        [
          {
            transform: 'translate(' + (was.left - box.left) + 'px, ' + (was.top - box.top) + 'px)',
          },
          { transform: 'none' },
        ],
        { duration: 280, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' },
      );
    else
      card.animate(
        [
          { opacity: 0, transform: 'scale(0.96)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 220, easing: 'ease-out' },
      );
  }
}

// ---- Coming back to where it was left ------------------------------------------------------------
// For the Collection and the bookcases' list: how far it was drawn, how far it was scrolled,
// and what it was showing then.
const collectionPlaces = {};
let placeWanted = null;
const placeKey = () =>
  JSON.stringify([
    currentQuery(),
    collectionView(),
    typeof bookcaseArea === 'string' ? bookcaseArea : '',
  ]);
/** Called on the way out of a page (navigation.js). */
function keepCollectionPlace(going) {
  if ((view === 'catalog' || view === 'pretty') && going !== view)
    collectionPlaces[view] = { page, y: scrollY, key: placeKey() };
}
/** How far to draw a page that is being opened: as far as it was, when it shows the same. */
function collectionPlacePage(name) {
  const place = collectionPlaces[name];
  placeWanted = null;
  if (!place || (name !== 'catalog' && name !== 'pretty') || place.key !== placeKey()) return 0;
  placeWanted = place;
  return place.page;
}
/** Called once the page is drawn and scrolled to its top (navigation.js). */
function returnToCollectionPlace() {
  const place = placeWanted;
  placeWanted = null;
  if (place && place.y > 0) scrollTo(0, place.y);
}
// Pressing the Collection in the bottom bar while it is open goes to its top.
if ($('#tabbar'))
  $('#tabbar').addEventListener('click', (e) => {
    const tab = e.target.closest('.tab[aria-current]');
    if (tab && tab.getAttribute('href') === location.hash && scrollY > 0)
      scrollTo({ top: 0, behavior: stillMotion() ? 'auto' : 'smooth' });
  });
