'use strict';
// Where the library's history is kept in the private repository.
//
// The shared library is in two places there. `anderson-library-sync.json` holds the
// library as it is now: its copies, collections, wishes, shelves and goals. The `history`
// folder holds what happened to it, a file for each month (`2026-12.json`), and another
// for a month that outgrows one (`2026-12.2.json`). So the first file does not grow with
// every change, and no file grows for ever.
//
// On a device the history is still one list (state.history). The functions here turn that
// list into files and back, and say what a device's list becomes when it meets the shared
// one. Asking GitHub for the files is family-sync.js's part.

const sharedFile = 'anderson-library-sync.json',
  historyFolder = 'history',
  // The layout the shared file is written in. Layout 1 kept the history inside the file;
  // layout 2 moved it out; layout 3 may carry the parent code; layout 4 may carry text of
  // several lines with photos named among them, and reviews; layout 5 may carry the
  // shopping list and the week's meals. An app reads the layouts it knows and refuses a
  // later one, so one that would drop what it does not know of, or not keep to it (taking a
  // recipe's photos for spare ones, say), never writes over the file.
  sharedLayout = 5,
  // How long a month's file may get, in characters, before the month starts another.
  historyPartSize = 400000;

/** What makes two entries the same one: their text, to the letter. */
const historyKey = (entry) => JSON.stringify(entry);
/** The month an entry is filed under ('2026-12'), or 'undated' for one that says no day. */
function historyMonth(entry) {
  const at = typeof entry?.at === 'string' ? entry.at : '';
  return /^\d{4}-(0[1-9]|1[0-2])-/.test(at) ? at.slice(0, 7) : 'undated';
}
/** The file a month's entries go in: its first ('2026-12.json') or a later one. */
const historyFileName = (month, part = 1) => month + (part > 1 ? '.' + part : '') + '.json';
/** The month and the part a file holds, or null for a file that is not one of ours. */
function historyFilePlace(name) {
  const m = /^(\d{4}-(?:0[1-9]|1[0-2])|undated)(?:\.([1-9]\d*))?\.json$/.exec(String(name));
  return m && m[2] !== '1' ? { month: m[1], part: Number(m[2] || 1) } : null;
}
/** Orders the files: month by month, a month's parts in turn, the undated last. */
function historyFileOrder(a, b) {
  const x = historyFilePlace(a),
    y = historyFilePlace(b);
  return (x.month > y.month) - (x.month < y.month) || x.part - y.part;
}
/** A file as it is written: one entry to a line, so that a change to it reads as a change. */
const historyFileText = (entries) =>
  entries.length ? '[\n' + entries.map(historyKey).join(',\n') + '\n]\n' : '[]\n';
/** The entries a file's text holds. Throws when it is not a list of entries. */
function historyFileEntries(text, name) {
  let list = null;
  try {
    list = JSON.parse(text);
  } catch {}
  if (!Array.isArray(list) || list.some((h) => !h || typeof h !== 'object' || Array.isArray(h)))
    throw Error('The history file ' + name + ' in the repository is not in the expected format.');
  return list;
}
/** Every entry of some files, in the files' order, each entry once: `files` is [[name, entries]]. */
function joinHistory(files) {
  const seen = new Set(),
    all = [];
  for (const [, entries] of files)
    for (const entry of entries) {
      const key = historyKey(entry);
      if (seen.has(key)) continue;
      seen.add(key);
      all.push(entry);
    }
  return all;
}
/**
 * What a device's history becomes when it meets the shared one. `base` is the shared
 * history as this device last saw it, `local` the device's own, `remote` the shared one now.
 * The shared entries come first, in their order, then what is new on this device. An entry
 * that has gone from the shared history since this device saw it there is gone here too,
 * and one this device has taken back is taken out of the shared history: so a history that
 * was cleared stays cleared, on every device.
 */
function mergeHistory(base, local, remote) {
  const keys = (list) => new Set(list.map(historyKey)),
    before = keys(base),
    mine = keys(local),
    theirs = keys(remote);
  return joinHistory([
    ['', remote.filter((h) => !before.has(historyKey(h)) || mine.has(historyKey(h)))],
    ['', local.filter((h) => !theirs.has(historyKey(h)) && !before.has(historyKey(h)))],
  ]);
}
/**
 * The files a history is kept in: [[name, entries]], in order. `files` are the files as
 * they are now. An entry stays in the file it is in; one that is in none goes at the end of
 * its month's latest file, or starts the month's next file when that one is full. A file
 * whose entries have all gone is kept, empty.
 */
