'use strict';
// What a finger can do beyond pressing: swipe a row to act on it, hold a cover for a peek,
// pull the page down to sync. And the header, which stays in reach and makes itself small.
//
// None of it is the only way to anything: a swipe presses a button that is on the row, the
// peek's actions are on the copy's own page, and syncing has its button. A mouse reaches
// the peek with a right-click.

// ---- What is switched on ----------------------------------------------------------------------
// Each can be switched off on Profile › Touch & motion, for this device; all are on until then.
const touchKinds = [
  [
    'swipe',
    'Swipe a row',
    'On Out on loan, the Wish list, a list and Loose ends, slide a row sideways to press its button. The row says what it will do before you let go.',
  ],
  [
    'peek',
    'Press and hold a cover',
    'A small card rises with the usual things to do. With a mouse, right-click.',
  ],
  ['pull', 'Pull down to sync', 'At the top of a page, pull down and let go.'],
  [
    'moments',
    'Celebrations',
    'A short card when a book is finished, a series is read through, a goal is reached or a shelf is checked.',
  ],
];
/** Whether a kind of touch ('swipe', 'peek', 'pull', 'moments') is on: yes, unless switched off. */
function touchOn(name, prefs = devicePref('touch')) {
  return !(prefs && typeof prefs === 'object' && prefs[name] === false);
}
function setTouch(name, on) {
  const prefs = { ...(devicePref('touch') || {}) };
  if (on) delete prefs[name];
  else prefs[name] = false;
  setDevicePref('touch', prefs);
}
function drawTouchChoices() {
  $('#touch-choices').innerHTML = touchKinds
    .map(
      ([key, label, words]) =>
        '<li><label><input type="checkbox" data-touch="' +
        key +
        '"' +
        (touchOn(key) ? ' checked' : '') +
        '><span><strong>' +
        label +
        '</strong><small>' +
        esc(words) +
        '</small></span></label></li>',
    )
    .join('');
}
$('#touch-choices').onchange = (e) => {
  const box = e.target.closest('[data-touch]');
  if (!box) return;
  setTouch(box.dataset.touch, box.checked);
  $('#touch-said').textContent =
    touchKinds.find(([key]) => key === box.dataset.touch)[1] +
    (box.checked ? ' is on.' : ' is off on this device.');
};
$('#touch-again').onclick = () => {
  setDevicePref('nudged', []);
  $('#touch-said').textContent = 'A row will show its swipe once more on each page that has one.';
};

// ---- Swiping a row --------------------------------------------------------------------------
// For each kind of row, the button a swipe to the right presses and the one a swipe to the
// left presses. A button that is not there (a kid's device hides some) means no swipe that way.
const swipeRules = [
  { row: '#loan-list li', right: '[data-return]', left: '[data-borrower]', says: 'Returned' },
  { row: '.wish-card', right: '[data-found], [data-again]', left: '[data-edit]' },
  { row: '.list-row', right: '[data-note]', left: '[data-off]', says: 'Note' },
  {
    row: '.tidy-row',
    right: '.tidy-actions > button:first-child',
    left: '.tidy-actions > button:nth-child(2)',
  },
  {
    row: '.today-row',
    right: '[data-finish], [data-start], [data-begin], [data-return], [data-note-done]',
    left: '[data-note-no]',
  },
  { row: '.book-tile.has-action', right: '[data-finish], [data-start], [data-begin]', left: '' },
  // Loose ends, one at a time: the answer marked as the usual one, or Skip (tidy.js).
  { row: '.one-card', right: '[data-yes]', left: '[data-one-skip]' },
];
/** Whether a button can be pressed: there, shown, and not switched off. */
const pressable = (button) =>
  !!button && !button.disabled && !button.hidden && button.getClientRects().length > 0;
/**
 * What swiping the row under an element would do: { row, right, left }, the two being the
 * buttons to press or null. Null when it is not a row that swipes, or neither way does anything.
 */
function swipeFor(target) {
  for (const rule of swipeRules) {
    const row = target.closest?.(rule.row);
    if (!row) continue;
    const find = (selector) => {
        const button = selector ? row.querySelector(selector) : null;
        return pressable(button) ? button : null;
      },
      right = find(rule.right),
      left = find(rule.left);
    return right || left ? { row, right, left, says: rule.says || '' } : null;
  }
  return null;
}
/** What a button says, for the label in the room the row leaves: its words, or its name. */
const buttonWords = (button) =>
  (button.dataset.borrower ? 'See ' + button.dataset.borrower : '') ||
  button.textContent.trim() ||
  button.getAttribute('aria-label') ||
  '';
