'use strict';
// The Series page: every series as a row of pictures in reading order. A volume the
// family owns is its cover or tile; one it does not is an empty place with a button
// that puts it on the wish list. The order and the gaps come from seriesGuide() in
// reading.js, which the Reading room's own list uses too.

/**
 * Every series in the library, by name: { series, volumes, other, owned, missing, end }.
 * `volumes` are [{ volume, copies }] in reading order, `other` the copies whose place in
 * the series is not recorded, and `missing` the numbers of the volumes with no copy.
 */
function seriesShelf(records) {
  const names = [...new Set(records.map((r) => r.data.Series).filter(Boolean))];
  return names
    .map((series) => {
      const guide = seriesGuide(records, series);
      const volumes = guide.rows.map(([volume, copies]) => ({ volume, copies }));
      return {
        series,
        volumes,
        other: guide.other,
        owned: volumes.filter((v) => v.copies.length).length,
        missing: volumes.filter((v) => !v.copies.length).map((v) => v.volume),
        end: guide.end || null,
      };
    })
    .sort((a, b) => a.series.localeCompare(b.series, undefined, { numeric: true }));
}
/** "3", "3 and 6", "3, 6 and 8". */
function listWords(items) {
  return items.length < 2
    ? items.join('')
    : items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
}
/** One line about how complete a series is. */
function seriesWords({ volumes, other, owned, missing }) {
  const parts = [];
  if (volumes.length)
    parts.push(
      missing.length
        ? owned + ' of ' + volumes.length + ' volumes'
        : volumes.length === 1
          ? '1 volume'
          : 'All ' + volumes.length + ' volumes',
    );
  if (missing.length)
    parts.push(missing.length > 6 ? missing.length + ' missing' : 'missing ' + listWords(missing));
  if (other.length) parts.push(other.length + ' with no number recorded');
  return parts.join(' · ');
}

// ---- Drawing -----------------------------------------------------------------------
// Which series are shown: all of them, or only those with or without a gap.
let seriesShown = 'all',
  seriesLimit = 20;
function drawSeriesPage() {
  const all = seriesShelf(active()),
    typed = norm($('#series-search').value).trim();
  const groups = {
    all,
    gaps: all.filter((s) => s.missing.length),
    whole: all.filter((s) => !s.missing.length),
  };
  $('#series-chips').innerHTML = [
    ['all', 'Every series'],
    ['gaps', 'With a gap'],
    ['whole', 'Complete'],
  ]
    .map(
      ([key, label]) =>
        '<button type="button" class="chip shelf-chip" data-show="' +
        key +
        '" aria-pressed="' +
        (seriesShown === key) +
        '">' +
        label +
        ' <span class="chip-count">' +
        groups[key].length +
        '</span></button>',
    )
    .join('');
  const found = groups[seriesShown].filter((s) => !typed || norm(s.series).includes(typed));
  $('#series-count').textContent = all.length ? found.length + ' series' : '';
  const wishes = new Set((state.wishes || []).filter((w) => !w.found).map((w) => norm(w.title)));
  const tile = (r, caption, note) =>
    '<button type="button" class="book-tile" data-copy="' +
    esc(r.id) +
    '">' +
    coverTile(r) +
    '<strong>' +
    esc(caption) +
    '</strong><small>' +
    esc(note) +
    '</small></button>';
  const place = (r, copies) =>
    (r.loan ? 'Out on loan' : r.data['Shelf Code'] || 'Shelf unknown') +
    (copies > 1 ? ' · ' + copies + ' copies' : '');
  $('#series-rows').innerHTML =
    found
      .slice(0, seriesLimit)
      .map((s) => {
        const tiles = s.volumes.map(({ volume, copies }) => {
          if (copies.length)
            return tile(copies[0], 'Vol. ' + volume, place(copies[0], copies.length));
          const wished = wishes.has(norm(volumeWish(s.series, volume)));
          return (
            '<div class="book-tile ghost"><span class="tile tile-ghost"><span class="tile-title">Vol. ' +
            esc(volume) +
            '</span></span><strong>Vol. ' +
            esc(volume) +
            '</strong>' +
            (wished
              ? '<small>On the wish list</small>'
              : '<button type="button" class="row-action" data-wish="' +
                esc(s.series) +
                '" data-volume="' +
                esc(volume) +
                '">Wish for it</button>') +
            '</div>'
          );
        });
        for (const r of s.other) tiles.push(tile(r, r.data.Title || 'Untitled', place(r, 1)));
        return (
          '<section class="today-panel series-row"><h2>' +
          esc(seriesWords(s) || 'Series') +
          '</h2><h3>' +
          esc(s.series) +
          '</h3>' +
          (typeof pinButton === 'function' ? '<p>' + pinButton('series', s.series) + '</p>' : '') +
          '<div class="book-strip" tabindex="0" role="group" aria-label="' +
          esc(s.series + ', in reading order. Scroll sideways for more.') +
          '">' +
          tiles.join('') +
          '</div>' +
          (s.end
            ? '<p class="small">The main series ends at volume ' +
              esc(s.end[0]) +
              (s.end[1]
                ? '. <a href="' + esc(s.end[1]) + '" rel="noopener">Publisher listing</a>'
                : '.') +
              '</p>'
            : '') +
          '</section>'
        );
      })
      .join('') ||
    '<div class="empty"><p>' +
      (all.length
        ? 'No series matches that.'
        : 'No book has a series recorded yet. Fill in Series and Series # on a book to see it here.') +
      '</p></div>';
  $('#series-more').hidden = found.length <= seriesLimit;
  $('#series-more').textContent =
    'Show more (' + Math.max(0, found.length - seriesLimit) + ' left)';
}
/** Opens the Series page on one series. */
function openSeries(name) {
  navigate('series');
  seriesShown = 'all';
  $('#series-search').value = name;
  drawSeriesPage();
}
$('#series-search').oninput = () => {
  seriesLimit = 20;
  drawSeriesPage();
};
$('#series-chips').onclick = (e) => {
  const key = e.target.closest('[data-show]')?.dataset.show;
  if (!key) return;
  seriesShown = key;
  seriesLimit = 20;
  drawSeriesPage();
};
$('#series-more').onclick = () => {
  seriesLimit += 20;
  drawSeriesPage();
};
$('#series-rows').onclick = (e) => {
  if (typeof pinPressed === 'function' && pinPressed(e)) return;
  const button = e.target.closest('button');
  if (!button) return;
  if (button.dataset.copy) detail(button.dataset.copy);
  else if (button.dataset.wish && wishForVolume(button.dataset.wish, button.dataset.volume))
    render();
};
