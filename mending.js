'use strict';
// Mending: the Archive, where a copy that was archived can be found and brought back, and
// "Put it back", which undoes one past change from the history.
//
// Neither rewrites the history. Bringing a copy back is an entry of its own ("restore"),
// and a change put back is recorded as the opposite change made today: a move back is a
// move, a loan taken back is a return. So every device reads it as it reads anything else,
// and the message that follows offers Undo like any other change.
//
// A change can be put back only while the copy is still as that change left it. A book
// moved to P12 last week and to G04 yesterday is no longer where last week's move put it,
// so last week's move has nothing to put back; yesterday's has.

// ---- The Archive ---------------------------------------------------------------------------

/**
 * The archived copies, the latest first: [{ record, at, by, into }]. `at` and `by` are
 * when it was archived and on which device, as far as the history says; `into` is the
 * entry it was merged into, when it was a double.
 */
function archivedCopies(records, history) {
  const last = new Map(),
    byId = new Map(records.map((r) => [r.id, r]));
  for (const h of history) {
    if (!h || h.action !== 'archive' || typeof h.at !== 'string') continue;
    const old = last.get(h.id);
    if (!old || old.at < h.at) last.set(h.id, h);
  }
  return records
    .filter((r) => r.deleted && !r.historicalOnly)
    .map((record) => {
      const h = last.get(record.id),
        into = (h?.into && byId.get(h.into)) || null;
      return {
        record,
        at: h?.at || '',
        by: typeof h?.by === 'string' ? h.by : '',
        into: into && !into.deleted ? into : null,
      };
    })
    .sort(
      (a, b) =>
        b.at.localeCompare(a.at) ||
        String(a.record.data.Title || '').localeCompare(String(b.record.data.Title || '')),
    );
}
/** The library with one archived copy back in it, or null when it is not in the Archive. */
function withCopyRestored(library, id, at) {
  const next = structuredClone(library),
    copy = next.records.find((r) => r.id === id);
  if (!copy || !copy.deleted || copy.historicalOnly) return null;
  copy.deleted = false;
  next.history.push({ id, at, action: 'restore' });
  return next;
}
/** The library with one copy archived, or null when it cannot be: gone already, or lent. */
function withCopyArchived(library, id, at) {
  const next = structuredClone(library),
    copy = next.records.find((r) => r.id === id);
  if (!copy || copy.deleted || copy.historicalOnly || copy.loan) return null;
  copy.deleted = true;
  next.history.push({ id, at, action: 'archive', before: structuredClone(copy.data) });
  return next;
}

// ---- Putting one change back ------------------------------------------------------------------

/** The same value, whatever order its parts were written in; nothing and null are the same. */
const stableText = (value) =>
  JSON.stringify(value, (key, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)))
      : x,
  ) ?? 'null';
const sameValue = (a, b) => stableText(a ?? null) === stableText(b ?? null);
const sameLoan = (a, b) =>
  !!a && !!b && a.borrower === b.borrower && a.date === b.date && (a.due || '') === (b.due || '');
/**
 * Stands a copy where words say: "Pretty Side · P12" for a book, a location for anything
 * else. A book takes the area and code of another book that stands there, when there is
 * one; otherwise the words are read as "area · code".
 */
