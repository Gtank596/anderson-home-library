'use strict';
// What the library offers beyond books, and for more than one person.
//
// Every collection has its own word for done: a film is watched, a puzzle completed, a
// game played. With that word, anything in any collection can be put on a reader's
// list, marked done, rated, and suggested.
//
// "Tonight" suggests something for whoever is in the room: a book for each reader, and
// one thing from the other collections to do together in the time there is.
//
// The Explore page, which More in the bottom bar opens, leads to every page that is not
// in the bar itself, each with a line about what is there right now.

// ---- Each collection's own words ---------------------------------------------------------
const doneWordsFor = {
  film: { done: 'Watched', want: 'Want to watch', did: 'You watched it', things: 'films' },
  puzzle: { done: 'Completed', want: 'Want to do', did: 'You completed it', things: 'puzzles' },
  game: { done: 'Played', want: 'Want to play', did: 'You played it', things: 'games' },
  music: { done: 'Listened', want: 'Want to hear', did: 'You listened to it', things: 'albums' },
  recipe: { done: 'Made it', want: 'Want to make', did: 'You made it', things: 'recipes' },
};
/** The words for a copy's collection: { done, want, did, things }. */
function doneWords(r) {
  const schema = r.collectionId ? catalogSchema(r.collectionId) : null;
  if (!schema)
    return { done: 'Finished', want: 'Want to read', did: 'You finished it', things: 'books' };
  return (
    doneWordsFor[schema.icon] || {
      done: 'Done',
      want: 'On my list',
      did: 'You are done with it',
      things: norm(schema.name) || 'items',
    }
  );
}
/**
 * What a reader might turn to next in one of the other collections: [{ record, reason,
 * score }]. What is on their list first, then what the family rated four stars or
 * more, then anything they have not done yet. Nothing out on loan.
 */
function nextIn(records, collectionId, reader, limit = 6, mix = '') {
  const key = readerKey(reader);
  if (!key) return [];
  const picks = [];
  for (const r of records) {
    if (r.collectionId !== collectionId || r.loan || r.deleted) continue;
    const mine = (r.readers || []).find((n) => readerKey(n.name) === key);
    if (mine?.status === 'Finished') continue;
    const fan = (r.readers || [])
      .filter((n) => readerKey(n.name) !== key && n.rating >= 4)
      .sort((a, b) => b.rating - a.rating)[0];
    picks.push(
      mine?.status === 'Want to read'
        ? { record: r, score: 70, reason: 'On your list' }
        : fan
          ? {
              record: r,
              score: 55 + fan.rating,
              reason: fan.name + ' gave it ' + fan.rating + ' stars',
            }
          : { record: r, score: 10, reason: 'Not ' + doneWords(r).done.toLowerCase() + ' yet' },
    );
  }
  return picks
    .sort(
      (a, b) =>
        b.score - a.score ||
        (mix ? dayNumber(mix + a.record.id) - dayNumber(mix + b.record.id) : 0) ||
        String(a.record.data.Title).localeCompare(String(b.record.data.Title)),
    )
    .slice(0, limit);
}

// ---- Tonight -------------------------------------------------------------------------------
/** Every reader the library knows, by name. */
function knownReaders() {
  const names = new Map();
  const add = (name) => {
    const key = readerKey(name || '');
    if (key && !names.has(key)) names.set(key, String(name).trim());
  };
  for (const r of state.records) for (const n of r.readers || []) add(n.name);
  for (const h of state.history)
    if (h?.action === 'create reader' && typeof h.reader === 'string') add(h.reader);
  return [...names.values()].sort((a, b) => a.localeCompare(b));
}
/** Whether something fits the time there is. A film by its runtime, a puzzle by its pieces. */
function fitsTime(r, minutes) {
  const runtime = Number(r.data.runtime),
    pieces = Number(r.data.pieces);
  if (runtime > 0) return runtime <= minutes;
  // A rough pace: five pieces a minute between the people at the table.
  if (pieces > 0) return minutes >= 480 || pieces <= minutes * 5;
  return true;
}
/**
 * Something for everyone who is here: { books, together }.
 * `books` has one suggestion for each reader, no copy offered twice: [{ reader, record,
 * reason }]. `together` is one thing from the other collections that fits `minutes`
 * and that nobody here has done, or null: { record, reason }.
 */
