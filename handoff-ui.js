'use strict';
// The catalog on this device (see boot.js) holds the original books and, apart
// from them, only what the dated handoff changed (HANDOFF_OVERLAY). The full
// records, and the field-by-field list of changes, are rebuilt here from the two.
// With no catalog on the device, all of this is empty.
const HANDOFF = (() => {
  const { revision, rows, historicalOnly, added, ...rest } = HANDOFF_OVERLAY;
  const records = [],
    changes = [];
  for (const book of LIBRARY_DATA.books) {
    const row = book._source_row,
      id = 'source-row-' + row;
    // Changed fields keep their place; fields the handoff introduced follow in its order.
    const data = { ...book, ...rows[row] };
    records.push({
      id,
      data,
      deleted: false,
      ...(historicalOnly.includes(row) ? { historicalOnly: true } : {}),
    });
    for (const [field, value] of Object.entries(data)) {
      const before = book[field] ?? null;
      if (value !== before)
        changes.push({
          'Copy ID': id,
          Title: data.Title,
          Field: field,
          Before: before,
          After: value,
          Evidence: revision + ' full handoff',
        });
    }
  }
  return {
    revision,
    records: [...records, ...added],
    placements: rest.placements,
    changes,
    review: rest.review,
    ownerDetails: rest.ownerDetails,
    displayNotes: rest.displayNotes,
    directOwnerConfirmation: rest.directOwnerConfirmation,
    identityGroups: rest.identityGroups,
  };
})();
/**
 * Brings one copy's fields up to the current catalog.
 * `was` holds the copy's fields as the catalog it was based on had them, and `now` as
 * the current catalog has them. A field takes the catalog's new value where the copy
 * still held the old one. Where the copy holds something else, that is the reader's own
 * edit: it is kept, and returned in the list of fields that differ from the catalog.
 */
function upgradeFields(data, was, now) {
  const same = (x, y) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null);
  const kept = [];
  for (const [field, value] of Object.entries(now)) {
    if (same(value, was[field])) continue;
    if (same(data[field], was[field])) data[field] = structuredClone(value);
    else if (!same(data[field], value))
      kept.push({ field, mine: data[field] ?? null, catalog: value });
  }
  return kept;
}
/**
 * Brings a device's saved copies up to the catalog now loaded.
 * `previous` is the list of copies as the catalog they were based on had them, when this
 * device still has it; without it, the original records stand in for that catalog.
 * `force` updates even when the catalog's date is unchanged (a corrected catalog).
 */
function migrateHandoff(saved, previous = null, force = false) {
  if (!force && saved.catalogRevision === HANDOFF.revision) return saved;
  const next = structuredClone(saved);
  // null marks a library started on this device before any catalog was loaded.
  const startedEmpty = saved.catalogRevision === null;
  const earlier = previous ? new Map(previous.map((r) => [r.id, r])) : null;
  next.handoffConflicts = next.handoffConflicts || [];
  for (const incoming of HANDOFF.records) {
    const existing = next.records.find((r) => r.id === incoming.id);
    const baseline = LIBRARY_DATA.books.find((b) => 'source-row-' + b._source_row === incoming.id);
    if (!existing) {
      // A copy the reader removed from an older save is not silently brought back.
      // A copy that is new in this catalog is added.
      if (!baseline || startedEmpty || (earlier && !earlier.has(incoming.id)))
        next.records.push(structuredClone(incoming));
      continue;
    }
    const before = structuredClone(existing.data);
    if (incoming.historicalOnly) existing.historicalOnly = true;
    const was = earlier?.get(incoming.id)?.data ?? baseline ?? {};
    for (const { field, mine, catalog } of upgradeFields(existing.data, was, incoming.data))
      next.handoffConflicts.push({
        id: existing.id,
        Title: existing.data.Title,
        Field: field,
        'Your value': mine,
        'Handoff value': catalog,
        Status: 'Local value preserved',
      });
    if (JSON.stringify(before) !== JSON.stringify(existing.data))
      next.history.push({
        id: existing.id,
        at: HANDOFF.revision,
        action: 'handoff update',
        before,
        after: structuredClone(existing.data),
      });
  }
  next.catalogRevision = HANDOFF.revision;
  return next;
}
/**
 * What one Pretty Side cubby holds now: { rows, copies, unmatched, left }.
 * The catalog's placements give the order the books were seen in. A copy counts as here
 * while its own shelf code says so, so a book moved in the app leaves its old cubby and
 * joins its new one. Each row is { placement, record }: an observation that was never
 * matched to a copy has no record, and a copy that arrived since has no placement.
 */
