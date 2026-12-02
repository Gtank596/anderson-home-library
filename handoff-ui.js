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
function migrateHandoff(saved) {
  if (saved.catalogRevision === HANDOFF.revision) return saved;
  const next = structuredClone(saved);
  // null marks a library started on this device before any catalog was loaded.
  const startedEmpty = saved.catalogRevision === null;
  next.handoffConflicts = next.handoffConflicts || [];
  for (const incoming of HANDOFF.records) {
    const existing = next.records.find((r) => r.id === incoming.id);
    const baseline = LIBRARY_DATA.books.find((b) => 'source-row-' + b._source_row === incoming.id);
    if (!existing) {
      // A missing original ID in a personal backup is not silently reintroduced.
      if (!baseline || startedEmpty) next.records.push(structuredClone(incoming));
      continue;
    }
    const before = structuredClone(existing.data);
    if (incoming.historicalOnly) existing.historicalOnly = true;
    for (const [field, value] of Object.entries(incoming.data)) {
      const old = baseline?.[field] ?? null,
        local = existing.data[field] ?? null;
      if (JSON.stringify(value) === JSON.stringify(old)) continue;
      if (JSON.stringify(local) === JSON.stringify(old))
        existing.data[field] = structuredClone(value);
      else if (JSON.stringify(local) !== JSON.stringify(value))
        next.handoffConflicts.push({
          id: existing.id,
          Title: existing.data.Title,
          Field: field,
          'Your value': local,
          'Handoff value': value,
          Status: 'Local value preserved',
        });
    }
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
function renderHandoff() {
  $('#shelf-map').hidden = view !== 'pretty';
  $('#shelf-map-note').textContent =
    HANDOFF.placements.length +
    ' current placements' +
    (HANDOFF.revision ? ', confirmed ' + HANDOFF.revision : '') +
    '. Read cubbies left to right, top to bottom. Open a cubby for its books. Unmatched observations stay separate from the physical-copy count.';
  const query = $('#search').value;
  $('#shelf-map-grid').innerHTML = Array.from({ length: 24 }, (_, i) => {
    const code = 'P' + String(i + 1).padStart(2, '0');
    const all = HANDOFF.placements.filter((x) => x.position === code);
    const rows = all.filter(
      (x) => !query || norm(Object.values(x).join(' ')).includes(norm(query)),
    );
    return `<details class="cubby" data-shelf="${code}"><summary>${code} <span>${all.length} placements</span></summary><ol>${rows.map((x) => `<li ${x.sequence ? `value="${x.sequence}"` : ''}>${x.copy_id ? `<button class="placement-link" data-copy="${esc(x.copy_id)}">${esc(x.title)}</button>` : `<strong>${esc(x.title)}</strong>`}<small>${esc(x.binding)}${x.sequence === null ? ' · within-cubby order unconfirmed' : ''}${x.edition_or_cover ? ' · ' + esc(x.edition_or_cover) : ''}</small>${x.review ? `<p class="small">${esc(x.review)}</p>` : ''}</li>`).join('') || '<li>No search matches</li>'}</ol></details>`;
  }).join('');
  $('#shelf-map-grid')
    .querySelectorAll('[data-copy]')
    .forEach((b) => (b.onclick = () => detail(b.dataset.copy)));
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
