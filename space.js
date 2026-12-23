'use strict';
// How much room the library takes in the family's private repository.
//
// Every sync already asks GitHub about the repository and for its list of files, and both
// answers carry sizes: the whole repository's, and each file's. They are kept on this
// device as they pass (noteSpace). The two folders, `photos` and `history`, are measured
// only while Backups & sharing is open, and only when a folder has changed since it was
// last measured: one request each (family-sync.js). So a sync asks for nothing extra.
//
// What is kept, in the device's own notes, never shared:
//   { repo, at, repoKb, top: [[name, bytes]], folders: { history, photos },
//     measured: { history: { tree, count, bytes }, photos: { tree, count, bytes, largest } } }
// `folders` are the folders' fingerprints as last listed; `measured` what was counted and
// under which fingerprint. `largest` are the biggest photos: [[file name, bytes], ...].

// GitHub recommends that a repository stays under one gigabyte. It is advice, not a wall:
// nothing stops at it.
const spaceAdvised = 1024 ** 3;
const spaceLargest = 8;

/** A size in words: "640 bytes", "301 KB", "9.2 MB", "1.3 GB". */
function sizeWords(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1000) return n + (n === 1 ? ' byte' : ' bytes');
  const units = ['KB', 'MB', 'GB'];
  let value = n / 1024,
    unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return (value < 10 ? Math.round(value * 10) / 10 : Math.round(value)) + ' ' + units[unit];
}
/**
 * What a sync saw, added to what this device knew: the repository's size and its
 * top-level files, with what was measured in the folders kept while it is the same
 * repository. `meta` is GitHub's answer about the repository, `listing` its list of files.
 */
function spaceNoted(before, repo, meta, listing, at) {
  const kept = before && before.repo === repo ? before : null,
    files = Array.isArray(listing) ? listing : [],
    folder = (name) => files.find((f) => f.name === name && f.type === 'dir')?.sha ?? null;
  return {
    repo,
    at,
    repoKb: Number.isFinite(meta?.size) ? meta.size : (kept?.repoKb ?? null),
    top: files
      .filter((f) => f.type === 'file' && Number.isFinite(f.size))
      .map((f) => [f.name, f.size]),
    folders: { history: folder(historyFolder), photos: folder(photoFolder) },
    measured: kept?.measured || {},
  };
}
/** Which folders have changed since they were measured: ['history', 'photos'] at most. */
function spaceStale(space) {
  if (!space) return [];
  return ['history', 'photos'].filter((name) => {
    const had = space.measured?.[name];
    return !had || had.tree !== (space.folders?.[name] ?? null);
  });
}
/** A folder counted from GitHub's list of what is in it: { tree, count, bytes, largest }. */
function folderMeasured(sha, entries, belongs = () => true) {
  const files = (entries || []).filter(
    (f) => f.type === 'blob' && Number.isFinite(f.size) && belongs(f.path),
  );
  return {
    tree: sha,
    count: files.length,
    bytes: files.reduce((n, f) => n + f.size, 0),
    largest: [...files]
      .sort((a, b) => b.size - a.size || a.path.localeCompare(b.path))
      .slice(0, spaceLargest)
      .map((f) => [f.path, f.size]),
  };
}
/**
 * What there is to say about the space: { total, share, parts, largest, pending }.
 * `total` is the whole repository in bytes, or null when GitHub has not said; `share` is
 * how much of the advised gigabyte that is, from 0 to 1 and beyond; `parts` what is in it
 * now, as [{ key, label, count, bytes }], the biggest first; `pending` the folders not
 * measured yet.
 */
function spaceSummary(space, names = {}) {
  if (!space) return null;
  const sizeOf = (name) => (space.top || []).find(([n]) => n === name)?.[1],
    pending = spaceStale(space),
    part = (key, label, count, bytes) => ({ key, label, count, bytes }),
    folder = (name) => (pending.includes(name) ? null : space.measured[name]);
  const known = [names.shared, names.catalog],
    others = (space.top || []).filter(([n]) => !known.includes(n));
  const parts = [
    folder('photos') && part('photos', 'Photos', folder('photos').count, folder('photos').bytes),
    sizeOf(names.catalog) !== undefined &&
      part('catalog', 'The catalog', null, sizeOf(names.catalog)),
    sizeOf(names.shared) !== undefined &&
      part('library', 'Changes to the library', null, sizeOf(names.shared)),
    folder('history') &&
      part('history', 'History', folder('history').count, folder('history').bytes),
    others.length &&
      part(
        'other',
        'Other files',
        others.length,
        others.reduce((n, [, size]) => n + size, 0),
      ),
  ]
    .filter((p) => p && (p.bytes || p.key === 'photos'))
    .sort((a, b) => b.bytes - a.bytes);
  // GitHub's own figure lags, and is 0 for a while in a new repository: then what is in it
  // now is the better word.
  const held = parts.reduce((n, p) => n + p.bytes, 0),
    total = space.repoKb > 0 ? space.repoKb * 1024 : held || null;
  return {
    total,
    share: total === null ? null : total / spaceAdvised,
    parts,
    largest: folder('photos')?.largest || [],
    pending,
  };
}
/** The sentence under the heading. */
function spaceWords(summary) {
  if (!summary || summary.total === null)
    return 'GitHub has not said yet how big the repository is.';
  const share = summary.share,
    percent = share < 0.01 ? 'less than 1%' : 'about ' + Math.round(share * 100) + '%';
  return (
    'The family’s repository is about ' +
    sizeWords(summary.total) +
    ': ' +
    percent +
    ' of the 1 GB GitHub recommends staying under. ' +
    (share < 0.5
      ? 'There is plenty of room.'
      : share < 0.8
        ? 'More than half of that is used.'
        : share < 1
          ? 'It is getting close. Nothing stops at 1 GB, but it is a good time to look at the largest photos.'
          : 'It is past what GitHub recommends. Nothing stops working, but it is time to look at the largest photos.')
  );
}
/** What a photo file is a picture of: { label, id } with the copy to open, when there is one. */
function photoSubject(file, records) {
  const key = photoKeyFromFile(file) || '';
  if (key.startsWith('face-photo/')) return { label: 'A reader’s face', id: '' };
  if (key.startsWith('item-photo/')) {
    const record = records.find((r) => Object.values(r.data || {}).includes(key));
    return {
      label: record ? String(record.data.Title) : 'A photo nothing uses now',
      id: record?.id || '',
    };
  }
  const cut = key.lastIndexOf('/'),
    record = records.find((r) => r.id === key.slice(0, cut));
  return {
    label: record
      ? String(record.data.Title) + ' · ' + key.slice(cut + 1).toLowerCase()
      : 'A photo of a copy this device does not have',
    id: record?.id || '',
  };
}

