'use strict';
// Small moments: a short celebration when a book is finished, a series is read to its end
// or a shelf check is saved; goal rings that fill as they come into the page; and the big
// numbers of Insights, which count up to what they say.
//
// A celebration is drawn over the page for a moment and takes no press: nothing waits on
// it, and it is hidden from screen readers, who are told by the message that follows every
// save. With "reduce motion" asked for, it is a still card and the rest does not move.

// ---- What just happened -----------------------------------------------------------------------
/**
 * The moments in a change that was just saved, from the history it added: [{ kind:
 * 'finished', id, reader, at }] for each copy a reader newly finished, and [{ kind: 'shelf',
 * location, present, missing }] for each shelf that was checked.
 */
function momentsIn(before, after) {
  const was = Array.isArray(before?.history) ? before.history.length : 0,
    fresh = Array.isArray(after?.history) ? after.history.slice(was) : [],
    found = [];
  for (const h of fresh) {
    if (h?.action === 'reader note' && Array.isArray(h.after)) {
      const old = new Map(
        (Array.isArray(h.before) ? h.before : []).map((n) => [readerKey(n.name), n.status || '']),
      );
      for (const n of h.after)
        if (n.status === 'Finished' && old.get(readerKey(n.name)) !== 'Finished')
          found.push({ kind: 'finished', id: h.id, reader: n.name, at: String(h.at || '') });
    } else if (h?.action === 'shelf check')
      found.push({
        kind: 'shelf',
        location: String(h.location || ''),
        present: (h.present || []).length,
        missing: (h.missing || []).length,
      });
  }
  return found;
}
/**
 * Whether a reader has finished every volume of a series that is on the shelves: true
 * only for a series of two or more volumes owned, each with a copy they finished.
 */
function seriesReadThrough(records, series, reader) {
  if (!series) return false;
  const books = records.filter((r) => !r.deleted && !r.historicalOnly && !r.collectionId),
    owned = seriesGuide(books, series).rows.filter(([, copies]) => copies.length),
    key = readerKey(reader),
    read = (copy) =>
      (copy.readers || []).some((n) => readerKey(n.name) === key && n.status === 'Finished');
  return owned.length > 1 && owned.every(([, copies]) => copies.some(read));
}
/**
 * What to say about some moments: { title, lines, ring } with `ring` a goal to draw
 * ({ from, done, target, things }) or null. Null when there is nothing to say.
 */
function momentWords(found, records, goals = () => [], year = '') {
  const finished = found.filter((m) => m.kind === 'finished'),
    shelves = found.filter((m) => m.kind === 'shelf'),
    byId = new Map(records.map((r) => [r.id, r]));
  if (finished.length) {
    const first = byId.get(finished[0].id);
    if (!first) return null;
    const reader = finished[0].reader,
      mine = finished.filter((m) => readerKey(m.reader) === readerKey(reader)),
      words = typeof doneWords === 'function' ? doneWords(first) : { done: 'Finished' },
      lines = [];
    if (mine.length === 1) lines.push(first.data.Title || 'Untitled');
    const series = [
      ...new Set(
        mine
          .map((m) => byId.get(m.id))
          .filter((r) => r && !r.collectionId && r.data.Series)
          .map((r) => r.data.Series),
      ),
    ].filter((name) => seriesReadThrough(records, name, reader));
    for (const name of series.slice(0, 2))
      lines.push('That is every ' + name + ' book on the shelves.');
    // The goal this counts towards, when the reader has one for the year.
    // A finish written down for a year gone by is no part of this year's.
    const goal = goals(reader).find((g) => g.set === (first.collectionId || '')),
      counted = goal
        ? Math.min(
            goal.done,
            mine.filter(
              (m) =>
                (byId.get(m.id)?.collectionId || '') === goal.set &&
                (!year || m.at.startsWith(String(year))),
            ).length,
          )
        : 0;
    let ring = null;
    if (goal && counted) {
      ring = {
        from: goal.done - counted,
        done: goal.done,
        target: goal.target,
        things: goal.things,
      };
      lines.push(
        goal.done >= goal.target && goal.done - counted < goal.target
          ? 'Goal reached: ' + goal.target + ' ' + goal.things + ' this year.'
          : goal.done + ' of ' + goal.target + ' ' + goal.things + ' this year.',
      );
    }
    return {
      title: mine.length === 1 ? words.done + '!' : mine.length + ' ' + words.done.toLowerCase(),
      lines,
      ring,
      big: series.length > 0 || (!!ring && ring.done >= ring.target && ring.from < ring.target),
    };
  }
  if (!shelves.length) return null;
  const present = shelves.reduce((n, s) => n + s.present, 0),
    missing = shelves.reduce((n, s) => n + s.missing, 0),
    count =
      missing === 0
        ? present === 1
          ? 'The one book is here.'
          : present
            ? 'All ' + present + ' are here.'
            : 'It stands empty.'
        : present + ' of ' + (present + missing) + ' found.';
  return {
    title: shelves.length === 1 ? 'Shelf checked' : shelves.length + ' shelves checked',
    lines: [...(shelves.length === 1 && shelves[0].location ? [shelves[0].location] : []), count],
    ring: null,
    big: false,
  };
}

