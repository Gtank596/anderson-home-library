'use strict';
// The year in review: what one reader, or the whole family, read in a year, told as a
// short run of cards to swipe through, and what the library lent and gained. It is
// worked out from the library's history and from the years readers gave for books they
// finished before the app kept track. The year can be saved as a picture.

/** The values that occur most, most frequent first: [[value, count], ...]. */
function mostOf(values) {
  const counts = new Map();
  for (const v of values) if (v) counts.set(v, (counts.get(v) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
}
/** Every loan in the history: { id, from, to, borrower, days }. `to` is null while it is out. */
function loanSpans(history, today) {
  const open = new Map(),
    spans = [];
  for (const h of [...history]
    .filter((h) => h && typeof h.at === 'string' && Number.isFinite(Date.parse(h.at)))
    .sort((a, b) => a.at.localeCompare(b.at))) {
    if (h.action === 'lend') {
      const span = {
        id: h.id,
        // The day the loan itself says it began, which may be before it was written down.
        from: validLoanDate(h.after?.date) ? h.after.date : localDay(new Date(h.at)),
        to: null,
        borrower: h.after?.borrower || '',
      };
      open.set(h.id, span);
      spans.push(span);
    } else if (h.action === 'return' && open.has(h.id)) {
      open.get(h.id).to = localDay(new Date(h.at));
      open.delete(h.id);
    }
  }
  for (const span of spans) span.days = Math.max(0, daysBetween(span.from, span.to || today));
  return spans;
}
/**
 * One year for one reader, or for the family when `reader` is '':
 * { year, reader, finished, last, others, undated, genres, authors, months, busiest, favourites,
 *   awards, lent, mostLent, longest, added }.
 * `finished` are books; `others` counts what was done in each other collection, as
 * [[collection id, count], ...]. `last` is how many books were finished the year before. `awards` are the year's best: the
 * top-rated book, the series most read, and for the family the reader who read most.
 * Lending and additions are the whole library's either way.
 */
function yearReview(history, records, year, reader = '', today = localDay(), added = new Map()) {
  const byId = new Map(records.map((r) => [r.id, r])),
    inYear = (day) => String(day).startsWith(year + '-');
  // Books are the year's count; what was watched, played or completed is told beside it.
  const all = finishedIn(history, records, year, reader),
    finished = all.filter((f) => !f.record.collectionId);
  const books = finished.map((f) => f.record);
  const months = Array.from({ length: 12 }, (_, i) => year + '-' + String(i + 1).padStart(2, '0'));
  const perMonthRows = perMonth(
    finished.filter((f) => f.exact).map((f) => f.day),
    months,
  );
  const top = Math.max(0, ...perMonthRows.map(([, n]) => n));
  const loans = loanSpans(history, today).filter((s) => inYear(s.from) && byId.has(s.id));
  const lentMost = mostOf(loans.map((s) => s.id))[0];
  const longest = [...loans].sort((a, b) => b.days - a.days)[0];
  // Each finished book with the stars its own reader gave it.
  const starred = finished
    .map((f) => ({
      record: f.record,
      rating: (f.record.readers || []).find((n) => readerKey(n.name) === f.key)?.rating || 0,
    }))
    .filter((x) => x.rating)
    .sort(
      (a, b) =>
        b.rating - a.rating ||
        String(a.record.data.Title).localeCompare(String(b.record.data.Title)),
    );
  const series = mostOf(books.map((r) => (r.collectionId ? '' : r.data.Series)))[0];
  const readers = mostOf(finished.map((f) => f.reader));
  return {
    year,
    reader,
    finished,
    last: booksFinishedIn(history, records, year - 1, reader).length,
    others: mostOf(all.filter((f) => f.record.collectionId).map((f) => f.record.collectionId)),
    undated: finished.filter((f) => !f.exact).length,
    genres: mostOf(books.flatMap((r) => (r.collectionId ? [] : genresOf(r.data)))),
    authors: mostOf(books.map((r) => (r.collectionId ? '' : r.data.Author))),
    months: perMonthRows,
    busiest: top ? perMonthRows.find(([, n]) => n === top)[0] : '',
    favourites: starred
      .filter((x) => x.rating >= 4)
      .map((x) => x.record)
      .filter((r, i, all) => all.indexOf(r) === i),
    awards: {
      topRated: starred[0] || null,
      series: series && series[1] > 1 ? { series: series[0], count: series[1] } : null,
      reader: !reader && readers.length > 1 ? { name: readers[0][0], count: readers[0][1] } : null,
    },
    lent: loans.length,
    mostLent: lentMost ? { record: byId.get(lentMost[0]), count: lentMost[1] } : null,
    longest: longest
      ? { record: byId.get(longest.id), days: longest.days, borrower: longest.borrower }
      : null,
    added: [...added.values()].filter(inYear).length,
  };
}
/**
 * What was done to the library itself in a year, as its history tells it:
 * { changes, shelved, moves, shelves, checks, books, items, archived, days, busiest, months }.
 * `shelved` is how many copies were given a shelf and `moves` how many times; `shelves` how
 * many shelves were checked and `checks` how many times; `books` how many books were added
 * and `items` what was added to each other collection, as [[collection id, count], ...];
 * `busiest` is the day with the most changes, as { day, count }, and `months` the changes
 * in each month of the year.
 */
function libraryYear(history, records, year) {
  const tally = tallyYear(history, records, year),
    top = [...tally.perDay].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return {
    changes: tally.changes,
    shelved: tally.moved.size,
    moves: tally.moves,
    shelves: tally.checked.size,
    checks: tally.checks,
    books: tally.books,
    items: [...tally.items].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))),
    archived: tally.archived,
    days: tally.perDay.size,
    busiest: top ? { day: top[0], count: top[1] } : null,
    months: perMonth(
      [...tally.perDay].flatMap(([day, n]) => Array(n).fill(day)),
      Array.from({ length: 12 }, (_, i) => year + '-' + String(i + 1).padStart(2, '0')),
    ),
  };
}
/**
 * The counting behind a year of the library: what its entries add up to, with the sets
 * they are counted from. An entry that sums up cleared history (see summariseHistory) is
 * added to what is still there, so a year reads the same before and after a clearing.
 */
