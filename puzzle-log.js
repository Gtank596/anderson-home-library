'use strict';
// A puzzle on the table: the day it was started and who is doing it, how many days it took
// when it is completed, and which to do next.
//
// A puzzle's page already keeps a history of the times it was finished, with a note and a
// photo, and a tracker for missing pieces (collection-workbench.js, family-shelves.js).
// This adds the time in between. Starting one writes 'puzzle started' into the history;
// completing it writes the same 'family activity' entry the history form does, with the
// days it took; putting it away unfinished writes 'puzzle put away'.

const isPuzzle = (r) => r?.collectionId === 'set-puzzles';
/** The days from one day to another: 0 for the same day. */
const puzzleDaysApart = (from, to) =>
  Math.round((Date.parse(to + 'T12:00:00') - Date.parse(from + 'T12:00:00')) / 864e5);
/** The people a line names: "Ann, Ben & Cy" is three. */
const puzzlePeople = (words) =>
  String(words || '')
    .split(/,|&|\band\b/i)
    .map((name) => name.trim())
    .filter(Boolean);
/**
 * The start of a puzzle that is on the table now: its 'puzzle started' entry, or null when
 * it has been completed or put away since, or was never started.
 */
function puzzleTable(id, history = state.history) {
  let last = null;
  for (const h of history)
    if (
      h?.id === id &&
      ['puzzle started', 'puzzle put away', 'family activity'].includes(h.action) &&
      typeof h.at === 'string' &&
      (!last || h.at >= last.at)
    )
      last = h;
  return last?.action === 'puzzle started' && validLoanDate(last.date) ? last : null;
}
/** Every puzzle on the table now: [{ record, start }], the longest there first. */
function puzzlesOut(records = lendable(), history = state.history) {
  return records
    .filter(isPuzzle)
    .map((record) => ({ record, start: puzzleTable(record.id, history) }))
    .filter((p) => p.start)
    .sort((a, b) => a.start.date.localeCompare(b.start.date));
}
/** The times a puzzle was completed, the latest first: [{ date, people, days }]. */
function puzzleTimes(id, history = state.history) {
  return history
    .filter((h) => h?.id === id && h.action === 'family activity' && validLoanDate(h.date))
    .map((h) => ({
      date: h.date,
      people: typeof h.people === 'string' ? h.people : '',
      days: Number.isInteger(h.days) && h.days > 0 ? h.days : 0,
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
}
const puzzleDayWords = (day) =>
  Number(day.slice(8)) +
  ' ' +
  'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[Number(day.slice(5, 7)) - 1] +
  (day.slice(0, 4) === localDay().slice(0, 4) ? '' : ' ' + day.slice(0, 4));
const puzzleDayCount = (n) => n + (n === 1 ? ' day' : ' days');
/** "Completed 3 times · fastest 4 days · last on 12 Dec", or '' for one never completed. */
function puzzleStats(id, history = state.history) {
  const times = puzzleTimes(id, history),
    timed = times.filter((t) => t.days);
  if (!times.length) return '';
  return [
    'Completed ' + (times.length === 1 ? 'once' : times.length + ' times'),
    timed.length ? 'fastest ' + puzzleDayCount(Math.min(...timed.map((t) => t.days))) : '',
    'last on ' + puzzleDayWords(times[0].date),
  ]
    .filter(Boolean)
    .join(' · ');
}
/** Who has done a puzzle: those who marked it, and those its history names. */
function puzzleDoneBy(record, history = state.history) {
  const keys = new Set();
  for (const n of record.readers || []) if (n.status === 'Finished') keys.add(readerKey(n.name));
  for (const t of puzzleTimes(record.id, history))
    for (const name of puzzlePeople(t.people)) keys.add(readerKey(name));
  keys.delete('');
  return keys;
}
/** Puts a puzzle on the table today, with who is doing it. */
function startPuzzle(id, people = [], day = todayForLoan()) {
  const copy = state.records.find((r) => r.id === id && !r.deleted);
  if (!isPuzzle(copy) || copy.loan || puzzleTable(id)) return false;
  const next = structuredClone(state);
  next.history.push({
    id,
    action: 'puzzle started',
    at: new Date().toISOString(),
    date: day,
    people: people.join(', ').slice(0, 200),
  });
  return commit(next, 'start of ' + copyTitle(copy), copyTitle(copy) + ' is on the table.');
}
/** Takes a puzzle off the table unfinished. */
function putAwayPuzzle(id) {
  const copy = state.records.find((r) => r.id === id);
  if (!copy || !puzzleTable(id)) return false;
  const next = structuredClone(state);
  next.history.push({ id, action: 'puzzle put away', at: new Date().toISOString() });
  return commit(next, 'putting away of ' + copyTitle(copy), copyTitle(copy) + ' is put away.');
}
/**
 * Completes the puzzle on the table: the same entry the history form writes, with how many
 * days it took, counting the day it was started and the day it was finished.
 */
function completePuzzle(id, day = todayForLoan()) {
  const start = puzzleTable(id);
  if (!start || day < start.date) return false;
  const next = structuredClone(state),
    copy = next.records.find((r) => r.id === id),
    days = puzzleDaysApart(start.date, day) + 1;
  next.history.push({
    id,
    action: 'family activity',
    at: new Date().toISOString(),
    date: day,
    people: typeof start.people === 'string' ? start.people : '',
    note: 'Took ' + puzzleDayCount(days) + '.',
    photo: '',
    days,
  });
  if (!copy.data.completed || copy.data.completed < day) copy.data.completed = day;
  return commit(
    next,
    'completion of ' + copyTitle(copy),
    copyTitle(copy) + ' completed in ' + puzzleDayCount(days) + '.',
  );
}

// ---- On a puzzle's page -----------------------------------------------------------------------
// Who is sitting down to the puzzle whose page is open, until one is started.
let puzzleWith = { id: '', names: new Set() };
/** The part of a puzzle's page about the table: called once the rest of it is drawn. */
function puzzleTablePart(copy) {
  if (!isPuzzle(copy) || copy.deleted) return;
  if (puzzleWith.id !== copy.id)
    puzzleWith = { id: copy.id, names: new Set([devicePref('reader')].filter(Boolean)) };
  const start = puzzleTable(copy.id),
    stats = puzzleStats(copy.id),
    today = todayForLoan(),
    hasPhoto = catalogSchema(copy.collectionId)?.fields.some(
      (f) => f.id === 'finishedPhoto' && f.type === 'photo' && !f.hidden,
    );
  const body = start
    ? '<p><strong>On the table since ' +
      esc(puzzleDayWords(start.date)) +
      '</strong> · day ' +
      (Math.max(0, puzzleDaysApart(start.date, today)) + 1) +
      (start.people ? ' · ' + esc(start.people) : '') +
      '</p><div class="shelf-chips"><button type="button" class="chip bookcase-done" data-puzzle-done>Completed today</button><button type="button" class="chip chip--plain" data-puzzle-away>Put it away unfinished</button></div>'
    : copy.loan
      ? '<p class="small">It is out on loan.</p>'
      : '<div class="shelf-chips" role="group" aria-label="Who is doing it">' +
        knownReaders()
          .map(
            (name) =>
              '<button type="button" class="chip" data-puzzle-who="' +
              esc(name) +
              '" aria-pressed="' +
              puzzleWith.names.has(name) +
              '">' +
              esc(name) +
              '</button>',
          )
          .join('') +
        '<button type="button" class="chip bookcase-done" data-puzzle-start>Start this puzzle</button></div>';
  ($('#puzzle-condition') || $('#loan-controls')).insertAdjacentHTML(
    'beforebegin',
    '<section class="copy-part puzzle-table" id="puzzle-table"><h3>On the table</h3>' +
      (stats ? '<p class="small">' + esc(stats) + '</p>' : '') +
      body +
      (stats && hasPhoto
        ? '<div class="shelf-chips"><button type="button" class="chip chip--plain" data-puzzle-photo>' +
          (copy.data.finishedPhoto
            ? 'Retake the photo of it finished'
            : 'Add a photo of it finished') +
          '</button><input type="file" id="puzzle-photo-file" accept="image/*" hidden></div>'
        : '') +
      '<p id="puzzle-said" class="small" role="status"></p></section>',
  );
  const redraw = () => {
    render();
    detail(copy.id);
  };
  $('#puzzle-table').onclick = (e) => {
    const d = e.target.closest('button')?.dataset;
    if (!d) return;
    if (d.puzzleWho) {
      if (puzzleWith.names.has(d.puzzleWho)) puzzleWith.names.delete(d.puzzleWho);
      else puzzleWith.names.add(d.puzzleWho);
      e.target.closest('button').setAttribute('aria-pressed', puzzleWith.names.has(d.puzzleWho));
    } else if (d.puzzleStart !== undefined) {
      if (startPuzzle(copy.id, [...puzzleWith.names])) redraw();
    } else if (d.puzzleDone !== undefined) {
      if (completePuzzle(copy.id)) redraw();
    } else if (d.puzzleAway !== undefined) {
      if (putAwayPuzzle(copy.id)) redraw();
    } else if (d.puzzlePhoto !== undefined) {
      if (typeof parentOnly === 'function' && parentOnly('Changing a photo')) return;
      $('#puzzle-photo-file').click();
    }
  };
  const file = $('#puzzle-photo-file');
  if (file)
    file.onchange = async () => {
      if (!file.files.length) return;
      try {
        const key = await saveItemPhoto(file.files[0]),
          next = structuredClone(state),
          r = next.records.find((x) => x.id === copy.id);
        r.data.finishedPhoto = key;
        next.history.push({ id: r.id, action: 'edit item', at: new Date().toISOString() });
        if (commit(next, 'photo of ' + copyTitle(r), 'The photo is on its page.')) redraw();
      } catch (err) {
        $('#puzzle-said').textContent = err.message;
      }
    };
}
/** What lending a puzzle with pieces missing asks first, or '' when nothing is missing. */
function puzzleLendWarning(copies) {
  const short = copies.filter(
    (r) =>
      isPuzzle(r) &&
      (r.data.missing ||
        r.data.condition === 'Missing pieces' ||
        (typeof puzzleIssues === 'function' && puzzleIssues(r).some((h) => !h.found))),
  );
  if (!short.length) return '';
  return (
    short.map((r) => copyTitle(r)).join(', ') +
    (short.length === 1 ? ' has' : ' have') +
    ' pieces missing. Lend ' +
    (short.length === 1 ? 'it' : 'them') +
    ' anyway?'
  );
}

// ---- Puzzle next, on the collection's page ----------------------------------------------------
const puzzleWant = { pieces: '', who: new Set(), deal: 0 };
const puzzleBands = [
  ['small', 'Up to 500', (n) => n > 0 && n <= 500],
  ['middle', '501 to 1000', (n) => n > 500 && n <= 1000],
  ['large', 'Over 1000', (n) => n > 1000],
];
/**
 * Puzzles to do next: [{ record, reason }], the best first. Nothing on loan or on the
 * table; those the people sitting down have not done before those they have, then those
 * nobody has completed, then the one put away longest. One with pieces missing comes last.
 */
function puzzlePicks(rows, want = puzzleWant, seed = localDay()) {
  const band = puzzleBands.find(([name]) => name === want.pieces),
    who = [...want.who].map(readerKey).filter(Boolean);
  return seededOrder(
    rows.filter(
      (r) =>
        isPuzzle(r) &&
        !r.loan &&
        !r.deleted &&
        !puzzleTable(r.id) &&
        (!band || band[2](Number(r.data.pieces) || 0)),
    ),
    dayNumber(seed + want.deal),
  )
    .map((record) => {
      const done = puzzleDoneBy(record),
        times = puzzleTimes(record.id),
        been = who.filter((key) => done.has(key)).length,
        short =
          !!record.data.missing ||
          record.data.condition === 'Missing pieces' ||
          (typeof puzzleIssues === 'function' && puzzleIssues(record).some((h) => !h.found));
      return {
        record,
        score: (short ? -100 : 0) - been * 10 + (done.size || times.length ? 0 : 5),
        last: times[0]?.date || '',
        reason: [
          record.data.pieces ? record.data.pieces + ' pieces' : '',
          short
            ? 'pieces missing'
            : !done.size && !times.length
              ? 'never completed'
              : who.length && !been
                ? who.length === 1
                  ? 'new to ' + [...want.who][0]
                  : 'new to everyone here'
                : times[0]
                  ? 'last done ' + puzzleDayWords(times[0].date)
                  : 'done before',
        ]
          .filter(Boolean)
          .join(' · '),
      };
    })
    .sort((a, b) => b.score - a.score || a.last.localeCompare(b.last));
}
function drawPuzzleNext(schema, rows) {
  const box = $('#custom-puzzles');
  box.hidden =
    schema.id !== 'set-puzzles' ||
    rows.length < 2 ||
    (typeof selecting !== 'undefined' && selecting) ||
    !!$('#custom-search').value;
  if (box.hidden) {
    box.innerHTML = '';
    return;
  }
  const out = puzzlesOut(rows),
    today = todayForLoan(),
    bands = puzzleBands.filter(([, , fits]) => rows.some((r) => fits(Number(r.data.pieces) || 0))),
    readers = knownReaders();
  if (!bands.some(([name]) => name === puzzleWant.pieces)) puzzleWant.pieces = '';
  const picks = puzzlePicks(rows),
    from = picks.length ? (puzzleWant.deal * 3) % picks.length : 0,
    three = [...picks.slice(from), ...picks.slice(0, from)].slice(0, 3);
  box.innerHTML =
    '<details class="today-panel tonight-fold" data-fold="puzzleOpen"' +
    // With one on the table it is shown open, whatever the device last chose.
    (out.length ? ' data-forced open' : devicePref('puzzleOpen') ? ' open' : '') +
    '><summary>Puzzle next' +
    (out.length ? ' · ' + out.length + ' on the table' : '') +
    '</summary>' +
    (out.length
      ? '<h3 class="fold-heading">On the table</h3><div class="book-strip" tabindex="0" role="group" aria-label="On the table">' +
        out
          .map(({ record, start }) =>
            actionTile(
              record,
              'Day ' +
                (Math.max(0, puzzleDaysApart(start.date, today)) + 1) +
                (start.people ? ' · ' + start.people : ''),
            ),
          )
          .join('') +
        '</div><h3 class="fold-heading">Next</h3>'
      : '') +
    '<div class="tonight-ask">' +
    (bands.length > 1
      ? '<div class="bookcase-buttons" role="group" aria-label="How many pieces">' +
        [['', 'Any size'], ...bands]
          .map(
            ([name, label]) =>
              '<button type="button" class="chip" data-pieces="' +
              name +
              '" aria-pressed="' +
              (puzzleWant.pieces === name) +
              '">' +
              label +
              '</button>',
          )
          .join('') +
        '</div>'
      : '') +
    (readers.length
      ? '<div class="shelf-chips" role="group" aria-label="Who is doing it">' +
        readers
          .map(
            (name) =>
              '<button type="button" class="chip" data-puzzle-who="' +
              esc(name) +
              '" aria-pressed="' +
              puzzleWant.who.has(name) +
              '">' +
              esc(name) +
              '</button>',
          )
          .join('') +
        '</div>'
      : '') +
    '</div>' +
    (three.length
      ? '<div class="book-strip" tabindex="0" role="group" aria-label="Puzzle next">' +
        three.map(({ record, reason }) => actionTile(record, reason)).join('') +
        '</div>' +
        (picks.length > 3 ? '<button type="button" class="chip" data-deal>Not these</button>' : '')
      : '<p class="small">Nothing here fits that. Try another size.</p>') +
    '</details>';
}
$('#custom-puzzles').onclick = (e) => {
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  if (d.copy) return detail(d.copy);
  if (d.pieces !== undefined) {
    puzzleWant.pieces = d.pieces;
    puzzleWant.deal = 0;
  } else if (d.puzzleWho) {
    if (puzzleWant.who.has(d.puzzleWho)) puzzleWant.who.delete(d.puzzleWho);
    else puzzleWant.who.add(d.puzzleWho);
    puzzleWant.deal = 0;
  } else if (d.deal !== undefined) puzzleWant.deal++;
  else return;
  renderCollections();
};
$('#custom-puzzles').addEventListener(
  'toggle',
  (e) => {
    if (
      e.target.dataset?.fold === 'puzzleOpen' &&
      e.target.dataset.forced === undefined &&
      e.target.open !== !!devicePref('puzzleOpen')
    )
      setDevicePref('puzzleOpen', e.target.open);
  },
  true,
);
