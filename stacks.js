'use strict';

// `preset` are copies already chosen, when they were selected on the Collection page.
function moveStack(preset = []) {
  const copies = lendable(),
    chosen = new Set(preset);
  const locations = new Map();
  for (const r of copies) {
    const name = homeShelf(r);
    if (
      !['Shelf unrecorded', 'Location unrecorded'].includes(name) &&
      (!locations.has(name) || !r.collectionId)
    )
      locations.set(name, r);
  }
  openWorkbench(
    'Move a stack',
    '<label>Search all collections<input type="search" id="move-search" placeholder="Title, collection or current shelf"></label><div id="move-list" class="stack-choices"></div><label>Destination shelf, cabinet or box<input id="move-to" list="move-places" maxlength="160"></label><datalist id="move-places">' +
      [...locations.keys()]
        .sort()
        .map((name) => '<option value="' + esc(name) + '"></option>')
        .join('') +
      '</datalist><p role="status" id="move-count"></p><button id="move-save" disabled>Move selected copies</button>',
  );
  const list = $('#move-list'),
    search = $('#move-search'),
    destination = $('#move-to'),
    save = $('#move-save');
  function update() {
    $('#move-count').textContent = chosen.size + ' selected across collections';
    save.disabled = !chosen.size || !destination.value.trim();
  }
  function draw() {
    const words = bookstoreWords(search.value);
    list.innerHTML =
      copies
        .filter((r) => words.every((w) => norm(copyCaption(r)).includes(w)))
        .map(
          (r) =>
            '<label><input type="checkbox" value="' +
            esc(r.id) +
            '" ' +
            (chosen.has(r.id) ? 'checked' : '') +
            '> ' +
            esc(copyCaption(r)) +
            (r.loan ? ' · On loan' : '') +
            '</label>',
        )
        .join('') || '<p>No matching copies.</p>';
  }
  list.onchange = (e) => {
    if (e.target.checked) chosen.add(e.target.value);
    else chosen.delete(e.target.value);
    update();
  };
  search.oninput = draw;
  destination.oninput = update;
  draw();
  update();
  save.onclick = () => {
    const name = destination.value.trim(),
      exemplar = locations.get(name);
    const next = structuredClone(state),
      at = new Date().toISOString();
    const changes = next.records.filter(
      (r) => chosen.has(r.id) && !r.deleted && !r.historicalOnly && homeShelf(r) !== name,
    );
    if (!changes.length) {
      $('#move-count').textContent = 'The selected copies already have this location.';
      return;
    }
    for (const r of changes) {
      const before = homeShelf(r);
      if (r.collectionId) {
        const key = r.data.location ? 'location' : inventoryLocationKey(r) || 'location';
        r.data[key] = name;
      } else {
        const template = exemplar && !exemplar.collectionId ? exemplar.data : null;
        r.data['Shelf Area'] = template?.['Shelf Area'] || '';
        r.data['Shelf Code'] = template ? template['Shelf Code'] || '' : name;
      }
      next.history.push({ id: r.id, action: 'move shelf', at, before, after: name });
    }
    if (
      commit(
        next,
        'move of ' +
          changes.length +
          ' ' +
          (changes.length === 1 ? 'copy' : 'copies') +
          ' to ' +
          name,
      )
    ) {
      workDialog.close();
      options();
      render();
    }
  };
}

async function scannedTitle(code, books) {
  const url = books
    ? 'https://openlibrary.org/api/books?' +
      new URLSearchParams({ bibkeys: 'ISBN:' + code, format: 'json', jscmd: 'data' })
    : 'https://api.upcitemdb.com/prod/trial/lookup?upc=' + code;
  const res = await fetch(url, { signal: AbortSignal.timeout(6000), credentials: 'omit' });
  if (!res.ok) return '';
  const data = await res.json();
  const title = books
    ? data['ISBN:' + code]?.title
    : data.items?.find((p) => [p.ean, p.upc].some((v) => retailCode(v) === code))?.title;
  return typeof title === 'string' ? title : '';
}