function tallyYear(history, records, year) {
  const byId = new Map(records.map((r) => [r.id, r])),
    tally = {
      entries: 0,
      changes: 0,
      moves: 0,
      checks: 0,
      books: 0,
      archived: 0,
      moved: new Set(),
      checked: new Set(),
      perDay: new Map(),
      items: new Map(),
    },
    whole = (n) => (Number.isInteger(n) && n > 0 ? n : 0),
    list = (value) => (Array.isArray(value) ? value : []),
    add = (map, key, n) => map.set(key, (map.get(key) || 0) + n);
  for (const h of history) {
    if (!h || typeof h !== 'object') continue;
    if (h.action === 'history summary') {
      if (Number(h.year) !== year) continue;
      for (const pair of list(h.days)) {
        if (!Array.isArray(pair) || !String(pair[0]).startsWith(year + '-') || !whole(pair[1]))
          continue;
        add(tally.perDay, pair[0], pair[1]);
        tally.changes += pair[1];
      }
      tally.moves += whole(h.moves);
      tally.checks += whole(h.checks);
      tally.books += whole(h.books);
      tally.archived += whole(h.archived);
      for (const id of list(h.shelved)) tally.moved.add(id);
      for (const place of list(h.shelves)) tally.checked.add(place);
      for (const pair of list(h.items))
        if (Array.isArray(pair) && whole(pair[1])) add(tally.items, pair[0], pair[1]);
      continue;
    }
    if (typeof h.at !== 'string' || !Number.isFinite(Date.parse(h.at))) continue;
    const day = localDay(new Date(h.at));
    if (!day.startsWith(year + '-')) continue;
    tally.entries++;
    if (h.action === 'undo') continue;
    tally.changes++;
    add(tally.perDay, day, 1);
    if (h.action === 'move shelf') {
      tally.moves++;
      tally.moved.add(h.id);
    } else if (h.action === 'shelf check') {
      tally.checks++;
      tally.checked.add(h.location);
    } else if (h.action === 'archive') tally.archived++;
    else if (['add', 'add item', 'batch barcode add', 'CSV import'].includes(h.action)) {
      const set = byId.get(h.id)?.collectionId;
      if (set) add(tally.items, set, 1);
      else tally.books++;
    }
  }
  return tally;
}
/**
 * One entry that stands for a year's entries once they are cleared away (see freshStart in
 * history-store.js): how many there were, the changes of each day, the copies moved, the
 * places checked, and what was added and archived. `at` is when they were cleared.
 */
