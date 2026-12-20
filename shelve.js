'use strict';
// Shelving by scanning: stand at a shelf, take a book, show its barcode to the camera, put
// it back, take the next. Each scan finds the copy the family already owns and records that
// it lives here, with its ISBN, so that the next time it is known at once. When the shelf
// is done, what should have been there and was not scanned is shown, the shelf check is
// saved, and the next shelf begins.
//
// A book is known by its ISBN when that is recorded. Otherwise Open Library is asked what
// the ISBN is, and the title and author are looked for among the family's books. Where two
// copies could be meant, the reader is asked; nothing is added without asking.

// ---- Which of our books is it ---------------------------------------------------------------
/**
 * A title as its words, without a leading article, "A Novel", or brackets at its end, and
 * with a volume as its number alone.
 */
function titleWords(title) {
  const whole = String(title || ''),
    plain = whole
      .replace(/\s*[([][^)\]]*[)\]]\s*$/, '')
      .replace(/\s*[:,–—-]\s*an? (novel|memoir|thriller|mystery|romance)\b.*$/i, ''),
    all = bookstoreWords(plain.trim() ? plain : whole),
    // "Vol. 7", "Volume 07" and a bare "7" are the same volume: the number is what counts.
    words = all
      .filter((w, i) => !(/^(vol|vols|volume|volumes)$/.test(w) && /^\d+$/.test(all[i + 1] || '')))
      .map((w) => (/^\d+$/.test(w) ? String(Number(w)) : w));
  return words.length > 1 && /^(the|a|an)$/.test(words[0]) ? words.slice(1) : words;
}
/** Whether a run of words stands, in order, somewhere in another. */
const runsIn = (few, many) =>
  few.length <= many.length && many.some((_, at) => few.every((word, i) => word === many[at + i]));
/**
 * How alike a title looked up and one of ours are: 3 the same, 2 one within the other (a
 * subtitle, a series name, "Part One"), 1 the same words with a slip in them, 0 not alike.
 */
function titleLikeness(found, own) {
  const a = titleWords(found),
    b = titleWords(own);
  if (!a.length || !b.length) return 0;
  if (a.join(' ') === b.join(' ')) return 3;
  const [few, many] = a.length <= b.length ? [a, b] : [b, a];
  if (runsIn(few, many)) return 2;
  return few.length > 1 && wordMatch(few.join(' '), many.join(' ')) ? 1 : 0;
}
/** Whether two authors could be the same: true, false, or null when one is not recorded. */
function sameAuthor(found, own) {
  const names = (text) =>
    bookstoreWords(text).filter((w) => w.length > 2 && !/^(and|the|jr|editor)$/.test(w));
  const a = names(found),
    b = names(own);
  if (!a.length || !b.length) return null;
  return a.some((x) => b.some((y) => x === y || (x.length >= 5 && near(x, y))));
}
/** "Paperback" or "Hardcover" from what Open Library calls it, or ''. */
const bindingOf = (text) =>
  /hard|cloth|library binding/i.test(text || '')
    ? 'Hardcover'
    : /paper|soft|mass market/i.test(text || '')
      ? 'Paperback'
      : '';
/**
 * Which copy a scanned book is. `found` is what the ISBN was looked up as ({ title, author,
 * binding }) or null, `here` the shelf ({ area, code }) and `seen` the copies already
 * scanned on it. The answer is { is, copies }:
 *   'sure'   this copy, and no other could be meant
 *   'ask'    one of these copies
 *   'again'  a copy already scanned; `copies` are others of the same title it might be
 *   'none'   nothing we own
 */