// ---- Showing it ---------------------------------------------------------------------------------
const momentColours = ['var(--accent)', 'var(--gold)', 'var(--good)', 'var(--text)'];
let momentTimer = 0;
function showMoment(words) {
  const box = $('#moment');
  if (!box || !words || typeof document.createElement !== 'function') return;
  const still = typeof stillMotion !== 'function' || stillMotion();
  clearTimeout(momentTimer);
  box.innerHTML =
    '<div class="moment-card">' +
    (words.ring
      ? goalRing(words.ring.done, words.ring.target, words.ring.things)
      : '<span class="moment-mark"><svg class="ui-icon" aria-hidden="true" focusable="false"><use href="#icon-checksave"></use></svg></span>') +
    '<div><strong>' +
    esc(words.title) +
    '</strong>' +
    words.lines.map((line) => '<p>' + esc(line) + '</p>').join('') +
    '</div></div>';
  box.hidden = false;
  const card = box.firstElementChild,
    away = () => {
      box.hidden = true;
      box.innerHTML = '';
    };
  momentTimer = setTimeout(
    () => {
      if (still || typeof card.animate !== 'function') return away();
      card
        .animate(
          [
            { opacity: 1, translate: '0 0' },
            { opacity: 0, translate: '0 -12px' },
          ],
          { duration: 260, easing: 'ease-in', fill: 'forwards' },
        )
        .finished.then(away, away);
    },
    words.big ? 3600 : 2600,
  );
  if (still || typeof card.animate !== 'function') return;
  card.animate(
    [
      { opacity: 0, translate: '0 -18px', scale: '0.94' },
      { opacity: 1, translate: '0 0', scale: '1' },
    ],
    { duration: 320, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.2)' },
  );
  // The ring fills from where the goal stood to where it stands.
  const mark = card.querySelector('.ring-mark');
  if (mark && words.ring)
    fillRing(
      mark,
      (words.ring.from / words.ring.target) * 100,
      card.querySelector('.ring-figure'),
      words.ring.from,
      words.ring.done,
    );
  // A scatter of paper from behind the card: more of it for a series or a goal.
  const pieces = words.big ? 34 : 16;
  for (let i = 0; i < pieces; i++) {
    const piece = document.createElement('span');
    piece.className = 'moment-piece';
    piece.style.background = momentColours[i % momentColours.length];
    box.append(piece);
    const angle = (i / pieces) * Math.PI * 2 + Math.random() * 0.5,
      far = 70 + Math.random() * (words.big ? 150 : 90),
      x = Math.cos(angle) * far,
      y = Math.sin(angle) * far * 0.7;
    piece
      .animate(
        [
          { translate: '0 0', rotate: '0deg', opacity: 1 },
          { translate: x + 'px ' + y + 'px', opacity: 1, offset: 0.6 },
          {
            translate: x * 1.15 + 'px ' + (y + 70) + 'px',
            rotate: (Math.random() - 0.5) * 540 + 'deg',
            opacity: 0,
          },
        ],
        {
          duration: 900 + Math.random() * 500,
          delay: 80,
          easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)',
          fill: 'both',
        },
      )
      .finished.then(
        () => piece.remove(),
        () => piece.remove(),
      );
  }
}
/** Draws a ring's mark from one share of the circle to the one it shows, and counts with it. */
function fillRing(mark, fromShare, figure, fromCount, toCount) {
  if (typeof mark.animate !== 'function') return;
  const to = mark.getAttribute('stroke-dasharray');
  mark.animate(
    [
      { strokeDasharray: Math.max(0, Math.min(100, fromShare)).toFixed(2) + ' 100' },
      { strokeDasharray: to },
    ],
    { duration: 800, delay: 150, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)', fill: 'backwards' },
  );
  if (figure && Number.isFinite(fromCount) && fromCount !== toCount)
    countTo(figure, fromCount, toCount, 800, 150);
}
/** The whole numbers to show on the way from one count to another, eased: `steps` of them, ending on `to`. */
function countSteps(from, to, steps) {
  const n = Math.max(1, Math.floor(steps));
  return Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / n,
      eased = 1 - (1 - t) ** 3;
    return i === n - 1 ? to : Math.round(from + (to - from) * eased);
  });
}
/** Counts an element's number from one value to another over some time. */
function countTo(el, from, to, ms = 600, delay = 0, write = String) {
  const frames = countSteps(from, to, Math.max(1, Math.round(ms / 32)));
  el.dataset.counting = '';
  el.textContent = write(from);
  let i = 0;
  const step = () => {
    if (!el.isConnected) return;
    el.textContent = write(frames[i++]);
    if (i < frames.length) setTimeout(step, 32);
    else delete el.dataset.counting;
  };
  setTimeout(step, delay + 32);
}

