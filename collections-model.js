'use strict';
// `lines` is text of several lines: a recipe's ingredients and method, or longer notes.
const fieldTypes = ['text', 'number', 'date', 'photo', 'checkbox', 'choice', 'lines'];
/** A field type as the collection's designer names it. */
const fieldTypeName = (type) =>
  type === 'lines' ? 'Long text' : type[0].toUpperCase() + type.slice(1);
const collectionIcons = {
  puzzle: 'Puzzle',
  film: 'Movie',
  game: 'Game',
  collection: 'Books',
  shelves: 'Shelves',
  archive: 'Box',
  star: 'Star',
  music: 'Music',
  recipe: 'Recipe',
};
function catalogField(id, label, type = 'text', choices = []) {
  return { id, label, type, choices, hidden: false };
}
const gameGenres = [
  'Action',
  'Adventure',
  'Fighting',
  'Horror',
  'MMO',
  'Party',
  'Platformer',
  'Puzzle',
  'RPG',
  'Sandbox',
  'Shooter',
  'Simulation',
  'Strategy',
  'Survival',
  'Other',
];
/** Whether a collection's things are kept somewhere: it has a field for where. */
const keptSomewhere = (schema) =>
  schema.fields.some(
    (f) =>
      !f.hidden &&
      /^(?:storage location|stored at|shelf(?: code)?|cabinet|location)$/i.test(f.label),
  );
/** Whether an item has the value chosen in every menu. */
const passesMenus = (r, chosen) =>
  Object.entries(chosen).every(([id, value]) => String(r.data[id] ?? '') === value);
/**
 * The menus that narrow a collection: one for each field with choices that some item has a
 * value for. Each lists the values in use with how many items the choice would show, the
 * other menus still applying: [{ field, values: [[value, count]] }].
 */
function collectionMenus(schema, rows, chosen = {}) {
  return schema.fields
    .filter((f) => !f.hidden && f.type === 'choice')
    .map((field) => {
      const { [field.id]: own, ...others } = chosen,
        counts = new Map();
      for (const r of rows) {
        const value = String(r.data[field.id] ?? '');
        if (value && passesMenus(r, others)) counts.set(value, (counts.get(value) || 0) + 1);
      }
      // In the order the collection lists its choices, then anything else in use.
      const order = [...field.choices, ...[...counts.keys()].sort()];
      return {
        field,
        values: [...new Set(order)]
          .filter((v) => counts.has(v) || v === own)
          .map((v) => [v, counts.get(v) || 0]),
      };
    })
    .filter((menu) => menu.values.length);
}
/**
 * Where a game is on Steam, from its Steam app ID: { app, store, news }. `app` opens the
 * game in the Steam program, on a computer that has it. `store` and `news` are its page and
 * its news in the Steam shop on the web, which open anywhere: a phone's Steam app has no
 * library to open a game in, and takes no address for one. Null when the item carries no
 * such ID. The ID may be a hidden field.
 */
function steamLinks(data) {
  const id = Number(data?.steamId);
  if (
    data?.steamId === '' ||
    data?.steamId === null ||
    !Number.isInteger(id) ||
    id < 1 ||
    id > 4294967295
  )
    return null;
  return {
    app: 'steam://nav/games/details/' + id,
    store: 'https://store.steampowered.com/app/' + id + '/',
    news: 'https://store.steampowered.com/news/app/' + id,
  };
}
/**
 * The orders a collection's page can be put in: by title, by each field with choices (in
 * the order the collection lists them), by each date and number, and by the family's
 * rating. [[key, label]].
 */
function collectionSorts(schema) {
  const fields = schema.fields.filter((f) => !f.hidden && f.id !== schema.title);
  return [
    ['', 'Title'],
    ...fields.filter((f) => f.type === 'choice').map((f) => [f.id, f.label]),
    ...fields.filter((f) => f.type === 'date').map((f) => [f.id, f.label + ', newest first']),
    ...fields.filter((f) => f.type === 'number').map((f) => [f.id, f.label + ', highest first']),
    ['rating', 'Rating, highest first'],
  ];
}
/**
 * Items in one of those orders. Those with nothing recorded for it come last, and what is
 * equal stays in order of title. `rate` gives an item's rating (copyRating in app.js).
 */
