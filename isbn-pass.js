'use strict';
// Guided ISBN pass. Stand in front of one shelf: the app shows its books one at
// a time, you scan each barcode, and the ISBN is attached to that physical copy.
// With ISBNs recorded, Bookstore mode can match a scanned book exactly.

const unrecordedShelf = 'Shelf unrecorded';
/** Books (not other collections) that have no valid ISBN yet, grouped by shelf. */
function shelvesNeedingIsbn(records) {
  const shelves = new Map();
  for (const r of records) {
    if (r.collectionId || canonicalISBN(r.data.ISBN)) continue;
    const shelf = r.data['Shelf Code'] || r.data['Shelf Area'] || unrecordedShelf;
    if (!shelves.has(shelf)) shelves.set(shelf, []);
    shelves.get(shelf).push(r);
  }
  return new Map(
    [...shelves].sort(([a], [b]) =>
      a === unrecordedShelf
        ? 1
        : b === unrecordedShelf
          ? -1
          : a.localeCompare(b, undefined, { numeric: true }),
    ),
  );
}
/** The order to walk a shelf in: by recorded position where there is one, then as cataloged. */
function isbnPassOrder(copies) {
  const position = (r) => {
    const n = Number(r.data['Shelf Sequence']);
    return r.data['Shelf Sequence'] != null && Number.isFinite(n) ? n : Infinity;
  };
  return copies
    .map((r, i) => [r, i])
    .sort(([a, i], [b, j]) => position(a) - position(b) || i - j)
    .map(([r]) => r);
}
/** Records an ISBN on one physical copy, with a history entry like any other edit. */
function attachIsbn(id, isbn) {
  const code = canonicalISBN(isbn);
  if (!code) return false;
  const next = structuredClone(state);
  const copy = next.records.find((r) => r.id === id);
  if (!copy || copy.collectionId) return false;
  const before = structuredClone(copy.data);
  copy.data.ISBN = code;
  next.history.push({
    id,
    at: new Date().toISOString(),
    action: 'edit',
    before,
    after: structuredClone(copy.data),
  });
  return commit(next);
}
/** Other copies that already carry this ISBN. Two copies of one edition are allowed. */
function copiesWithIsbn(isbn, exceptId) {
  const code = canonicalISBN(isbn);
  return active().filter((r) => r.id !== exceptId && canonicalISBN(r.data.ISBN) === code);
}
/** The line in Bookstore mode saying how much of the library still has no ISBN. */
function drawIsbnHint() {
  const books = active();
  const todo = [...shelvesNeedingIsbn(books).values()].reduce((n, list) => n + list.length, 0);
  $('#isbn-pass-count').textContent = !books.length
    ? ''
    : todo
      ? todo + ' of ' + books.length + ' books have no ISBN yet.'
      : 'Every book has an ISBN.';
  $('#isbn-pass-start').hidden = !todo;
}

