'use strict';
// The search, on the home page and behind the button in the header.
//
// It finds everything the library knows by name, not only copies: series, the family's
// lists, saved shelves, bookcases and their cubbies, wishes, readers, and the app's own
// pages. What it finds is shown in groups, and each row goes straight to its place:
// "P08" opens that cubby in its bookcase, a list opens on the Bookmarks page.
//
// A slip of the finger is forgiven (see near() and nameMatches() in app.js). Opened with
// nothing typed, the search shows what this device last searched for and the copies it
// last opened. Those are kept on this device only, and one press forgets them.

// What each page can be found by, besides its own title.
const pageWords = {
  catalog: 'collection books films games puzzles browse everything',
  pretty: 'bookcase shelves cubby cubbies shelf map',
  store: 'shop scan barcode isbn buy',
  reading: 'readers what to read next tonight',
  loans: 'loans lend lent borrowed borrower due back',
  activity: 'changes history who moved added',
  bookmarks: 'lists bookmarked',
  series: 'volumes sets',
  review: 'insights charts all time statistics goal',
  tidy: 'doubles duplicates merge misplaced unscanned unfinished shelves missing details tidy finish',
  wishes: 'wishes gift gifts want',
  explore: 'more pages',
  join: 'phone tablet qr code another device set up',
  settings: 'options preferences',
  profile: 'theme look colour color face reading goal home page bottom bar device name text size',
  history: 'archived removed deleted corrections',
  backup: 'backup restore csv export spreadsheet sync github download',
};

// ---- What this device last looked for ------------------------------------------------------
const recentSearches = () =>
  (devicePref('recentSearches') || []).filter((s) => typeof s === 'string');
const recentCopies = () => (devicePref('recentCopies') || []).filter((s) => typeof s === 'string');
/** Remembers a search on this device: the latest first, six at most, each once. */
function noteSearch(text) {
  const typed = String(text || '').trim();
  if (typed.length < 2) return;
  setDevicePref(
    'recentSearches',
    [typed, ...recentSearches().filter((s) => norm(s) !== norm(typed))].slice(0, 6),
  );
}
/** Remembers that a copy's page was opened on this device. */
function noteOpened(id) {
  const old = recentCopies();
  if (old[0] !== id)
    setDevicePref('recentCopies', [id, ...old.filter((x) => x !== id)].slice(0, 6));
}
function forgetRecents() {
  setDevicePref('recentSearches', []);
  setDevicePref('recentCopies', []);
}

// ---- Finding ------------------------------------------------------------------------------
/** A copy as a row of the results. */
function copyRow(r) {
  return {
    go: 'copy',
    value: r.id,
    title: r.data.Title || 'Untitled',
    detail: [
      r.collectionId ? catalogSchema(r.collectionId)?.name : r.data.Author,
      r.loan ? 'Out on loan' : homeShelf(r),
    ]
      .filter(Boolean)
      .join(' · '),
  };
}
/**
 * Everything a few typed words find, in groups:
 * [{ title, rows: [{ go, value, area, title, detail, exact, reader }], more }].
 * `go` says what kind of thing a row is and `value` which one; `more` is how many copies
 * matched when there are more than the six shown. A group holding something whose name
 * is exactly what was typed comes first.
 */
