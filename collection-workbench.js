'use strict';
const workDialog = $('#collection-workbench'),
  workBody = $('#work-body');
function openWorkbench(title, markup) {
  $('#collection-menu').open = false;
  $('#work-heading').textContent = title;
  workBody.innerHTML = markup;
  if (!workDialog.open) workDialog.showModal();
}
function copyCaption(r) {
  return [
    r.data.Title,
    catalogSchema(r.collectionId)?.name || 'Books',
    homeShelf(r),
    r.id.slice(-8),
  ].join(' · ');
}
function activityLog(copy) {
  const action =
    copy.collectionId === 'set-movies'
      ? 'Watched movie'
      : copy.collectionId === 'set-puzzles'
        ? 'Finished puzzle'
        : 'Record activity';
  const entries = state.history
    .filter((h) => h.id === copy.id && h.action === 'family activity')
    .sort((a, b) => b.date.localeCompare(a.date));
  const rows = entries
    .map(
      (h) =>
        '<li><strong>' +
        esc(h.date) +
        '</strong> ' +
        esc(h.people) +
        '<p>' +
        esc(h.note) +
        '</p>' +
        (photoUrls.has(h.photo)
          ? '<img class="item-photo" src="' + photoUrls.get(h.photo) + '" alt="Activity photo">'
          : '') +
        '</li>',
    )
    .join('');
  $('#loan-controls').insertAdjacentHTML(
    'afterend',
    '<details><summary>' +
      action +
      ' · History (' +
      entries.length +
      ')</summary><ul>' +
      rows +
      '</ul><form id="activity-entry"><label>Date<input type="date" name="date" value="' +
      todayForLoan() +
      '" max="' +
      todayForLoan() +
      '" required></label><label>Who joined?<input name="people"></label><label>Note<textarea name="note"></textarea></label><label>Photo<input type="file" accept="image/*" name="image"></label><button>Save activity</button><p role="status"></p></form></details>',
  );
  const form = $('#activity-entry');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const button = form.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    try {
      const { date, people, note, image } = form.elements;
      const photo = image.files.length ? await saveItemPhoto(image.files[0]) : '';
      const next = structuredClone(state),
        r = next.records.find((x) => x.id === copy.id);
      next.history.push({
        id: r.id,
        action: 'family activity',
        at: new Date().toISOString(),
        date: date.value,
        people: people.value.trim(),
        note: note.value.trim(),
        photo,
      });
      const key =
        r.collectionId === 'set-movies'
          ? 'watched'
          : r.collectionId === 'set-puzzles'
            ? 'completed'
            : '';
      if (key && (!r.data[key] || r.data[key] < date.value)) r.data[key] = date.value;
      if (key === 'watched') r.data.watchStatus = 'Watched';
      if (commit(next)) {
        render();
        detail(r.id);
        $('#activity-entry').closest('details').open = true;
      }
    } catch (err) {
      form.querySelector('p').textContent = err.message;
    } finally {
      button.disabled = false;
    }
  };
}
function borrowerView(name) {
  const loans = state.records.filter((r) => r.loan && norm(r.loan.borrower) === norm(name));
  openWorkbench(
    'Borrowed by ' + name,
    '<form id="borrow-returns">' +
      loans
        .map(
          (r) =>
            '<label><input type="checkbox" value="' +
            esc(r.id) +
            '"> ' +
            esc(copyCaption(r)) +
            ' · Lent ' +
            esc(r.loan.date) +
            ' · ' +
            esc(loanTiming(r.loan, todayForLoan())) +
            '</label>',
        )
        .join('') +
      '<button disabled>Return selected</button></form>',
  );
  const form = $('#borrow-returns');
  form.onchange = () => (form.querySelector('button').disabled = !form.querySelector(':checked'));
  form.onsubmit = (e) => {
    e.preventDefault();
    const ids = [...form.querySelectorAll(':checked')].map((c) => c.value);
    if (ids.length && saveLoans(ids, null)) {
      workDialog.close();
      render();
      $('#loan-notice').textContent = ids.length + ' returned by ' + name + '.';
    }
  };
}
function inventoryLocationKey(r) {
  return catalogSchema(r.collectionId)?.fields.find(
    (f) =>
      !f.hidden &&
      f.type === 'text' &&
      (f.id === 'location' ||
        /^(storage location|stored at|shelf( code)?|cabinet|location)$/i.test(f.label)),
  )?.id;
}
/**
 * Checks what is in a place. A cubby is checked in its bookcase; this is for everywhere
 * else, such as a cabinet of games.
 */