function summariseHistory(entries, records, year, at = new Date().toISOString()) {
  const tally = tallyYear(entries, records, year);
  return {
    action: 'history summary',
    at,
    year,
    entries: tally.entries,
    days: [...tally.perDay].sort(([a], [b]) => a.localeCompare(b)),
    moves: tally.moves,
    shelved: [...tally.moved].sort(),
    checks: tally.checks,
    shelves: [...tally.checked].sort(),
    books: tally.books,
    items: [...tally.items].sort(([a], [b]) => String(a).localeCompare(String(b))),
    archived: tally.archived,
  };
}
/** Whether enough was done to the library in a year for that to be worth telling. */
const libraryBuilt = (built) =>
  built.shelved + built.books + built.checks + built.items.reduce((sum, [, n]) => sum + n, 0) >= 10;
/** The one line that sums that work up. */
function libraryLine(built, year) {
  const count = (n, one, many) => n + ' ' + (n === 1 ? one : many),
    added = built.books + built.items.reduce((sum, [, n]) => sum + n, 0);
  const parts = [
    built.shelved && count(built.shelved, 'copy', 'copies') + ' put on a shelf',
    built.shelves && count(built.shelves, 'shelf', 'shelves') + ' checked',
    added && count(added, 'thing', 'things') + ' added',
  ].filter(Boolean);
  return parts.length
    ? 'In ' +
        year +
        ' the library itself took shape: ' +
        parts.join(', ') +
        ', over ' +
        count(built.days, 'day', 'days') +
        '.'
    : '';
}
/**
 * Up to twelve things that came into the library, or onto a shelf, in a year, for the
 * covers of its title card: those with a picture first, and the latest first among them.
 */
function libraryCovers(history, records, year, limit = 12) {
  const byId = new Map(records.map((r) => [r.id, r])),
    found = new Map();
  for (const h of history) {
    if (!h || typeof h.at !== 'string' || !byId.has(h.id)) continue;
    if (!['add', 'add item', 'batch barcode add', 'CSV import', 'move shelf'].includes(h.action))
      continue;
    if (localDay(new Date(h.at)).startsWith(year + '-')) found.set(h.id, h.at);
  }
  const picture = (id) => (copyPicture(byId.get(id)) ? 1 : 0);
  return [...found]
    .sort((a, b) => picture(b[0]) - picture(a[0]) || b[1].localeCompare(a[1]))
    .slice(0, limit)
    .map(([id]) => byId.get(id));
}
/** The years there is anything to say about, the latest first, with this year. */
function reviewYears(history, today = localDay(), records = []) {
  const years = new Set([Number(today.slice(0, 4))]);
  for (const h of history)
    if (h && typeof h.at === 'string' && Number.isFinite(Date.parse(h.at)))
      years.add(new Date(h.at).getFullYear());
  // And the years readers gave for books they finished before the app kept track.
  for (const r of records)
    for (const n of r.readers || [])
      if (n.status === 'Finished' && n.finished) years.add(Number(n.finished.slice(0, 4)));
  return [...years].sort((a, b) => b - a);
}
/** A month by its name alone: "December". */
const monthAlone = (month) =>
  new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1).toLocaleDateString(
    undefined,
    { month: 'long' },
  );