function shelveMatch(books, isbn, found, here, seen) {
  const atHome = (r) => r.data['Shelf Code'] === here.code && r.data['Shelf Area'] === here.area,
    fresh = (r) => !seen.has(r.id),
    // Copies nothing tells apart: either will do.
    alike = (list) =>
      new Set(
        list.map((r) =>
          JSON.stringify([titleWords(r.data.Title), r.data.Format, r.data['Edition / Cover']]),
        ),
      ).size === 1;
  const known = books.filter((r) => canonicalISBN(r.data.ISBN) === isbn);
  if (known.some(fresh)) {
    const left = known.filter(fresh),
      home = left.filter(atHome);
    if (home.length) return { is: 'sure', copies: [home[0]] };
    return { is: left.length === 1 || alike(left) ? 'sure' : 'ask', copies: left.slice(0, 6) };
  }
  // A copy with another ISBN is another edition, and not this one.
  const open = books.filter((r) => !canonicalISBN(r.data.ISBN));
  const title = found?.title || known[0]?.data.Title || '',
    author = found?.author || known[0]?.data.Author || '';
  if (!title) return { is: 'none', copies: [] };
  const scored = open
    .map((r) => {
      const like = titleLikeness(title, r.data.Title),
        agrees = sameAuthor(author, r.data.Author),
        short = Math.min(titleWords(title).length, titleWords(r.data.Title).length) < 2;
      // Another author's book of the same name, or one word in common, is not a match.
      if (!like || agrees === false || (like < 3 && short && !agrees)) return null;
      return { r, like, strong: like === 3 || (like === 2 && agrees) };
    })
    .filter(Boolean);
  const exact = scored.filter((s) => s.like === 3),
    best = Math.max(0, ...scored.map((s) => s.like)),
    // Where we have that very title, the ones that only resemble it are not meant.
    pool = exact.length ? exact : scored.filter((s) => s.like === best || s.strong);
  let left = pool.filter((s) => fresh(s.r));
  // Already scanned here: the same book again, or its twin.
  if (known.length)
    return { is: 'again', copies: left.filter((s) => s.like === 3).map((s) => s.r) };
  if (!left.length) {
    if (pool.length) return { is: 'again', copies: [] };
    // We may have it with another ISBN: another edition, or a number recorded wrongly.
    const others = books.filter(
      (r) =>
        canonicalISBN(r.data.ISBN) &&
        fresh(r) &&
        titleLikeness(title, r.data.Title) === 3 &&
        sameAuthor(author, r.data.Author) !== false,
    );
    return { is: others.length ? 'ask' : 'none', copies: others.slice(0, 6) };
  }
  // The binding settles it between a paperback and a hardcover, when it is known.
  const binding = bindingOf(found?.binding),
    fits = binding ? left.filter((s) => s.r.data.Format === binding) : [];
  if (left.length > 1 && fits.length) left = fits;
  const home = left.filter((s) => atHome(s.r)),
    copies = (list) => list.map((s) => s.r);
  if (home.length && (exact.length || left.length === 1) && alike(copies(home)))
    return { is: 'sure', copies: [home[0].r] };
  if (exact.length && left.length === 1) return { is: 'sure', copies: [left[0].r] };
  return {
    is: 'ask',
    copies: copies(left)
      .sort((a, b) => Number(atHome(b)) - Number(atHome(a)))
      .slice(0, 6),
  };
}

// ---- Recording it -----------------------------------------------------------------------------
/**
 * Records that a copy lives on a shelf, and its ISBN if it had none. Returns what that
 * changed, { id, from, moved, before, entry }, which takeBack() undoes; null when it
 * could not be saved. The ISBN has no line of its own in the history: the shelf check does.
 */
