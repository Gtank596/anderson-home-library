'use strict';
// Other libraries: a library kept in another house, to look through from here.
//
// Each household has a private repository of its own. To let another household look, the
// owner gives them the repository's name and a read-only key for it: a GitHub token that
// may read that one repository's contents and nothing else. GitHub itself refuses a write
// made with such a key, so this is not only a matter of trust; and nothing in this file can
// write. It asks GitHub for files and never sends one, and a copy of another library never
// becomes part of this one: it is kept apart, on this device only, and shown on pages of its
// own that say whose it is.
//
// What is kept of another library is what is shown: its collections, each reader's status,
// rating and review, the wish list, and whether a copy is out on loan. Who borrowed it,
// where it stands on their shelves, private notes and the history are left where they are.
// The history's files are never asked for.
//
// The links are this device's own, sealed with everything else it keeps (vault.js): the
// name the library goes by here, its repository, and the key.

const libraryCatalogFile = 'anderson-library-catalog.json',
  libraryRepoName = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/,
  // What is kept of a book. The rest is about where it stands in its own house.
  libraryBookFields = [
    'Title',
    'Author',
    'Series',
    'Series #',
    'Genre',
    'Other Genre',
    'Format',
    'Edition / Cover',
    'ISBN',
  ],
  libraryStatuses = ['Unread', 'Want to read', 'Reading', 'Finished'];

// ---- Another library, put together from its files ------------------------------------------
/** Every copy of a catalog as it stood before anyone changed one (as handoff-ui.js does). */
function catalogCopies(catalog) {
  const { rows = {}, historicalOnly = [], added = [] } = catalog.handoff;
  return [
    ...catalog.library.books.map((book) => ({
      id: 'source-row-' + book._source_row,
      data: { ...book, ...rows[book._source_row] },
      deleted: false,
      ...(historicalOnly.includes(book._source_row) ? { historicalOnly: true } : {}),
    })),
    ...added,
  ];
}
/** A copy of another library as this device keeps it: only what is shown. */
function linkedCopy(record, schema) {
  const data = {},
    keep = schema
      ? new Set(schema.fields.filter((f) => !f.hidden).map((f) => f.id))
      : new Set(libraryBookFields);
  for (const [field, value] of Object.entries(record.data))
    if (keep.has(field) && ['string', 'number', 'boolean'].includes(typeof value))
      data[field] = typeof value === 'string' ? value.slice(0, 20000) : value;
  const readers = (Array.isArray(record.readers) ? record.readers : [])
    .filter((n) => n && typeof n.name === 'string' && n.name.trim())
    .map((n) => ({
      name: n.name.slice(0, 80),
      status: libraryStatuses.includes(n.status) ? n.status : '',
      ...(Number.isInteger(n.rating) && n.rating >= 1 && n.rating <= 5 ? { rating: n.rating } : {}),
      ...(typeof n.review === 'string' && n.review.trim()
        ? {
            review: n.review.slice(0, 4000),
            ...(typeof n.reviewed === 'string' && /^\d{4}-\d\d-\d\d$/.test(n.reviewed)
              ? { reviewed: n.reviewed }
              : {}),
            ...(n.spoiler === true ? { spoiler: true } : {}),
          }
        : {}),
    }))
    .filter((n) => n.status || n.rating || n.review);
  return {
    id: record.id,
    ...(schema ? { collectionId: schema.id } : {}),
    data,
    ...(readers.length ? { readers } : {}),
    // That it is out, and not who has it.
    ...(record.loan ? { onLoan: true } : {}),
  };
}
/**
 * Another library as it is shown here, from its catalog file and its shared file (either
 * may be missing: a library just begun has no catalog, and one nobody has changed has no
 * shared file). Returns { records, collections, wishes }. Throws when a file is not one of
 * this app's, or was saved by a newer version of it.
 */
function linkedLibrary(catalog, main) {
  const odd = () => Error('That library’s files are not in the form this app expects.');
  if (catalog !== null && !validCatalog(catalog)) throw odd();
  if (main !== null) {
    if (!main || typeof main !== 'object' || Array.isArray(main) || !Array.isArray(main.records))
      throw odd();
    if (Number(main.version) > sharedLayout)
      throw Error(
        'That library was saved by a newer version of this app. Take the update here first: Settings, then Check for a new version.',
      );
    if (![1, 2, 3, 4, sharedLayout].includes(main.version)) throw odd();
  }
  let sets;
  try {
    validateCatalogs({ collections: main?.collections, records: [] });
    sets = catalogSchemas(main?.collections);
  } catch {
    throw odd();
  }
  const copies = new Map(catalog ? catalogCopies(catalog).map((r) => [r.id, r]) : []);
  for (const r of main?.records || [])
    if (r && typeof r.id === 'string' && r.id) copies.set(r.id, r);
  const records = [];
  for (const r of copies.values()) {
    if (!r.data || typeof r.data !== 'object' || Array.isArray(r.data)) continue;
    if (r.deleted || r.historicalOnly) continue;
    const schema = r.collectionId ? sets.find((s) => s.id === r.collectionId) : null;
    if (r.collectionId && !schema) continue;
    records.push(linkedCopy(r, schema));
  }
  const wishes = (Array.isArray(main?.wishes) ? main.wishes : [])
    .filter((w) => w && typeof w.title === 'string' && w.title.trim() && !w.found)
    .map((w) => ({
      title: w.title.slice(0, 300),
      author: typeof w.author === 'string' ? w.author.slice(0, 300) : '',
      edition: typeof w.edition === 'string' ? w.edition.slice(0, 300) : '',
      ...(typeof w.isbn === 'string' && w.isbn ? { isbn: w.isbn.slice(0, 20) } : {}),
      ...(typeof w.wanter === 'string' && w.wanter ? { wanter: w.wanter.slice(0, 80) } : {}),
      ...(w.top === true ? { top: true } : {}),
    }));
  return {
    records,
    // Only the collections that have something in them.
    collections: sets.filter((s) => records.some((r) => r.collectionId === s.id)),
    wishes,
  };
}

