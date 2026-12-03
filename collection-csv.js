'use strict';
function readCollectionCSV(text) {
  text = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [],
    value = '',
    quoted = false,
    closed = false;
  function endField() {
    row.push(value);
    value = '';
    closed = false;
  }
  function endRow() {
    endField();
    if (row.some((c) => c.trim())) rows.push(row);
    row = [];
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') value += c;
      else if (text[i + 1] === '"') {
        value += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
      continue;
    }
    if (c === ',') endField();
    else if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else if (c === '"' && !value && !closed) quoted = true;
    else if (closed || c === '"') throw Error('Invalid quoting on row ' + (rows.length + 1) + '.');
    else value += c;
  }
  if (quoted) throw Error('Unclosed quoted field.');
  endRow();
  if (rows.length < 2) throw Error('Include column headings and at least one data row.');
  if (rows.some((r) => r.length !== rows[0].length))
    throw Error('Each row must have the same number of columns.');
  return rows;
}
function importCollectionCSV(schema) {
  const definitions = schema
    ? schema.fields.filter((f) => !f.hidden && f.type !== 'photo')
    : fields.map((id) => ({ id, label: id, type: 'text' }));
  openWorkbench(
    'Import CSV · ' + (schema?.name || 'Books'),
    '<label id="csv-drop">Choose or drop a CSV file<input type="file" accept=".csv,text/csv" id="csv-file"></label><div id="csv-map"></div><p role="status" id="csv-message"></p><div id="csv-preview"></div><button id="csv-save" disabled>Import copies</button>',
  );
  let rows = [],
    batch = [],
    revision = 0;
  const map = $('#csv-map'),
    message = $('#csv-message'),
    preview = $('#csv-preview'),
    save = $('#csv-save');
  async function load(file) {
    const job = ++revision;
    save.disabled = true;
    batch = [];
    preview.replaceChildren();
    map.replaceChildren();
    message.textContent = '';
    try {
      const parsed = readCollectionCSV(await file.text());
      if (job !== revision) return;
      rows = parsed;
      map.innerHTML = rows[0]
        .map((label, i) => {
          const match = definitions.find((f) =>
            [f.id, f.label, schema?.name + ' / ' + f.label].some(
              (n) => norm(n) === norm(label.trim()),
            ),
          );
          return (
            '<label>' +
            esc(label || 'Column ' + (i + 1)) +
            '<select data-column="' +
            i +
            '">' +
            optionTag('', 'Skip column', '') +
            definitions.map((f) => optionTag(f.id, f.label, match?.id)).join('') +
            '</select></label>'
          );
        })
        .join('');
      review();
    } catch (e) {
      if (job === revision) message.textContent = e.message;
    }
  }
  function review() {
    save.disabled = true;
    preview.replaceChildren();
    batch = [];
    try {
      const columns = [...map.querySelectorAll('select')].map((s) =>
        definitions.find((f) => f.id === s.value),
      );
      const ids = columns.filter(Boolean).map((f) => f.id);
      if (!ids.includes('Title')) throw Error('Map one column to Title.');
      if (new Set(ids).size !== ids.length) throw Error('Use each destination field once.');
      batch = rows.slice(1).map((cells, i) => {
        const data = {};
        columns.forEach((f, j) => {
          if (!f) return;
          let v = cells[j].trim();
          if (f.id === 'Title' && !v) throw Error('Missing title on row ' + (i + 2) + '.');
          if (!v) return;
          if (f.type === 'number') {
            v = Number(v);
            if (!Number.isFinite(v)) throw Error('Invalid ' + f.label + ' on row ' + (i + 2) + '.');
          }
          if (f.type === 'checkbox') {
            if (!/^(true|false|yes|no|0|1)$/i.test(v))
              throw Error('Use yes or no on row ' + (i + 2) + '.');
            v = /^(true|yes|1)$/i.test(v);
          }
          if (f.type === 'date' && !validLoanDate(v))
            throw Error('Use YYYY-MM-DD on row ' + (i + 2) + '.');
          if (f.type === 'choice' && !f.choices.includes(v))
            throw Error(
              'Unknown ' +
                f.label +
                ' on row ' +
                (i + 2) +
                '. Choose ' +
                f.choices.join(', ') +
                '.',
            );
          data[f.id] = v;
        });
        return data;
      });
      message.textContent =
        batch.length + ' copies ready. Previewing the first ' + Math.min(batch.length, 5) + '.';
      preview.innerHTML = batch
        .slice(0, 5)
        .map(
          (d) =>
            '<article class="card item-card">' +
            (schema
              ? customCard(schema, d)
              : '<span class="card-cover">' +
                coverTile({ id: '', data: d }, d.Title || 'Untitled') +
                '</span><div class="card-text"><h3>' +
                esc(d.Title) +
                '</h3><p>' +
                esc(d.Author || '') +
                '</p></div>') +
            '</article>',
        )
        .join('');
      save.disabled = false;
    } catch (e) {
      batch = [];
      message.textContent = e.message;
    }
  }
  $('#csv-file').onchange = (e) => {
    if (e.target.files[0]) load(e.target.files[0]);
  };
  const drop = $('#csv-drop');
  drop.ondragover = (e) => e.preventDefault();
  drop.ondrop = (e) => {
    e.preventDefault();
    if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0]);
  };
  map.onchange = review;
  save.onclick = () => {
    if (!batch.length || save.disabled) return;
    const next = structuredClone(state),
      at = new Date().toISOString();
    for (const data of batch) {
      const r = { id: (schema ? 'item-' : 'copy-') + crypto.randomUUID(), data, deleted: false };
      if (schema) r.collectionId = schema.id;
      next.records.push(r);
      next.history.push({ id: r.id, at, action: 'CSV import' });
    }
    if (commit(next, 'import of ' + batch.length + ' copies into ' + (schema?.name || 'Books'))) {
      workDialog.close();
      options();
      render();
    }
  };
}