// Reads ISBN barcodes from the camera until stopped. `onIsbn` is called with each
// valid ISBN seen; set `paused` while one is waiting to be confirmed.
function startIsbnCamera(video, onIsbn, onFail) {
  const control = { paused: false, stop };
  let stopped = false,
    stream = null,
    timer = 0;
  function stop() {
    stopped = true;
    clearTimeout(timer);
    stream?.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
    video.hidden = true;
  }
  function fail() {
    if (stopped) return;
    stop();
    onFail();
  }
  (async () => {
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
      });
      if (stopped) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = media;
      video.srcObject = media;
      video.hidden = false;
      await video.play();
      let detector = null;
      try {
        if (
          window.BarcodeDetector &&
          (await BarcodeDetector.getSupportedFormats()).includes('ean_13')
        )
          detector = new BarcodeDetector({ formats: ['ean_13'] });
      } catch {}
      const canvas = document.createElement('canvas'),
        ctx = canvas.getContext('2d', { willReadFrequently: true });
      const frame = async () => {
        if (stopped) return;
        let isbn = '';
        if (!control.paused && video.readyState >= 2 && video.videoWidth) {
          if (detector) {
            try {
              isbn = (await detector.detect(video))
                .map((hit) => canonicalISBN(hit.rawValue))
                .find(Boolean);
            } catch {
              detector = null;
            }
          }
          // Without a built-in reader, read five lines across the picture ourselves.
          if (!isbn && ctx) {
            canvas.width = video.videoWidth;
            canvas.height = 5;
            for (let y = 0; y < 5; y++)
              ctx.drawImage(
                video,
                0,
                Math.floor(video.videoHeight * (0.3 + y * 0.1)),
                video.videoWidth,
                1,
                0,
                y,
                canvas.width,
                1,
              );
            const data = ctx.getImageData(0, 0, canvas.width, 5).data;
            for (let y = 0; y < 5 && !isbn; y++) {
              const line = new Uint8Array(canvas.width);
              for (let x = 0; x < line.length; x++) {
                const k = (y * line.length + x) * 4;
                line[x] = (data[k] + data[k + 1] + data[k + 2]) / 3;
              }
              isbn = readBarcodeLine(line);
            }
          }
        }
        if (stopped) return;
        if (isbn && !control.paused) onIsbn(isbn);
        timer = setTimeout(() => frame().catch(fail), 200);
      };
      await frame();
    } catch {
      fail();
    }
  })();
  return control;
}

/** Step one: choose the shelf to walk. */
function isbnPass() {
  const books = active(),
    shelves = shelvesNeedingIsbn(books);
  const todo = [...shelves.values()].reduce((n, list) => n + list.length, 0);
  if (!todo) {
    openWorkbench('Add ISBNs', '<p>Every book already has an ISBN.</p>');
    return;
  }
  openWorkbench(
    'Add ISBNs',
    '<p>' +
      todo +
      ' of ' +
      books.length +
      ' books have no ISBN yet. Pick a shelf and stand in front of it. The app shows one book at a time; scan its barcode, check it is the right book, and attach it.</p>' +
      '<form id="isbn-shelf"><label>Shelf<select name="shelf">' +
      [...shelves]
        .map(
          ([shelf, list]) =>
            '<option value="' +
            esc(shelf) +
            '">' +
            esc(shelf) +
            ' · ' +
            list.length +
            ' to do</option>',
        )
        .join('') +
      '</select></label><button>Start this shelf</button></form>',
  );
  $('#isbn-shelf').onsubmit = (e) => {
    e.preventDefault();
    isbnShelf(e.target.elements.shelf.value);
  };
}