// ---- Reading what is kept of one -----------------------------------------------------------
/** The parts of a library, in the order they are shown: [{ id, name, icon, records }]. */
function libraryParts(library) {
  const by = (a, b) =>
    linkedTitle(library, a).localeCompare(linkedTitle(library, b), undefined, {
      numeric: true,
      sensitivity: 'base',
    });
  const books = library.records.filter((r) => !r.collectionId);
  return [
    ...(books.length ? [{ id: 'books', name: 'Books', icon: 'collection', records: books }] : []),
    ...library.collections.map((s) => ({
      id: s.id,
      name: s.name,
      icon: s.icon,
      records: library.records.filter((r) => r.collectionId === s.id),
    })),
  ].map((part) => ({ ...part, records: part.records.sort(by) }));
}
const linkedSchema = (library, record) =>
  record.collectionId ? library.collections.find((s) => s.id === record.collectionId) : null;
/** What a copy of another library is called. */
function linkedTitle(library, record) {
  const schema = linkedSchema(library, record);
  return String((schema && record.data[schema.title]) || record.data.Title || 'Untitled');
}
/** The line under a copy's title: a book's author and series, or its collection's details. */
function linkedLine(library, record) {
  const schema = linkedSchema(library, record),
    d = record.data;
  if (!schema)
    return [d.Author, d.Series ? d.Series + (d['Series #'] ? ' #' + d['Series #'] : '') : '']
      .filter(Boolean)
      .join(' · ');
  return schema.details
    .map((id) => schema.fields.find((f) => f.id === id && !f.hidden))
    .filter((f) => f && f.type !== 'photo' && f.type !== 'lines')
    .map((f) => fieldDisplay(f, d[f.id]))
    .filter(Boolean)
    .slice(0, 3)
    .join(' · ');
}
/** The stars a copy has been given there: { average, count }, or null. */
function linkedStars(record) {
  const given = (record.readers || []).map((n) => n.rating).filter(Boolean);
  return given.length
    ? { average: given.reduce((a, b) => a + b, 0) / given.length, count: given.length }
    : null;
}
/** The copies of a part that a search finds: every word somewhere in what is shown of it. */
function searchLinked(library, records, query) {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return records;
  return records.filter((r) => {
    const text = norm(
      Object.values(r.data)
        .filter((v) => typeof v === 'string' && !v.startsWith('item-photo/'))
        .join(' ') +
        ' ' +
        (r.readers || []).map((n) => n.name).join(' '),
    );
    return words.every((w) => text.includes(w));
  });
}

// ---- Next to this library ------------------------------------------------------------------
const sameWork = (title, author) =>
  norm(title)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim() +
  '|' +
  norm(String(author || '').split(/[,;&]/)[0])
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
/**
 * The copies among `mine` that are the same thing as a copy of another library: the same
 * ISBN, or the same title by the same author; for anything else, the same name in a
 * collection of the same name.
 */
function mineLike(library, record, mine, schemaOf = catalogSchema) {
  const schema = linkedSchema(library, record),
    title = linkedTitle(library, record);
  if (schema)
    return mine.filter((r) => {
      const own = r.collectionId && schemaOf(r.collectionId);
      return own && norm(own.name) === norm(schema.name) && norm(r.data[own.title]) === norm(title);
    });
  const isbn = canonicalISBN(record.data.ISBN),
    work = sameWork(title, record.data.Author);
  return mine.filter(
    (r) =>
      !r.collectionId &&
      ((isbn && canonicalISBN(r.data.ISBN) === isbn) ||
        sameWork(r.data.Title, r.data.Author) === work),
  );
}
/**
 * The books of another library that are what the Bookstore form asks about: by ISBN, or by
 * the words of the title and author.
 */
function libraryHas(library, isbn, title, author) {
  const key = canonicalISBN(isbn),
    books = library.records.filter((r) => !r.collectionId);
  const exact = key ? books.filter((r) => canonicalISBN(r.data.ISBN) === key) : [];
  if (exact.length || !bookstoreWords(title).length) return exact;
  return books.filter((r) => wordMatch(title, r.data.Title) && wordMatch(author, r.data.Author));
}
/**
 * The copies of another library that are what a wish asks for: a book by its ISBN or the
 * words of its title and author; anything else by its name, in a collection of the same name.
 */
function libraryHasWish(library, wish, schemaOf = catalogSchema) {
  if (!wish.collectionId)
    return libraryHas(library, wish.isbn || '', wish.title, wish.author || '');
  const own = schemaOf(wish.collectionId);
  if (!own) return [];
  return library.records.filter((r) => {
    const schema = linkedSchema(library, r);
    return (
      schema &&
      norm(schema.name) === norm(own.name) &&
      norm(linkedTitle(library, r)).trim() === norm(wish.title).trim()
    );
  });
}
/**
 * Which linked libraries have what a wish asks for: [{ id, name, copies, out }], `out`
 * when every copy there is on loan.
 */
function wishElsewhere(wish, libraries, schemaOf = catalogSchema) {
  return libraries
    .filter((l) => l.library)
    .map(({ id, name, library }) => {
      const copies = libraryHasWish(library, wish, schemaOf);
      return { id, name, copies, out: copies.length > 0 && copies.every((r) => r.onLoan) };
    })
    .filter((l) => l.copies.length);
}
/**
 * The words that ask another household for something of theirs. The app sends nothing:
 * they are for whoever asks to copy and send themselves.
 */
function borrowAsk(title, author = '', from = '') {
  return (
    'Hi! I saw you have “' +
    title +
    '”' +
    (author ? ' by ' + author : '') +
    ' in your library. Could I borrow it sometime? No rush. Thank you!' +
    (from ? '\n' + from : '')
  );
}
/**
 * What a search of this library finds in the linked ones: a group of rows for each that
 * has something, [{ title, rows }], three rows at most and then one that opens the rest.
 */