/** How a year compares with the one before it, in a few words; '' with nothing to compare. */
function comparedWords(review) {
  const now = review.finished.length,
    before = review.last;
  if (!before) return '';
  return now === before
    ? 'The same as in ' + (review.year - 1) + '.'
    : Math.abs(now - before) +
        (now > before ? ' more than in ' : ' fewer than in ') +
        (review.year - 1) +
        '.';
}
/** The few lines that sum a year up, for the page and for the picture. */
function reviewLines(review) {
  const who = review.reader || 'The family',
    n = review.finished.length,
    lines = [];
  lines.push(
    n
      ? who + ' finished ' + n + (n === 1 ? ' book' : ' books') + ' in ' + review.year + '.'
      : who + ' has not marked a book finished in ' + review.year + ' yet.',
  );
  if (comparedWords(review)) lines.push(comparedWords(review));
  if (review.busiest) lines.push('The busiest month was ' + monthAlone(review.busiest) + '.');
  if (review.genres[0]) lines.push('Most read genre: ' + review.genres[0][0] + '.');
  if (review.authors[0] && review.authors[0][1] > 1)
    lines.push('Most read author: ' + review.authors[0][0] + '.');
  return lines;
}
/** The year's awards as [title, record or null, words] rows, leaving out what has no winner. */
function awardRows(review) {
  const rows = [],
    { topRated, series, reader } = review.awards;
  if (topRated)
    rows.push([
      'Top rated',
      topRated.record,
      copyTitle(topRated.record) + ' · ' + '★'.repeat(topRated.rating),
    ]);
  if (series)
    rows.push([
      'Series of the year',
      null,
      series.series + ' · ' + series.count + ' volumes finished',
    ]);
  if (reader)
    rows.push([
      'Most read',
      null,
      reader.name + ' · ' + reader.count + (reader.count === 1 ? ' book' : ' books'),
    ]);
  if (review.mostLent && review.mostLent.count > 1)
    rows.push([
      'Most lent',
      review.mostLent.record,
      copyTitle(review.mostLent.record) + ' · ' + review.mostLent.count + ' times',
    ]);
  if (review.longest && review.longest.days > 0)
    rows.push([
      'Longest loan',
      review.longest.record,
      copyTitle(review.longest.record) +
        ' · ' +
        review.longest.days +
        (review.longest.days === 1 ? ' day' : ' days') +
        (review.longest.borrower ? ' with ' + review.longest.borrower : ''),
    ]);
  return rows;
}

// ---- Drawing -----------------------------------------------------------------------
// `reviewAll` shows the library of all time in place of one year: the charts that used
// to be the Insights page (insights.js).
let reviewYear = 0,
  reviewReader = null,
  reviewAll = false;