function shelveCopy(id, isbn, area, code) {
  const next = structuredClone(state),
    copy = next.records.find((r) => r.id === id);
  if (!copy || copy.collectionId) return null;
  const before = structuredClone(copy.data),
    from = homeShelf(copy),
    moved = copy.data['Shelf Area'] !== area || copy.data['Shelf Code'] !== code;
  let entry = null;
  if (moved) {
    copy.data['Shelf Area'] = area;
    copy.data['Shelf Code'] = code;
    entry = {
      id,
      action: 'move shelf',
      at: new Date().toISOString(),
      before: from,
      after: homeShelf(copy),
    };
    next.history.push(entry);
  }
  const news = isbn && !canonicalISBN(copy.data.ISBN);
  if (news) copy.data.ISBN = isbn;
  if ((moved || news) && !commit(next)) return null;
  return { id, from, moved, before, entry: moved ? state.history.at(-1) : null };
}
/** A book the family did not have, added to a shelf. */
function shelveNew(data, area, code) {
  const next = structuredClone(state),
    copy = {
      id: 'copy-' + crypto.randomUUID(),
      data: {
        ...Object.fromEntries(fields.map((f) => [f, null])),
        ...data,
        'Shelf Area': area,
        'Shelf Code': code,
      },
      deleted: false,
    };
  next.records.push(copy);
  next.history.push({
    id: copy.id,
    at: new Date().toISOString(),
    action: 'add',
    before: null,
    after: structuredClone(copy.data),
  });
  return commit(next)
    ? {
        id: copy.id,
        from: '',
        moved: false,
        added: true,
        before: null,
        entry: state.history.at(-1),
      }
    : null;
}
/** Puts back what one scan changed, as though it had not been made. */
function takeBack({ id, before, entry, added }) {
  const next = structuredClone(state);
  if (added) next.records = next.records.filter((r) => r.id !== id);
  else next.records.find((r) => r.id === id).data = structuredClone(before);
  if (entry) {
    const same = JSON.stringify(entry),
      at = next.history.findLastIndex((h) => JSON.stringify(h) === same);
    if (at >= 0) next.history.splice(at, 1);
  }
  return commit(next);
}
/** Sends copies to Misplaced, where they wait to turn up. */
function misplace(ids) {
  const next = structuredClone(state),
    at = new Date().toISOString(),
    wanted = new Set(ids);
  for (const copy of next.records) {
    if (!wanted.has(copy.id)) continue;
    const before = homeShelf(copy);
    copy.data['Shelf Area'] = 'Misplaced';
    copy.data['Shelf Code'] = null;
    next.history.push({ id: copy.id, action: 'move shelf', at, before, after: homeShelf(copy) });
  }
  return commit(next);
}
/**
 * The copies their shelf's latest check did not find, and that have not turned up since,
 * with any still listed on a shelf that does not exist.
 */
function notFoundYet(records, history, area) {
  const { cells, strays } = bookcaseLayout(records, undefined, area);
  return cells.filter(Boolean).flatMap((code) => {
    if (strays.includes(code)) return cubbyCopies(records, area, code).filter((r) => !r.loan);
    const missing = new Set(lastCheck(history, cubbyPlace(area, code))?.missing || []);
    return cubbyCopies(records, area, code).filter((r) => missing.has(r.id) && !r.loan);
  });
}

// ---- The shelf in hand --------------------------------------------------------------------------
// { area, code, seen, moved, added, queue, busy, ask, last, camera, recent }, or null.
let shelving = null,
  shelveStage = '',
  // After a shelf is done, sharing may go on while the next is being scanned.
  shelveShareUntil = 0,
  shelveSound = null;
/** Whether the family's sync should wait: a shelf is shared once, when it is done. */
const shelveHoldsSync = () => shelveStage === 'scan' && Date.now() > shelveShareUntil;
const shelvePlace = () => cubbyPlace(shelving.area, shelving.code);
const shelveExpected = () => cubbyCopies(active(), shelving.area, shelving.code);
const shelveLeft = () => shelveExpected().filter((r) => !shelving.seen.has(r.id) && !r.loan);

/** Opens the scanning screen, on a shelf, or to choose one. */
function openShelving(area = '', code = '') {
  if ($('#detail').open) $('#detail').close();
  // Made while the press that opened the screen still counts, or it may make no sound.
  try {
    shelveSound ||= new AudioContext();
    shelveSound.resume();
  } catch {}
  if (!$('#shelve').open) $('#shelve').showModal();
  navigator.wakeLock?.request('screen').catch(() => {});
  if (code) startShelf(area, code);
  else chooseShelf(area);
}
function setShelveStage(stage) {
  shelveStage = stage;
  $('#shelve').dataset.stage = stage;
  for (const name of ['choose', 'scan', 'done']) $('#shelve-' + name).hidden = name !== stage;
}
function stopShelveCamera() {
  shelving?.camera?.stop();
  if (shelving) shelving.camera = null;
}