/** Step two: one copy at a time along the chosen shelf. */
function isbnShelf(shelf) {
  const queue = isbnPassOrder(shelvesNeedingIsbn(active()).get(shelf) || []).map((r) => r.id);
  let index = 0,
    attached = 0,
    skipped = 0,
    pending = '',
    lookup = 0,
    camera = null;
  openWorkbench(
    'Add ISBNs · ' + shelf,
    '<p id="isbn-progress" class="eyebrow"></p><div id="isbn-copy" class="notice"></div>' +
      '<video id="isbn-video" class="scan-video" muted playsinline hidden></video>' +
      '<p><button type="button" id="isbn-camera">Start camera</button></p>' +
      '<form id="isbn-typed"><label>Or type the ISBN<input name="isbn" inputmode="numeric" autocomplete="off" placeholder="10 or 13 digits"></label><button>Use this number</button></form>' +
      '<div id="isbn-found" hidden><p id="isbn-found-text"></p><button type="button" id="isbn-attach">Attach to this copy</button> <button type="button" id="isbn-rescan">Not this book, scan again</button></div>' +
      '<p id="isbn-status" role="status"></p>' +
      '<p><button type="button" id="isbn-skip">Skip this copy</button> <button type="button" id="isbn-stop">Stop</button></p>',
  );
  const current = () => state.records.find((r) => r.id === queue[index]);
  const stopCamera = () => {
    camera?.stop();
    camera = null;
    if ($('#isbn-camera')) $('#isbn-camera').textContent = 'Start camera';
  };
  workDialog.addEventListener('close', stopCamera, { once: true });

  function show() {
    const copy = current();
    pending = '';
    lookup++;
    $('#isbn-found').hidden = true;
    $('#isbn-typed').reset();
    $('#isbn-status').textContent = '';
    if (camera) camera.paused = false;
    $('#isbn-progress').textContent = 'BOOK ' + (index + 1) + ' OF ' + queue.length;
    $('#isbn-copy').innerHTML =
      '<h3>' +
      esc(copy.data.Title || 'Untitled') +
      '</h3><p>' +
      [copy.data.Author || 'Author unspecified', binding(copy.data), copy.data['Edition / Cover']]
        .filter(Boolean)
        .map(esc)
        .join(' · ') +
      '</p>';
  }
  function offer(isbn) {
    const copy = current();
    pending = isbn;
    if (camera) camera.paused = true;
    const twins = copiesWithIsbn(isbn, copy.id);
    $('#isbn-found-text').textContent =
      'Scanned ' +
      isbn +
      '.' +
      (twins.length
        ? ' Already recorded on ' + twins.map((r) => copyCaption(r)).join('; ') + '.'
        : '');
    $('#isbn-found').hidden = false;
    $('#isbn-status').textContent = '';
    // Naming the book this ISBN belongs to helps catch a scan of the wrong one.
    if (navigator.onLine === false) return;
    const mine = ++lookup;
    scannedTitle(isbn, true)
      .then((title) => {
        if (mine !== lookup || pending !== isbn) return;
        $('#isbn-status').textContent = title
          ? 'Open Library calls this “' + title + '”.'
          : 'Open Library has no title for this ISBN.';
      })
      .catch(() => {});
  }
  function advance() {
    index++;
    if (index >= queue.length) finish();
    else show();
  }
  function finish() {
    stopCamera();
    openWorkbench(
      'Add ISBNs · ' + shelf,
      '<p>' +
        attached +
        ' attached, ' +
        skipped +
        ' skipped' +
        (index < queue.length ? ', ' + (queue.length - index) + ' left for another time' : '') +
        '.</p><button type="button" id="isbn-again">Choose another shelf</button>',
    );
    $('#isbn-again').onclick = isbnPass;
    options();
    render();
  }

  $('#isbn-camera').onclick = () => {
    if (camera) {
      stopCamera();
      return;
    }
    $('#isbn-camera').textContent = 'Stop camera';
    $('#isbn-status').textContent = 'Allow camera access, then hold the barcode level.';
    camera = startIsbnCamera($('#isbn-video'), offer, () => {
      camera = null;
      $('#isbn-camera').textContent = 'Start camera';
      $('#isbn-status').textContent = 'Camera unavailable. Type the ISBN instead.';
    });
    camera.paused = !!pending;
  };
  $('#isbn-typed').onsubmit = (e) => {
    e.preventDefault();
    const isbn = canonicalISBN(e.target.elements.isbn.value);
    if (isbn) offer(isbn);
    else $('#isbn-status').textContent = 'Check the digits. Enter a valid ISBN-10 or ISBN-13.';
  };
  $('#isbn-attach').onclick = () => {
    if (!pending || !attachIsbn(current().id, pending)) {
      $('#isbn-status').textContent = 'Could not save this ISBN.';
      return;
    }
    attached++;
    // Fetch its cover in the background; the pass does not wait for it.
    if (typeof addCover === 'function' && navigator.onLine !== false)
      addCover(queue[index]).catch(() => {});
    advance();
  };
  $('#isbn-rescan').onclick = () => {
    pending = '';
    lookup++;
    $('#isbn-found').hidden = true;
    $('#isbn-status').textContent = '';
    if (camera) camera.paused = false;
  };
  $('#isbn-skip').onclick = () => {
    skipped++;
    advance();
  };
  $('#isbn-stop').onclick = finish;
  if (queue.length) show();
  else finish();
}
$('#isbn-pass-start').onclick = isbnPass;