function currentReview() {
  const today = localDay(),
    everything = lendable(),
    years = reviewYears(state.history, today, everything);
  if (reviewReader === null) reviewReader = devicePref('reader') || '';
  if (!reviewYear) {
    // In January the year worth looking back on is the one just ended.
    const ended = Number(today.slice(0, 4)) - 1;
    reviewYear =
      today.slice(5, 7) === '01' &&
      booksFinishedIn(state.history, everything, ended, reviewReader).length
        ? ended
        : years[0];
  }
  if (!years.includes(reviewYear)) reviewYear = years[0];
  return yearReview(
    state.history,
    everything,
    reviewYear,
    reviewReader,
    today,
    queryContext().added,
  );
}
function drawReview() {
  const review = currentReview(),
    everything = lendable(),
    years = reviewYears(state.history, localDay(), everything);
  const readers = [...new Set(finishes(state.history, everything).map((f) => f.reader))].sort();
  if (reviewReader && !readers.some((r) => readerKey(r) === readerKey(reviewReader)))
    readers.push(reviewReader);
  $('#review-year').innerHTML =
    years
      .map((y) => optionTag(String(y), String(y), reviewAll ? '' : String(reviewYear)))
      .join('') + optionTag('all', 'All time', reviewAll ? 'all' : '');
  $('#review-reader').innerHTML =
    optionTag('', 'The whole family', reviewReader) +
    readers.map((r) => optionTag(r, r, reviewReader)).join('');
  $('#review-all').hidden = !reviewAll;
  $('#review-yearly').hidden = reviewAll;
  $('#review-reader-label').hidden = reviewAll;
  $('#review-save').hidden = reviewAll;
  if (reviewAll) {
    drawInsights();
    return;
  }
  const who = review.reader || 'The family',
    n = review.finished.length,
    lines = reviewLines(review);
  // A year with no reading to tell of may still be the year the library was put in order.
  // With only a few books read, that work is still told straight after the title.
  const built = libraryYear(state.history, state.records, review.year),
    thin = n === 0 && libraryBuilt(built),
    early = n < 5 && libraryBuilt(built);
  if (thin) lines.unshift(libraryLine(built, review.year));
  else if (early) lines.push(libraryLine(built, review.year));
  const copy = (r) =>
    '<button type="button" class="copy-link" data-copy="' +
    esc(r.id) +
    '">' +
    esc(copyTitle(r)) +
    '</button>';
  const card = (title, body, extra = '') =>
    '<section class="story-card' + extra + '"><h2>' + esc(title) + '</h2>' + body + '</section>';
  const ranked = (rows) =>
    '<ol class="review-list">' +
    rows
      .slice(0, 4)
      .map(
        ([name, count]) =>
          '<li><span>' +
          esc(name) +
          '</span><span class="review-count">' +
          count +
          (count === 1 ? ' book' : ' books') +
          '</span></li>',
      )
      .join('') +
    '</ol>';
  const row = (name, words) =>
    '<li><span class="award-name">' + esc(name) + '</span><span>' + esc(words) + '</span></li>';
  const count = (k, one, many) => k + ' ' + (k === 1 ? one : many);
  const added = built.books + built.items.reduce((sum, [, k]) => sum + k, 0);
  const cards = [
    thin
      ? // The year at a glance, over the covers of what came into the library.
        '<section class="story-card story-title"><div class="story-collage" aria-hidden="true">' +
        libraryCovers(state.history, everything, review.year)
          .map((r) => coverTile(r))
          .join('') +
        '</div><div class="story-over"><h2>' +
        esc('The year the library was built') +
        '</h2><p class="review-figure">' +
        (built.shelved || added) +
        '</p><p class="review-lead">' +
        esc(
          (built.shelved
            ? built.shelved === 1
              ? 'copy put on its shelf'
              : 'copies put on their shelves'
            : added === 1
              ? 'thing added'
              : 'things added') +
            ' in ' +
            review.year,
        ) +
        '</p></div></section>'
      : // The year at a glance, over the covers of what was read.
        '<section class="story-card story-title"><div class="story-collage" aria-hidden="true">' +
        [...review.finished]
          .reverse()
          .slice(0, 12)
          .map((f) => coverTile(f.record))
          .join('') +
        '</div><div class="story-over"><h2>' +
        (review.reader && typeof faceHtml === 'function' ? faceHtml(review.reader) + ' ' : '') +
        esc(who + ' in ' + review.year) +
        '</h2><p class="review-figure">' +
        n +
        '</p><p class="review-lead">' +
        esc(n === 1 ? 'book finished' : 'books finished') +
        '</p></div></section>',
  ];
  // What was done to the library itself: told last in a year of reading, and straight
  // after the title in a year that was spent building it.
  const libraryCards = [];
  if (review.added || review.lent || libraryBuilt(built))
    libraryCards.push(
      card(
        'The library in ' + review.year,
        '<ul class="awards">' +
          (built.shelved
            ? row(
                'Put on a shelf',
                count(built.shelved, 'copy', 'copies') +
                  (built.moves > built.shelved ? ', in ' + built.moves + ' moves' : ''),
              )
            : '') +
          (built.shelves
            ? row(
                'Shelves checked',
                built.shelves +
                  (built.checks > built.shelves ? ', ' + built.checks + ' times in all' : ''),
              )
            : '') +
          (review.added ? row('Added', count(review.added, 'copy', 'copies')) : '') +
          built.items
            .map(([id, k]) => row(catalogSchema(id)?.name || 'Other', k + ' added'))
            .join('') +
          (built.archived
            ? row('Archived or merged', count(built.archived, 'entry', 'entries'))
            : '') +
          (review.lent ? row('Lent', count(review.lent, 'loan', 'loans')) : '') +
          (libraryBuilt(built) ? row('Worked on', 'on ' + count(built.days, 'day', 'days')) : '') +
          (libraryBuilt(built) && built.busiest
            ? row(
                'The biggest day',
                new Date(built.busiest.day + 'T12:00:00').toLocaleDateString(undefined, {
                  day: 'numeric',
                  month: 'long',
                }) +
                  ' · ' +
                  count(built.busiest.count, 'change', 'changes'),
              )
            : '') +
          '</ul>',
      ),
    );
  if (libraryBuilt(built))
    libraryCards.push(
      '<section class="story-card story-months">' +
        monthColumns(
          'The work, month by month',
          'Every change made to the library, in the month it was made.',
          built.months,
          'changes',
        ) +
        '</section>',
    );
  if (early) cards.push(...libraryCards);
  if (review.last || n)
    cards.push(
      card(
        'Compared with ' + (review.year - 1),
        '<p class="review-lead">' +
          esc(comparedWords(review) || 'Nothing was recorded for ' + (review.year - 1) + '.') +
          '</p><div class="compare">' +
          [
            [review.year, n, ' compare-now'],
            [review.year - 1, review.last, ''],
          ]
            .map(
              ([label, count, kind]) =>
                '<div class="compare-row"><span>' +
                label +
                '</span><span class="compare-track"><span class="compare-bar' +
                kind +
                '" data-share="' +
                (count / Math.max(1, n, review.last)) * 100 +
                '"></span></span><span class="compare-figure">' +
                count +
                '</span></div>',
            )
            .join('') +
          '</div>' +
          (review.last
            ? ''
            : '<p class="small">Books read before the app can count too: select them on the ' +
              'Collection and choose <strong>Finished…</strong>.</p>'),
      ),
    );
  if (review.busiest)
    cards.push(
      '<section class="story-card story-months">' +
        monthColumns(
          'Month by month',
          'Each book in the month it was finished.' +
            (review.undated
              ? ' ' + review.undated + ' more have a year but no day, and are not shown here.'
              : ''),
          review.months,
          'books finished',
        ) +
        '</section>',
    );
  if (review.genres.length || review.authors.length)
    cards.push(
      card(
        'Favourites',
        (review.genres.length ? '<h3>Genres</h3>' + ranked(review.genres) : '') +
          (review.authors.length ? '<h3>Authors</h3>' + ranked(review.authors) : ''),
      ),
    );
  if (review.others.length)
    cards.push(
      card(
        'Beyond books',
        '<ul class="awards">' +
          review.others
            .map(([id, count]) => {
              const words = doneWords({ collectionId: id });
              return (
                '<li><span class="award-name">' +
                esc(catalogSchema(id)?.name || 'Other') +
                '</span><span>' +
                count +
                ' ' +
                esc(words.done.toLowerCase()) +
                '</span></li>'
              );
            })
            .join('') +
          '</ul>',
      ),
    );
  const goals = goalResults(review.year, review.reader);
  if (goals.length)
    cards.push(
      card(
        goals.length > 1 ? 'Goals' : 'The goal',
        '<ul class="awards">' +
          goals
            .map(
              ([name, words]) =>
                '<li><span class="award-name">' +
                esc(name) +
                '</span><span>' +
                esc(words) +
                '</span></li>',
            )
            .join('') +
          '</ul>',
      ),
    );
  const awards = awardRows(review);
  if (awards.length)
    cards.push(
      card(
        review.reader ? 'The best of the year' : 'Family awards',
        '<ul class="awards">' +
          awards
            .map(
              ([title, record, words]) =>
                '<li><span class="award-name">' +
                esc(title) +
                '</span>' +
                (record
                  ? '<button type="button" class="copy-link" data-copy="' +
                    esc(record.id) +
                    '">' +
                    esc(words) +
                    '</button>'
                  : '<span>' + esc(words) + '</span>') +
                '</li>',
            )
            .join('') +
          '</ul>',
      ),
    );
  if (!early) cards.push(...libraryCards);
  $('#review-story').innerHTML = cards.join('');
  $('#review-story').setAttribute(
    'aria-label',
    who + ' in ' + review.year + ', in ' + cards.length + ' cards. Scroll sideways for more.',
  );
  // A few covers fill the card between them; many are laid four across.
  const collage = $('#review-story').querySelector('.story-collage');
  if (collage)
    collage.style.gridTemplateColumns =
      'repeat(' + Math.min(4, Math.max(1, collage.children.length)) + ', 1fr)';
  for (const bar of $('#review-story').querySelectorAll('.column-bar'))
    bar.style.height = bar.dataset.share + '%';
  for (const bar of $('#review-story').querySelectorAll('.compare-bar'))
    bar.style.width = bar.dataset.share + '%';
  $('#review-lines').textContent = lines.join(' ');
  // Everything finished, the latest first.
  $('#review-panels').innerHTML = n
    ? '<section class="today-panel today-wide"><h2>Finished in ' +
      review.year +
      '</h2><div class="book-strip" tabindex="0" role="group" aria-label="Finished in ' +
      review.year +
      '. Scroll sideways for more.">' +
      [...review.finished]
        .reverse()
        .map(
          (f) =>
            '<button type="button" class="book-tile" data-copy="' +
            esc(f.record.id) +
            '">' +
            coverTile(f.record) +
            '<strong>' +
            esc(copyTitle(f.record)) +
            '</strong><small>' +
            esc(
              (review.reader ? '' : f.reader + ' · ') +
                (f.exact ? monthName(f.day.slice(0, 7)) : String(review.year)),
            ) +
            '</small></button>',
        )
        .join('') +
      '</div></section>'
    : '';
  $('#review-note').hidden = n > 0;
  $('#review-pass').hidden = n > 0 || !knownReaders().length;
  $('#review-story').scrollLeft = 0;
}
$('#review-year').onchange = (e) => {
  reviewAll = e.target.value === 'all';
  if (!reviewAll) reviewYear = Number(e.target.value);
  drawReview();
};
$('#review-pass').onclick = () => openPass('', reviewReader || '');
$('#review-reader').onchange = (e) => {
  reviewReader = e.target.value;
  drawReview();
};
$('#review').onclick = (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  if (button.dataset.copy) detail(button.dataset.copy);
  else if (button.dataset.story) {
    // One card along, in either direction.
    const strip = $('#review-story'),
      width = strip.firstElementChild?.getBoundingClientRect().width || strip.clientWidth;
    strip.scrollBy({ left: Number(button.dataset.story) * (width + 12), behavior: 'smooth' });
  }
};