function findLinked(text, libraries) {
  if (norm(text).trim().length < 2) return [];
  return libraries
    .filter((l) => l.library)
    .map(({ id, name, library }) => {
      const typed = norm(text).trim(),
        found = searchLinked(library, library.records, text).sort(
          (a, b) =>
            Number(norm(linkedTitle(library, b)).startsWith(typed)) -
              Number(norm(linkedTitle(library, a)).startsWith(typed)) ||
            linkedTitle(library, a).localeCompare(linkedTitle(library, b), undefined, {
              numeric: true,
            }),
        );
      return {
        title: 'At ' + name,
        rows: [
          ...found.slice(0, 3).map((r) => ({
            go: 'linked',
            value: r.id,
            area: id,
            title: linkedTitle(library, r),
            detail: [
              'In another house',
              linkedSchema(library, r)?.name || 'Books',
              linkedLine(library, r),
              r.onLoan ? 'Out on loan there' : '',
            ]
              .filter(Boolean)
              .join(' · '),
          })),
          ...(found.length > 3
            ? [
                {
                  go: 'library',
                  value: id,
                  area: text.trim(),
                  title: 'All ' + found.length + ' at ' + name,
                  detail: 'Opens their library with this search',
                },
              ]
            : []),
        ],
      };
    })
    .filter((group) => group.rows.length);
}
/** Whether a library was last looked at on an earlier day than `now`, or never. */
const libraryStale = (lookedAt, now = new Date()) => {
  const at = new Date(lookedAt || NaN);
  return isNaN(at) || localDay(at) !== localDay(now);
};
/** In a few words, which of the libraries have what the Bookstore form asks about. */
function elsewhereWords(libraries, isbn, title, author) {
  return libraries
    .map(({ name, library }) => {
      const copies = library ? libraryHas(library, isbn, title, author) : [];
      if (!copies.length) return '';
      const out = copies.every((r) => r.onLoan);
      return name + ' has it' + (out ? ' (out on loan there)' : '') + '.';
    })
    .filter(Boolean)
    .join(' ');
}

// ---- The links this device keeps -----------------------------------------------------------
const libraryLinks = () => {
  const kept = typeof devicePref === 'function' ? devicePref('libraries') : null;
  return Array.isArray(kept) ? kept : [];
};
const libraryNote = (id) => 'library-' + id;
// What this device holds of each: link id -> { lookedAt, catalogSha, mainSha, photosSha, records, … }.
const librariesHeld = new Map();
let librariesRead = null;
/** Reads what is kept of every linked library, once. */
function readLibraries() {
  librariesRead ||= Promise.all(
    libraryLinks().map(async (link) => {
      try {
        const kept = await readDeviceNote(libraryNote(link.id));
        if (kept && Array.isArray(kept.records)) librariesHeld.set(link.id, kept);
      } catch {}
    }),
  );
  return librariesRead;
}
let librariesKnown = false;
/**
 * Whether what is kept of the linked libraries has been read on this device. When it has
 * not, it is read, and `then` is called once it is here.
 */
function librariesAtHand(then) {
  if (librariesKnown || !libraryLinks().length) return true;
  readLibraries().then(() => {
    librariesKnown = true;
    then?.();
  });
  return false;
}
/** The linked libraries with what is held of each, for the pages that look into them. */
const librariesNow = () =>
  libraryLinks().map((link) => ({
    id: link.id,
    name: link.name,
    library: librariesHeld.get(link.id) || null,
  }));
/** Why a link cannot be made, or '' when it can. */
function linkProblem(name, repo, key, links = libraryLinks(), own = '') {
  if (!String(name).trim()) return 'Give the library a name to go by here.';
  if (!libraryRepoName.test(repo)) return 'Write the repository as owner/name.';
  if (!String(key).trim()) return 'Paste the read-only key its owner gave you.';
  if (/\s/.test(String(key).trim())) return 'A key has no spaces in it. Paste it again.';
  if (own && norm(own) === norm(repo))
    return 'That is this library’s own repository. Link the other household’s.';
  if (links.some((l) => norm(l.repo) === norm(repo))) return 'That library is linked already.';
  return '';
}

// ---- Asking GitHub -------------------------------------------------------------------------
/**
 * Asks GitHub for something in a linked library's repository. It only ever asks: there is
 * no way to send anything through here.
 */
async function libraryGet(link, path, accept = 'application/vnd.github+json') {
  let response;
  try {
    response = await fetch('https://api.github.com/repos/' + link.repo + path, {
      redirect: 'error',
      cache: 'no-store',
      headers: { Authorization: 'Bearer ' + link.key, Accept: accept },
    });
  } catch {
    const error = Error('GitHub could not be reached. Check the connection and look again.');
    error.offline = true;
    throw error;
  }
  if (!response.ok)
    throw Error(
      response.status === 401
        ? 'GitHub did not accept this key. It may have run out: ask the library’s owner for a new one.'
        : response.status === 403 || response.status === 404
          ? 'GitHub would not show that repository with this key. Check the name, and that the key was made for this repository.'
          : 'GitHub answered ' + response.status + '. Look again in a little while.',
    );
  return response;
}
/**
 * Reads a linked library from its repository. `had` is what this device holds of it
 * already: files that have not changed since are not asked for again.
 */
async function fetchLibrary(link, had = null) {
  await (await libraryGet(link, '')).json();
  const listing = await (await libraryGet(link, '/contents/')).json(),
    entry = (name, type) =>
      (Array.isArray(listing) && listing.find((f) => f.name === name && f.type === type)) || null,
    catalog = entry(libraryCatalogFile, 'file'),
    main = entry(sharedFile, 'file'),
    photos = entry(photoFolder, 'dir'),
    stamp = {
      lookedAt: new Date().toISOString(),
      catalogSha: catalog?.sha || '',
      mainSha: main?.sha || '',
      photosSha: photos?.sha || '',
    };
  if (had && had.catalogSha === stamp.catalogSha && had.mainSha === stamp.mainSha)
    return { ...had, ...stamp };
  const file = async (name) => {
    const text = await (
      await libraryGet(link, '/contents/' + name, 'application/vnd.github.raw+json')
    ).text();
    try {
      return JSON.parse(text);
    } catch {
      throw Error('That library’s files are not in the form this app expects.');
    }
  };
  return {
    ...stamp,
    ...linkedLibrary(
      catalog ? await file(libraryCatalogFile) : null,
      main ? await file(sharedFile) : null,
    ),
  };
}
/** Looks at a linked library again, and keeps what was found. Returns it, or throws. */
async function refreshLibrary(link) {
  await readLibraries();
  const library = await fetchLibrary(link, librariesHeld.get(link.id) || null);
  librariesHeld.set(link.id, library);
  await writeDeviceNote(libraryNote(link.id), library).catch(() => {});
  return library;
}

