'use strict';
(() => {
  let session = null,
    busy = false;
  const catalogFile = 'anderson-library-catalog.json';
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const defaults = new Map(HANDOFF.records.map((r) => [r.id, r]));
  // A sync waits while something is being filled in. The panel about syncing is no reason to,
  // and while shelving by scanning a whole shelf is shared at once (shelve.js).
  const dialogInTheWay = () =>
    [...document.querySelectorAll('dialog[open]')].some((d) =>
      d.id === 'shelve' ? shelveHoldsSync() : d.id !== 'sync-dialog',
    );
  const notice = (message) => {
    $('#sync-status').textContent = message;
  };
  // `parts` holds the other shared lists by name (see sharedParts in app.js); the
  // library itself will do, since it carries each under the same name.
  function snapshot(records, history, wishes = [], collections = [], parts = {}) {
    return {
      ...(collections.length ? { collections } : {}),
      ...(wishes.length ? { wishes } : {}),
      ...Object.fromEntries(
        sharedParts.filter((part) => parts[part]?.length).map((part) => [part, parts[part]]),
      ),
      version: 1,
      catalogRevision: HANDOFF.revision,
      ...(catalogSha ? { catalogSha } : {}),
      records: records.filter((r) => !same(defaults.get(r.id), r)),
      history,
    };
  }
  const empty = () => snapshot([], []);

  // ---- The status shown on every page ------------------------------------
  let lastError = '',
    // The problem last told to the reader, so the same one is not repeated at every check.
    announced = '',
    unreachable = false,
    followUp = 0,
    lastSynced = '';
  /** How many things this device holds that the shared file, as last seen, does not. */
  function waitingChanges() {
    const mine = snapshot(state.records, state.history, state.wishes, state.collections, state);
    const base = state.syncBase || empty();
    const byId = (list) => new Map((list || []).map((r) => [r.id, r]));
    const a = byId(mine.records),
      b = byId(base.records);
    let count = 0;
    for (const id of new Set([...a.keys(), ...b.keys()])) if (!same(a.get(id), b.get(id))) count++;
    if (!same(mine.wishes, base.wishes)) count++;
    if (!same(mine.collections, base.collections)) count++;
    for (const part of sharedParts) if (!same(mine[part], base[part])) count++;
    // A shelf check or an activity adds to the history without changing a copy.
    if (!count && mine.history.length !== base.history.length) count = 1;
    // New photos count as one. (photo-sync.js, which keeps them, loads after this file.)
    return count + (typeof photosFresh !== 'undefined' && photosFresh.size ? 1 : 0);
  }
  function updateSyncChip() {
    const chip = $('#sync-chip');
    if (storageError) return;
    const waiting = waitingChanges();
    const changes = waiting + (waiting === 1 ? ' change' : ' changes') + ' waiting';
    // The sign-in screen may say, before a reset, how much has not been shared.
    deviceVault.noteHint({ pending: waiting });
    const [stateName, text] =
      !session || unreachable
        ? ['offline', waiting ? 'Offline · ' + changes : 'Offline']
        : busy
          ? ['syncing', 'Syncing…']
          : lastError
            ? ['problem', 'Sync problem']
            : waiting
              ? ['waiting', changes]
              : ['synced', 'Synced'];
    chip.hidden = false;
    chip.dataset.state = stateName;
    chip.textContent = text;
    chip.title = lastError || 'What is waiting, and when this device last synced';
    // The same, opened up (sync-panel.js).
    if ($('#sync-dialog').open && typeof drawSyncPanel === 'function') drawSyncPanel();
  }
  /** How things stand, for the panel behind the chip. */
  globalThis.syncStanding = () => ({
    signedIn: !!session,
    unreachable,
    busy,
    error: lastError,
    last: lastSynced || devicePref('lastSync') || '',
    waiting: [
      ...waitingLines(
        snapshot(state.records, state.history, state.wishes, state.collections, state),
        state.syncBase || empty(),
        state.records,
        (id) => defaults.get(id),
      ),
      ...(photosFresh.size
        ? [
            (photosFresh.size === 1 ? 'A new photo' : photosFresh.size + ' new photos') +
              ', kept here for two minutes in case you take it again',
          ]
        : []),
    ],
  });
  globalThis.syncNow = () => {
    if (session) sync(true);
  };
  /**
   * Measures the folders of the repository that have changed since they were last
   * measured: one request for each (space.js). With `fresh`, asks about the repository
   * and its list of files first. It only reads.
   */
  globalThis.measureSpace = async (fresh = false) => {
    const s = session;
    if (!s) throw Error('Sign in first.');
    let space = devicePref('space');
    if (fresh || !space || space.repo !== s.repo)
      space = spaceNoted(
        space,
        s.repo,
        await check(await request(s, '')),
        await check(await request(s, '/contents/')),
        new Date().toISOString(),
      );
    const measured = { ...space.measured };
    for (const name of spaceStale(space)) {
      const sha = space.folders[name];
      if (!sha) {
        measured[name] = folderMeasured(null, []);
        continue;
      }
      const tree = await check(await request(s, '/git/trees/' + sha));
      if (tree.truncated || !Array.isArray(tree.tree))
        throw Error('the ' + name + ' folder could not be listed.');
      measured[name] = folderMeasured(
        sha,
        tree.tree,
        name === 'photos' ? (path) => !!photoKeyFromFile(path) : (path) => !!historyFilePlace(path),
      );
    }
    if (session === s) setDevicePref('space', { ...space, measured });
  };
  // Called by commit() in app.js whenever something is saved on this device.
  globalThis.syncStateChanged = () => {
    updateSyncChip();
    // Share an edit a few seconds after it is made, without waiting for the next check.
    if (session && !busy) {
      clearTimeout(followUp);
      followUp = setTimeout(() => sync(), 3000);
    }
  };
  // The catalog this device held before the current one, kept so that shared copies
  // written under it can be brought up to date the same way this device's own were.
  const earlier = storedCatalog?.previous || null;
  const earlierCopies = earlier ? new Map(earlier.records.map((r) => [r.id, r])) : null;
  /** Every copy as a shared file sees it: the catalog's own, with the file's changes over them. */
  function unpack(snapshot) {
    validateBackup(snapshot);
    const older = snapshot.catalogSha
      ? snapshot.catalogSha !== catalogSha
      : snapshot.catalogRevision !== HANDOFF.revision;
    const fromEarlier =
      older &&
      earlier &&
      (snapshot.catalogSha
        ? snapshot.catalogSha === earlier.sha
        : snapshot.catalogRevision === earlier.revision);
    const records = !fromEarlier
      ? snapshot.records
      : snapshot.records.map((r) => {
          const was = earlierCopies.get(r.id),
            now = defaults.get(r.id);
          if (!was || !now) return r;
          const copy = structuredClone(r);
          upgradeFields(copy.data, was.data, now.data);
          if (now.historicalOnly) copy.historicalOnly = true;
          return copy;
        });
    return new Map([...defaults, ...records.map((r) => [r.id, r])]);
  }
  function mergeValue(base, local, remote, label, resolve) {
    if (same(local, remote) || same(remote, base)) return local;
    if (same(local, base)) return remote;
    if (
      label.endsWith(' / readers') &&
      [base, local, remote].every((v) => v === undefined || Array.isArray(v))
    ) {
      const byReader = (entries) =>
        new Map((entries || []).map((entry) => [readerKey(entry.name), entry]));
      const before = byReader(base),
        mine = byReader(local),
        theirs = byReader(remote);
      return [...new Set([...mine.keys(), ...theirs.keys()])]
        .map((name) =>
          mergeValue(
            before.get(name),
            mine.get(name),
            theirs.get(name),
            label + ' / ' + name,
            resolve,
          ),
        )
        .filter(Boolean);
    }
    if (label.endsWith(' / loan')) return resolve(label, local, remote);
    const plain = (v) => v && typeof v === 'object' && !Array.isArray(v);
    if (plain(local) && plain(remote) && plain(base)) {
      return Object.fromEntries(
        [...new Set([...Object.keys(local), ...Object.keys(remote)])]
          .map((key) => [
            key,
            mergeValue(base[key], local[key], remote[key], label + ' / ' + key, resolve),
          ])
          .filter(([, v]) => v !== undefined),
      );
    }
    return resolve(label, local, remote);
  }
  async function request(s, url, method = 'GET', body, accept = 'application/vnd.github+json') {
    return fetch('https://api.github.com/repos/' + s.repo + url, {
      method,
      redirect: 'error',
      cache: 'no-store',
      headers: {
        Authorization: 'Bearer ' + s.token,
        Accept: accept,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }
  async function check(response) {
    if (!response.ok)
      throw Error(
        response.status === 409 || response.status === 422
          ? 'Another device may have saved first. Sync again to merge its changes.'
          : response.status === 401
            ? 'GitHub did not accept this password. If the token expired, make a new one and sign in with it' +
              (appLocked ? '.' : ' under Backups & sharing.')
            : 'GitHub returned ' +
              response.status +
              '. Check your connection, repository and token permissions.',
      );
    return response.json();
  }
  /** A file's text as GitHub takes it, and back. */
  function encodeText(text) {
    const bytes = new TextEncoder().encode(text);
    let raw = '';
    for (let i = 0; i < bytes.length; i += 16000)
      raw += String.fromCharCode(...bytes.subarray(i, i + 16000));
    return btoa(raw);
  }
  const encode = (value) => encodeText(JSON.stringify(value));
  const decodeText = (content) =>
    new TextDecoder().decode(
      Uint8Array.from(atob(String(content).replace(/\s/g, '')), (c) => c.charCodeAt(0)),
    );
  // How one side of a conflict is shown: plain words for a single value, a list for a record.
  function conflictValue(value) {
    if (value === undefined) return '<em>Not there</em>';
    if (value === null || value === '') return '<em>Empty</em>';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (typeof value !== 'object') return esc(value);
    if (Array.isArray(value))
      return value.length
        ? '<ul>' + value.map((item) => '<li>' + conflictValue(item) + '</li>').join('') + '</ul>'
        : '<em>Empty</em>';
    return (
      '<dl>' +
      Object.entries(value)
        .map(([key, item]) => '<dt>' + esc(key) + '</dt><dd>' + conflictValue(item) + '</dd>')
        .join('') +
      '</dl>'
    );
  }
  // Shows both versions of one conflicting value. Resolves to 'local', 'shared',
  // or '' when the reader closes the dialog to decide later.
  function askConflict({ label, mine, theirs }, number, total) {
    const dialog = $('#sync-conflict');
    $('#conflict-count').textContent = total > 1 ? 'Change ' + number + ' of ' + total : '';
    $('#conflict-label').textContent = label;
    $('#conflict-mine').innerHTML = conflictValue(mine);
    $('#conflict-theirs').innerHTML = conflictValue(theirs);
    return new Promise((done) => {
      dialog.returnValue = '';
      dialog.onclose = () => done(dialog.returnValue);
      dialog.onclick = (e) => {
        const button = e.target.closest('button[value]');
        if (button) dialog.close(button.value);
      };
      dialog.showModal();
    });
  }
  async function sync(manual = false) {
    if (!session || busy || storageError || dialogInTheWay()) return;
    busy = true;
    updateSyncChip();
    const s = session,
      path = '/contents/' + sharedFile;
    // What this sync read and wrote, for the report on Backups & sharing (sync-panel.js).
    const report = { at: new Date().toISOString(), read: [], wrote: [], arrived: 0, problem: '' },
      began = Date.now();
    try {
      // A device that read back something other than it wrote waits to be told to go on.
      if (devicePref('syncHold')) {
        if (!manual) throw Error(devicePref('syncHold'));
        setDevicePref('syncHold', '');
      }
      notice('Checking shared updates…');
      const meta = await check(await request(s, ''));
      if (!meta.private || !meta.permissions?.push)
        throw Error('Choose a private repository you can write to.');
      // This device belongs to the repository it synced with, or loaded its catalog from.
      const paired =
        (state.syncBase && state.syncRepo) ||
        (storedCatalog?.source !== 'backup' && storedCatalog?.source) ||
        '';
      if (paired && paired !== s.repo)
        throw Error(
          'This browser is paired with ' +
            paired +
            '. Use that repository or another browser profile.',
        );
      // GitHub has accepted this password for this device's repository. A device not yet
      // sealed is sealed under it now; a device opened with an older password is re-sealed
      // under this one, so a renewed token carries everything over.
      if (deviceVault.status !== 'open') {
        notice('Protecting what this device saves…');
        await deviceVault.adopt(s.token, JSON.stringify(state), s.repo);
        await sealStoredPhotos();
      } else if (!deviceVault.opensWith(s.token)) {
        await deviceVault.rewrap(s.token);
        // A new password has a last day of its own (keeping.js).
        if (typeof noteNewPassword === 'function') noteNewPassword();
      }
      deviceVault.noteHint({ repo: s.repo });
      // The catalog is kept in the same private repository. Load it when this device
      // has none, or holds a different copy, then start again with it in place.
      const listing = await check(await request(s, '/contents/'));
      // Both answers carry sizes, kept for the space meter on Backups & sharing (space.js).
      if (typeof noteSpace === 'function') noteSpace(s.repo, meta, listing);
      const entry = Array.isArray(listing) ? listing.find((f) => f.name === catalogFile) : null;
      if (entry && entry.sha !== storedCatalog?.sha) {
        notice('Loading the catalog…');
        report.read.push('the catalog');
        // The same request the shared file uses. GitHub leaves the content out of the
        // answer for files over its inline size, so those are asked for directly.
        const info = await check(await request(s, '/contents/' + catalogFile));
        let text;
        if (info.content && info.encoding === 'base64')
          text = new TextDecoder().decode(
            Uint8Array.from(atob(info.content), (c) => c.charCodeAt(0)),
          );
        else {
          const raw = await request(
            s,
            '/contents/' + catalogFile,
            'GET',
            undefined,
            'application/vnd.github.raw+json',
          );
          if (!raw.ok) await check(raw);
          text = await raw.text();
        }
        const catalog = JSON.parse(text);
        if (!validCatalog(catalog))
          throw Error('The catalog file in the repository is not in the expected format.');
        if (dialogInTheWay() || session !== s) return;
        await writeStoredCatalog({
          sha: entry.sha,
          source: s.repo,
          savedAt: new Date().toISOString(),
          catalog,
          // The copies as the catalog being replaced had them. The next start uses them to
          // update this device's copies without mistaking old catalog values for edits.
          ...(HANDOFF.revision
            ? {
                previous: { sha: catalogSha, revision: HANDOFF.revision, records: HANDOFF.records },
              }
            : {}),
        });
        // The token is deliberately not kept across the reload; only the repository name is.
        try {
          sessionStorage.setItem(KEY + '-catalog-loaded', s.repo);
        } catch {}
        location.reload();
        return;
      }
      // GitHub accepted the token for this device's repository, and the device holds that
      // repository's catalog: open the library. Anything that goes wrong with the sync after
      // this is reported, but does not lock it again.
      unlockApp();
      if (!entry && !HANDOFF.revision && state.catalogRevision)
        throw Error(
          'This repository has no catalog file (' + catalogFile + ') yet. Add it before syncing.',
        );
      // ---- What the repository holds now ----------------------------------------------------
      // The shared file, and the folder of the history's files (history-store.js), each have
      // a fingerprint in the list of files fetched above. What still has the fingerprint this
      // device saw last is not asked for again: this device holds it already, as the shared
      // library it last read.
      const entryOf = (name, type) =>
        (Array.isArray(listing) && listing.find((f) => f.name === name && f.type === type)) || null;
      const mainEntry = entryOf(sharedFile, 'file'),
        folder = entryOf(historyFolder, 'dir');
      if (!mainEntry && state.syncBase)
        throw Error(
          'The shared file is missing. Restore it in the private repository before syncing.',
        );
      const baseHistory = state.syncBase?.history || [];
      // Only a shared file in the present layout is taken on trust; an older one is read
      // every time, until this device has written it anew.
      const seen =
        state.syncBase && state.syncSeen?.layout === sharedLayout ? state.syncSeen : null;
      // Where each of the history's files lies in the history this device last read.
      const known = new Map();
      if (
        seen &&
        Array.isArray(seen.files) &&
        seen.files.reduce((n, f) => n + f[2], 0) === baseHistory.length
      ) {
        let from = 0;
        for (const [name, sha, count] of seen.files) {
          known.set(name, { sha, entries: baseHistory.slice(from, from + count) });
          from += count;
        }
      }
      let mainDoc = null,
        mainSha = mainEntry?.sha || null;
      if (mainEntry && seen && seen.main === mainEntry.sha) mainDoc = sharedMain(state.syncBase);
      else if (mainEntry) {
        const info = await check(await request(s, path));
        report.read.push('the shared file');
        if (!info.content || info.encoding !== 'base64')
          throw Error(
            'Shared file exceeds the supported GitHub inline size or has an unsupported format.',
          );
        mainDoc = JSON.parse(decodeText(info.content));
        mainSha = info.sha;
      }
      // The history's files, in order: [{ name, sha, entries }].
      let files = [];
      if (folder && seen && seen.tree === folder.sha && known.size === seen.files.length)
        files = seen.files.map(([name]) => ({ name, ...known.get(name) }));
      else if (folder) {
        const tree = await check(await request(s, '/git/trees/' + folder.sha));
        report.read.push('the list of history files');
        if (tree.truncated || !Array.isArray(tree.tree))
          throw Error('The history folder in the repository could not be listed.');
        const listed = tree.tree
          .filter((f) => f.type === 'blob' && historyFilePlace(f.path))
          .sort((a, b) => historyFileOrder(a.path, b.path));
        for (const f of listed) {
          const had = known.get(f.path);
          if (had && had.sha === f.sha) {
            files.push({ name: f.path, sha: f.sha, entries: had.entries });
            continue;
          }
          notice('Reading the shared history…');
          const blob = await check(await request(s, '/git/blobs/' + f.sha));
          report.read.push('history ' + f.path);
          if (blob.encoding !== 'base64' || typeof blob.content !== 'string')
            throw Error('The history file ' + f.path + ' could not be read.');
          files.push({
            name: f.path,
            sha: f.sha,
            entries: historyFileEntries(decodeText(blob.content), f.path),
          });
        }
      }
      if (dialogInTheWay() || session !== s) return;
      // A file in the older layout carries the history inside it; whatever of it the folder
      // does not have yet comes after what it has.
      const remoteHistory = joinHistory([
        ...files.map((f) => [f.name, f.entries]),
        ['', sharedOwnHistory(mainDoc)],
      ]);
      const remote = mainDoc
        ? sharedWhole(mainDoc, remoteHistory)
        : { ...empty(), history: remoteHistory };
      // What this device has now seen of the repository, kept with the library it stands for.
      const seenNow = {
        layout: mainDoc?.version === sharedLayout ? sharedLayout : 1,
        main: mainSha,
        tree: folder ? folder.sha : '',
        files: files.map((f) => [f.name, f.sha, f.entries.length]),
      };
      const base = unpack(state.syncBase || empty()),
        incoming = unpack(remote);
      const local = new Map(state.records.map((r) => [r.id, r]));
      // The history: what the shared one has, less what was cleared from it or taken back
      // here, and what is new on this device. Then the files it goes in, and with them the
      // one order every device reads it back in.
      const plan = planHistoryFiles(
          mergeHistory(baseHistory, state.history, remote.history),
          files.map((f) => [f.name, f.entries]),
        ),
        history = joinHistory(plan);
      const byId = (items) => new Map((items || []).map((item) => [item.id, item]));
      const baseWishes = byId(state.syncBase?.wishes),
        localWishes = byId(state.wishes),
        remoteWishes = byId(remote.wishes);
      const baseSets = byId(state.syncBase?.collections),
        mySets = byId(state.collections),
        theirSets = byId(remote.collections);
      // Saved shelves, bookmarks, lists, goals and looks: each a list of things with an
      // id, merged thing by thing.
      const others = sharedParts.map((part) => ({
        part,
        base: byId(state.syncBase?.[part]),
        mine: byId(state[part]),
        theirs: byId(remote[part]),
      }));
      const partLabel = (part, item, id) =>
        part === 'shelves'
          ? 'Shelf ' + (item?.name || id)
          : part === 'lists'
            ? 'List ' + (item?.name || id)
            : part === 'locks'
              ? 'The parent code'
              : part === 'goals' && item
                ? item.reader + '’s ' + item.year + ' goal for ' + goalWords(item.set).things
                : part === 'shopping'
                  ? 'Shopping list: ' + (item?.text || id)
                  : part === 'meals'
                    ? 'Dinner on ' + (item?.day || id)
                    : part + ' ' + id;
      // Merges this device's catalog with the shared one. `resolve` is asked about every
      // value that both sides changed since the last sync, always in the same order.
      const merge = (resolve) => {
        const records = [...new Set([...local.keys(), ...incoming.keys()])]
          .map((id) =>
            mergeValue(
              base.get(id),
              local.get(id),
              incoming.get(id),
              (local.get(id)?.data.Title || id) + ' (' + id + ')',
              resolve,
            ),
          )
          .filter(Boolean);
        const wishes = [...new Set([...localWishes.keys(), ...remoteWishes.keys()])]
          .map((id) =>
            mergeValue(
              baseWishes.get(id),
              localWishes.get(id),
              remoteWishes.get(id),
              'Wish ' + (localWishes.get(id)?.title || remoteWishes.get(id)?.title || id),
              resolve,
            ),
          )
          .filter(Boolean);
        const collections = [...new Set([...mySets.keys(), ...theirSets.keys()])]
          .map((id) =>
            mergeValue(
              baseSets.get(id),
              mySets.get(id),
              theirSets.get(id),
              'Collection ' + id,
              resolve,
            ),
          )
          .filter(Boolean);
        // A bookmark or a list entry is the same to the letter on every device, so those
        // never disagree: one added anywhere is kept, and one removed anywhere is gone.
        const parts = {};
        for (const { part, base, mine, theirs } of others)
          parts[part] = [...new Set([...mine.keys(), ...theirs.keys()])]
            .map((id) =>
              mergeValue(
                base.get(id),
                mine.get(id),
                theirs.get(id),
                partLabel(part, mine.get(id) || theirs.get(id), id),
                resolve,
              ),
            )
            .filter(Boolean);
        return { records, wishes, collections, parts };
      };
      // First pass: find what both sides changed, deciding nothing.
      const conflicts = [];
      merge((label, mine, theirs) => {
        conflicts.push({ label, mine, theirs });
        return mine;
      });
      if (conflicts.length && !manual)
        throw Error(
          'Two devices changed ' + conflicts[0].label + '. Choose which version to keep.',
        );
      const decisions = [];
      for (const [i, conflict] of conflicts.entries()) {
        const choice = await askConflict(conflict, i + 1, conflicts.length);
        if (!choice) throw Error('Conflict review paused. Both versions are preserved.');
        decisions.push(choice === 'local' ? conflict.mine : conflict.theirs);
      }
      // Second pass: the same conflicts come up in the same order, now with an answer each.
      let answered = 0;
      const { records, wishes, collections, parts } = merge(() => decisions[answered++]);
      const shared = snapshot(records, history, wishes, collections, parts);
      validateCatalogs(shared);
      // The shared file takes the library without its history, and each of the history's
      // files that is new or has changed is written beside it.
      const mainNew = sharedMain(shared),
        content = encode(mainNew);
      if (content.length > 1320000)
        throw Error('The shared library exceeds the supported file size. Export a backup.');
      const asRead = new Map(files.map((f) => [f.name, f]));
      const fileWrites = plan.filter(
        ([name, entries]) => !same(entries, asRead.get(name)?.entries),
      );
      // A file in the older layout is written anew even when nothing else has changed.
      const mainChanged =
        !mainDoc || mainDoc.version !== sharedLayout || !same(mainNew, sharedMain(remote));
      const changes = mainChanged || fileWrites.length > 0;
      const next = {
        ...state,
        records,
        history,
        wishes,
        collections,
        ...Object.fromEntries(
          sharedParts
            .filter((part) => parts[part].length || state[part])
            .map((part) => [part, parts[part]]),
        ),
        syncRepo: s.repo,
        syncBase: structuredClone(remote),
        syncSeen: seenNow,
      };
      // Whether anything the reader can see has changed, or only this device's notes on
      // what the repository holds.
      const visible = !same({ ...state, syncSeen: null }, { ...next, syncSeen: null });
      if (!same(state, next)) {
        // What this brings in from other devices: the copies they changed, and the history
        // entries this device had not seen. A device's first sync brings in everything the
        // family has ever changed, which is not news.
        const arrived = state.syncBase
          ? records.filter((r) => !same(local.get(r.id), r)).map((r) => r.id)
          : [];
        const known = new Set(state.history.map((h) => JSON.stringify(h)));
        const news = state.syncBase
          ? remote.history.filter((h) => !known.has(JSON.stringify(h)))
          : [];
        // Bookmarks, goals and looks are their reader's own business, not news.
        const more =
          state.syncBase &&
          (!same(wishes, state.wishes || []) ||
            !same(collections, state.collections || []) ||
            ['shelves', 'lists', 'listItems'].some(
              (part) => !same(parts[part], state[part] || []),
            ));
        // The merged state holds other devices' history, so it is not this device's to sign.
        if (!commit(next, undefined, undefined, true))
          throw Error('Browser storage could not save the merged catalog.');
        // The page is redrawn where it stands, with the changed copies pointed out.
        if (visible) {
          noteChanged(arrived);
          noteArrivals(news);
          options();
          render();
          if (view === 'reading') {
            updateReadingMenus();
            drawPicks();
          }
        }
        const count = Math.max(arrived.length, news.length, more ? 1 : 0);
        report.arrived = count;
        if (count)
          toast(
            count + (count === 1 ? ' change' : ' changes') + ' arrived from another device.',
            view === 'activity'
              ? {}
              : { action: 'See what changed', onAction: () => navigate('activity'), timeout: 8000 },
          );
      }
      if (changes) {
        // The history first: a shared file in the present layout then never stands without
        // the history it goes with.
        const shas = new Map(files.map((f) => [f.name, f.sha]));
        for (const [name, entries] of fileWrites) {
          notice('Sharing the history…');
          const done = await check(
            await request(s, '/contents/' + historyFolder + '/' + name, 'PUT', {
              message: 'Sync family library history',
              content: encodeText(historyFileText(entries)),
              ...(shas.get(name) ? { sha: shas.get(name) } : {}),
            }),
          );
          shas.set(name, done.content?.sha || null);
          report.wrote.push('history ' + name + ' (' + entries.length + ' entries)');
        }
        if (mainChanged) {
          const done = await check(
            await request(s, path, 'PUT', {
              message: 'Sync family library updates',
              content,
              ...(mainSha ? { sha: mainSha } : {}),
            }),
          );
          mainSha = done.content?.sha || null;
          report.wrote.push('the shared file (' + mainNew.records.length + ' changed copies)');
        }
        // After writing the library in a new layout, what GitHub now holds is read back by
        // the fingerprints it gave, and compared with what was sent. A difference stops
        // this device from writing again until it is told to.
        if (mainDoc && mainDoc.version !== sharedLayout && mainSha) {
          notice('Checking what was written…');
          const blobOf = async (sha) => {
            const blob = await check(await request(s, '/git/blobs/' + sha));
            return JSON.parse(decodeText(blob.content));
          };
          const differences = [
            writtenDifference('the shared file', mainNew, await blobOf(mainSha)),
          ];
          for (const [name, entries] of fileWrites)
            if (shas.get(name))
              differences.push(
                writtenDifference('history ' + name, entries, await blobOf(shas.get(name))),
              );
          const wrong = differences.filter(Boolean);
          if (wrong.length) {
            const words =
              'What GitHub holds is not what this device wrote (' +
              wrong.join('; ') +
              '). Nothing more is written from here until you press Sync now.';
            setDevicePref('syncHold', words);
            throw Error(words);
          }
          report.read.push('back what it wrote, which was the same');
        }
        if (
          !commit(
            {
              ...state,
              syncRepo: s.repo,
              syncBase: structuredClone(shared),
              syncSeen: {
                layout: sharedLayout,
                main: mainSha,
                // Writing a file changes the folder's own fingerprint: the next sync reads it.
                tree: fileWrites.length ? null : seenNow.tree,
                files: plan.map(([name, entries]) => [
                  name,
                  shas.get(name) || null,
                  entries.length,
                ]),
              },
            },
            undefined,
            undefined,
            true,
          )
        )
          throw Error('Shared changes saved. Local sync checkpoint could not be saved.');
      }
      lastError = announced = '';
      unreachable = false;
      lastSynced = new Date().toISOString();
      // Remembered for the next time the library is opened; once a minute is often enough.
      if (!(Date.now() - Date.parse(devicePref('lastSync')) < 60000))
        setDevicePref('lastSync', lastSynced);
      // Photos are shared after the catalog. Trouble with them is reported, but the
      // catalog sync above has already succeeded.
      let photoNote = '';
      try {
        const shared = await syncPhotos(
          {
            repo: s.repo,
            get: async (url) => check(await request(s, url)),
            put: async (url, body) => check(await request(s, url, 'PUT', body)),
            // Another device may have removed it first, or changed it; the next sync looks again.
            remove: async (url, body) => {
              const response = await request(s, url, 'DELETE', body);
              if (![404, 409, 422].includes(response.status)) await check(response);
            },
          },
          listing,
          notice,
          manual,
        );
        if (shared?.fetched)
          toast(
            shared.fetched +
              (shared.fetched === 1 ? ' photo' : ' photos') +
              ' arrived from another device.',
          );
        // While photos are still arriving, the next lot is fetched straight away.
        if (shared?.more && shared.fetched) {
          clearTimeout(followUp);
          followUp = setTimeout(() => sync(), 3000);
        }
        if (shared?.sent)
          report.wrote.push(shared.sent + (shared.sent === 1 ? ' photo' : ' photos'));
        if (shared?.fetched)
          report.read.push(shared.fetched + (shared.fetched === 1 ? ' photo' : ' photos'));
        if (shared && (shared.sent || shared.fetched))
          photoNote =
            ' · Photos: ' +
            shared.sent +
            ' sent, ' +
            shared.fetched +
            ' received' +
            (shared.more ? ', more to follow' : '');
      } catch (error) {
        photoNote =
          ' · Photos were not shared: ' +
          (error instanceof TypeError ? 'GitHub could not be reached.' : error.message);
        report.problem = photoNote.slice(3);
      }
      notice(
        'Connected to ' + s.repo + ' · Last checked ' + new Date().toLocaleTimeString() + photoNote,
      );
      renderPrivateFiles();
    } catch (error) {
      // fetch() throws a TypeError when the network cannot be reached at all.
      unreachable = error instanceof TypeError;
      // The library was saved by a newer release: this device takes it by itself, once
      // nothing is being typed, and says so in place of a problem (updates.js).
      const updating = !!error.newer && typeof updateRequired === 'function' && updateRequired();
      lastError = unreachable
        ? 'Could not reach GitHub. Check your connection.'
        : updating
          ? 'This device needs the new version to sync. It is taking it now.'
          : error.message;
      notice(lastError);
      report.problem = lastError;
      // A problem is said once, not at every check. A lost connection has its own message.
      if (!appLocked && !unreachable && !updating && lastError !== announced) {
        announced = lastError;
        const review = /^Two devices changed /.test(lastError);
        toast(lastError, {
          kind: 'problem',
          timeout: 12000,
          action: review ? 'Review now' : 'Open sharing',
          onAction: () => (review ? sync(true) : navigate('backup')),
        });
      }
      // A sign-in that failed leaves nothing behind to retry with.
      if (appLocked && session === s) session = null;
    } finally {
      busy = false;
      updateSyncChip();
      // A sync that read nothing, wrote nothing and had no trouble is not worth a line.
      const log = devicePref('syncLog') || [],
        noted = noteSyncReport(log, { ...report, ms: Date.now() - began });
      if (noted !== log) {
        setDevicePref('syncLog', noted);
        if (typeof drawSyncReport === 'function') drawSyncReport();
      }
    }
  }
  $('#sync-form').onsubmit = (e) => {
    e.preventDefault();
    if (busy) return;
    const repo = $('#sync-repo').value.trim().toLowerCase();
    if (!/^[a-z0-9-]+\/[a-z0-9_.-]+$/i.test(repo))
      return notice('Enter a GitHub owner/repository name.');
    const token = $('#sync-token').value.trim();
    // A fine-grained token can be limited to this one repository. Older kinds of
    // token reach everything in the account, so they are refused.
    if (!token.startsWith('github_pat_'))
      return notice(
        'Use a fine-grained token (it starts with github_pat_) limited to this one repository.',
      );
    session = { repo, token };
    $('#sync-token').value = '';
    sync(true);
  };
  // The repository this device belongs to: the one it synced with, loaded its catalog
  // from, or last signed in to.
  const homeRepo =
    state.syncRepo ||
    (storedCatalog?.source !== 'backup' && storedCatalog?.source) ||
    deviceVault.repo ||
    '';
  $('#sync-repo').value = homeRepo;
  // A sealed device was opened with the password before the app started. The same
  // password signs in to GitHub, so syncing starts without asking again. With no
  // connection the library is simply open, and the sync catches up later.
  const opened = deviceVault.takePassword();
  if (opened && homeRepo) {
    session = { repo: homeRepo, token: opened };
    setTimeout(() => sync(), 0);
  }
  $('#sync-now').onclick = () => (session ? sync(true) : notice('Sign in with your token first.'));
  $('#sync-off').onclick = () => {
    // Signing out locks the device until someone types the GitHub password again.
    if (typeof parentOnly === 'function' && parentOnly('Signing out')) return;
    if (!busy) {
      session = null;
      lastError = '';
      notice('');
      lockApp();
    }
  };
  setInterval(() => {
    if (!document.hidden) sync();
  }, 30000);
  window.addEventListener('focus', () => sync());
  // Coming back to the tab, or back online, checks at once instead of at the next turn.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) sync();
  });
  window.addEventListener('online', () => sync());
  updateSyncChip();
})();
