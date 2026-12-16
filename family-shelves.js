'use strict';
function shelfAddress(place) {
  const url = new URL(
    location.protocol === 'file:'
      ? 'https://gtank596.github.io/anderson-home-library/'
      : location.href,
  );
  url.search = '';
  url.hash = 'shelf=' + encodeURIComponent(place);
  return url.href;
}
function shelfLabel(place) {
  const url = shelfAddress(place),
    qr = new ShelfQRCode(0, 0);
  qr.addData(url);
  qr.make();
  const size = qr.getModuleCount(),
    path = [];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      if (qr.isDark(y, x)) path.push('M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z');
  return (
    '<a class="shelf-label" href="' +
    esc(url) +
    '"><svg aria-hidden="true" viewBox="0 0 ' +
    (size + 8) +
    ' ' +
    (size + 8) +
    '" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path fill="black" d="' +
    path.join('') +
    '"/></svg><strong>' +
    esc(place) +
    '</strong></a>'
  );
}
/** Every shelf and cabinet there is: where copies are kept, and the cubbies of the bookcases. */
function labelPlaces() {
  return [...new Set([...lendable().map(homeShelf), ...bookcasePlaces().keys()])]
    .filter((p) => !['Location unrecorded', 'Shelf unrecorded'].includes(p))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}
/** Offers labels to print, with some already chosen: one place, or a list of them. */
function printShelfLabels(initial, places = labelPlaces()) {
  const chosen = new Set([initial || []].flat());
  openWorkbench(
    'Shelf and cabinet labels',
    '<div id="label-select" class="stack-choices">' +
      places
        .map(
          (p) =>
            '<label><input type="checkbox" value="' +
            esc(p) +
            '" ' +
            (chosen.has(p) ? 'checked' : '') +
            '> ' +
            esc(p) +
            '</label>',
        )
        .join('') +
      '</div><button id="labels-print">Print selected labels</button><div id="label-sheet"></div><p role="status" id="label-status"></p>',
  );
  const selected = $('#label-select'),
    sheet = $('#label-sheet'),
    print = $('#labels-print');
  function draw() {
    const names = [...selected.querySelectorAll(':checked')].map((c) => c.value);
    try {
      sheet.innerHTML = names.map(shelfLabel).join('');
      print.disabled = !names.length;
      $('#label-status').textContent = names.length ? '' : 'Select a shelf or cabinet.';
    } catch {
      sheet.replaceChildren();
      print.disabled = true;
      $('#label-status').textContent = 'A location name is too long for its QR label.';
    }
  }
  selected.onchange = draw;
  print.onclick = () => window.print();
  draw();
}
/**
 * Opens the place a printed label stands for, ready to be checked: a cubby in its
 * bookcase, or any other place in the shelf inventory.
 */
function shelfRoute() {
  if (appLocked || !location.hash.startsWith('#shelf=')) return;
  let place;
  try {
    place = decodeURIComponent(location.hash.slice(7));
  } catch {
    return;
  }
  // The label has been read: going back does not open it again, and scanning it does.
  history.replaceState(null, '', addressOf(view));
  if (!bookcasePlaces().has(place) && !lendable().some((r) => homeShelf(r) === place)) {
    openWorkbench(
      place || 'Shelf inventory',
      '<p>This location has no copies in the catalog on this device.</p>',
    );
    return;
  }
  shelfInventory(place);
}
// navigation.js calls it once everything has loaded, for a label that opened the app.
window.addEventListener('hashchange', shelfRoute);

function familyTimeline() {
  openWorkbench(
    'Family activity timeline',
    '<label>Month<input type="month" id="timeline-month"></label><label>Who joined?<input type="search" id="timeline-person" placeholder="Family member"></label><ul id="timeline-list"></ul>',
  );
  const month = $('#timeline-month'),
    person = $('#timeline-person'),
    list = $('#timeline-list'),
    records = new Map(state.records.map((r) => [r.id, r]));
  function draw() {
    const events = state.history
      .filter(
        (h) =>
          h.action === 'family activity' &&
          h.date.startsWith(month.value) &&
          norm(h.people).includes(norm(person.value.trim())),
      )
      .sort((a, b) => b.date.localeCompare(a.date) || String(b.at).localeCompare(String(a.at)));
    list.innerHTML =
      events
        .map((h) => {
          const r = records.get(h.id),
            verb =
              r?.collectionId === 'set-puzzles'
                ? 'Finished puzzle'
                : r?.collectionId === 'set-movies'
                  ? 'Watched movie'
                  : 'Activity';
          return (
            '<li><time>' +
            esc(h.date) +
            '</time> · ' +
            verb +
            '<h3>' +
            (r
              ? '<button class="copy-link" data-open-copy="' +
                esc(h.id) +
                '">' +
                esc(r.data.Title) +
                '</button>'
              : 'Catalog item') +
            '</h3><p>' +
            esc(h.people) +
            '</p><p>' +
            esc(h.note) +
            '</p>' +
            (photoUrls.has(h.photo)
              ? '<img class="item-photo" src="' +
                photoUrls.get(h.photo) +
                '" alt="Family activity photo">'
              : '') +
            '</li>'
          );
        })
        .join('') ||
      '<li>No activities match. Log a watch or completion from an item’s details.</li>';
  }
  list.onclick = (e) => {
    const id = e.target.closest('[data-open-copy]')?.dataset.openCopy;
    if (id) {
      workDialog.close();
      detail(id);
    }
  };
  month.oninput = person.oninput = draw;
  draw();
  photoReady.then(() => {
    if (list.isConnected) draw();
  });
}
$('#family-timeline').onclick = familyTimeline;