// ---- The picture ----------------------------------------------------------------------
// The colours of the six tiles a book without a photo can have (see dynamic.css).
const tileColours = [
  ['#4a3a78', '#2c2447'],
  ['#2f5266', '#1c3340'],
  ['#6a3d33', '#40241e'],
  ['#2f5f48', '#1b382b'],
  ['#66562c', '#3d3319'],
  ['#5a2f55', '#361c33'],
];
/** Text cut to fit a width on the canvas, ending in an ellipsis when it had to be cut. */
function fitText(ctx, text, width) {
  if (ctx.measureText(text).width <= width) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(cut + '…').width > width) cut = cut.slice(0, -1);
  return cut.trimEnd() + '…';
}
/** Text broken into lines no wider than `width`, at most `most` of them. */
function wrapText(ctx, text, width, most) {
  const lines = [];
  let line = '';
  for (const word of String(text).split(/\s+/)) {
    const longer = line ? line + ' ' + word : word;
    if (ctx.measureText(longer).width <= width || !line) line = longer;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > most) {
    lines.length = most;
    lines[most - 1] = fitText(ctx, lines[most - 1] + '…', width);
  }
  return lines;
}
/** A copy's photo, ready to draw, or null when it has none on this device. */
async function coverImage(r) {
  const source = /src="([^"]+)"/.exec(copyPicture(r))?.[1];
  if (!source) return null;
  const image = new Image();
  image.src = source;
  try {
    await image.decode();
    return image;
  } catch (e) {
    return null;
  }
}
/**
 * Draws the year as a picture, in the colours the page is using, with the covers of
 * up to four of the books finished, and returns the canvas.
 */
