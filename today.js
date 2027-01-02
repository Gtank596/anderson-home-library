'use strict';
// The home page, about today, and about whoever this device belongs to.
//
// From the top: a search box that answers as you type; one line about what other
// devices changed since you last looked; the day's pick; what is due back; what is
// being read; this reader's own list and the picks made for them; series that are
// nearly complete; the shelves someone saved; and a strip of what is new on the
// shelves. A panel with nothing to say is left out.
//
// The reader a device belongs to is chosen on the Profile page (see chooseReader in
// reading.js). With no reader chosen, the page is about the whole family.

// ---- Working things out ------------------------------------------------------------
/** The same items in an order that `seed` decides: the same seed, the same order. */
function seededOrder(items, seed) {
  const out = [...items];
  let s = seed >>> 0;
  const next = () => {
    // A small generator of evenly spread numbers (mulberry32).
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
/**
 * The day's pick: a copy that is on its shelf. For the family it is one that nobody has
 * finished; for a reader, one that this reader has neither finished nor started. Every
 * device holding the same library arrives at the same book on the same day. `skip` moves
 * on to the next choice, for "Another".
 */
function todaysPick(records, day, reader = '', skip = 0) {
  const key = readerKey(reader);
  const taken = (r) =>
    (r.readers || []).some((n) =>
      key
        ? readerKey(n.name) === key && ['Finished', 'Reading'].includes(n.status)
        : n.status === 'Finished',
    );
  const choices = records
    .filter((r) => !r.loan && !taken(r))
    .sort((a, b) => a.id.localeCompare(b.id));
  return choices.length ? choices[(dayNumber(day + '|' + key) + skip) % choices.length] : null;
}
/** Loans that are overdue, or due within the next three days, most pressing first. */
function loansDue(records, today) {
  return records
    .filter((r) => r.loan?.due && daysBetween(today, r.loan.due) <= 3)
    .sort(loanOrder(today));
}
/** Who is in the middle of what: [{ name, record }], one line per reader and copy. */
function readingNow(records) {
  return records.flatMap((record) =>
    (record.readers || [])
      .filter((n) => n.status === 'Reading')
      .map((n) => ({ name: n.name, record })),
  );
}
/** The copies added in the last thirty days, newest first. */
function recentlyAdded(records, context) {
  return records
    .filter((r) => qualityTests.recent(r, context))
    .sort((a, b) => context.added.get(b.id).localeCompare(context.added.get(a.id)));
}
/**
 * Copies that came back from a loan or were moved to another shelf in the last two
 * weeks and are on a shelf now, the latest first: [{ record, how }].
 */
function backOnShelf(records, history, today, days = 14) {
  const byId = new Map(records.map((r) => [r.id, r]));
  const seen = new Map();
  for (const h of history) {
    if (!h || typeof h.at !== 'string' || !Number.isFinite(Date.parse(h.at))) continue;
    const moved =
      h.action === 'move shelf' ||
      (h.action === 'edit' &&
        changedFields(h.before, h.after).some((f) => locationFields.includes(f)));
    if (h.action !== 'return' && !moved) continue;
    const age = daysBetween(localDay(new Date(h.at)), today);
    const record = byId.get(h.id);
    if (!record || record.loan || age < 0 || age > days) continue;
    const old = seen.get(h.id);
    if (!old || old.at < h.at)
      seen.set(h.id, { record, at: h.at, how: h.action === 'return' ? 'returned' : 'moved' });
  }
  return [...seen.values()].sort((a, b) => b.at.localeCompare(a.at));
}
/**
 * Series that are nearly complete: at least two volumes owned and no more than three
 * missing, the closest to complete first. Each is { series, missing, owned }.
 */
function seriesNudges(records, limit = 3) {
  const nudges = [];
  for (const series of new Set(records.map((r) => r.data.Series).filter(Boolean))) {
    const guide = seriesGuide(records, series);
    const owned = guide.rows.filter(([, copies]) => copies.length).length;
    const missing = guide.rows.filter(([, copies]) => !copies.length).map(([n]) => n);
    if (owned >= 2 && missing.length >= 1 && missing.length <= 3)
      nudges.push({ series, missing, owned });
  }
  return nudges
    .sort(
      (a, b) =>
        a.missing.length - b.missing.length ||
        b.owned - a.owned ||
        a.series.localeCompare(b.series),
    )
    .slice(0, limit);
}
/** What a wish for one missing volume is called. */
const volumeWish = (series, volume) => series + ', Vol. ' + volume;
/** The copies a reader has marked as wanting to read, by title. */
function wantToRead(records, reader) {
  const key = readerKey(reader);
  return records
    .filter((r) =>
      (r.readers || []).some((n) => readerKey(n.name) === key && n.status === 'Want to read'),
    )
    .sort((a, b) => String(a.data.Title).localeCompare(String(b.data.Title)));
}
/**
 * The books others have picked for a reader, the latest first, leaving out what the
 * reader has finished since: [{ record, sender, message }].
 */
function picksFor(history, records, reader) {
  const key = readerKey(reader),
    byId = new Map(records.map((r) => [r.id, r]));
  return history
    .filter((h) => h?.action === 'reader pick' && readerKey(h.reader) === key && byId.has(h.id))
    .map((h) => ({
      record: byId.get(h.id),
      sender: h.sender || '',
      message: h.message || '',
      at: h.at,
    }))
    .filter(
      ({ record }) =>
        !(record.readers || []).some((n) => readerKey(n.name) === key && n.status === 'Finished'),
    )
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
// How each kind of change is counted in "since you were last here": one, then several.
const arrivalWords = {
  loans: ['loan update', 'loan updates'],
  shelving: ['move', 'moves'],
  reading: ['reading update', 'reading updates'],
  catalog: ['addition or edit', 'additions and edits'],
  checks: ['check', 'checks'],
};
/**
 * What arrived from other devices and has not been looked at yet, in a few words:
 * { total, words } such as { total: 3, words: '2 loan updates, 1 move' }.
 */
function arrivalSummary(history, records, arrived) {
  const counts = new Map();
  let total = 0;
  for (const row of activityFeed(history, records)) {
    if (!arrived.has(row.key)) continue;
    const n = Math.max(1, row.ids.length);
    counts.set(row.group, (counts.get(row.group) || 0) + n);
    total += n;
  }
  return {
    total,
    words: Object.keys(arrivalWords)
      .filter((group) => counts.has(group))
      .map(
        (group) => counts.get(group) + ' ' + arrivalWords[group][counts.get(group) === 1 ? 0 : 1],
      )
      .join(', '),
  };
}
/**
 * The copies a few typed words find, books and other items alike, for the search box on
 * the home page. A title that starts with what was typed comes first.
 */
function homeMatches(records, text, limit = 6) {
  const typed = norm(text).trim();
  if (typed.length < 2) return [];
  const leads = (r) => Number(norm(r.data.Title).startsWith(typed));
  return records
    .filter((r) =>
      r.collectionId ? nameMatches(Object.values(r.data).join(' '), text) : matches(r.data, text),
    )
    .sort(
      (a, b) =>
        leads(b) - leads(a) ||
        String(a.data.Title).localeCompare(String(b.data.Title), undefined, { numeric: true }),
    )
    .slice(0, limit);
}
/** "Good evening, Ann." for the hour of the day. */
function greeting(hour, name) {
  const part = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  return part + ', ' + name + '.';
}

// ---- Drawing -------------------------------------------------------------------------
// The strip of new arrivals is reshuffled on each visit to the page, not at every redraw.
let homeSeed = Math.floor(Math.random() * 2 ** 32);
function newHomeVisit() {
  homeSeed = Math.floor(Math.random() * 2 ** 32);
  // The search box starts empty each time, with no matches left over from the last visit.
  $('#home-query').value = '';
  $('#home-results').hidden = true;
}
// How many times "Another" has been asked for, and on which day.
let pickSkip = { day: '', count: 0 };
function drawToday() {
  const context = queryContext(),
    today = context.today,
    books = active(),
    everything = lendable(),
    reader = devicePref('reader') || '',
    mine = readerKey(reader);
  $('#home-date').textContent = new Date()
    .toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
    .toUpperCase();
  $('#home-greeting').textContent = reader
    ? greeting(new Date().getHours(), reader)
    : 'A home for every story.';
  // A line of the reader's own stands in place of the usual one (personal.js).
  $('#home-tagline').textContent =
    (typeof ownLine === 'function' && ownLine()) ||
    (reader
      ? 'Here is what is going on in the library today.'
      : 'Find a favorite, explore a shelf, or rediscover something you own.');
  $('#home-profile-prompt').hidden = !!reader;

  const copy = (r, text) =>
    '<button type="button" class="copy-link" data-copy="' +
    esc(r.id) +
    '">' +
    esc(text) +
    '</button>';
  const panel = (title, body, more, wide) =>
    '<section class="today-panel' +
    (wide ? ' today-wide' : '') +
    '"><h2>' +
    esc(title) +
    '</h2>' +
    body +
    (more ? '<a class="today-more" href="' + more[0] + '">' + esc(more[1]) + '</a>' : '') +
    '</section>';
  // A row may end in one button that does the obvious next thing to it.
  const row = (main, action) =>
    '<li class="today-row"><div>' + main + '</div>' + (action || '') + '</li>';
  const list = (rows) => '<ul>' + rows.join('') + '</ul>';
  // A strip of pictures to swipe through sideways: [{ record, note }].
  const stripPanel = (title, items) =>
    panel(
      title,
      '<div class="book-strip" tabindex="0" role="group" aria-label="' +
        title +
        ', ' +
        items.length +
        (items.length === 1 ? ' copy' : ' copies') +
        '. Scroll sideways for more.">' +
        items
          .slice(0, 30)
          .map(
            ({ record, note }) =>
              '<button type="button" class="book-tile" data-copy="' +
              esc(record.id) +
              '">' +
              coverTile(record) +
              '<strong>' +
              esc(copyTitle(record)) +
              '</strong><small>' +
              esc(note) +
              '</small></button>',
          )
          .join('') +
        '</div>',
      null,
      true,
    );
  const act = (attribute, value, label, extra = '') =>
    '<button type="button" class="row-action" ' +
    attribute +
    '="' +
    esc(value) +
    '"' +
    extra +
    '>' +
    esc(label) +
    '</button>';
  // Each panel is kept under its name, so the reader's own order can be applied at the
  // end (see homeLayout in look.js). What other devices changed always comes first.
  const sections = {};
  const put = (name, html) => {
    sections[name] = (sections[name] || '') + html;
  };

  // What other devices changed since this one last looked.
  const news = arrivalSummary(state.history, state.records, arrivedKeys());
  if (news.total)
    put(
      'news',
      '<a class="today-banner today-wide" href="#/activity"><strong>Since you were last here</strong> ' +
        esc(
          news.total +
            (news.total === 1 ? ' change' : ' changes') +
            ' from other devices: ' +
            news.words +
            '.',
        ) +
        ' <span>See what changed</span></a>',
    );

  // The day's pick, for this reader when the device has one.
  if (pickSkip.day !== today) pickSkip = { day: today, count: 0 };
  const pick = todaysPick(books, today, reader, pickSkip.count);
  if (pick) {
    const notes = (pick.readers || []).filter((n) => n.note && readerKey(n.name) !== mine);
    put(
      'pick',
      '<section class="today-panel today-wide"><h2>' +
        (reader ? 'Today’s pick for you' : 'Today’s pick') +
        '</h2><div class="feature"><button type="button" class="feature-cover" data-copy="' +
        esc(pick.id) +
        '" aria-label="' +
        esc('Open ' + (pick.data.Title || 'this book')) +
        '">' +
        coverTile(pick) +
        '</button><div class="feature-text"><h3>' +
        copy(pick, pick.data.Title || 'Untitled') +
        '</h3><p>' +
        esc(
          [pick.data.Author, pick.data.Genre, pick.data['Shelf Code'] || pick.data['Shelf Area']]
            .filter(Boolean)
            .join(' · '),
        ) +
        '</p>' +
        notes
          .slice(0, 1)
          .map((n) => '<p>' + esc(n.name + ' recommends it · ' + n.note) + '</p>')
          .join('') +
        '<div class="feature-actions">' +
        act('data-start', pick.id, 'I’m reading this') +
        act('data-another', '1', 'Another') +
        '</div></div></div></section>',
    );
  }

  const due = loansDue(everything, today);
  if (due.length)
    put(
      'due',
      panel(
        'Due back',
        list(
          due
            .slice(0, 4)
            .map((r) =>
              row(
                copy(r, r.data.Title) +
                  '<small>' +
                  (daysOverdue(r.loan, today) ? '<span class="tag overdue">Overdue</span> ' : '') +
                  esc(r.loan.borrower + ' · ' + loanTiming(r.loan, today)) +
                  '</small>',
                act('data-return', r.id, 'Returned'),
              ),
            ),
        ),
        ['#/loans', due.length > 4 ? 'All ' + due.length + ' due back' : 'Out on loan'],
      ),
    );

  // This reader's own reading first, then everyone else's.
  const reading = readingNow(everything);
  const finish = ({ name, record }) =>
    act('data-finish', record.id, 'Finished', ' data-reader="' + esc(name) + '"');
  const yours = reading.filter((x) => mine && readerKey(x.name) === mine);
  const others = reading.filter((x) => !mine || readerKey(x.name) !== mine);
  if (yours.length)
    put(
      'reading',
      panel(
        'You’re reading',
        list(yours.slice(0, 5).map((x) => row(copy(x.record, x.record.data.Title), finish(x)))),
        ['#/reading', 'Your profile in the Reading room'],
      ),
    );
  if (others.length)
    put(
      'reading',
      panel(
        reader ? 'The family is reading' : 'Reading now',
        list(
          others
            .slice(0, 5)
            .map((x) =>
              row(
                copy(x.record, x.record.data.Title) + '<small>' + esc(x.name) + '</small>',
                finish(x),
              ),
            ),
        ),
        ['#/reading', 'Reading room'],
      ),
    );

  if (reader) {
    const wanted = wantToRead(everything, reader);
    if (wanted.length)
      put(
        'list',
        panel(
          'Your list',
          list(
            wanted.slice(0, 4).map((r) =>
              row(
                copy(r, r.data.Title) +
                  '<small>' +
                  esc(
                    r.loan
                      ? 'Out on loan'
                      : r.collectionId
                        ? catalogSchema(r.collectionId)?.name || ''
                        : r.data['Shelf Code'] || r.data.Author || '',
                  ) +
                  '</small>',
                // A film on the list is watched, not started.
                r.collectionId
                  ? act(
                      'data-finish',
                      r.id,
                      doneWords(r).done,
                      ' data-reader="' + esc(reader) + '"',
                    )
                  : act('data-begin', r.id, 'Start'),
              ),
            ),
          ),
          wanted.length > 4 ? ['#/reading', 'All ' + wanted.length + ' on your list'] : null,
        ),
      );
    const picked = picksFor(state.history, everything, reader);
    if (picked.length)
      put(
        'picked',
        panel(
          'Picked for you',
          list(
            picked
              .slice(0, 3)
              .map(({ record, sender, message }) =>
                row(
                  copy(record, record.data.Title) +
                    '<small>' +
                    esc([sender ? 'From ' + sender : '', message].filter(Boolean).join(' · ')) +
                    '</small>',
                ),
              ),
          ),
        ),
      );
  }

  // Series one to three volumes short of a complete run.
  const wishes = new Set((state.wishes || []).filter((w) => !w.found).map((w) => norm(w.title)));
  const nudges = seriesNudges(books);
  if (nudges.length)
    put(
      'series',
      panel(
        'Nearly complete',
        list(
          nudges.map(({ series, missing }) => {
            const first = missing[0],
              wished = wishes.has(norm(volumeWish(series, first)));
            return row(
              '<button type="button" class="copy-link" data-series="' +
                esc(series) +
                '">' +
                esc(series) +
                '</button><small>' +
                esc(
                  missing.length === 1
                    ? 'One volume short: volume ' + first
                    : missing.length + ' volumes short: ' + missing.join(', '),
                ) +
                (wished ? ' · on the wish list' : '') +
                '</small>',
              wished
                ? ''
                : act(
                    'data-wish',
                    series,
                    'Wish for vol. ' + first,
                    ' data-volume="' + esc(first) + '"',
                  ),
            );
          }),
        ),
        ['#/series', 'Every series'],
      ),
    );

  // Only the shelves someone saved: the built-in ones repeat what other panels say.
  const shelves = shelfSummaries(books, context).filter((s) => !s.builtIn);
  if (shelves.length)
    put(
      'shelves',
      panel(
        'Your shelves',
        '<div class="today-shelves">' +
          shelves
            .map(
              ({ shelf, count }) =>
                '<button type="button" class="chip shelf-chip" data-shelf="' +
                esc(shelf.id) +
                '">' +
                esc(shelf.name) +
                ' <span class="chip-count">' +
                count +
                '</span></button>',
            )
            .join('') +
          '</div>',
      ),
    );

  // A strip to swipe through: what is new, or failing that, what is back on its shelf.
  const added = recentlyAdded(everything, context);
  const back = added.length ? [] : backOnShelf(everything, state.history, today);
  const strip = added.length
    ? seededOrder(added, homeSeed).map((r) => ({
        record: r,
        note: 'Added ' + context.added.get(r.id),
      }))
    : back.map(({ record, how }) => ({
        record,
        note: (how === 'returned' ? 'Returned' : 'Moved') + ' · ' + homeShelf(record),
      }));
  if (strip.length)
    put('strip', stripPanel(added.length ? 'New on the shelves' : 'Back on the shelf', strip));

  // What this reader might read next, from their ratings and the family's (reading-room.js).
  const nexts = reader && typeof nextReads === 'function' ? nextReads(books, reader, 3, today) : [];
  if (nexts.length)
    put(
      'next',
      panel(
        'What next?',
        list(
          nexts.map(({ record, reason }) =>
            row(
              copy(record, record.data.Title) + '<small>' + esc(reason) + '</small>',
              act('data-begin', record.id, 'Start'),
            ),
          ),
        ),
        ['#/reading', 'More in the Reading room'],
      ),
    );

  // The other collections: how many each holds, and one thing from it for today.
  const sets = catalogSchemas(state.collections)
    .map((schema) => ({
      schema,
      items: everything.filter((r) => r.collectionId === schema.id && !r.loan),
    }))
    .filter((set) => set.items.length);
  if (sets.length)
    put(
      'collections',
      panel(
        'Your collections',
        '<div class="home-sets">' +
          sets
            .map(({ schema, items }) => {
              const words = doneWords({ collectionId: schema.id }),
                // Something not done yet when there is one, another each day.
                open = items.filter((r) => !(r.readers || []).some((n) => n.status === 'Finished')),
                pick = seededOrder(open.length ? open : items, today + schema.id)[0];
              return (
                '<div class="home-set"><button type="button" class="home-set-pick" data-copy="' +
                esc(pick.id) +
                '" aria-label="' +
                esc('Open ' + copyTitle(pick)) +
                '">' +
                coverTile(pick) +
                '</button><div><button type="button" class="copy-link" data-set="' +
                esc(schema.id) +
                '">' +
                esc(schema.name) +
                '</button><small>' +
                esc(
                  items.length +
                    ' ' +
                    (items.length === 1 ? words.things.replace(/s$/, '') : words.things),
                ) +
                '</small><small>Today: ' +
                esc(copyTitle(pick)) +
                '</small></div></div>'
              );
            })
            .join('') +
          '</div>',
        null,
        true,
      ),
    );

  // Something for whoever is in the room tonight (together.js).
  const tonight = typeof tonightBlock === 'function' ? tonightBlock(today) : '';
  if (tonight)
    put(
      'tonight',
      panel('Tonight', tonight, ['#/reading', 'More ways to pick in the Reading room']),
    );

  // Dinner tonight and on the days after, and what is still to buy (kitchen.js).
  const dinner = typeof dinnerBlock === 'function' ? dinnerBlock(today) : '';
  if (dinner) put('dinner', panel('Dinner and shopping', dinner));

  // What the family wrote about what they read and watched lately (reviews.js).
  const written =
    typeof reviewsBlock === 'function' ? reviewsBlock(everything, state.history, today) : '';
  if (written)
    put(
      'reviews',
      panel('Family reviews', '<ul>' + written + '</ul>', [
        '#/reading',
        'More in the Reading room',
      ]),
    );

  // What changed in the library in the last seven days, on any device (activity.js).
  const week = typeof weekBlock === 'function' ? weekBlock() : '';
  if (week)
    put('week', panel('This week in the library', week, ['#/activity', 'Everything that changed']));

  // In December the year is worth looking back on, and in January the one just ended.
  const month = today.slice(5, 7),
    looking = month === '12' ? Number(today.slice(0, 4)) : Number(today.slice(0, 4)) - 1;
  if ((month === '12' || month === '01') && typeof finishedIn === 'function') {
    const read = booksFinishedIn(state.history, everything, looking, reader).length;
    if (read)
      put(
        'review',
        '<a class="today-banner today-wide review-banner" href="#/review"><strong>' +
          esc((reader ? 'Your ' : 'The family’s ') + looking + ' in review') +
          '</strong> ' +
          esc(read + (read === 1 ? ' book' : ' books') + ' finished.') +
          ' <span>Look back on the year</span></a>',
      );
  }

  // This reader's goal for the year, once they have set one on Profile (goals.js).
  const goal = reader && typeof goalBlock === 'function' ? goalBlock(reader, today) : '';
  if (goal)
    put(
      'goal',
      panel(
        'Your ' +
          today.slice(0, 4) +
          (goalsOf(reader, Number(today.slice(0, 4))).length > 1 ? ' goals' : ' goal'),
        goal,
        ['#/review', 'Your year so far'],
      ),
    );

  // Notes to a parent (parent-code.js): the ones to answer on a parent's device, and this
  // reader's own with what was said to them. Like the news, they come before the rest.
  const notes = typeof notesHere === 'function' ? notesHere(reader) : { toAnswer: [], mine: [] };
  const noteRow = (note, words, buttons) => {
    const about = note.id && everything.find((r) => r.id === note.id);
    return row(
      words + (about ? ' ' + copy(about, copyTitle(about)) : ''),
      '<span class="note-actions">' + buttons + '</span>',
    );
  };
  if (notes.toAnswer.length)
    put(
      'notes',
      panel(
        notes.toAnswer.length === 1 ? 'A note for a parent' : 'Notes for a parent',
        list(
          notes.toAnswer.map((note) =>
            noteRow(
              note,
              (note.from && typeof faceHtml === 'function' ? faceHtml(note.from) + ' ' : '') +
                '<strong>' +
                esc(note.from || 'Someone') +
                '</strong> asks: ' +
                esc(note.text),
              act('data-note-done', note.ask, 'Done') + act('data-note-no', note.ask, 'Not now'),
            ),
          ),
        ),
      ),
    );
  if (notes.mine.length)
    put(
      'notes',
      panel(
        'Your notes to a parent',
        list(
          notes.mine.map((note) =>
            noteRow(
              note,
              '<strong>' +
                (note.answer === 'done'
                  ? 'Done'
                  : note.answer === 'no'
                    ? 'Not this time'
                    : 'Waiting') +
                ':</strong> ' +
                esc(note.text),
              act('data-note-seen', note.ask, note.answer ? 'OK' : 'Take it back'),
            ),
          ),
        ),
      ),
    );

  // The reader's favourites, as a wall of covers across the top (personal.js).
  const loved = typeof favouritesOf === 'function' ? favouritesOf(undefined, everything) : [];
  if (loved.length)
    put(
      'wall',
      '<section class="cover-wall today-wide" aria-label="Your favourites">' +
        loved
          .slice(0, 8)
          .map(
            (r) =>
              '<button type="button" class="wall-cover" data-copy="' +
              esc(r.id) +
              '" title="' +
              esc(copyTitle(r)) +
              '">' +
              coverTile(r) +
              '</button>',
          )
          .join('') +
        '</section>',
    );
  // What the reader pinned: a series, a collection, a bookcase or a shelf, a panel each.
  for (const pin of typeof pinsOf === 'function' ? pinsOf() : []) {
    const shows = pinShows(pin, everything, context);
    if (!shows) continue;
    const at = ' data-key="' + esc(pin.key) + '"';
    put(
      'pins',
      '<section class="today-panel today-wide pin-panel"><h2>' +
        esc(shows.title) +
        '</h2><p class="small">' +
        esc(shows.note) +
        '</p>' +
        (shows.records.length
          ? '<div class="book-strip" tabindex="0" role="group" aria-label="' +
            esc(shows.title + '. Scroll sideways for more.') +
            '">' +
            shows.records
              .slice(0, 14)
              .map(
                (r) =>
                  '<button type="button" class="book-tile" data-copy="' +
                  esc(r.id) +
                  '">' +
                  coverTile(r) +
                  '<strong>' +
                  esc(copyTitle(r)) +
                  '</strong></button>',
              )
              .join('') +
            '</div>'
          : '') +
        '<p class="pin-actions">' +
        act('data-pin-open', pin.kind, 'Open it', at) +
        act('data-pin-up', pin.kind, 'Move up', at) +
        act('data-pin-off', pin.kind, 'Take it off', at) +
        '</p></section>',
    );
  }

  // The kids at a glance, on a parent's device (parent-code.js).
  const kids = typeof kidsGlance === 'function' ? kidsGlance(everything, today) : [];
  if (kids.length)
    put(
      'kids',
      panel(
        kids.length === 1 ? kids[0].name : 'The kids',
        list(
          kids.map((k) =>
            row(
              (typeof faceHtml === 'function' ? faceHtml(k.name) + ' ' : '') +
                (kids.length > 1 ? '<strong>' + esc(k.name) + '</strong> ' : '') +
                esc(k.words),
              act('data-room', k.name, 'Their reading'),
            ),
          ),
        ),
      ),
    );

  const order =
    typeof homeLayout === 'function'
      ? homeLayout()
          .filter((p) => p.shown)
          .map((p) => p.name)
      : Object.keys(homePanelNames);
  // A kid's home page is about them: their reading, their list, what was picked for them
  // and what is new. What the library lent, moved and still lacks is left to the parents.
  const kid = typeof deviceIsParent === 'function' && !deviceIsParent(),
    shown = kid ? order.filter((name) => !kidLeavesOut.includes(name)) : order;
  const html =
    (sections.wall || '') +
    (kid ? '' : sections.news || '') +
    (sections.notes || '') +
    // A backup that is due, a password about to run out (keeping.js).
    (typeof keepingPanel === 'function' ? keepingPanel() : '') +
    (sections.kids || '') +
    shown.map((name) => sections[name] || '').join('');
  $('#today').innerHTML = html;
  $('#today').hidden = !html;
}

// The panels a kid's home page leaves out: loans due, the week's changes, series to
// complete and the saved shelves.
const kidLeavesOut = ['due', 'week', 'series', 'shelves'];

// ---- Doing things from the page -----------------------------------------------------------
/** Adds a wish for one missing volume of a series. */
function wishForVolume(series, volume) {
  const title = volumeWish(series, volume);
  const author = active().find((r) => r.data.Series === series)?.data.Author || '';
  const next = structuredClone(state);
  next.wishes = mergeImportedWishes(next.wishes, [
    {
      id: crypto.randomUUID(),
      title,
      author,
      edition: '',
      reason: 'Completes the series',
      found: false,
    },
  ]);
  return commit(next, 'wish for ' + title, 'Added to the wish list: ' + title + '.');
}
$('#today').onclick = (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  const reader = devicePref('reader') || '';
  const data = button.dataset;
  if (data.who !== undefined) {
    // Tonight: who is here.
    const key = readerKey(data.who);
    tonightTouched = true;
    if (tonightWho.has(key)) tonightWho.delete(key);
    else tonightWho.add(key);
    drawToday();
  } else if (data.time) {
    tonightMinutes = Number(data.time);
    drawToday();
  } else if (data.cookNow) cookNow(data.cookNow);
  else if (data.groceryOpen) openGrocery();
  else if (data.pinOpen) openPin(data.pinOpen, data.key);
  else if (data.pinUp || data.pinOff) {
    // A pin moved up the page, or taken off it (personal.js).
    if (data.pinUp) raisePin(data.pinUp, data.key);
    else togglePin(data.pinOff, data.key);
    drawToday();
  } else if (data.room) {
    // Another reader's Reading room, without the device becoming theirs.
    navigate('reading');
    $('#reader-name').value = data.room;
    drawProfile();
  } else if (data.noteDone || data.noteNo || data.noteSeen) {
    // A note to a parent, answered or put away (parent-code.js).
    if (
      answerNote(
        data.noteDone || data.noteNo || data.noteSeen,
        data.noteDone ? 'done' : data.noteNo ? 'no' : 'seen',
      )
    )
      drawToday();
  } else if (data.copy) detail(data.copy);
  else if (data.set) {
    navigate('catalog');
    chooseCollection(data.set);
  } else if (data.shelf) {
    // A shelf narrows the books, whichever collection was open last.
    navigate('catalog');
    if (selectedSet !== 'books') chooseCollection('books');
    openShelf(data.shelf);
  } else if (data.another) {
    pickSkip.count++;
    drawToday();
  } else if (data.start || data.begin) {
    // With no reader chosen for this device, the copy's own page asks who is reading.
    // Tonight's suggestions say whose they are.
    const id = data.start || data.begin,
      who = data.reader || reader;
    if (!who) detail(id);
    else if (setReaderStatus(id, who, 'Reading')) render();
  } else if (data.finish) {
    if (setReaderStatus(data.finish, data.reader, 'Finished')) render();
  } else if (data.return) {
    if (saveLoans([data.return], null)) render();
  } else if (data.wish) {
    if (wishForVolume(data.wish, data.volume)) render();
  } else if (data.series) {
    openSeries(data.series);
  }
};

// ---- The search box ----------------------------------------------------------------------
// What the box finds as words are typed, and where each result leads, is in finder.js.
/** Opens the collection narrowed to a search: every collection, when it finds other items too. */
function searchEverything(text) {
  const typed = text.trim();
  if (!typed) return;
  const elsewhere = homeMatches(lendable(), typed, Infinity).some((r) => r.collectionId);
  navigate('catalog');
  if (selectedSet !== 'books') chooseCollection('books');
  $('#search-scope').value = elsewhere ? 'all' : 'one';
  applyQuery({ search: typed, sort: $('#sort').value });
}
// ---- Who this device belongs to (the Profile page) ---------------------------------------------
$('#whoami-form').onsubmit = (e) => {
  e.preventDefault();
  const name = $('#whoami').value.trim();
  if (!chooseReader(name)) return;
  $('#whoami').value = name;
  drawSettingsHints();
  toast(
    name
      ? 'The home screen is now ' + name + '’s on this device.'
      : 'The home screen is about the whole family again.',
  );
};
