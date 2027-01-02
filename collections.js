'use strict';
let selectedSet = 'books',
  draftSet = null,
  originalSet = null;
selectedSet = devicePref('collection') || 'books';
const collectionGlyph = (name) =>
  '<svg class="ui-icon" aria-hidden="true" focusable="false"><use href="#icon-' +
  esc(name) +
  '"></use></svg>';
const optionTag = (value, label, selected) =>
  '<option value="' +
  esc(value) +
  '"' +
  (value === selected ? ' selected' : '') +
  '>' +
  esc(label) +
  '</option>';
// Narrows another collection to its bookmarked copies, or to the ones out on loan.
let customOnly = '';
function chooseCollection(id) {
  selectedSet = id;
  customOnly = '';
  setDevicePref('collection', id);
  $('#collection-menu').open = false;
  $('#custom-search').value = '';
  render();
}
/**
 * How a card of this collection will look, for a copy that is not in the library yet:
 * the preview while a collection is being designed, and while a CSV file is imported.
 */
function customCard(s, data, preview = false) {
  const visible = s.fields.filter((f) => !f.hidden),
    title = visible.find((f) => f.id === s.title);
  const name = (title && fieldDisplay(title, data[title.id])) || data.Title || 'Untitled';
  const image = s.cover && photoUrls.get(data[s.cover]);
  const picture = image
    ? '<span class="tile"><img class="copy-thumbnail" src="' + image + '" alt=""></span>'
    : preview && s.cover
      ? '<span class="tile tile-1"><span class="tile-title">' +
        collectionGlyph('photo') +
        ' ' +
        esc(visible.find((f) => f.id === s.cover)?.label || 'Photo') +
        '</span></span>'
      : coverTile({ id: '', data }, name, s.icon);
  return (
    '<span class="card-cover">' +
    picture +
    '</span><div class="card-text"><span class="location">' +
    esc(s.name || 'Collection') +
    '</span><h3>' +
    esc(name) +
    '</h3>' +
    itemLines(s, data) +
    '</div>'
  );
}
/**
 * The four figures above a collection. For the books: copies, titles, shelf codes and
 * unknown bindings. For any other collection: copies, titles, storage places and loans.
 */
function drawCollectionStats(schema) {
  const box = $('#stats');
  box.hidden = view !== 'catalog';
  if (box.hidden) return;
  const copies = schema ? lendable().filter((r) => r.collectionId === schema.id) : active();
  const distinct = (values) => new Set(values.filter(Boolean)).size;
  const titles = distinct(
    copies.map((r) => norm((schema && r.data[schema.title]) ?? r.data.Title).trim()),
  );
  // What a collection with no shelves counts: its things, how many are done, and each of
  // its ticks (all achievements, a favourite).
  const words =
      schema && typeof doneWords === 'function' ? doneWords({ collectionId: schema.id }) : null,
    ticks = schema
      ? schema.fields.filter((f) => !f.hidden && f.type === 'checkbox').slice(0, 2)
      : [];
  const figures =
    schema && !keptSomewhere(schema)
      ? [
          [copies.length, copies.length === 1 ? words.things.replace(/s$/, '') : words.things],
          [
            copies.filter((r) => (r.readers || []).some((n) => n.status === 'Finished')).length,
            words.done.toLowerCase(),
          ],
          ...ticks.map((f) => [
            copies.filter((r) => r.data[f.id] === true).length,
            f.label.toLowerCase(),
          ]),
        ]
      : schema
        ? [
            [copies.length, 'physical copies'],
            [titles, 'distinct titles'],
            [
              distinct(copies.map(homeShelf).filter((place) => place !== 'Location unrecorded')),
              'storage places',
            ],
            [copies.filter((r) => r.loan).length, 'out on loan'],
          ]
        : [
            [copies.length, 'physical copies'],
            [titles, 'distinct title labels'],
            [distinct(copies.map((r) => r.data['Shelf Code'])), 'shelf codes'],
            [copies.filter((r) => binding(r.data) === 'Unknown').length, 'unknown bindings'],
          ];
  box.innerHTML = figures
    .map(
      ([n, label]) =>
        '<div class="stat"><strong>' + n + '</strong><span>' + label + '</span></div>',
    )
    .join('');
}
// The choice made in each menu of the collection in view: { field id: value }.
let customFilters = {},
  customFiltersFor = '';