async function reviewPicture(review) {
  const canvas = document.createElement('canvas'),
    ctx = canvas.getContext('2d'),
    style = getComputedStyle(document.documentElement),
    colour = (name) => style.getPropertyValue(name).trim();
  const w = (canvas.width = 1080),
    h = (canvas.height = 1350),
    pad = 90,
    inner = w - pad * 2;
  ctx.fillStyle = colour('--bg');
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = colour('--panel');
  ctx.fillRect(pad / 2, pad / 2, w - pad, h - pad);
  ctx.textBaseline = 'top';
  let y = pad + 10;
  const text = (words, font, fill, gap, x = pad, width = inner) => {
    ctx.font = font;
    ctx.fillStyle = fill;
    ctx.fillText(fitText(ctx, words, width), x, y);
    y += gap;
  };
  const n = review.finished.length;
  text(
    (review.reader || 'The family').toUpperCase() + ' · ' + review.year,
    '600 30px system-ui, sans-serif',
    colour('--accent'),
    64,
  );
  text(String(n), '220px Georgia, serif', colour('--text'), 232);
  text(
    (n === 1 ? 'book' : 'books') +
      ' finished' +
      (comparedWords(review) ? ' · ' + comparedWords(review) : ''),
    '40px Georgia, serif',
    colour('--text'),
    84,
  );
  // The covers: the latest four, each a photo or a coloured tile with the title on it.
  const shown = [...review.finished].reverse().slice(0, 4);
  if (shown.length) {
    const gap = 20,
      cw = (inner - gap * 3) / 4,
      ch = cw * 1.5;
    for (const [i, f] of shown.entries()) {
      const x = pad + i * (cw + gap),
        image = await coverImage(f.record);
      if (image) {
        // Fill the frame, cropping what does not fit, as the tiles on the page do.
        const scale = Math.max(cw / image.naturalWidth, ch / image.naturalHeight),
          sw = cw / scale,
          sh = ch / scale;
        ctx.drawImage(
          image,
          (image.naturalWidth - sw) / 2,
          (image.naturalHeight - sh) / 2,
          sw,
          sh,
          x,
          y,
          cw,
          ch,
        );
      } else {
        const [from, to] = tileColours[dayNumber(f.record.id) % 6],
          fill = ctx.createLinearGradient(x, y, x + cw, y + ch);
        fill.addColorStop(0, from);
        fill.addColorStop(1, to);
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, cw, ch);
        ctx.font = '26px Georgia, serif';
        ctx.fillStyle = '#f2f0f7';
        const lines = wrapText(ctx, copyTitle(f.record), cw - 36, 5);
        lines.forEach((line, k) =>
          ctx.fillText(line, x + 20, y + ch - 20 - (lines.length - k) * 32),
        );
      }
    }
    y += ch + 20;
    if (n > shown.length)
      text(
        'and ' + (n - shown.length) + ' more',
        '26px system-ui, sans-serif',
        colour('--muted'),
        40,
      );
    y += 24;
  }
  // The facts, in two columns.
  const facts = [
    ['Busiest month', review.busiest ? monthAlone(review.busiest) : ''],
    ['Favourite genre', review.genres[0]?.[0] || ''],
    ['Favourite author', review.authors[0]?.[0] || ''],
    ...awardRows(review).map(([title, , words]) => [title, words]),
    [
      'The library',
      [
        review.added ? review.added + ' added' : '',
        review.lent ? review.lent + (review.lent === 1 ? ' loan' : ' loans') : '',
      ]
        .filter(Boolean)
        .join(' · '),
    ],
  ].filter(([, value]) => value);
  const half = (inner - 40) / 2,
    top = y;
  facts.slice(0, 6).forEach(([label, value], i) => {
    const x = pad + (i % 2) * (half + 40);
    y = top + Math.floor(i / 2) * 104;
    if (y > h - pad - 150) return;
    text(label.toUpperCase(), '600 22px system-ui, sans-serif', colour('--accent'), 34, x, half);
    text(value, '32px Georgia, serif', colour('--text'), 0, x, half);
  });
  ctx.font = '26px system-ui, sans-serif';
  ctx.fillStyle = colour('--muted');
  ctx.fillText(typeof siteTitle === 'string' ? siteTitle : '', pad, h - pad - 36);
  return canvas;
}
$('#review-save').onclick = async () => {
  const review = currentReview(),
    canvas = await reviewPicture(review);
  canvas.toBlob((blob) => {
    if (!blob) return toast('The picture could not be made on this device.', { kind: 'problem' });
    const url = URL.createObjectURL(blob),
      link = document.createElement('a');
    link.href = url;
    link.download =
      'library-' +
      review.year +
      (review.reader ? '-' + readerKey(review.reader).replace(/\s+/g, '-') : '') +
      '.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Picture saved.');
  }, 'image/png');
};