function placeCopy(library, copy, place) {
  if (copy.collectionId) {
    const key = copy.data.location
      ? 'location'
      : (typeof inventoryLocationKey === 'function' && inventoryLocationKey(copy)) || 'location';
    if (!place || place === 'Location unrecorded') delete copy.data[key];
    else copy.data[key] = place;
    return;
  }
  if (!place || place === 'Shelf unrecorded' || place === 'no recorded shelf') {
    copy.data['Shelf Area'] = '';
    copy.data['Shelf Code'] = '';
    return;
  }
  const other = library.records.find(
    (r) => !r.collectionId && r.id !== copy.id && homeShelf(r) === place,
  );
  if (other) {
    copy.data['Shelf Area'] = other.data['Shelf Area'];
    copy.data['Shelf Code'] = other.data['Shelf Code'];
    return;
  }
  const parts = place.split(' · ');
  if (parts.length > 1) {
    copy.data['Shelf Area'] = parts[0];
    copy.data['Shelf Code'] = parts.slice(1).join(' · ');
  } else if (
    library.records.some((r) => !r.collectionId && r.data['Shelf Area'] === place) ||
    / side$|^misplaced$/i.test(place)
  ) {
    copy.data['Shelf Area'] = place;
    copy.data['Shelf Code'] = null;
  } else {
    copy.data['Shelf Area'] = '';
    copy.data['Shelf Code'] = place;
  }
}
/** A field's value in a few words, for saying what it goes back to. */
const valueWords = (value) =>
  value === null || value === undefined || value === ''
    ? 'nothing'
    : '“' + (String(value).length > 40 ? String(value).slice(0, 39) + '…' : String(value)) + '”';
/**
 * What putting one history entry back would do to the library as it is now:
 * { words, apply } where apply(next, at) changes a copy of the library; { refused } with
 * the reason it cannot be put back any more; or null for an entry of a kind that is never
 * put back (a shelf check, a note to a parent, an undo).
 */
