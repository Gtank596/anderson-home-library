'use strict';
// A copy's page that opens out of the cover that was pressed, and goes back into it.
//
//   - The cover grows into the page and shrinks back when the page is closed, where the
//     browser can do that (view transitions) and the device has not asked for less motion.
//     Anywhere else the page opens as it always did.
//   - The page knows the list it was opened from: the one before and the next one are a
//     press, an arrow key or a sideways swipe away.
//   - On a touch screen, pulling the page down from its top closes it.
//
// detail() (app.js) is still what opens a copy's page; it is wrapped here, so every caller
// gets this without knowing.

// What carries a copy's ID on a page: a card, a row, a cover in a strip, a link.
const copyHolders = '[data-open], [data-copy], [data-id], [data-item]';
const copyIdOf = (el) =>
  el.dataset.open || el.dataset.copy || el.dataset.id || el.dataset.item || '';
/** The cover that stands for a copy where it is listed: in the element itself, or in its row. */
const tileOf = (holder) =>
  holder.querySelector('.tile') ||
  holder.closest('article, li, .strip-item')?.querySelector('.tile') ||
  null;

// What was pressed last, and when: the cover a page opens out of.
let pressed = null;
document.addEventListener(
  'click',
  (e) => {
    pressed = { el: e.target, at: Date.now() };
  },
  true,
);

// ---- The list a page was opened from ---------------------------------------------------------
// { ids, id }: the copies of that list in order, and the one whose page is open.
let detailRun = { ids: [], id: '' };
/**
 * The copies listed around one that was pressed, in the order they stand: of the
 * Collection, every copy it shows, drawn yet or not; elsewhere, the ones in the same
 * list, strip or panel. Empty when it stands alone.
 */
function runAround(holder, id, all = typeof shownIds === 'undefined' ? [] : shownIds) {
  const list = holder.closest('.cards, ol, ul, .today-strip, .today-panel, section');
  if (!list) return [];
  const known = new Set(state.records.filter((r) => !r.historicalOnly).map((r) => r.id)),
    ids =
      list.id === 'cards' && all.includes(id)
        ? all
        : [...new Set([...list.querySelectorAll(copyHolders)].map(copyIdOf))].filter((x) =>
            known.has(x),
          );
  return ids.length > 1 && ids.includes(id) ? ids : [];
}
/** Where a copy stands in its list: { at, before, after }, the two IDs '' at either end. */
function runPlace(ids, id) {
  const at = ids.indexOf(id);
  return { at, before: at > 0 ? ids[at - 1] : '', after: at >= 0 ? ids[at + 1] || '' : '' };
}
function drawDetailRun(id) {
  detailRun.id = id;
  const box = $('#detail-run');
  if (!box) return;
  const { at, before, after } = runPlace(detailRun.ids, id);
  box.hidden = at < 0;
  if (at < 0) return;
  $('#detail-count').textContent = at + 1 + ' of ' + detailRun.ids.length;
  $('#detail-prev').disabled = !before;
  $('#detail-next').disabled = !after;
}
/** Shows the next copy of the list (1) or the one before (-1). Returns whether there was one. */
function stepDetail(by) {
  const { before, after } = runPlace(detailRun.ids, detailRun.id),
    to = by > 0 ? after : before;
  if (!to || !state.records.some((r) => r.id === to)) return false;
  detail(to);
  const body = $('#detail-body');
  if (!stillMotion() && typeof body.animate === 'function')
    body.animate(
      [
        { opacity: 0, translate: by * 32 + 'px 0' },
        { opacity: 1, translate: '0 0' },
      ],
      { duration: 200, easing: 'ease-out' },
    );
  return true;
}

// ---- Growing out of the cover, and back into it ---------------------------------------------
const canGrow = () =>
  typeof document.startViewTransition === 'function' && !stillMotion() && !document.hidden;
/**
 * Makes a change to the page while one picture turns into another: `from` before the
 * change, and what `toOf()` finds after it. The change always happens, whatever becomes
 * of the movement.
 */
function growBetween(from, change, toOf) {
  const root = document.documentElement;
  let to = null;
  from.style.viewTransitionName = 'cover';
  root.classList.add('cover-moving');
  const tidy = () => {
    from.style.viewTransitionName = '';
    if (to) to.style.viewTransitionName = '';
    root.classList.remove('cover-moving');
  };
  let moving;
  try {
    moving = document.startViewTransition(() => {
      from.style.viewTransitionName = '';
      change();
      to = toOf();
      if (to) to.style.viewTransitionName = 'cover';
    });
  } catch {
    tidy();
    change();
    return;
  }
  moving.finished.then(tidy, tidy);
}
/** The cover of a copy somewhere on the page behind, in view: where its page shrinks back to. */
function tileOnPage(id) {
  if (!id) return null;
  for (const holder of document.querySelectorAll(copyHolders)) {
    if (copyIdOf(holder) !== id || holder.closest('dialog')) continue;
    const tile = tileOf(holder),
      box = tile && !tile.closest('dialog') ? tile.getBoundingClientRect() : null;
    if (box && box.width && box.bottom > 0 && box.top < innerHeight) return tile;
  }
  return null;
}
/** Closes the copy's page, back into its cover where that can be shown. */
function closeCopyPage() {
  const dialog = $('#detail');
  if (!dialog.open) return;
  const hero = dialog.querySelector('.copy-hero-cover .tile'),
    back = hero && canGrow() ? tileOnPage(detailRun.id) : null,
    shut = () => {
      dialog.close();
      dialog.style.translate = '';
    };
  if (back) return growBetween(hero, shut, () => back);
  // Pulled down by a finger: it goes on down and out.
  if (dialog.style.translate && !stillMotion() && typeof dialog.animate === 'function')
    dialog
      .animate([{ translate: dialog.style.translate }, { translate: '0 100vh' }], {
        duration: 160,
        easing: 'ease-in',
      })
      .finished.then(shut, shut);
  else shut();
}