// Every save goes through commit() (app.js): what it added to the history says whether
// there is something to mark. What other devices did is not this device's moment.
const commitPlainly = commit;
// eslint-disable-next-line no-func-assign
commit = function (next, undoLabel, message, foreign = false) {
  const before = state,
    saved = commitPlainly(next, undoLabel, message, foreign);
  // Celebrations can be switched off on Profile › Touch & motion (gestures.js).
  if (saved && !foreign && $('#moment') && (typeof touchOn !== 'function' || touchOn('moments')))
    try {
      const found = momentsIn(before, state);
      if (found.length) {
        const year = Number(localDay().slice(0, 4));
        showMoment(
          momentWords(
            found,
            state.records,
            (reader) => (typeof goalsOf === 'function' ? goalsOf(reader, year) : []),
            year,
          ),
        );
      }
    } catch (e) {
      // A celebration that cannot be drawn must never get in the way of the save.
      console.warn(e);
    }
  return saved;
};

// ---- Rings that fill and numbers that count, as they are drawn -----------------------------------
if (typeof MutationObserver === 'function' && $('main')) {
  // What each ring and number last showed on this page, so that a redraw moves only what changed.
  let shown = new Map(),
    shownView = '',
    waiting = 0;
  const look = () => {
    waiting = 0;
    if (shownView !== view) {
      shown = new Map();
      shownView = view;
    }
    const still = stillMotion() || document.hidden;
    $('main')
      .querySelectorAll('.ring:not([data-seen])')
      .forEach((ring, i) => {
        ring.dataset.seen = '';
        const mark = ring.querySelector('.ring-mark'),
          figure = ring.querySelector('.ring-figure'),
          key = 'ring ' + i + ' ' + (ring.getAttribute('aria-label') || '').replace(/^\d+/, ''),
          share = mark ? parseFloat(mark.getAttribute('stroke-dasharray')) || 0 : 0,
          count = Number(figure?.textContent) || 0,
          was = shown.get(key) || { share: 0, count: 0 };
        shown.set(key, { share, count });
        if (still || !mark || was.share === share) return;
        fillRing(mark, was.share, figure, was.count, count);
      });
    $('main')
      .querySelectorAll('.stat > strong:not([data-seen])')
      .forEach((number) => {
        number.dataset.seen = '';
        const text = number.textContent.trim(),
          label = number.parentElement.querySelector('span')?.textContent || '';
        // Only a plain count: "1,204" and "38", not "4.5 ★" or "Mar".
        if (!/^\d{1,3}(,\d{3})*$|^\d+$/.test(text)) return;
        const value = Number(text.replaceAll(',', '')),
          key = 'stat ' + label,
          was = shown.get(key) ?? 0;
        shown.set(key, value);
        if (still || was === value || value < 2) return;
        const grouped = text.includes(',');
        countTo(number, was, value, 650, 0, (n) =>
          grouped ? n.toLocaleString('en-US') : String(n),
        );
      });
  };
  new MutationObserver((changes) => {
    // The counting itself changes the page many times a second; that is not news.
    if (waiting || changes.every((c) => c.target.dataset?.counting !== undefined)) return;
    waiting = requestAnimationFrame(look);
  }).observe($('main'), { childList: true, subtree: true });
}