function backPlan(library, entry) {
  if (!entry || typeof entry !== 'object' || !entry.id) return null;
  const copy = library.records.find((r) => r.id === entry.id);
  if (!copy || copy.historicalOnly) return null;
  const id = copy.id,
    t = typeof copyTitle === 'function' ? copyTitle(copy) : copy.data.Title || 'this copy',
    find = (next) => next.records.find((r) => r.id === id),
    no = (why) => ({ refused: why }),
    archived = () => no(t + ' is in the Archive now.'),
    // Whether the copy has left for the Archive or come back from it after this entry:
    // only the latest of those is put back, so that one copy has one such button.
    comings = ['add', 'add item', 'restore', 'archive'],
    since = () =>
      typeof entry.at === 'string' &&
      library.history.some(
        (h) =>
          h &&
          h.id === id &&
          comings.includes(h.action) &&
          typeof h.at === 'string' &&
          h.at > entry.at,
      );
  switch (entry.action) {
    case 'move shelf': {
      if (typeof entry.before !== 'string' || !entry.before || entry.before === entry.after)
        return null;
      if (copy.deleted) return archived();
      const now = homeShelf(copy);
      if (now !== entry.after) return no(t + ' has moved again since: it is at ' + now + ' now.');
      return {
        words: 'Move ' + t + ' from ' + now + ' back to ' + entry.before,
        apply(next, at) {
          const r = find(next);
          placeCopy(next, r, entry.before);
          next.history.push({ id, action: 'move shelf', at, before: now, after: homeShelf(r) });
        },
      };
    }
    case 'edit':
    case 'edit item': {
      const whole = (x) => x && typeof x === 'object' && !Array.isArray(x);
      if (!whole(entry.before) || !whole(entry.after)) return null;
      const fields = changedFields(entry.before, entry.after);
      if (!fields.length) return null;
      if (copy.deleted) return archived();
      const clash = fields.filter((f) => !sameValue(copy.data[f], entry.after[f]));
      if (clash.length)
        return no(
          t +
            ' has been edited again since (' +
            clash.slice(0, 3).join(', ') +
            (clash.length > 3 ? ' and more' : '') +
            ').',
        );
      return {
        words:
          fields.length === 1
            ? 'Change the ' +
              fields[0] +
              ' of ' +
              t +
              ' back to ' +
              valueWords(entry.before[fields[0]])
            : 'Change ' +
              fields.slice(0, 3).join(', ') +
              (fields.length > 3 ? ' and ' + (fields.length - 3) + ' more' : '') +
              ' of ' +
              t +
              ' back',
        apply(next, at) {
          const r = find(next),
            before = structuredClone(r.data);
          for (const f of fields)
            if (entry.before[f] === undefined) delete r.data[f];
            else r.data[f] = structuredClone(entry.before[f]);
          next.history.push({
            id,
            at,
            action: entry.action,
            before,
            after: structuredClone(r.data),
          });
        },
      };
    }
    case 'add':
    case 'add item':
    case 'restore': {
      if (copy.deleted) return no(t + ' is already in the Archive.');
      if (since()) return no(t + ' has been to the Archive and back since.');
      if (copy.loan) return no(t + ' is out on loan to ' + copy.loan.borrower + '.');
      return {
        words: 'Put ' + t + ' in the Archive',
        apply(next, at) {
          const r = find(next);
          r.deleted = true;
          next.history.push({ id, at, action: 'archive', before: structuredClone(r.data) });
        },
      };
    }
    case 'archive': {
      if (!copy.deleted) return no(t + ' is already back.');
      if (since()) return no(t + ' has been archived again since.');
      return {
        words: 'Bring ' + t + ' back from the Archive',
        apply(next, at) {
          find(next).deleted = false;
          next.history.push({ id, at, action: 'restore' });
        },
      };
    }
    case 'lend': {
      if (!entry.after?.borrower) return null;
      if (!copy.loan) return no(t + ' has come back since.');
      if (!sameLoan(copy.loan, entry.after)) {
        // The same loan with another day to be back is still that loan.
        if (copy.loan.borrower !== entry.after.borrower || copy.loan.date !== entry.after.date)
          return no(t + ' has been lent again since.');
      }
      return {
        words: 'Take ' + t + ' back from ' + copy.loan.borrower,
        apply(next, at) {
          const r = find(next),
            before = r.loan;
          delete r.loan;
          next.history.push({ id, action: 'return', at, before, after: null });
        },
      };
    }
    case 'return': {
      if (!entry.before?.borrower || !entry.before.date) return null;
      if (copy.deleted) return archived();
      if (copy.loan) return no(t + ' is out on loan to ' + copy.loan.borrower + ' now.');
      return {
        words:
          'Put ' +
          t +
          ' back on loan to ' +
          entry.before.borrower +
          ', as lent ' +
          entry.before.date,
        apply(next, at) {
          const r = find(next);
          r.loan = structuredClone(entry.before);
          next.history.push({ id, action: 'lend', at, after: r.loan });
        },
      };
    }
    case 'loan due date': {
      if (!entry.before?.borrower) return null;
      if (!copy.loan) return no(t + ' has come back since.');
      if (!sameLoan(copy.loan, entry.after))
        return no('The day ' + t + ' is due back has been changed again since.');
      return {
        words: entry.before.due
          ? 'Make ' + t + ' due back ' + entry.before.due + ' again'
          : 'Take the day it is due back off ' + t,
        apply(next, at) {
          const r = find(next),
            before = r.loan;
          r.loan = structuredClone(entry.before);
          next.history.push({ id, action: 'loan due date', at, before, after: r.loan });
        },
      };
    }
    case 'reader note': {
      if (!Array.isArray(entry.before) || !Array.isArray(entry.after)) return null;
      const keyed = (list) => new Map((list || []).map((n) => [readerKey(n.name), n])),
        was = keyed(entry.before),
        then = keyed(entry.after),
        now = keyed(copy.readers),
        changed = [...new Set([...was.keys(), ...then.keys()])].filter(
          (key) => !sameValue(was.get(key), then.get(key)),
        );
      if (!changed.length) return null;
      if (copy.deleted) return archived();
      const nameOf = (key) => (then.get(key) || was.get(key)).name;
      const clash = changed.filter((key) => !sameValue(now.get(key), then.get(key)));
      if (clash.length)
        return no(nameOf(clash[0]) + ' has said something else about ' + t + ' since.');
      return {
        words:
          'Put what ' + changed.map(nameOf).join(' and ') + ' said about ' + t + ' back as it was',
        apply(next, at) {
          const r = find(next),
            before = r.readers || [];
          r.readers = [
            ...before.filter((n) => !changed.includes(readerKey(n.name))),
            ...changed.filter((key) => was.has(key)).map((key) => structuredClone(was.get(key))),
          ];
          next.history.push({ id, action: 'reader note', at, before, after: r.readers });
        },
      };
    }
  }
  return null;
}
/**
 * Several entries put back at once, the latest first, each against the library as the
 * ones before it left it: { next, done, left }. `done` are the words of what was put back,
 * `left` the reasons for what could not be; `next` is null when nothing was.
 */