// ---- Photos, fetched as they are looked at -------------------------------------------------
// link id -> { sha, files: Promise<Map<file name, sha>>, urls: Map<key, address or ''> }
const libraryPhotos = new Map();
let photoTurns = Promise.resolve();
function photosOf(link, library) {
  let held = libraryPhotos.get(link.id);
  if (!held || held.sha !== library.photosSha) {
    for (const url of held?.urls.values() || []) if (url) URL.revokeObjectURL(url);
    held = {
      sha: library.photosSha,
      urls: new Map(),
      files: library.photosSha
        ? libraryGet(link, '/git/trees/' + library.photosSha)
            .then((r) => r.json())
            .then(
              (tree) =>
                new Map(
                  (Array.isArray(tree.tree) ? tree.tree : [])
                    .filter((f) => f.type === 'blob')
                    .map((f) => [f.path, f.sha]),
                ),
            )
            .catch(() => new Map())
        : Promise.resolve(new Map()),
    };
    libraryPhotos.set(link.id, held);
  }
  return held;
}
/** The photo keys that could be a copy's picture, the likeliest first. */
function linkedPhotoKeys(library, record) {
  const schema = linkedSchema(library, record);
  // A book's cover, or its spine when it has no cover (as photos.js names them).
  if (!schema) return [record.id + '/Cover', record.id + '/Spine'];
  const key = schema.cover && record.data[schema.cover];
  return typeof key === 'string' && key.startsWith('item-photo/') ? [key] : [];
}
/** A photo of a linked library by its key: its address here, or '' when there is none. */
async function linkedPhoto(link, library, keys) {
  const held = photosOf(link, library),
    files = await held.files,
    key = keys.find((k) => files.has(photoFileName(k)));
  if (!key) return '';
  if (held.urls.has(key)) return held.urls.get(key);
  // One at a time, so a page of covers does not ask for them all at once.
  const turn = photoTurns.then(async () => {
    if (held.urls.has(key)) return held.urls.get(key);
    let url = '';
    try {
      const blob = await (
        await libraryGet(link, '/git/blobs/' + files.get(photoFileName(key)))
      ).json();
      if (blob.encoding === 'base64' && typeof blob.content === 'string')
        url = URL.createObjectURL(
          new Blob(
            [Uint8Array.from(atob(blob.content.replace(/\s/g, '')), (c) => c.charCodeAt(0))],
            { type: 'image/jpeg' },
          ),
        );
    } catch {}
    held.urls.set(key, url);
    return url;
  });
  photoTurns = turn.catch(() => {});
  return turn;
}

// ---- The page ------------------------------------------------------------------------------
// The library that is open, the part of it shown, what is searched for, and how many are drawn.
let libraryOpen = { id: '', part: '', query: '', shown: 60 },
  libraryBusy = '',
  libraryTrouble = new Map(),
  libraryForm = { open: false, said: '' };
// The day is this device's own: a time is kept by the world's clock, where an evening
// here is already tomorrow.
const whenWords = (iso) => {
  const at = new Date(iso || NaN);
  return isNaN(at)
    ? ''
    : localDay(at) === localDay()
      ? 'today'
      : at.toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
};
const libraryGlyph = (icon) =>
  '<svg class="ui-icon" aria-hidden="true" focusable="false"><use href="#icon-' +
  esc(icon) +
  '"></use></svg>';
/** How much a library holds, in a few words. */
function libraryCountWords(library) {
  const parts = libraryParts(library);
  return parts.length
    ? parts.map((p) => p.name + ' ' + p.records.length).join(' · ')
    : 'Nothing in it yet';
}
/** A copy of another library as a card. `mine` says how many of the same are in this one. */
function linkedCard(library, record, mine = 0) {
  const title = linkedTitle(library, record),
    schema = linkedSchema(library, record),
    stars = linkedStars(record),
    reading = (record.readers || []).filter((n) => n.status === 'Reading').map((n) => n.name);
  return (
    '<li><button type="button" class="linked-card" data-linked="' +
    esc(record.id) +
    '"><span class="linked-cover"><span class="tile tile-' +
    (dayNumber(record.id || title) % 6) +
    '" data-linked-photo="' +
    esc(record.id) +
    '">' +
    (schema
      ? '<svg class="ui-icon tile-icon" aria-hidden="true"><use href="#icon-' +
        esc(schema.icon) +
        '"></use></svg>'
      : '') +
    '<span class="tile-title">' +
    esc(title) +
    '</span></span></span><span class="linked-text"><strong>' +
    esc(title) +
    '</strong>' +
    (linkedLine(library, record)
      ? '<span class="small">' + esc(linkedLine(library, record)) + '</span>'
      : '') +
    '<span class="linked-marks">' +
    (record.onLoan ? '<span class="pill pill-out">Out on loan</span>' : '') +
    (stars
      ? '<span class="pill">★ ' +
        Math.round(stars.average * 10) / 10 +
        (stars.count > 1 ? ' · ' + stars.count + ' ratings' : '') +
        '</span>'
      : '') +
    (reading.length ? '<span class="pill">' + esc(reading[0]) + ' is reading it</span>' : '') +
    (mine ? '<span class="pill pill-mine">You have this too</span>' : '') +
    '</span></span></button></li>'
  );
}
/** The wish list of another library, by who wishes. `owned` says whether this library has one. */
function linkedWishesHtml(library, owned = () => false) {
  if (!library.wishes.length) return '<p class="small">Nothing is on their wish list.</p>';
  const by = new Map();
  for (const wish of library.wishes) {
    const who = wish.wanter || '';
    by.set(who, [...(by.get(who) || []), wish]);
  }
  return [...by]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(
      ([who, wishes]) =>
        '<section class="linked-wishes"><h3>' +
        esc(who ? who + ' wishes for' : 'Wished for') +
        '</h3><ul>' +
        wishes
          .sort((a, b) => !!b.top - !!a.top || a.title.localeCompare(b.title))
          .map(
            (w) =>
              '<li>' +
              (w.top ? '<span class="pill">Top wish</span> ' : '') +
              '<strong>' +
              esc(w.title) +
              '</strong>' +
              (w.author ? ' <span class="small">' + esc(w.author) + '</span>' : '') +
              (w.edition ? ' <span class="small">· ' + esc(w.edition) + '</span>' : '') +
              (owned(w) ? ' <span class="pill pill-mine">You have this</span>' : '') +
              '</li>',
          )
          .join('') +
        '</ul></section>',
    )
    .join('');
}
const keyHelp =
  '<details class="library-help"><summary>How a read-only key is made</summary><p>The library’s owner makes it, on GitHub, signed in to the account that holds the library:</p><ol>' +
  '<li>Settings, then Developer settings, then Personal access tokens, then <strong>Fine-grained tokens</strong>, then Generate new token.</li>' +
  '<li>Repository access: <strong>Only select repositories</strong>, and choose the library’s private repository. Nothing else.</li>' +
  '<li>Permissions, Repository permissions: set <strong>Contents</strong> to <strong>Read-only</strong>. Leave the rest as it is.</li>' +
  '<li>Choose when it runs out, generate it, and pass it on privately with the repository’s name.</li></ol>' +
  '<p>GitHub refuses any change made with such a key, so a linked library can be looked at and not altered. The key does let its holder read everything in that repository, so give one only to people you would hand the whole library to. This app shows the collections, ratings and reviews, wish lists, reading and what is out on loan; not who borrowed it.</p></details>';
