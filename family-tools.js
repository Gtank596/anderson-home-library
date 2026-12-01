'use strict';
let globalLimit = 36,
  previousGlobalQuery = '';
function drawGlobalSearch(custom) {
  const all = view === 'catalog' && $('#search-scope').value === 'all';
  $('#book-search-label').textContent = all ? 'Search everything' : 'Search the library';
  $('#global-results').hidden = !all;
  $('#custom-count').hidden = all;
  $('#custom-cards').hidden = all;
  const query = (custom ? $('#custom-search') : $('#search')).value.trim();
  if (!all) return;
  $('#catalog').hidden = true;
  if (custom) $('#custom-search-label').textContent = 'Search everything';
  if (previousGlobalQuery !== query) {
    previousGlobalQuery = query;
    globalLimit = 36;
  }
  const words = bookstoreWords(query),
    schemas = new Map(catalogSchemas(state.collections).map((s) => [s.id, s]));
  const result = lendable()
    .filter((r) => {
      const s = schemas.get(r.collectionId);
      if (!s && matches(r.data, query)) return true;
      const content = s
        ? s.fields
            .filter((f) => !f.hidden && f.type !== 'photo')
            .map((f) => fieldDisplay(f, r.data[f.id]))
        : Object.values(r.data);
      const text = norm([s?.name || 'Books', ...content, homeShelf(r), r.loan?.borrower].join(' '));
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) =>
      String(a.data.Title).localeCompare(String(b.data.Title), undefined, { numeric: true }),
    );
  $('#global-count').textContent =
    result.length + ' ' + (result.length === 1 ? 'copy' : 'copies') + ' across all collections';
  $('#global-cards').innerHTML =
    result
      .slice(0, globalLimit)
      .map((r) => {
        const s = schemas.get(r.collectionId);
        return (
          '<button class="set-card set-card-body" data-global="' +
          esc(r.id) +
          '"><span>' +
          collectionGlyph(s?.icon || 'collection') +
          ' ' +
          esc(s?.name || 'Books') +
          '</span><h3>' +
          esc(r.data.Title) +
          '</h3><p>' +
          esc(homeShelf(r)) +
          '</p><p>' +
          esc(r.loan ? 'Lent to ' + r.loan.borrower : 'Available') +
          '</p></button>'
        );
      })
      .join('') || '<p>No matching copies.</p>';
  $('#global-more').hidden = result.length <= globalLimit;
}
$('#search-scope').onchange = () => {
  globalLimit = 36;
  render();
};
$('#global-more').onclick = () => {
  globalLimit += 36;
  render();
};
$('#global-cards').onclick = (e) => {
  const card = e.target.closest('[data-global]');
  if (card) detail(card.dataset.global);
};

function setupStack(kind, definitions, editingExisting) {
  const box = $('#' + kind + '-keep');
  box.hidden = editingExisting;
  $('#' + kind + '-another').hidden = editingExisting;
  box.open = false;
  const eligible = definitions.filter(
    (f) =>
      !f.hidden &&
      f.type !== 'photo' &&
      f.id !== 'Title' &&
      !['isbn', '_source_row'].includes(f.id.toLowerCase()),
  );
  box.querySelector('div').innerHTML = eligible
    .map(
      (f) =>
        '<label><input type="checkbox" value="' + esc(f.id) + '"> ' + esc(f.label) + '</label>',
    )
    .join('');
}
function stackValues(kind, data) {
  return Object.fromEntries(
    [...$('#' + kind + '-keep').querySelectorAll('input:checked')].map((c) => [
      c.value,
      data[c.value],
    ]),
  );
}

let activitySignature = '';
function activityMenus() {
  const select = $('#activity-set'),
    selected = select.value || 'books';
  const sets = catalogSchemas(state.collections);
  select.innerHTML =
    optionTag('books', 'Books', selected) +
    sets.map((s) => optionTag(s.id, s.name, selected)).join('');
  const schema = catalogSchema(select.value);
  $('#book-activity').hidden = !!schema;
  $('#custom-activity').hidden = !schema;
  const signature = JSON.stringify(schema || null);
  if (activitySignature === signature) return;
  activitySignature = signature;
  if (!schema) return;
  const filters = schema.fields.filter(
    (f) => !f.hidden && ['number', 'choice', 'checkbox'].includes(f.type),
  );
  $('#activity-filters').innerHTML = filters
    .map((f) => {
      const id = ' data-filter="' + esc(f.id) + '"';
      if (f.type === 'number')
        return (
          '<label>Maximum ' +
          esc(f.label.toLowerCase()) +
          '<input type="number" step="any"' +
          id +
          '></label>'
        );
      const choices = f.type === 'checkbox' ? ['Yes', 'No'] : f.choices;
      return (
        '<label>' +
        esc(f.label) +
        '<select' +
        id +
        '>' +
        optionTag('', 'Any', '') +
        choices.map((c) => optionTag(c, c, '')).join('') +
        '</select></label>'
      );
    })
    .join('');
  pickActivity();
}
function pickActivity() {
  const schema = catalogSchema($('#activity-set').value);
  if (!schema) return;
  const filters = [...$('#activity-filters').querySelectorAll('[data-filter]')].filter(
    (c) => c.value !== '',
  );
  const candidates = lendable().filter(
    (r) =>
      r.collectionId === schema.id &&
      !r.loan &&
      filters.every((c) => {
        const f = schema.fields.find((f) => f.id === c.dataset.filter),
          v = r.data[f.id];
        if (f.type === 'number')
          return (
            v != null && v !== '' && Number.isFinite(Number(v)) && Number(v) <= Number(c.value)
          );
        return fieldDisplay(f, v) === c.value;
      }),
  );
  const seen = new Set(),
    picked = [];
  while (candidates.length && picked.length < 3) {
    const index = Math.floor(Math.random() * candidates.length),
      r = candidates[index];
    candidates[index] = candidates[candidates.length - 1];
    candidates.pop();
    const key = norm(r.data.Title) + '|' + (r.data.year || '');
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(r);
  }
  $('#activity-picks').innerHTML =
    picked
      .map(
        (r) =>
          '<li><button class="copy-link" data-copy="' +
          esc(r.id) +
          '">' +
          esc(r.data.Title) +
          ' · ' +
          esc(homeShelf(r)) +
          '</button>' +
          puzzleWarning(r) +
          '<p>' +
          schema.details
            .map((id) => {
              const f = schema.fields.find((f) => f.id === id);
              const value = f && fieldDisplay(f, r.data[id]);
              return value ? esc(f.label) + ' · ' + esc(value) : '';
            })
            .filter(Boolean)
            .join(' / ') +
          '</p></li>',
      )
      .join('') || '<li>No available items match. Try a different filter.</li>';
}
$('#activity-set').onchange = activityMenus;
$('#activity-filters').oninput = pickActivity;
$('#activity-pick').onclick = pickActivity;