function batchScan(schema) {
  const books = !schema,
    collection = schema?.name || 'Books',
    validate = books ? canonicalISBN : retailCode;
  openWorkbench(
    'Add new items by barcode · ' + collection,
    '<p class="small">Every scan here adds a new copy. To record where books you already have are kept, use <strong>Shelve by scanning</strong>.</p><form id="stack-code"><label>' +
      (books ? 'ISBN' : 'UPC or EAN') +
      '<input name="code" required></label><button>Add to batch</button> <button type="button" id="stack-camera">Start camera</button></form><video id="stack-video" class="scan-video" muted playsinline hidden></video><p id="stack-feedback" role="status"></p><div id="stack-review"></div><button id="stack-save" disabled>Save batch</button>',
  );
  const rows = new Map(),
    review = $('#stack-review'),
    save = $('#stack-save'),
    form = $('#stack-code'),
    status = $('#stack-feedback');
  const video = $('#stack-video'),
    camera = $('#stack-camera');
  let generation = 0,
    stream = null,
    timer;
  function stop() {
    generation++;
    clearTimeout(timer);
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    video.srcObject = null;
    video.hidden = true;
    camera.textContent = 'Start camera';
  }
  workDialog.addEventListener('close', stop, { once: true });
  function refresh() {
    const total = [...rows.values()].reduce((n, r) => n + (r.quantity || 0), 0);
    save.textContent = 'Save ' + total + ' ' + (total === 1 ? 'copy' : 'copies');
    save.disabled =
      !total || [...rows.values()].some((r) => !r.title.value.trim() || !r.quantity || r.pending);
  }
  function add(raw) {
    const code = validate(raw);
    if (!code) {
      status.textContent = 'Check the digits and try again.';
      return;
    }
    const existing = rows.get(code);
    if (existing) {
      existing.pending++;
      existing.repeat.hidden = false;
      existing.message.textContent = 'Repeated scan · ' + existing.pending + ' to review';
      refresh();
      return;
    }
    const owned = lendable().filter((r) =>
      books
        ? !r.collectionId && canonicalISBN(r.data.ISBN) === code
        : retailCode(r.barcode) === code,
    );
    const el = document.createElement('fieldset');
    el.innerHTML =
      '<legend>' +
      esc(code) +
      '</legend><p>' +
      owned.length +
      ' already in your library</p><label>Title<input class="batch-title" required></label><label>New copies<input class="batch-quantity" type="number" min="1" max="999" step="1" value="1"></label><div class="batch-repeat" hidden><strong></strong> <button data-extra>Add another copy</button> <button data-ignore>Ignore repeat</button></div><button data-remove>Remove from batch</button>';
    review.append(el);
    const row = {
      title: el.querySelector('.batch-title'),
      count: el.querySelector('.batch-quantity'),
      quantity: 1,
      pending: 0,
      repeat: el.querySelector('.batch-repeat'),
      message: el.querySelector('strong'),
    };
    rows.set(code, row);
    row.count.oninput = () => {
      row.quantity = row.count.validity.valid ? row.count.valueAsNumber : 0;
      refresh();
    };
    row.title.oninput = refresh;
    function resolve(addCopy) {
      if (addCopy) {
        if (!row.quantity || row.quantity >= 999) return;
        row.count.value = ++row.quantity;
      }
      row.pending--;
      row.repeat.hidden = !row.pending;
      row.message.textContent = 'Repeated scan · ' + row.pending + ' to review';
      refresh();
    }
    el.querySelector('[data-extra]').onclick = () => resolve(true);
    el.querySelector('[data-ignore]').onclick = () => resolve(false);
    el.querySelector('[data-remove]').onclick = () => {
      rows.delete(code);
      el.remove();
      refresh();
    };
    row.title.value = owned[0]?.data.Title || '';
    if (!row.title.value) {
      row.title.placeholder = 'Looking up title…';
      scannedTitle(code, books)
        .catch(() => '')
        .then((title) => {
          if (!row.title.value) row.title.value = title;
          row.title.placeholder = 'Enter a title';
          refresh();
        });
    }
    status.textContent = 'Added ' + code + ' for review.';
    refresh();
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    add(form.elements.code.value);
    form.elements.code.value = '';
    form.elements.code.focus();
  };
  camera.onclick = async () => {
    if (camera.textContent === 'Stop camera') {
      stop();
      return;
    }
    const job = ++generation;
    camera.textContent = 'Stop camera';
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
      });
      if (job !== generation) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = media;
      video.srcObject = media;
      video.hidden = false;
      await video.play();
      const canvas = document.createElement('canvas'),
        ctx = canvas.getContext('2d', { willReadFrequently: true });
      let last = '',
        blankSince = 0;
      const tick = () => {
        if (job !== generation) return;
        let code = '';
        if (video.readyState >= 2 && video.videoWidth) {
          canvas.width = video.videoWidth;
          canvas.height = 1;
          for (const y of [0.5, 0.4, 0.6]) {
            ctx.drawImage(
              video,
              0,
              Math.floor(video.videoHeight * y),
              canvas.width,
              1,
              0,
              0,
              canvas.width,
              1,
            );
            const pixels = ctx.getImageData(0, 0, canvas.width, 1).data;
            code = readBarcodeLine(
              Uint8Array.from({ length: canvas.width }, (_, i) => pixels[4 * i + 1]),
              validate,
            );
            if (code) break;
          }
        }
        if (code) {
          if (code !== last) add(code);
          last = code;
          blankSince = 0;
        } else {
          blankSince ||= Date.now();
          if (Date.now() - blankSince > 750) last = '';
        }
        timer = setTimeout(tick, 160);
      };
      tick();
    } catch {
      if (job === generation) {
        stop();
        status.textContent = 'Camera unavailable. Type a barcode to continue.';
      }
    }
  };
  save.onclick = () => {
    if (save.disabled) return;
    const next = structuredClone(state),
      at = new Date().toISOString();
    let total = 0;
    for (const [code, row] of rows)
      for (let i = 0; i < row.quantity; i++) {
        const r = {
          id: (books ? 'copy-' : 'item-') + crypto.randomUUID(),
          deleted: false,
          data: { Title: row.title.value.trim() },
        };
        if (books) r.data.ISBN = code;
        else {
          r.collectionId = schema.id;
          r.barcode = code;
        }
        next.records.push(r);
        next.history.push({ id: r.id, action: 'batch barcode add', at });
        total++;
      }
    if (commit(next, 'barcode addition of ' + total + ' ' + (total === 1 ? 'copy' : 'copies'))) {
      stop();
      workDialog.close();
      options();
      render();
    }
  };
}