function shelfInventory(initial = '') {
  const cubbies = bookcasePlaces(),
    cubby = cubbies.get(initial);
  if (cubby) {
    if (workDialog.open) workDialog.close();
    return checkCubby(cubby.area, cubby.code);
  }
  const copies = lendable(),
    locations = [...new Set(copies.map(homeShelf))]
      .filter((s) => !['Location unrecorded', 'Shelf unrecorded'].includes(s) && !cubbies.has(s))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  openWorkbench(
    'Shelf inventory',
    '<p>A shelf in a bookcase is checked there: open a cubby and choose Check this cubby. <button type="button" id="inv-bookcases">Open the bookcases</button></p><label' +
      (locations.length ? '' : ' hidden') +
      '>Any other shelf or cabinet<select id="inv-place">' +
      locations.map((s) => optionTag(s, s, initial)).join('') +
      '</select></label><button id="shelf-labels">Print QR labels</button><div id="inv-rows"></div>',
  );
  $('#inv-bookcases').onclick = () => {
    workDialog.close();
    navigate('pretty');
  };
  const place = $('#inv-place'),
    rows = $('#inv-rows');
  function draw() {
    const location = place.value,
      expected = lendable().filter((r) => homeShelf(r) === location);
    if (!expected.length) {
      rows.textContent =
        'A cabinet or box is listed here once something in it has that storage location recorded.';
      return;
    }
    const last = state.history
      .filter((h) => h.action === 'shelf check' && h.location === location)
      .at(-1);
    rows.innerHTML =
      (last
        ? '<p>Last check ' +
          esc(last.at.slice(0, 10)) +
          ' · ' +
          last.present.length +
          ' present · ' +
          last.missing.length +
          ' unconfirmed · ' +
          last.loaned.length +
          ' on loan</p>' +
          (last.missing.length
            ? '<details><summary>Unconfirmed copies</summary><ul>' +
              last.missing
                .map(
                  (id) =>
                    '<li>' +
                    esc(state.records.find((r) => r.id === id)?.data.Title || id) +
                    '</li>',
                )
                .join('') +
              '</ul></details>'
            : '')
        : '') +
      '<form id="inventory-check">' +
      expected
        .map(
          (r) =>
            '<label><input type="checkbox" value="' +
            esc(r.id) +
            '" ' +
            (r.loan ? 'checked disabled' : '') +
            '> ' +
            esc(copyCaption(r)) +
            (r.loan ? ' · On loan to ' + esc(r.loan.borrower) : '') +
            '</label>',
        )
        .join('') +
      '<button>Save shelf check</button></form><details><summary>Found something else here?</summary><label>Search other locations<input id="inv-find" type="search"></label><div id="inv-found"></div></details>';
    $('#inventory-check').onsubmit = (e) => {
      e.preventDefault();
      const present = [...e.target.querySelectorAll(':checked:enabled')].map((c) => c.value);
      const next = structuredClone(state);
      next.history.push({
        action: 'shelf check',
        at: new Date().toISOString(),
        location,
        present,
        loaned: expected.filter((r) => r.loan).map((r) => r.id),
        missing: expected.filter((r) => !r.loan && !present.includes(r.id)).map((r) => r.id),
      });
      if (commit(next)) {
        workDialog.close();
        render();
        toast('Shelf check saved for ' + location + '.');
      }
    };
    $('#inv-find').oninput = (e) => {
      const q = norm(e.target.value.trim());
      const found = q
        ? lendable()
            .filter(
              (r) =>
                !r.loan &&
                homeShelf(r) !== location &&
                norm(copyCaption(r)).includes(q) &&
                (!r.collectionId || inventoryLocationKey(r)),
            )
            .slice(0, 20)
        : [];
      $('#inv-found').innerHTML = found
        .map(
          (r) =>
            '<button data-move="' +
            esc(r.id) +
            '">Move here · ' +
            esc(copyCaption(r)) +
            '</button>',
        )
        .join('');
    };
    $('#inv-found').onclick = (e) => {
      const id = e.target.closest('[data-move]')?.dataset.move;
      if (!id) return;
      const next = structuredClone(state),
        r = next.records.find((x) => x.id === id),
        before = homeShelf(r);
      if (r.collectionId) r.data[inventoryLocationKey(r)] = location;
      else {
        const exemplar = expected.find((r) => !r.collectionId);
        r.data['Shelf Area'] = exemplar?.data['Shelf Area'] || '';
        r.data['Shelf Code'] = exemplar?.data['Shelf Code'] || (exemplar ? '' : location);
      }
      next.history.push({
        id,
        action: 'move shelf',
        at: new Date().toISOString(),
        before,
        after: location,
      });
      const checked = [...rows.querySelectorAll('#inventory-check :checked')].map((c) => c.value);
      if (commit(next)) {
        render();
        draw();
        for (const box of rows.querySelectorAll('#inventory-check input'))
          if (checked.includes(box.value) || box.value === id) box.checked = true;
      }
    };
  }
  $('#shelf-labels').onclick = () => printShelfLabels(place.value);
  place.onchange = draw;
  draw();
}
function retailCode(value) {
  let code = String(value || '').trim();
  if (!/^\d{12,13}$/.test(code)) return '';
  code = code.padStart(13, '0');
  return [...code].reduce((n, c, i) => n + Number(c) * (i % 2 ? 3 : 1), 0) % 10 ? '' : code;
}
function retailScanner(schema) {
  openWorkbench(
    'Shopping check · ' + schema.name,
    '<form id="retail-search"><label>UPC or EAN<input name="code" inputmode="numeric"></label><label>Product title (optional)<input name="title" placeholder="Check another edition by title"></label><button>Look up</button> <button type="button" id="retail-camera">Scan barcode</button></form><video id="retail-video" class="scan-video" muted playsinline hidden></video><div id="retail-result" aria-live="polite"></div>',
  );
  const form = $('#retail-search'),
    result = $('#retail-result'),
    video = $('#retail-video');
  let sequence = 0,
    stream = null,
    frame = null;
  function stop() {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    cancelAnimationFrame(frame);
    video.srcObject = null;
    video.hidden = true;
  }
  workDialog.addEventListener(
    'close',
    () => {
      sequence++;
      stop();
    },
    { once: true },
  );
  form.onsubmit = async (e) => {
    e.preventDefault();
    stop();
    const job = ++sequence,
      code = retailCode(form.elements.code.value);
    const typed = form.elements.title.value.trim();
    if (!code && (form.elements.code.value.trim() || !typed)) {
      result.textContent = 'Enter a valid UPC, EAN or product title.';
      return;
    }
    const matches = lendable().filter((r) => code && retailCode(r.barcode) === code);
    let title = typed || matches[0]?.data.Title || '',
      message = '';
    if (code && !matches.length && !title) {
      result.textContent = 'Looking up product…';
      try {
        const res = await fetch('https://api.upcitemdb.com/prod/trial/lookup?upc=' + code, {
          signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) throw Error();
        const product = (await res.json()).items?.find((p) =>
          [p.ean, p.upc].some((v) => retailCode(v) === code),
        );
        title = product?.title || '';
        message = title ? 'Product found · ' + title : 'No matching product found.';
      } catch {
        message = 'Online lookup unavailable.';
      }
    }
    if (sequence !== job || !workDialog.open) return;
    result.innerHTML =
      shopMatches(schema, code, title, matches) +
      (message ? '<p>' + esc(message) + '</p>' : '') +
      matches
        .map(
          (r) =>
            '<button data-retail-copy="' + esc(r.id) + '">' + esc(copyCaption(r)) + '</button>',
        )
        .join('') +
      (code
        ? '<p><a target="_blank" rel="noopener" href="https://www.upcitemdb.com/upc/' +
          code +
          '">View online listing</a></p>'
        : '') +
      '<button id="retail-new">Add a copy</button><label>Attach barcode to an existing copy<select id="retail-existing"><option value="">Choose a copy</option>' +
      lendable()
        .filter((r) => r.collectionId === schema.id && !r.barcode)
        .map((r) => optionTag(r.id, copyCaption(r), ''))
        .join('') +
      '</select></label><button id="retail-link">Save barcode</button>';
    result.onclick = (e) => {
      const id = e.target.closest('[data-retail-copy]')?.dataset.retailCopy;
      if (id) {
        workDialog.close();
        detail(id);
      }
    };
    $('#retail-link').disabled = !code;
    const wish = $('#shopping-wish');
    if (wish)
      wish.onclick = () => {
        const next = structuredClone(state);
        next.wishes = mergeImportedWishes(next.wishes, [
          {
            id: crypto.randomUUID(),
            title,
            barcode: code,
            collectionId: schema.id,
            author: '',
            isbn: '',
            reason: '',
            edition: '',
            found: false,
          },
        ]);
        if (commit(next)) {
          render();
          form.elements.title.value = title;
          form.requestSubmit();
        }
      };
    $('#retail-new').onclick = () => {
      workDialog.close();
      openItemEditor(schema, null, { Title: title || matches[0]?.data.Title || '' }, false, code);
    };
    $('#retail-link').onclick = () => {
      const id = $('#retail-existing').value;
      if (!id) return;
      const next = structuredClone(state);
      next.records.find((r) => r.id === id).barcode = code;
      if (commit(next)) {
        workDialog.close();
        render();
        detail(id);
      }
    };
  };
  $('#retail-camera').onclick = async () => {
    stop();
    const job = ++sequence;
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      if (job !== sequence) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = media;
      video.hidden = false;
      video.srcObject = media;
      await video.play();
      const canvas = document.createElement('canvas'),
        ctx = canvas.getContext('2d', { willReadFrequently: true });
      const tick = () => {
        if (job !== sequence) return;
        if (video.readyState >= 2 && video.videoWidth) {
          canvas.width = video.videoWidth;
          canvas.height = 1;
          for (const ratio of [0.5, 0.4, 0.6]) {
            ctx.drawImage(
              video,
              0,
              Math.floor(video.videoHeight * ratio),
              canvas.width,
              1,
              0,
              0,
              canvas.width,
              1,
            );
            const rgba = ctx.getImageData(0, 0, canvas.width, 1).data,
              line = Uint8Array.from({ length: canvas.width }, (_, i) => rgba[i * 4 + 1]);
            const code = readBarcodeLine(line, retailCode);
            if (code) {
              form.elements.code.value = code;
              form.elements.title.value = '';
              form.requestSubmit();
              return;
            }
          }
        }
        frame = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      if (job === sequence) {
        stop();
        result.textContent = 'Camera unavailable. Type the barcode to look it up.';
      }
    }
  };
}