function putBack(library, entries, at) {
  const next = structuredClone(library),
    done = [],
    left = [];
  const latestFirst = [...entries].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  for (const entry of latestFirst) {
    const plan = backPlan(next, entry);
    if (plan?.apply) {
      plan.apply(next, at);
      done.push(plan.words);
    } else if (plan?.refused) left.push(plan.refused);
  }
  return { next: done.length ? next : null, done, left };
}

// ---- On the pages ------------------------------------------------------------------------------

const mendingParent = () => typeof deviceIsParent !== 'function' || deviceIsParent();
// The entries behind each "Put it back" button on the page, by the button's key.
const backRows = new Map();
/** The button under a line of the history, or '' when nothing of it can be put back. */
function backButton(row) {
  if (!mendingParent() || !row?.entries?.length) return '';
  let can = 0;
  for (const entry of row.entries) if (backPlan(state, entry)?.apply) can++;
  if (!can) return '';
  if (backRows.size > 4000) backRows.clear();
  backRows.set(row.key, row.entries);
  return (
    ' <button type="button" class="back-button" data-back="' +
    esc(row.key) +
    '">' +
    (row.entries.length === 1 ? 'Put it back' : can === 1 ? 'Put 1 back' : 'Put ' + can + ' back') +
    '</button>'
  );
}
/** Shows what putting these entries back would do, and does it when asked. */
function askPutBack(entries) {
  if (typeof parentOnly === 'function' && parentOnly('Putting a change back')) return;
  const { done, left } = putBack(state, entries, new Date().toISOString());
  const lines = (items, limit) =>
    '<ul>' +
    items
      .slice(0, limit)
      .map((words) => '<li>' + esc(words) + '.</li>')
      .join('') +
    (items.length > limit ? '<li>and ' + (items.length - limit) + ' more.</li>' : '') +
    '</ul>';
  openWorkbench(
    'Put it back',
    '<div class="put-back">' +
      (done.length
        ? '<p>This will:</p>' + lines(done, 12)
        : '<p>Nothing of this can be put back any more.</p>') +
      (left.length
        ? '<details' +
          (done.length ? '' : ' open') +
          '><summary>' +
          left.length +
          (left.length === 1 ? ' is' : ' are') +
          ' left as ' +
          (left.length === 1 ? 'it is' : 'they are') +
          '</summary>' +
          lines(
            left.map((why) => why.replace(/\.$/, '')),
            12,
          ) +
          '</details>'
        : '') +
      '<p class="small">It is recorded as a change made today, and the message that follows can undo it.</p>' +
      (done.length
        ? '<p><button type="button" id="put-back-go">' +
          (done.length === 1 ? 'Put it back' : 'Put ' + done.length + ' back') +
          '</button></p>'
        : '') +
      '</div>',
  );
  const go = $('#put-back-go');
  if (go)
    go.onclick = () => {
      // Worked out again: the library may have changed while this was open.
      const again = putBack(state, entries, new Date().toISOString());
      if (!again.next) return workDialog.close();
      const n = again.done.length,
        opened = $('#detail').open && entries[0]?.id;
      if (
        commit(
          again.next,
          'putting back of ' + n + (n === 1 ? ' change' : ' changes'),
          n === 1 ? again.done[0] + ': done.' : n + ' changes put back.',
        )
      ) {
        workDialog.close();
        if (typeof options === 'function') options();
        render();
        if (opened) detail(opened);
      }
    };
}
document.addEventListener('click', (e) => {
  const button = e.target.closest?.('[data-back]');
  if (!button) return;
  const entries = backRows.get(button.dataset.back);
  if (entries) askPutBack(entries);
});

