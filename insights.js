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