/** The list of linked libraries, and the form that links one. */
function librariesListHtml(
  links,
  { parent = true, busy = '', trouble = new Map(), form = {} } = {},
) {
  return (
    '<p class="lede">Libraries kept in other houses. You can look through them from here; you cannot change them, and nothing of theirs is added to yours.</p>' +
    (links.length
      ? '<ul class="library-list">' +
        links
          .map(
            ({ id, name, library }) =>
              '<li class="library-row"><button type="button" class="library-open" data-library="' +
              esc(id) +
              '"' +
              (library ? '' : ' disabled') +
              '>' +
              libraryGlyph('libraries') +
              '<span><strong>' +
              esc(name) +
              '</strong><span class="small">' +
              esc(
                busy === id
                  ? 'Looking…'
                  : library
                    ? libraryCountWords(library) + ' · looked at ' + whenWords(library.lookedAt)
                    : 'Not looked at yet',
              ) +
              '</span></span></button>' +
              (trouble.get(id)
                ? '<p class="library-trouble">' + esc(trouble.get(id)) + '</p>'
                : '') +
              '<div class="library-tools"><button type="button" class="chip" data-look="' +
              esc(id) +
              '">Look again</button>' +
              (parent
                ? '<button type="button" class="chip" data-new-key="' +
                  esc(id) +
                  '">New key</button><button type="button" class="chip" data-unlink="' +
                  esc(id) +
                  '">Unlink</button>'
                : '') +
              '</div></li>',
          )
          .join('') +
        '</ul>'
      : '<p class="library-none">No other library is linked on this device yet.</p>') +
    (parent
      ? form.open
        ? '<form id="library-link" class="library-link" autocomplete="off"><h3>Link a library</h3>' +
          '<label>What to call it here<input name="name" maxlength="60" required placeholder="Aunt Sam’s library" autocomplete="off"></label>' +
          '<label>Its repository<input name="repo" required placeholder="owner/repository" autocapitalize="none" spellcheck="false" autocomplete="off"></label>' +
          '<label>Read-only key<input name="key" class="key-input" required autocapitalize="none" spellcheck="false" autocomplete="off"></label>' +
          '<div class="library-tools"><button>Link it</button><button type="button" data-link-cancel>Cancel</button></div>' +
          '<p class="small" role="status" id="library-link-said">' +
          esc(form.said || '') +
          '</p>' +
          keyHelp +
          '</form>'
        : '<p><button type="button" id="library-add">' +
          libraryGlyph('plus') +
          ' Link a library</button></p>' +
          keyHelp
      : '<p class="small">A parent can link another library on this device.</p>')
  );
}
/** One linked library: its parts kept apart, a search, and the cards of the part shown. */
function libraryHtml(name, library, open, owned = () => 0, ownedWish = () => false) {
  const parts = libraryParts(library),
    part = parts.find((p) => p.id === open.part) || parts[0] || null,
    wishes = open.part === 'wishes',
    found = part && !wishes ? searchLinked(library, part.records, open.query) : [];
  return (
    '<p><button type="button" class="chip" data-library-back>' +
    libraryGlyph('previous') +
    ' All libraries</button></p><div class="elsewhere">' +
    libraryGlyph('libraries') +
    '<div><h2>' +
    esc(name) +
    '</h2><p>In another house, not on your shelves. Looked at ' +
    esc(whenWords(library.lookedAt)) +
    '.</p></div></div>' +
    '<div class="library-parts" role="tablist">' +
    parts
      .map(
        (p) =>
          '<button type="button" class="chip" role="tab" data-part="' +
          esc(p.id) +
          '" aria-selected="' +
          (!wishes && part && p.id === part.id) +
          '">' +
          libraryGlyph(p.icon) +
          ' ' +
          esc(p.name) +
          ' <span class="chip-count">' +
          p.records.length +
          '</span></button>',
      )
      .join('') +
    '<button type="button" class="chip" role="tab" data-part="wishes" aria-selected="' +
    wishes +
    '">' +
    libraryGlyph('star') +
    ' Wish list <span class="chip-count">' +
    library.wishes.length +
    '</span></button></div>' +
    (wishes
      ? linkedWishesHtml(library, ownedWish)
      : part
        ? '<label class="library-search">Search ' +
          esc(part.name.toLowerCase()) +
          '<input type="search" id="library-query" value="' +
          esc(open.query) +
          '" placeholder="A title, a name, a word"></label><p class="small" id="library-count">' +
          (open.query
            ? found.length + ' of ' + part.records.length
            : part.records.length + ' in all') +
          '</p><ul class="linked-grid">' +
          found
            .slice(0, open.shown)
            .map((r) => linkedCard(library, r, owned(r)))
            .join('') +
          '</ul>' +
          (found.length > open.shown
            ? '<p><button type="button" data-library-more>Show more</button></p>'
            : '')
        : '<p class="library-none">Nothing is in this library yet.</p>')
  );
}
/** A copy of another library, on a page that says where it is. Nothing on it can be changed. */
function linkedCopyHtml(name, library, record, { mine = [], photoOf = () => '', by = 1 } = {}) {
  const schema = linkedSchema(library, record),
    title = linkedTitle(library, record),
    d = record.data,
    recipe = typeof isRecipeSet === 'function' && isRecipeSet(schema),
    cover = linkedPhotoKeys(library, record).map(photoOf).find(Boolean),
    words = schema ? doneWordsFor[schema.icon] : null,
    facts = schema
      ? schema.fields
          .filter(
            (f) => !f.hidden && f.id !== schema.title && f.type !== 'photo' && f.type !== 'lines',
          )
          .map((f) => [f.label, fieldDisplay(f, d[f.id])])
      : [
          ['Author', d.Author],
          ['Series', d.Series ? d.Series + (d['Series #'] ? ' #' + d['Series #'] : '') : ''],
          ['Genre', [d.Genre, d['Other Genre']].filter(Boolean).join(', ')],
          ['Format', d.Format],
          ['Edition', d['Edition / Cover']],
          ['ISBN', d.ISBN],
        ],
    long = schema
      ? schema.fields
          .filter((f) => !f.hidden && f.type === 'lines' && d[f.id])
          .map((f) => [f.label, photoLinesShown(d[f.id]).text])
      : [],
    readers = record.readers || [];
  const where =
    '<div class="elsewhere">' +
    libraryGlyph('libraries') +
    '<div><p><strong>At ' +
    esc(name) +
    '</strong></p><p>In another house, not on your shelves.' +
    (record.onLoan ? ' It is out on loan from there just now.' : '') +
    '</p><p><button type="button" class="chip" data-ask>Ask to borrow</button></p></div></div>' +
    (mine.length
      ? '<p class="linked-mine">' +
        (mine.length === 1 ? 'You have this too' : 'You have ' + mine.length + ' of this too') +
        ' <button type="button" class="link-like" data-mine="' +
        esc(mine[0].id) +
        '">Open yours</button></p>'
      : '');
  const said = readers.length
    ? '<section class="copy-part"><h3>Readers there</h3><ul class="reader-lines">' +
      readers
        .map(
          (n) =>
            '<li><strong>' +
            esc(n.name) +
            '</strong> ' +
            esc(
              [
                n.status === 'Finished'
                  ? words?.done || 'Finished'
                  : n.status === 'Want to read'
                    ? words?.want || 'Want to read'
                    : n.status,
                n.rating ? '★'.repeat(n.rating) : '',
              ]
                .filter(Boolean)
                .join(' · '),
            ) +
            (n.review
              ? n.spoiler
                ? '<div class="review is-spoiler"><p class="review-warning">This review gives the story away. <button type="button" class="link-like" data-review-spoiler>Read it anyway</button></p><p class="review-text">' +
                  esc(n.review) +
                  '</p></div>'
                : '<p class="review-text">' + esc(n.review) + '</p>'
              : '') +
            '</li>',
        )
        .join('') +
      '</ul></section>'
    : '';
  if (recipe)
    return (
      where +
      recipeHtml({ id: record.id, data: d }, schema, { photoOf, title, marks: false, by }) +
      said
    );
  return (
    where +
    '<div class="copy-hero"><div class="copy-hero-cover"><span class="tile tile-' +
    (dayNumber(record.id || title) % 6) +
    '">' +
    (cover
      ? '<img class="copy-thumbnail" src="' + cover + '" alt="">'
      : '<span class="tile-title">' + esc(title) + '</span>') +
    '</span></div><div class="copy-hero-text"><p class="eyebrow">' +
    esc(schema ? schema.name : 'Books') +
    '</p><h2>' +
    esc(title) +
    '</h2>' +
    (!schema && d.Author ? '<p class="copy-by">' + esc(d.Author) + '</p>' : '') +
    '</div></div><section class="copy-part"><h3>About</h3><dl class="copy-facts">' +
    facts
      .filter(([, value]) => value !== '' && value !== undefined && value !== null)
      .map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>')
      .join('') +
    '</dl>' +
    long
      .map(([k, v]) => '<h4>' + esc(k) + '</h4><p class="long-text">' + esc(v) + '</p>')
      .join('') +
    '</section>' +
    said
  );
}