// How far a row must be carried for the swipe to count, and how far it can go.
const swipeNeed = 84,
  swipeMost = 150;
/** How far the row follows a finger that has gone `dx` sideways: no way without an action. */
function swipeReach(dx, canRight, canLeft) {
  if ((dx > 0 && !canRight) || (dx < 0 && !canLeft)) return 0;
  return Math.max(-swipeMost, Math.min(swipeMost, dx));
}

// ---- The peek -------------------------------------------------------------------------------
/** What the peek can do for a copy on this device: the names of its actions, in order. */
function peekActions(record, parent = typeof deviceIsParent !== 'function' || deviceIsParent()) {
  if (!record || record.deleted || record.historicalOnly) return ['open'];
  const onMap = !record.collectionId && !!record.data['Shelf Area'] && !!record.data['Shelf Code'];
  return [
    'open',
    'heart',
    'bookmark',
    'lists',
    ...(parent ? [record.loan ? 'return' : 'lend'] : []),
    ...(onMap ? ['map'] : []),
    ...(parent ? ['move'] : []),
  ];
}
let peekId = '',
  // What was held to open it: its page opens out of that cover (opening.js).
  peekFrom = null,
  // The list that cover stood in, which a redraw of the page behind must not lose.
  peekRun = [];
function drawPeek() {
  const record = state.records.find((r) => r.id === peekId);
  if (!record) return;
  const set = record.collectionId ? catalogSchema(record.collectionId) : null,
    glyph = (name) =>
      '<svg class="ui-icon" aria-hidden="true" focusable="false"><use href="#icon-' +
      name +
      '"></use></svg>',
    hearted = typeof isFavourite === 'function' && isFavourite(record.id),
    marked = bookmarkedIds().has(record.id),
    words = {
      open: [glyph('next'), 'Open its page'],
      heart: [
        '<span class="heart" aria-hidden="true">' + (hearted ? '♥' : '♡') + '</span>',
        hearted ? 'A favourite' : 'Favourite',
        hearted,
      ],
      bookmark: [glyph('bookmark'), marked ? 'Bookmarked' : 'Bookmark', marked],
      lists: [glyph('list'), 'Add to a list'],
      lend: [glyph('loans'), 'Lend it'],
      return: [glyph('checksave'), 'Returned'],
      map: [glyph('shelves'), 'Show on its bookcase'],
      move: [glyph('grip'), 'Move it'],
    };
  $('#peek-body').innerHTML =
    '<div class="peek-top"><span class="peek-cover">' +
    coverTile(record) +
    '</span><div class="peek-text"><p class="eyebrow">' +
    esc(set ? set.name : record.loan ? 'Out on loan' : homeShelf(record)) +
    '</p><h2 id="peek-heading">' +
    esc(copyTitle(record)) +
    '</h2><p class="small">' +
    esc(
      [
        set ? '' : record.data.Author,
        record.loan ? 'Lent to ' + record.loan.borrower : set ? homeShelf(record) : '',
      ]
        .filter(Boolean)
        .join(' · '),
    ) +
    '</p></div></div><div class="peek-actions">' +
    peekActions(record)
      .map(
        (name) =>
          '<button type="button" class="mark-button" data-peek="' +
          name +
          '"' +
          (words[name].length > 2 ? ' aria-pressed="' + words[name][2] + '"' : '') +
          '>' +
          words[name][0] +
          '<span>' +
          words[name][1] +
          '</span></button>',
      )
      .join('') +
    '</div>';
}
/** Opens the peek for a copy. Returns whether it did. */
function openPeek(id, from = null) {
  const dialog = $('#peek');
  if (!dialog || dialog.open || !state.records.some((r) => r.id === id)) return false;
  peekId = id;
  peekFrom = from;
  const holder = from?.closest?.(copyHolders);
  peekRun = holder && !holder.closest('dialog') ? runAround(holder, id) : [];
  drawPeek();
  dialog.showModal();
  return true;
}
function peekAct(name) {
  const id = peekId,
    dialog = $('#peek');
  if (name === 'heart' || name === 'bookmark') {
    const done = name === 'heart' ? toggleFavourite(id) : toggleBookmark(id);
    if (done === null) return;
    drawPeek();
    render();
    dialog.querySelector('[data-peek="' + name + '"]')?.focus();
    return;
  }
  dialog.close();
  if (name === 'open') {
    // A heart or a bookmark given in the peek redrew the page: the cover is another now.
    const from = peekFrom?.isConnected ? peekFrom : tileOnPage(id);
    if (from) pressed = { el: from, at: Date.now() };
    detail(id);
    if (!detailRun.ids.length && peekRun.includes(id)) {
      detailRun = { ids: peekRun, id: '' };
      drawDetailRun(id);
    }
  } else if (name === 'lists') openListPicker([id]);
  else if (name === 'lend') openQuickLend([id], () => render());
  else if (name === 'return') returnCopy(id, false);
  else if (name === 'map') showOnMap(id);
  else if (name === 'move') moveStack([id]);
}
/** The copy a press landed on, when it is one that has a cover to hold: its ID, or ''. */
function peekTarget(target) {
  if (!target?.closest || target.closest('dialog, input, textarea, select, a[href], [data-grip]'))
    return '';
  if ($('main').classList.contains('selecting')) return '';
  const holder = target.closest(copyHolders);
  if (!holder || !tileOf(holder)) return '';
  const id = copyIdOf(holder);
  return state.records.some((r) => r.id === id) ? id : '';
}