// ---- On the page ----------------------------------------------------------------------------
const spaceNames = { shared: sharedFile, catalog: 'anderson-library-catalog.json' };
/** Called by the sync with what GitHub just told it. */
function noteSpace(repo, meta, listing) {
  setDevicePref(
    'space',
    spaceNoted(devicePref('space'), repo, meta, listing, new Date().toISOString()),
  );
  drawSpace();
  spaceLook();
}
let spaceBusy = false,
  spaceTried = 0;
function drawSpace() {
  const card = $('#space-card');
  if (!card) return;
  const space = devicePref('space'),
    summary = spaceSummary(space, spaceNames);
  card.hidden = appLocked || !summary;
  if (card.hidden) return;
  $('#space-words').textContent = spaceWords(summary);
  const meter = $('#space-meter');
  meter.hidden = summary.total === null;
  // A sliver still shows when almost nothing is used.
  $('#space-fill').style.width = Math.min(100, Math.max(1.5, (summary.share || 0) * 100)) + '%';
  meter.dataset.level = summary.share >= 1 ? 'over' : summary.share >= 0.8 ? 'close' : 'fine';
  meter.setAttribute(
    'aria-label',
    summary.total === null ? '' : sizeWords(summary.total) + ' of the 1 GB GitHub recommends',
  );
  const most = Math.max(1, ...summary.parts.map((p) => p.bytes));
  $('#space-parts').innerHTML = summary.parts
    .map(
      (p) =>
        '<li><span class="space-name">' +
        esc(p.label) +
        (p.count !== null
          ? ' <small>' +
            p.count +
            (p.key === 'photos' ? '' : p.count === 1 ? ' file' : ' files') +
            '</small>'
          : '') +
        '</span><span class="space-bar" aria-hidden="true"><span data-share="' +
        (p.bytes / most).toFixed(4) +
        '"></span></span><span class="space-size">' +
        esc(sizeWords(p.bytes)) +
        '</span></li>',
    )
    .join('');
  for (const bar of $('#space-parts').querySelectorAll('[data-share]'))
    bar.style.width = Math.max(1, Number(bar.dataset.share) * 100) + '%';
  const largest = summary.largest.filter(([, size]) => size > 0);
  $('#space-largest').hidden = !largest.length;
  $('#space-largest-list').innerHTML = largest
    .map(([file, size]) => {
      const subject = photoSubject(file, state.records);
      return (
        '<li>' +
        (subject.id
          ? '<button type="button" class="copy-link" data-copy="' +
            esc(subject.id) +
            '">' +
            esc(subject.label) +
            '</button>'
          : '<span>' + esc(subject.label) + '</span>') +
        ' <small>' +
        esc(sizeWords(size)) +
        '</small></li>'
      );
    })
    .join('');
  $('#space-said').textContent = spaceBusy
    ? 'Measuring…'
    : summary.pending.length
      ? 'The ' +
        summary.pending.join(' and ') +
        ' folder' +
        (summary.pending.length > 1 ? 's have' : ' has') +
        ' changed since it was measured.'
      : space.at
        ? 'Measured ' + agoWords(space.at) + '.'
        : '';
  // What this device itself keeps, as the browser estimates it.
  if (navigator.storage?.estimate)
    navigator.storage
      .estimate()
      .then(({ usage }) => {
        $('#space-device').textContent = Number.isFinite(usage)
          ? 'On this device the library takes about ' + sizeWords(usage) + '.'
          : '';
      })
      .catch(() => {});
}
/** Measures the folders that changed, when the page that shows them is open. */
async function spaceLook(force = false) {
  if (spaceBusy || typeof measureSpace !== 'function') return;
  // Unasked, it looks only while the page is open, and not again straight after a failure.
  if (
    !force &&
    (view !== 'backup' ||
      appLocked ||
      Date.now() - spaceTried < 60000 ||
      !spaceStale(devicePref('space')).length)
  )
    return;
  spaceBusy = true;
  drawSpace();
  let problem = '';
  try {
    await measureSpace(force);
  } catch (error) {
    spaceTried = Date.now();
    problem =
      error instanceof TypeError
        ? 'GitHub could not be reached.'
        : 'It could not be measured: ' + error.message;
  }
  spaceBusy = false;
  drawSpace();
  if (problem) $('#space-said').textContent = problem;
}
$('#space-measure').onclick = () => spaceLook(true);
$('#space-largest-list').onclick = (e) => {
  const id = e.target.closest('[data-copy]')?.dataset.copy;
  if (id) detail(id);
};
