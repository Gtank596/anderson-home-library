'use strict';
// Goals: how many books a reader means to finish in a year, and how many films, puzzles,
// games or anything else from the other collections, and how far along they are. Something
// counts in the year its reader marked it done, as the library's history records it;
// something marked done and then unmarked does not count.

/**
 * When each reader finished each copy: [{ record, reader, key, at, day, exact }], oldest
 * first. Only what is still marked Finished is listed, under the latest day it was
 * marked. A reader may instead have said when they finished a book, for one read before
 * the library kept track: that day, or that year, is used. With only a year, `exact` is
 * false and `day` is the year followed by "-00-00".
 */
function finishes(history, records) {
  const byId = new Map(records.map((r) => [r.id, r]));
  const found = new Map();
  for (const h of history) {
    if (
      h?.action !== 'reader note' ||
      typeof h.at !== 'string' ||
      !Number.isFinite(Date.parse(h.at)) ||
      !Array.isArray(h.after)
    )
      continue;
    const record = byId.get(h.id);
    if (!record) continue;
    const was = new Map(
      (Array.isArray(h.before) ? h.before : []).map((n) => [readerKey(n.name), n]),
    );
    for (const entry of h.after) {
      const key = readerKey(entry.name);
      if (entry.status !== 'Finished' || was.get(key)?.status === 'Finished') continue;
      const now = (record.readers || []).find((n) => readerKey(n.name) === key);
      if (now?.status !== 'Finished') continue;
      const old = found.get(h.id + '|' + key);
      if (!old || old.at < h.at)
        found.set(h.id + '|' + key, {
          record,
          reader: now.name,
          key,
          at: h.at,
          day: localDay(new Date(h.at)),
          exact: true,
        });
    }
  }
  for (const record of records)
    for (const entry of record.readers || []) {
      if (entry.status !== 'Finished' || !entry.finished) continue;
      const exact = entry.finished.length === 10,
        day = exact ? entry.finished : entry.finished + '-00-00';
      found.set(record.id + '|' + readerKey(entry.name), {
        record,
        reader: entry.name,
        key: readerKey(entry.name),
        at: day,
        day,
        exact,
      });
    }
  return [...found.values()].sort((a, b) => a.at.localeCompare(b.at));
}
/** What one reader finished in one year; with no reader, what anyone did. */
function finishedIn(history, records, year, reader = '') {
  const key = readerKey(reader);
  return finishes(history, records).filter(
    (f) => f.day.startsWith(year + '-') && (!key || f.key === key),
  );
}
/** The books among them, which is what a reading goal and a year's count go by. */
function booksFinishedIn(history, records, year, reader = '') {
  return finishedIn(history, records, year, reader).filter((f) => !f.record.collectionId);
}
// A goal for books is kept under the reader and the year; one for another collection also
// names the collection.
const goalId = (reader, year, set = '') => readerKey(reader) + '|' + year + (set ? '|' + set : '');
/** A reader's goal for a year, for books or for another collection; 0 when they have none. */
function goalOf(reader, year, set = '') {
  return (state.goals || []).find((g) => g.id === goalId(reader, year, set))?.target || 0;
}
/**
 * Sets several of a reader's goals for a year at once, by collection id ('' for books);
 * a target of 0 takes one away. Returns whether that changed anything.
 */
function setGoals(reader, year, targets) {
  const key = readerKey(reader),
    wanted = Object.entries(targets);
  if (
    !key ||
    !Number.isInteger(year) ||
    wanted.some(([, t]) => !Number.isInteger(t) || t < 0 || t > 1000)
  )
    return false;
  const changed = wanted.filter(([set, target]) => goalOf(reader, year, set) !== target);
  if (!changed.length) return false;
  const next = structuredClone(state);
  for (const [set, target] of changed) {
    const id = goalId(reader, year, set);
    next.goals = (next.goals || []).filter((g) => g.id !== id);
    if (target) next.goals.push({ id, reader: key, year, target, ...(set ? { set } : {}) });
  }
  if (!next.goals.length) delete next.goals;
  return commit(next);
}
const setGoal = (reader, year, target, set = '') => setGoals(reader, year, { [set]: target });
/** What can have a goal: books, then every other collection: [{ set, name }]. */
const goalKinds = () => [
  { set: '', name: 'Books' },
  ...catalogSchemas(state.collections).map((s) => ({ set: s.id, name: s.name })),
];
/** What a goal counts, and the word for having done it: { things: 'films', done: 'watched' }. */
function goalWords(set) {
  const words = doneWords(set ? { collectionId: set } : {});
  return { things: words.things, done: words.done.toLowerCase() };
}
/**
 * Where a reader stands with each goal they have for a year, books first:
 * [{ set, target, done, things, word }].
 */
function goalsOf(reader, year) {
  if (!(state.goals || []).some((g) => g.reader === readerKey(reader) && g.year === year))
    return [];
  const all = finishedIn(state.history, lendable(), year, reader);
  return goalKinds()
    .map(({ set }) => {
      const words = goalWords(set);
      return {
        set,
        target: goalOf(reader, year, set),
        done: all.filter((f) => (f.record.collectionId || '') === set).length,
        things: words.things,
        word: words.done,
      };
    })
    .filter((g) => g.target);
}
/**
 * Where a reader stands against a goal on a given day: { done, target, share, expected,
 * words }. `expected` is how many books an even pace would have reached by then.
 */
