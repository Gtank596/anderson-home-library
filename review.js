'use strict';
// The year in review: what one reader, or the whole family, read in a year, and what
// the library lent and gained. Everything is worked out from the library's history, so
// it covers what happened since the family started using the app. The page can be
// saved as a picture.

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
 * { year, reader, finished, genres, authors, months, busiest, favourites, lent, mostLent,
 *   longest, added }. Lending and additions are the whole library's either way.
 */
function yearReview(history, records, year, reader = '', today = localDay(), added = new Map()) {
  const byId = new Map(records.map((r) => [r.id, r])),
    inYear = (day) => String(day).startsWith(year + '-');
  const finished = finishedIn(history, records, year, reader);
  const books = finished.map((f) => f.record);
  const months = Array.from({ length: 12 }, (_, i) => year + '-' + String(i + 1).padStart(2, '0'));
  const perMonthRows = perMonth(
    finished.map((f) => f.day),
    months,
  );
  const top = Math.max(0, ...perMonthRows.map(([, n]) => n));
  const loans = loanSpans(history, today).filter((s) => inYear(s.from) && byId.has(s.id));
  const lentMost = mostOf(loans.map((s) => s.id))[0];
  const longest = [...loans].sort((a, b) => b.days - a.days)[0];
  return {
    year,
    reader,
    finished,
    genres: mostOf(books.flatMap((r) => (r.collectionId ? [] : genresOf(r.data)))),
    authors: mostOf(books.map((r) => (r.collectionId ? '' : r.data.Author))),
    months: perMonthRows,
    busiest: top ? perMonthRows.find(([, n]) => n === top)[0] : '',
    // What this reader rated four stars or more among the books they finished.
    favourites: finished
      .map((f) => ({
        record: f.record,
        rating: (f.record.readers || []).find((n) => readerKey(n.name) === f.key)?.rating || 0,
      }))
      .filter((x) => x.rating >= 4)
      .sort((a, b) => b.rating - a.rating)
      .map((x) => x.record)
      .filter((r, i, all) => all.indexOf(r) === i),
    lent: loans.length,
    mostLent: lentMost ? { record: byId.get(lentMost[0]), count: lentMost[1] } : null,
    longest: longest
      ? { record: byId.get(longest.id), days: longest.days, borrower: longest.borrower }
      : null,
    added: [...added.values()].filter(inYear).length,
  };
}
/** The years the history has anything to say about, the latest first, with this year. */
function reviewYears(history, today = localDay()) {
  const years = new Set([Number(today.slice(0, 4))]);
  for (const h of history)
    if (h && typeof h.at === 'string' && Number.isFinite(Date.parse(h.at)))
      years.add(new Date(h.at).getFullYear());
  return [...years].sort((a, b) => b - a);
}
/** A month by its name alone: "December". */
const monthAlone = (month) =>
  new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1).toLocaleDateString(
    undefined,
    { month: 'long' },
  );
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
  if (review.busiest) lines.push('The busiest month was ' + monthAlone(review.busiest) + '.');
  if (review.genres[0]) lines.push('Most read genre: ' + review.genres[0][0] + '.');
  if (review.authors[0] && review.authors[0][1] > 1)
    lines.push('Most read author: ' + review.authors[0][0] + '.');
  return lines;
}

// ---- Drawing -----------------------------------------------------------------------
let reviewYear = 0,
  reviewReader = null;