function findEverything(text) {
  const typed = norm(text).trim();
  if (typed.length < 2) return [];
  const everything = lendable(),
    books = everything.filter((r) => !r.collectionId),
    is = (name) => norm(name).trim() === typed,
    // Exactly what was typed first, then what starts with it, then by name.
    ranked = (rows) =>
      rows.sort(
        (a, b) =>
          Number(!!b.exact) - Number(!!a.exact) ||
          Number(norm(b.title).startsWith(typed)) - Number(norm(a.title).startsWith(typed)) ||
          a.title.localeCompare(b.title, undefined, { numeric: true }),
      ),
    groups = [];
  const add = (title, rows, most, more = 0) => {
    if (rows.length) groups.push({ title, rows: rows.slice(0, most), more });
  };

  const copies = homeMatches(everything, text, Infinity);
  add('Copies', copies.map(copyRow), 6, copies.length > 6 ? copies.length : 0);

  add(
    'Series',
    ranked(
      [...new Set(books.map((r) => r.data.Series).filter(Boolean))]
        .filter((name) => nameMatches(name, typed))
        .map((name) => ({ go: 'series', value: name, title: name, exact: is(name) })),
    ),
    3,
  );
  // How complete each series is, worked out only for the few that are shown.
  for (const row of groups.at(-1)?.title === 'Series' ? groups.at(-1).rows : [])
    row.detail =
      seriesWords(seriesShelf(books.filter((r) => r.data.Series === row.value))[0]) || 'Series';

  add(
    'Lists',
    ranked(
      savedLists()
        .filter((l) => nameMatches(l.name, typed))
        .map((l) => {
          const n = listCopies(l.id, everything).length;
          return {
            go: 'list',
            value: l.id,
            title: l.name,
            detail: 'List · ' + n + (n === 1 ? ' copy' : ' copies'),
            exact: is(l.name),
          };
        }),
    ),
    3,
  );

  add(
    'Saved shelves',
    ranked(
      savedShelves()
        .filter((s) => nameMatches(s.name, typed))
        .map((s) => ({
          go: 'shelf',
          value: s.id,
          title: s.name,
          detail: 'A shelf that fills itself',
          exact: is(s.name),
        })),
    ),
    3,
  );

  const places = [];
  for (const area of shelfAreas(books)) {
    const inArea = books.filter((r) => r.data['Shelf Area'] === area);
    const counted = (n) => n + (n === 1 ? ' book' : ' books');
    if (nameMatches(area, typed))
      places.push({
        go: 'area',
        value: area,
        area,
        title: area,
        detail: 'Bookcase · ' + counted(inArea.length),
        exact: is(area),
      });
    for (const code of bookcaseLayout(books, undefined, area).cells.filter(Boolean))
      if (norm(code).startsWith(typed))
        places.push({
          go: 'cubby',
          value: code,
          area,
          title: code,
          detail:
            'Cubby in ' +
            area +
            ' · ' +
            counted(inArea.filter((r) => r.data['Shelf Code'] === code).length),
          exact: is(code),
        });
  }
  add('Bookcases', ranked(places), 4);

  add(
    'Wish list',
    ranked(
      (state.wishes || [])
        .filter((w) => !w.found && nameMatches(w.title + ' ' + (w.author || ''), typed))
        .map((w) => ({
          go: 'wish',
          value: w.id,
          title: w.title,
          detail: ['A wish', w.wanter ? 'for ' + w.wanter : '', w.author]
            .filter(Boolean)
            .join(' · '),
          exact: is(w.title),
        })),
    ),
    3,
  );

  // What linked libraries have, each under its own name: in another house (libraries.js).
  if (typeof findLinked === 'function' && librariesAtHand(drawSearchAgain))
    for (const group of findLinked(text, librariesNow())) groups.push(group);

  add(
    'Readers',
    ranked(
      knownReaders()
        .filter((name) => nameMatches(name, typed))
        .map((name) => {
          const key = readerKey(name);
          let reading = 0,
            finished = 0;
          for (const r of everything)
            for (const n of r.readers || [])
              if (readerKey(n.name) === key) {
                if (n.status === 'Reading') reading++;
                else if (n.status === 'Finished') finished++;
              }
          return {
            go: 'reader',
            value: name,
            reader: name,
            title: name,
            detail:
              [reading ? reading + ' on the go' : '', finished ? finished + ' finished' : '']
                .filter(Boolean)
                .join(' · ') || 'Reader',
            exact: is(name),
          };
        }),
    ),
    3,
  );

  add(
    'Pages',
    ranked(
      Object.keys(screens)
        .filter((p) => p !== 'home' && nameMatches(screens[p] + ' ' + (pageWords[p] || ''), typed))
        .map((p) => ({
          go: 'page',
          value: p,
          title: screens[p],
          detail: settingsPages.includes(p) ? 'Page · under Settings' : 'Page',
          exact: is(screens[p]),
        })),
    ),
    3,
  );

  const exact = (g) => Number(g.rows.some((r) => r.exact));
  return groups.sort((a, b) => exact(b) - exact(a));
}

/** Draws what the search found again, wherever it is open: something it looks into has arrived. */
function drawSearchAgain() {
  if ($('#search-dialog').open) drawHomeMatches($('#quick-query'), $('#quick-results'));
  else if (view === 'home') drawHomeMatches();
}

// ---- Going where a row leads -----------------------------------------------------------------
function goFind(go, value, area) {
  switch (go) {
    case 'linked':
      return showLinked(area, value);
    case 'library':
      return showLinked(value, '', area);
    case 'copy':
      return detail(value);
    case 'series':
      return openSeries(value);
    case 'list':
      listView = value;
      return navigate('bookmarks');
    case 'shelf':
      // A shelf narrows the books, whichever collection was open last.
      navigate('catalog');
      if (selectedSet !== 'books') chooseCollection('books');
      return openShelf(value);
    case 'area':
      return showCubby(area, '');
    case 'cubby':
      return showCubby(area, value);
    case 'wish': {
      wishFor = '';
      navigate('wishes');
      // The wish itself is pointed out for a few seconds.
      const card = [...$('#wish-groups').querySelectorAll('[data-edit]')]
        .find((b) => b.dataset.edit === value)
        ?.closest('article');
      if (card) {
        card.scrollIntoView({ block: 'center' });
        card.classList.add('just-changed');
        setTimeout(() => card.classList.remove('just-changed'), 6000);
      }
      return;
    }
    case 'reader':
      $('#reader-name').value = value;
      navigate('reading');
      return drawProfile();
    case 'page':
      return navigate(value);
  }
}

