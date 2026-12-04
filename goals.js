'use strict';
// Reading goals: how many books a reader means to finish in a year, and how far along
// they are. A book counts in the year its reader marked it Finished, as the library's
// history records it; a book marked Finished and then unmarked does not count.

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
/** A reader's goal for a year: a number of books, or 0 when they have none. */
function goalOf(reader, year) {
  return (state.goals || []).find((g) => g.id === readerKey(reader) + '|' + year)?.target || 0;
}
/** Sets a reader's goal for a year; 0 takes it away. */
function setGoal(reader, year, target) {
  const key = readerKey(reader);
  if (!key || !Number.isInteger(year) || !Number.isInteger(target) || target < 0 || target > 1000)
    return false;
  if (goalOf(reader, year) === target) return false;
  const next = structuredClone(state),
    id = key + '|' + year;
  next.goals = (next.goals || []).filter((g) => g.id !== id);
  if (target) next.goals.push({ id, reader: key, year, target });
  if (!next.goals.length) delete next.goals;
  return commit(next);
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
function goalRing(done, target) {
  const share = target ? Math.min(100, (done / target) * 100) : 0;
  return (
    '<svg class="ring" viewBox="0 0 100 100" role="img" aria-label="' +
    esc(done + ' of ' + target + ' books') +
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
/** The ring and a line about the pace, for a reader with a goal this year; '' without. */
function goalBlock(reader, today) {
  const year = Number(today.slice(0, 4)),
    target = goalOf(reader, year);
  if (!target) return '';
  const done = booksFinishedIn(state.history, lendable(), year, reader).length,
    progress = goalProgress(done, target, today);
  return (
    '<div class="goal">' +
    goalRing(done, target) +
    '<div><p class="goal-line">' +
    esc(done + ' of ' + target + ' books finished in ' + year) +
    '</p><p class="small">' +
    esc(progress.words) +
    '</p></div></div>'
  );
}

// ---- Setting a goal (the Profile page) ------------------------------------------------
function drawGoalForm() {
  const reader = devicePref('reader') || '',
    year = new Date().getFullYear();
  $('#goal-form').hidden = !reader;
  $('#goal-none').hidden = !!reader;
  $('#goal-label').textContent = 'Books to finish in ' + year;
  if (document.activeElement !== $('#goal-target'))
    $('#goal-target').value = (reader && goalOf(reader, year)) || '';
  $('#goal-now').innerHTML = reader ? goalBlock(reader, localDay()) : '';
}
$('#goal-form').onsubmit = (e) => {
  e.preventDefault();
  const reader = devicePref('reader') || '',
    target = Number($('#goal-target').value || 0);
  if (!Number.isInteger(target) || target < 0 || target > 1000) {
    toast('A goal is a whole number of books, up to 1000.');
    return;
  }
  if (setGoal(reader, new Date().getFullYear(), target))
    toast(target ? 'Goal saved. It is on your home page.' : 'Goal removed.');
  render();
};