// ---- Choosing a shelf ------------------------------------------------------------------------------
let shelveArea = '';
function chooseShelf(area = '') {
  stopShelveCamera();
  shelving = null;
  const books = active(),
    areas = shelfAreas(books).filter(
      (a) => !['Misplaced', 'Unplaced', 'Not Shelved', 'In Use'].includes(a),
    );
  if (area) shelveArea = area;
  // The fullest bookcase other than the Pretty Side has the most to do.
  if (!areas.includes(shelveArea)) shelveArea = areas[1] || areas[0];
  setShelveStage('choose');
  const codes = realShelves(books, shelveArea),
    { strays } = bookcaseLayout(books, undefined, shelveArea),
    checks = new Map(codes.map((c) => [c, lastCheck(state.history, cubbyPlace(shelveArea, c))])),
    done = codes.filter((c) => checks.get(c)).length,
    lost = notFoundYet(books, state.history, shelveArea);
  const astray = strays.map((c) => [c, cubbyCopies(books, shelveArea, c).length]),
    strayed = astray.reduce((n, [, count]) => n + count, 0);
  $('#shelve-title').textContent = 'Which shelf?';
  $('#shelve-count').textContent = done + ' of ' + codes.length + ' checked';
  $('#shelve-choose').innerHTML =
    '<div class="camera-row">' +
    areas
      .map(
        (a) =>
          '<button type="button" class="chip" data-shelve-area="' +
          esc(a) +
          '" aria-pressed="' +
          (a === shelveArea) +
          '">' +
          esc(a) +
          '</button>',
      )
      .join('') +
    '</div><div class="shelve-shelves">' +
    codes
      .map((c) => {
        const n = cubbyCopies(books, shelveArea, c).length,
          check = checks.get(c);
        return (
          '<button type="button" class="shelve-shelf' +
          (check ? ' is-done' : '') +
          '" data-shelf="' +
          esc(c) +
          '"><strong>' +
          esc(c) +
          '</strong><small>' +
          n +
          (n === 1 ? ' book' : ' books') +
          (check ? ' · ✓ ' + esc(shortDay(check.at)) : '') +
          '</small></button>'
        );
      })
      .join('') +
    '</div>' +
    (strayed
      ? '<p class="small">' +
        strayed +
        (strayed === 1 ? ' book is' : ' books are') +
        ' still listed on shelves that are not here (' +
        esc(astray.map(([c, n]) => c + ': ' + n).join(', ')) +
        '). Each moves to its real shelf when you scan it.</p>'
      : '') +
    '<form id="shelve-new" class="shelve-type"><label>A shelf that is not here yet<input name="code" maxlength="8" autocapitalize="characters" autocomplete="off" placeholder="G38"></label><button>Start it</button></form>' +
    (lost.length
      ? '<details class="shelve-lost"><summary>Not found on any shelf yet: ' +
        lost.length +
        '</summary><ul>' +
        lost
          .map((r) => '<li>' + esc(r.data.Title) + ' <small>' + esc(homeShelf(r)) + '</small></li>')
          .join('') +
        '</ul><p class="small">' +
        (done < codes.length
          ? codes.length -
            done +
            ' shelves are still to be checked, and some of these may be there. They move by themselves when they are scanned.'
          : 'Every shelf here has been checked.') +
        '</p><button type="button" class="chip" data-lost>Put them all in Misplaced</button></details>'
      : '');
  $('#shelve-new').onsubmit = (e) => {
    e.preventDefault();
    const code = e.target.elements.code.value.trim().toUpperCase();
    if (!code) return;
    addShelf(shelveArea, code);
    startShelf(shelveArea, code);
  };
}
const shortDay = (at) =>
  new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
$('#shelve-choose').onclick = (e) => {
  const button = e.target.closest('button'),
    d = button?.dataset;
  if (!d) return;
  if (d.shelveArea) chooseShelf(d.shelveArea);
  else if (d.shelf) startShelf(shelveArea, d.shelf);
  else if (d.lost !== undefined) {
    const ids = notFoundYet(active(), state.history, shelveArea).map((r) => r.id);
    if (misplace(ids)) chooseShelf();
  }
};