function sortItems(rows, schema, key, rate = () => ({ count: 0, average: 0 })) {
  const title = (r) => String(r.data[schema.title] ?? r.data.Title ?? ''),
    byTitle = (a, b) => title(a).localeCompare(title(b), undefined, { numeric: true }),
    field = schema.fields.find((f) => f.id === key);
  // What an item is ordered by, lowest first; null when it has nothing to go by.
  let rank = () => 0;
  if (key === 'rating') rank = (r) => (rate(r).count ? -rate(r).average : null);
  else if (field?.type === 'choice')
    rank = (r) => {
      const value = String(r.data[key] ?? ''),
        at = field.choices.indexOf(value);
      return !value ? null : at < 0 ? field.choices.length : at;
    };
  else if (field?.type === 'date')
    rank = (r) => (r.data[key] ? -Date.parse(r.data[key]) || null : null);
  else if (field?.type === 'number')
    rank = (r) =>
      r.data[key] === '' || r.data[key] == null || isNaN(Number(r.data[key]))
        ? null
        : -Number(r.data[key]);
  return [...rows].sort((a, b) => {
    const x = rank(a),
      y = rank(b);
    if (x === null || y === null) return (x === null) - (y === null) || byTitle(a, b);
    return x - y || byTitle(a, b);
  });
}
/** The field that says how far along a thing is: its Status, or a film's watch status. */
const stageField = (schema) =>
  schema.fields.find(
    (f) => !f.hidden && f.type === 'choice' && ['status', 'watchStatus'].includes(f.id),
  ) || null;
/**
 * How many things are at each stage: [[stage, count]] in the order the collection lists
 * its stages, with '' last for those that have none set. Stages nothing is at are left out.
 */
function stageCounts(schema, rows) {
  const field = stageField(schema);
  if (!field) return [];
  const counts = new Map();
  for (const r of rows) {
    const stage = field.choices.includes(r.data[field.id]) ? r.data[field.id] : '';
    counts.set(stage, (counts.get(stage) || 0) + 1);
  }
  return [...field.choices, ''].filter((s) => counts.has(s)).map((s) => [s, counts.get(s)]);
}
/** Whether a game suits a number of players: 1 alone, 2 or more together. */
function suitsPlayers(mode, players) {
  if (!mode || !players) return true;
  return players === 1 ? /single/i.test(mode) : /co-op|multi/i.test(mode);
}
/**
 * Games for tonight: [{ record, reason }], the likeliest first. `want` is { players, genre }
 * with 0 and '' for any. A favourite comes first, then one being played, then one no one
 * has played; what is finished or set aside is left out. `seed` shuffles what is equal, so
 * that another go deals others, and `played` says whether anyone has played a game.
 */