// ---- Drawing and what is pressed -----------------------------------------------------------
const libraryParent = () => typeof deviceIsParent !== 'function' || deviceIsParent();
/** Whether this library has one of what a wish of theirs asks for. */
const haveWished = (wish) =>
  active().some(
    (r) =>
      (wish.isbn &&
        canonicalISBN(wish.isbn) &&
        canonicalISBN(r.data.ISBN) === canonicalISBN(wish.isbn)) ||
      sameWork(r.data.Title, r.data.Author) === sameWork(wish.title, wish.author) ||
      (!wish.author && norm(r.data.Title) === norm(wish.title)),
  );
function drawLibraries() {
  const body = $('#libraries-body');
  if (!body) return;
  const links = librariesNow(),
    open = links.find((l) => l.id === libraryOpen.id && l.library);
  if (!open) {
    libraryOpen.id = '';
    body.innerHTML = librariesListHtml(links, {
      parent: libraryParent(),
      busy: libraryBusy,
      trouble: libraryTrouble,
      form: libraryForm,
    });
    return;
  }
  const mine = lendable();
  body.innerHTML = libraryHtml(
    open.name,
    open.library,
    libraryOpen,
    (r) => mineLike(open.library, r, mine).length,
    haveWished,
  );
  loadLinkedCovers(open);
}
/** Puts the photos on the cards that are drawn, as each arrives. */
function loadLinkedCovers(open) {
  const link = libraryLinks().find((l) => l.id === open.id);
  if (!link || !open.library.photosSha) return;
  const byId = new Map(open.library.records.map((r) => [r.id, r]));
  const fill = async (tile) => {
    const record = byId.get(tile.dataset.linkedPhoto);
    if (!record) return;
    const url = await linkedPhoto(link, open.library, linkedPhotoKeys(open.library, record));
    if (url && tile.isConnected)
      tile.innerHTML = '<img class="copy-thumbnail" src="' + url + '" alt="">';
  };
  const tiles = [...$('#libraries-body').querySelectorAll('[data-linked-photo]')];
  if (typeof IntersectionObserver !== 'function') return void tiles.slice(0, 24).forEach(fill);
  const seen = new IntersectionObserver(
    (entries) => {
      for (const entry of entries)
        if (entry.isIntersecting) {
          seen.unobserve(entry.target);
          fill(entry.target);
        }
    },
    { rootMargin: '200px' },
  );
  tiles.forEach((tile) => seen.observe(tile));
}
// The copy of another library whose page is open: what its buttons need (see the dialog below).
let linkedShown = null;
/** The words to send, in a box to copy them from. */
function openBorrowAsk(title, author, libraryName, out = false) {
  openWorkbench(
    'Ask to borrow',
    '<div class="borrower-page"><p class="borrower-line">' +
      esc('“' + title + '” is at ' + libraryName + '.') +
      (out ? ' It is out on loan from there just now.' : '') +
      '</p><p class="small">The app sends nothing: copy the words and send them yourself.</p>' +
      '<textarea id="ask-words" rows="5" aria-label="What to send">' +
      esc(borrowAsk(title, author, devicePref('reader') || '')) +
      '</textarea><p><button type="button" id="ask-copy" class="chip bookcase-done">Copy the words</button> ' +
      '<button type="button" id="ask-share" class="chip" hidden>Send it with…</button></p>' +
      '<p id="ask-said" class="small" role="status"></p></div>',
  );
  const words = () => $('#ask-words').value;
  $('#ask-copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(words());
      $('#ask-said').textContent = 'Copied. Paste it into a message to them.';
    } catch {
      $('#ask-words').select();
      $('#ask-said').textContent = 'Select the words and copy them.';
    }
  };
  if (navigator.share) {
    $('#ask-share').hidden = false;
    $('#ask-share').onclick = () => navigator.share({ text: words() }).catch(() => {});
  }
}
/**
 * Goes to a linked library from somewhere else in the app: to one of its copies, or to the
 * library searched for `query`.
 */