function currentReview() {
  const today = localDay(),
    years = reviewYears(state.history, today);
  if (!years.includes(reviewYear)) reviewYear = years[0];
  if (reviewReader === null) reviewReader = devicePref('reader') || '';
  return yearReview(
    state.history,
    lendable(),
    reviewYear,
    reviewReader,
    today,
    queryContext().added,
  );
}
function drawReview() {
  const review = currentReview(),
    years = reviewYears(state.history);
  const readers = [...new Set(finishes(state.history, lendable()).map((f) => f.reader))].sort();
  if (reviewReader && !readers.some((r) => readerKey(r) === readerKey(reviewReader)))
    readers.push(reviewReader);
  $('#review-year').innerHTML = years
    .map((y) => optionTag(String(y), String(y), String(reviewYear)))
    .join('');
  $('#review-reader').innerHTML =
    optionTag('', 'The whole family', reviewReader) +
    readers.map((r) => optionTag(r, r, reviewReader)).join('');
  const panel = (title, body, wide) =>
    '<section class="today-panel' +
    (wide ? ' today-wide' : '') +
    '"><h2>' +
    esc(title) +
    '</h2>' +
    body +
    '</section>';
  const ranked = (rows, unit) =>
    '<ol class="review-list">' +
    rows
      .slice(0, 5)
      .map(
        ([name, n]) =>
          '<li><span>' +
          esc(name) +
          '</span><span class="review-count">' +
          n +
          ' ' +
          unit(n) +
          '</span></li>',
      )
      .join('') +
    '</ol>';
  const books = (n) => (n === 1 ? 'book' : 'books');
  const copy = (r) =>
    '<button type="button" class="copy-link" data-copy="' +
    esc(r.id) +
    '">' +
    esc(copyTitle(r)) +
    '</button>';
  const lines = reviewLines(review);
  const panels = [
    '<section class="today-panel today-wide review-hero"><p class="review-figure">' +
      review.finished.length +
      '</p><div><h2>' +
      esc((review.reader || 'The family') + ' in ' + review.year) +
      '</h2><p class="review-lead">' +
      esc(lines[0]) +
      '</p><p>' +
      esc(lines.slice(1).join(' ')) +
      '</p></div></section>',
  ];
  if (review.finished.length)
    panels.push(
      panel(
        'Finished',
        '<div class="book-strip" tabindex="0" role="group" aria-label="Finished in ' +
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
                esc((review.reader ? '' : f.reader + ' · ') + monthName(f.day.slice(0, 7))) +
                '</small></button>',
            )
            .join('') +
          '</div>',
        true,
      ),
    );
  if (review.finished.length)
    panels.push(
      '<div class="today-wide">' +
        monthColumns(
          'Month by month',
          'Each book in the month it was marked finished.',
          review.months,
          'books finished',
        ) +
        '</div>',
    );
  if (review.genres.length) panels.push(panel('Favourite genres', ranked(review.genres, books)));
  if (review.authors.length) panels.push(panel('Favourite authors', ranked(review.authors, books)));
  if (review.favourites.length)
    panels.push(
      panel(
        'Rated four stars or more',
        '<ul>' +
          review.favourites
            .slice(0, 6)
            .map((r) => '<li>' + copy(r) + '</li>')
            .join('') +
          '</ul>',
      ),
    );
  const library = [];
  if (review.added)
    library.push(
      '<li>' + review.added + (review.added === 1 ? ' copy' : ' copies') + ' added</li>',
    );
  if (review.lent)
    library.push('<li>' + review.lent + (review.lent === 1 ? ' loan' : ' loans') + ' made</li>');
  if (review.mostLent && review.mostLent.count > 1)
    library.push(
      '<li>Most lent: ' +
        copy(review.mostLent.record) +
        ', ' +
        review.mostLent.count +
        ' times</li>',
    );
  if (review.longest && review.longest.days > 0)
    library.push(
      '<li>Longest loan: ' +
        copy(review.longest.record) +
        ', ' +
        review.longest.days +
        (review.longest.days === 1 ? ' day' : ' days') +
        (review.longest.borrower ? ' with ' + esc(review.longest.borrower) : '') +
        '</li>',
    );
  if (library.length)
    panels.push(panel('The library in ' + review.year, '<ul>' + library.join('') + '</ul>'));
  $('#review-panels').innerHTML = panels.join('');
  for (const bar of $('#review-panels').querySelectorAll('.column-bar'))
    bar.style.height = bar.dataset.share + '%';
  $('#review-note').hidden = review.finished.length > 0;
}
$('#review-year').onchange = (e) => {
  reviewYear = Number(e.target.value);
  drawReview();
};
$('#review-reader').onchange = (e) => {
  reviewReader = e.target.value;
  drawReview();
};
$('#review-panels').onclick = (e) => {
  const button = e.target.closest('[data-copy]');
  if (button) detail(button.dataset.copy);
};

// ---- The picture ----------------------------------------------------------------------
/** Text cut to fit a width on the canvas, ending in an ellipsis when it had to be cut. */
function fitText(ctx, text, width) {
  if (ctx.measureText(text).width <= width) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(cut + '…').width > width) cut = cut.slice(0, -1);
  return cut.trimEnd() + '…';
}
/** Draws the year as a picture, in the colours the page is using, and returns the canvas. */
function reviewPicture(review) {
  const canvas = document.createElement('canvas'),
    ctx = canvas.getContext('2d'),
    style = getComputedStyle(document.documentElement),
    colour = (name) => style.getPropertyValue(name).trim();
  const w = (canvas.width = 1080),
    h = (canvas.height = 1350),
    pad = 90;
  ctx.fillStyle = colour('--bg');
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = colour('--panel');
  ctx.fillRect(pad / 2, pad / 2, w - pad, h - pad);
  ctx.textBaseline = 'top';
  let y = pad + 20;
  const text = (words, font, fill, gap) => {
    ctx.font = font;
    ctx.fillStyle = fill;
    ctx.fillText(fitText(ctx, words, w - pad * 2), pad, y);
    y += gap;
  };
  text(
    (review.reader || 'The family').toUpperCase() + ' · ' + review.year,
    '600 30px system-ui, sans-serif',
    colour('--accent'),
    70,
  );
  text(String(review.finished.length), '260px Georgia, serif', colour('--text'), 270);
  text(
    (review.finished.length === 1 ? 'book' : 'books') + ' finished',
    '54px Georgia, serif',
    colour('--text'),
    110,
  );
  const fact = (label, value) => {
    if (!value) return;
    text(label.toUpperCase(), '600 26px system-ui, sans-serif', colour('--accent'), 40);
    text(value, '42px Georgia, serif', colour('--text'), 84);
  };
  fact('Busiest month', review.busiest ? monthAlone(review.busiest) : '');
  fact('Favourite genre', review.genres[0]?.[0] || '');
  fact('Favourite author', review.authors[0]?.[0] || '');
  fact(
    'Latest finished',
    review.finished.length ? copyTitle(review.finished[review.finished.length - 1].record) : '',
  );
  fact(
    'The library',
    [
      review.added ? review.added + ' added' : '',
      review.lent ? review.lent + (review.lent === 1 ? ' loan' : ' loans') : '',
    ]
      .filter(Boolean)
      .join(' · '),
  );
  ctx.font = '28px system-ui, sans-serif';
  ctx.fillStyle = colour('--muted');
  ctx.fillText(typeof siteTitle === 'string' ? siteTitle : '', pad, h - pad - 40);
  return canvas;
}
$('#review-save').onclick = () => {
  const review = currentReview();
  reviewPicture(review).toBlob((blob) => {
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
