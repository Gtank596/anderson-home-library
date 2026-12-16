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
 *
 * With two copies of one title side by side, the catalog may not say which was seen in
 * which place. The copies of that title that are here stand in those places, and a place
 * left over because a copy has since moved is counted with the others that have left.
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
  const name = (title) =>
    norm(title)
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  for (const row of [...rows]) {
    if (row.record) continue;
    const same = (r) => name(r.data.Title) === name(row.placement.title),
      copy = [...here.values()].find(same);
    if (copy) {
      row.record = copy;
      here.delete(copy.id);
    } else if (active().some(same)) {
      rows.splice(rows.indexOf(row), 1);
      left++;
    }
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
    '. Press a cubby to open it, and a spine to open the book. Unmatched observations stay separate from the physical-copy count.';
  if (typeof drawBookcase === 'function') drawBookcase(active(), $('#search').value);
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