// ---- Scanning ------------------------------------------------------------------------------------------
function startShelf(area, code) {
  stopShelveCamera();
  // A shelf left half done today goes on where it was.
  const kept = devicePref('shelving'),
    goOn = kept?.place === cubbyPlace(area, code) && Date.now() - kept.at < 86400000;
  const ours = new Set(active().map((r) => r.id));
  shelving = {
    area,
    code,
    seen: new Set(goOn ? kept.seen.filter((id) => ours.has(id)) : []),
    moved: goOn ? kept.moved || 0 : 0,
    added: goOn ? kept.added || 0 : 0,
    queue: [],
    busy: false,
    ask: null,
    last: null,
    camera: null,
    recent: { isbn: '', at: 0 },
  };
  shelveArea = area;
  setShelveStage('scan');
  $('#shelve-typed').innerHTML = '';
  $('#shelve-type').elements.text.value = '';
  tellShelving('wait', 'Show the first book’s barcode to the camera.', '');
  drawShelving();
  startShelveCamera();
}
function keepShelving() {
  const { seen, moved, added } = shelving;
  setDevicePref('shelving', {
    place: shelvePlace(),
    seen: [...seen],
    moved,
    added,
    at: Date.now(),
  });
}
function startShelveCamera() {
  const mine = shelving,
    video = $('#shelve-video');
  $('#shelve-camera-off').hidden = true;
  mine.camera = startIsbnCamera(
    video,
    (isbn) => shelving === mine && sawIsbn(isbn),
    () => {
      if (shelving !== mine) return;
      mine.camera = null;
      $('#shelve-camera-off').hidden = false;
    },
  );
  video.onplaying = () => {
    const track = video.srcObject?.getVideoTracks?.()[0];
    $('#shelve-light').hidden = !track?.getCapabilities?.().torch;
  };
}
/** The camera reads a barcode several times a second; one book in front of it is one scan. */
function sawIsbn(isbn) {
  const { recent, queue } = shelving,
    now = Date.now(),
    same = recent.isbn === isbn && now - recent.at < 1500;
  shelving.recent = { isbn, at: now };
  if (same || queue.includes(isbn)) return;
  queue.push(isbn);
  workShelving();
}
/** Works through what has been scanned, one at a time, stopping where the reader must choose. */
async function workShelving() {
  const mine = shelving;
  if (mine.busy || mine.ask) return;
  mine.busy = true;
  try {
    while (shelving === mine && !mine.ask && mine.queue.length) {
      const isbn = mine.queue[0];
      await shelveIsbn(mine, isbn);
      mine.queue.shift();
      if (shelving === mine) drawShelving();
    }
  } finally {
    mine.busy = false;
  }
}
async function shelveIsbn(mine, isbn) {
  const books = active();
  let found = null,
    failed = false;
  if (!books.some((r) => canonicalISBN(r.data.ISBN) === isbn)) {
    chime('seen');
    tellShelving('wait', 'Looking it up…', isbn);
    try {
      found = await lookUpIsbn(isbn);
    } catch {
      failed = true;
    }
    if (shelving !== mine) return;
  } else chime('seen');
  const { is, copies } = shelveMatch(active(), isbn, found, mine, mine.seen);
  if (is === 'sure') return shelveThis(copies[0].id, isbn);
  if (is === 'again') {
    if (copies.length)
      return askShelving({
        isbn,
        words: 'You have more than one ' + copies[0].data.Title + '. Is this another copy?',
        copies,
        skip: 'No, the same book again',
      });
    // There is nothing new here to take back.
    shelving.last = null;
    const twin = active().find((r) => canonicalISBN(r.data.ISBN) === isbn);
    return tellShelving(
      'wait',
      twin?.data.Title || found?.title || 'That book',
      'Already scanned on this shelf',
    );
  }
  if (is === 'ask')
    return askShelving({
      isbn,
      found,
      words: 'Which copy of ' + (found?.title || copies[0].data.Title) + ' is this?',
      copies,
      add: found?.title,
    });
  // Nothing we own goes by that name, or nobody knows the name.
  askShelving(
    found
      ? {
          isbn,
          found,
          words:
            found.title +
            ' is not in your library' +
            (found.author ? ' (' + found.author + ')' : '') +
            '.',
          copies: [],
          add: found.title,
        }
      : {
          isbn,
          words: failed
            ? 'Open Library could not be reached. Which book is it?'
            : 'Nobody knows this barcode. Which book is it?',
          copies: shelveLeft()
            .filter((r) => !canonicalISBN(r.data.ISBN))
            .slice(0, 8),
        },
  );
}
/** What Open Library has for an ISBN: { title, author, binding }, or null when it has nothing. */
async function lookUpIsbn(isbn) {
  if (editionCache.has(isbn)) return editionCache.get(isbn);
  if (navigator.onLine === false) throw Error('offline');
  const key = 'ISBN:' + isbn,
    response = await fetch(
      'https://openlibrary.org/api/books?' +
        new URLSearchParams({ bibkeys: key, format: 'json', jscmd: 'details' }),
      {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(8000),
      },
    );
  if (!response.ok) throw Error('Open Library returned ' + response.status);
  const book = (await response.json())[key]?.details;
  if (typeof book?.title !== 'string' || !book.title.trim()) return null;
  const edition = {
    title: book.title.trim(),
    author: (Array.isArray(book.authors) ? book.authors : [])
      .map((a) => a?.name)
      .filter((n) => typeof n === 'string' && n.trim())
      .join(', '),
    binding: typeof book.physical_format === 'string' ? book.physical_format : '',
  };
  editionCache.set(isbn, edition);
  return edition;
}
/** Takes a copy as the book in hand: here from now on, and scanned. */
function shelveThis(id, isbn = '') {
  const change = shelveCopy(id, isbn, shelving.area, shelving.code);
  finishShelving(
    change,
    change && (change.moved ? 'Moved here from ' + change.from : 'Where it belongs'),
  );
}
function finishShelving(change, words) {
  shelving.ask = null;
  if (!change)
    return tellShelving('problem', 'That could not be saved.', 'Check the storage on this device.');
  const copy = state.records.find((r) => r.id === change.id);
  shelving.seen.add(change.id);
  if (change.moved) shelving.moved++;
  if (change.added) shelving.added++;
  shelving.last = change;
  keepShelving();
  chime('done');
  tellShelving(
    'done',
    copy.data.Title || 'Untitled',
    [words, copy.data.Format].filter(Boolean).join(' · '),
  );
  drawShelving();
}
function askShelving(ask) {
  shelving.ask = ask;
  if (shelving.camera) shelving.camera.paused = true;
  chime('ask');
  drawShelving();
}
/** Back to scanning after a question, whatever the answer was. */
function shelvingGoesOn() {
  shelving.ask = null;
  if (shelving.camera) shelving.camera.paused = false;
  // The book just asked about may still be in front of the camera.
  shelving.recent.at = Date.now();
  $('#shelve-type').elements.text.value = '';
  $('#shelve-typed').innerHTML = '';
  drawShelving();
  workShelving();
}