function tonightPlan(records, readers, minutes, mix = '') {
  const here = readers.map((name) => ({ name, key: readerKey(name) })).filter((p) => p.key),
    books = records.filter((r) => !r.collectionId),
    taken = new Set(),
    plan = { books: [], together: null };
  for (const { name } of here) {
    const offer =
      nextReads(books, name, 8, mix).find((x) => !taken.has(workKey(x.record.data))) ||
      (() => {
        // With no ratings to go on: something on its shelf they have not read.
        const record = todaysPick(
          books.filter((r) => !taken.has(workKey(r.data))),
          mix || 'tonight',
          name,
        );
        return record ? { record, reason: 'Something you have not read' } : null;
      })();
    if (!offer) continue;
    taken.add(workKey(offer.record.data));
    plan.books.push({ reader: name, record: offer.record, reason: offer.reason });
  }
  if (!here.length) return plan;
  const keys = new Set(here.map((p) => p.key));
  const choices = [];
  for (const r of records) {
    if (!r.collectionId || r.loan || r.deleted || !fitsTime(r, minutes)) continue;
    const entries = (r.readers || []).filter((n) => keys.has(readerKey(n.name)));
    if (entries.some((n) => n.status === 'Finished')) continue;
    const listed = entries.find((n) => n.status === 'Want to read'),
      fan = (r.readers || []).filter((n) => n.rating >= 4).sort((a, b) => b.rating - a.rating)[0],
      runtime = Number(r.data.runtime);
    choices.push({
      record: r,
      score: (listed ? 70 : 0) + (fan ? 50 + fan.rating : 0) + (runtime > 0 ? 5 : 0),
      reason: listed
        ? 'On ' + listed.name + '’s list'
        : fan
          ? fan.name + ' gave it ' + fan.rating + ' stars'
          : runtime > 0
            ? 'Fits the time: ' + runtime + ' minutes'
            : 'Something none of you has ' + doneWords(r).done.toLowerCase(),
    });
  }
  plan.together =
    choices.sort(
      (a, b) =>
        b.score - a.score ||
        (mix ? dayNumber(mix + a.record.id) - dayNumber(mix + b.record.id) : 0) ||
        String(a.record.data.Title).localeCompare(String(b.record.data.Title)),
    )[0] || null;
  if (plan.together) delete plan.together.score;
  return plan;
}
// Who is here and how long there is, as chosen on the home page.
const tonightWho = new Set();
let tonightMinutes = 120,
  tonightTouched = false;
const tonightTimes = [
  [30, 'Half an hour'],
  [120, 'An hour or two'],
  [480, 'All evening'],
];
/** The Tonight panel's contents, for the home page (today.js draws the panel around it). */
function tonightBlock(today) {
  const everyone = knownReaders(),
    reader = devicePref('reader') || '';
  // Until someone says otherwise, whoever the device belongs to is taken to be here.
  if (!tonightTouched) {
    tonightWho.clear();
    if (reader) tonightWho.add(readerKey(reader));
  }
  if (!everyone.length) return '';
  const here = everyone.filter((name) => tonightWho.has(readerKey(name)));
  const chip = (attribute, value, label, on) =>
    '<button type="button" class="chip shelf-chip" ' +
    attribute +
    '="' +
    esc(value) +
    '" aria-pressed="' +
    on +
    '">' +
    esc(label) +
    '</button>';
  const plan = tonightPlan(lendable(), here, tonightMinutes, today);
  const row = (label, record, reason, action) =>
    '<li class="today-row"><div><small>' +
    esc(label) +
    '</small><button type="button" class="copy-link" data-copy="' +
    esc(record.id) +
    '">' +
    esc(copyTitle(record)) +
    '</button><small>' +
    esc(reason) +
    '</small></div>' +
    action +
    '</li>';
  return (
    '<div class="tonight-chips" role="group" aria-label="Who is here">' +
    everyone
      .map(
        (name) =>
          '<button type="button" class="chip shelf-chip" data-who="' +
          esc(name) +
          '" aria-pressed="' +
          tonightWho.has(readerKey(name)) +
          '">' +
          (typeof faceHtml === 'function' ? faceHtml(name) : '') +
          esc(name) +
          '</button>',
      )
      .join('') +
    '</div><div class="tonight-chips" role="group" aria-label="How long there is">' +
    tonightTimes
      .map(([minutes, label]) => chip('data-time', minutes, label, minutes === tonightMinutes))
      .join('') +
    '</div>' +
    (here.length
      ? '<ul>' +
        plan.books
          .map(({ reader: name, record, reason }) =>
            row(
              name,
              record,
              reason,
              '<button type="button" class="row-action" data-begin="' +
                esc(record.id) +
                '" data-reader="' +
                esc(name) +
                '">Start</button>',
            ),
          )
          .join('') +
        (plan.together
          ? row(
              here.length > 1 ? 'Together' : 'Or instead',
              plan.together.record,
              plan.together.reason,
              '',
            )
          : '') +
        '</ul>'
      : '<p class="small">Choose who is here.</p>')
  );
}