const openCopyPlainly = detail;
// eslint-disable-next-line no-func-assign
detail = function (id) {
  const dialog = $('#detail'),
    wasOpen = dialog.open,
    holder =
      !wasOpen && pressed && Date.now() - pressed.at < 600 && pressed.el.isConnected
        ? pressed.el.closest?.(copyHolders)
        : null,
    mine = holder && copyIdOf(holder) === id && !holder.closest('dialog') ? holder : null;
  // Opened afresh, the page takes the list it was opened from; a copy opened from inside
  // the page (a related one) belongs to no list unless it is one of the same.
  if (!wasOpen) detailRun = { ids: mine ? runAround(mine, id) : [], id: '' };
  else if (!detailRun.ids.includes(id)) detailRun = { ids: [], id: '' };
  const show = () => {
      openCopyPlainly(id);
      drawDetailRun(id);
    },
    tile = mine && canGrow() ? tileOf(mine) : null;
  if (!tile) return show();
  growBetween(
    tile,
    () => {
      // The cover is this page's way in, for as long as it stays open: without the mark,
      // the rise every dialog opens with would play once the cover had finished growing,
      // and the page would blink out and in again (motion.css).
      dialog.toggleAttribute('data-grown', true);
      show();
    },
    () => dialog.querySelector('.copy-hero-cover .tile'),
  );
};

// Only on the page itself: the tests' stand-in for it has no buttons to wire.
if ($('#detail-run') && $('#detail').querySelector('.close')) {
  const dialog = $('#detail'),
    body = $('#detail-body');
  $('#detail-prev').onclick = () => stepDetail(-1);
  $('#detail-next').onclick = () => stepDetail(1);
  dialog.querySelector('.close').onclick = closeCopyPage;
  // The next time it opens, it may open plainly and rise like any other.
  dialog.addEventListener('close', () => dialog.removeAttribute('data-grown'));
  // Escape closes it the same way.
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeCopyPage();
  });
  dialog.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    // The arrows belong to whatever is being typed in or chosen from.
    if (e.target.closest('input, textarea, select, [contenteditable], [role="radiogroup"]')) return;
    if (stepDetail(e.key === 'ArrowRight' ? 1 : -1)) e.preventDefault();
  });

  // A finger on the page: sideways for the next copy, down from the top to close.
  let drag = null;
  /** Whether something between the finger and the page scrolls sideways itself. */
  const scrollsAcross = (el) => {
    for (; el && el !== dialog; el = el.parentElement)
      if (el.scrollWidth > el.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(el).overflowX))
        return true;
    return false;
  };
  dialog.addEventListener(
    'touchstart',
    (e) => {
      drag = null;
      if (
        e.touches.length !== 1 ||
        e.target.closest('input, textarea, select, canvas, [data-grip]')
      )
        return;
      const touch = e.touches[0];
      drag = {
        x: touch.clientX,
        y: touch.clientY,
        atTop: dialog.scrollTop <= 0,
        across: !scrollsAcross(e.target) && detailRun.ids.length > 1,
        axis: '',
        by: 0,
      };
    },
    { passive: true },
  );
  dialog.addEventListener(
    'touchmove',
    (e) => {
      if (!drag || e.touches.length !== 1) return;
      const touch = e.touches[0],
        dx = touch.clientX - drag.x,
        dy = touch.clientY - drag.y;
      if (!drag.axis) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        drag.axis =
          drag.across && Math.abs(dx) > Math.abs(dy) * 1.4
            ? 'x'
            : drag.atTop && dy > 0 && dy > Math.abs(dx) * 1.4
              ? 'y'
              : 'none';
      }
      if (drag.axis === 'none') return;
      if (e.cancelable) e.preventDefault();
      if (drag.axis === 'x') {
        drag.by = dx;
        body.style.translate = dx * 0.6 + 'px 0';
        body.style.opacity = String(Math.max(0.35, 1 - Math.abs(dx) / 400));
      } else {
        drag.by = Math.max(0, dy);
        dialog.style.translate = '0 ' + drag.by + 'px';
      }
    },
    { passive: false },
  );
  const letGo = () => {
    const was = drag;
    drag = null;
    if (!was || !was.axis || was.axis === 'none') return;
    if (was.axis === 'x') {
      body.style.translate = '';
      body.style.opacity = '';
      if (Math.abs(was.by) > 70) stepDetail(was.by < 0 ? 1 : -1);
      return;
    }
    if (was.by > 110) return closeCopyPage();
    const from = dialog.style.translate;
    dialog.style.translate = '';
    if (!stillMotion() && typeof dialog.animate === 'function')
      dialog.animate([{ translate: from }, { translate: '0 0' }], {
        duration: 180,
        easing: 'ease-out',
      });
  };
  dialog.addEventListener('touchend', letGo);
  dialog.addEventListener('touchcancel', letGo);
}