function planHistoryFiles(history, files = [], size = historyPartSize) {
  const wanted = new Set(history.map(historyKey)),
    placed = new Set(),
    plan = new Map(),
    length = new Map(),
    latest = new Map();
  const weigh = (entries) => entries.reduce((n, h) => n + historyKey(h).length + 2, 2);
  for (const [name, entries] of [...files].sort(([a], [b]) => historyFileOrder(a, b))) {
    const kept = entries.filter((h) => {
      const key = historyKey(h);
      if (!wanted.has(key) || placed.has(key)) return false;
      placed.add(key);
      return true;
    });
    const { month, part } = historyFilePlace(name);
    plan.set(name, kept);
    length.set(name, weigh(kept));
    latest.set(month, Math.max(part, latest.get(month) || 0));
  }
  for (const entry of history) {
    const key = historyKey(entry);
    if (placed.has(key)) continue;
    placed.add(key);
    const month = historyMonth(entry),
      part = latest.get(month) || 0;
    let name = part ? historyFileName(month, part) : '';
    if (!part || (plan.get(name).length && length.get(name) + key.length + 2 > size)) {
      name = historyFileName(month, part + 1);
      plan.set(name, []);
      length.set(name, 2);
      latest.set(month, part + 1);
    }
    plan.get(name).push(entry);
    length.set(name, length.get(name) + key.length + 2);
  }
  return [...plan].sort(([a], [b]) => historyFileOrder(a, b));
}
/** The part of a library the shared file itself holds: all of it but the history. */
function sharedMain(library) {
  const { history, ...rest } = library;
  return { ...rest, version: sharedLayout };
}
/** The history an older shared file carries inside it. A file in the present layout has none. */
const sharedOwnHistory = (main) => (Array.isArray(main?.history) ? main.history : []);
/**
 * A library put back together from the shared file and the history's files, as the rest of
 * the app knows one. Throws for a file this app cannot read, which it then leaves alone.
 */
function sharedWhole(main, history) {
  if (!main || typeof main !== 'object' || Array.isArray(main))
    throw Error('The shared file is not in the expected format.');
  if (![1, 2, 3, 4, sharedLayout].includes(main.version)) {
    const newer = Number(main.version) > sharedLayout,
      error = Error(
        newer
          ? 'The shared library was saved by a newer version of this app. Take the update to sync again: Settings, then Check for a new version.'
          : 'The shared file is not in the expected format.',
      );
    // The sync takes the update by itself when this is why it could not read (updates.js).
    error.newer = newer;
    throw error;
  }
  return { ...main, version: 1, history };
}

/**
 * How what was read back differs from what was written, in a few words; '' when it does not.
 * `what` names it: the shared file, or one of the history's files.
 */
function writtenDifference(what, wrote, read) {
  if (JSON.stringify(wrote) === JSON.stringify(read)) return '';
  const count = (value) =>
    Array.isArray(value)
      ? value.length + ' entries'
      : Array.isArray(value?.records)
        ? value.records.length + ' copies'
        : 'nothing that can be read';
  return count(wrote) === count(read)
    ? what + ': the same count, other contents'
    : what + ': ' + count(wrote) + ' written, ' + count(read) + ' read back';
}

// ---- A fresh start ------------------------------------------------------------------------------
// The history is partly a diary (this was moved, that was edited) and partly the only
// place some facts are kept: when a shelf was last checked and what was on it, which readers
// there are, who lent what to whom. Clearing it keeps the second kind and lets the first go.

// What is only ever read back as a line of the diary.
const diaryOnly = [
  'move shelf',
  'edit',
  'edit item',
  'archive',
  'restore',
  'undo',
  'reader note',
  'read before',
  'save scanned ISBN',
  'handoff update',
  'import',
  'loan due date',
];
// What records that a copy joined the library, which is where its day of arrival is kept.
const arrivalActions = ['add', 'add item', 'batch barcode add', 'CSV import'];
/**
 * A library with its history cleared down to what the app still goes by:
 * { records, history, cleared, kept, dated }.
 *
 * Kept, as they are: the latest check of each place; every reader made, pick, family
 * activity, puzzle piece, loan and return; the arrival of each copy the library still has,
 * archived ones too; and anything of a kind this app does not know. The day a reader finished something, which
 * until now only the history said, is written onto that reader's own entry (`dated` says
 * for how many). What is cleared is counted, year by year, in one entry for each year (see
 * summariseHistory in review.js), so that a year's review still has its numbers.
 * `at` is the moment of the clearing, as the time those entries carry.
 */
function freshStart(records, history, at = new Date().toISOString()) {
  const copies = structuredClone(records),
    byId = new Map(copies.map((r) => [r.id, r]));
  // The days that only the history knows are written down before it goes.
  let dated = 0;
  for (const f of finishes(history, copies)) {
    const entry = (f.record.readers || []).find((n) => readerKey(n.name) === f.key);
    if (!entry || entry.finished || !f.exact) continue;
    entry.finished = f.day;
    dated++;
  }
  const lastChecks = new Map();
  history.forEach((h, i) => {
    if (h?.action === 'shelf check') lastChecks.set(h.location, i);
  });
  const stays = (h, i) => {
    if (!h || typeof h !== 'object') return false;
    if (h.action === 'shelf check') return lastChecks.get(h.location) === i;
    // An archived copy can be brought back, and then its day of arrival is wanted again.
    if (arrivalActions.includes(h.action)) return byId.has(h.id);
    return !diaryOnly.includes(h.action);
  };
  const kept = history.filter(stays),
    cleared = history.filter((h, i) => !stays(h, i));
  // One entry for each year something was cleared from, the earliest year first.
  const years = [
    ...new Set(
      cleared
        .filter((h) => h && typeof h.at === 'string' && Number.isFinite(Date.parse(h.at)))
        .map((h) => Number(localDay(new Date(h.at)).slice(0, 4))),
    ),
  ].sort((a, b) => a - b);
  const summaries = years
    .map((year) => summariseHistory(cleared, copies, year, at))
    .filter((summary) => summary.entries);
  return {
    records: copies,
    history: [...kept, ...summaries],
    cleared: cleared.length,
    kept: kept.length,
    dated,
  };
}