function renderCollections() {
  const schema = catalogSchema(selectedSet);
  if (!schema) selectedSet = 'books';
  drawCollectionStats(schema);
  const custom = view === 'catalog' && !!schema;
  $('#collection-switch').hidden = view !== 'catalog';
  $('#custom-library').hidden = !custom;
  const bookView = (view === 'catalog' && !custom) || view === 'pretty';
  $('.tools').hidden = !bookView;
  $('#catalog').hidden = !bookView;
  $('#current-collection').innerHTML =
    collectionGlyph(schema?.icon || 'collection') +
    ' ' +
    esc(schema?.name || 'Books') +
    ' ' +
    collectionGlyph('down');
  const sets = [
    { id: 'books', icon: 'collection', name: 'Books' },
    ...catalogSchemas(state.collections),
  ];
  $('#collection-options').innerHTML =
    sets
      .map(
        (s) =>
          '<button type="button" data-set="' +
          esc(s.id) +
          '"' +
          (s.id === selectedSet ? ' aria-current="true"' : '') +
          '>' +
          collectionGlyph(s.icon) +
          ' ' +
          esc(s.name) +
          '</button>',
      )
      .join('') +
    '<button type="button" data-create>' +
    collectionGlyph('plus') +
    ' Create collection</button>' +
    '<button type="button" data-shelving>' +
    collectionGlyph('scan') +
    ' Shelve by scanning</button><button data-move-stack>' +
    collectionGlyph('shelves') +
    ' Move a stack</button><button data-scan-stack>' +
    collectionGlyph('plus') +
    ' Add new items by barcode</button><button data-inventory>' +
    collectionGlyph('shelves') +
    ' Shelf inventory</button><button data-csv>' +
    collectionGlyph('plus') +
    ' Import CSV</button>' +
    (schema
      ? '<button data-retail>' +
        collectionGlyph('scan') +
        ' Shopping check / barcode lookup</button><button type="button" data-wish-here>' +
        collectionGlyph('plus') +
        ' Wish for one</button>'
      : '') +
    (typeof takesSteamDays === 'function' && takesSteamDays(schema)
      ? '<button type="button" data-steam-fill>' +
        collectionGlyph('calendar') +
        ' Fill in from Steam</button>'
      : '') +
    (schema && typeof isPinned === 'function'
      ? '<button type="button" data-pin="collection" data-key="' +
        esc(schema.id) +
        '">' +
        collectionGlyph('star') +
        (isPinned('collection', schema.id) ? ' Take it off my home page' : ' Pin to my home page') +
        '</button>'
      : '') +
    (schema && stageField(schema) && typeof openPass === 'function'
      ? '<button type="button" data-pass>' + collectionGlyph('edit') + ' Quick pass</button>'
      : '') +
    (schema
      ? '<button type="button" data-configure>' +
        collectionGlyph('edit') +
        ' Edit collection</button>'
      : '');
  if (!custom) {
    if (typeof drawGlobalSearch === 'function') drawGlobalSearch(false);
    for (const id of ['#custom-kitchen', '#custom-puzzles']) $(id).hidden = true;
    return;
  }
  $('#custom-search-label').textContent = 'Search ' + schema.name;
  const noun =
    { puzzle: 'puzzle', film: 'movie', game: 'game', music: 'album' }[schema.icon] || 'item';
  $('#custom-add').innerHTML = collectionGlyph('plus') + ' Add ' + noun;
  if (typeof drawGlobalSearch === 'function') drawGlobalSearch(true);
  if ($('#search-scope').value === 'all') {
    // A search across everything is not narrowed by this collection's own chips.
    $('#custom-chips').hidden = true;
    $('#custom-filters').hidden = true;
    return;
  }
  if (customFiltersFor !== selectedSet) {
    customFilters = {};
    customFiltersFor = selectedSet;
  }
  const words = bookstoreWords($('#custom-search').value);
  const visible = schema.fields.filter((f) => !f.hidden && f.type !== 'photo');
  const rows = lendable()
    .filter(
      (r) =>
        r.collectionId === selectedSet &&
        words.every((w) => visible.some((f) => norm(fieldDisplay(f, r.data[f.id])).includes(w))),
    )
    .sort((a, b) =>
      String(a.data[schema.title] ?? a.data.Title).localeCompare(
        String(b.data[schema.title] ?? b.data.Title),
        undefined,
        { numeric: true },
      ),
    );
  // What this device's reader might turn to next here (see nextIn in together.js).
  const reader = devicePref('reader') || '';
  const nexts =
    reader && !selecting && !$('#custom-search').value
      ? nextIn(lendable(), selectedSet, reader, 8, localDay())
      : [];
  $('#custom-next').hidden = !nexts.length;
  $('#custom-next').innerHTML = nexts.length
    ? '<section class="today-panel"><h2>What next?</h2><div class="book-strip" tabindex="0" role="group" aria-label="What next? Scroll sideways for more.">' +
      nexts
        .map(({ record, reason }) =>
          actionTile(
            record,
            reason,
            '<button type="button" class="row-action" data-finish="' +
              esc(record.id) +
              '">' +
              esc(doneWords(record).done) +
              '</button>',
          ),
        )
        .join('') +
      '</div></section>'
    : '';
  // How far along the collection is, a stage at a time. A press narrows the page to one.
  const stage = stageField(schema),
    stages = stageCounts(schema, rows);
  // What has no stage yet can be given one a thing at a time (quick-pass.js).
  const unset = stage ? rows.filter((r) => !stage.choices.includes(r.data[stage.id])).length : 0,
    passChip =
      // Sorting a collection is a parent's to do (parent-code.js).
      unset &&
      typeof openPass === 'function' &&
      (typeof deviceIsParent !== 'function' || deviceIsParent())
        ? '<button type="button" class="chip" data-pass>Quick pass · ' + unset + ' to sort</button>'
        : '';
  $('#custom-stages').hidden = stages.length < 2 && !passChip;
  $('#custom-stages').innerHTML =
    stages.length < 2
      ? passChip &&
        '<p class="small">None of these has a ' +
          esc(stage.label.toLowerCase()) +
          ' yet. A quick pass asks about each in turn, one press each.</p><div class="stage-keys">' +
          passChip +
          '</div>'
      : '<div class="stage-bar" aria-hidden="true">' +
        stages.map(([name]) => '<span data-stage-part="' + esc(name) + '"></span>').join('') +
        '</div><div class="stage-keys">' +
        stages
          .map(
            ([name, count]) =>
              '<button type="button" class="chip stage-key" data-stage="' +
              esc(name) +
              '" aria-pressed="' +
              ((customFilters[stage.id] || '') === name &&
                (name !== '' || customOnly === 'nostage')) +
              '"><span class="stage-dot" data-stage-part="' +
              esc(name) +
              '"></span>' +
              esc(name || 'Not set') +
              ' <span class="chip-count">' +
              count +
              '</span></button>',
          )
          .join('') +
        passChip +
        '</div>';
  // A part's width is its share, and its shade its place in the order: set here, since
  // the page allows no styles written into its markup.
  for (const part of $('#custom-stages').querySelectorAll('[data-stage-part]')) {
    const at = stages.findIndex(([name]) => name === part.dataset.stagePart);
    if (part.parentElement.classList.contains('stage-bar')) part.style.flexGrow = stages[at][1];
    // A stage keeps its shade whichever others are in use.
    part.dataset.shade =
      stages[at][0] === '' ? 'none' : String(Math.min(5, stage.choices.indexOf(stages[at][0])));
  }
  drawTonight(schema, rows);
  if (typeof drawKitchen === 'function') drawKitchen(schema, rows);
  if (typeof drawPuzzleNext === 'function') drawPuzzleNext(schema, rows);
  // Two ways to narrow the collection, each shown only while it would find something.
  const info = cardInfo();
  const chips = [
    ['bookmarked', 'Bookmarked', rows.filter((r) => info.marks.has(r.id))],
    ['onloan', 'Out on loan', rows.filter((r) => r.loan)],
    // Chosen from the strip of stages above, and shown here only while it is chosen.
    ...(stage && customOnly === 'nostage'
      ? [
          [
            'nostage',
            stage.label + ' not set',
            rows.filter((r) => !stage.choices.includes(r.data[stage.id])),
          ],
        ]
      : []),
    // And one for each of its ticks: all achievements, a favourite.
    ...visible
      .filter((f) => f.type === 'checkbox')
      .map((f) => ['tick:' + f.id, f.label, rows.filter((r) => r.data[f.id] === true)]),
  ].filter(([key, , found]) => found.length || customOnly === key);
  if (!chips.some(([key]) => key === customOnly)) customOnly = '';
  $('#custom-chips').hidden = !chips.length;
  $('#custom-chips').innerHTML = chips
    .map(
      ([key, label, found]) =>
        '<button type="button" class="chip shelf-chip" data-only="' +
        key +
        '" aria-pressed="' +
        (customOnly === key) +
        '">' +
        label +
        ' <span class="chip-count">' +
        found.length +
        '</span></button>',
    )
    .join('');
  // A menu for each field with choices that any of these has a value for.
  const menus = collectionMenus(schema, rows, customFilters);
  for (const id of Object.keys(customFilters))
    if (!menus.some((m) => m.field.id === id)) delete customFilters[id];
  const focused = document.activeElement?.dataset?.filter,
    sorts = collectionSorts(schema),
    order = sorts.some(([key]) => key === customSorts()[selectedSet])
      ? customSorts()[selectedSet]
      : '';
  $('#custom-filters').hidden = false;
  $('#custom-filters').innerHTML =
    '<label>Sort by<select data-filter="sort:">' +
    sorts
      .map(
        ([key, label]) =>
          '<option value="' +
          esc(key) +
          '"' +
          (key === order ? ' selected' : '') +
          '>' +
          esc(label) +
          '</option>',
      )
      .join('') +
    '</select></label>' +
    menus
      .map(
        ({ field, values }) =>
          '<label>' +
          esc(field.label) +
          '<select data-filter="' +
          esc(field.id) +
          '"><option value="">All</option>' +
          values
            .map(
              ([value, count]) =>
                '<option value="' +
                esc(value) +
                '"' +
                (customFilters[field.id] === value ? ' selected' : '') +
                '>' +
                esc(value) +
                ' (' +
                count +
                ')</option>',
            )
            .join('') +
          '</select></label>',
      )
      .join('');
  if (focused)
    $('#custom-filters')
      .querySelector('[data-filter="' + focused + '"]')
      ?.focus();
  const shown = sortItems(
    (customOnly ? chips.find(([key]) => key === customOnly)[2] : rows).filter((r) =>
      passesMenus(r, customFilters),
    ),
    schema,
    order,
    copyRating,
  );
  shownIds = shown.map((r) => r.id);
  // Covers come from the family's other devices a few at a time: how many are here so far.
  const covers = schema.cover ? rows.filter((r) => r.data[schema.cover]) : [],
    here = covers.filter((r) => photoUrls.get(r.data[schema.cover])).length;
  const things =
    typeof doneWords === 'function' ? doneWords({ collectionId: schema.id }).things : 'items';
  $('#custom-count').textContent = keptSomewhere(schema)
    ? shown.length + ' physical ' + (shown.length === 1 ? 'copy' : 'copies')
    : shown.length + ' ' + (shown.length === 1 ? things.replace(/s$/, '') : things);
  if (here < covers.length)
    $('#custom-count').textContent +=
      ' · covers: ' + here + ' of ' + covers.length + ' on this device, the rest are on their way';
  const totals = new Map();
  for (const r of rows) totals.set(r.data.Title, (totals.get(r.data.Title) || 0) + 1);
  $('#custom-cards').innerHTML =
    shown
      .map((r) =>
        itemCard(
          schema,
          r,
          info,
          totals.get(r.data.Title) > 1 ? [cardTag('Copy ' + r.id.slice(-8))] : [],
        ),
      )
      .join('') ||
    '<p class="empty">' +
      ($('#custom-search').value || customOnly || Object.keys(customFilters).length
        ? 'No matching copies.'
        : 'Add the first item to this collection.') +
      '</p>';
}
/** The order chosen for each collection on this device: { collection id: sort key }. */
const customSorts = () => devicePref('itemSorts') || {};
$('#custom-filters').onchange = (e) => {
  const id = e.target.dataset?.filter;
  if (!id) return;
  if (id === 'sort:')
    setDevicePref('itemSorts', { ...customSorts(), [selectedSet]: e.target.value });
  else if (e.target.value) customFilters[id] = e.target.value;
  else delete customFilters[id];
  renderCollections();
};
$('#custom-stages').onclick = (e) => {
  if (e.target.closest('[data-pass]')) return openPass(selectedSet);
  const button = e.target.closest('[data-stage]'),
    stage = stageField(catalogSchema(selectedSet));
  if (!button || !stage) return;
  const name = button.dataset.stage,
    pressed = button.getAttribute('aria-pressed') === 'true';
  // A stage narrows through its menu; "Not set" through a chip of its own.
  delete customFilters[stage.id];
  if (customOnly === 'nostage') customOnly = '';
  if (!pressed) {
    if (name) customFilters[stage.id] = name;
    else customOnly = 'nostage';
  }
  renderCollections();
};
// ---- Something to play tonight --------------------------------------------------------------------------
// How many are playing (0 for any number), the genre wanted, and how many times "Not
// these" has been pressed.
const tonightWant = { players: 0, genre: '', deal: 0 };
/** Three games for tonight, for a collection whose things say how many can play. */
function drawTonight(schema, rows) {
  const box = $('#custom-tonight'),
    modes = schema.fields.find((f) => f.id === 'players' && f.type === 'choice' && !f.hidden);
  box.hidden = !modes || rows.length < 4 || selecting || !!$('#custom-search').value;
  if (box.hidden) {
    box.innerHTML = '';
    return;
  }
  const genres = [...new Set(rows.map((r) => r.data.genre).filter(Boolean))].sort();
  if (!genres.includes(tonightWant.genre)) tonightWant.genre = '';
  const picks = gamePicks(rows, tonightWant, localDay() + tonightWant.deal, (r) =>
      (r.readers || []).some((n) => n.status === 'Finished'),
    ),
    // Each deal shows the next three, and comes round again at the end.
    from = picks.length ? (tonightWant.deal * 3) % picks.length : 0,
    three = [...picks.slice(from), ...picks.slice(0, from)].slice(0, 3);
  box.innerHTML =
    '<details class="today-panel tonight-fold"' +
    (devicePref('tonightOpen') ? ' open' : '') +
    '><summary>Play tonight</summary><div class="tonight-ask"><div class="bookcase-buttons" role="group" aria-label="How many are playing">' +
    [
      [0, 'Anyone'],
      [1, 'Just me'],
      [2, 'Two or more'],
    ]
      .map(
        ([n, label]) =>
          '<button type="button" class="chip" data-players="' +
          n +
          '" aria-pressed="' +
          (tonightWant.players === n) +
          '">' +
          label +
          '</button>',
      )
      .join('') +
    '</div><label>Genre<select data-tonight-genre><option value="">Any</option>' +
    genres.map((g) => optionTag(g, g, tonightWant.genre)).join('') +
    '</select></label></div>' +
    (three.length
      ? '<div class="book-strip" tabindex="0" role="group" aria-label="Play tonight">' +
        three.map(({ record, reason }) => actionTile(record, reason)).join('') +
        '</div><button type="button" class="chip" data-deal>Not these</button>'
      : '<p class="small">Nothing here fits that. Try another genre, or any number of players.</p>') +
    '</details>';
}
$('#custom-tonight').onclick = (e) => {
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  if (d.copy) return detail(d.copy);
  if (d.players !== undefined) {
    tonightWant.players = Number(d.players);
    tonightWant.deal = 0;
  } else if (d.deal !== undefined) tonightWant.deal++;
  else return;
  renderCollections();
};
// Opened or shut, it stays as this device left it.
$('#custom-tonight').addEventListener(
  'toggle',
  (e) => {
    if (
      e.target.classList?.contains('tonight-fold') &&
      e.target.open !== !!devicePref('tonightOpen')
    )
      setDevicePref('tonightOpen', e.target.open);
  },
  true,
);
$('#custom-tonight').onchange = (e) => {
  if (e.target.dataset?.tonightGenre === undefined) return;
  tonightWant.genre = e.target.value;
  tonightWant.deal = 0;
  renderCollections();
};
$('#custom-chips').onclick = (e) => {
  const key = e.target.closest('[data-only]')?.dataset.only;
  if (!key) return;
  customOnly = customOnly === key ? '' : key;
  renderCollections();
};
$('#collection-options').onclick = (e) => {
  if (typeof pinPressed === 'function' && pinPressed(e)) {
    $('#collection-menu').open = false;
    return;
  }
  const b = e.target.closest('button');
  if (!b) return;
  if (b.hasAttribute('data-shelving')) {
    $('#collection-menu').open = false;
    openShelving();
  } else if (b.hasAttribute('data-move-stack')) moveStack();
  else if (b.hasAttribute('data-scan-stack')) batchScan(catalogSchema(selectedSet));
  else if (b.hasAttribute('data-inventory')) shelfInventory();
  else if (b.hasAttribute('data-csv')) importCollectionCSV(catalogSchema(selectedSet));
  else if (b.hasAttribute('data-retail')) retailScanner(catalogSchema(selectedSet));
  else if (b.hasAttribute('data-wish-here')) {
    $('#collection-menu').open = false;
    editWish(undefined, { collectionId: selectedSet });
  } else if (b.hasAttribute('data-steam-fill')) openSteamFill(catalogSchema(selectedSet));
  else if (b.hasAttribute('data-pass')) {
    $('#collection-menu').open = false;
    openPass(selectedSet);
  } else if (b.dataset.set) chooseCollection(b.dataset.set);
  else {
    $('#collection-menu').open = false;
    openBuilder(b.hasAttribute('data-configure') ? catalogSchema(selectedSet) : null);
  }
};
$('#custom-search').oninput = renderCollections;
$('#custom-add').onclick = () => openItemEditor(catalogSchema(selectedSet));
$('#custom-cards').onclick = cardClick;
$('#custom-next').onclick = (e) => {
  const d = e.target.closest('button')?.dataset;
  if (d?.copy) detail(d.copy);
  else if (d?.finish && setReaderStatus(d.finish, devicePref('reader') || '', 'Finished')) render();
};
function openBuilder(schema) {
  originalSet = schema;
  draftSet = schema ? structuredClone(schema) : templateSchema('blank');
  $('#builder-heading').textContent = schema ? 'Edit collection' : 'Create collection';
  $('#template-row').hidden = !!schema;
  $('#builder-template').value = 'blank';
  $('#builder-message').textContent = '';
  drawBuilder();
  $('#collection-builder').showModal();
  $('#builder-name').focus();
}
function drawBuilder() {
  $('#builder-name').value = draftSet.name;
  $('#builder-icon').innerHTML = Object.entries(collectionIcons)
    .map(([k, v]) => optionTag(k, v, draftSet.icon))
    .join('');
  $('#builder-fields').innerHTML = draftSet.fields
    .map((f) => {
      const locked = originalSet?.fields.some((old) => old.id === f.id) || f.id === 'Title';
      return (
        '<div class="field-config" data-field="' +
        esc(f.id) +
        '"><label>Field name<input data-prop="label" required maxlength="80" value="' +
        esc(f.label) +
        '"></label>' +
        '<label>Type<select data-prop="type"' +
        (locked ? ' disabled' : '') +
        '>' +
        fieldTypes.map((t) => optionTag(t, fieldTypeName(t), f.type)).join('') +
        '</select></label>' +
        (f.id === 'Title'
          ? ''
          : '<label class="hide-field"><input data-prop="hidden" type="checkbox"' +
            (f.hidden ? ' checked' : '') +
            '> Hide field</label>') +
        (!locked
          ? '<button type="button" data-drop title="Remove unsaved field" aria-label="Remove unsaved field">' +
            collectionGlyph('close') +
            '</button>'
          : '') +
        '<label class="choice-config"' +
        (f.type === 'choice' ? '' : ' hidden') +
        '>Choices (one per line)<textarea data-prop="choices">' +
        esc(f.choices.join('\n')) +
        '</textarea></label></div>'
      );
    })
    .join('');
  drawLayout();
}
function drawLayout() {
  const visible = draftSet.fields.filter((f) => !f.hidden),
    // What can stand on a card: not a photo, and not text of many lines.
    plain = visible.filter((f) => f.type !== 'photo' && f.type !== 'lines'),
    images = visible.filter((f) => f.type === 'photo');
  if (!plain.some((f) => f.id === draftSet.title)) draftSet.title = 'Title';
  if (!images.some((f) => f.id === draftSet.cover)) draftSet.cover = '';
  const slots = draftSet.details;
  for (let i = 0; i < slots.length; i++)
    if (!plain.some((f) => f.id === slots[i]) || slots[i] === draftSet.title) slots[i] = '';
  function select(key, label, choices, value, none = true) {
    return (
      '<label>' +
      label +
      '<select data-slot="' +
      key +
      '">' +
      (none ? optionTag('', 'None', value) : '') +
      choices.map((f) => optionTag(f.id, f.label || 'New field', value)).join('') +
      '</select></label>'
    );
  }
  $('#layout-selects').innerHTML =
    select('title', 'Card title', plain, draftSet.title, false) +
    select('cover', 'Cover image', images, draftSet.cover) +
    [0, 1, 2]
      .map((i) =>
        select(
          i,
          'Detail ' + (i + 1),
          plain.filter((f) => f.id !== draftSet.title),
          slots[i] || '',
        ),
      )
      .join('');
  const example = lendable().find((r) => originalSet && r.collectionId === originalSet.id);
  const data = { ...example?.data };
  for (const f of visible)
    if (data[f.id] === undefined) {
      if (f.id === 'Title')
        data.Title =
          draftSet.icon === 'puzzle'
            ? 'Winter Village'
            : draftSet.icon === 'film'
              ? 'Movie title'
              : 'Item title';
      else
        data[f.id] =
          {
            number: 1000,
            checkbox: true,
            date: '2026-11-28',
            choice: f.choices[0] || 'Choice',
            photo: '',
          }[f.type] ??
          (f.id === 'location' ? 'Cabinet 2' : 'Sample ' + (f.label || 'text').toLowerCase());
    }
  $('#builder-preview').innerHTML =
    '<div class="card item-card">' + customCard(draftSet, data, true) + '</div>';
}
$('#builder-template').onchange = (e) => {
  const name = $('#builder-name').value.trim();
  draftSet = templateSchema(e.target.value);
  if (name && !['Puzzles', 'Movies', 'Games', 'Recipes'].includes(name)) draftSet.name = name;
  drawBuilder();
};
$('#builder-icon').onchange = (e) => {
  draftSet.icon = e.target.value;
  drawLayout();
};
$('#builder-name').oninput = (e) => {
  draftSet.name = e.target.value;
};
$('#field-add').onclick = () => {
  draftSet.fields.push(catalogField('f-' + crypto.randomUUID(), '', 'text'));
  drawBuilder();
  $('#builder-fields').lastElementChild.querySelector('input').focus();
};
$('#builder-fields').onclick = (e) => {
  const button = e.target.closest('[data-drop]');
  if (!button) return;
  const id = button.closest('[data-field]').dataset.field;
  draftSet.fields = draftSet.fields.filter((f) => f.id !== id);
  drawBuilder();
};
$('#builder-fields').oninput = (e) => {
  const key = e.target.dataset.prop;
  if (!key) return;
  const row = e.target.closest('[data-field]'),
    f = draftSet.fields.find((f) => f.id === row.dataset.field);
  if (key === 'choices')
    f.choices = [
      ...new Set(
        e.target.value
          .split('\n')
          .map((x) => x.trim())
          .filter(Boolean),
      ),
    ];
  else if (key === 'hidden') f.hidden = e.target.checked;
  else f[key] = e.target.value;
  row.querySelector('.choice-config').hidden = f.type !== 'choice';
  drawLayout();
};
$('#layout-selects').onchange = (e) => {
  const slot = e.target.dataset.slot;
  if (slot === 'title' || slot === 'cover') draftSet[slot] = e.target.value;
  else {
    const index = Number(slot),
      previous = draftSet.details[index] || '',
      other = draftSet.details.indexOf(e.target.value);
    if (e.target.value && other >= 0 && other !== index) draftSet.details[other] = previous;
    draftSet.details[index] = e.target.value;
  }
  drawLayout();
};
$('#builder-form').onsubmit = (e) => {
  e.preventDefault();
  const s = structuredClone(draftSet),
    msg = $('#builder-message');
  s.name = s.name.trim();
  const taken = catalogSchemas(state.collections).some(
    (x) => x.id !== originalSet?.id && norm(x.name.trim()) === norm(s.name),
  );
  if (!s.name || norm(s.name) === 'books' || taken) {
    msg.textContent = 'Choose a distinct collection name.';
    return;
  }
  for (const f of s.fields) {
    f.label = f.label.trim();
    if (!f.label || (!f.hidden && f.type === 'choice' && !f.choices.length)) {
      msg.textContent = 'Name every field and give each visible choice field at least one option.';
      return;
    }
  }
  s.details = s.details.filter(Boolean);
  if (!originalSet) s.id = 'set-' + crypto.randomUUID();
  const next = structuredClone(state);
  next.collections = mergeImportedWishes(next.collections, [s]);
  try {
    validateCatalogs(next);
  } catch (error) {
    msg.textContent = error.message;
    return;
  }
  if (commit(next)) {
    $('#collection-builder').close();
    chooseCollection(s.id);
  }
};
function itemInput(f, data) {
  const val = data[f.id],
    name = 'name="' + esc(f.id) + '"';
  const required = f.id === 'Title' ? ' required' : '';
  if (f.type === 'choice') {
    const options = [...new Set([...f.choices, ...(val ? [String(val)] : [])])];
    return (
      '<select ' +
      name +
      '>' +
      optionTag('', 'Unrecorded', val) +
      options.map((v) => optionTag(v, v, val)).join('') +
      '</select>'
    );
  }
  if (f.type === 'checkbox')
    return '<input type="checkbox" ' + name + (val === true ? ' checked' : '') + '>';
  if (f.type === 'lines') {
    // A photo set among the lines is shown as [Photo 1], and put back as it was on saving
    // (recipes.js).
    const shown = photoLinesShown(val);
    return (
      '<textarea ' +
      name +
      ' rows="' +
      (f.id === 'notes' ? 3 : 7) +
      '" data-photos="' +
      esc(shown.keys.join(' ')) +
      '">' +
      esc(shown.text) +
      '</textarea>' +
      (f.id === 'ingredients' || f.id === 'method'
        ? '<small class="field-hint">' +
          (f.id === 'method'
            ? 'One step on each line. A line that ends with a colon is a heading over the steps after it. Photos are added on the recipe’s own page.'
            : 'One on each line. A line that ends with a colon is a heading over the lines after it.') +
          '</small>'
        : '')
    );
  }
  if (f.type === 'photo')
    return (
      (photoUrls.has(val)
        ? '<img class="item-photo" src="' + photoUrls.get(val) + '" alt="Current photo">'
        : '') +
      '<input type="file" accept="image/*" ' +
      name +
      '><button type="button" data-camera="' +
      esc(f.id) +
      '">Use the camera</button>'
    );
  return (
    '<input ' +
    name +
    ' type="' +
    f.type +
    '"' +
    (f.type === 'number' ? ' step="any"' : '') +
    ' value="' +
    esc(val ?? '') +
    '"' +
    required +
    '>'
  );
}
async function saveItemPhoto(file) {
  if (typeof parentOnly === 'function' && parentOnly('Changing a photo'))
    throw Error('Changing a photo needs a parent.');
  const db = await photoReady;
  if (!db) throw Error('Photo storage is unavailable on this device.');
  const key = 'item-photo/' + crypto.randomUUID(),
    blob = await resizePhoto(file);
  await storePhotos(db, [[key, blob]]);
  photoUrls.set(key, URL.createObjectURL(blob));
  if (typeof photosChanged === 'function') photosChanged(key);
  return key;
}
/** Takes photos that have just been replaced off this device, unless another copy uses them. */
async function dropReplaced(keys) {
  const used = itemPhotosInUse(state.records),
    db = await photoReady;
  // The new photo is saved by now; one left behind goes with the next sync instead.
  if (db)
    await dropPhotos(
      db,
      keys.filter((key) => typeof key === 'string' && isSparePhoto(key, used)),
    ).catch(() => {});
}
function openItemEditor(schema, record = null, prefill = {}, continuing = false, barcode = null) {
  const form = $('#custom-item-form'),
    dialog = $('#custom-editor'),
    save = form.querySelector('button[type=submit]');
  const visible = schema.fields.filter((f) => !f.hidden);
  $('#item-heading').textContent = (record ? 'Edit item' : 'Add item') + ' · ' + schema.name;
  $('#item-fields').innerHTML = visible
    .map((f) => '<label>' + esc(f.label) + itemInput(f, record?.data || prefill) + '</label>')
    .join('');
  // A new recipe can be pasted whole and sorted into these boxes (recipe-paste.js).
  if (typeof pasteRecipeInto === 'function') pasteRecipeInto(schema, record, form);
  for (const button of $('#item-fields').querySelectorAll('[data-camera]'))
    button.onclick = () => {
      const f = visible.find((x) => x.id === button.dataset.camera);
      cameraInto(
        form.elements.namedItem(f.id),
        {
          title: form.elements.namedItem('Title').value.trim() || f.label,
          where: f.label,
          kinds: [f.id === schema.cover ? cardPhotoKind(schema) : 'Photo'],
        },
        () => (button.textContent = 'Photo taken. Take another'),
      );
    };
  if (!continuing)
    setupStack(
      'item',
      visible.filter((f) => f.id !== schema.title),
      !!record,
    );
  $('#item-message').textContent = continuing ? 'Copy saved. Ready for the next item.' : '';
  if (!dialog.open) dialog.showModal();
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (save.disabled) return;
    const values = {};
    if (!form.elements.namedItem('Title').value.trim()) {
      form.elements.namedItem('Title').focus();
      return;
    }
    save.disabled = true;
    const cancel = dialog.querySelector('.close');
    cancel.disabled = true;
    const blockEscape = (e) => e.preventDefault();
    dialog.addEventListener('cancel', blockEscape);
    try {
      for (const f of visible) {
        const input = form.elements.namedItem(f.id);
        if (f.type === 'photo') {
          if (input.files[0]) values[f.id] = await saveItemPhoto(input.files[0]);
        } else if (f.type === 'checkbox') values[f.id] = input.checked;
        else if (f.type === 'lines')
          values[f.id] = photoLinesKept(input.value, (input.dataset.photos || '').split(' '));
        else
          values[f.id] =
            f.type === 'number' && input.value !== '' ? input.valueAsNumber : input.value.trim();
      }
      const next = structuredClone(state);
      let copy = record ? next.records.find((r) => r.id === record.id) : null;
      if (record && !copy) throw Error('This copy could not be found.');
      if (!copy) {
        copy = {
          id: 'item-' + crypto.randomUUID(),
          collectionId: schema.id,
          deleted: false,
          data: {},
        };
        next.records.push(copy);
      }
      const replaced = [
        ...visible.filter((f) => f.type === 'photo' && values[f.id]).map((f) => copy.data[f.id]),
        // And the photos whose line was taken out of a text.
        ...visible
          .filter((f) => f.type === 'lines')
          .flatMap((f) =>
            photoKeysIn(copy.data[f.id]).filter((key) => !values[f.id].includes(key)),
          ),
      ];
      Object.assign(copy.data, values);
      if (barcode) copy.barcode = barcode;
      next.history.push({
        id: copy.id,
        action: record ? 'edit item' : 'add item',
        at: new Date().toISOString(),
      });
      if (commit(next)) {
        await dropReplaced(replaced);
        render();
        if (!record && e.submitter?.id === 'item-another') {
          openItemEditor(schema, null, stackValues('item', values), true);
          form.elements.namedItem('Title').focus();
        } else {
          dialog.close();
          detail(copy.id);
        }
      }
    } catch (error) {
      $('#item-message').textContent = 'Could not save item. ' + error.message;
    } finally {
      save.disabled = false;
      cancel.disabled = false;
      dialog.removeEventListener('cancel', blockEscape);
    }
  };
}