// ---- Pulling the page down to sync ----------------------------------------------------------
const pullNeed = 76;
/** How far the mark comes down for a finger that has gone `dy` down: it gives, then stops. */
const pullReach = (dy) => Math.max(0, Math.min(124, dy * 0.5));
function pullSay(words, state = '') {
  const mark = $('#pull');
  mark.hidden = false;
  mark.dataset.state = state;
  $('#pull-words').textContent = words;
}
function pullAway() {
  const mark = $('#pull');
  mark.style.translate = '';
  mark.hidden = true;
}
/** Syncs, as the button on Backups & sharing does, and says how it went on the mark. */
function pullSync() {
  const standing = typeof syncStanding === 'function' ? syncStanding() : null,
    mark = $('#pull');
  mark.style.translate = '0 ' + pullReach(pullNeed) + 'px';
  if (!standing?.signedIn || typeof syncNow !== 'function') {
    pullSay('Not signed in, so there is nothing to sync with.', 'off');
    return setTimeout(pullAway, 2200);
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    pullSay('Offline. It will sync when the connection is back.', 'off');
    return setTimeout(pullAway, 2200);
  }
  pullSay('Syncing…', 'busy');
  syncNow();
  const began = Date.now();
  const watch = setInterval(() => {
    const now = syncStanding();
    if (now.busy && Date.now() - began < 20000) return;
    clearInterval(watch);
    pullSay(
      now.busy
        ? 'Still syncing…'
        : now.error || now.unreachable
          ? 'It could not sync just now.'
          : 'Up to date.',
      now.busy ? 'busy' : now.error || now.unreachable ? 'off' : 'done',
    );
    setTimeout(pullAway, 1400);
  }, 350);
}

// Filled in below, where there is a page to touch: the hint a row gives of its swipe.
let nudgeRow = () => false,
  nudgeSoon = () => {};