// ---- What the reader sees and hears ------------------------------------------------------------------------
/** The large line under the camera: 'wait', 'done' or 'problem', a title, and a few words. */
function tellShelving(kind, title, words) {
  const box = $('#shelve-result');
  box.dataset.kind = kind;
  box.innerHTML = '<strong>' + esc(title) + '</strong><small>' + esc(words) + '</small>';
}
/** A sound for each scan, so that the eyes can stay on the shelf. */
function chime(kind) {
  if (kind !== 'seen') navigator.vibrate?.(kind === 'done' ? 40 : [60, 60, 60]);
  if (devicePref('shelveQuiet') || shelveSound?.state !== 'running') return;
  const notes = {
    seen: [[880, 0]],
    done: [
      [988, 0],
      [1319, 0.09],
    ],
    ask: [
      [440, 0],
      [330, 0.14],
    ],
  }[kind];
  for (const [pitch, after] of notes) {
    const tone = shelveSound.createOscillator(),
      level = shelveSound.createGain(),
      at = shelveSound.currentTime + after;
    tone.frequency.value = pitch;
    level.gain.setValueAtTime(0.12, at);
    level.gain.exponentialRampToValueAtTime(0.001, at + 0.12);
    tone.connect(level).connect(shelveSound.destination);
    tone.start(at);
    tone.stop(at + 0.13);
  }
}
const shelveBook = (r, name, last = homeShelf(r)) =>
  '<button type="button" class="shelve-book" data-' +
  name +
  '="' +
  esc(r.id) +
  '"><strong>' +
  esc(r.data.Title || 'Untitled') +
  '</strong><small>' +
  esc([r.data.Format, r.data['Edition / Cover'], last].filter(Boolean).join(' · ')) +
  '</small></button>';
