'use strict';
// The home page, about today: what is due back, what the family is reading, a pick
// that changes each day, what is new on the shelves, the saved shelves with their
// totals, and the latest changes. A panel with nothing to say is left out.

/** A number that is the same all day and different from one day to the next. */
function dayNumber(day) {
  let n = 0;
  for (const c of day) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return n;
}
/**
 * The day's pick: a copy that is on its shelf and that no reader has finished. Every
 * device holding the same library arrives at the same book on the same day.
 */
function todaysPick(records, day) {
  const choices = records
    .filter((r) => !r.loan && !(r.readers || []).some((n) => n.status === 'Finished'))
    .sort((a, b) => a.id.localeCompare(b.id));
  return choices.length ? choices[dayNumber(day) % choices.length] : null;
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
function drawToday() {
  const context = queryContext(),
    today = context.today,
    books = active(),
    everything = lendable();
  $('#home-date').textContent = new Date()
    .toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
    .toUpperCase();
  drawActivityHint();
  const copy = (r, text) =>
    '<button type="button" class="copy-link" data-copy="' +
    esc(r.id) +
    '">' +
    esc(text) +
    '</button>';
  const panel = (title, body, more) =>
    '<section class="today-panel"><h2>' +
    esc(title) +
    '</h2>' +
    body +
    (more ? '<a class="today-more" href="' + more[0] + '">' + esc(more[1]) + '</a>' : '') +
    '</section>';
  const list = (items) => '<ul>' + items.map((item) => '<li>' + item + '</li>').join('') + '</ul>';
  const panels = [];

  const due = loansDue(everything, today);
  if (due.length)
    panels.push(
      panel(
        'Due back',
        list(
          due
            .slice(0, 4)
            .map(
              (r) =>
                copy(r, r.data.Title) +
                '<small>' +
                (daysOverdue(r.loan, today) ? '<span class="tag overdue">Overdue</span> ' : '') +
                esc(r.loan.borrower + ' · ' + loanTiming(r.loan, today)) +
                '</small>',
            ),
        ),
        ['#/loans', due.length > 4 ? 'All ' + due.length + ' due back' : 'Out on loan'],
      ),
    );

  const pick = todaysPick(books, today);
  if (pick) {
    const notes = (pick.readers || []).filter((n) => n.note);
    panels.push(
      panel(
        'Today’s pick',
        '<button type="button" class="today-pick" data-copy="' +
          esc(pick.id) +
          '">' +
          (typeof copyThumbnail === 'function' ? copyThumbnail(pick.id) : '') +
          '<span><strong>' +
          esc(pick.data.Title || 'Untitled') +
          '</strong><small>' +
          esc(
            [pick.data.Author, pick.data.Genre, pick.data['Shelf Code'] || pick.data['Shelf Area']]
              .filter(Boolean)
              .join(' · '),
          ) +
          '</small>' +
          notes
            .slice(0, 1)
            .map((n) => '<small>' + esc(n.name + ' recommends it · ' + n.note) + '</small>')
            .join('') +
          '</span></button>',
        ['#/reading', 'More picks in the Reading room'],
      ),
    );
  }

  const reading = readingNow(everything);
  if (reading.length)
    panels.push(
      panel(
        'Reading now',
        list(
          reading
            .slice(0, 5)
            .map(
              ({ name, record }) =>
                copy(record, record.data.Title) + '<small>' + esc(name) + '</small>',
            ),
        ),
        ['#/reading', 'Reading room'],
      ),
    );

  const added = recentlyAdded(everything, context);
  if (added.length)
    panels.push(
      panel(
        'New on the shelves',
        list(
          added
            .slice(0, 5)
            .map(
              (r) =>
                copy(r, r.data.Title) +
                '<small>' +
                esc(
                  [r.data.Author, 'added ' + context.added.get(r.id)].filter(Boolean).join(' · '),
                ) +
                '</small>',
            ),
        ),
        added.length > 5 ? ['#/catalog', added.length + ' added this month'] : null,
      ),
    );

  const shelves = shelfSummaries(books, context);
  if (shelves.length)
    panels.push(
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

  const feed = activityFeed(state.history, state.records).slice(0, 3);
  if (feed.length) {
    const copies = new Map(state.records.map((r) => [r.id, r])),
      arrived = arrivedKeys();
    panels.push(
      panel(
        'Latest activity',
        '<ul class="activity-day">' +
          feed.map((row) => activityLine(row, arrived.has(row.key), copies, true)).join('') +
          '</ul>',
        ['#/activity', 'All activity'],
      ),
    );
  }
  $('#today').innerHTML = panels.join('');
  $('#today').hidden = !panels.length;
}
$('#today').onclick = (e) => {
  const button = e.target.closest('button');
  if (button?.dataset.copy) detail(button.dataset.copy);
  else if (button?.dataset.shelf) {
    // A shelf narrows the books, whichever collection was open last.
    navigate('catalog');
    if (selectedSet !== 'books') chooseCollection('books');
    openShelf(button.dataset.shelf);
  }
};
