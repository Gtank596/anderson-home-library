'use strict';
// Shelving by scanning: stand at a shelf, take a book, show its barcode to the camera, put
// it back, take the next. Each scan finds the copy the family already owns and records that
// it lives here, with its ISBN, so that the next time it is known at once. When the shelf
// is done, what should have been there and was not scanned is shown, the shelf check is
// saved, and the next shelf begins.
//
// A book is known by its ISBN when that is recorded. Otherwise Open Library is asked what
// the ISBN is, and the title and author are looked for among the family's books. Where two
// copies could be meant, the reader is asked; nothing is added without asking, and before
// anything is added the nearest of our own books are shown, in case it is one of them.
//
// The count of shelves is kept an eye on: a shelf that grows far past its neighbours is
// asked about, one left without "Shelf done" is pointed out, and a shelf that turns out to
// have been two is put right from the list of shelves.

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
/** How many slips of the finger lie between two runs of letters, counted as far as needed. */
function slipsBetween(a, b, most) {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
/** Whether two titles carry the same numbers: volume 1 is never volume 2 with a slip in it. */
const sameNumbers = (a, b) => {
  const numbers = (title) =>
    titleWords(title)
      .filter((w) => /\d/.test(w))
      .join(' ');
  return numbers(a) === numbers(b);
};
/**
 * The copies a title might be, however loosely: one we call by a longer or a shorter name,
 * one typed with a slip or without its spaces, one by the same author that shares a word.
 * They are shown before anything is added, so that a book we have is not added again. Best
 * first, six at most. A copy already scanned on this shelf is among them while it has no
 * ISBN: the barcode in hand may be its own.
 */
function shelveNear(books, title, author, here, seen) {
  const words = titleWords(title),
    flat = words.join(''),
    long = (list) => list.filter((w) => w.length >= 4);
  if (!flat) return [];
  return books
    .filter((r) => !seen.has(r.id) || !canonicalISBN(r.data.ISBN))
    .map((r) => {
      const own = titleWords(r.data.Title),
        ownFlat = own.join('');
      if (!ownFlat) return null;
      const short = sameNumbers(title, r.data.Title) ? Math.min(flat.length, ownFlat.length) : 0,
        shared = long(words).filter((w) => long(own).includes(w)).length,
        fewest = Math.min(long(words).length, long(own).length),
        agrees = sameAuthor(author, r.data.Author);
      let score = titleLikeness(title, r.data.Title) * 30;
      if (flat === ownFlat) score = Math.max(score, 90);
      else if (short >= 5 && slipsBetween(flat, ownFlat, 3) <= Math.max(1, Math.floor(short / 6)))
        score = Math.max(score, 70);
      else if (short >= 6 && (flat.includes(ownFlat) || ownFlat.includes(flat)))
        score = Math.max(score, 55);
      // One word in common is chance; two, and half of the shorter title, is a likeness.
      if (shared >= 2 && shared * 2 >= fewest) score = Math.max(score, 20 + shared * 10);
      // The same author and a word in common: the next book of a series, or this one misnamed.
      if (shared && agrees) score = Math.max(score, 30);
      if (score < 30) return null;
      if (agrees) score += 15;
      if (r.data['Shelf Code'] === here.code && r.data['Shelf Area'] === here.area) score += 5;
      return { r, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((s) => s.r);
}
const smallWords = new Set(
  'a an the of and or in on to for at by with from as but nor vs'.split(' '),
);
/**
 * A title as it should be kept: without a cataloguer's marks at its end ("The Three
 * Edwards. --"), and with a title's capitals where it was written as a sentence or all in
 * one case. A word that has a capital of its own is left as it is.
 */
function tidyTitle(text) {
  let title = String(text ?? '')
      .replace(/\s+/g, ' ')
      .trim(),
    before;
  do {
    before = title;
    title = title
      .replace(/\s*(--|[/:;,])$/, '')
      .replace(/(\p{L}{4,})\.$/u, '$1')
      .trim();
  } while (title !== before);
  const letters = (w) => w.replace(/[^\p{L}]/gu, ''),
    lower = (w) => !!letters(w) && w === w.toLowerCase(),
    shouting = letters(title).length > 4 && title === title.toUpperCase(),
    words = (shouting ? title.toLowerCase() : title).split(' ');
  if (
    !words.some((w, i) => lower(w) && (i === 0 || (!smallWords.has(w) && letters(w).length >= 4)))
  )
    return title;
  return words
    .map((w, i) =>
      lower(w) && (i === 0 || !smallWords.has(w)) ? w.replace(/\p{L}/u, (c) => c.toUpperCase()) : w,
    )
    .join(' ');
}
/** An author as it should be kept, or '' when what was found is no one's name. */
function tidyAuthor(text) {
  const name = String(text ?? '')
    .replace(/\s+/g, ' ')
    .replace(/^by\s+/i, '')
    .replace(/[\s,;:/-]+$/, '')
    // A full stop ends a sentence, not "Jr." or an initial.
    .replace(/(\p{L}{3,})\.$/u, (end, word) => (/^(jr|sr)$/i.test(word) ? end : word))
    .trim();
  return /\d{4,}/.test(name) || /^(anon|unknown|various|n\/?a)\.?$/i.test(name) ? '' : name;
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
/** Moves copies to one shelf, as one change. Returns whether it was saved. */
function moveCopies(ids, area, code) {
  const next = structuredClone(state),
    at = new Date().toISOString(),
    wanted = new Set(ids);
  for (const copy of next.records) {
    if (!wanted.has(copy.id) || copy.collectionId) continue;
    const before = homeShelf(copy);
    copy.data['Shelf Area'] = area;
    copy.data['Shelf Code'] = code;
    if (before !== homeShelf(copy))
      next.history.push({ id: copy.id, action: 'move shelf', at, before, after: homeShelf(copy) });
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

// ---- Keeping count of the shelves ----------------------------------------------------------------
/** Whether any shelf of a bookcase has been checked: scanning has begun there. */
const areaScanned = (history, area) =>
  history.some((h) => h?.action === 'shelf check' && h.location?.startsWith(area + ' · '));
/**
 * How many books a checked shelf of this bookcase usually holds: the middle one of them, or
 * 0 while fewer than three have been checked.
 */
function usualShelfSize(records, history, area, except = '') {
  const sizes = realShelves(records, area)
    .filter((code) => code !== except)
    .map((code) => lastCheck(history, cubbyPlace(area, code))?.present.length || 0)
    .filter(Boolean)
    .sort((a, b) => a - b);
  return sizes.length < 3 ? 0 : sizes[Math.floor(sizes.length / 2)];
}
/** Whether a shelf has grown well past what its neighbours hold: perhaps it is two. */
const shelfTooBig = (count, usual) =>
  usual > 0 && count >= Math.max(usual + 6, Math.ceil(usual * 1.6));
/** Where each copy was last put, and when: Map(id -> { place, at }), from the history. */
function lastArrivals(history) {
  const arrivals = new Map();
  for (const h of history) {
    if (!h?.id) continue;
    if (h.action === 'move shelf' && typeof h.after === 'string')
      arrivals.set(h.id, { place: h.after, at: h.at });
    else if (h.action === 'add' && h.after && typeof h.after === 'object' && h.after['Shelf Code'])
      arrivals.set(h.id, {
        place: cubbyPlace(h.after['Shelf Area'], h.after['Shelf Code']),
        at: h.at,
      });
  }
  return arrivals;
}
/**
 * The shelves that were started and not marked done: each has books put on it since its
 * last check. [{ code, ids }], in the bookcase's order.
 */
function unfinishedShelves(records, history, area) {
  const arrivals = lastArrivals(history);
  return realShelves(records, area)
    .map((code) => {
      const place = cubbyPlace(area, code),
        check = lastCheck(history, place);
      return {
        code,
        ids: cubbyCopies(records, area, code)
          .filter((r) => {
            const came = arrivals.get(r.id);
            return !r.loan && came?.place === place && (!check || came.at > check.at);
          })
          .map((r) => r.id),
      };
    })
    .filter((shelf) => shelf.ids.length);
}
/** Marks a shelf done as it stands: what its last check found, and what has come since. */
function finishShelf(area, code) {
  const place = cubbyPlace(area, code),
    check = lastCheck(state.history, place),
    came = unfinishedShelves(active(), state.history, area).find((s) => s.code === code);
  return saveCubbyCheck(area, code, [...(check?.present || []), ...(came?.ids || [])], true);
}
/** The books a shelf's last check found there and that are still there, in the order they came. */
function scannedOn(records, history, area, code) {
  const place = cubbyPlace(area, code),
    found = new Set(lastCheck(history, place)?.present || []),
    arrivals = lastArrivals(history),
    came = (r) => (arrivals.get(r.id)?.place === place ? arrivals.get(r.id).at : '');
  return cubbyCopies(records, area, code)
    .filter((r) => found.has(r.id))
    .map((r, i) => [r, i])
    .sort(([a, i], [b, j]) => came(a).localeCompare(came(b)) || i - j)
    .map(([r]) => r);
}
/**
 * What putting right a shelf that was really two would move. The shelves scanned straight
 * after it are each one too early, so they move down one: { next, chain, into }, where
 * `next` takes the books that were the second shelf, `chain` are the shelves that shift
 * and `into` the one that takes the last of them ('' when the bookcase ends first). Null
 * when the shelf has not been checked.
 */
function slipPlan(records, history, area, code) {
  const codes = realShelves(records, area),
    from = codes.indexOf(code),
    first = lastCheck(history, cubbyPlace(area, code));
  if (from < 0 || !first) return null;
  const chain = [];
  let at = first.at,
    i = from + 1;
  for (; i < codes.length; i++) {
    const check = lastCheck(history, cubbyPlace(area, codes[i]));
    if (!check || check.at <= at) break;
    chain.push(codes[i]);
    at = check.at;
  }
  return { next: codes[from + 1] || '', chain, into: chain.length ? codes[i] || '' : '' };
}
/**
 * Puts right a shelf that was scanned as one and was two: `ids` are the books of the
 * second. They move to the next shelf, and what was scanned on each shelf after it moves
 * down one. Books only listed on those shelves, and never scanned there, stay where they
 * are listed. Each shelf is recorded as checked under its right name.
 */
function fixSlip(area, code, ids) {
  const plan = slipPlan(active(), state.history, area, code),
    shelves = plan && [code, ...(plan.chain.length ? [...plan.chain, plan.into] : [plan.next])];
  if (!plan || !ids.length || shelves.some((c) => !c)) return false;
  const books = active(),
    going = new Set(ids),
    found = shelves.map((c) => scannedOn(books, state.history, area, c).map((r) => r.id)),
    // What stands on each shelf afterwards, of the books that were scanned.
    after = shelves.map((c, i) =>
      i === 0
        ? found[0].filter((id) => !going.has(id))
        : i === 1
          ? found[0].filter((id) => going.has(id))
          : found[i - 1],
    );
  if (!after[1].length) return false;
  const next = structuredClone(state),
    now = Date.now(),
    at = new Date(now).toISOString(),
    byId = new Map(next.records.map((r) => [r.id, r]));
  shelves.forEach((c, i) => {
    for (const id of i ? after[i] : []) {
      const copy = byId.get(id),
        before = homeShelf(copy);
      copy.data['Shelf Code'] = c;
      next.history.push({ id, action: 'move shelf', at, before, after: homeShelf(copy) });
    }
  });
  shelves.forEach((c, i) => {
    const here = new Set(after[i]),
      listed = next.records.filter(
        (r) =>
          !r.deleted &&
          !r.historicalOnly &&
          !r.collectionId &&
          r.data['Shelf Area'] === area &&
          r.data['Shelf Code'] === c,
      );
    next.history.push({
      action: 'shelf check',
      // One after another, so that the order they were scanned in can still be told.
      at: new Date(now + 1 + i).toISOString(),
      location: cubbyPlace(area, c),
      present: listed.filter((r) => !r.loan && here.has(r.id)).map((r) => r.id),
      loaned: listed.filter((r) => r.loan).map((r) => r.id),
      missing: listed.filter((r) => !r.loan && !here.has(r.id)).map((r) => r.id),
    });
  });
  return commit(next);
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
    lost = notFoundYet(books, state.history, shelveArea),
    // Started and not marked done, where scanning has begun.
    open = new Map(
      (areaScanned(state.history, shelveArea)
        ? unfinishedShelves(books, state.history, shelveArea)
        : []
      ).map((shelf) => [shelf.code, shelf.ids.length]),
    ),
    ends = typeof looseEnds === 'function' ? looseEndCount(looseEnds()) : 0;
  const astray = strays.map((c) => [c, cubbyCopies(books, shelveArea, c).length]),
    strayed = astray.reduce((n, [, count]) => n + count, 0);
  $('#shelve-title').textContent = 'Which shelf?';
  $('#shelve-count').textContent =
    done +
    ' of ' +
    codes.length +
    ' checked' +
    (open.size ? ' · ' + open.size + ' started, not finished' : '');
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
          (open.has(c) ? ' is-open' : check ? ' is-done' : '') +
          '" data-shelf="' +
          esc(c) +
          '"><strong>' +
          esc(c) +
          '</strong><small>' +
          n +
          (n === 1 ? ' book' : ' books') +
          (open.has(c)
            ? ' · ' + open.get(c) + ' not checked off'
            : check
              ? ' · ✓ ' + esc(shortDay(check.at))
              : '') +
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
      : '') +
    (done
      ? '<details class="shelve-slip"><summary>Two shelves scanned as one?</summary><p class="small">Choose the shelf that was really two, then the first book of the second. Those books move to the next shelf, and every shelf scanned after it moves down one.</p><label>The shelf<select id="slip-shelf"><option value="">Choose…</option>' +
        codes
          .filter((c) => checks.get(c)?.present.length)
          .map((c) => '<option>' + esc(c) + '</option>')
          .join('') +
        '</select></label><div id="slip-books"></div></details>'
      : '') +
    (ends
      ? '<p><button type="button" class="chip" data-tidy>Loose ends: ' + ends + '</button></p>'
      : '');
  slip = null;
  if ($('#slip-shelf'))
    $('#slip-shelf').onchange = (e) => {
      slip = e.target.value ? { code: e.target.value, ticked: new Set() } : null;
      drawSlip();
    };
  $('#shelve-new').onsubmit = (e) => {
    e.preventDefault();
    const code = e.target.elements.code.value.trim().toUpperCase();
    if (!code) return;
    addShelf(shelveArea, code);
    startShelf(shelveArea, code);
  };
}
// The shelf being put right: { code, ticked }, the books ticked being the second shelf's.
let slip = null;
function drawSlip() {
  const box = $('#slip-books');
  if (!box) return;
  if (!slip) {
    box.innerHTML = '';
    return;
  }
  const books = scannedOn(active(), state.history, shelveArea, slip.code),
    plan = slipPlan(active(), state.history, shelveArea, slip.code),
    n = slip.ticked.size,
    end = plan.chain.length ? plan.into : plan.next,
    last = plan.chain.at(-1);
  box.innerHTML =
    '<p class="small">' +
    (n
      ? 'Ticked: ' + n + ' of ' + books.length + '. Press a book to change it.'
      : 'Press the first book of the second shelf. It and every book scanned after it are ticked.') +
    '</p>' +
    books
      .map(
        (r) =>
          '<button type="button" class="shelve-book" data-slip="' +
          esc(r.id) +
          '" aria-pressed="' +
          slip.ticked.has(r.id) +
          '"><strong>' +
          (slip.ticked.has(r.id) ? '✓ ' : '') +
          esc(r.data.Title || 'Untitled') +
          '</strong><small>' +
          esc([r.data.Author, r.data.Format].filter(Boolean).join(' · ')) +
          '</small></button>',
      )
      .join('') +
    (!plan.next
      ? '<p class="small">There is no shelf after ' + esc(slip.code) + ' to move them to.</p>'
      : !end
        ? '<p class="small">There is no shelf after ' +
          esc(last) +
          ' to move its books to. Add one first, under “A shelf that is not here yet”.</p>'
        : n
          ? '<p>' +
            (plan.chain.length
              ? 'The ' +
                n +
                ' ticked ' +
                (n === 1 ? 'book moves' : 'books move') +
                ' to ' +
                esc(plan.next) +
                '. What was scanned on ' +
                esc(plan.chain[0]) +
                (plan.chain.length > 1 ? ' to ' + esc(last) : '') +
                ' moves down one shelf, ending on ' +
                esc(end) +
                '.'
              : 'The ' +
                n +
                ' ticked ' +
                (n === 1 ? 'book moves' : 'books move') +
                ' to ' +
                esc(plan.next) +
                '. No other shelf changes.') +
            '</p><button type="button" class="chip camera-main" data-slip-go>Move them</button>'
          : '');
}
const shortDay = (at) =>
  new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
$('#shelve-choose').onclick = (e) => {
  const button = e.target.closest('button'),
    d = button?.dataset;
  if (!d) return;
  if (d.shelveArea) chooseShelf(d.shelveArea);
  else if (d.shelf) startShelf(shelveArea, d.shelf);
  else if (d.tidy !== undefined) {
    $('#shelve').close();
    navigate('tidy');
  } else if (d.slip) {
    // The first press ticks that book and all scanned after it; later ones change one.
    const ids = scannedOn(active(), state.history, shelveArea, slip.code).map((r) => r.id);
    if (!slip.ticked.size) slip.ticked = new Set(ids.slice(ids.indexOf(d.slip)));
    else if (slip.ticked.has(d.slip)) slip.ticked.delete(d.slip);
    else slip.ticked.add(d.slip);
    drawSlip();
  } else if (d.slipGo !== undefined) {
    const { code, ticked } = slip,
      n = ticked.size,
      plan = slipPlan(active(), state.history, shelveArea, code);
    if (!fixSlip(shelveArea, code, [...ticked])) return toast('That could not be moved.');
    shelveShareUntil = Date.now() + 45000;
    render();
    chooseShelf();
    toast(
      n +
        (n === 1 ? ' book' : ' books') +
        ' moved from ' +
        code +
        ' to ' +
        plan.next +
        (plan.chain.length ? ', and the shelves scanned after it moved down one.' : '.'),
    );
  } else if (d.lost !== undefined) {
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
  // Nothing we own goes by that name, or nobody knows the name. Before it is added, the
  // nearest of our own are shown: it may be one of them under another name.
  const near = found ? shelveNear(active(), found.title, found.author, mine, mine.seen) : [];
  askShelving(
    found
      ? {
          isbn,
          found,
          words: near.length
            ? 'Is ' + tidyTitle(found.title) + ' one of these?'
            : tidyTitle(found.title) +
              ' is not in your library' +
              (found.author ? ' (' + found.author + ')' : '') +
              '.',
          copies: near,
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
    // Where no author is listed, the title page's own line often names one.
    author:
      (Array.isArray(book.authors) ? book.authors : [])
        .map((a) => a?.name)
        .filter((n) => typeof n === 'string' && n.trim())
        .join(', ') || (typeof book.by_statement === 'string' ? tidyAuthor(book.by_statement) : ''),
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
  $('#shelve-ask').innerHTML = !ask
    ? ''
    : ask.adding
      ? '<form id="shelve-add" class="shelve-add"><p><strong>A new book for your library</strong></p><label>Title<input name="title" required maxlength="300" value="' +
        esc(ask.adding.Title) +
        '"></label><label>Author<input name="author" maxlength="200" value="' +
        esc(ask.adding.Author) +
        '"></label><label>Binding<select name="format">' +
        ['', 'Paperback', 'Hardcover']
          .map(
            (f) =>
              '<option value="' +
              f +
              '"' +
              (f === ask.adding.Format ? ' selected' : '') +
              '>' +
              (f || 'Not sure') +
              '</option>',
          )
          .join('') +
        '</select></label><p class="small">' +
        esc((ask.isbn ? 'ISBN ' + ask.isbn + ' · ' : '') + 'It goes on ' + code + '.') +
        '</p><div class="camera-row"><button class="chip camera-main">Add it to the library</button><button type="button" class="chip" data-back>Back</button></div></form>'
      : '<p><strong>' +
        esc(ask.words) +
        '</strong></p>' +
        ask.copies
          .map((r) => shelveBook(r, 'this', seen.has(r.id) ? 'already scanned here' : homeShelf(r)))
          .join('') +
        '<div class="camera-row">' +
        (ask.add
          ? '<button type="button" class="chip' +
            (ask.copies.length ? '' : ' camera-main') +
            '" data-add>' +
            (ask.copies.length ? 'None of these: it is a new book' : 'Add it as a new book') +
            '</button>'
          : '') +
        '<button type="button" class="chip" data-pass>' +
        esc(ask.skip || 'Skip it') +
        '</button></div>' +
        (ask.skip
          ? ''
          : '<p class="small">Or type its title below if it is in your library under another name.</p>');
  drawShelveWatch();
  $('#shelve-left').innerHTML = left.length
    ? '<h3>Still to find</h3><p class="small">No barcode? Press the book here instead.</p>' +
      left.map((r) => shelveBook(r, 'here', r.data.Author)).join('')
    : expected.length
      ? '<h3>Everything listed here is scanned</h3>'
      : '';
  $('#shelve-sound').setAttribute('aria-pressed', String(!devicePref('shelveQuiet')));
}
/** The shelf asked about when it has grown far past its neighbours, and split where it is two. */
function drawShelveWatch() {
  const box = $('#shelve-watch'),
    { seen, code, area, ask, splitting } = shelving,
    next = nextShelf(area, code),
    usual = usualShelfSize(active(), state.history, area, code),
    big = shelfTooBig(seen.size, usual) && seen.size >= (shelving.okAt || 0);
  box.hidden = !!ask || !(splitting || big);
  if (box.hidden) {
    box.innerHTML = '';
    return;
  }
  const books = [...seen].map((id) => state.records.find((r) => r.id === id)).filter(Boolean);
  box.innerHTML = splitting
    ? '<p><strong>Press the first book of ' +
      esc(next) +
      '.</strong> It and every book scanned after it move there, and ' +
      esc(code) +
      ' is saved as done.</p>' +
      books.map((r) => shelveBook(r, 'first', r.data.Author)).join('') +
      '<div class="camera-row"><button type="button" class="chip" data-still>Cancel</button></div>'
    : '<p><strong>' +
      seen.size +
      ' books on ' +
      esc(code) +
      '.</strong> Shelves here usually hold about ' +
      usual +
      '.' +
      (next ? ' Did ' + esc(next) + ' begin without “Shelf done”?' : '') +
      '</p><div class="camera-row"><button type="button" class="chip camera-main" data-still>Still ' +
      esc(code) +
      '</button>' +
      (next
        ? '<button type="button" class="chip" data-split>' +
          esc(next) +
          ' began: choose its first book</button>'
        : '') +
      '</div>';
}
/**
 * A shelf in hand that is really two: the book pressed and all scanned after it go to the
 * next shelf, this one is saved as done, and scanning goes on there.
 */
function splitHere(firstId) {
  const { area, code } = shelving,
    order = [...shelving.seen],
    at = order.indexOf(firstId),
    next = nextShelf(area, code);
  if (at < 0 || !next) return false;
  const go = order.slice(at);
  if (!moveCopies(go, area, next)) return false;
  saveCubbyCheck(area, code, order.slice(0, at), true);
  setDevicePref('shelving', {
    place: cubbyPlace(area, next),
    seen: go,
    moved: go.length,
    added: 0,
    at: Date.now(),
  });
  shelveShareUntil = Date.now() + 45000;
  render();
  startShelf(area, next);
  tellShelving(
    'done',
    next + ' begins with ' + go.length + (go.length === 1 ? ' book' : ' books'),
    code + ' is saved. Carry on with ' + next + '.',
  );
  return true;
}
$('#shelve-watch').onclick = (e) => {
  const d = e.target.closest('button')?.dataset;
  if (!d || !shelving) return;
  if (d.first) return void splitHere(d.first);
  if (d.split !== undefined) shelving.splitting = true;
  else {
    // Asked again only when it has grown as much again.
    if (!shelving.splitting) shelving.okAt = Math.ceil(shelving.seen.size * 1.6);
    shelving.splitting = false;
  }
  drawShelving();
};
/** What a new book starts with: the lookup's details, tidied, or the words typed. */
const newBookDraft = (title, ask) => ({
  Title: tidyTitle(title),
  Author: tidyAuthor(ask?.found?.author),
  Format: bindingOf(ask?.found?.binding),
});
$('#shelve-ask').onsubmit = (e) => {
  e.preventDefault();
  const ask = shelving?.ask,
    f = e.target.elements,
    title = tidyTitle(f.title.value);
  if (!ask?.adding || !title) return;
  addShelved({ Title: title, Author: f.author.value.trim(), Format: f.format.value }, ask);
  shelvingGoesOn();
};
$('#shelve-ask').onclick = (e) => {
  const d = e.target.closest('button')?.dataset,
    ask = shelving?.ask;
  if (!d || !ask) return;
  // The form's own button is the form's to answer.
  if (ask.adding && d.back === undefined) return;
  if (d.back !== undefined) {
    // A book typed with no barcode waiting has no question to go back to.
    if (ask.typed) return shelvingGoesOn();
    delete ask.adding;
    return drawShelving();
  }
  if (d.this) shelveThis(d.this, ask.isbn);
  else if (d.add !== undefined) {
    // Adding is a second step: its details are shown, to be put right before it is kept.
    ask.adding = newBookDraft(ask.found?.title || '', ask);
    drawShelving();
    return $('#shelve-add').elements.title.focus();
  } else {
    shelving.last = null;
    tellShelving('wait', 'Skipped.', 'Next book, please.');
  }
  shelvingGoesOn();
};
function addShelved(book, ask) {
  finishShelving(
    shelveNew(
      {
        Title: book.Title,
        Author: book.Author || null,
        Format: book.Format || null,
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
  // And the ones the words only nearly name: a slip, a missing space, a longer title.
  const near = shelveNear(active(), text, '', shelving, shelving.seen).filter(
    (r) => !books.includes(r),
  );
  box.innerHTML =
    [...books.slice(0, 8), ...near]
      .slice(0, 8)
      .map((r) =>
        shelveBook(r, 'this', shelving.seen.has(r.id) ? 'already scanned here' : homeShelf(r)),
      )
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
  if (d.this) {
    shelveThis(d.this, ask?.isbn);
    return shelvingGoesOn();
  }
  // A new book: its details first, with the barcode that was waiting, if one was.
  const text = $('#shelve-type').elements.text.value.trim();
  if (!ask) askShelving({ isbn: '', words: '', copies: [], typed: true });
  shelving.ask.adding = newBookDraft(text, shelving.ask);
  $('#shelve-type').elements.text.value = '';
  $('#shelve-typed').innerHTML = '';
  drawShelving();
  $('#shelve-add').elements.title.focus();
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
    '<button type="button" class="chip" data-choose>Save, and choose a shelf</button><button type="button" class="chip" data-close>Save and stop</button><button type="button" class="chip" data-back>Scan more here</button>' +
    (next && seen.size > 1
      ? '<button type="button" class="chip" data-split>Some of these are on ' +
        esc(next) +
        '</button>'
      : '') +
    '<button type="button" class="chip" data-leave>Leave it unfinished</button></div>';
}
/** Saves the shelf's check. What it found is shared with the family from here on. */
function saveShelf() {
  saveCubbyCheck(shelving.area, shelving.code, [...shelving.seen], true);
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
  } else if (d.back !== undefined || d.split !== undefined) {
    shelving.splitting = d.split !== undefined;
    setShelveStage('scan');
    drawShelving();
    startShelveCamera();
  } else if (d.leave !== undefined) {
    $('#shelve').close();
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
// Closing a shelf with books scanned on it asks first whether it is done: scans are kept
// either way, and a shelf never marked done is easy to lose count of.
function leavingShelf(e) {
  if (shelveStage !== 'scan' || !shelving?.seen.size) return;
  e.preventDefault();
  e.stopPropagation();
  shelving.ask = null;
  shelfDone();
}
$('#shelve').addEventListener('cancel', leavingShelf);
// Heard on the way down to the button, before the button's own closing.
$('#shelve').addEventListener('click', (e) => e.target.closest('.close') && leavingShelf(e), true);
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