function drawShelving() {
  if (shelveStage !== 'scan') return;
  const { seen, moved, added, ask, last, code } = shelving,
    expected = shelveExpected(),
    left = shelveLeft();
  $('#shelve-title').textContent = code;
  $('#shelve-count').textContent =
    expected.filter((r) => seen.has(r.id)).length +
    ' of ' +
    expected.length +
    ' scanned' +
    (moved ? ' · ' + moved + ' moved in' : '') +
    (added ? ' · ' + added + ' new' : '');
  $('#shelve-undo').hidden = !last || !!ask;
  $('#shelve-result').hidden = !!ask;
  $('#shelve-ask').hidden = !ask;
  $('#shelve-ask').innerHTML = ask
    ? '<p><strong>' +
      esc(ask.words) +
      '</strong></p>' +
      ask.copies.map((r) => shelveBook(r, 'this')).join('') +
      '<div class="camera-row">' +
      (ask.add
        ? '<button type="button" class="chip' +
          (ask.copies.length ? '' : ' camera-main') +
          '" data-add>' +
          (ask.copies.length ? 'None of these: add it as a new book' : 'Add it here') +
          '</button>'
        : '') +
      '<button type="button" class="chip" data-pass>' +
      esc(ask.skip || 'Skip it') +
      '</button></div>' +
      (ask.skip
        ? ''
        : '<p class="small">Or type its title below if it is in your library under another name.</p>')
    : '';
  $('#shelve-left').innerHTML = left.length
    ? '<h3>Still to find</h3><p class="small">No barcode? Press the book here instead.</p>' +
      left.map((r) => shelveBook(r, 'here', r.data.Author)).join('')
    : expected.length
      ? '<h3>Everything listed here is scanned</h3>'
      : '';
  $('#shelve-sound').setAttribute('aria-pressed', String(!devicePref('shelveQuiet')));
}
$('#shelve-ask').onclick = (e) => {
  const d = e.target.closest('button')?.dataset,
    ask = shelving?.ask;
  if (!d || !ask) return;
  if (d.this) shelveThis(d.this, ask.isbn);
  else if (d.add !== undefined) addShelved(ask.found?.title || '', ask);
  else {
    shelving.last = null;
    tellShelving('wait', 'Skipped.', 'Next book, please.');
  }
  shelvingGoesOn();
};
function addShelved(title, ask) {
  finishShelving(
    shelveNew(
      {
        Title: title,
        Author: ask?.found?.author || null,
        Format: bindingOf(ask?.found?.binding) || null,
        ISBN: ask?.isbn || null,
      },
      shelving.area,
      shelving.code,
    ),
    'Added to your library, here',
  );
}
$('#shelve-left').onclick = (e) => {
  const id = e.target.closest('[data-here]')?.dataset.here;
  if (!id) return;
  // While a barcode is waiting for its book, this is the book.
  const { ask } = shelving;
  shelveThis(id, ask && !ask.skip ? ask.isbn : '');
  shelvingGoesOn();
};
// Typing: an ISBN is a scan (a hand-held scanner types one), and words look for a title.
$('#shelve-type').oninput = () => {
  const text = $('#shelve-type').elements.text.value.trim(),
    box = $('#shelve-typed');
  if (text.length < 2 || canonicalISBN(text) || /^[\d\s-]+$/.test(text)) {
    box.innerHTML = '';
    return;
  }
  const books = active().filter((r) => !shelving.seen.has(r.id) && matches(r.data, text)),
    home = new Set(shelveExpected().map((r) => r.id));
  books.sort((a, b) => Number(home.has(b.id)) - Number(home.has(a.id)));
  box.innerHTML =
    books
      .slice(0, 8)
      .map((r) => shelveBook(r, 'this'))
      .join('') +
    '<button type="button" class="chip" data-new>Add “' +
    esc(text) +
    '” as a new book here</button>';
};
$('#shelve-type').onsubmit = (e) => {
  e.preventDefault();
  const text = e.target.elements.text.value.trim(),
    isbn = canonicalISBN(text);
  if (!isbn) {
    if (/^[\d\s-]+$/.test(text))
      tellShelving('problem', 'That is not an ISBN.', 'Check the digits.');
    return;
  }
  e.target.elements.text.value = '';
  if (shelving.ask) return;
  shelving.recent = { isbn: '', at: 0 };
  sawIsbn(isbn);
};
$('#shelve-typed').onclick = (e) => {
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  const ask = shelving.ask;
  if (d.this) shelveThis(d.this, ask?.isbn);
  else addShelved($('#shelve-type').elements.text.value.trim(), ask);
  shelvingGoesOn();
};
$('#shelve-undo').onclick = () => {
  const { last, seen } = shelving;
  if (!last || !takeBack(last)) return;
  seen.delete(last.id);
  if (last.moved) shelving.moved--;
  if (last.added) shelving.added--;
  shelving.last = null;
  keepShelving();
  tellShelving('wait', 'Taken back.', 'Scan it again, or type its title.');
  drawShelving();
};
$('#shelve-sound').onclick = () => {
  setDevicePref('shelveQuiet', !devicePref('shelveQuiet'));
  drawShelving();
};
$('#shelve-light').onclick = async () => {
  const track = $('#shelve-video').srcObject?.getVideoTracks()[0],
    on = $('#shelve-light').getAttribute('aria-pressed') !== 'true';
  try {
    await track.applyConstraints({ advanced: [{ torch: on }] });
    $('#shelve-light').setAttribute('aria-pressed', String(on));
  } catch {}
};
$('#shelve-again').onclick = () => startShelveCamera();
$('#shelve-finish').onclick = () => shelfDone();