function gamePicks(rows, want = {}, seed = '', played = () => false) {
  const hash = (text) => {
    let h = 2166136261;
    for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619);
    return h >>> 0;
  };
  return rows
    .filter(
      (r) =>
        !r.loan &&
        !['Finished', 'Set aside'].includes(r.data.status) &&
        (!want.genre || r.data.genre === want.genre) &&
        suitsPlayers(r.data.players, want.players || 0),
    )
    .map((r) => {
      const [score, reason] =
        r.data.favourite === true
          ? [4, 'A favourite']
          : r.data.status === 'Playing'
            ? [3, 'You are playing it']
            : r.data.status === 'Endless'
              ? [2, 'Always there']
              : !played(r)
                ? [1, 'Not played yet']
                : [0, 'Played before'];
      return { record: r, reason, score, mix: hash(seed + r.id) };
    })
    .sort((a, b) => b.score - a.score || a.mix - b.mix)
    .map(({ record, reason }) => ({ record, reason }));
}
function templateSchema(template) {
  const schema = {
    id: 'set-' + template,
    name: '',
    icon: 'archive',
    fields: [catalogField('Title', 'Title')],
    title: 'Title',
    cover: '',
    details: [],
  };
  if (template === 'blank') return schema;
  if (template === 'games') {
    // Games bought to download have no shelf: what is tracked is what they are and how far
    // along. The hours played are the shop's to count.
    schema.name = 'Games';
    schema.icon = 'game';
    schema.fields.push(
      catalogField('cover', 'Cover image', 'photo'),
      catalogField('genre', 'Genre', 'choice', gameGenres),
      catalogField('players', 'Players', 'choice', [
        'Single-player',
        'Single-player & co-op',
        'Co-op',
        'Single-player & multiplayer',
        'Multiplayer',
      ]),
      catalogField('status', 'Status', 'choice', [
        'Not started',
        'Playing',
        'Finished',
        'Endless',
        'Set aside',
      ]),
      catalogField('platform', 'Platform', 'choice', [
        'Steam',
        'Epic',
        'GOG',
        'Xbox',
        'PlayStation',
        'Switch',
        'Other',
      ]),
      catalogField('acquired', 'Got it on', 'date'),
      catalogField('achievements', 'All achievements', 'checkbox'),
      catalogField('favourite', 'Favourite', 'checkbox'),
      // The number in the game's address in the Steam shop. With it, the game's page has a
      // way straight to it there (steamLinks below).
      catalogField('steamId', 'Steam app ID', 'number'),
      catalogField('notes', 'Notes'),
    );
    schema.cover = 'cover';
    schema.details = ['genre', 'players', 'status'];
    return schema;
  }
  if (template === 'recipes') {
    // A recipe is written here, not kept on a shelf: what goes in it, how it is made, and
    // photos among the steps (recipes.js). `source` may name the cookbook it came from.
    schema.name = 'Recipes';
    schema.icon = 'recipe';
    schema.fields.push(
      catalogField('cover', 'Photo of the dish', 'photo'),
      catalogField('course', 'Course', 'choice', [
        'Breakfast',
        'Starter',
        'Main',
        'Side',
        'Dessert',
        'Baking',
        'Snack',
        'Drink',
        'Sauce',
        'Other',
      ]),
      catalogField('serves', 'Serves'),
      catalogField('time', 'Time'),
      catalogField('source', 'From'),
      catalogField('ingredients', 'Ingredients', 'lines'),
      catalogField('method', 'Method', 'lines'),
      catalogField('notes', 'Notes', 'lines'),
      catalogField('favourite', 'Favourite', 'checkbox'),
    );
    schema.cover = 'cover';
    schema.details = ['course', 'time', 'serves'];
    return schema;
  }
  const puzzle = template === 'puzzles';
  schema.name = puzzle ? 'Puzzles' : 'Movies';
  schema.icon = puzzle ? 'puzzle' : 'film';
  schema.fields.push(catalogField('cover', puzzle ? 'Box photo' : 'Cover image', 'photo'));
  if (puzzle)
    schema.fields.push(
      catalogField('pieces', 'Piece count', 'number'),
      catalogField('brand', 'Brand'),
      catalogField('condition', 'Condition', 'choice', ['Complete', 'Missing pieces', 'Unchecked']),
      catalogField('completed', 'Last completed', 'date'),
      catalogField('finishedPhoto', 'Finished photo', 'photo'),
      catalogField('missing', 'Missing pieces'),
      catalogField('completions', 'Completion history'),
    );
  else
    schema.fields.push(
      catalogField('year', 'Release year', 'number'),
      catalogField('format', 'Format', 'choice', ['DVD', 'Blu-ray', '4K', 'VHS', 'Other']),
      catalogField('edition', 'Edition'),
      catalogField('runtime', 'Runtime (minutes)', 'number'),
      catalogField('watchStatus', 'Watch status', 'choice', ['Unwatched', 'Watched']),
      catalogField('watched', 'Last watched', 'date'),
      catalogField('history', 'Family watch history'),
    );
  schema.fields.push(catalogField('location', 'Storage location'), catalogField('notes', 'Notes'));
  schema.cover = 'cover';
  schema.details = puzzle ? ['pieces', 'brand', 'location'] : ['year', 'format', 'location'];
  return schema;
}
// The collections every library has without making them: Puzzles, Movies and Recipes.
const defaultSets = ['puzzles', 'movies', 'recipes'].map(templateSchema);
/** Whether a collection's things are recipes: they have a method written in lines. */
const isRecipeSet = (schema) =>
  !!schema?.fields.some((f) => f.id === 'method' && f.type === 'lines' && !f.hidden);