// ---- Drawing ---------------------------------------------------------------------------------
function findRow(row) {
  return (
    '<li><button type="button" data-go="' +
    esc(row.go) +
    '" data-value="' +
    esc(row.value) +
    '"' +
    (row.area ? ' data-area="' + esc(row.area) + '"' : '') +
    (row.go === 'linked' || row.go === 'library' ? ' class="find-elsewhere"' : '') +
    '>' +
    (row.reader && typeof faceHtml === 'function' ? faceHtml(row.reader) + ' ' : '') +
    '<strong>' +
    esc(row.title) +
    '</strong><small>' +
    esc(row.detail) +
    '</small></button></li>'
  );
}
/** What the search shows before anything is typed: where this device left off. */
function recentsMarkup() {
  const searches = recentSearches(),
    byId = new Map(lendable().map((r) => [r.id, r])),
    opened = recentCopies()
      .map((id) => byId.get(id))
      .filter(Boolean);
  if (!searches.length && !opened.length) return '';
  return (
    (searches.length
      ? '<li class="find-heading">Recent searches</li>' +
        searches
          .map(
            (s) =>
              '<li><button type="button" data-again="' +
              esc(s) +
              '"><strong>' +
              esc(s) +
              '</strong></button></li>',
          )
          .join('')
      : '') +
    (opened.length
      ? '<li class="find-heading">Lately opened</li>' +
        opened.map((r) => findRow(copyRow(r))).join('')
      : '') +
    '<li class="find-note">Kept on this device only. <button type="button" data-forget>Forget them</button></li>'
  );
}
function drawHomeMatches(input = $('#home-query'), box = $('#home-results')) {
  const text = input.value;
  if (text.trim().length < 2) {
    // Only the search opened from the header starts with the recent ones.
    const recents = box.id === 'quick-results' ? recentsMarkup() : '';
    box.hidden = !recents;
    box.innerHTML = recents;
    return;
  }
  const groups = findEverything(text),
    onlyCopies = groups.length === 1 && groups[0].title === 'Copies';
  box.hidden = false;
  box.innerHTML =
    groups
      .map(
        (g) =>
          (onlyCopies ? '' : '<li class="find-heading">' + esc(g.title) + '</li>') +
          g.rows.map(findRow).join('') +
          (g.more
            ? '<li><button type="button" data-all>See all ' + g.more + ' matches</button></li>'
            : ''),
      )
      .join('') || '<li class="home-none">Nothing in the library matches that.</li>';
}
/**
 * Enter in the search box. Something named exactly that, or the only kind of thing
 * found, is opened; otherwise the collection is shown narrowed to the words.
 */
function submitFind(text) {
  if (text.trim().length < 2) return;
  noteSearch(text);
  const groups = findEverything(text),
    top = groups[0]?.rows[0];
  if (top && (top.exact || !groups.some((g) => g.title === 'Copies')))
    return goFind(top.go, top.value, top.area);
  searchEverything(text);
}
/** A press on a row of the results. `close` shuts whatever the results are shown in. */
function findClick(e, input, box, close) {
  const button = e.target.closest('button');
  if (!button) return;
  const d = button.dataset,
    text = input.value;
  if (d.again !== undefined) {
    input.value = d.again;
    drawHomeMatches(input, box);
    return input.focus();
  }
  if (button.hasAttribute('data-forget')) {
    forgetRecents();
    return drawHomeMatches(input, box);
  }
  noteSearch(text);
  if (close) close();
  if (button.hasAttribute('data-all')) searchEverything(text);
  else goFind(d.go, d.value, d.area);
}

// ---- The box on the home page ------------------------------------------------------------------
$('#home-query').oninput = () => drawHomeMatches();
$('#home-search').onsubmit = (e) => {
  e.preventDefault();
  submitFind($('#home-query').value);
};
$('#home-results').onclick = (e) => findClick(e, $('#home-query'), $('#home-results'));

// ---- Search from every page ------------------------------------------------------------------
// The button in the header, or the / key, opens the same search the home page has.
function openQuickSearch() {
  const dialog = $('#search-dialog');
  if (appLocked || dialog.open || document.querySelector('dialog[open]')) return;
  $('#quick-query').value = '';
  drawHomeMatches($('#quick-query'), $('#quick-results'));
  dialog.showModal();
  $('#quick-query').focus();
}
$('#open-search').onclick = openQuickSearch;
$('#quick-query').oninput = () => drawHomeMatches($('#quick-query'), $('#quick-results'));
$('#quick-search').onsubmit = (e) => {
  e.preventDefault();
  const text = $('#quick-query').value;
  if (text.trim().length < 2) return;
  $('#search-dialog').close();
  submitFind(text);
};
$('#quick-results').onclick = (e) =>
  findClick(e, $('#quick-query'), $('#quick-results'), () => $('#search-dialog').close());
document.addEventListener('keydown', (e) => {
  // Not while something is being typed, and not with a modifier held.
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]'))
    return;
  e.preventDefault();
  openQuickSearch();
});