let archiveLimit = 30;
/** The Archive, at the top of Corrections & archives. */
function drawArchive() {
  const list = $('#archive-list');
  if (!list) return;
  const all = archivedCopies(state.records, state.history),
    text = norm($('#archive-find').value.trim()),
    shown = text
      ? all.filter((a) =>
          norm(
            [copyTitle(a.record), a.record.data.Author, a.record.data.ISBN, homeShelf(a.record)]
              .filter(Boolean)
              .join(' '),
          ).includes(text),
        )
      : all,
    parent = mendingParent();
  $('#archive-find-label').hidden = all.length < 8;
  $('#archive-summary').textContent = !all.length
    ? 'Nothing is in the Archive. A copy you archive, or a double you merge, waits here and can be brought back.'
    : (all.length === 1 ? '1 copy is' : all.length + ' copies are') +
      ' in the Archive' +
      (text ? ', ' + shown.length + ' of them found' : '') +
      '. Each keeps its details, its history and its photos, and can be brought back.';
  const when = (a) =>
    a.at
      ? new Date(a.at).toLocaleDateString(undefined, {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        })
      : '';
  list.innerHTML = shown
    .slice(0, archiveLimit)
    .map((a) => {
      const r = a.record,
        kind = r.collectionId ? catalogSchema(r.collectionId)?.name : '';
      return (
        '<li><div><button type="button" class="copy-link" data-copy="' +
        esc(r.id) +
        '">' +
        esc(copyTitle(r)) +
        '</button><small>' +
        esc(
          [
            kind,
            !r.collectionId && r.data.Author,
            / unrecorded$/.test(homeShelf(r)) ? '' : homeShelf(r),
            a.into
              ? 'merged into ' + copyTitle(a.into) + ' at ' + homeShelf(a.into)
              : a.at
                ? 'archived'
                : 'archived, the day is not on record',
            when(a),
            a.by,
          ]
            .filter(Boolean)
            .join(' · '),
        ) +
        '</small></div>' +
        (parent
          ? '<button type="button" class="chip" data-restore="' +
            esc(r.id) +
            '">Bring back</button>'
          : '') +
        '</li>'
      );
    })
    .join('');
  $('#archive-more').hidden = shown.length <= archiveLimit;
}
/** Brings one copy back from the Archive, and says so. */
function restoreCopy(id) {
  if (typeof parentOnly === 'function' && parentOnly('Bringing a copy back')) return false;
  const next = withCopyRestored(state, id, new Date().toISOString());
  if (!next) return false;
  const copy = next.records.find((r) => r.id === id),
    title = copyTitle(copy);
  if (!commit(next, 'bringing back of ' + title, title + ' is back, at ' + homeShelf(copy) + '.'))
    return false;
  if (typeof options === 'function') options();
  render();
  return true;
}
/** Archives something from another collection, after asking. */
function archiveItem(id) {
  if (typeof parentOnly === 'function' && parentOnly('Archiving')) return false;
  const copy = state.records.find((r) => r.id === id);
  if (!copy) return false;
  if (copy.loan) {
    toast(copyTitle(copy) + ' is out on loan. Mark it returned first.');
    return false;
  }
  if (
    !confirm(
      'Archive “' +
        copyTitle(copy) +
        '”? It leaves the collection and waits in the Archive, under Settings, where it can be brought back.',
    )
  )
    return false;
  const next = withCopyArchived(state, id, new Date().toISOString());
  if (!next || !commit(next, 'archiving of ' + copyTitle(copy), 'Archived.')) return false;
  if (typeof options === 'function') options();
  render();
  return true;
}
if ($('#archive-list')) {
  $('#archive-list').onclick = (e) => {
    const back = e.target.closest('[data-restore]'),
      open = e.target.closest('[data-copy]');
    if (back) restoreCopy(back.dataset.restore);
    else if (open) detail(open.dataset.copy);
  };
  $('#archive-find').oninput = () => {
    archiveLimit = 30;
    drawArchive();
  };
  $('#archive-more').onclick = () => {
    archiveLimit += 30;
    drawArchive();
  };
}
