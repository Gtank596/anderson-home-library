'use strict';
// Insights: the collection, the lending and the reading in a few charts, redrawn from
// the library as it is whenever the page is shown or something changes.
//
// Every chart is one series, so every mark is one colour. A ranked list (genre,
// format, shelf area, owner) is a row of bars with its number at the end, and each row
// opens the collection narrowed to it. The two charts over time are columns, with a
// table of the same numbers underneath.

/** How many copies have each value of a field, largest first: [[value, count], ...]. */
function tally(records, field) {
  const counts = new Map();
  for (const r of records) {
    const value = filterValue(r.data, field);
    counts.set(value, (counts.get(value) || 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
/** The last `count` months up to the month of `today`, oldest first, as 'YYYY-MM'. */
function recentMonths(today, count = 12) {
  const year = Number(today.slice(0, 4)),
    month = Number(today.slice(5, 7));
  return Array.from({ length: count }, (_, i) => {
    const m = year * 12 + (month - 1) - (count - 1 - i);
    return Math.floor(m / 12) + '-' + String((m % 12) + 1).padStart(2, '0');
  });
}
/** How many of some dated things fall in each of those months. `days` are 'YYYY-MM-DD'. */
function perMonth(days, months) {
  const counts = new Map(months.map((m) => [m, 0]));
  for (const day of days) {
    const month = day.slice(0, 7);
    if (counts.has(month)) counts.set(month, counts.get(month) + 1);
  }
  return months.map((m) => [m, counts.get(m)]);
}
/** The day each loan in the history began, in this device's own time zone. */
function lendingDays(history) {
  return history
    .filter(
      (h) => h?.action === 'lend' && typeof h.at === 'string' && Number.isFinite(Date.parse(h.at)),
    )
    .map((h) => localDay(new Date(h.at)));
}
/** Each reader with how many copies they have finished, are reading, and want to read. */
function readerTotals(records) {
  const readers = new Map();
  for (const r of records)
    for (const n of r.readers || []) {
      const key = readerKey(n.name);
      if (!key || !['Finished', 'Reading', 'Want to read'].includes(n.status)) continue;
      if (!readers.has(key))
        readers.set(key, { name: n.name, Finished: 0, Reading: 0, 'Want to read': 0 });
      readers.get(key)[n.status]++;
    }
  return [...readers.values()].sort(
    (a, b) => b.Finished - a.Finished || a.name.localeCompare(b.name),
  );
}
/**
 * What there is to chart about one of the other collections:
 * { choices: [{ field, rows }], ticks: [[field, count]], years: [{ field, rows }], done }.
 * `choices` has a ranked list for every field with choices that has two or more in use, `ticks` how many
 * carry each tick, `years` how many fall in each year of every date ("Got it on"), the
 * latest first, and `done` how many each reader has finished, watched or played.
 */
function collectionCharts(schema, rows) {
  const visible = schema.fields.filter((f) => !f.hidden),
    count = (values) => {
      const counts = new Map();
      for (const v of values) if (v) counts.set(v, (counts.get(v) || 0) + 1);
      return counts;
    };
  return {
    choices: visible
      .filter((f) => f.type === 'choice')
      .map((field) => ({
        field,
        rows: [...count(rows.map((r) => String(r.data[field.id] ?? '')))].sort(
          (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
        ),
      }))
      // One value alone says nothing a chart is needed for.
      .filter((chart) => chart.rows.length > 1),
    ticks: visible
      .filter((f) => f.type === 'checkbox')
      .map((field) => [field, rows.filter((r) => r.data[field.id] === true).length])
      .filter(([, n]) => n),
    years: visible
      .filter((f) => f.type === 'date')
      .map((field) => ({
        field,
        rows: [
          ...count(
            rows.map((r) =>
              /^\d{4}-/.test(r.data[field.id] ?? '') ? r.data[field.id].slice(0, 4) : '',
            ),
          ),
        ].sort((a, b) => b[0].localeCompare(a[0])),
      }))
      .filter((chart) => chart.rows.length),
    done: readerTotals(rows)
      .filter((r) => r.Finished)
      .map((r) => [r.name, r.Finished]),
  };
}
/** The day each thing of a collection was added, as its history has it. */
function itemAddedDays(history, rows) {
  const ids = new Set(rows.map((r) => r.id));
  return history
    .filter(
      (h) =>
        ['add item', 'batch barcode add', 'CSV import'].includes(h?.action) &&
        ids.has(h.id) &&
        typeof h.at === 'string' &&
        Number.isFinite(Date.parse(h.at)),
    )
    .map((h) => localDay(new Date(h.at)));
}
const monthName = (month, long) =>
  new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1).toLocaleDateString(
    undefined,
    long ? { month: 'long', year: 'numeric' } : { month: 'short' },
  );

// ---- Drawing --------------------------------------------------------------------
// Sizes are set from the script after the markup is in place: the page's security
// policy does not allow sizes written into the markup itself.
/** A ranked list as bars. `rows` are [label, count]; `open` says what a row opens. */
function rankedBars(title, note, rows, open, limit = 10) {
  const shown = rows.slice(0, limit),
    max = Math.max(1, ...shown.map(([, n]) => n)),
    total = rows.reduce((sum, [, n]) => sum + n, 0);
  return (
    '<section class="insight"><h2>' +
    esc(title) +
    '</h2><p class="small">' +
    esc(note) +
    '</p><ul class="bar-list">' +
    shown
      .map(
        ([label, n]) =>
          '<li><button type="button" class="bar-row"' +
          (open ? ' data-open="' + esc(open) + '" data-value="' + esc(label) + '"' : ' disabled') +
          ' title="' +
          esc(label + ': ' + n + ' of ' + total + (open ? '. Open these in the collection.' : '')) +
          '"><span class="bar-name">' +
          esc(label) +
          '</span><span class="bar-track"><span class="bar" data-share="' +
          (n / max) * 100 +
          '"></span></span><span class="bar-figure">' +
          n +
          '</span></button></li>',
      )
      .join('') +
    '</ul>' +
    (rows.length > limit
      ? '<p class="small">And ' +
        (rows.length - limit) +
        ' more, with ' +
        rows.slice(limit).reduce((sum, [, n]) => sum + n, 0) +
        ' between them. The filters on the collection page list every one.</p>'
      : '') +
    '</section>'
  );
}
/** Twelve months as columns. `rows` are [month, count]. */
function monthColumns(title, note, rows, unit) {
  const max = Math.max(...rows.map(([, n]) => n));
  const peak = rows.findIndex(([, n]) => n === max);
  return (
    '<section class="insight"><h2>' +
    esc(title) +
    '</h2><p class="small">' +
    esc(note) +
    '</p>' +
    (max
      ? '<div class="columns" role="img" aria-label="' +
        esc(title + ', by month. The table below has the numbers.') +
        '">' +
        rows
          .map(
            ([month, n], i) =>
              '<div class="column" title="' +
              esc(monthName(month, true) + ': ' + n + ' ' + unit) +
              '"><span class="column-figure">' +
              // Only the highest month and the latest carry their number; the table has all.
              (n && (i === peak || i === rows.length - 1) ? n : '') +
              '</span><span class="column-bar" data-share="' +
              (n / max) * 100 +
              '"></span><span class="column-name">' +
              esc(monthName(month)) +
              '</span></div>',
          )
          .join('') +
        '</div><details><summary>Show as a table</summary><table class="insight-table"><thead><tr><th>Month</th><th>' +
        esc(unit[0].toUpperCase() + unit.slice(1)) +
        '</th></tr></thead><tbody>' +
        rows
          .map(
            ([month, n]) =>
              '<tr><td>' + esc(monthName(month, true)) + '</td><td>' + n + '</td></tr>',
          )
          .join('') +
        '</tbody></table></details>'
      : '<p>Nothing in the last twelve months yet.</p>') +
    '</section>'
  );
}
// ---- What stands out --------------------------------------------------------------------------
// A chart shows everything and leaves the reading of it to whoever looks. A finding is one
// thing the numbers say, as a sentence, with the copies behind it a press away.
const findingCount = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
/** The longest loan among some copies, when it has run a fortnight: a finding, or null. */
function loanFinding(rows, today) {
  const out = rows
    .filter((r) => r.loan && validLoanDate(r.loan.date))
    .map((r) => ({ r, days: daysBetween(r.loan.date, today) }))
    .sort((a, b) => b.days - a.days)[0];
  return out && out.days >= 14
    ? {
        words:
          copyTitle(out.r) +
          ' has been with ' +
          (out.r.loan.borrower || 'someone') +
          ' for ' +
          out.days +
          ' days.',
        ids: [out.r.id],
      }
    : null;
}
/**
 * What the books say: [{ words, ids }], at most four. The month the most were finished, the
 * author and the genre the family has taken to, the fullest shelf nobody has read from, and
 * the loan that has been out longest.
 */
function bookFindings(books, history, today = localDay()) {
  const found = [],
    months = new Set(recentMonths(today));
  // The month the most books were finished in, of the last twelve.
  const byMonth = new Map();
  for (const f of finishes(history, books)) {
    if (!f.exact || !months.has(f.day.slice(0, 7))) continue;
    const month = f.day.slice(0, 7);
    if (!byMonth.has(month)) byMonth.set(month, new Set());
    byMonth.get(month).add(f.record.id);
  }
  const busiest = [...byMonth].sort((a, b) => b[1].size - a[1].size || b[0].localeCompare(a[0]))[0];
  if (busiest && busiest[1].size >= 2)
    found.push({
      words:
        monthName(busiest[0], true) +
        ' was the month the most got read: ' +
        findingCount(busiest[1].size, 'book') +
        ' finished.',
      ids: [...busiest[1]],
    });
  // The author, and the genre, with the most books somebody has finished.
  const read = books.filter((r) => (r.readers || []).some((n) => n.status === 'Finished'));
  const most = (field) => {
    const groups = new Map();
    for (const r of read) {
      const value = String(r.data[field] ?? '')
        .split('/')[0]
        .trim();
      if (!value) continue;
      if (!groups.has(value)) groups.set(value, []);
      groups.get(value).push(r.id);
    }
    return [...groups].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))[0];
  };
  const author = most('Author');
  if (author && author[1].length >= 3)
    found.push({
      words: author[0] + ' is the most-read author here: ' + author[1].length + ' books finished.',
      ids: author[1],
    });
  const genre = most('Genre');
  if (genre && genre[1].length >= 3 && read.length > genre[1].length)
    found.push({
      words:
        genre[0] +
        ' is what gets read the most: ' +
        genre[1].length +
        ' of the ' +
        read.length +
        ' books finished.',
      ids: genre[1],
    });
  // The fullest shelf that nobody has read anything from.
  const shelves = new Map();
  for (const r of books) {
    const code = String(r.data['Shelf Code'] ?? '').trim();
    if (!code) continue;
    if (!shelves.has(code)) shelves.set(code, { ids: [], touched: false });
    const shelf = shelves.get(code);
    shelf.ids.push(r.id);
    if ((r.readers || []).some((n) => ['Finished', 'Reading'].includes(n.status)))
      shelf.touched = true;
  }
  const untouched = [...shelves]
    .filter(([, s]) => !s.touched && s.ids.length >= 5)
    .sort((a, b) => b[1].ids.length - a[1].ids.length || a[0].localeCompare(b[0]))[0];
  // Only worth saying where the family does mark what it reads.
  if (untouched && read.length >= 3)
    found.push({
      words:
        'Nobody has read anything from ' +
        untouched[0] +
        ' yet: ' +
        untouched[1].ids.length +
        ' books.',
      ids: untouched[1].ids,
    });
  const loan = loanFinding(books, today);
  if (loan) found.push(loan);
  return found.slice(0, 4);
}
/**
 * What one of the other collections says: [{ words, ids }], at most four. A recipe
 * collection says what is cooked and what is not; the puzzles, what is on the table and
 * what went quickest; any collection, what most of the family has done, what nobody has
 * touched, and the loan that has been out longest.
 */
function setFindings(schema, rows, history, today = localDay()) {
  const found = [],
    things = norm(schema.name) || 'items';
  if (isRecipeSet(schema) && typeof timesCooked === 'function') {
    const cooked = rows
      .map((r) => ({ r, times: timesCooked(r.id, history) }))
      .filter((c) => c.times)
      .sort((a, b) => b.times - a.times || copyTitle(a.r).localeCompare(copyTitle(b.r)));
    if (cooked.length && cooked[0].times >= 2)
      found.push({
        words:
          copyTitle(cooked[0].r) + ' is the most-cooked recipe: ' + cooked[0].times + ' times.',
        ids: cooked.slice(0, 10).map((c) => c.r.id),
      });
    const never = rows.filter((r) => !lastMade(r, history));
    if (cooked.length && never.length)
      found.push({
        words:
          never.length +
          ' of the ' +
          findingCount(rows.length, 'recipe') +
          (never.length === 1 ? ' has' : ' have') +
          ' not been made yet.',
        ids: never.map((r) => r.id),
      });
    const resting = rows.filter((r) => {
      const last = lastMade(r, history);
      return r.data.favourite === true && last && daysBetween(last, today) >= 30;
    });
    if (resting.length)
      found.push({
        words:
          findingCount(resting.length, 'favourite') +
          (resting.length === 1 ? ' has' : ' have') +
          ' not been made for a month or more.',
        ids: resting.map((r) => r.id),
      });
  }
  if (schema.id === 'set-puzzles' && typeof puzzleTimes === 'function') {
    const out = puzzlesOut(rows, history)[0];
    if (out)
      found.push({
        words:
          copyTitle(out.record) +
          ' has been on the table for ' +
          findingCount(daysBetween(out.start.date, today) + 1, 'day') +
          '.',
        ids: [out.record.id],
      });
    const timed = rows
      .map((r) => ({
        r,
        days: Math.min(...puzzleTimes(r.id, history).map((t) => t.days || Infinity)),
      }))
      .filter((p) => Number.isFinite(p.days))
      .sort((a, b) => a.days - b.days);
    if (timed.length >= 2)
      found.push({
        words:
          copyTitle(timed[0].r) +
          ' was the quickest puzzle: ' +
          findingCount(timed[0].days, 'day') +
          '. ' +
          copyTitle(timed[timed.length - 1].r) +
          ' took the longest: ' +
          findingCount(timed[timed.length - 1].days, 'day') +
          '.',
        ids: timed.map((p) => p.r.id),
      });
    const never = rows.filter(
      (r) => !puzzleTimes(r.id, history).length && !puzzleDoneBy(r, history).size,
    );
    if (never.length && never.length < rows.length)
      found.push({
        words:
          never.length +
          ' of the ' +
          findingCount(rows.length, 'puzzle') +
          (never.length === 1 ? ' has' : ' have') +
          ' never been completed.',
        ids: never.map((r) => r.id),
      });
  }
  // What the most readers have marked as done, when more than one has.
  const done = rows
    .map((r) => ({ r, by: (r.readers || []).filter((n) => n.status === 'Finished').length }))
    .sort((a, b) => b.by - a.by || copyTitle(a.r).localeCompare(copyTitle(b.r)));
  if (done.length && done[0].by >= 2)
    found.push({
      words:
        copyTitle(done[0].r) +
        ' is the one the most of you have marked “' +
        doneWords(done[0].r).done +
        '”: ' +
        done[0].by +
        ' of you.',
      ids: done.filter((d) => d.by === done[0].by).map((d) => d.r.id),
    });
  const untouched = rows.filter((r) => !(r.readers || []).length);
  if (rows.length >= 4 && untouched.length && untouched.length < rows.length)
    found.push({
      words:
        untouched.length +
        ' of the ' +
        rows.length +
        ' ' +
        things +
        (untouched.length === 1 ? ' has' : ' have') +
        ' not been marked by anyone yet.',
      ids: untouched.map((r) => r.id),
    });
  const loan = loanFinding(rows, today);
  if (loan) found.push(loan);
  return found.slice(0, 4);
}
// The findings on the page now: a press on one shows what is behind it.
let insightFound = [];
function drawFindings(found) {
  insightFound = found;
  const box = $('#insight-findings');
  box.hidden = !found.length;
  box.innerHTML = found.length
    ? '<h2>What stands out</h2><ul class="finding-rows">' +
      found
        .map(
          (f, i) =>
            '<li><p>' +
            esc(f.words) +
            '</p><button type="button" class="chip" data-finding="' +
            i +
            '">' +
            (f.ids.length === 1 ? 'Open it' : 'Show the ' + f.ids.length) +
            '</button></li>',
        )
        .join('') +
      '</ul>'
    : '';
}
$('#insight-findings').onclick = (e) => {
  const finding = insightFound[Number(e.target.closest('button')?.dataset.finding ?? -1)];
  if (!finding) return;
  if (finding.ids.length === 1) return detail(finding.ids[0]);
  const byId = new Map(state.records.map((r) => [r.id, r])),
    copies = finding.ids.map((id) => byId.get(id)).filter(Boolean);
  $('#finding-heading').textContent = finding.words;
  $('#finding-note').textContent =
    copies.length > 60 ? 'The first 60 of ' + copies.length + '.' : '';
  $('#finding-list').innerHTML = copies
    .slice(0, 60)
    .map(
      (r) =>
        '<li><button type="button" class="copy-link" data-copy="' +
        esc(r.id) +
        '">' +
        esc(copyTitle(r)) +
        '</button><span class="small">' +
        esc(
          r.collectionId
            ? catalogSchema(r.collectionId)?.name || ''
            : [r.data.Author, r.data['Shelf Code']].filter(Boolean).join(' · '),
        ) +
        '</span></li>',
    )
    .join('');
  if (!$('#finding-items').open) $('#finding-items').showModal();
};
$('#finding-list').onclick = (e) => {
  const id = e.target.closest('button')?.dataset.copy;
  if (id) detail(id);
};
/**
 * The charts only a kitchen or a puzzle shelf has: what is cooked the most, when, and on
 * whose device; and when the puzzles were completed.
 */
function kitchenCharts(schema, rows, months) {
  const ids = new Set(rows.map((r) => r.id)),
    dated = (h) => typeof h.at === 'string' && Number.isFinite(Date.parse(h.at));
  if (isRecipeSet(schema)) {
    const cooked = state.history.filter((h) => h?.action === 'cooked' && ids.has(h.id) && dated(h));
    if (!cooked.length) return '';
    const count = (keyOf) => {
      const counts = new Map();
      for (const h of cooked) {
        const key = keyOf(h);
        if (key) counts.set(key, (counts.get(key) || 0) + 1);
      }
      return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    };
    const titles = new Map(rows.map((r) => [r.id, copyTitle(r)])),
      who = count((h) => (typeof h.by === 'string' ? h.by : ''));
    return (
      rankedBars(
        'Cooked the most',
        'Each time “Start cooking” was followed to its last step.',
        count((h) => titles.get(h.id)),
        '',
      ) +
      monthColumns(
        'Cooked, month by month',
        'Each time counted in the month it was cooked.',
        perMonth(
          cooked.map((h) => localDay(new Date(h.at))),
          months,
        ),
        'cooked',
      ) +
      (who.length
        ? rankedBars(
            'Cooked, by whose device',
            'The reader of the device it was cooked on.',
            who,
            '',
          )
        : '')
    );
  }
  if (schema.id === 'set-puzzles') {
    const days = state.history
      .filter((h) => h?.action === 'family activity' && ids.has(h.id) && validLoanDate(h.date))
      .map((h) => h.date);
    return days.length
      ? monthColumns(
          'Completed, month by month',
          'Each completion in the month it was finished.',
          perMonth(days, months),
          'completed',
        )
      : '';
  }
  return '';
}
// Which collection the charts are about: '' for the books.
let insightSet = '';
/** The charts of one of the other collections. */
function drawCollectionInsights(schema) {
  const rows = lendable().filter((r) => r.collectionId === schema.id),
    charts = collectionCharts(schema, rows),
    stage = stageField(schema),
    months = recentMonths(localDay());
  $('#insight-figures').innerHTML = [
    [rows.length, schema.name],
    ...(stage
      ? [[rows.filter((r) => stage.choices.includes(r.data[stage.id])).length, 'with a status']]
      : []),
    ...charts.ticks.map(([field, n]) => [n, field.label.toLowerCase()]),
    [rows.filter((r) => r.loan).length, 'out on loan'],
  ]
    .filter(([n], i) => n || i < 2)
    .slice(0, 4)
    .map(
      ([n, label]) =>
        '<div class="stat"><strong>' + n + '</strong><span>' + esc(label) + '</span></div>',
    )
    .join('');
  $('#insight-charts').innerHTML =
    charts.choices
      .map(({ field, rows: counted }) =>
        rankedBars(
          schema.name + ' by ' + field.label.toLowerCase(),
          field === stage
            ? 'How far along they are. ' +
                (rows.length - counted.reduce((sum, [, n]) => sum + n, 0)) +
                ' have none set.'
            : 'Those with one recorded.',
          counted,
          'choice:' + field.id,
        ),
      )
      .join('') +
    charts.years
      .map(({ field, rows: counted }) =>
        rankedBars(field.label + ', year by year', 'The latest year first.', counted, '', 12),
      )
      .join('') +
    monthColumns(
      'Added, month by month',
      'Each one in the month it was added to the library.',
      perMonth(itemAddedDays(state.history, rows), months),
      'added',
    ) +
    (charts.done.length
      ? rankedBars(
          doneWords({ collectionId: schema.id }).done + ', by reader',
          'From what each reader has marked.',
          charts.done,
          '',
        )
      : '') +
    kitchenCharts(schema, rows, months) +
    (rows.length ? '' : '<p class="small">Nothing is in this collection yet.</p>');
}
function drawInsights() {
  const sets = catalogSchemas(state.collections),
    schema = sets.find((s) => s.id === insightSet);
  if (!schema) insightSet = '';
  $('#insight-set-label').hidden = !sets.length;
  $('#insight-set').innerHTML =
    optionTag('', 'Books', insightSet) +
    sets.map((s) => optionTag(s.id, s.name, insightSet)).join('');
  if (schema) drawCollectionInsights(schema);
  else drawBookInsights();
  drawFindings(
    schema
      ? setFindings(
          schema,
          lendable().filter((r) => r.collectionId === schema.id),
          state.history,
        )
      : bookFindings(active(), state.history),
  );
  for (const bar of $('#insight-charts').querySelectorAll('.bar'))
    bar.style.width = bar.dataset.share + '%';
  for (const bar of $('#insight-charts').querySelectorAll('.column-bar'))
    bar.style.height = bar.dataset.share + '%';
}
function drawBookInsights() {
  const books = active(),
    everything = lendable(),
    context = queryContext(),
    months = recentMonths(context.today);
  const out = everything.filter((r) => r.loan);
  const readers = readerTotals(everything);
  $('#insight-figures').innerHTML = [
    [books.length, 'books'],
    [everything.length - books.length, 'other items'],
    [out.length, 'out on loan'],
    [out.filter((r) => daysOverdue(r.loan, context.today)).length, 'overdue'],
  ]
    .map(
      ([n, label]) =>
        '<div class="stat"><strong>' + n + '</strong><span>' + label + '</span></div>',
    )
    .join('');
  const lists = [
    ['Genre', 'The ten genres with the most books.'],
    ['Format', 'How the books are bound.'],
    ['Shelf Area', 'Where the books are kept.'],
    ['Owned By', 'Whose books they are.'],
  ];
  $('#insight-charts').innerHTML =
    lists
      .map(([field, note]) =>
        rankedBars('Books by ' + field.toLowerCase(), note, tally(books, field), field),
      )
      .join('') +
    monthColumns(
      'Added, month by month',
      'Copies added through the app, and acquisitions the catalog dates.',
      perMonth([...context.added.values()], months),
      'copies added',
    ) +
    monthColumns(
      'Lent, month by month',
      'Each loan counted in the month it began.',
      perMonth(lendingDays(state.history), months),
      'copies lent',
    ) +
    (readers.length
      ? rankedBars(
          'Finished, by reader',
          'From the reading statuses saved on each book. ' +
            readers
              .map((r) => r.name + ': ' + r.Reading + ' reading, ' + r['Want to read'] + ' to read')
              .join('; ') +
            '.',
          readers.map((r) => [r.name, r.Finished]),
          '',
        )
      : '');
}
// A bar opens the collection narrowed to what it counts.
$('#insight-charts').onclick = (e) => {
  const row = e.target.closest('[data-open]');
  if (!row) return;
  const open = row.dataset.open;
  navigate('catalog');
  if (open.startsWith('choice:')) {
    // One of the other collections, through the menu of the field the bar counts.
    if (selectedSet !== insightSet) chooseCollection(insightSet);
    customFilters = { [open.slice(7)]: row.dataset.value };
    customFiltersFor = insightSet;
    renderCollections();
    return;
  }
  if (selectedSet !== 'books') chooseCollection('books');
  applyQuery({ fields: { [open]: row.dataset.value } });
};
$('#insight-set').onchange = (e) => {
  insightSet = e.target.value;
  drawInsights();
};