// ---- The Explore page ------------------------------------------------------------------------
function drawExplore() {
  const everything = lendable(),
    books = active(),
    today = localDay(),
    year = Number(today.slice(0, 4)),
    reader = devicePref('reader') || '',
    wishes = (state.wishes || []).filter((w) => !w.found),
    gaps = seriesShelf(books).filter((s) => s.missing.length).length,
    marks = bookmarksOf(everything).length,
    lists = savedLists().length,
    reading = reader
      ? everything.filter((r) =>
          (r.readers || []).some(
            (n) => readerKey(n.name) === readerKey(reader) && n.status === 'Reading',
          ),
        )
      : [],
    read = booksFinishedIn(state.history, everything, year, reader).length,
    pretty = books.filter((r) => r.data['Shelf Area'] === 'Pretty Side').length,
    plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const tiles = [
    [
      'reading',
      'reading',
      'Reading room',
      reader
        ? reading.length
          ? 'You are reading ' +
            copyTitle(reading[0]) +
            (reading.length > 1 ? ' and ' + (reading.length - 1) + ' more' : '')
          : 'Nothing on the go. See what to read next.'
        : 'Each reader’s goal, list and what to read next',
    ],
    [
      'bookmarks',
      'bookmark',
      'Bookmarks & lists',
      plural(marks, 'bookmark', 'bookmarks') + ' · ' + plural(lists, 'list', 'lists'),
    ],
    [
      'wishes',
      'star',
      'Wish list',
      wishes.length
        ? plural(wishes.length, 'wish', 'wishes') +
          (wishes.find((w) => w.top) || wishes[0]
            ? ' · ' + (wishes.find((w) => w.top) || wishes[0]).title
            : '')
        : 'Nothing wished for yet',
    ],
    [
      'series',
      'series',
      'Series',
      gaps
        ? plural(gaps, 'series has', 'series have') + ' a volume missing'
        : 'Every series in reading order',
    ],
    [
      'pretty',
      'shelves',
      'Bookcases',
      plural(shelfAreas(books).length, 'bookcase', 'bookcases') +
        ' · ' +
        plural(pretty, 'copy', 'copies') +
        ' on the Pretty Side',
    ],
    ['tidy', 'checksave', 'Loose ends', typeof looseEndLine === 'function' ? looseEndLine() : ''],
    [
      'libraries',
      'libraries',
      'Other libraries',
      typeof libraryLinks === 'function' && libraryLinks().length
        ? libraryLinks()
            .map((l) => l.name)
            .slice(0, 3)
            .join(' · ')
        : 'Look through a library kept in another house',
    ],
    [
      'review',
      'calendar',
      'Year in review',
      read
        ? plural(read, 'book', 'books') + ' finished in ' + year + (reader ? '' : ' by the family')
        : 'The year so far, and every year before it',
    ],
    [
      'insights',
      'insights',
      'All time',
      plural(books.length, 'book', 'books') + ' in charts: genres, shelves, lending',
    ],
  ];
  // A main page the reader moved out of the bottom bar is reached from here instead.
  const kid = typeof deviceIsParent === 'function' && !deviceIsParent(),
    bar = typeof barShown === 'function' ? barShown() : ['catalog', 'store', 'loans'],
    out = everything.filter((r) => r.loan).length;
  const mains = [
    [
      'catalog',
      'collection',
      'Collection',
      plural(books.length, 'book', 'books') + ' to search and filter',
    ],
    ['store', 'store', 'Bookstore', 'Check a book before you buy it'],
    [
      'loans',
      'loans',
      'Loans',
      out ? plural(out, 'copy', 'copies') + ' out on loan' : 'Nothing is out on loan',
    ],
  ].filter(([page]) => !bar.includes(page));
  tiles.unshift(...mains);
  // A kid's device leaves out the pages it has nothing to do on (parent-code.js).
  if (kid)
    for (const page of ['tidy', 'loans']) {
      const at = tiles.findIndex(([name]) => name === page);
      if (at >= 0) tiles.splice(at, 1);
    }
  $('#explore-tiles').innerHTML = tiles
    .map(
      ([page, icon, name, line]) =>
        '<a class="explore-tile" href="#/' +
        page +
        '"><svg class="ui-icon" aria-hidden="true" focusable="false"><use href="#icon-' +
        icon +
        '"></use></svg><h2>' +
        esc(name) +
        '</h2><p>' +
        esc(line) +
        '</p></a>',
    )
    .join('');
}