// ---- Shelf done, and the next ---------------------------------------------------------------------------------
/** The shelf that comes after one in its bookcase, or ''. */
function nextShelf(area, code) {
  const codes = realShelves(active(), area);
  return codes[codes.indexOf(code) + 1] || '';
}
function shelfDone() {
  stopShelveCamera();
  setShelveStage('done');
  const { area, code, seen, moved, added } = shelving,
    left = shelveLeft(),
    here = shelveExpected().filter((r) => seen.has(r.id)).length,
    next = nextShelf(area, code);
  $('#shelve-title').textContent = code + ' is done';
  $('#shelve-count').textContent =
    here +
    (here === 1 ? ' book here' : ' books here') +
    (moved ? ' · ' + moved + ' moved in' : '') +
    (added ? ' · ' + added + ' new' : '');
  $('#shelve-done').innerHTML =
    (left.length
      ? '<h3>Listed here, but not scanned: ' +
        left.length +
        '</h3><p class="small">If one of these is on another shelf, it moves there by itself when you scan it, so leaving them is fine.</p>' +
        left
          .map(
            (r) =>
              '<div class="shelve-missing"><div><strong>' +
              esc(r.data.Title || 'Untitled') +
              '</strong><small>' +
              esc([r.data.Author, r.data.Format].filter(Boolean).join(' · ')) +
              '</small></div><button type="button" class="chip" data-found="' +
              esc(r.id) +
              '">It is here</button></div>',
          )
          .join('') +
        '<button type="button" class="chip" data-misplace>Put ' +
        (left.length === 1 ? 'it' : 'all ' + left.length) +
        ' in Misplaced</button>'
      : '<h3>Every book listed here is here.</h3>') +
    '<div class="shelve-onward">' +
    (next
      ? '<button type="button" class="chip camera-main" data-next="' +
        esc(next) +
        '">Save, and go on to ' +
        esc(next) +
        '</button>'
      : '') +
    '<button type="button" class="chip" data-choose>Save, and choose a shelf</button><button type="button" class="chip" data-close>Save and stop</button><button type="button" class="chip" data-back>Scan more here</button></div>';
}
/** Saves the shelf's check. What it found is shared with the family from here on. */
function saveShelf() {
  saveCubbyCheck(shelving.area, shelving.code, [...shelving.seen]);
  setDevicePref('shelving', null);
  shelveShareUntil = Date.now() + 45000;
  render();
}
$('#shelve-done').onclick = (e) => {
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  const { area } = shelving;
  if (d.found) {
    shelving.seen.add(d.found);
    keepShelving();
    shelfDone();
  } else if (d.back !== undefined) {
    setShelveStage('scan');
    drawShelving();
    startShelveCamera();
  } else if (d.misplace !== undefined) {
    if (misplace(shelveLeft().map((r) => r.id))) shelfDone();
  } else if (d.next) {
    saveShelf();
    startShelf(area, d.next);
  } else if (d.choose !== undefined) {
    saveShelf();
    chooseShelf(area);
  } else if (d.close !== undefined) {
    saveShelf();
    $('#shelve').close();
  }
};
$('#shelve').onclose = () => {
  stopShelveCamera();
  shelving = null;
  shelveStage = '';
  options();
  render();
};
// The camera is let go while the library is out of sight, and taken up again after.
document.addEventListener('visibilitychange', () => {
  if (!shelving || shelveStage !== 'scan') return;
  if (document.hidden) stopShelveCamera();
  else if (!shelving.camera) startShelveCamera();
});
window.addEventListener('pagehide', stopShelveCamera);