function cubbyContents(code, records) {
  const here = new Map(records.filter((r) => r.data['Shelf Code'] === code).map((r) => [r.id, r]));
  const placed = HANDOFF.placements.filter((x) => x.position === code);
  const rows = [];
  let left = 0;
  for (const placement of placed) {
    if (!placement.copy_id) rows.push({ placement });
    else if (here.has(placement.copy_id)) {
      rows.push({ placement, record: here.get(placement.copy_id) });
      here.delete(placement.copy_id);
    } else left++;
  }
  for (const record of [...here.values()].sort((x, y) =>
    String(x.data.Title).localeCompare(String(y.data.Title), undefined, { numeric: true }),
  ))
    rows.push({ record });
  return {
    rows,
    copies: rows.filter((row) => row.record).length,
    unmatched: rows.filter((row) => !row.record).length,
    left,
  };
}
function renderHandoff() {
  $('#shelf-map').hidden = view !== 'pretty';
  $('#shelf-map-note').textContent =
    HANDOFF.placements.length +
    ' placements' +
    (HANDOFF.revision ? ' confirmed ' + HANDOFF.revision : '') +
    '. Read cubbies left to right, top to bottom. Open a cubby for its books. Unmatched observations stay separate from the physical-copy count.';
  const query = $('#search').value;
  const grid = $('#shelf-map-grid');
  // Redrawing must not close the cubbies someone has open.
  const open = new Set([...grid.querySelectorAll('details[open]')].map((d) => d.dataset.shelf));
  const records = active();
  grid.innerHTML = Array.from({ length: 24 }, (_, i) => {
    const code = 'P' + String(i + 1).padStart(2, '0');
    const { rows, copies, unmatched, left } = cubbyContents(code, records);
    const shown = rows.filter(
      ({ placement, record }) =>
        !query ||
        (placement && norm(Object.values(placement).join(' ')).includes(norm(query))) ||
        (record && matches(record.data, query)),
    );
    return `<details class="cubby" data-shelf="${code}"${open.has(code) ? ' open' : ''}><summary>${code} <span>${copies} ${copies === 1 ? 'copy' : 'copies'}${unmatched ? ' · ' + unmatched + ' unmatched' : ''}</span></summary><ol>${
      shown
        .map(({ placement: x, record }) => {
          const title = record?.data.Title || x.title;
          return `<li ${x?.sequence ? `value="${x.sequence}"` : ''}>${record ? `<button class="placement-link" data-copy="${esc(record.id)}">${esc(title)}</button>` : `<strong>${esc(title)}</strong>`}<small>${esc(x?.binding || (record ? binding(record.data) : ''))}${record?.loan ? ' · out on loan' : ''}${!x ? ' · placed here since the shelves were last confirmed' : x.sequence === null ? ' · within-cubby order unconfirmed' : ''}${x?.edition_or_cover ? ' · ' + esc(x.edition_or_cover) : ''}</small>${x?.review ? `<p class="small">${esc(x.review)}</p>` : ''}</li>`;
        })
        .join('') || `<li>${query ? 'No search matches' : 'Nothing here'}</li>`
    }</ol>${left ? `<p class="small">${left} ${left === 1 ? 'copy' : 'copies'} confirmed here ${left === 1 ? 'has' : 'have'} since moved.</p>` : ''}</details>`;
  }).join('');
  grid.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = () => detail(b.dataset.copy)));
  $('#handoff-review').innerHTML = HANDOFF.review
    .map(
      (r) =>
        `<details class="history-row"><summary>${esc(r.Position || 'Catalog')} · ${esc(r.Title)}</summary>${dl(r)}</details>`,
    )
    .join('');
  $('#local-conflicts').innerHTML = (state.handoffConflicts || []).length
    ? '<h3>Browser edits preserved</h3><p>These personal values differ from the handoff. Review them before editing a copy.</p>' +
      state.handoffConflicts.map((r) => dl(r)).join('')
    : '';
}

/** Opens the Pretty Side with a copy's cubby open and pointed out. */
function showOnMap(id) {
  const copy = state.records.find((r) => r.id === id),
    code = copy?.data['Shelf Code'];
  if (!copy || !code) return;
  if ($('#detail').open) $('#detail').close();
  navigate('pretty');
  // With nothing narrowing the page, the cubby lists everything in it.
  applyQuery({ sort: $('#sort').value });
  const cubby = [...$('#shelf-map-grid').querySelectorAll('.cubby')].find(
    (c) => c.dataset.shelf === code,
  );
  if (!cubby) return;
  cubby.open = true;
  cubby.classList.add('found');
  for (const link of cubby.querySelectorAll('[data-copy]'))
    if (link.dataset.copy === id) link.classList.add('found');
  cubby.scrollIntoView({ block: 'center' });
  toast((copy.data.Title || 'This copy') + ' is in ' + code + '.');
}