function goalProgress(done, target, today) {
  const year = Number(today.slice(0, 4)),
    days = daysBetween(year + '-01-01', year + 1 + '-01-01'),
    passed = daysBetween(year + '-01-01', today) + 1,
    expected = Math.floor((target * passed) / days),
    left = target - done;
  return {
    done,
    target,
    share: target ? Math.min(1, done / target) : 0,
    expected,
    words:
      left <= 0
        ? 'Goal reached' + (left < 0 ? ', with ' + -left + ' to spare' : '') + '.'
        : done >= expected
          ? 'On pace. ' + left + ' to go.'
          : expected - done + ' behind an even pace. ' + left + ' to go.',
  };
}
/** A ring that fills as the goal is met, with the count in its middle. */
function goalRing(done, target, things = 'books') {
  const share = target ? Math.min(100, (done / target) * 100) : 0;
  return (
    '<svg class="ring" viewBox="0 0 100 100" role="img" aria-label="' +
    esc(done + ' of ' + target + ' ' + things) +
    '"><circle class="ring-track" cx="50" cy="50" r="42" pathLength="100"></circle>' +
    (share
      ? '<circle class="ring-mark" cx="50" cy="50" r="42" pathLength="100" stroke-dasharray="' +
        share.toFixed(2) +
        ' 100" transform="rotate(-90 50 50)"></circle>'
      : '') +
    '<text class="ring-figure" x="50" y="53" text-anchor="middle">' +
    done +
    '</text><text class="ring-of" x="50" y="68" text-anchor="middle">of ' +
    target +
    '</text></svg>'
  );
}
/** A ring and a line about the pace for each goal a reader has this year; '' without one. */
function goalBlock(reader, today) {
  const year = Number(today.slice(0, 4)),
    goals = goalsOf(reader, year);
  if (!goals.length) return '';
  return (
    '<div class="goals">' +
    goals
      .map(
        (g) =>
          '<div class="goal">' +
          goalRing(g.done, g.target, g.things) +
          '<div><p class="goal-line">' +
          esc(g.done + ' of ' + g.target + ' ' + g.things + ' ' + g.word + ' in ' + year) +
          '</p><p class="small">' +
          esc(goalProgress(g.done, g.target, today).words) +
          '</p></div></div>',
      )
      .join('') +
    '</div>'
  );
}
/**
 * How a year's goals came out, for the Year in review: [[name, words], ...], for one
 * reader, or with no reader given for everyone who had one.
 */
function goalResults(year, reader = '', today = localDay()) {
  const over = year < Number(today.slice(0, 4)),
    keys = (state.goals || []).filter((g) => g.year === year).map((g) => g.reader);
  return knownReaders()
    .filter(
      (name) =>
        keys.includes(readerKey(name)) && (!reader || readerKey(name) === readerKey(reader)),
    )
    .flatMap((name) =>
      goalsOf(name, year).map((g) => [
        (reader ? '' : name + ' · ') + g.things[0].toUpperCase() + g.things.slice(1),
        g.done +
          ' of ' +
          g.target +
          ' ' +
          g.word +
          (g.done >= g.target
            ? ' · goal reached'
            : over
              ? ' · ' + (g.target - g.done) + ' short'
              : ''),
      ]),
    );
}

// ---- Setting goals (the Profile page) --------------------------------------------------
function drawGoalForm() {
  const reader = devicePref('reader') || '',
    year = new Date().getFullYear(),
    fields = $('#goal-fields');
  $('#goal-form').hidden = !reader;
  $('#goal-none').hidden = !!reader;
  $('#goal-year').textContent = year;
  // Not while one of them is being filled in.
  if (!fields.contains(document.activeElement))
    fields.innerHTML = goalKinds()
      .map(
        ({ set, name }) =>
          '<label>' +
          esc(name + ' ' + goalWords(set).done) +
          '<input type="number" min="0" max="1000" step="1" inputmode="numeric" data-goal="' +
          esc(set) +
          '" value="' +
          ((reader && goalOf(reader, year, set)) || '') +
          '"></label>',
      )
      .join('');
  $('#goal-now').innerHTML = reader ? goalBlock(reader, localDay()) : '';
}
$('#goal-form').onsubmit = (e) => {
  e.preventDefault();
  const targets = Object.fromEntries(
    [...$('#goal-fields').querySelectorAll('[data-goal]')].map((input) => [
      input.dataset.goal,
      Number(input.value || 0),
    ]),
  );
  if (Object.values(targets).some((t) => !Number.isInteger(t) || t < 0 || t > 1000)) {
    toast('A goal is a whole number, up to 1000.');
    return;
  }
  const any = Object.values(targets).some(Boolean);
  if (setGoals(devicePref('reader') || '', new Date().getFullYear(), targets))
    toast(any ? 'Goals saved. They are on your home page.' : 'Goals removed.');
  render();
};