async function showLinked(linkId, recordId = '', query = '') {
  await readLibraries();
  const library = librariesHeld.get(linkId),
    record = recordId && library?.records.find((r) => r.id === recordId);
  if (!library) return navigate('libraries');
  libraryOpen = {
    id: linkId,
    part: record ? record.collectionId || 'books' : '',
    query,
    shown: 60,
  };
  if (view === 'libraries') drawLibraries();
  else navigate('libraries');
  if (record) openLinkedCopy(recordId);
}
/** Opens a copy of the library that is open, on its own page. */
async function openLinkedCopy(id) {
  const open = librariesNow().find((l) => l.id === libraryOpen.id && l.library),
    record = open?.library.records.find((r) => r.id === id),
    link = libraryLinks().find((l) => l.id === libraryOpen.id),
    dialog = $('#library-item');
  if (!record || !link) return;
  const held = photosOf(link, open.library),
    schema = linkedSchema(open.library, record),
    keys = [
      ...linkedPhotoKeys(open.library, record),
      ...(schema ? schema.fields.filter((f) => f.type === 'lines') : []).flatMap((f) =>
        photoKeysIn(record.data[f.id]),
      ),
    ],
    photoOf = (key) => held.urls.get(key) || '',
    draw = () => {
      $('#library-item-body').innerHTML = linkedCopyHtml(open.name, open.library, record, {
        mine: mineLike(open.library, record, lendable()),
        photoOf,
        by: linkedShown.by,
      });
      dialog.dataset.copy = id;
    };
  linkedShown = { name: open.name, library: open.library, record, schema, photoOf, draw, by: 1 };
  draw();
  if (!dialog.open) dialog.showModal();
  // Its photos arrive after the page is up, and are put in when they do.
  if (!keys.length || !open.library.photosSha) return;
  const before = keys.filter((k) => held.urls.get(k)).length;
  // A book has one picture; a recipe's are each their own.
  if (schema) await Promise.all(keys.map((key) => linkedPhoto(link, open.library, [key])));
  else await linkedPhoto(link, open.library, keys);
  if (
    dialog.open &&
    dialog.dataset.copy === id &&
    keys.filter((k) => held.urls.get(k)).length > before
  )
    draw();
}
/** Looks at one library again and says how it went. */
async function lookAtLibrary(id, quiet = false) {
  const link = libraryLinks().find((l) => l.id === id);
  if (!link || libraryBusy) return false;
  libraryBusy = id;
  if (view === 'libraries' && !libraryOpen.id) drawLibraries();
  try {
    await refreshLibrary(link);
    libraryTrouble.delete(id);
    if (!quiet && typeof toast === 'function') toast(link.name + ' is up to date.');
    return true;
  } catch (error) {
    libraryTrouble.set(
      id,
      error.message +
        (librariesHeld.has(id)
          ? ' Showing what was here ' +
            (whenWords(librariesHeld.get(id).lookedAt) === 'today'
              ? 'earlier today.'
              : 'on ' + whenWords(librariesHeld.get(id).lookedAt) + '.')
          : ''),
    );
    return false;
  } finally {
    libraryBusy = '';
    if (view === 'libraries') drawLibraries();
    // The wish list says which wishes a linked library has.
    else if (view === 'wishes' && typeof drawWishPage === 'function') drawWishPage();
  }
}
// When each library was last asked for by itself, so that one that cannot be reached is
// not asked for over and over.
const libraryTried = new Map();
/**
 * Looks again at every linked library that has not been looked at today: once a day, by
 * itself, when the app is opened or come back to. Nothing is said unless the Libraries page
 * is open; a library that cannot be read keeps what was here.
 */