// ---- One finger, one meaning ------------------------------------------------------------------
if (typeof addEventListener === 'function' && typeof matchMedia === 'function' && $('#peek')) {
  // What the finger that is down may turn out to be doing.
  let touch = null,
    holding = 0,
    // A press that became a peek must not also open what was under it.
    swallow = 0;
  const still = () => typeof stillMotion === 'function' && stillMotion();
  const buzz = (ms) => {
    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(ms);
  };
  /** Whether something around the finger scrolls sideways itself (a strip of covers). */
  const insideStrip = (el) => {
    for (; el && el !== document.body; el = el.parentElement)
      if (el.scrollWidth > el.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(el).overflowX))
        return true;
    return false;
  };
  /** Whether something around the finger has been scrolled down itself, and would scroll back. */
  const scrolledInside = (el) => {
    for (; el && el !== document.body; el = el.parentElement) if (el.scrollTop > 0) return true;
    return false;
  };
  const settle = (row, from) => {
    row.style.translate = '';
    $('#swipe-label').hidden = true;
    document.body.classList.remove('swiping');
    if (from && !still() && typeof row.animate === 'function')
      row.animate([{ translate: from + 'px 0' }, { translate: '0 0' }], {
        duration: 200,
        easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
      });
  };
  document.addEventListener(
    'touchstart',
    (e) => {
      clearTimeout(holding);
      touch = null;
      if (e.touches.length !== 1) return;
      const at = e.touches[0],
        target = e.target,
        typing = !!target.closest?.('input, textarea, select, [data-grip], canvas'),
        inDialog = !!document.querySelector('dialog[open]');
      touch = {
        x: at.clientX,
        y: at.clientY,
        mode: '',
        by: 0,
        swipe: typing || !touchOn('swipe') || insideStrip(target) ? null : swipeFor(target),
        box: null,
        // The bookcases have their own press-and-hold: it picks a book up (shelf-drag.js).
        peek: view === 'pretty' || !touchOn('peek') ? '' : peekTarget(target),
        pull:
          touchOn('pull') &&
          !typing &&
          !inDialog &&
          scrollY <= 0 &&
          !$('header').hidden &&
          !target.closest?.('.rail, [data-grip]') &&
          !scrolledInside(target),
      };
      if (touch.peek)
        holding = setTimeout(() => {
          if (!touch || touch.mode) return;
          touch.mode = 'held';
          if (openPeek(touch.peek, target)) {
            swallow = Date.now();
            buzz(12);
          }
        }, 480);
    },
    { passive: true },
  );
  document.addEventListener(
    'touchmove',
    (e) => {
      if (!touch || e.touches.length !== 1 || touch.mode === 'held' || touch.mode === 'none')
        return;
      const at = e.touches[0],
        dx = at.clientX - touch.x,
        dy = at.clientY - touch.y;
      if (!touch.mode) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        clearTimeout(holding);
        touch.mode =
          touch.swipe && Math.abs(dx) > Math.abs(dy) * 1.5
            ? 'swipe'
            : touch.pull && dy > 0 && dy > Math.abs(dx) * 1.5
              ? 'pull'
              : 'none';
        if (touch.mode === 'none') return;
      }
      if (e.cancelable) e.preventDefault();
      if (touch.mode === 'swipe') {
        const { row, right, left, says } = touch.swipe,
          by = swipeReach(dx, !!right, !!left),
          ready = Math.abs(by) >= swipeNeed;
        if (ready && Math.abs(touch.by) < swipeNeed) buzz(8);
        touch.by = by;
        // Where the row stood before it was carried: the label shows in the room it leaves.
        touch.box ||= row.getBoundingClientRect();
        document.body.classList.add('swiping');
        row.style.translate = by + 'px 0';
        const label = $('#swipe-label'),
          box = touch.box;
        label.hidden = !by;
        if (by) {
          // The rule's own short word for the way to the right, where the button's is long.
          label.textContent = (by > 0 && says) || buttonWords(by > 0 ? right : left);
          label.dataset.side = by > 0 ? 'right' : 'left';
          label.toggleAttribute('data-ready', ready);
          label.style.top = box.top + 'px';
          label.style.height = box.height + 'px';
          label.style.left = (by > 0 ? box.left : box.right + by) + 'px';
          label.style.width = Math.abs(by) + 'px';
        }
      } else {
        const by = pullReach(dy),
          ready = dy * 0.5 >= pullNeed;
        if (ready && touch.by < pullNeed) buzz(8);
        touch.by = dy * 0.5;
        $('#pull').style.translate = '0 ' + by + 'px';
        pullSay(ready ? 'Let go to sync' : 'Pull to sync', ready ? 'ready' : '');
      }
    },
    { passive: false },
  );
  const letGo = (e) => {
    clearTimeout(holding);
    const was = touch;
    touch = null;
    if (!was) return;
    if (was.mode === 'swipe') {
      const { row, right, left } = was.swipe,
        button = was.by > 0 ? right : left,
        go = e.type === 'touchend' && Math.abs(was.by) >= swipeNeed && pressable(button);
      settle(row, was.by);
      if (go) button.click();
    } else if (was.mode === 'pull') {
      if (e.type === 'touchend' && was.by >= pullNeed) pullSync();
      else pullAway();
    }
  };
  document.addEventListener('touchend', letGo);
  document.addEventListener('touchcancel', letGo);
  // A right-click, and the long press of the phones that turn one into this.
  document.addEventListener('contextmenu', (e) => {
    if (e.shiftKey || !touchOn('peek') || (view === 'pretty' && e.pointerType === 'touch')) return;
    if ($('#peek').open) return e.preventDefault();
    const id = peekTarget(e.target);
    if (!id) return;
    e.preventDefault();
    clearTimeout(holding);
    // Only a finger comes up again as a press; a mouse's next click is meant.
    const finger = !!touch;
    if (touch) touch.mode = 'held';
    if (openPeek(id, e.target) && finger) swallow = Date.now();
  });
  document.addEventListener(
    'click',
    (e) => {
      if (!swallow || Date.now() - swallow > 700) return;
      swallow = 0;
      // The finger coming up from the hold, landing on the peek or on what was under it.
      if (e.detail !== 0) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );
  const peek = $('#peek');
  peek.addEventListener('click', (e) => {
    const button = e.target.closest('[data-peek]');
    if (button) peekAct(button.dataset.peek);
    // A press on the dimmed page around the card closes it.
    else if (e.target === peek) peek.close();
  });

  // ---- A row shows its swipe, once ------------------------------------------------------------------
  /** The first row in view of a kind that has not shown its swipe on this device yet. */
  const rowToNudge = (seen) => {
    for (const rule of swipeRules) {
      if (seen.includes(rule.row)) continue;
      for (const row of $('main').querySelectorAll(rule.row)) {
        const swipe = swipeFor(row),
          box = row.getBoundingClientRect();
        if (swipe?.right && box.height && box.top > 60 && box.bottom < innerHeight - 60)
          return { rule, swipe, box };
      }
    }
    return null;
  };
  /**
   * Carries one row a little way and back, with the word of what the swipe would do, the
   * first time a page with such rows is opened. Where motion is unwelcome it says so in
   * words. Returns whether a row was found.
   */
  nudgeRow = () => {
    if (!touchOn('swipe') || touch || document.querySelector('dialog[open]')) return false;
    const seen = devicePref('nudged') || [],
      found = rowToNudge(seen);
    if (!found) return false;
    setDevicePref('nudged', [...seen, found.rule.row]);
    const { swipe, box } = found,
      word = swipe.says || buttonWords(swipe.right),
      label = $('#swipe-label'),
      far = 76;
    if (still() || typeof swipe.row.animate !== 'function') {
      toast('A row here can be swiped: to the right for “' + word + '”.');
      return true;
    }
    label.textContent = word;
    label.dataset.side = 'right';
    label.removeAttribute('data-ready');
    label.style.top = box.top + 'px';
    label.style.height = box.height + 'px';
    label.style.left = box.left + 'px';
    label.style.width = far + 'px';
    label.hidden = false;
    document.body.classList.add('swiping');
    const there = far + 'px 0',
      timing = { duration: 1300, easing: 'ease-in-out' },
      done = () => {
        // A real swipe that began meanwhile has the label now.
        if (touch) return;
        label.hidden = true;
        document.body.classList.remove('swiping');
      };
    label.animate(
      [
        { clipPath: 'inset(0 100% 0 0)' },
        { clipPath: 'inset(0 0 0 0)', offset: 0.3 },
        { clipPath: 'inset(0 0 0 0)', offset: 0.7 },
        { clipPath: 'inset(0 100% 0 0)' },
      ],
      timing,
    );
    swipe.row
      .animate(
        [
          { translate: '0 0' },
          { translate: there, offset: 0.3 },
          { translate: there, offset: 0.7 },
          { translate: '0 0' },
        ],
        timing,
      )
      .finished.then(done, done);
    return true;
  };
  let nudging = 0;
  /** Called as a page is shown (navigation.js): a touch screen gets the hint a moment later. */
  nudgeSoon = () => {
    clearTimeout(nudging);
    if (!(navigator.maxTouchPoints > 0)) return;
    nudging = setTimeout(nudgeRow, 900);
  };

  // ---- The header makes itself small once the page has been scrolled ----------------------------
  let small = false,
    tick = 0;
  const measure = () => {
    tick = 0;
    // Two marks, apart: at one, a page just long enough to scroll would flicker between them.
    const next = small ? scrollY > 8 : scrollY > 56;
    if (next !== small) document.body.classList.toggle('scrolled', (small = next));
  };
  addEventListener(
    'scroll',
    () => {
      if (!tick) tick = requestAnimationFrame(measure);
    },
    { passive: true },
  );
}