function puzzleIssues(copy) {
  const found = new Set(
    state.history.filter((h) => h.id === copy.id && h.action === 'found piece').map((h) => h.issue),
  );
  return state.history
    .filter((h) => h.id === copy.id && h.action === 'missing piece')
    .map((h) => ({ ...h, found: found.has(h.issue) }));
}
function puzzleCondition(copy) {
  if (copy.collectionId !== 'set-puzzles') return;
  const issues = puzzleIssues(copy),
    count = issues.filter((h) => !h.found).length;
  $('#loan-controls').insertAdjacentHTML(
    'beforebegin',
    '<details id="puzzle-condition" ' +
      (count ? 'open' : '') +
      '><summary>Piece tracker · ' +
      count +
      ' missing</summary><ul>' +
      issues
        .map(
          (h) =>
            '<li>' +
            esc(h.note) +
            ' · ' +
            esc(String(h.at).slice(0, 10)) +
            (h.photo && photoUrls.has(h.photo)
              ? '<img class="item-photo" src="' +
                photoUrls.get(h.photo) +
                '" alt="Missing piece location">'
              : '') +
            (h.found
              ? ' · Found'
              : ' <button data-piece="' + esc(h.issue) + '">Mark found</button>') +
            '</li>',
        )
        .join('') +
      '</ul><form id="piece-form"><label>Missing piece location<input name="note" placeholder="Blue edge, upper left" required maxlength="500"></label><label>Photo of the gap<input type="file" name="image" accept="image/*"></label><button>Record missing piece</button><p role="status"></p></form></details>',
  );
  const form = $('#piece-form');
  function finish(next) {
    if (commit(next)) {
      render();
      detail(copy.id);
      $('#puzzle-condition').open = true;
    }
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    const note = form.elements.note.value.trim(),
      button = form.querySelector('button');
    if (!note || button.disabled) return;
    button.disabled = true;
    try {
      const file = form.elements.image.files[0],
        photo = file ? await saveItemPhoto(file) : '';
      const next = structuredClone(state);
      next.history.push({
        id: copy.id,
        action: 'missing piece',
        at: new Date().toISOString(),
        issue: crypto.randomUUID(),
        note,
        photo,
      });
      next.records.find((r) => r.id === copy.id).data.condition = 'Missing pieces';
      finish(next);
    } catch (error) {
      form.querySelector('p').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
  $('#puzzle-condition ul').onclick = (e) => {
    const issue = e.target.closest('[data-piece]')?.dataset.piece;
    if (!issue || !puzzleIssues(copy).some((h) => h.issue === issue && !h.found)) return;
    const next = structuredClone(state);
    next.history.push({ id: copy.id, action: 'found piece', at: new Date().toISOString(), issue });
    if (count === 1 && !copy.data.missing && copy.data.condition === 'Missing pieces')
      next.records.find((r) => r.id === copy.id).data.condition = 'Unchecked';
    finish(next);
  };
}
function puzzleWarning(r) {
  if (r.collectionId !== 'set-puzzles') return '';
  const notes = puzzleIssues(r)
    .filter((h) => !h.found)
    .map((h) => h.note);
  if (r.data.missing) notes.push(r.data.missing);
  return notes.length ? '<p>Missing pieces · ' + esc(notes.join(' / ')) + '</p>' : '';
}

function shopMatches(schema, code, title, owned) {
  const words = bookstoreWords(title),
    similar = (str) => {
      const other = bookstoreWords(str);
      return (
        words.length &&
        other.length &&
        (words.every((w) => other.includes(w)) || other.every((w) => words.includes(w)))
      );
    };
  const related = owned.length
    ? []
    : lendable().filter(
        (r) =>
          r.collectionId === schema.id &&
          !owned.some((x) => x.id === r.id) &&
          similar(r.data.Title),
      );
  const wishes = (state.wishes || []).filter(
    (w) =>
      !w.found &&
      w.collectionId === schema.id &&
      ((w.barcode && retailCode(w.barcode) === code) || similar(w.title)),
  );
  return (
    '<section class="shop-check"><h3>' +
    (owned.length
      ? 'Own ' + owned.length + ' ' + (owned.length === 1 ? 'copy' : 'copies')
      : wishes.length
        ? 'On your wish list'
        : !code && !related.length
          ? 'No match in your library'
          : code
            ? 'No barcode match in your library'
            : 'Check possible title matches') +
    '</h3>' +
    (wishes.length ? '<p>Wish list · ' + wishes.map((w) => esc(w.title)).join(', ') + '</p>' : '') +
    (related.length
      ? '<h4>Possible title matches</h4>' +
        related
          .map(
            (r) =>
              '<button data-retail-copy="' + esc(r.id) + '">' + esc(copyCaption(r)) + '</button>',
          )
          .join('')
      : '') +
    (!wishes.length && !owned.length && title
      ? '<button id="shopping-wish">Add to wish list</button>'
      : '') +
    '</section>'
  );
}