function catalogSchemas(overrides) {
  const sets = new Map(defaultSets.map((s) => [s.id, s]));
  // A library that made a recipe collection of its own keeps that one, and is not given a
  // second, empty Recipes beside it. The standard one stays once it has something in it:
  // it is in the library's own list from then on (keepStandardSets below).
  const recipes = defaultSets[2].id;
  if (
    (overrides || []).some((s) => s.id !== recipes && isRecipeSet(s)) &&
    !(overrides || []).some((s) => s.id === recipes)
  )
    sets.delete(recipes);
  for (const s of overrides || []) {
    if (s.id !== 'set-movies') {
      sets.set(s.id, s);
      continue;
    }
    const missing = defaultSets[1].fields.filter(
      (f) => ['runtime', 'watchStatus'].includes(f.id) && !s.fields.some((old) => old.id === f.id),
    );
    sets.set(s.id, missing.length ? { ...s, fields: [...s.fields, ...missing] } : s);
  }
  return [...sets.values()];
}
function catalogSchema(id) {
  return catalogSchemas(state.collections).find((s) => s.id === id);
}
/**
 * Writes the standard Recipes collection into a library's own list of collections, the
 * first time something is put in it or wished for it. A device that has not taken this
 * release yet knows Puzzles and Movies but not Recipes, and would refuse a library whose
 * recipes belong to a collection it cannot find. Changes `next`.
 */
function keepStandardSets(next) {
  const recipes = defaultSets[2];
  if ((next.collections || []).some((s) => s.id === recipes.id)) return;
  const used = (list) => (list || []).some((x) => x?.collectionId === recipes.id);
  if (used(next.records) || used(next.wishes))
    next.collections = [...(next.collections || []), structuredClone(recipes)];
}
function validateCatalogs(backup) {
  const sets = backup.collections === undefined ? [] : backup.collections,
    ids = new Set();
  if (!Array.isArray(sets)) throw Error('Invalid collections.');
  for (const s of sets) {
    if (
      !s ||
      !/^set-[\w-]+$/.test(s.id) ||
      ids.has(s.id) ||
      typeof s.name !== 'string' ||
      !s.name.trim() ||
      !Object.hasOwn(collectionIcons, s.icon) ||
      !Array.isArray(s.fields)
    )
      throw Error('Invalid collection definition.');
    ids.add(s.id);
    const keys = new Set();
    for (const f of s.fields) {
      if (
        !f ||
        typeof f.id !== 'string' ||
        !/^[A-Za-z][\w-]*$/.test(f.id) ||
        Object.hasOwn(Object.prototype, f.id) ||
        keys.has(f.id) ||
        typeof f.label !== 'string' ||
        !f.label.trim() ||
        !fieldTypes.includes(f.type) ||
        typeof f.hidden !== 'boolean' ||
        !Array.isArray(f.choices) ||
        f.choices.some((c) => typeof c !== 'string')
      )
        throw Error('Invalid collection field.');
      keys.add(f.id);
    }
    const visible = s.fields.filter((f) => !f.hidden),
      has = (id, photo) => visible.some((f) => f.id === id && (f.type === 'photo') === photo);
    if (
      !visible.some((f) => f.id === 'Title' && f.type === 'text') ||
      !has(s.title, false) ||
      (s.cover !== '' && !has(s.cover, true)) ||
      !Array.isArray(s.details) ||
      s.details.length > 3 ||
      new Set(s.details).size !== s.details.length ||
      s.details.some((id) => !has(id, false))
    )
      throw Error('Invalid card layout.');
  }
  const known = new Set(catalogSchemas(sets).map((s) => s.id));
  for (const r of backup.records)
    if (
      r.collectionId !== undefined &&
      (!known.has(r.collectionId) ||
        !r.id?.startsWith('item-') ||
        typeof r.data?.Title !== 'string')
    )
      throw Error('Item references an unknown collection or invalid copy.');
}
function fieldDisplay(field, value) {
  if (value === undefined || value === null || value === '') return '';
  if (field.type === 'checkbox') return value ? 'Yes' : 'No';
  return String(value);
}
// A spreadsheet program runs a cell that starts with one of these as a formula.
// A leading apostrophe makes it plain text there.
function csvCell(value) {
  let text = String(value ?? '');
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
function catalogCSV() {
  const extra = catalogSchemas(state.collections).flatMap((s) =>
    s.fields.filter((f) => f.id !== 'Title').map((f) => ({ s, f })),
  );
  const headers = [
    'Copy ID',
    'Archived',
    'Historical record only',
    ...fields,
    '_source_row',
    'Collection',
    ...extra.map(({ s, f }) => s.name + ' / ' + f.label),
  ];
  const rows = state.records.map((r) => [
    r.id,
    r.deleted,
    !!r.historicalOnly,
    ...fields.map((k) => r.data[k]),
    r.data._source_row,
    r.collectionId ? catalogSchema(r.collectionId).name : 'Books',
    ...extra.map(({ s, f }) => (s.id === r.collectionId ? r.data[f.id] : '')),
  ]);
  return '\uFEFF' + [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}