async function lookAtStaleLibraries(now = new Date()) {
  if (
    !libraryLinks().length ||
    (typeof appLocked !== 'undefined' && appLocked) ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  )
    return 0;
  await readLibraries();
  librariesKnown = true;
  let looked = 0;
  for (const link of libraryLinks()) {
    if (!libraryStale(librariesHeld.get(link.id)?.lookedAt, now)) continue;
    if (now - (libraryTried.get(link.id) || 0) < 60 * 60 * 1000) continue;
    libraryTried.set(link.id, +now);
    if (await lookAtLibrary(link.id, true)) looked++;
  }
  return looked;
}
/** Opening the page: what is kept is shown at once, and anything not looked at lately is looked at. */
async function openLibrariesPage() {
  await readLibraries();
  if (view !== 'libraries') return;
  drawLibraries();
  for (const link of libraryLinks()) {
    const held = librariesHeld.get(link.id),
      stale = !held || Date.now() - Date.parse(held.lookedAt) > 15 * 60 * 1000;
    if (stale && (typeof navigator === 'undefined' || navigator.onLine !== false))
      await lookAtLibrary(link.id, true);
  }
}
if ($('#libraries-body') && typeof $('#libraries-body').addEventListener === 'function') {
  const body = $('#libraries-body');
  body.addEventListener('click', async (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    const d = button.dataset;
    if (d.library) {
      libraryOpen = { id: d.library, part: '', query: '', shown: 60 };
      drawLibraries();
      scrollTo(0, 0);
    } else if (d.libraryBack !== undefined) {
      libraryOpen.id = '';
      drawLibraries();
    } else if (d.part) {
      libraryOpen = { ...libraryOpen, part: d.part, query: '', shown: 60 };
      drawLibraries();
    } else if (d.libraryMore !== undefined) {
      libraryOpen.shown += 60;
      drawLibraries();
    } else if (d.linked) openLinkedCopy(d.linked);
    else if (d.look) lookAtLibrary(d.look);
    else if (button.id === 'library-add') {
      if (typeof parentOnly === 'function' && parentOnly('Linking another library')) return;
      libraryForm = { open: true, said: '' };
      drawLibraries();
      body.querySelector('[name=name]')?.focus();
    } else if (d.linkCancel !== undefined) {
      libraryForm = { open: false, said: '' };
      drawLibraries();
    } else if (d.unlink) {
      if (typeof parentOnly === 'function' && parentOnly('Unlinking a library')) return;
      const link = libraryLinks().find((l) => l.id === d.unlink);
      if (
        !link ||
        !confirm(
          'Unlink ' +
            link.name +
            '? What this device keeps of it is removed. Their library is not touched.',
        )
      )
        return;
      setDevicePref(
        'libraries',
        libraryLinks().filter((l) => l.id !== link.id),
      );
      librariesHeld.delete(link.id);
      libraryTrouble.delete(link.id);
      for (const url of libraryPhotos.get(link.id)?.urls.values() || [])
        if (url) URL.revokeObjectURL(url);
      libraryPhotos.delete(link.id);
      writeDeviceNote(libraryNote(link.id), null).catch(() => {});
      drawLibraries();
    } else if (d.newKey) {
      if (typeof parentOnly === 'function' && parentOnly('Changing a library’s key')) return;
      const row = button.closest('.library-row');
      if (row.querySelector('.library-key')) return;
      row.insertAdjacentHTML(
        'beforeend',
        '<form class="library-key" data-key-for="' +
          esc(d.newKey) +
          '" autocomplete="off"><label>New read-only key<input name="key" class="key-input" required autocapitalize="none" spellcheck="false" autocomplete="off"></label><button>Use this key</button></form>',
      );
      row.querySelector('.library-key input').focus();
    }
  });
  body.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    if (form.id === 'library-link') {
      if (typeof parentOnly === 'function' && parentOnly('Linking another library')) return;
      const name = form.elements.name.value.trim(),
        repo = form.elements.repo.value
          .trim()
          .replace(/^https:\/\/github\.com\//i, '')
          .replace(/\/+$/, ''),
        key = form.elements.key.value.trim(),
        said = body.querySelector('#library-link-said'),
        problem = linkProblem(name, repo, key, libraryLinks(), state.syncRepo || '');
      if (problem) return void (said.textContent = problem);
      const link = { id: crypto.randomUUID(), name, repo, key };
      said.textContent = 'Asking GitHub for it…';
      form.querySelector('button').disabled = true;
      try {
        // Nothing is kept unless the library could be read with this key.
        const library = await fetchLibrary(link);
        setDevicePref('libraries', [...libraryLinks(), link]);
        librariesHeld.set(link.id, library);
        await writeDeviceNote(libraryNote(link.id), library).catch(() => {});
        libraryForm = { open: false, said: '' };
        if (typeof toast === 'function')
          toast(name + ' is linked: ' + libraryCountWords(library) + '.');
        drawLibraries();
      } catch (error) {
        said.textContent = error.message;
        form.querySelector('button').disabled = false;
      }
    } else if (form.dataset.keyFor) {
      if (typeof parentOnly === 'function' && parentOnly('Changing a library’s key')) return;
      const id = form.dataset.keyFor,
        key = form.elements.key.value.trim();
      if (!key || /\s/.test(key)) return;
      setDevicePref(
        'libraries',
        libraryLinks().map((l) => (l.id === id ? { ...l, key } : l)),
      );
      libraryTrouble.delete(id);
      lookAtLibrary(id);
    }
  });
  let typing = 0;
  body.addEventListener('input', (e) => {
    if (e.target.id !== 'library-query') return;
    libraryOpen.query = e.target.value;
    libraryOpen.shown = 60;
    clearTimeout(typing);
    typing = setTimeout(() => {
      drawLibraries();
      const box = $('#library-query');
      if (box) {
        box.focus();
        box.setSelectionRange(box.value.length, box.value.length);
      }
    }, 180);
  });
  // Once a day each linked library is looked at again without being asked: a little after
  // the app opens, and when it is come back to.
  setTimeout(() => lookAtStaleLibraries().catch(() => {}), 6000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) lookAtStaleLibraries().catch(() => {});
  });
  const dialog = $('#library-item');
  const shut = dialog.querySelector('.close');
  if (shut) shut.onclick = () => dialog.close();
  dialog.addEventListener('click', (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    if (button.dataset.mine) {
      dialog.close();
      detail(button.dataset.mine);
    } else if (button.dataset.ask !== undefined && linkedShown)
      openBorrowAsk(
        linkedTitle(linkedShown.library, linkedShown.record),
        linkedShown.schema ? '' : linkedShown.record.data.Author,
        linkedShown.name,
        !!linkedShown.record.onLoan,
      );
    else if (button.dataset.scale && linkedShown) {
      // A recipe of theirs made for more or fewer, on this device only (cooking.js).
      linkedShown.by = Number(button.dataset.scale) || 1;
      const top = dialog.scrollTop;
      linkedShown.draw();
      dialog.scrollTop = top;
    } else if (button.dataset.cook !== undefined && linkedShown?.schema)
      openCook({ id: linkedShown.record.id, data: linkedShown.record.data }, linkedShown.schema, {
        photoOf: linkedShown.photoOf,
        by: linkedShown.by,
        title: linkedTitle(linkedShown.library, linkedShown.record),
      });
    else if (button.dataset.tick !== undefined)
      // Ticking off an ingredient is for this time at the stove: nothing is saved.
      button.setAttribute('aria-pressed', button.getAttribute('aria-pressed') !== 'true');
  });
}

// ---- In Bookstore mode ---------------------------------------------------------------------
let elsewhereAsked = false;
/** A line for the Bookstore's answer: which linked libraries have the book, if any does. */
function elsewhereLine(isbn, title, author) {
  if (!libraryLinks().length) return '';
  if (!elsewhereAsked) {
    elsewhereAsked = true;
    // What is kept of them is read once; the answer is drawn again when it is here.
    readLibraries().then(() => {
      if (view === 'store' && typeof drawVerdict === 'function') drawVerdict();
    });
  }
  return elsewhereWords(librariesNow(), isbn, title, author);
}
