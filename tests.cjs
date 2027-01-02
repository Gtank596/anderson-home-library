// Runs the app's real logic against a stand-in for the page.
//
// The family's catalog is private and is not in this repository, so these tests
// use a small invented catalog: every title, author and shelf below is made up.
// The checks on the real catalog live with it, in the private repository.
const fs = require('node:fs'),
  vm = require('node:vm'),
  assert = require('node:assert/strict'),
  crypto = require('node:crypto');
process.chdir(__dirname);
const script = (name) => fs.readFileSync(name, 'utf8');

// ---- The invented catalog -------------------------------------------------
const blank = {
  Title: null,
  Author: null,
  Genre: null,
  Series: null,
  'Series #': null,
  'Shelf Look': null,
  'Shelf Area': null,
  'Shelf Code': null,
  'Read Status': null,
  'Owned By': null,
  Format: null,
  'Edition / Cover': null,
  Condition: null,
  'Other Genre': null,
  ISBN: null,
  Notes: null,
  'Date Added': null,
};
const book = (row, values) => ({ ...blank, ...values, _source_row: row });
const sample = () => ({
  version: 1,
  library: {
    books: [
      book(2, {
        Title: 'The Lighthouse Almanac',
        Author: 'Marta Ödegård',
        Genre: 'Mystery / Classics',
        'Shelf Look': 'Showpiece',
        'Shelf Area': 'Pretty Side',
        'Shelf Code': 'P01',
        Format: 'Hardcover',
      }),
      book(3, {
        Title: 'Reader’s Digest Condensed Books 1985 Vol. 3',
        'Shelf Area': 'Garage',
        'Shelf Code': 'G02',
        Format: 'Hardcover',
      }),
      book(4, {
        Title: 'Tidewater',
        Author: 'Jonas Reed',
        Genre: 'Adventure',
        'Shelf Code': 'G01',
        Format: 'Paperback',
      }),
      book(5, {
        Title: 'Tidewater',
        Author: 'Jonas Reed',
        'Shelf Code': 'G03',
        Format: 'Paperback',
      }),
      book(6, {
        Title: 'Starfall, Vol. 1',
        Author: 'Ines Kato',
        Genre: 'Manga',
        Series: 'Starfall',
        'Series #': '1',
        Format: 'Paperback',
      }),
      book(7, {
        Title: 'Starfall Omnibus 2 (Vols. 4-6)',
        Author: 'Ines Kato',
        Genre: 'Manga',
        Series: 'Starfall',
        'Edition / Cover': 'Omnibus 2',
        Format: 'Paperback',
      }),
      book(8, {
        Title: 'Starfall, Vol. 7',
        Author: 'Ines Kato',
        Genre: 'Manga',
        Series: 'Starfall',
        'Series #': '7',
        Format: 'Paperback',
      }),
      book(9, {
        Title: 'The Salt Road: The Complete Trilogy',
        Author: 'Petra Voss',
        Genre: 'Fantasy',
        Series: 'The Salt Road',
        'Edition / Cover': 'Omnibus; includes Ash, Brine, Current',
        Format: 'Hardcover',
      }),
      book(10, { Title: 'Field Notes on Moss', Author: 'Agnes Bell', Format: 'Unverified' }),
      book(11, { Title: 'Untitled Ledger' }),
      book(12, {
        Title: 'Quantum Gardens',
        Author: 'Leo Marsh',
        Genre: 'Science',
        ISBN: '0-306-40615-2',
        Format: 'Paperback',
      }),
    ],
    audits: {
      'Readers Digest Verified': [
        {
          Year: 1985,
          Volume: 3,
          Shelf: 'G02',
          'Contained works': 'The Clockmaker’s Daughter; Harbor Lights',
          'Books row': 3,
        },
      ],
      'Identification Queue': [{ 'Visible item': 'Blue spine, no title', Status: 'Needs photo' }],
    },
    files: ['books.csv'],
    seriesEnds: { Starfall: [9, 'https://example.invalid/starfall/9'] },
    collectedVolumes: [
      {
        series: 'The Salt Road',
        editionIncludes: 'includes Ash, Brine, Current',
        volumes: ['1', '2', '3'],
      },
    ],
  },
  handoff: {
    revision: '2030-01-15',
    rows: {
      2: { 'Shelf Code': 'P02', 'Shelf Sequence': 1, 'Location Verified': '2030-01-15, by photo' },
      3: { Title: 'Reader’s Digest Condensed Books 1986 Vol. 3', 'Shelf Sequence': null },
      12: { Format: 'Hardcover' },
    },
    historicalOnly: [5],
    added: [
      {
        id: 'acquisition-2030-01-15-emberandash',
        data: {
          ...blank,
          Title: 'Ember and Ash',
          Author: 'Petra Voss',
          'Shelf Area': 'Pretty Side',
          'Shelf Code': 'P02',
          Format: 'Hardcover',
          'Date Added': '2030-01-15',
        },
        deleted: false,
      },
    ],
    placements: [
      { position: 'P02', sequence: 1, title: 'The Lighthouse Almanac', copy_id: 'source-row-2' },
      {
        position: 'P02',
        sequence: null,
        title: 'Ember and Ash',
        copy_id: 'acquisition-2030-01-15-emberandash',
      },
      { position: 'P03', sequence: 1, title: 'Unmatched atlas', copy_id: null },
    ],
    review: [{ Title: 'Unmatched atlas', Position: 'P03-1', Status: 'Needs confirmation' }],
    ownerDetails: [],
    displayNotes: [],
    directOwnerConfirmation: { date: '2030-01-15' },
    identityGroups: [],
  },
});

// ---- A stand-in for the page ----------------------------------------------
const KEY = 'anderson-library-v1';
function page(globals = {}, saved = new Map(), realVault = false) {
  const nodes = new Map();
  // A stand-in for the vault (vault.js): what the app saves lands in `saved`, readable.
  const vault = {
    status: 'open',
    stateText: saved.get(KEY) ?? null,
    prefs: {},
    repo: '',
    pending: 0,
    saveState(text) {
      saved.set(KEY, text);
      return Promise.resolve(true);
    },
    keepBefore(revision, text) {
      saved.set(KEY + '-before-' + revision, text);
      return Promise.resolve();
    },
    savePrefs: () => Promise.resolve(),
    noteHint: () => Promise.resolve(),
    opensWith: () => true,
    takePassword: () => null,
  };
  const el = (selector) => {
    if (!nodes.has(selector))
      nodes.set(selector, {
        value: selector === '#sort' ? 'shelf' : '',
        innerHTML: '',
        textContent: '',
        dataset: {},
        classList: { toggle() {}, add() {}, remove() {} },
        querySelectorAll: () => [],
        querySelector: () => null,
        setAttribute() {},
        toggleAttribute() {},
        getAttribute: () => null,
        addEventListener() {},
        showModal() {
          this.open = true;
        },
        close() {
          this.open = false;
        },
      });
    return nodes.get(selector);
  };
  const context = vm.createContext({
    document: { querySelector: el, querySelectorAll: () => [], addEventListener() {} },
    window: { addEventListener() {} },
    localStorage: { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v) },
    structuredClone,
    alert: () => {},
    console,
    crypto: crypto.webcrypto,
    TextEncoder,
    TextDecoder,
    btoa,
    atob,
    setTimeout,
    Blob,
    URL,
    URLSearchParams,
    ...(realVault ? {} : { deviceVault: vault }),
    ...globals,
  });
  return {
    context,
    saved,
    el,
    load: (...names) => vm.runInContext(names.map(script).join('\n'), context),
    run: (code) => vm.runInContext(code, context),
  };
}
const core = ['handoff-ui.js', 'collections-model.js', 'app.js'];
const withCatalog = (saved) => {
  const catalog = sample();
  const p = page({ LIBRARY_DATA: catalog.library, HANDOFF_OVERLAY: catalog.handoff }, saved);
  p.load(...core);
  return p;
};

(async () => {
  // ---- Starting with no catalog on the device ------------------------------
  // vault.js and boot.js run for real here. With no storage to read, they must start an
  // empty library that is not yet sealed.
  const empty = page({}, new Map(), true);
  empty.load('vault.js', 'boot.js');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(empty.run('deviceVault.status'), 'new');
  assert.equal(empty.run('LIBRARY_DATA.books.length'), 0);
  assert.equal(empty.run('HANDOFF_OVERLAY.revision'), null);
  empty.context.sampleCatalog = sample();
  assert.equal(empty.run('validCatalog(sampleCatalog)'), true);
  assert.equal(empty.run('validCatalog({ ...sampleCatalog, version: 2 })'), false);
  assert.equal(empty.run('validCatalog(emptyCatalog())'), false);
  assert.equal(empty.run('validCatalog({ version: 1, library: { books: [{}] } })'), false);
  empty.load(...core);
  assert.equal(empty.run('active().length'), 0);
  // A device not yet sealed stays behind the sign-in screen until GitHub accepts the password.
  assert.equal(empty.run('appLocked'), true);
  assert.equal(empty.run('state.catalogRevision'), null);
  assert.deepEqual(Object.keys(empty.run('audits')), []);
  assert.equal(empty.run('JSON.stringify(fields)'), JSON.stringify(Object.keys(blank)));
  assert.equal(empty.el('#catalog-missing').hidden, false);
  // A copy can be added, and a backup's source rows are accepted until a catalog can check them.
  assert.equal(
    empty.run(
      "(()=>{const x=structuredClone(state);x.records.push({id:'copy-first',data:{Title:'First'},deleted:false});return commit(x)&&active().length})()",
    ),
    1,
  );
  assert.equal(
    empty.run(
      "validateBackup({version:1,history:[],records:[{id:'source-row-7',data:{_source_row:7,Title:'x'},deleted:false}]}).records.length",
    ),
    1,
  );
  console.log('PASS: with no catalog the library starts empty, can be added to and saved.');

  // ---- With the invented catalog ------------------------------------------
  const lib = withCatalog();
  const { run } = lib;
  assert.equal(run('state.records.length'), 12);
  assert.equal(run('new Set(state.records.map(r=>r.id)).size'), 12);
  assert.equal(run('active().length'), 11);
  assert.equal(run('JSON.stringify(original)'), JSON.stringify(sample().library.books));
  assert.equal(run("active().filter(r=>binding(r.data)==='Unknown').length"), 2);
  assert.equal(lib.el('#catalog-missing').hidden, true);
  // A sealed device was opened by signing in before the app started, so the library is open.
  assert.equal(run('appLocked'), false);

  // The full records and the list of changes are rebuilt from the originals and the overlay.
  assert.equal(run('HANDOFF.revision'), '2030-01-15');
  assert.deepEqual(Object.keys(run('state.records[0].data')), [
    ...Object.keys(blank),
    '_source_row',
    'Shelf Sequence',
    'Location Verified',
  ]);
  assert.equal(run("state.records[0].data['Shelf Code']"), 'P02');
  assert.equal(run("state.records[1].data['Shelf Sequence']"), null);
  assert.equal(run('state.records.at(-1).id'), 'acquisition-2030-01-15-emberandash');
  assert.equal(run("state.records.find(r=>r.id==='source-row-5').historicalOnly"), true);
  assert.equal(run("active().some(r=>r.id==='source-row-5')"), false);
  assert.equal(run("active().filter(r=>r.data.Title==='Tidewater').length"), 1);
  assert.equal(run('HANDOFF.changes.length'), 5);
  assert.equal(
    run('JSON.stringify(HANDOFF.changes[0])'),
    JSON.stringify({
      'Copy ID': 'source-row-2',
      Title: 'The Lighthouse Almanac',
      Field: 'Shelf Code',
      Before: 'P01',
      After: 'P02',
      Evidence: '2030-01-15 full handoff',
    }),
  );
  assert.equal(
    run("HANDOFF.changes.some(c=>c['Copy ID']==='source-row-3'&&c.Field==='Shelf Sequence')"),
    false,
  );
  assert.equal(run("'2030-01-15 field corrections' in audits"), true);
  assert.equal(
    run("fields.includes('Location Verified') && !fields.includes('_source_row')"),
    true,
  );
  assert.equal(run('HANDOFF.placements.length'), 3);
  assert.equal(
    run('new Set(HANDOFF.placements.filter(x=>x.copy_id).map(x=>x.copy_id)).size'),
    run('HANDOFF.placements.filter(x=>x.copy_id).length'),
  );

  // Search forgives one wrong letter and ignores accents and case.
  assert.equal(run("matches(original[0],'lighthuse almanac')"), true);
  assert.equal(run("matches(original[0],'MARTA ODEGARD')"), true);
  assert.equal(run("matches(original[0],'tidewater')"), false);
  // Contained works are found through the original record, whatever the title is corrected to.
  assert.equal(run('original.filter(b=>contained(b).length).length'), 1);
  assert.equal(run("original.filter(b=>matches(b,'Harbor Lights')).length"), 1);
  assert.equal(run('active().filter(r=>contained(r.data).length).length'), 1);
  assert.equal(run("state.records[1].data.Title.includes('1986')"), true);

  // Backups: copies are told apart by ID, never by title.
  assert.equal(
    run(
      "(()=>{let x=structuredClone(state);x.records.push({...structuredClone(x.records[0]),id:'copy-distinct'});return validateBackup(x).records.length})()",
    ),
    13,
  );
  assert.throws(() =>
    run('validateBackup({...state,records:[state.records[0],state.records[0]]})'),
  );
  assert.throws(() =>
    run(
      "validateBackup({...state,records:[{id:'source-row-9999',data:{_source_row:9999},deleted:false}]})",
    ),
  );
  assert.equal(run('commit(structuredClone(state))'), true);
  assert.equal(JSON.parse(lib.saved.get(KEY)).records.length, 12);
  // Saving follows a moment behind an edit. A save that fails is reported to the reader.
  lib.context.alerts = [];
  lib.context.alert = (message) => lib.context.alerts.push(message);
  const realSave = lib.context.deviceVault.saveState;
  lib.context.deviceVault.saveState = () => Promise.reject(Error('full'));
  assert.equal(run('commit(structuredClone(state))'), true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(lib.el('#storage-status').textContent, /could not be saved on this device/);
  assert.equal(lib.context.alerts.length, 1);
  lib.context.deviceVault.saveState = realSave;
  assert.equal(run('state.records[0].data.Title'), 'The Lighthouse Almanac');

  // A browser saved before this catalog update keeps its personal changes.
  run(`var oldSave={version:1,records:original.map(b=>({id:sourceId(b),data:structuredClone(b),deleted:false})),history:[{action:'personal-note'}]};
oldSave.records[0].data['Shelf Code']='My desk';oldSave.records[0].deleted=true;
oldSave.records.push({id:'copy-personal',data:{Title:'My own entry'},deleted:false});
var upgraded=migrateHandoff(oldSave);`);
  assert.equal(run("upgraded.records[0].data['Shelf Code']"), 'My desk');
  assert.equal(run('upgraded.records[0].deleted'), true);
  assert.equal(run("upgraded.records[0].data['Shelf Sequence']"), 1);
  assert.equal(run("upgraded.records.find(r=>r.id==='source-row-12').data.Format"), 'Hardcover');
  assert.equal(run("upgraded.records.find(r=>r.id==='source-row-5').historicalOnly"), true);
  assert.equal(run("upgraded.records.some(r=>r.id==='copy-personal')"), true);
  assert.equal(run('upgraded.records.length'), 13);
  assert.equal(run('upgraded.handoffConflicts.length'), 1);
  assert.equal(
    run("upgraded.history.filter(h=>h.action==='handoff update').every(h=>h.at==='2030-01-15')"),
    true,
  );
  assert.equal(run('JSON.stringify(migrateHandoff(upgraded))===JSON.stringify(upgraded)'), true);
  assert.equal(run("oldSave.records.find(r=>r.id==='source-row-12').data.Format"), 'Paperback');
  // An original that an older save had removed is not brought back...
  assert.equal(
    run(
      "(()=>{const x=structuredClone(oldSave);x.records=x.records.filter(r=>r.id!=='source-row-4');return migrateHandoff(x).records.some(r=>r.id==='source-row-4')})()",
    ),
    false,
  );
  // ...but a library begun with no catalog receives all of it, and keeps its own copies.
  run(`var begun={version:1,catalogRevision:null,history:[],records:[{id:'copy-mine',data:{Title:'Mine'},deleted:false}]};
var filled=migrateHandoff(begun);`);
  assert.equal(run('filled.records.length'), 13);
  assert.equal(run("filled.records.some(r=>r.id==='copy-mine')"), true);
  assert.equal(run('filled.catalogRevision'), '2030-01-15');
  console.log(
    'PASS: records rebuilt from the catalog, search, contained works, backup validation, saving, and catalog updates.',
  );

  // ---- A device that has saved records but no catalog yet -------------------
  const savedState = lib.saved.get(KEY);
  // Such a device saved its library before sealing existed, where the vault finds it.
  const waiting = page({}, new Map([[KEY, savedState]]), true);
  waiting.load('vault.js', 'boot.js');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(waiting.run('deviceVault.status'), 'legacy');
  waiting.load(...core);
  assert.equal(waiting.run('storageError'), false);
  assert.equal(waiting.run('state.records.length'), 12);
  assert.equal(waiting.run('active().length'), 11);
  assert.equal(waiting.run('state.catalogRevision'), '2030-01-15');
  assert.equal(waiting.run("fields.includes('Location Verified')"), true);
  assert.deepEqual([...waiting.saved.keys()], [KEY]);
  // Once the catalog arrives, the same saved records load unchanged.
  const arrived = withCatalog(new Map([[KEY, savedState]]));
  assert.equal(arrived.run('storageError'), false);
  assert.equal(arrived.run('JSON.stringify(state)'), savedState);
  assert.deepEqual([...arrived.saved.keys()], [KEY]);
  // Saved data that cannot be read opens the library at once, so what is left can be exported.
  const damaged = withCatalog(new Map([[KEY, '{not json']]));
  assert.equal(damaged.run('storageError'), true);
  assert.equal(damaged.run('appLocked'), false);
  console.log('PASS: saved records stay usable before the catalog is loaded, and unchanged after.');

  // ---- A newer catalog arrives ---------------------------------------------------
  // The catalog is updated in the private repository: one shelf code changes again, a
  // note is added, a binding is corrected, and a new copy arrives.
  const newer = (date = '2030-06-01') => {
    const c = sample();
    c.handoff.revision = date;
    c.handoff.rows[2]['Shelf Code'] = 'P05';
    c.handoff.rows[4] = { Notes: 'Signed by the author' };
    c.handoff.rows[12] = { Format: 'Library binding' };
    c.handoff.added.push({
      id: 'acquisition-' + date + '-anewarrival',
      data: { ...blank, Title: 'A New Arrival' },
      deleted: false,
    });
    return c;
  };
  const firstDefaults = JSON.parse(run('JSON.stringify(HANDOFF.records)'));
  // A device's copies under the first catalog: one personal edit and one copy of its own.
  const held = () => {
    const records = structuredClone(firstDefaults);
    records.find((r) => r.id === 'source-row-12').data.Format = 'Spiral-bound';
    records.push({ id: 'copy-mine', data: { Title: 'Mine' }, deleted: false });
    return { version: 1, catalogRevision: '2030-01-15', catalogSha: 'sha-1', history: [], records };
  };
  const loadWith = (catalog, device, saved) => {
    const p = page(
      { LIBRARY_DATA: catalog.library, HANDOFF_OVERLAY: catalog.handoff, storedCatalog: device },
      new Map(saved ? [[KEY, JSON.stringify(saved)]] : []),
    );
    p.load(...core);
    return p;
  };
  const earlierCatalog = { sha: 'sha-1', revision: '2030-01-15', records: firstDefaults };
  const moved = loadWith(newer(), { sha: 'sha-2', previous: earlierCatalog }, held());
  const field = (p, id, name) =>
    p.run(
      'state.records.find(r=>r.id===' + JSON.stringify(id) + ').data[' + JSON.stringify(name) + ']',
    );
  assert.equal(moved.run('storageError'), false);
  assert.equal(moved.run('state.catalogRevision+" "+state.catalogSha'), '2030-06-01 sha-2');
  // A value the older catalog supplied follows the newer catalog, with no conflict raised.
  assert.equal(field(moved, 'source-row-2', 'Shelf Code'), 'P05');
  assert.equal(field(moved, 'source-row-4', 'Notes'), 'Signed by the author');
  // The reader's own edit is kept, and listed as differing from the catalog.
  assert.equal(field(moved, 'source-row-12', 'Format'), 'Spiral-bound');
  assert.equal(moved.run('state.handoffConflicts.length'), 1);
  assert.equal(
    moved.run('state.handoffConflicts[0].Field+":"+state.handoffConflicts[0]["Handoff value"]'),
    'Format:Library binding',
  );
  assert.equal(moved.run("state.records.some(r=>r.id==='copy-mine')"), true);
  assert.equal(
    moved.run("state.records.some(r=>r.id==='acquisition-2030-06-01-anewarrival')"),
    true,
  );
  assert.equal(moved.run('state.records.length'), 14);
  assert.equal(moved.saved.has(KEY + '-before-2030-06-01'), true);
  // Without the older catalog to compare with, the same save is treated more cautiously:
  // the shelf code looks like an edit and is kept.
  const cautious = loadWith(newer(), { sha: 'sha-2' }, held());
  assert.equal(field(cautious, 'source-row-2', 'Shelf Code'), 'P02');
  assert.equal(cautious.run('state.handoffConflicts.length'), 2);
  // A corrected catalog with the same date is applied too.
  const corrected = loadWith(
    newer('2030-01-15'),
    { sha: 'sha-1b', previous: earlierCatalog },
    held(),
  );
  assert.equal(corrected.run('state.catalogSha'), 'sha-1b');
  assert.equal(field(corrected, 'source-row-2', 'Shelf Code'), 'P05');
  assert.equal(field(corrected, 'source-row-12', 'Format'), 'Spiral-bound');
  // A device that has not yet noted its catalog's fingerprint notes it, and changes nothing else.
  const unstamped = held();
  delete unstamped.catalogSha;
  const noted = loadWith(sample(), { sha: 'sha-1' }, unstamped);
  assert.equal(noted.run('state.catalogSha'), 'sha-1');
  assert.equal(noted.run('JSON.stringify(state.records)'), JSON.stringify(unstamped.records));
  assert.deepEqual([...noted.saved.keys()], [KEY]);
  // The field-by-field rule on its own.
  moved.context.copyData = { a: 'old', b: 'mine', c: 'same', d: 'new' };
  assert.equal(
    JSON.stringify(
      moved.run(
        "upgradeFields(copyData,{a:'old',b:'old',c:'same',d:'old'},{a:'new',b:'new',c:'same',d:'new',e:'added'})",
      ),
    ),
    JSON.stringify([{ field: 'b', mine: 'mine', catalog: 'new' }]),
  );
  assert.equal(
    JSON.stringify(moved.context.copyData),
    JSON.stringify({ a: 'new', b: 'mine', c: 'same', d: 'new', e: 'added' }),
  );
  console.log(
    "PASS: a newer or corrected catalog updates saved copies and keeps the reader's own edits.",
  );

  // ---- The vault: sealing what a device saves -----------------------------------
  const sealing = page({}, new Map(), true);
  sealing.load('vault.js');
  assert.equal(
    await sealing.run(`(async()=>{
      const made = await makeKeyslot('github_pat_first');
      globalThis.slot = made.slot; globalThis.rawKey = made.raw;
      const opened = await openKeyslot(made.slot, 'github_pat_first');
      return made.raw.length === 32 && opened.join() === made.raw.join() && !JSON.stringify([...made.slot.sealed]).includes(made.raw.slice(0,8).join());
    })()`),
    true,
  );
  await assert.rejects(
    sealing.run("openKeyslot(slot, 'github_pat_other')"),
    /does not open this device/,
  );
  // A renewed password re-seals the same key: everything sealed before still opens.
  assert.equal(
    await sealing.run(`(async()=>{
      const key = await dataKey(rawKey);
      globalThis.sealedNote = await sealBytes(key, 'state', new TextEncoder().encode('the saved library'));
      const renewed = (await makeKeyslot('github_pat_second', rawKey)).slot;
      const again = await dataKey(await openKeyslot(renewed, 'github_pat_second'));
      globalThis.deviceKey = again;
      return new TextDecoder().decode(await openBytes(again, 'state', sealedNote)) === 'the saved library' &&
        !new TextDecoder().decode(sealedNote.data).includes('library');
    })()`),
    true,
  );
  await assert.rejects(sealing.run("openKeyslot(slot, 'github_pat_second')"));
  // The app's scripts run in one shared scope, in the order index.html lists them. So no
  // two may declare the same name at their top level: the second would not load at all.
  {
    const page = script('index.html'),
      names = [...page.matchAll(/(?:src|href)="([\w-]+\.js)"/g)].map((m) => m[1]),
      declared = new Map();
    for (const name of [...new Set(names)]) {
      if (name === 'library-worker.js') continue;
      for (const m of script(name).matchAll(
        /^(?:async\s+)?(?:const|let|var|function\*?|class)\s+([A-Za-z_$][\w$]*)/gm,
      )) {
        assert.equal(
          declared.has(m[1]) && declared.get(m[1]) !== name,
          false,
          m[1] + ' is declared in both ' + declared.get(m[1]) + ' and ' + name,
        );
        declared.set(m[1], name);
      }
    }
    assert.ok(declared.size > 500);
    // And the vault has every method the app calls on it: a stand-in is used elsewhere in
    // these tests, so a method lost from the real one would otherwise go unnoticed.
    const called = new Set();
    for (const name of new Set(names))
      for (const m of script(name).matchAll(/\bdeviceVault\.([A-Za-z]+)\??\.?\(/g))
        called.add(m[1]);
    assert.ok(called.has('takePassword') && called.has('leaveForReload') && called.size > 10);
    for (const method of called)
      assert.equal(
        sealing.run('typeof deviceVault.' + method),
        'function',
        'deviceVault.' + method,
      );
  }
  // A sign-in left for the page that loads next: it opens with the key it was sealed under,
  // within a minute, and the note itself gives nothing away.
  assert.equal(
    await sealing.run(`(async()=>{
      const now = 1800000000000, left = await sealForReload('github_pat_TESTONLY', now);
      globalThis.leftNote = left.note; globalThis.leftKey = left.key; globalThis.leftAt = now;
      const other = await sealForReload('github_pat_other', now);
      return [
        await openFromReload(left.key, left.note, now + 5000),
        await openFromReload(left.key, left.note, now + 60001),
        await openFromReload(left.key, left.note, now - 1),
        await openFromReload(other.key, left.note, now + 5000),
        await openFromReload(null, left.note, now + 5000),
        await openFromReload(left.key, 'library-reload:{not json', now),
        await openFromReload(left.key, '', now),
        left.note.includes('TESTONLY') || left.note.includes(btoa('github_pat_TESTONLY')),
        left.key.extractable,
      ].join('|');
    })()`),
    'github_pat_TESTONLY|||||||false|false',
  );
  // A note whose time has been altered no longer opens: the time is sealed in with it.
  assert.equal(
    await sealing.run(`(async()=>{
      const note = JSON.parse(leftNote.slice('library-reload:'.length));
      note.until += 3600000;
      return await openFromReload(leftKey, 'library-reload:' + JSON.stringify(note), leftAt + 3600000);
    })()`),
    null,
  );
  // A sealed item opens only under its own name, and not after being changed.
  await assert.rejects(sealing.run("openBytes(deviceKey, 'catalog', sealedNote)"));
  await assert.rejects(
    sealing.run(
      "(()=>{const copy={...sealedNote,data:sealedNote.data.slice()};copy.data[0]^=1;return openBytes(deviceKey,'state',copy)})()",
    ),
  );
  assert.equal(
    sealing.run('isSealed(sealedNote) && !isSealed({catalog:{}}) && !isSealed(null)'),
    true,
  );
  // Two sealings of the same thing never look alike.
  assert.equal(
    await sealing.run(
      "(async()=>{const a=await sealBytes(deviceKey,'x',new Uint8Array(8)),b=await sealBytes(deviceKey,'x',new Uint8Array(8));return a.data.join()!==b.data.join()})()",
    ),
    true,
  );
  // A photo is sealed under its own key, and comes back as the same picture.
  assert.equal(
    await sealing.run(`(async()=>{
      await deviceVault.start();
      return deviceVault.status;
    })()`),
    'new',
  );
  console.log(
    'PASS: the vault opens only with its password, survives a renewed one, and detects changes.',
  );

  // ---- CSV export ------------------------------------------------------------
  assert.equal(run("csvCell('=SUM(A1)')"), '"\'=SUM(A1)"');
  assert.equal(run("csvCell('-5 degrees')"), '"\'-5 degrees"');
  assert.equal(run("csvCell('@home')"), '"\'@home"');
  assert.equal(run('csvCell(-5)'), '"-5"');
  assert.equal(run('csvCell(\'He said "hi"\')'), '"He said ""hi"""');
  assert.equal(run('csvCell(null)'), '""');
  assert.equal(run("csvCell('0-306-40615-2')"), '"0-306-40615-2"');
  assert.equal(run('catalogCSV().split("\\r\\n").length'), 13);
  console.log('PASS: CSV export quotes cells and neutralizes formulas.');

  // ---- Reading room ----------------------------------------------------------
  lib.load('reading.js');
  const starfall = run("seriesGuide(active(),'Starfall')");
  assert.equal(starfall.rows.length, 9);
  assert.equal(starfall.rows[0][1].length, 1);
  assert.equal(starfall.rows[1][1].length, 0);
  assert.match(starfall.rows[3][1][0].data.Title, /Omnibus 2/);
  assert.equal(starfall.rows[3][1][0].id, starfall.rows[5][1][0].id);
  assert.equal(starfall.rows.filter(([, copies]) => copies.length).length, 5);
  assert.equal(starfall.end[0], 9);
  const salt = run("seriesGuide(active(),'The Salt Road')");
  assert.equal(salt.rows.length, 3);
  assert.equal(
    salt.rows.every(([, copies]) => copies[0].id === 'source-row-9'),
    true,
  );
  assert.equal(run("tonightPicks(active(),'New reader','',false).length"), 0);
  assert.equal(run("tonightPicks(active(),'New reader','',true).length"), 3);
  assert.equal(
    run(`(()=>{
  const a={id:'a',data:{Title:'One story',Author:'One author',Genre:'Fantasy'},readers:[{name:'Ann',status:'Finished',note:'Loved it'}]};
  const b={id:'b',data:{...a.data}};
  return tonightPicks([a,b],'ann','Fantasy',true).length===0 &&
    tonightPicks([a,b],'Sam','Fantasy',true)[0].notes[0].note==='Loved it';
})()`),
    true,
  );
  console.log(
    'PASS: series gaps, omnibus and collected volumes, reader status, family recommendations and duplicate editions.',
  );

  // ---- Bookstore mode --------------------------------------------------------
  lib.load('bookstore.js');
  assert.equal(run("canonicalISBN('ISBN-10: 0-306-40615-2')"), '9780306406157');
  assert.equal(run("canonicalISBN('0-8044-2957-X')"), '9780804429573');
  assert.equal(run("canonicalISBN('9780306406158')"), '');
  assert.equal(run("searchBookstore(active(),'9780306406157','','').copies.length"), 1);
  assert.equal(
    run("searchBookstore(active(),'9781861972712','tidewater','reed').copies.length"),
    1,
  );
  assert.equal(run("searchBookstore(active(),'9781861972712','','').copies.length"), 0);
  assert.equal(
    run(`(()=>{
  const records=[{data:{Title:'Title'},readers:[{name:'Ann',status:'Want to read',note:'Try this'},{name:'Ben',status:'Finished',note:''}]}];
  return profileLists(records,'ann').lists.get('Want to read').length===1 &&
    profileLists(records,'Ben').lists.get('Finished').length===1 && profileLists(records,'Ben').notes.length===0;
})()`),
    true,
  );
  // The guided ISBN pass: which books still need one, shelf by shelf, and attaching it.
  lib.load('isbn-pass.js');
  const needing = run(
    '[...shelvesNeedingIsbn(active())].map(([shelf,list])=>shelf+":"+list.length).join(",")',
  );
  assert.equal(needing, 'G01:1,G02:1,P02:2,Shelf unrecorded:6');
  assert.equal(
    run("shelvesNeedingIsbn(active()).get('P02').some(r=>r.id==='source-row-12')"),
    false,
  );
  assert.equal(
    run(`isbnPassOrder([
      {id:'c',data:{'Shelf Sequence':null}},{id:'b',data:{'Shelf Sequence':2}},
      {id:'d',data:{}},{id:'a',data:{'Shelf Sequence':1}},
    ]).map(r=>r.id).join('')`),
    'abcd',
  );
  assert.equal(run("attachIsbn('source-row-4','not an isbn')"), false);
  assert.equal(run("attachIsbn('source-row-4','0-8044-2957-X')"), true);
  assert.equal(run("state.records.find(r=>r.id==='source-row-4').data.ISBN"), '9780804429573');
  assert.equal(
    run("state.history.at(-1).action+':'+state.history.at(-1).before.ISBN"),
    'edit:null',
  );
  assert.equal(run("shelvesNeedingIsbn(active()).has('G01')"), false);
  assert.equal(
    run("copiesWithIsbn('9780804429573','source-row-9').map(r=>r.id).join()"),
    'source-row-4',
  );
  assert.equal(run("searchBookstore(active(),'080442957X','','').copies.length"), 1);
  // Covers: which books could have one fetched, and where from.
  lib.context.photoUrls = new Map([['source-row-12/Cover', 'blob:already']]);
  lib.context.photoKey = (id, type) => id + '/' + type;
  lib.load('covers.js');
  assert.equal(
    run("coverUrl('9780804429573')"),
    'https://covers.openlibrary.org/b/isbn/9780804429573-L.jpg?default=false',
  );
  assert.equal(run('coversMissing(active()).map(r=>r.id).join()'), 'source-row-4');
  assert.match(script('index.html'), /connect-src[^;]*https:\/\/covers\.openlibrary\.org/);
  console.log(
    'PASS: ISBN validation and matching, the guided ISBN pass, covers, edition fallback, personal reading lists.',
  );

  // ---- Loans and wishes ------------------------------------------------------
  const wished = {
    id: 'test-wish',
    title: 'Winter book',
    author: '',
    edition: 'Matching hardcover',
    reason: 'Complete set',
    found: false,
  };
  lib.context.wished = wished;
  assert.equal(
    run('validateBackup({...state,wishes:[wished]}).wishes[0].edition'),
    'Matching hardcover',
  );
  assert.throws(() => run('validateBackup({...state,wishes:[wished,wished]})'), /wish list/);
  assert.equal(run('mergeImportedWishes([wished],[{...wished,found:true}])[0].found'), true);
  assert.equal(run("validLoanDate('2026-02-30')"), false);
  assert.equal(run("validLoanDate('2024-02-29')"), true);
  assert.equal(
    run(
      "tonightPicks([{data:{Title:'Loaned'},loan:{borrower:'Sam',date:'2026-03-02'}}],'','',true).length",
    ),
    0,
  );
  // A loan may carry a due date, and the list puts overdue copies first.
  assert.equal(run("daysBetween('2026-12-01','2026-12-15')"), 14);
  assert.equal(run("daysOverdue({date:'2026-11-01',due:'2026-11-20'},'2026-12-01')"), 11);
  assert.equal(run("daysOverdue({date:'2026-11-01',due:'2026-12-01'},'2026-12-01')"), 0);
  assert.equal(run("daysOverdue({date:'2026-11-01'},'2026-12-01')"), 0);
  assert.equal(
    run("loanTiming({date:'2026-11-01',due:'2026-11-20'},'2026-12-01')"),
    'Out 30 days · overdue by 11 days',
  );
  assert.equal(
    run("loanTiming({date:'2026-12-01',due:'2026-12-15'},'2026-12-01')"),
    'Lent today · due 2026-12-15',
  );
  assert.equal(run("loanTiming({date:'2026-11-30'},'2026-12-01')"), 'Out 1 day');
  assert.equal(
    run(`[
      {id:'no-due-old',loan:{date:'2026-10-01'}},
      {id:'due-soon',loan:{date:'2026-11-20',due:'2026-12-05'}},
      {id:'late-a-bit',loan:{date:'2026-11-01',due:'2026-11-28'}},
      {id:'late-a-lot',loan:{date:'2026-11-10',due:'2026-11-15'}},
      {id:'no-due-new',loan:{date:'2026-11-25'}},
    ].sort(loanOrder('2026-12-01')).map(r=>r.id).join(',')`),
    'late-a-lot,late-a-bit,due-soon,no-due-old,no-due-new',
  );
  lib.context.lentCopy = {
    ...run('structuredClone(state.records[0])'),
    loan: { borrower: 'Sam', date: '2026-11-01', due: '2026-11-20' },
  };
  assert.equal(
    run('validateBackup({...state,records:[lentCopy]}).records[0].loan.due'),
    '2026-11-20',
  );
  assert.throws(
    () =>
      run("validateBackup({...state,records:[{...lentCopy,loan:{...lentCopy.loan,due:'soon'}}]})"),
    /loan/,
  );
  console.log(
    'PASS: loan dates, due dates and overdue order, availability, wish list validation and backup merging.',
  );

  lib.load('discovery.js');
  assert.equal(
    run(`(()=>{
  state.wishes=[{...wished,isbn:'0-306-40615-2'}];
  return wishedTitles({ISBN:'9780306406157',Title:''}).length;
})()`),
    1,
  );
  assert.equal(
    run(`(()=>{
  state.wishes[0].found=true;
  return wishedTitles({ISBN:'9780306406157',Title:wished.title}).length;
})()`),
    0,
  );
  assert.equal(
    run(`(()=>{
  const records=active(), guide=seriesGuide(records,'Starfall');
  const finished=guide.rows.find(([number])=>number==='4')[1];
  const html=profileDiscoveries(records,'Test reader',finished);
  return html.includes('Volume 7') && html.includes('Starfall, Vol. 7');
})()`),
    true,
  );
  console.log('PASS: wish ISBN equivalence, found wishes excluded, next volume after an omnibus.');

  // ---- Password-protected backups -------------------------------------------
  lib.load('backup-crypto.js');
  lib.context.secretText = JSON.stringify({ version: 1, note: 'Ünïcode survives', records: [] });
  assert.equal(
    await run(`(async()=>{
      const file = await encryptBackup(secretText, 'correct horse battery');
      globalThis.lockedFile = file;
      const plain = new TextDecoder().decode(file);
      return isEncryptedBackup(file) && !plain.includes('survives') &&
        (await decryptBackup(file, 'correct horse battery')) === secretText;
    })()`),
    true,
  );
  await assert.rejects(run("decryptBackup(lockedFile, 'wrong password')"), /Wrong password/);
  // A changed byte, in the encrypted part or in the first line, is detected.
  await assert.rejects(
    run(
      `(async()=>{const f=lockedFile.slice();f[f.length-1]^=1;return decryptBackup(f,'correct horse battery')})()`,
    ),
    /Wrong password, or the file is damaged/,
  );
  await assert.rejects(
    run(
      `(async()=>{const f=lockedFile.slice();const i=new TextDecoder().decode(f).indexOf('600000');f[i]=0x37;return decryptBackup(f,'correct horse battery')})()`,
    ),
    /Wrong password, or the file is damaged/,
  );
  assert.equal(run('isEncryptedBackup(new TextEncoder().encode(secretText))'), false);
  assert.equal(
    await run(`(async()=>{
      const a = await encryptBackup(secretText, 'same password'), b = await encryptBackup(secretText, 'same password');
      return new TextDecoder().decode(a) !== new TextDecoder().decode(b);
    })()`),
    true,
  );
  console.log('PASS: protected backups open only with their password, and tampering is detected.');

  // ---- Photo sync ---------------------------------------------------------------
  lib.load('photo-sync.js');
  // File names are safe for any key and turn back into it; other files are ignored.
  for (const key of ['source-row-2/Cover', 'copy-1/Sprayed edges', 'item-photo/é ü/x'])
    assert.equal(run('photoKeyFromFile(photoFileName(' + JSON.stringify(key) + '))'), key);
  assert.match(run("photoFileName('source-row-2/Cover')"), /^[A-Za-z0-9_-]+\.jpg$/);
  assert.equal(run("photoKeyFromFile('README.md')"), null);
  assert.equal(run("photoKeyFromFile('not base64!.jpg')"), null);
  // Fingerprints match Git's own, so local photos can be compared with the repository's.
  assert.equal(
    await run('gitBlobSha(new Uint8Array())'),
    'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391',
  );
  assert.equal(
    await run("gitBlobSha(new TextEncoder().encode('hello\\n'))"),
    'ce013625030ba8dba906f756967f9e9ca394464a',
  );
  const plan = (local, remote, base) =>
    JSON.stringify(
      run('photoPlan(' + [local, remote, base].map((x) => JSON.stringify(x)).join(',') + ')'),
    );
  const planned = (upload, download) => JSON.stringify({ upload, download });
  assert.equal(plan({ a: '1' }, { a: '1' }, { a: '1' }), planned([], [])); // in step
  assert.equal(plan({ a: '1' }, {}, {}), planned(['a'], [])); // new here
  assert.equal(plan({}, { a: '1' }, {}), planned([], ['a'])); // new there
  assert.equal(plan({ a: '2' }, { a: '1' }, { a: '1' }), planned(['a'], [])); // replaced here
  assert.equal(plan({ a: '1' }, { a: '2' }, { a: '1' }), planned([], ['a'])); // replaced there
  assert.equal(plan({ a: '2' }, { a: '3' }, { a: '1' }), planned([], ['a'])); // replaced on both: shared wins
  assert.equal(plan({ a: '1' }, {}, { a: '1' }), planned(['a'], [])); // gone from the repository: put back
  assert.equal(plan({}, { a: '1' }, { a: '1' }), planned([], ['a'])); // gone from this device: fetched again
  assert.equal(
    plan({ a: '1', b: '2', c: '9' }, { b: '2', c: '3', d: '4' }, { c: '3' }),
    planned(['a', 'c'], ['d']),
  );
  // A device and a repository, each just a list of photos, to sync one with the other.
  const shed = vm.createContext({
    atob,
    btoa,
    TextEncoder,
    TextDecoder,
    Blob,
    console,
    crypto: crypto.webcrypto,
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
  });
  vm.runInContext(
    `var held = new Map(), kept = {}, log = [], note = null, photoUrls = new Map(), render = () => {};
    var state = { records: [{ id: 'item-1', collectionId: 'set-movies', data: { cover: 'item-photo/new', other: 'item-photo/second' } }, { id: 'item-2', collectionId: 'set-movies', deleted: true, data: { cover: 'item-photo/archived' } }, { id: 'b', data: { Title: 'item-photo/not-one' } }] };
    var photoReady = Promise.resolve({});
    var readPhotos = async () => [...held].map(([k, text]) => [k, new Blob([text])]);
    var storePhotos = async (db, all) => { for (const [k, blob] of all) held.set(k, await blob.text()); };
    var dropPhotos = async (db, keys) => { for (const k of keys) { held.delete(k); photosFresh.delete(k); } };
    var readDeviceNote = async () => note, writeDeviceNote = async (name, value) => { note = value; };
    var photoDataURL = async (blob) => 'data:,' + btoa(await blob.text());
    var sha = (text) => gitBlobSha(new TextEncoder().encode(text));
    var nameOf = (path) => photoKeyFromFile(path.split('/').at(-1));
    var api = {
      repo: 'r',
      get: async (path) => path.includes('/trees/')
        ? { tree: await Promise.all(Object.entries(kept).map(async ([k, text]) => ({ type: 'blob', path: photoFileName(k), sha: await sha(text) }))) }
        : { encoding: 'base64', content: btoa((await Promise.all(Object.values(kept).map(async (t) => [await sha(t), t]))).find(([s]) => path.endsWith(s))[1]) },
      put: async (path, body) => { kept[nameOf(path)] = atob(body.content); log.push('put ' + nameOf(path)); },
      remove: async (path, body) => { if (await sha(kept[nameOf(path)]) !== body.sha) throw Error('sha'); delete kept[nameOf(path)]; log.push('remove ' + nameOf(path)); },
    };
    var turn = 0;
    var go = async (now) => { log.length = 0; await syncPhotos(api, [{ name: 'photos', type: 'dir', sha: 'tree' + turn++ }], () => {}, now); return log.join(); };`,
    shed,
  );
  vm.runInContext(fs.readFileSync('photo-sync.js', 'utf8'), shed);
  const inShed = (code) => vm.runInContext(code, shed);
  const places = () =>
    inShed("[...held.keys()].sort().join() + ' | ' + Object.keys(kept).sort().join()");
  // A replaced photo goes from the folder and the device, whichever still has it. One that a
  // copy uses stays, an archived copy's included, and so does every photo of a book.
  inShed(
    "kept = { 'item-photo/old': '1', 'item-photo/archived': '2', 'b/Cover': '3' }; held = new Map([['item-photo/old', '1'], ['item-photo/new', '4'], ['b/Cover', '3']])",
  );
  assert.equal(await inShed('go()'), 'remove item-photo/old,put item-photo/new');
  assert.equal(
    places(),
    'b/Cover,item-photo/archived,item-photo/new | b/Cover,item-photo/archived,item-photo/new',
  );
  // A device that has not caught up cannot bring it back for good.
  inShed("kept['item-photo/old'] = '1'");
  assert.equal(await inShed('go()'), 'remove item-photo/old');
  assert.equal(inShed("held.has('item-photo/old')"), false);
  // A new photo waits a while, so that one taken again at once is the only one ever sent.
  inShed("held.set('b/Cover', 'blurred'); photosChanged('b/Cover')");
  assert.equal(await inShed('go()'), '');
  inShed("held.set('b/Cover', 'sharp'); photosChanged('b/Cover')");
  assert.equal(await inShed('go()'), '');
  assert.equal(
    inShed("held.get('b/Cover') + ' ' + kept['b/Cover'] + ' ' + photosFresh.size"),
    'sharp 3 1',
  );
  inShed("photosFresh.set('b/Cover', Date.now() - 200000)");
  assert.equal(await inShed('go()'), 'put b/Cover');
  assert.equal(inShed("kept['b/Cover'] + ' ' + photosFresh.size"), 'sharp 0');
  // Asked to sync now, it does not wait.
  inShed("held.set('b/Spine', 's'); photosChanged('b/Spine')");
  assert.equal(await inShed('go(true)'), 'put b/Spine');
  // A photo saved a moment before its copy is neither sent nor thrown away.
  inShed("held.set('item-photo/second-to-be', 't'); photosChanged('item-photo/second-to-be')");
  assert.equal(await inShed('go(true)'), '');
  assert.equal(inShed("held.has('item-photo/second-to-be')"), true);
  // More replacements than one sync sends: none is lost to the picture it replaces.
  inShed(
    "for (let i = 0; i < 25; i++) { const k = 'book' + String(i).padStart(2, '0') + '/Cover'; held.set(k, 'old'); kept[k] = 'old'; }",
  );
  await inShed('go(true)');
  inShed(
    "for (const k of held.keys()) if (k.startsWith('book')) { held.set(k, 'new'); photosChanged(k); }",
  );
  await inShed('go(true)');
  await inShed('go(true)');
  assert.equal(
    inShed(
      "[held.values(), Object.values(kept)].map((all) => [...all].filter((t) => t === 'new').length).join()",
    ),
    '25,25',
  );
  console.log(
    'PASS: photo file names, Git fingerprints, which photos to send or fetch, and a replaced photo going from everywhere.',
  );

  // ---- Other collections -----------------------------------------------------
  const customFixture = run("templateSchema('blank')");
  customFixture.id = 'set-fixture';
  customFixture.name = 'Games';
  lib.context.customFixture = customFixture;
  assert.equal(
    run(
      "validateBackup({...state,collections:[customFixture],records:[{id:'item-test',collectionId:'set-fixture',deleted:false,data:{Title:'Game'}}]}).records[0].data.Title",
    ),
    'Game',
  );
  assert.throws(
    () =>
      run(
        "validateBackup({...state,collections:[],records:[{id:'item-test',collectionId:'set-missing',deleted:false,data:{Title:'Game'}}]})",
      ),
    /unknown collection/,
  );
  assert.throws(
    () =>
      run("validateCatalogs({collections:[{...customFixture,details:['missing']}],records:[]})"),
    /card layout/,
  );
  // Every library has Puzzles, Movies and Recipes without making them.
  assert.equal(run("catalogSchemas([]).map(s=>s.name).join(',')"), 'Puzzles,Movies,Recipes');
  assert.equal(
    run("catalogSchemas(undefined).map(s=>s.id).join(',')"),
    'set-puzzles,set-movies,set-recipes',
  );
  assert.equal(
    run("isRecipeSet(catalogSchemas([])[2]) + ':' + catalogSchemas([])[2].icon"),
    'true:recipe',
  );
  // A library that already made a recipe collection of its own is not given a second one...
  assert.equal(
    run(
      "catalogSchemas([{ ...templateSchema('recipes'), id: 'set-own', name: 'Family recipes' }]).map(s=>s.name).join(',')",
    ),
    'Puzzles,Movies,Family recipes',
  );
  // ...any other collection of its own leaves the standard one where it is...
  assert.equal(
    run(
      "catalogSchemas([{ ...templateSchema('games'), id: 'set-steam', name: 'Steam games' }]).map(s=>s.name).join(',')",
    ),
    'Puzzles,Movies,Recipes,Steam games',
  );
  // ...and once the standard one is in the library's own list, it stays beside another.
  assert.equal(
    run(
      "catalogSchemas([{ ...templateSchema('recipes'), id: 'set-own', name: 'Baking' }, templateSchema('recipes')]).map(s=>s.name).join(',')",
    ),
    'Puzzles,Movies,Recipes,Baking',
  );
  // The first recipe, or the first wish for one, writes the standard collection into the
  // library's list: a device on the release before this one finds it there.
  assert.equal(
    run(
      "(() => { const x = { collections: [], records: [{ id: 'b1', data: { Title: 'A book' } }, { id: 'item-p', collectionId: 'set-puzzles', data: { Title: 'P' } }] }; keepStandardSets(x); return x.collections.length; })()",
    ),
    0,
  );
  assert.equal(
    run(
      "(() => { const x = { records: [{ id: 'item-r', collectionId: 'set-recipes', data: { Title: 'Soup' } }] }; keepStandardSets(x); keepStandardSets(x); validateCatalogs(x); return x.collections.map(s => s.id + ':' + s.name).join(); })()",
    ),
    'set-recipes:Recipes',
  );
  assert.equal(
    run(
      "(() => { const x = { records: [], wishes: [{ id: 'w', title: 'Stew', collectionId: 'set-recipes' }] }; keepStandardSets(x); return x.collections.length + ':' + (x.collections[0] !== catalogSchemas([])[2]); })()",
    ),
    '1:true',
  );
  // One a family renamed is left as it is.
  assert.equal(
    run(
      "(() => { const x = { collections: [{ ...templateSchema('recipes'), name: 'Our kitchen' }], records: [{ id: 'item-r', collectionId: 'set-recipes', data: { Title: 'Soup' } }] }; keepStandardSets(x); return x.collections.map(s => s.name).join(); })()",
    ),
    'Our kitchen',
  );
  // Games are a template of their own: what they are and how far along, and nowhere they
  // are kept. A collection of them is made from it, under any name.
  const steam = { ...run("templateSchema('games')"), id: 'set-steam', name: 'Steam games' };
  lib.context.steam = steam;
  assert.equal(steam.icon + '|' + steam.details.join(), 'game|genre,players,status');
  assert.equal(
    run(
      "validateBackup({...state,collections:[steam],records:[{id:'item-g',collectionId:'set-steam',deleted:false,data:{Title:'Raft',genre:'Survival',achievements:true}}]}).records.length",
    ),
    1,
  );
  assert.equal(
    run(
      "[keptSomewhere(steam), keptSomewhere(templateSchema('puzzles')), keptSomewhere(templateSchema('movies'))].join()",
    ),
    'false,true,true',
  );
  // A game that carries its Steam app ID has a way to it on Steam: in the program, and on
  // the web. Anything that is not such a number has none.
  assert.equal(
    run("JSON.stringify(steamLinks({ Title: 'Raft', steamId: 648800 }))"),
    '{"app":"steam://nav/games/details/648800","store":"https://store.steampowered.com/app/648800/","news":"https://store.steampowered.com/news/app/648800"}',
  );
  assert.equal(
    run("steamLinks({ steamId: '648800' }).store"),
    'https://store.steampowered.com/app/648800/',
  );
  assert.equal(
    run(
      "[{}, { steamId: '' }, { steamId: null }, { steamId: 0 }, { steamId: -4 }, { steamId: 1.5 }, { steamId: '12/../x' }, { steamId: 'javascript:1' }].map(d => steamLinks(d)).join()",
    ),
    ',,,,,,,',
  );
  assert.equal(
    steam.fields.some((f) => f.id === 'steamId' && f.type === 'number'),
    true,
  );
  // A menu for each field with choices in use, counting what each choice would show with
  // the other menus applied, in the order the collection lists its choices.
  lib.context.games = [
    { id: 'g1', data: { Title: 'Raft', genre: 'Survival', players: 'Single-player & co-op' } },
    { id: 'g2', data: { Title: 'Valheim', genre: 'Survival', players: 'Single-player & co-op' } },
    { id: 'g3', data: { Title: 'Subnautica', genre: 'Survival', players: 'Single-player' } },
    { id: 'g4', data: { Title: 'Portal 2', genre: 'Puzzle', players: 'Single-player & co-op' } },
    { id: 'g5', data: { Title: 'Unsorted' } },
  ];
  const menus = (chosen) =>
    run(
      'collectionMenus(steam, games, ' +
        JSON.stringify(chosen) +
        ").map(m => m.field.id + ':' + m.values.map(v => v.join('=')).join(',')).join(' | ')",
    );
  assert.equal(
    menus({}),
    'genre:Puzzle=1,Survival=3 | players:Single-player=1,Single-player & co-op=3',
  );
  assert.equal(
    menus({ players: 'Single-player' }),
    'genre:Survival=1 | players:Single-player=1,Single-player & co-op=3',
  );
  // The choice made stays in its menu though nothing else would match it.
  assert.equal(
    menus({ genre: 'Puzzle', players: 'Single-player' }),
    'genre:Puzzle=0,Survival=1 | players:Single-player=0,Single-player & co-op=1',
  );
  assert.equal(
    run(
      "games.filter(r => passesMenus(r, { genre: 'Survival', players: 'Single-player & co-op' })).map(r => r.id).join()",
    ),
    'g1,g2',
  );
  assert.equal(run('games.filter(r => passesMenus(r, {})).length'), 5);
  const oldMovies = run("templateSchema('movies')");
  oldMovies.fields = oldMovies.fields.filter((f) => !['runtime', 'watchStatus'].includes(f.id));
  lib.context.oldMovies = oldMovies;
  assert.equal(
    run(
      "catalogSchemas([oldMovies]).find(s=>s.id==='set-movies').fields.filter(f=>f.id==='runtime').length",
    ),
    1,
  );
  assert.equal(
    oldMovies.fields.some((f) => f.id === 'runtime'),
    false,
  );
  console.log(
    'PASS: collection templates, backup definitions, item references and older movie definitions.',
  );

  // ---- What keeps itself up to date -----------------------------------------------
  // Filters that count, saved shelves, undo, the activity list, the home page's panels,
  // the charts' numbers and the shelf map, on a fresh copy of the invented catalog.
  const everyPage = [
    'cards.js',
    'lists.js',
    'select.js',
    'reading.js',
    'notebook.js',
    'smart-shelves.js',
    'bookstore.js',
    'discovery.js',
    'activity.js',
    'today.js',
    'insights.js',
    'shelf-drag.js',
    'series.js',
    'goals.js',
    'look.js',
    'review.js',
    'reading-room.js',
    'reviews.js',
    'recipes.js',
    'cooking.js',
    'recipe-paste.js',
    'kitchen.js',
    'puzzle-log.js',
    'libraries.js',
    'shop.js',
    'together.js',
    'copy-page.js',
    'adding.js',
    'bookcase.js',
    'views.js',
    'faces.js',
    'pictures.js',
    'qr-label-code.js',
    'join.js',
    'finder.js',
    'sync-panel.js',
    'shelve.js',
    'tidy.js',
    'steam-fill.js',
    'quick-pass.js',
    'history-store.js',
    'parent-code.js',
    'personal.js',
    'lending.js',
    'loan-cards.js',
    'wish-hand.js',
    'space.js',
    'mending.js',
    'keeping.js',
    'endless.js',
    'opening.js',
    'gestures.js',
    'moments.js',
    'version.js',
    'whats-new.js',
    'updates.js',
  ];
  const live = withCatalog();
  live.load(...everyPage);
  const now = live.run;
  now("var ctx = { today: '2026-03-10', added: addedDates() }");
  now("var q = (parts) => ({ search: '', quality: '', sort: 'source', fields: {}, ...parts })");
  // A query narrows by search, by each menu and by one "Show only" test.
  assert.equal(
    now("active().filter(r=>recordPasses(r,q({fields:{Format:'Hardcover'}}),ctx)).length"),
    5,
  );
  assert.equal(
    now(
      "active().filter(r=>recordPasses(r,q({search:'starfal',fields:{Format:'Paperback'}}),ctx)).length",
    ),
    3,
  );
  assert.equal(
    now("active().filter(r=>recordPasses(r,q({quality:'no-such-test'}),ctx)).length"),
    11,
  );
  // A menu counts what each of its own choices would show: its own choice is left out,
  // every other part of the query still applies.
  assert.equal(
    now(
      "JSON.stringify([...facetCounts(active(),q({fields:{Format:'Hardcover'}}),ctx,'Format')].sort())",
    ),
    JSON.stringify([
      ['Hardcover', 5],
      ['Paperback', 4],
      ['Unknown', 2],
    ]),
  );
  assert.equal(
    now(
      "facetCounts(active(),q({search:'starfall',fields:{Format:'Hardcover'}}),ctx,'Format').get('Paperback')",
    ),
    3,
  );
  assert.equal(
    now("facetCounts(active(),q({fields:{Format:'Hardcover'}}),ctx,'Genre').get('Manga')"),
    undefined,
  );
  // The catalog's own copies have no day they were added; an acquisition it dates does,
  // and so does a copy added through the app.
  assert.equal(now("ctx.added.get('acquisition-2030-01-15-emberandash')"), '2030-01-15');
  assert.equal(now("ctx.added.has('source-row-2')"), false);
  assert.equal(now("qualityCounts(active(),q({}),{...ctx,today:'2030-02-01'}).get('recent')"), 1);
  assert.equal(now("qualityCounts(active(),q({}),{...ctx,today:'2030-06-01'}).get('recent')"), 0);
  // Loans feed the same tests: out, out over a month, overdue.
  assert.equal(
    now(
      "saveLoans(['source-row-4'],{borrower:'Sam',date:'2026-01-20',due:'2026-02-01'}) && saveLoans(['source-row-6'],{borrower:'Lee',date:'2026-03-01'})",
    ),
    true,
  );
  assert.equal(
    now(
      "JSON.stringify(['onloan','longloan','overdue'].map(k=>qualityCounts(active(),q({}),ctx).get(k)))",
    ),
    '[2,1,1]',
  );
  assert.equal(
    now("qualityCounts(active(),q({fields:{Format:'Hardcover'}}),ctx).get('onloan')"),
    0,
  );

  // Saved shelves are named queries. They are checked like the rest of a backup.
  now(
    "var shelf = { id: 'shelf-1', name: 'Paperbacks out', query: q({ quality: 'onloan', fields: { Format: 'Paperback' } }) }",
  );
  assert.equal(now('validateBackup({...state,shelves:[shelf]}).shelves.length'), 1);
  assert.throws(() => now('validateBackup({...state,shelves:[shelf,shelf]})'), /saved shel/);
  assert.throws(
    () => now("validateBackup({...state,shelves:[{...shelf,name:' '}]})"),
    /saved shel/,
  );
  assert.throws(
    () =>
      now(
        'validateBackup({...state,shelves:[{...shelf,query:{...shelf.query,fields:{Format:1}}}]})',
      ),
    /saved shel/,
  );
  // Two queries are the same shelf whatever order they are sorted or written in.
  assert.equal(
    now(
      "sameQuery(q({search:' moss ',sort:'title',fields:{Genre:'a',Format:'b'}}),q({search:'moss',fields:{Format:'b',Genre:'a'}}))",
    ),
    true,
  );
  assert.equal(now("sameQuery(q({quality:'onloan'}),q({}))"), false);
  // A shelf's total follows the library; a built-in shelf is listed only while it holds something.
  assert.equal(now('commit({...state,shelves:[shelf]})'), true);
  assert.equal(
    now('JSON.stringify(shelfSummaries(active(),ctx).map(s=>[s.shelf.name,s.count,s.builtIn]))'),
    JSON.stringify([
      ['Out on loan', 2, true],
      ['Overdue', 1, true],
      ['Paperbacks out', 2, false],
    ]),
  );
  assert.equal(now("saveLoans(['source-row-6'],null)"), true);
  assert.equal(now('shelfSummaries(active(),ctx).find(s=>!s.builtIn).count'), 1);

  // Undo puts the copies back, keeps the history and says so in it. It still applies after
  // the change has been shared (a commit that only moves the sync checkpoint)...
  assert.equal(now("state.records.find(r=>r.id==='source-row-6').loan"), null);
  now(
    "commit({...state,syncRepo:'a/b',syncBase:{version:1,records:[],history:[]}},undefined,undefined,true)",
  );
  assert.equal(now('undoChange.label'), 'return of 1 copy');
  now('undoLast()');
  assert.equal(now("state.records.find(r=>r.id==='source-row-6').loan.borrower"), 'Lee');
  assert.equal(now('state.syncRepo'), 'a/b');
  assert.equal(now('JSON.stringify(state.history.at(-1).label)'), '"return of 1 copy"');
  assert.equal(now("state.history.filter(h=>h.action==='return').length"), 1);
  // ...but not once something else has changed the copies in between.
  now("saveLoans(['source-row-6'],null); var offered = undoChange");
  now("(()=>{const x=structuredClone(state);x.records[0].data.Notes='Edited since';commit(x)})()");
  now('undoLast(offered)');
  assert.equal(now("state.records.find(r=>r.id==='source-row-6').loan"), null);
  assert.equal(now('state.records[0].data.Notes'), 'Edited since');

  // A device with a name signs the history it adds, and nothing it merely received.
  now("deviceVault.prefs.deviceName = 'Hall tablet'");
  now(
    "(()=>{const x=structuredClone(state);x.history.push({id:'source-row-9',action:'archive',at:'2030-03-10T09:00:00.000Z'});commit(x)})()",
  );
  assert.equal(now('state.history.at(-1).by'), 'Hall tablet');
  now(
    "(()=>{const x=structuredClone(state);x.history.push({id:'source-row-9',action:'edit',at:'2030-03-10T09:05:00.000Z',before:{},after:{}});commit(x,undefined,undefined,true)})()",
  );
  assert.equal(now('state.history.at(-1).by'), undefined);

  // The history, in plain words.
  const said = (entry, title = 'Tidewater') => {
    live.context.entry = entry;
    live.context.entryTitle = title;
    return now('describeChange(entry, entryTitle)?.text');
  };
  assert.equal(
    said({
      action: 'edit',
      before: { 'Shelf Code': 'G01', Notes: null },
      after: { 'Shelf Code': 'P04', Notes: 'x' },
    }),
    'Moved Tidewater from G01 to P04, and edited Notes',
  );
  assert.equal(
    said({ action: 'edit', before: { Author: 'a' }, after: { Author: 'b' } }),
    'Edited Tidewater: Author',
  );
  assert.equal(
    said({ action: 'lend', after: { borrower: 'Sam', date: '2030-01-20', due: '2030-02-01' } }),
    'Lent Tidewater to Sam, due 2030-02-01',
  );
  assert.equal(
    said({ action: 'return', before: { borrower: 'Sam' } }),
    'Tidewater came back from Sam',
  );
  assert.equal(
    said({
      action: 'reader note',
      before: [],
      after: [{ name: 'Ann', status: 'Finished', note: '' }],
    }),
    'Ann marked Tidewater as finished',
  );
  assert.equal(
    said({ action: 'move shelf', before: 'Garage · G01', after: 'Pretty Side · P04' }),
    'Moved Tidewater from Garage · G01 to Pretty Side · P04',
  );
  assert.equal(said({ action: 'undo', label: 'return of 1 copy' }), 'Undid: return of 1 copy');
  assert.equal(said({ action: 'handoff update' }), undefined);
  // Copies changed in one step make one line; a catalog update's plain date is left out;
  // the newest comes first.
  live.context.feedHistory = [
    {
      id: 'source-row-4',
      action: 'lend',
      at: '2030-03-01T10:00:00.000Z',
      after: { borrower: 'Sam' },
    },
    {
      id: 'source-row-6',
      action: 'lend',
      at: '2030-03-01T10:00:00.000Z',
      after: { borrower: 'Sam' },
    },
    { id: 'source-row-2', action: 'handoff update', at: '2030-01-15' },
    { id: 'source-row-9', action: 'archive', at: '2030-03-02T08:00:00.000Z', by: 'Hall tablet' },
    'not an entry',
  ];
  assert.equal(
    now(
      'JSON.stringify(activityFeed(feedHistory,state.records).map(r=>[r.text,r.ids.length,r.by,r.group]))',
    ),
    JSON.stringify([
      ['Archived The Salt Road: The Complete Trilogy', 1, 'Hall tablet', 'catalog'],
      ['Lent 2 copies to Sam', 2, '', 'loans'],
    ]),
  );

  // The home page: the day's pick is the same all day on every device, skips what is out
  // on loan or already finished, and moves on with the date.
  assert.equal(
    now("todaysPick(active(),'2030-03-10').id"),
    now("todaysPick(active(),'2030-03-10').id"),
  );
  assert.equal(
    now(
      "new Set(Array.from({length:30},(_,i)=>todaysPick(active(),'2030-04-'+String(i+1).padStart(2,'0')).id)).size > 3",
    ),
    true,
  );
  assert.equal(
    now("Array.from({length:60},(_,i)=>todaysPick(active(),'2031-01-'+i)).some(r=>r.loan)"),
    false,
  );
  assert.equal(
    now(
      "todaysPick([{id:'a',data:{},readers:[{name:'Ann',status:'Finished',note:''}]}],'2030-03-10')",
    ),
    null,
  );
  // Loans due back: overdue, or due within three days.
  assert.equal(
    now("JSON.stringify(loansDue(lendable(),'2026-03-10').map(r=>r.id))"),
    '["source-row-4"]',
  );
  assert.equal(now("loansDue(lendable(),'2026-01-25').length"), 0);
  assert.equal(now("loansDue(lendable(),'2026-01-29').length"), 1);
  assert.equal(
    now(
      "JSON.stringify(readingNow([{id:'a',data:{},readers:[{name:'Ann',status:'Reading',note:''},{name:'Ben',status:'Finished',note:''}]}]).map(x=>x.name))",
    ),
    '["Ann"]',
  );

  // The charts' numbers.
  assert.equal(
    now("JSON.stringify(recentMonths('2030-02-15',4))"),
    '["2029-11","2029-12","2030-01","2030-02"]',
  );
  assert.equal(
    now(
      "JSON.stringify(perMonth(['2030-01-03','2030-01-30','2029-06-01','2030-02-01'],recentMonths('2030-02-15',3)))",
    ),
    '[["2029-12",0],["2030-01",2],["2030-02",1]]',
  );
  assert.equal(
    now("JSON.stringify(tally(active(),'Format'))"),
    '[["Hardcover",5],["Paperback",4],["Unknown",2]]',
  );
  assert.equal(
    now(
      "JSON.stringify(readerTotals([{readers:[{name:'Ann',status:'Finished',note:''}]},{readers:[{name:'ann',status:'Reading',note:''},{name:'Ben',status:'',note:'x'}]}]))",
    ),
    JSON.stringify([{ name: 'Ann', Finished: 1, Reading: 1, 'Want to read': 0 }]),
  );

  // The shelf map follows the copies. A cubby lists what the catalog placed there and is
  // still there, then what has arrived since; an unmatched observation stays as it was.
  assert.equal(
    now(
      "JSON.stringify((({copies,unmatched,left})=>[copies,unmatched,left])(cubbyContents('P02',active())))",
    ),
    '[2,0,0]',
  );
  assert.equal(
    now(
      "JSON.stringify((({copies,unmatched,left})=>[copies,unmatched,left])(cubbyContents('P03',active())))",
    ),
    '[0,1,0]',
  );
  // Two copies of one title, seen side by side without knowing which was which, stand in the
  // two places; neither place is drawn empty beside them. One that has moved has left.
  now(
    "var twins = (codes) => codes.map((code, i) => ({ id: 'twin' + i, data: { Title: 'The North’s Edge', 'Shelf Area': 'Pretty Side', 'Shelf Code': code } })), seen = HANDOFF.placements.length; for (const sequence of [1, 2]) HANDOFF.placements.push({ position: 'P20', sequence, title: \"The North's Edge\" })",
  );
  assert.equal(
    now(
      "JSON.stringify((({rows,copies,unmatched,left})=>[rows.map(r=>r.placement?.sequence+r.record.id),copies,unmatched,left])(cubbyContents('P20',twins(['P20','P20']))))",
    ),
    '[["1twin0","2twin1"],2,0,0]',
  );
  now("state.records.push(...twins(['P20', 'P19']))");
  assert.equal(
    now(
      "JSON.stringify((({copies,unmatched,left})=>[copies,unmatched,left])(cubbyContents('P20',active())))",
    ),
    '[1,0,1]',
  );
  now('state.records.splice(-2); HANDOFF.placements.length = seen');
  // Dropping a book on a cubby records the move; dropping it where it already is does nothing.
  assert.equal(now("moveToCubby('source-row-2','P02')"), false);
  assert.equal(now("moveToCubby('source-row-5','P03')"), false);
  assert.equal(now("moveToCubby('source-row-4','P03')"), true);
  assert.equal(
    now(
      'JSON.stringify((({action,before,after,by})=>[action,before,after,by])(state.history.at(-1)))',
    ),
    JSON.stringify(['move shelf', 'G01', 'Pretty Side · P03', 'Hall tablet']),
  );
  assert.equal(now("moveToCubby('source-row-2','P03')"), true);
  assert.equal(
    now(
      "JSON.stringify((({copies,unmatched,left})=>[copies,unmatched,left])(cubbyContents('P02',active())))",
    ),
    '[1,0,1]',
  );
  assert.equal(
    now(
      "JSON.stringify(cubbyContents('P03',active()).rows.map(r=>[r.record?.id??null,!!r.placement]))",
    ),
    JSON.stringify([
      [null, true],
      // Arrivals follow in title order: "The Lighthouse Almanac", then "Tidewater".
      ['source-row-2', false],
      ['source-row-4', false],
    ]),
  );
  now('undoLast()');
  assert.equal(now("state.records.find(r=>r.id==='source-row-2').data['Shelf Code']"), 'P02');

  // ---- The home page, about today and about one reader ---------------------------------
  // A shuffle that a seed decides: the same seed gives the same order, and nothing is lost.
  assert.equal(
    now(
      'JSON.stringify(seededOrder([1,2,3,4,5,6,7,8],42))===JSON.stringify(seededOrder([1,2,3,4,5,6,7,8],42))',
    ),
    true,
  );
  assert.equal(now("seededOrder([1,2,3,4,5,6,7,8],42).sort().join('')"), '12345678');
  assert.equal(
    now(
      "new Set(Array.from({length:20},(_,i)=>seededOrder([1,2,3,4,5,6,7,8],i).join(''))).size > 10",
    ),
    true,
  );
  // For a reader, the day's pick leaves out what that reader has started or finished;
  // "Another" moves on to a different book.
  now(`var two = [
    { id: 'a', data: {}, readers: [{ name: 'Ann', status: 'Reading', note: '' }] },
    { id: 'b', data: {} },
    { id: 'c', data: {} },
  ]`);
  assert.equal(
    now("Array.from({length:30},(_,i)=>todaysPick(two,'2031-02-'+i,'ann').id).includes('a')"),
    false,
  );
  assert.equal(
    now("Array.from({length:30},(_,i)=>todaysPick(two,'2031-02-'+i).id).includes('a')"),
    true,
  );
  assert.notEqual(
    now("todaysPick(two,'2031-02-01','ann',0).id"),
    now("todaysPick(two,'2031-02-01','ann',1).id"),
  );
  assert.equal(
    now("greeting(9,'Ann')+greeting(13,'Ann')+greeting(21,'Ann')"),
    'Good morning, Ann.Good afternoon, Ann.Good evening, Ann.',
  );

  // Choosing who a device belongs to makes a new reader once, and remembers the choice.
  assert.equal(now("chooseReader(' Ann ')"), true);
  assert.equal(now('deviceVault.prefs.reader'), 'Ann');
  now("chooseReader('ann')");
  assert.equal(now("state.history.filter(h=>h.action==='create reader').length"), 1);
  // One tap sets a reader's status, keeps the note they left, and can be undone.
  now(
    "(()=>{const x=structuredClone(state);x.records.find(r=>r.id==='source-row-9').readers=[{name:'Ann',status:'Want to read',note:'Looks good'}];commit(x)})()",
  );
  assert.equal(
    now("JSON.stringify(wantToRead(lendable(),'ann').map(r=>r.id))"),
    '["source-row-9"]',
  );
  assert.equal(now("setReaderStatus('source-row-9','ann','Reading')"), true);
  assert.equal(
    now("JSON.stringify(state.records.find(r=>r.id==='source-row-9').readers)"),
    JSON.stringify([{ name: 'Ann', status: 'Reading', note: 'Looks good' }]),
  );
  assert.equal(now("setReaderStatus('source-row-9','Ann','Reading')"), false);
  assert.equal(
    now(
      "setReaderStatus('source-row-9','','Finished') || setReaderStatus('no-such-copy','Ann','Finished')",
    ),
    false,
  );
  assert.equal(now("wantToRead(lendable(),'Ann').length"), 0);
  assert.equal(
    now("JSON.stringify(readingNow(lendable()).map(x=>x.name+':'+x.record.id))"),
    '["Ann:source-row-9"]',
  );
  now('undoLast()');
  assert.equal(
    now("state.records.find(r=>r.id==='source-row-9').readers[0].status"),
    'Want to read',
  );
  // Books picked for a reader stay listed until that reader has finished them.
  live.context.pickHistory = [
    {
      id: 'source-row-9',
      action: 'reader pick',
      reader: 'Ann',
      sender: 'Ben',
      message: 'Try this',
      at: '2026-03-01T10:00:00.000Z',
    },
    {
      id: 'source-row-12',
      action: 'reader pick',
      reader: 'ann',
      sender: 'Cy',
      message: '',
      at: '2026-03-02T10:00:00.000Z',
    },
    {
      id: 'source-row-12',
      action: 'reader pick',
      reader: 'Ben',
      sender: 'Ann',
      message: '',
      at: '2026-03-03T10:00:00.000Z',
    },
  ];
  assert.equal(
    now("JSON.stringify(picksFor(pickHistory,lendable(),'Ann').map(x=>x.sender))"),
    '["Cy","Ben"]',
  );
  now("setReaderStatus('source-row-9','Ann','Finished')");
  assert.equal(
    now("JSON.stringify(picksFor(pickHistory,lendable(),'Ann').map(x=>x.sender))"),
    '["Cy"]',
  );

  // A series is "nearly complete" with two or more volumes owned and one to three missing.
  assert.equal(now('JSON.stringify(seriesNudges(active()))'), '[]');
  now(`var runs = [
    ...['1', '2', '4'].map((n) => ({ id: 't' + n, data: { Series: 'Tides', 'Series #': n, Title: 'Tides ' + n } })),
    ...['1', '2', '3', '5', '7', '9'].map((n) => ({ id: 'e' + n, data: { Series: 'Embers', 'Series #': n, Title: 'Embers ' + n } })),
    { id: 'lone', data: { Series: 'Solo', 'Series #': '3', Title: 'Solo 3' } },
  ]`);
  assert.equal(
    now('JSON.stringify(seriesNudges(runs))'),
    JSON.stringify([
      { series: 'Tides', missing: ['3'], owned: 3 },
      { series: 'Embers', missing: ['4', '6', '8'], owned: 6 },
    ]),
  );
  assert.equal(now("volumeWish('Tides','3')"), 'Tides, Vol. 3');
  assert.equal(
    now("wishForVolume('Starfall','2') && state.wishes.at(-1).title"),
    'Starfall, Vol. 2',
  );
  assert.equal(now('state.wishes.at(-1).author'), 'Ines Kato');

  // With nothing new, the strip shows what came back or was moved in the last two weeks
  // and is on a shelf now.
  live.context.shelfHistory = [
    { id: 'a', action: 'return', at: '2026-03-05T12:00:00.000Z' },
    { id: 'b', action: 'return', at: '2026-03-06T12:00:00.000Z' },
    { id: 'c', action: 'move shelf', at: '2026-03-07T12:00:00.000Z', before: 'G01', after: 'P03' },
    { id: 'a', action: 'move shelf', at: '2026-01-01T12:00:00.000Z', before: 'G01', after: 'G02' },
    {
      id: 'd',
      action: 'edit',
      at: '2026-03-08T12:00:00.000Z',
      before: { Notes: null },
      after: { Notes: 'x' },
    },
  ];
  now(`var shelved = [
    { id: 'a', data: {} },
    { id: 'b', data: {}, loan: { borrower: 'Sam', date: '2026-03-07' } },
    { id: 'c', data: {} },
    { id: 'd', data: {} },
  ]`);
  assert.equal(
    now(
      "JSON.stringify(backOnShelf(shelved,shelfHistory,'2026-03-10').map(x=>x.record.id+':'+x.how))",
    ),
    '["c:moved","a:returned"]',
  );
  assert.equal(now("backOnShelf(shelved,shelfHistory,'2026-04-10').length"), 0);

  // What other devices changed, in a few words.
  live.context.newsHistory = [
    {
      id: 'source-row-4',
      action: 'lend',
      at: '2026-03-01T10:00:00.000Z',
      after: { borrower: 'Sam' },
    },
    {
      id: 'source-row-6',
      action: 'lend',
      at: '2026-03-01T10:00:00.000Z',
      after: { borrower: 'Sam' },
    },
    {
      id: 'source-row-9',
      action: 'move shelf',
      at: '2026-03-02T08:00:00.000Z',
      before: 'G01',
      after: 'P03',
    },
    { id: 'source-row-12', action: 'archive', at: '2026-03-03T08:00:00.000Z' },
  ];
  assert.equal(
    now(
      'JSON.stringify(arrivalSummary(newsHistory,state.records,new Set(newsHistory.slice(0,3).map(activityKey))))',
    ),
    JSON.stringify({ total: 3, words: '2 loan updates, 1 move' }),
  );
  assert.equal(now('arrivalSummary(newsHistory,state.records,new Set()).total'), 0);

  // The search box: two letters or more, books and other items, titles that start with it first.
  assert.equal(now("homeMatches(active(),'s').length"), 0);
  assert.equal(
    now("JSON.stringify(homeMatches(active(),'starfall').map(r=>r.id))"),
    '["source-row-7","source-row-6","source-row-8"]',
  );
  assert.equal(
    now("homeMatches(active(),'salt').map(r=>r.data.Title).join()"),
    'The Salt Road: The Complete Trilogy',
  );
  assert.equal(
    now(
      "homeMatches([...active(),{id:'p',collectionId:'set-puzzles',data:{Title:'Starry night',pieces:1000}}],'star').map(r=>r.id).includes('p')",
    ),
    true,
  );
  console.log(
    'PASS: filter counts, saved shelves, undo, signed history, the activity list, the home page for the family and for one reader, chart numbers and the shelf map.',
  );

  // ---- Bookmarks, and the card every copy is shown as ---------------------------------
  // A bookmark belongs to the reader the device is set to: here, Ann.
  assert.equal(now('bookmarkReader()'), 'ann');
  assert.equal(now("toggleBookmark('source-row-9')"), true);
  assert.equal(
    now('JSON.stringify(state.bookmarks)'),
    JSON.stringify([{ id: 'source-row-9|ann', copy: 'source-row-9', reader: 'ann' }]),
  );
  assert.equal(now("bookmarkedIds().has('source-row-9')"), true);
  // Pressing again takes it away, and an empty list leaves nothing behind in the library.
  assert.equal(now("toggleBookmark('source-row-9')"), false);
  assert.equal(now('state.bookmarks'), undefined);
  assert.equal(now("toggleBookmark('no-such-copy')"), null);
  // A bookmark makes no entry in the history: it is nobody else's news.
  now('var historyLength = state.history.length');
  // The family's own list is separate from any reader's.
  now("toggleBookmark('source-row-4', '')");
  now("toggleBookmark('source-row-6')");
  now("toggleBookmark('source-row-7')");
  assert.equal(now('state.history.length === historyLength'), true);
  assert.equal(now("JSON.stringify([...bookmarkedIds('')])"), '["source-row-4"]');
  assert.equal(now('JSON.stringify([...bookmarkedIds()])'), '["source-row-6","source-row-7"]');
  // The latest bookmark comes first.
  assert.equal(
    now('JSON.stringify(bookmarksOf(lendable()).map(r=>r.id))'),
    '["source-row-7","source-row-6"]',
  );
  // "Bookmarked" narrows the collection, and is a shelf with a running total.
  assert.equal(
    now(
      "JSON.stringify(active().filter(r=>recordPasses(r,q({quality:'bookmarked'}),queryContext())).map(r=>r.id))",
    ),
    '["source-row-6","source-row-7"]',
  );
  assert.equal(
    now("shelfSummaries(active(),queryContext()).find(s=>s.shelf.id==='builtin-bookmarked').count"),
    2,
  );
  assert.equal(now("recordPasses(active()[0],q({quality:'bookmarked'}),ctx)"), false);
  // A backup with a malformed or repeated bookmark is refused.
  now('var marked = (list) => validateBackup({ ...structuredClone(state), bookmarks: list })');
  assert.equal(now('marked(state.bookmarks).bookmarks.length'), 3);
  assert.throws(() => now("marked([{ id: 'x', copy: 'source-row-4', reader: '' }])"), /bookmark/);
  assert.throws(() => now('marked([state.bookmarks[0], state.bookmarks[0]])'), /bookmark/);
  assert.throws(() => now("marked('all of them')"), /bookmarks/);
  // A device that had no reader is given one: that reader starts with the family's
  // bookmarks, unless they already have their own.
  now("deviceVault.prefs.reader = ''");
  now("chooseReader('Cy')");
  assert.equal(now("JSON.stringify([...bookmarkedIds('cy')])"), '["source-row-4"]');
  now("deviceVault.prefs.reader = ''");
  now("chooseReader('Ann')");
  assert.equal(now('JSON.stringify([...bookmarkedIds()])'), '["source-row-6","source-row-7"]');
  // Changing from one reader to another copies nothing.
  now("chooseReader('Dee')");
  assert.equal(now('bookmarkedIds().size'), 0);
  now("chooseReader('Ann')");

  // What is going on with a copy, for its card.
  now(
    "var info = { context: { today: '2026-03-10', added: new Map([['n', '2026-03-01']]) }, marks: new Set(['n']), reader: 'ann' }",
  );
  now(
    `var onCard = (extra) => ({ id: 'n', deleted: false, data: { Title: 'A <b>bold</b> title', Author: 'Wren', 'Shelf Code': 'G01', 'Shelf Area': 'Main Shelves' }, ...extra })`,
  );
  now(
    `var words = (r) => { const s = cardStatus(r, info); return [s.tags.join('').replace(/<[^>]+>/g, '|'), s.line.replace(/<[^>]+>/g, '|'), (s.action.match(/data-[a-z]+/) || [''])[0]].join(' ; '); }`,
  );
  assert.equal(now('words(onCard())'), '|New| ;  ; ');
  assert.equal(
    now("words(onCard({ readers: [{ name: 'Ann', status: 'Reading', note: '' }] }))"),
    '|New||You’re reading| ;  ; data-finish',
  );
  assert.equal(
    now(
      "words(onCard({ readers: [{ name: 'Ann', status: 'Want to read', note: '' }, { name: 'Ben', status: 'Reading', note: '' }] }))",
    ),
    '|New||On your list||Ben is reading| ;  ; data-begin',
  );
  // A copy that is out comes back with one press, whatever its reader was about to do.
  assert.equal(
    now(
      "words(onCard({ loan: { borrower: 'Sam', date: '2026-02-01', due: '2026-03-01' }, readers: [{ name: 'Ann', status: 'Reading', note: '' }] }))",
    ),
    '|New||You’re reading| ; |Overdue| Sam · ' +
      now("loanTiming({ borrower: 'Sam', date: '2026-02-01', due: '2026-03-01' }, '2026-03-10')") +
      ' ; data-return',
  );
  // The card itself: where the copy lives, a title that opens it, and its bookmark.
  now('var drawn = bookCard(onCard(), info)');
  assert.equal(now("drawn.includes('<b>bold</b>')"), false);
  assert.match(now('drawn'), /^<article class="card book-card" data-id="n">/);
  assert.match(now('drawn'), /<span class="location">G01 · Main Shelves<\/span>/);
  assert.match(
    now('drawn'),
    /class="card-open" data-open="n"><span class="card-title">A &lt;b&gt;bold&lt;\/b&gt; title</,
  );
  assert.match(now('drawn'), /data-bookmark="n" aria-pressed="true"/);
  assert.match(
    now("bookCard(onCard({ id: 'm', loan: { borrower: 'Sam', date: '2026-02-01' } }), info)"),
    /<span class="location">Out on loan<\/span>[\s\S]*data-bookmark="m" aria-pressed="false"/,
  );
  // Something from another collection is shown as the same card, under its own title.
  now(`(() => {
    const x = structuredClone(state);
    const puzzles = templateSchema('puzzles');
    x.collections = [puzzles];
    x.records.push({ id: 'item-1', collectionId: puzzles.id, deleted: false, data: { Title: 'Winter Village', pieces: 1000, location: 'Cabinet 2' } });
    commit(x);
  })()`);
  now("var puzzle = state.records.find(r => r.id === 'item-1')");
  assert.equal(now('copyTitle(puzzle)'), 'Winter Village');
  assert.match(
    now('anyCard(puzzle, info)'),
    /^<article class="card item-card" data-item="item-1">/,
  );
  assert.match(now('anyCard(puzzle, info)'), /<span class="location">Cabinet 2<\/span>/);
  assert.match(
    now('anyCard(puzzle, info, true)'),
    /<span class="location">Puzzles · Cabinet 2<\/span>/,
  );
  assert.match(now('anyCard(puzzle, info)'), /<p><span>Piece count<\/span> 1000<\/p>/);
  assert.match(now('coverTile(puzzle)'), /href="#icon-puzzle"[\s\S]*Winter Village/);
  // A tile keeps its colour wherever the copy is shown.
  assert.equal(now('coverTile(puzzle) === coverTile(puzzle)'), true);
  assert.match(now('anyCard(active()[0], info)'), /^<article class="card book-card/);
  // Anything can be bookmarked, and the Bookmarks page lists books and other things alike.
  now("toggleBookmark('item-1')");
  assert.equal(now('bookmarksOf(lendable())[0].id'), 'item-1');
  console.log(
    'PASS: bookmarks for a reader and for the family, and the card every copy is shown as.',
  );

  // ---- Ratings ---------------------------------------------------------------------------
  // A reader rates a copy one to five stars; their status and their note are kept.
  now("var rated = () => state.records.find(r => r.id === 'source-row-4')");
  assert.equal(now("setReaderRating('source-row-4', 'Ann', 5)"), true);
  assert.equal(now("setReaderRating('source-row-4', 'ann', 5)"), false);
  assert.equal(now("setReaderRating('source-row-4', 'Ann', 6)"), false);
  assert.equal(now("setReaderRating('no-such-copy', 'Ann', 3)"), false);
  assert.equal(now("setReaderRating('source-row-4', 'Ben', 2)"), true);
  assert.equal(now('JSON.stringify(copyRating(rated()))'), '{"count":2,"average":3.5}');
  assert.equal(now('ratingWords(rated())'), '★ 3.5 from 2 readers');
  assert.equal(now('ratingWords(rated(), true)'), '★ 3.5 · 2 ratings');
  assert.equal(now("ratingWords({ readers: [{ name: 'Ann', status: 'Reading', note: '' }] })"), '');
  now("setReaderStatus('source-row-4', 'Ann', 'Reading')");
  assert.equal(
    now("JSON.stringify(rated().readers.find(n => n.name === 'Ann'))"),
    '{"name":"Ann","status":"Reading","note":"","rating":5}',
  );
  // Taking the rating away leaves a reader with nothing else to say out of the copy.
  assert.equal(now("setReaderRating('source-row-4', 'Ben', 0)"), true);
  assert.equal(now("rated().readers.some(n => n.name === 'Ben')"), false);
  assert.equal(now("recordPasses(rated(), q({ quality: 'toprated' }), ctx)"), true);
  assert.equal(now("recordPasses(active()[0], q({ quality: 'toprated' }), ctx)"), false);
  assert.equal(
    now(
      'activityFeed(state.history, state.records).some(row => /Ann rated .* 5 stars/.test(row.text))',
    ),
    true,
  );
  assert.match(now("starPicker(rated(), 'Ann')"), /data-rate="5" aria-pressed="true"/);
  assert.match(now('bookCard(rated(), info)'), /<span class="card-stars">★ 5<\/span>/);
  assert.throws(
    () =>
      now(
        "validateBackup({ ...structuredClone(state), records: [{ ...structuredClone(rated()), readers: [{ name: 'Ann', status: '', note: '', rating: 6 }] }] })",
      ),
    /reader notes/,
  );

  // ---- Named lists -----------------------------------------------------------------------
  assert.equal(now("saveList(null, '   ')"), '');
  now("var summer = saveList(null, ' Summer reads ')");
  assert.match(now('summer'), /^list-/);
  assert.equal(now("saveList(null, 'summer READS')"), '');
  assert.equal(now("setListed(summer, ['source-row-6', 'source-row-7', 'no-such-copy'], true)"), 2);
  assert.equal(now("setListed(summer, ['source-row-6'], true)"), 0);
  assert.equal(now("setListed('no-such-list', ['source-row-6'], true)"), 0);
  assert.equal(
    now('JSON.stringify(listCopies(summer, lendable()).map(r => r.id))'),
    '["source-row-7","source-row-6"]',
  );
  assert.equal(now("listsHolding('source-row-6').has(summer)"), true);
  assert.equal(
    now('JSON.stringify(state.listItems[0])'),
    JSON.stringify({
      id: now('summer') + '|source-row-6',
      list: now('summer'),
      copy: 'source-row-6',
    }),
  );
  // In a list's own view a card can take itself off the list.
  assert.match(
    now("anyCard(state.records.find(r => r.id === 'source-row-6'), { ...info, listId: summer })"),
    /data-unlist="source-row-6" data-list="list-/,
  );
  assert.equal(now("setListed(summer, ['source-row-6'], false)"), 1);
  assert.equal(now("saveList(summer, 'Beach reads')"), now('summer'));
  assert.equal(now('state.lists[0].name'), 'Beach reads');
  // Removing a list removes what was on it, and both come back together.
  now('var removed = removeList(summer)');
  assert.equal(now('state.lists === undefined && state.listItems === undefined'), true);
  assert.equal(now('removed.items.length'), 1);
  assert.equal(now('restoreList(removed)'), true);
  assert.equal(now('listCopies(summer, lendable()).length'), 1);
  assert.throws(
    () =>
      now(
        "validateBackup({ ...structuredClone(state), listItems: [{ id: 'x', list: summer, copy: 'source-row-6' }] })",
      ),
    /list entry/,
  );

  // ---- Selecting several cards -------------------------------------------------------------
  now("selection.add('source-row-4'); selection.add('source-row-9'); selection.add('gone')");
  assert.equal(now('pickedCopies().length'), 2);
  now("var picks = selectionSummary(pickedCopies(), new Set(['source-row-9']))");
  assert.equal(now('picks.count + picks.lendable.length + picks.out.length'), 4);
  assert.equal(now('JSON.stringify(picks.unmarked)'), '["source-row-4"]');
  // While selecting, a card is pressed to pick it: it has no bookmark and no button of its own.
  now('selecting = true');
  now("selection.add('n')");
  now("var picked = bookCard(onCard({ loan: { borrower: 'Sam', date: '2026-02-01' } }), info)");
  assert.match(now('picked'), /^<article class="card book-card selected" data-id="n">/);
  assert.match(now('picked'), /class="card-open" data-pick="n" aria-pressed="true"/);
  assert.equal(now('/data-bookmark|data-return/.test(picked)'), false);
  now('selecting = false; selection.clear()');
  // Several copies bookmarked in one change.
  now('var marksBefore = bookmarkedIds().size');
  assert.equal(
    now("bookmarkMany(['source-row-4', 'source-row-9', 'source-row-9', 'no-such-copy'])"),
    2,
  );
  assert.equal(now('bookmarkedIds().size - marksBefore'), 2);
  assert.equal(now("bookmarkMany(['source-row-4'])"), 0);

  // ---- The Series page -----------------------------------------------------------------------
  now('var shelf = seriesShelf(runs)');
  assert.equal(now('shelf.map(s => s.series).join()'), 'Embers,Solo,Tides');
  assert.equal(now('seriesWords(shelf[2])'), '3 of 4 volumes · missing 3');
  assert.equal(now('seriesWords(shelf[1])'), '1 of 3 volumes · missing 1 and 2');
  assert.equal(now('JSON.stringify(shelf[0].missing)'), '["4","6","8"]');
  assert.equal(now("listWords(['1', '2', '3'])"), '1, 2 and 3');
  assert.equal(
    now('seriesWords({ volumes: [{}, {}], other: [{}], owned: 2, missing: [] })'),
    'All 2 volumes · 1 with no number recorded',
  );

  // ---- Reading goals -------------------------------------------------------------------------
  // A book counts in the year it was marked Finished, while it still is.
  now(`var gr = [
    { id: 'a', data: { Title: 'A', Author: 'X', Genre: 'Fantasy' }, readers: [{ name: 'Ann', status: 'Finished', note: '', rating: 5 }] },
    { id: 'b', data: { Title: 'B', Author: 'X', Genre: 'Mystery / Fantasy' }, readers: [{ name: 'Ann', status: 'Reading', note: '' }] },
    { id: 'c', data: { Title: 'C', Author: 'Y', Genre: 'Mystery' }, readers: [{ name: 'Ben', status: 'Finished', note: '' }] },
  ]`);
  now(`var gh = [
    { id: 'a', action: 'reader note', at: '2026-02-10T12:00:00.000Z', before: [], after: [{ name: 'Ann', status: 'Finished', note: '' }] },
    { id: 'b', action: 'reader note', at: '2026-03-10T12:00:00.000Z', before: [], after: [{ name: 'Ann', status: 'Finished', note: '' }] },
    { id: 'c', action: 'reader note', at: '2025-12-30T12:00:00.000Z', before: [], after: [{ name: 'Ben', status: 'Finished', note: '' }] },
    { id: 'a', action: 'reader note', at: '2026-02-11T12:00:00.000Z', before: [{ name: 'Ann', status: 'Finished', note: '' }], after: [{ name: 'Ann', status: 'Finished', note: '', rating: 5 }] },
    { id: 'a', action: 'lend', at: '2026-04-01T12:00:00.000Z', after: { borrower: 'Sam', date: '2026-04-01' } },
    { id: 'a', action: 'return', at: '2026-04-11T12:00:00.000Z' },
    { id: 'c', action: 'lend', at: '2026-05-01T12:00:00.000Z', after: { borrower: 'Kit', date: '2026-05-01' } },
    { id: 'a', action: 'lend', at: '2026-06-01T12:00:00.000Z', after: { borrower: 'Sam', date: '2026-06-01' } },
  ]`);
  assert.equal(
    now("JSON.stringify(finishes(gh, gr).map(f => f.record.id + ':' + f.reader + ':' + f.day))"),
    '["c:Ben:2025-12-30","a:Ann:2026-02-10"]',
  );
  assert.equal(now("finishedIn(gh, gr, 2026, 'ann').length"), 1);
  assert.equal(now("finishedIn(gh, gr, 2026, 'Ben').length"), 0);
  assert.equal(now('finishedIn(gh, gr, 2025).length'), 1);
  assert.equal(now("setGoal('Ann', 2026, 12)"), true);
  assert.equal(now("goalOf('ann', 2026)"), 12);
  assert.equal(now("goalOf('Ann', 2027) + goalOf('Ben', 2026)"), 0);
  assert.equal(
    now("setGoal('Ann', 2026, 12) || setGoal('', 2026, 5) || setGoal('Ann', 2026, 1.5)"),
    false,
  );
  assert.equal(now("goalProgress(3, 12, '2026-07-02').words"), '3 behind an even pace. 9 to go.');
  assert.equal(now("goalProgress(7, 12, '2026-07-02').words"), 'On pace. 5 to go.');
  assert.equal(now("goalProgress(12, 12, '2026-07-02').words"), 'Goal reached.');
  assert.equal(now("goalProgress(14, 12, '2026-07-02').words"), 'Goal reached, with 2 to spare.');
  assert.match(
    now('goalRing(3, 12)'),
    /aria-label="3 of 12 books"[\s\S]*stroke-dasharray="25.00 100"/,
  );
  assert.equal(now("goalRing(0, 12).includes('ring-mark')"), false);

  // ---- A reader's own look, and their home page ----------------------------------------------
  assert.equal(
    now('JSON.stringify(lookFor())'),
    '{"theme":"dark","accent":"violet","size":"normal","palette":"none","heads":"serif","density":"comfortable"}',
  );
  assert.equal(now("saveProfile({ theme: 'light', accent: 'teal' })"), true);
  assert.equal(
    now('JSON.stringify(lookFor())'),
    '{"theme":"light","accent":"teal","size":"normal","palette":"none","heads":"serif","density":"comfortable"}',
  );
  assert.equal(
    now("JSON.stringify(lookFor('ben'))"),
    '{"theme":"dark","accent":"violet","size":"normal","palette":"none","heads":"serif","density":"comfortable"}',
  );
  assert.equal(
    now('JSON.stringify(state.profiles)'),
    '[{"theme":"light","accent":"teal","id":"reader:ann","reader":"ann"}]',
  );
  assert.equal(now("saveProfile({ theme: 'light' })"), false);
  // The panels of the home page, in the reader's order, with the ones they turned off.
  assert.equal(
    now('homeLayout().map(p => p.name).join()'),
    now('Object.keys(homePanelNames).join()'),
  );
  now("saveProfile({ hide: ['pick'], order: ['series', 'pick', 'no-such-panel'] })");
  assert.equal(
    now("homeLayout().map(p => p.name + (p.shown ? '' : '-off')).join()"),
    'series,pick-off,review,collections,next,tonight,dinner,goal,due,reading,list,picked,reviews,pins,shelves,week,strip',
  );
  assert.throws(
    () =>
      now(
        "validateBackup({ ...structuredClone(state), profiles: [{ id: 'reader:ann', reader: 'ann', accent: 'neon' }] })",
      ),
    /profile/,
  );

  // Everything above is saved with the library, and a device that holds it opens again.
  const reopened = withCatalog(new Map([[KEY, live.saved.get(KEY)]]));
  assert.equal(reopened.run('storageError'), false);
  assert.equal(
    reopened.run(
      "['bookmarks', 'lists', 'listItems', 'goals', 'profiles'].every(part => state[part].length > 0)",
    ),
    true,
  );
  // A profile with nothing chosen is not kept.
  now("saveProfile({ theme: 'dark', accent: 'violet', hide: [], order: [] })");
  assert.equal(now('state.profiles'), undefined);
  now("setGoal('Ann', 2026, 0)");
  assert.equal(now('state.goals'), undefined);

  // ---- The year in review ----------------------------------------------------------------------
  now(
    "var year = yearReview(gh, gr, 2026, 'Ann', '2026-07-02', new Map([['a', '2026-01-05'], ['z', '2025-01-01']]))",
  );
  assert.equal(now('year.finished.length'), 1);
  assert.equal(
    now('JSON.stringify([year.genres, year.authors, year.busiest])'),
    '[[["Fantasy",1]],[["X",1]],"2026-02"]',
  );
  assert.equal(now('year.favourites.map(r => r.id).join()'), 'a');
  // Lending and additions are the whole library's: three loans, one book lent twice, one still out.
  assert.equal(now('year.lent + year.added'), 4);
  assert.equal(now("year.mostLent.record.id + ':' + year.mostLent.count"), 'a:2');
  assert.equal(
    now("year.longest.record.id + ':' + year.longest.days + ':' + year.longest.borrower"),
    'c:62:Kit',
  );
  assert.equal(now('reviewLines(year)[0]'), 'Ann finished 1 book in 2026.');
  assert.equal(
    now("reviewLines(yearReview(gh, gr, 2026, 'Ben', '2026-07-02'))[0]"),
    'Ben has not marked a book finished in 2026 yet.',
  );
  assert.equal(now("yearReview(gh, gr, 2025, '', '2026-07-02').finished[0].reader"), 'Ben');
  assert.equal(now("JSON.stringify(reviewYears(gh, '2026-07-02'))"), '[2026,2025]');
  assert.equal(
    now(
      "JSON.stringify(loanSpans(gh, '2026-07-02').map(s => s.id + ':' + s.days + ':' + (s.to ? 'back' : 'out')))",
    ),
    '["a:10:back","c:62:out","a:31:out"]',
  );
  console.log(
    'PASS: ratings, named lists, selecting several cards, series rows, reading goals, a reader’s look and home page, and the year in review.',
  );

  // ---- Books read before the library kept track ----------------------------------------------
  // Changing one thing a reader said about a copy keeps the rest; the day they finished it
  // is kept only while it is finished.
  assert.equal(
    now(
      "JSON.stringify(readerEntry({ name: 'Ann', status: 'Finished', note: 'n', rating: 4, finished: '2019' }, 'ann', { status: 'Reading' }))",
    ),
    '{"name":"Ann","status":"Reading","note":"n","rating":4}',
  );
  assert.equal(
    now("JSON.stringify(readerEntry(undefined, ' Cy ', { status: 'Finished', finished: '2020' }))"),
    '{"name":"Cy","status":"Finished","note":"","finished":"2020"}',
  );
  assert.equal(
    now("validFinished('2019', '2026-07-02') && validFinished('2026-07-02', '2026-07-02')"),
    true,
  );
  assert.equal(
    now(
      "['2027', '2026-07-03', '2026-02-30', '19', ''].some(when => validFinished(when, '2026-07-02'))",
    ),
    false,
  );
  // Several books marked finished in a year gone by, in one change.
  now("var past = ['source-row-6', 'source-row-7']");
  assert.equal(now("markFinished(past, 'Ann', '2019')"), 2);
  assert.equal(now("markFinished(past, 'Ann', '2019')"), 0);
  assert.equal(now("markFinished(past, '', '2019') + markFinished(past, 'Ann', '2999')"), 0);
  assert.equal(now("finishedIn(state.history, lendable(), 2019, 'ann').length"), 2);
  assert.equal(
    now("JSON.stringify(finishedWhen('source-row-6', 'Ann'))"),
    '{"day":"2019-00-00","exact":false}',
  );
  assert.equal(now("finishedWords(finishedWhen('source-row-6', 'Ann'))"), '2019');
  now('undoLast()');
  assert.equal(now("finishedIn(state.history, lendable(), 2019, 'ann').length"), 0);
  now("markFinished(past, 'Ann', '2019')");
  // A rating or a line about the book keeps the year; a new status drops it.
  now("setReaderRating('source-row-6', 'Ann', 4)");
  assert.equal(now("setReaderNote('source-row-6', 'Ann', ' Loved it ')"), true);
  assert.equal(now("setReaderNote('source-row-6', 'Ann', 'Loved it')"), false);
  assert.equal(
    now(
      "JSON.stringify(state.records.find(r => r.id === 'source-row-6').readers.find(n => n.name === 'Ann'))",
    ),
    '{"name":"Ann","status":"Finished","note":"Loved it","rating":4,"finished":"2019"}',
  );
  now("setReaderStatus('source-row-6', 'Ann', 'Reading')");
  assert.equal(now("finishedWhen('source-row-6', 'Ann')"), null);
  // The day itself, when it is known.
  assert.equal(now("markFinished(['source-row-7'], 'Ann', '2019-07-04')"), 1);
  assert.equal(
    now("JSON.stringify(finishedWhen('source-row-7', 'Ann'))"),
    '{"day":"2019-07-04","exact":true}',
  );
  assert.match(
    now("finishedLine(state.records.find(r => r.id === 'source-row-7'), 'Ann')"),
    /data-when>Finished /,
  );
  assert.equal(now("finishedLine(state.records.find(r => r.id === 'source-row-6'), 'Ann')"), '');
  assert.throws(
    () =>
      now(
        "validateBackup({ ...structuredClone(state), records: [{ id: 'z', deleted: false, data: {}, readers: [{ name: 'Ann', status: 'Finished', note: '', finished: 'last year' }] }] })",
      ),
    /reader notes/,
  );
  assert.equal(withCatalog(new Map([[KEY, live.saved.get(KEY)]])).run('storageError'), false);
  // What a reader said outranks the day the library happened to hear of it.
  now("var gr2 = structuredClone(gr); gr2[0].readers[0].finished = '2020'");
  assert.equal(
    now("JSON.stringify(finishes(gh, gr2).map(f => f.record.id + ':' + f.day + ':' + f.exact))"),
    '["a:2020-00-00:false","c:2025-12-30:true"]',
  );
  assert.equal(
    now("finishedIn(gh, gr2, 2026, 'ann').length + finishedIn(gh, gr2, 2020, 'ann').length"),
    1,
  );
  assert.equal(now("JSON.stringify(reviewYears(gh, '2026-07-02', gr2))"), '[2026,2025,2020]');
  assert.equal(
    now(
      "picks.books !== undefined && selectionSummary([{ id: 'p', collectionId: 'set-x' }, { id: 'b' }], new Set()).books.join()",
    ),
    'b',
  );

  // ---- What next? ------------------------------------------------------------------------------
  now(`var nr = [
    { id: 's1', data: { Title: 'Tide 1', Author: 'Moss', Series: 'Tides', 'Series #': '1', Genre: 'Fantasy' }, readers: [{ name: 'Ann', status: 'Finished', note: '', rating: 5 }] },
    { id: 's2', data: { Title: 'Tide 2', Author: 'Moss', Series: 'Tides', 'Series #': '2', Genre: 'Fantasy' } },
    { id: 's3', data: { Title: 'Tide 3', Author: 'Moss', Series: 'Tides', 'Series #': '3', Genre: 'Fantasy' } },
    { id: 'a1', data: { Title: 'Other Moss', Author: 'Moss', Genre: 'Mystery' } },
    { id: 'g1', data: { Title: 'Dragons', Author: 'Reed', Genre: 'Fantasy' } },
    { id: 'f1', data: { Title: 'Family pick', Author: 'Vale', Genre: 'History' }, readers: [{ name: 'Ben', status: 'Finished', note: '', rating: 5 }] },
    { id: 'x1', data: { Title: 'Plain', Author: 'Nobody', Genre: 'Cooking' } },
    { id: 'l1', data: { Title: 'Lent out', Author: 'Moss', Genre: 'Fantasy' }, loan: { borrower: 'Sam', date: '2026-01-01' } },
    { id: 'd1', data: { Title: 'Tide 1', Author: 'Moss', Series: 'Tides', 'Series #': '1', Genre: 'Fantasy' } },
    { id: 'p1', collectionId: 'set-puzzles', data: { Title: 'Puzzle' } },
  ]`);
  // The next volume first, then what the family loved, then a liked author, then a liked genre.
  // Not: a later volume of the same series, a second copy of a finished book, or one on loan.
  assert.equal(
    now("JSON.stringify(nextReads(nr, 'ann').map(x => x.record.id + ':' + x.reason))"),
    JSON.stringify([
      's2:Next in Tides',
      'f1:Ben gave it 5 stars',
      'a1:You rate Moss highly',
      'g1:You rate Fantasy highly',
    ]),
  );
  assert.equal(now("nextReads(nr, 'ann', 2).length"), 2);
  assert.equal(now("nextReads(nr, '').length"), 0);
  assert.equal(
    now("nextReads(nr, 'Ben').map(x => x.record.id + ':' + x.reason).join()"),
    's1:Ann gave it 5 stars',
  );
  // Equally likely books are shuffled by the day, and the same day gives the same order.
  assert.equal(
    now(
      "JSON.stringify(nextReads(nr, 'ann', 6, '2026-07-02')) === JSON.stringify(nextReads(nr, 'ann', 6, '2026-07-02'))",
    ),
    true,
  );
  assert.equal(
    now("seriesNumber({ Title: 'x', 'Series #': '3' }) + seriesNumber({ Title: 'y' })"),
    3,
  );

  // ---- The year in review, compared and with its awards ------------------------------------------
  now("var year2 = yearReview(gh, gr, 2026, 'Ann', '2026-07-02')");
  assert.equal(now("year2.awards.topRated.record.id + ':' + year2.awards.topRated.rating"), 'a:5');
  assert.equal(now('year2.awards.series || year2.awards.reader'), null);
  assert.equal(
    now('awardRows(year2).map(row => row[0]).join()'),
    'Top rated,Most lent,Longest loan',
  );
  assert.equal(now('year2.last + comparedWords(year2)'), '0');
  // The family read one book in each year.
  assert.equal(
    now("comparedWords(yearReview(gh, gr, 2026, '', '2026-07-02'))"),
    'The same as in 2025.',
  );
  assert.equal(
    now(
      'comparedWords({ year: 2026, last: 3, finished: [1] }) + comparedWords({ year: 2026, last: 1, finished: [1, 2, 3] })',
    ),
    '2 fewer than in 2025.2 more than in 2025.',
  );
  // Two readers, and a series read twice over: the family's awards.
  now(`var gr3 = [
    { id: 'm', data: { Title: 'M', Author: 'X', Series: 'Tides', 'Series #': '1' }, readers: [{ name: 'Ann', status: 'Finished', note: '', finished: '2024' }] },
    { id: 'n', data: { Title: 'N', Author: 'X', Series: 'Tides', 'Series #': '2' }, readers: [{ name: 'Ann', status: 'Finished', note: '', finished: '2024-03-05', rating: 3 }] },
    { id: 'o', data: { Title: 'O', Author: 'Y' }, readers: [{ name: 'Ben', status: 'Finished', note: '', finished: '2024' }] },
  ]`);
  now("var year3 = yearReview([], gr3, 2024, '', '2026-07-02')");
  assert.equal(
    now(
      'JSON.stringify([year3.finished.length, year3.undated, year3.busiest, year3.awards.series, year3.awards.reader])',
    ),
    '[3,2,"2024-03",{"series":"Tides","count":2},{"name":"Ann","count":2}]',
  );
  assert.equal(
    now('awardRows(year3).map(row => row[0]).join()'),
    'Top rated,Series of the year,Most read',
  );
  console.log(
    'PASS: books read in years gone by, the line that follows a rating, what to read next, and the year compared and with its awards.',
  );

  // ---- Shopping: the verdict on a book in your hand ---------------------------------------------
  now(`var shop = [
    { id: 'o1', data: { Title: 'Owned Story', Author: 'Wren', ISBN: '9780306406157', 'Shelf Code': 'G01' } },
    { id: 'o2', data: { Title: 'Owned Story', Author: 'Wren', 'Shelf Code': 'G02' }, loan: { borrower: 'Sam', date: '2026-01-01' } },
    { id: 't1', data: { Title: 'Tides 1', Author: 'Moss', Series: 'Tides', 'Series #': '1' } },
    { id: 't2', data: { Title: 'Tides 2', Author: 'Moss', Series: 'Tides', 'Series #': '2' } },
  ]`);
  now(`var wants = [
    { id: 'w1', title: 'Wanted Thing', author: 'Vale', edition: 'Hardcover', reason: 'For the trip', found: false, wanter: 'Ann', top: true },
    { id: 'w2', title: 'Found Already', author: '', edition: '', reason: '', found: true },
    { id: 'w3', title: 'Tides, Vol. 3', author: 'Moss', edition: '', reason: 'Completes the series', found: false },
    { id: 'w4', title: 'A puzzle', author: '', edition: '', reason: '', found: false, collectionId: 'set-puzzles', wanter: 'Ben' },
  ]`);
  now(
    "var verdict = (isbn, title, author = '') => { const v = storeVerdict(shop, wants, isbn, title, author); return v.kind + ': ' + v.headline + ' ' + v.detail; }",
  );
  assert.equal(now("verdict('0-306-40615-2', '')"), 'own: You own this edition. 1 copy · G01');
  assert.equal(
    now("verdict('', 'owned story')"),
    'title: You own this title. 2 copies · G01, out on loan. Compare the binding and edition before buying another.',
  );
  assert.equal(
    now("verdict('', 'Wanted Thing')"),
    'wished: It is on the wish list. For Ann. Wanted edition: Hardcover. For the trip',
  );
  assert.equal(now("verdict('', 'Found Already').split(':')[0]"), 'new');
  assert.equal(
    now("verdict('', 'Tides Book 4')"),
    'gap: It fills a gap: volume 4 of Tides. You have volumes 1 and 2 of Tides.',
  );
  assert.equal(
    now("verdict('', 'The Tides Companion')"),
    'series: It is from a series you own. You have volumes 1 and 2 of Tides. Check which volume this is.',
  );
  assert.equal(now("verdict('', 'Nothing Like It').split(':')[0]"), 'new');
  assert.equal(now("verdict('12345', '').split(':')[0] + verdict('', '').split(':')[0]"), 'askask');
  assert.equal(now("verdict('9780306406157'.replace('157', '164'), '').split(':')[0]"), 'ask');
  assert.equal(
    now("JSON.stringify(seriesOfTitle(shop, 'Tides, Vol. 2'))"),
    '{"series":"Tides","owned":["1","2"],"asked":"2"}',
  );
  assert.equal(now("seriesOfTitle(shop, 'Unrelated')"), null);
  // A volume already owned is the title, not a gap.
  assert.equal(now("verdict('', 'Tides 2').split(':')[0]"), 'title');

  // ---- The wish list ---------------------------------------------------------------------------
  assert.equal(
    now(
      "JSON.stringify(wishGroups(wants).map(g => g.title + ':' + g.wishes.map(w => w.id).join('+')))",
    ),
    '["Top of the list:w1","To complete a series:w3","Everything else:w4"]',
  );
  assert.equal(now("wishGroups(wants, 'ben').map(g => g.wishes.length).join()"), '1');
  assert.equal(
    now(
      "wishGroups(wants, '', true).at(-1).title + wishGroups(wants, '', true).at(-1).wishes[0].id",
    ),
    'Foundw2',
  );
  assert.equal(now('JSON.stringify(wishers(wants))'), '[["Ann",1],["Ben",1]]');
  assert.equal(
    now(
      "matchingWishes(wants, '', 'wanted thing').length + matchingWishes(wants, '', 'a puzzle').length",
    ),
    1,
  );
  // A wish may say who wants it and that it is at the top; anything else in those places is refused.
  assert.equal(
    now('validateBackup({ ...structuredClone(state), wishes: wants }).wishes.length'),
    4,
  );
  assert.throws(
    () =>
      now("validateBackup({ ...structuredClone(state), wishes: [{ ...wants[0], top: 'yes' }] })"),
    /wish list entry/,
  );
  now(
    '(() => { const x = structuredClone(state); x.wishes = [...(x.wishes || []), structuredClone(wants[0])]; commit(x); })()',
  );
  assert.equal(
    now("changeWish('w1', { top: false }) && state.wishes.find(w => w.id === 'w1').top"),
    undefined,
  );
  assert.equal(now("changeWish('no-such-wish', { found: true })"), false);

  // ---- Every collection has its own word for done ------------------------------------------------
  assert.equal(
    now("doneWords({ id: 'b', data: {} }).done + doneWords(puzzle).done + doneWords(puzzle).want"),
    'FinishedCompletedWant to do',
  );
  assert.equal(now("doneWords({ collectionId: 'set-movies' }).did"), 'You watched it');
  // On a card, something on the list outside the books is done in one press.
  now(
    "var onList = { ...structuredClone(puzzle), readers: [{ name: 'Ann', status: 'Want to read', note: '' }] }",
  );
  assert.match(
    now('cardStatus(onList, info).action'),
    /data-finish="item-1" data-reader="Ann">Completed</,
  );
  assert.match(
    now(
      "cardStatus({ ...onList, readers: [{ name: 'Ann', status: 'Finished', note: '' }] }, info).tags.join('')",
    ),
    /You completed it/,
  );
  assert.match(
    now("statusButtons(onList, 'Ann')"),
    /data-status="Want to read" aria-pressed="true">Want to do</,
  );
  assert.equal(now("statusButtons(onList, 'Ann').includes('Reading')"), false);
  assert.match(now("statusButtons(active()[0], 'Ann')"), /data-status="Reading"/);
  // A status can be taken away again, which leaves nothing of the reader on the copy.
  now("setReaderStatus('item-1', 'Dee', 'Want to read')");
  assert.equal(now("setReaderStatus('item-1', 'Dee', '')"), true);
  assert.equal(
    now("(state.records.find(r => r.id === 'item-1').readers || []).some(n => n.name === 'Dee')"),
    false,
  );
  assert.equal(now("setReaderStatus('item-1', 'Dee', '')"), false);
  // What next in another collection: the list, then what the family rated, then the rest.
  now(`var films = [
    { id: 'f1', collectionId: 'set-movies', data: { Title: 'On the list', runtime: 95 }, readers: [{ name: 'Ann', status: 'Want to read', note: '' }] },
    { id: 'f2', collectionId: 'set-movies', data: { Title: 'Loved', runtime: 190 }, readers: [{ name: 'Ben', status: 'Finished', note: '', rating: 5 }] },
    { id: 'f3', collectionId: 'set-movies', data: { Title: 'Plain', runtime: 110 } },
    { id: 'f4', collectionId: 'set-movies', data: { Title: 'Seen', runtime: 90 }, readers: [{ name: 'Ann', status: 'Finished', note: '' }] },
    { id: 'f5', collectionId: 'set-movies', data: { Title: 'Out', runtime: 90 }, loan: { borrower: 'Sam', date: '2026-01-01' } },
    { id: 'z1', collectionId: 'set-puzzles', data: { Title: 'Big puzzle', pieces: 1000 } },
    { id: 'z2', collectionId: 'set-puzzles', data: { Title: 'Small puzzle', pieces: 300 } },
  ]`);
  assert.equal(
    now(
      "JSON.stringify(nextIn(films, 'set-movies', 'Ann').map(x => x.record.id + ':' + x.reason))",
    ),
    '["f1:On your list","f2:Ben gave it 5 stars","f3:Not watched yet"]',
  );
  assert.equal(
    now("nextIn(films, 'set-movies', '').length + nextIn(films, 'set-none', 'Ann').length"),
    0,
  );
  // The year's count is of books; what was watched or completed is told beside it.
  now(
    `var mixed = [...structuredClone(gr), { id: 'mv', collectionId: 'set-movies', data: { Title: 'Film' }, readers: [{ name: 'Ann', status: 'Finished', note: '', finished: '2026-05-01' }] }]`,
  );
  now("var year4 = yearReview(gh, mixed, 2026, 'Ann', '2026-07-02')");
  assert.equal(now('year4.finished.length + JSON.stringify(year4.others)'), '1[["set-movies",1]]');
  assert.equal(
    now(
      "finishedIn(gh, mixed, 2026, 'Ann').length - booksFinishedIn(gh, mixed, 2026, 'Ann').length",
    ),
    1,
  );

  // ---- Tonight -------------------------------------------------------------------------------------
  assert.equal(
    now('fitsTime(films[0], 120) && !fitsTime(films[1], 120) && fitsTime(films[1], 480)'),
    true,
  );
  assert.equal(
    now('fitsTime(films[5], 120) || !fitsTime(films[6], 120) || !fitsTime(films[5], 480)'),
    false,
  );
  assert.equal(now('fitsTime({ data: {} }, 5)'), true);
  now(
    'var evening = (who, minutes) => { const plan = tonightPlan([...nr, ...films], who, minutes); return plan.books.map(b => b.reader + ">" + b.record.id + ":" + b.reason).join("|") + " & " + (plan.together ? plan.together.record.id + ":" + plan.together.reason : "nothing"); }',
  );
  // A book each, never the same one twice, and one thing together: what is on the list
  // of someone here, if it fits the time and none of them has done it.
  assert.equal(
    now("evening(['Ann', 'Ben'], 120)"),
    'Ann>s2:Next in Tides|Ben>s1:Ann gave it 5 stars & f1:On Ann’s list',
  );
  // Alone, what is on your own list comes first; with half an hour, only what fits.
  assert.equal(now("evening(['Ann'], 120).split(' & ')[1]"), 'f1:On Ann’s list');
  // In half an hour no film fits, nor the 300-piece puzzle; one with no size recorded may.
  assert.equal(
    now("evening(['Ben'], 30).split(' & ')[1]"),
    'p1:Something none of you has completed',
  );
  assert.equal(now("evening(['Ben'], 480).split(' & ')[1]"), 'f1:Fits the time: 95 minutes');
  assert.equal(now('evening([], 120)'), ' & nothing');
  assert.equal(now("knownReaders().includes('Ann') && knownReaders().includes('Cy')"), true);
  console.log(
    'PASS: the verdict on a book in a shop, the wish list in groups, a word for done in every collection, and something for tonight.',
  );

  // ---- A copy's own page --------------------------------------------------------------------------
  // About says the fields every book has, the filled-in ones, and not what the top already says.
  assert.equal(
    now(
      "JSON.stringify(keyFacts({ Title: 'T', Author: 'A', Genre: 'Fantasy', Notes: '', Format: 'Hardcover', 'Shelf Code': 'G01', 'Handoff Notes': 'x', ISBN: null }))",
    ),
    '[["Genre","Fantasy"],["Format","Hardcover"]]',
  );
  // The history in words, the latest first, and only this copy's.
  now(`var paged = { id: 'pg', deleted: false, data: { Title: 'Paged', Author: 'Moss' } }`);
  now(`var pageHistory = [
    { id: 'pg', action: 'lend', at: '2026-03-01T10:00:00.000Z', after: { borrower: 'Sam', date: '2026-03-01' } },
    { id: 'other', action: 'lend', at: '2026-03-02T10:00:00.000Z', after: { borrower: 'Kit', date: '2026-03-02' } },
    { id: 'pg', action: 'return', at: '2026-03-09T10:00:00.000Z', by: 'Hall tablet' },
    { id: 'pg', action: 'something new', at: '2026-03-10T10:00:00.000Z' },
  ]`);
  now('var lines = copyTimeline(pageHistory, paged)');
  assert.equal(now('lines.length'), 3);
  assert.equal(now('lines.map(l => l.at.slice(0, 10)).join()'), '2026-03-10,2026-03-09,2026-03-01');
  assert.match(now('lines[2].text'), /Paged/);
  assert.match(now('lines[2].text'), /Sam/);
  assert.equal(now('lines[1].by + lines[0].by'), 'Hall tablet');
  assert.equal(now("copyTimeline(pageHistory, { id: 'none', data: {} }).length"), 0);
  // Related: the rest of the series in order, then the author's other books, each work once.
  now(`var kin = [
    { id: 'k1', data: { Title: 'Tide 1', Author: 'Moss', Series: 'Tides', 'Series #': '1' } },
    { id: 'k2', data: { Title: 'Tide 2', Author: 'Moss', Series: 'Tides', 'Series #': '2' } },
    { id: 'k2b', data: { Title: 'Tide 2', Author: 'Moss', Series: 'Tides', 'Series #': '2' } },
    { id: 'k3', data: { Title: 'Tide 3', Author: 'Moss', Series: 'Tides', 'Series #': '3' } },
    { id: 'k4', data: { Title: 'Alone', Author: 'moss' } },
    { id: 'k5', data: { Title: 'Elsewhere', Author: 'Reed' } },
  ]`);
  now('var kinNear = relatedCopies(kin, kin[1])');
  assert.equal(
    now("kinNear.volumes.map(r => r.id).join() + ' | ' + kinNear.others.map(r => r.id).join()"),
    'k1,k3 | k4',
  );
  assert.equal(
    now('relatedCopies(kin, kin[5]).volumes.length + relatedCopies(kin, kin[5]).others.length'),
    0,
  );
  // A list the copy is on is offered too.
  now("var kinList = saveList(null, 'Kin list'); setListed(kinList, ['source-row-4'], true)");
  assert.equal(
    now(
      "relatedCopies(active(), state.records.find(r => r.id === 'source-row-4')).lists.map(l => l.name).join()",
    ),
    'Kin list',
  );

  // ---- Adding a book --------------------------------------------------------------------------------
  now(`var held = [
    { id: 'h1', deleted: false, data: { Title: 'Tides 1', Author: 'Moss', Series: 'Tides', 'Series #': '1', 'Shelf Code': 'G12', 'Shelf Area': 'Main Shelves' } },
    { id: 'h2', deleted: false, data: { Title: 'Tides 2', Author: 'Moss', Series: 'Tides', 'Series #': '2', 'Shelf Code': 'G12', 'Shelf Area': 'Main Shelves' } },
    { id: 'h3', deleted: false, data: { Title: 'Tides 3', Author: 'Moss', Series: 'Tides', 'Series #': '3', 'Shelf Code': 'P04', 'Shelf Area': 'Pretty Side' } },
    { id: 'h4', deleted: false, data: { Title: 'Other', Author: 'Reed', 'Shelf Code': 'G20', 'Shelf Area': 'Main Shelves' } },
    { id: 'h5', deleted: false, data: { Title: 'Unshelved', Author: 'Vale' } },
  ]`);
  // With the rest of its series, whether the series is written down or only named in the title.
  assert.equal(
    now("JSON.stringify(suggestShelf(held, { Title: 'Anything', Series: 'Tides' }))"),
    '{"code":"G12","area":"Main Shelves","why":"with the rest of Tides","series":"","number":""}',
  );
  assert.equal(
    now("JSON.stringify(suggestShelf(held, { Title: 'Tides Book 4', Author: 'Moss' }))"),
    '{"code":"G12","area":"Main Shelves","why":"with the rest of Tides","series":"Tides","number":"4"}',
  );
  // Failing a series, with the author's other books; failing that, nowhere.
  assert.equal(
    now(
      "suggestShelf(held, { Title: 'New', Author: ' reed ' }).code + suggestShelf(held, { Title: 'New', Author: ' reed ' }).why",
    ),
    'G20with reed’s other books',
  );
  assert.equal(
    now(
      "suggestShelf(held, { Title: 'New', Author: 'Vale' }) || suggestShelf(held, { Title: 'New' })",
    ),
    null,
  );
  assert.equal(now("areaOfCode(held, 'P04') + areaOfCode(held, 'Z99')"), 'Pretty Side');
  assert.equal(now("commonest(['b', 'a', 'b', 'a', '']) + commonest([])"), 'a');
  // The form says so when the book is already owned, or fills a gap.
  assert.equal(
    now("addingVerdict(shop, wants, { Title: 'Owned Story' })"),
    'You already own this: 2 copies · G01, out on loan. Saving adds another copy.',
  );
  assert.equal(
    now("addingVerdict(shop, wants, { Title: 'Tides Book 4' })"),
    'It fills a gap: volume 4 of Tides.',
  );
  assert.equal(
    now("addingVerdict(shop, wants, { Title: 'Wanted Thing' })"),
    'This is on the wish list.',
  );
  assert.equal(
    now(
      "addingVerdict(shop, wants, { Title: 'Nothing Like It' }) + addingVerdict(shop, wants, {})",
    ),
    '',
  );
  // The essentials first; every other field is still in the form, under "More details".
  now("var formHtml = editFieldsMarkup({ Title: 'A <b>', Notes: 'n' }, true)");
  assert.equal(now("fields.every(f => formHtml.includes('name=\"' + esc(f) + '\"'))"), true);
  assert.equal(
    now(
      'formHtml.indexOf(\'name="ISBN"\') < formHtml.indexOf(\'id="edit-more"\') && formHtml.indexOf(\'name="Genre"\') > formHtml.indexOf(\'id="edit-more"\')',
    ),
    true,
  );
  assert.equal(now("formHtml.includes('<b>') || formHtml.includes('edit-more\" open')"), false);
  assert.equal(now('editFieldsMarkup({}, false).includes(\'class="edit-more" open\')'), true);

  // ---- The bookcase ----------------------------------------------------------------------------------
  assert.equal(
    now("usualLayout().columns + ':' + usualLayout().cells.length + ':' + usualLayout().cells[23]"),
    '4:24:P24',
  );
  assert.equal(
    now("validLayout(usualLayout()) && validLayout({ columns: 3, cells: ['A', null, 'B'] })"),
    true,
  );
  assert.equal(
    now(
      "[{ columns: 0, cells: [] }, { columns: 13, cells: [] }, { columns: 2, cells: ['A', 'A'] }, { columns: 2, cells: [''] }, { columns: 2 }, null].some(validLayout)",
    ),
    false,
  );
  // A cubby that holds books but has no place yet is added at the end.
  now(`var cased = [
    { id: 'c1', data: { 'Shelf Area': 'Pretty Side', 'Shelf Code': 'P02' } },
    { id: 'c2', data: { 'Shelf Area': 'Pretty Side', 'Shelf Code': 'P31' } },
    { id: 'c3', data: { 'Shelf Area': 'Main Shelves', 'Shelf Code': 'G01' } },
  ]`);
  assert.equal(now('bookcaseLayout(cased, null).cells.slice(-2).join()'), 'P24,P31');
  assert.equal(
    now(
      "JSON.stringify(bookcaseLayout(cased, { id: 'pretty', columns: 2, cells: ['P02', null, 'P01'] }))",
    ),
    '{"columns":2,"cells":["P02",null,"P01","P31"],"strays":["P31"],\"notBooks\":[]}',
  );
  assert.equal(now("bookcaseLayout(cased, { id: 'pretty', columns: 99, cells: [] }).columns"), 4);
  assert.equal(
    now("JSON.stringify(swapCells({ columns: 2, cells: ['A', 'B', null] }, 0, 2).cells)"),
    '[null,"B","A"]',
  );
  assert.equal(
    now("JSON.stringify(swapCells({ columns: 2, cells: ['A'] }, 0, 3).cells)"),
    '[null,null,null,"A"]',
  );
  // Saving keeps an arrangement for every device, tidied; the usual one is not kept at all.
  assert.equal(now("saveLayout({ columns: 6, cells: ['P02', null, 'P01', null, null] })"), true);
  assert.equal(
    now('JSON.stringify(state.layouts)'),
    '[{"id":"pretty","columns":6,"cells":["P02",null,"P01"]}]',
  );
  assert.equal(now('bookcaseLayout().columns'), 6);
  now('undoLast()');
  assert.equal(now('state.layouts'), undefined);
  now("saveLayout({ columns: 5, cells: ['P01'] })");
  assert.equal(now('saveLayout(usualLayout()) && state.layouts'), undefined);
  assert.equal(now('saveLayout({ columns: 0, cells: [] })'), false);
  assert.throws(
    () =>
      now(
        "validateBackup({ ...structuredClone(state), layouts: [{ id: 'pretty', columns: 4, cells: ['P01', 'P01'] }] })",
      ),
    /bookcase layout/,
  );
  console.log(
    'PASS: a copy’s page in words, what goes with a book, where a new book belongs, and a bookcase laid out by its owner.',
  );

  // ---- A bookcase for every shelf area --------------------------------------------------------------
  now(`var rooms = [
    { id: 'r1', deleted: false, data: { Title: 'One', 'Shelf Area': 'Main Shelves', 'Shelf Code': 'G10' } },
    { id: 'r2', deleted: false, data: { Title: 'Two', 'Shelf Area': 'Main Shelves', 'Shelf Code': 'G2' } },
    { id: 'r3', deleted: false, data: { Title: 'Three', 'Shelf Area': 'Main Shelves', 'Shelf Code': 'G2' }, loan: { borrower: 'Sam', date: '2026-01-01' } },
    { id: 'r4', deleted: false, data: { Title: 'Four', 'Shelf Area': 'Attic', 'Shelf Code': 'A1' } },
    { id: 'r5', deleted: false, data: { Title: 'Five', 'Shelf Area': 'Pretty Side', 'Shelf Code': 'P03' } },
    { id: 'r6', deleted: false, data: { Title: 'Six', 'Shelf Area': 'Nowhere' } },
    { id: 'r7', collectionId: 'set-puzzles', deleted: false, data: { Title: 'Seven', 'Shelf Area': 'Games', 'Shelf Code': 'X1' } },
  ]`);
  // The Pretty Side first, then the fullest; an area needs a shelved book to have a bookcase.
  assert.equal(now('shelfAreas(rooms).join()'), 'Pretty Side,Main Shelves,Attic');
  assert.equal(now('shelfAreas([]).join()'), 'Pretty Side');
  assert.equal(now("areaCodes(rooms, 'Main Shelves').join()"), 'G2,G10');
  // Another area's bookcase is its own shelf codes until someone arranges it.
  assert.equal(
    now("JSON.stringify(usualLayout('Main Shelves', rooms))"),
    '{"columns":2,"cells":["G2","G10"]}',
  );
  assert.equal(
    now("JSON.stringify(bookcaseLayout(rooms, null, 'Attic'))"),
    '{"columns":1,"cells":["A1"],"strays":[],\"notBooks\":[]}',
  );
  assert.equal(
    now("layoutId('Pretty Side') + ' ' + layoutId('Main Shelves')"),
    'pretty area:Main Shelves',
  );
  assert.equal(
    now(
      "JSON.stringify(bookcaseLayout(rooms, { id: 'area:Main Shelves', columns: 3, cells: ['G10', null] }, 'Main Shelves'))",
    ),
    '{"columns":3,"cells":["G10",null,"G2"],"strays":["G2"],\"notBooks\":[]}',
  );
  // Each area's arrangement is saved under its own name, beside the others.
  now(
    '(() => { const x = structuredClone(state); x.records.push(...structuredClone(rooms).filter(r => !r.collectionId)); commit(x); })()',
  );
  assert.equal(now("saveLayout({ columns: 3, cells: ['G10', null, 'G2'] }, 'Main Shelves')"), true);
  assert.equal(now("saveLayout({ columns: 5, cells: ['P02', 'P01'] })"), true);
  assert.equal(
    now("state.layouts.map(l => l.id + ':' + l.columns).join()"),
    'area:Main Shelves:3,pretty:5',
  );
  assert.equal(
    now("bookcaseLayout(active(), undefined, 'Main Shelves').columns + bookcaseLayout().columns"),
    8,
  );
  now(
    "saveLayout(usualLayout('Main Shelves', active()), 'Main Shelves'); saveLayout(usualLayout())",
  );
  assert.equal(now('state.layouts'), undefined);
  // A bookcase whose shelves are set out is one, before any book stands on it: last, being
  // the emptiest, with its shelves to choose from and nothing astray. Without shelves it is none.
  assert.equal(
    now("saveLayout({ columns: 3, cells: ['A01', 'A02', null, 'A03'] }, 'Anime Shelf')"),
    true,
  );
  assert.equal(now("shelfAreas().at(-1) + shelfAreas().indexOf('Pretty Side')"), 'Anime Shelf0');
  assert.equal(now("realShelves(active(), 'Anime Shelf').join()"), 'A01,A02,A03');
  assert.equal(now("bookcaseLayout(active(), undefined, 'Anime Shelf').strays.length"), 0);
  assert.equal(now("[...bookcasePlaces().keys()].includes('Anime Shelf · A03')"), true);
  assert.equal(now("moveToCubby('r4', 'A02', 'Anime Shelf')"), true);
  assert.equal(now("shelfAreas().filter(a => a === 'Anime Shelf').length"), 1);
  now('undoLast()');
  now("saveLayout(usualLayout('Anime Shelf', active()), 'Anime Shelf')");
  assert.equal(now('state.layouts'), undefined);
  assert.equal(now("shelfAreas().includes('Anime Shelf')"), false);
  // A book dropped on a cubby joins the bookcase it was dropped on.
  assert.equal(now("moveToCubby('r5', 'G10', 'Main Shelves')"), true);
  assert.equal(now("homeShelf(state.records.find(r => r.id === 'r5'))"), 'Main Shelves · G10');
  assert.equal(now("moveToCubby('r5', 'G10', 'Main Shelves')"), false);
  now('undoLast()');

  // ---- Checking a cubby, and emptying one into another ------------------------------------------------
  assert.equal(now("cubbyPlace('Main Shelves', 'G2')"), 'Main Shelves · G2');
  assert.equal(now("cubbyCopies(active(), 'Main Shelves', 'G2').map(r => r.id).join()"), 'r2,r3');
  // What was seen is here; a copy on loan is on loan; the rest is unconfirmed.
  assert.equal(now("saveCubbyCheck('Main Shelves', 'G2', ['r2', 'r3', 'r1'])"), true);
  assert.equal(
    now(
      "JSON.stringify((({ location, present, loaned, missing }) => ({ location, present, loaned, missing }))(lastCheck(state.history, 'Main Shelves · G2')))",
    ),
    '{"location":"Main Shelves · G2","present":["r2"],"loaned":["r3"],"missing":[]}',
  );
  now("saveCubbyCheck('Main Shelves', 'G10', [])");
  assert.equal(now("lastCheck(state.history, 'Main Shelves · G10').missing.join()"), 'r1');
  assert.equal(
    now("saveCubbyCheck('Main Shelves', 'G99', []) || lastCheck(state.history, 'Nowhere')"),
    null,
  );
  // A whole cubby moved, as one change with one undo.
  assert.equal(now("moveCubby('Main Shelves', 'G2', 'G10')"), 2);
  assert.equal(
    now(
      "cubbyCopies(active(), 'Main Shelves', 'G10').length + ':' + cubbyCopies(active(), 'Main Shelves', 'G2').length",
    ),
    '3:0',
  );
  assert.equal(
    now(
      "moveCubby('Main Shelves', 'G2', 'G10') + moveCubby('Main Shelves', 'G10', 'G10') + moveCubby('Main Shelves', 'G10', '')",
    ),
    0,
  );
  now('undoLast()');
  assert.equal(now("cubbyCopies(active(), 'Main Shelves', 'G2').length"), 2);

  // ---- The Collection, the filters and the bottom bar as a reader sets them up -----------------------
  assert.equal(now("collectionView() + ':' + collectionPageSize()"), 'cards:24');
  now("saveProfile({ view: 'covers' })");
  assert.equal(
    now("collectionView() + ':' + collectionPageSize() + ':' + collectionView('ben')"),
    'covers:60:cards',
  );
  now("saveProfile({ view: 'list' })");
  assert.equal(now('collectionPageSize()'), 50);
  // The usual choice is not kept, so a profile with nothing else in it goes.
  now("saveProfile({ view: 'cards' })");
  assert.equal(now('state.profiles'), undefined);
  // Filters in the reader's order, without the ones they left out.
  assert.equal(now('filterLayout().map(f => f.name).join() === filterFields.join()'), true);
  now(
    "saveProfile({ filterOrder: ['Genre', 'Format', 'No such filter'], filterHide: ['Series', 'Shelf Look'] })",
  );
  assert.equal(
    now("filterLayout().map(f => f.name + (f.shown ? '' : '-off')).join()"),
    'Genre,Format,Series-off,Owned By,Read Status,Shelf Area,Shelf Code,Shelf Look-off',
  );
  // The bottom bar: three different pages the library has, or the usual three.
  assert.equal(now('barFor().join()'), 'catalog,store,loans');
  now("saveProfile({ bar: ['catalog', 'pretty', 'reading'] })");
  assert.equal(now('barFor().join()'), 'catalog,pretty,reading');
  for (const bad of [
    "['catalog', 'catalog', 'loans']",
    "['catalog', 'nowhere', 'loans']",
    "['catalog', 'loans']",
  ]) {
    now('saveProfile({ bar: ' + bad + ' })');
    assert.equal(now('barFor().join()'), 'catalog,store,loans');
  }
  assert.equal(
    now(
      "Object.keys(barPages).every(page => ['catalog', 'store', 'loans', 'reading', 'pretty', 'bookmarks', 'wishes', 'series', 'review'].includes(page))",
    ),
    true,
  );
  assert.throws(
    () =>
      now(
        "validateBackup({ ...structuredClone(state), profiles: [{ id: 'reader:ann', reader: 'ann', view: 'mosaic' }] })",
      ),
    /profile/,
  );
  assert.equal(withCatalog(new Map([[KEY, live.saved.get(KEY)]])).run('storageError'), false);
  now('saveProfile({ filterOrder: [], filterHide: [], bar: [] })');
  assert.equal(now('state.profiles'), undefined);
  console.log(
    'PASS: a bookcase for every shelf area, checking and emptying a cubby, and the views, filters and bottom bar a reader chooses.',
  );

  // ---- A face for each reader ------------------------------------------------------------------------
  // Until a reader chooses, their initial, in a colour their name decides.
  assert.equal(now("readerFace('zed').mark + readerFace(' Zed ').mark"), 'ZZ');
  assert.equal(
    now("readerFace('Zed').colour === readerFace('zed').colour && readerFace('Zed').colour < 8"),
    true,
  );
  assert.match(now("faceHtml('Zed')"), /^<span class="face face-\d" aria-hidden="true">Z<\/span>$/);
  assert.match(now("faceHtml('')"), /face-family/);
  // Their own choice is kept in their profile, and is theirs alone.
  assert.equal(now('bookmarkReader()'), 'ann');
  now("saveProfile({ face: '🦊', faceColour: 4 })");
  assert.equal(now("JSON.stringify(readerFace('Ann'))"), '{"mark":"🦊","colour":4}');
  assert.equal(now("readerFace('Ben').mark"), 'B');
  now("saveProfile({ face: '<b>' })");
  assert.equal(now("faceHtml('Ann').includes('<b>')"), false);
  // A line that begins with a reader's name begins with their face.
  assert.equal(now("readerNames().includes('Ann')"), true);
  assert.match(now("faceForText('Ann marked Tides as finished')"), /^<span class="face face-4"/);
  assert.match(now("faceForText('Ann’s note on Tides was cleared')"), /face-4/);
  assert.equal(
    now("faceForText('Tides was lent to Sam') + faceForText('Annabel is not a reader')"),
    '',
  );
  for (const bad of [
    '{ faceColour: 9 }',
    '{ faceColour: 1.5 }',
    "{ face: 'far too long a mark' }",
    '{ face: 7 }',
  ])
    assert.throws(
      () =>
        now(
          "validateBackup({ ...structuredClone(state), profiles: [{ id: 'reader:ann', reader: 'ann', ...(" +
            bad +
            ') }] })',
        ),
      /profile/,
    );
  // Going back to the initial and the usual colour leaves nothing to keep.
  now("saveProfile({ face: '', faceColour: null })");
  assert.equal(now('state.profiles'), undefined);

  // ---- Pictures: the photo run, and covers by title ----------------------------------------------------
  // The books with no picture come first.
  assert.equal(
    now(
      "photoQueue([{ id: 'a' }, { id: 'b' }, { id: 'c' }], (r) => r.id === 'a').map(r => r.id).join()",
    ),
    'b,c,a',
  );
  assert.equal(now("hasPicture({ id: 'no-such-copy' })"), false);
  // What Open Library is asked: the title and the author, and nothing else about the copy.
  now(
    "var asked = new URL(coverSearchUrl({ Title: ' Tides & Co ', Author: 'Moss', ISBN: '9780306406157', Notes: 'private', 'Shelf Code': 'G01' }))",
  );
  assert.equal(now('asked.origin + asked.pathname'), 'https://openlibrary.org/search.json');
  assert.equal(now('[...asked.searchParams.keys()].sort().join()'), 'author,fields,limit,title');
  assert.equal(
    now("asked.searchParams.get('title') + '|' + asked.searchParams.get('author')"),
    'Tides & Co|Moss',
  );
  assert.equal(
    now("new URL(coverSearchUrl({ Title: 'Alone' })).searchParams.has('author')"),
    false,
  );
  // Of what comes back, the first with a cover whose title is this book's.
  now(`var docs = [
    { title: 'Something Else', cover_i: 1 },
    { title: 'Tides One', cover_i: null },
    { title: 'Tides One: A Novel', author_name: ['Moss', 'Reed'], cover_i: 77 },
    { title: 'Tides One', cover_i: 78 },
  ]`);
  assert.equal(
    now("JSON.stringify(pickCoverDoc(docs, { Title: 'Tides One' }))"),
    '{"cover":77,"title":"Tides One: A Novel","author":"Moss, Reed"}',
  );
  assert.equal(
    now("pickCoverDoc(docs, { Title: 'Unrelated' }) || pickCoverDoc(null, { Title: 'Tides One' })"),
    null,
  );

  // ---- The code that opens the library on another device ------------------------------------------------
  assert.match(
    now("qrSvg('https://example.test/library/', 'A code')"),
    /^<svg class="join-code" role="img" aria-label="A code" viewBox="0 0 \d+ \d+"/,
  );
  assert.equal(
    now("qrSvg('a', 'x') === qrSvg('a', 'x') && qrSvg('a', 'x') !== qrSvg('b', 'x')"),
    true,
  );
  console.log(
    'PASS: a face for each reader, the order of a photo run, what is asked when finding a cover, and the code for another device.',
  );

  // ---- Search that finds everything ----------------------------------------------------------------
  // The pages are named in navigation.js, which needs a real address bar; these stand in for it.
  now(
    "var screens = { home: '', catalog: 'The collection', join: 'Add a device', backup: 'Backups & sharing' }, settingsPages = ['join', 'backup']",
  );
  now(
    "var found = (text) => findEverything(text).map(g => g.title + ': ' + g.rows.map(r => r.title).join(' / ') + (g.more ? ' +' + g.more : '')).join(' | ')",
  );
  // A series by its name comes before the copies that merely carry it, and the wish is found too.
  assert.equal(
    now("found('starfall')"),
    'Series: Starfall | Copies: Starfall Omnibus 2 (Vols. 4-6) / Starfall, Vol. 1 / Starfall, Vol. 7 | Wish list: Starfall, Vol. 2',
  );
  assert.equal(now("findEverything('starfall')[0].rows[0].go"), 'series');
  // A cubby by its code, with the bookcase it is in and what it holds.
  assert.equal(
    now("JSON.stringify(findEverything('p03')[0].rows[0])"),
    '{"go":"cubby","value":"P03","area":"Pretty Side","title":"P03","detail":"Cubby in Pretty Side · 2 books","exact":true}',
  );
  assert.equal(now("found('p03')"), 'Bookcases: P03 | Copies: Five / Tidewater');
  assert.equal(now("found('attic')"), 'Bookcases: Attic | Copies: Four');
  // Lists, saved shelves, wishes, readers and the app's own pages.
  assert.equal(now("found('beach')"), 'Lists: Beach reads');
  // (The copies found here are the paperbacks themselves.)
  assert.match(now("found('paperbacks')"), /^Copies: .* | Saved shelves: Paperbacks out$/);
  assert.equal(now("found('wanted')"), 'Wish list: Wanted Thing');
  assert.match(now("found('ann')"), /^Readers: Ann/);
  assert.equal(now("found('backup')"), 'Pages: Backups & sharing');
  assert.equal(now("found('qr code')"), 'Pages: Add a device');
  assert.equal(now("found('x') + found('zzzqqq')"), '');
  // A slip of the finger still finds it: a letter out, or two the wrong way round.
  assert.equal(now("near('tolkein', 'tolkien') && near('tolkien', 'tolkein')"), true);
  assert.equal(now("near('abcdef', 'bacdfe') || near('abcd', 'dcba')"), false);
  assert.equal(now("found('tidewatre')"), 'Copies: Tidewater');
  assert.equal(now("found('beahc reads')"), 'Lists: Beach reads');
  assert.equal(now("homeMatches(lendable(), 'winter vilage').map(r => r.id).join()"), 'item-1');
  // What this device searched for and opened last: the latest first, each once, six at most.
  now("noteSearch('  Starfall '); noteSearch('p03'); noteSearch('x'); noteSearch('STARFALL')");
  assert.equal(now('JSON.stringify(recentSearches())'), '["STARFALL","p03"]');
  now("for (const n of [1, 2, 3, 4, 5, 6, 7]) noteSearch('search ' + n)");
  assert.equal(now('recentSearches().length + recentSearches()[0]'), '6search 7');
  now("noteOpened('r1'); noteOpened('r2'); noteOpened('r1'); noteOpened('gone-copy')");
  assert.equal(now('JSON.stringify(recentCopies())'), '["gone-copy","r1","r2"]');
  assert.match(
    now('recentsMarkup()'),
    /Recent searches.*data-again="search 7".*Lately opened.*data-value="r1".*data-value="r2".*data-forget/s,
  );
  assert.equal(now("recentsMarkup().includes('gone-copy')"), false);
  now('forgetRecents()');
  assert.equal(now('recentsMarkup()'), '');

  // ---- Lists in order, with notes and progress -------------------------------------------------------
  now(
    "var trip = saveList(null, 'Road trip'); setListed(trip, ['r1', 'r2', 'r3', 'source-row-7'], true)",
  );
  const tripOrder = () => now('listCopies(trip, lendable()).map(r => r.id).join()');
  // Until someone puts it in order, the latest addition first.
  assert.equal(tripOrder(), 'source-row-7,r3,r2,r1');
  assert.equal(
    now("saveListOrder(trip, ['r1', 'r2', 'r3', 'source-row-7', 'not-on-it', 'r1'])"),
    true,
  );
  assert.equal(now('state.lists.find(l => l.id === trip).order.join()'), 'r1,r2,r3,source-row-7');
  assert.equal(now("saveListOrder(trip, ['r1', 'r2', 'r3', 'source-row-7'])"), false);
  assert.equal(now("moveInList(trip, 'r1', -1) || moveInList(trip, 'source-row-7', 1)"), false);
  assert.equal(now("moveInList(trip, 'r3', 1)"), true);
  assert.equal(tripOrder(), 'r1,r2,source-row-7,r3');
  // What is added afterwards follows what was put in order, the latest first.
  now("setListed(trip, ['r4'], true); setListed(trip, ['r5'], true)");
  assert.equal(tripOrder(), 'r1,r2,source-row-7,r3,r5,r4');
  // A few words about why a copy is there.
  assert.equal(now("setListNote(trip, 'r2', '  For Grandma ')"), true);
  assert.equal(
    now("setListNote(trip, 'r2', 'For Grandma') || setListNote(trip, 'no-such-copy', 'x')"),
    false,
  );
  assert.equal(
    now("JSON.stringify(state.listItems.find(i => i.id === trip + '|r2'))"),
    JSON.stringify({ id: now('trip') + '|r2', list: now('trip'), copy: 'r2', note: 'For Grandma' }),
  );
  // How far through it a reader is, or the family, and what comes next.
  assert.equal(
    now(
      "(p => [p.total, p.done, p.next.id, [...p.finished]].join())(listProgress(trip, lendable(), 'Ann'))",
    ),
    '6,1,r1,source-row-7',
  );
  assert.equal(
    now("progressWords(listProgress(trip, lendable(), 'Ann'), 'Ann')"),
    '1 of 6 done by Ann',
  );
  assert.equal(
    now('progressWords(listProgress(trip, lendable()))'),
    '1 of 6 done by someone in the family',
  );
  assert.equal(
    now("progressWords(listProgress(trip, lendable(), 'Ben'), 'Ben')"),
    'None of the 6 done by Ben',
  );
  assert.equal(
    now(
      "[progressWords({ total: 0, done: 0 }), progressWords({ total: 2, done: 2 }, 'Ann'), progressWords({ total: 1, done: 1 }), progressWords({ total: 3, done: 0 })].join('; ')",
    ),
    'Nothing on it yet; All 2 done by Ann; Done by someone in the family; None of the 3 done yet',
  );
  // The page shows a list as rows in its order, each with its note, and marks what is done.
  now('listView = trip; drawBookmarks()');
  assert.match(
    now("$('#list-rows').innerHTML"),
    /data-copy="r1".*data-copy="r2".*For Grandma.*data-copy="source-row-7".*data-copy="r3".*data-copy="r5".*data-copy="r4"/s,
  );
  assert.match(
    now("$('#list-rows').innerHTML"),
    /<li class="list-row is-done" data-copy="source-row-7"/,
  );
  assert.match(
    now("$('#list-head').innerHTML"),
    /1 of 6 done by Ann.*Next: One.*max="6" value="1"/s,
  );
  now("listView = ''");
  // It is kept with the library, and opens again.
  assert.equal(withCatalog(new Map([[KEY, live.saved.get(KEY)]])).run('storageError'), false);
  for (const bad of [
    "lists: [{ id: trip, name: 'Road trip', order: ['r1', 'r1'] }]",
    "lists: [{ id: trip, name: 'Road trip', order: 'r1' }]",
    "listItems: [{ id: trip + '|r1', list: trip, copy: 'r1', note: '' }]",
    "listItems: [{ id: trip + '|r1', list: trip, copy: 'r1', note: 'x'.repeat(201) }]",
  ])
    assert.throws(() => now('validateBackup({ ...structuredClone(state), ' + bad + ' })'), /list/);
  // Taking a copy off takes it out of the order; a new name keeps the order.
  assert.equal(now("setListed(trip, ['r2'], false)"), 1);
  assert.equal(now("saveList(trip, 'Long drive')"), now('trip'));
  assert.equal(now('state.lists.find(l => l.id === trip).order.join()'), 'r1,source-row-7,r3');
  assert.equal(now("setListNote(trip, 'r1', 'A') && setListNote(trip, 'r1', '')"), true);
  assert.equal(now("'note' in state.listItems.find(i => i.id === trip + '|r1')"), false);
  now('removeList(trip)');

  // ---- The activity told as a story ------------------------------------------------------------------
  now(`var storyHistory = [
    { id: 'r1', action: 'move shelf', at: '2031-03-01T10:00:00.000Z', before: 'Main Shelves · G10', after: 'Pretty Side · P08', by: 'Tablet' },
    { id: 'r2', action: 'move shelf', at: '2031-03-01T10:02:00.000Z', before: 'Main Shelves · G2', after: 'Pretty Side · P08', by: 'Tablet' },
    { id: 'r3', action: 'move shelf', at: '2031-03-01T10:04:00.000Z', before: 'Main Shelves · G2', after: 'Pretty Side · P08', by: 'Tablet' },
    { id: 'r4', action: 'move shelf', at: '2031-03-01T10:05:00.000Z', before: 'Attic · A1', after: 'Pretty Side · P09', by: 'Tablet' },
    { id: 'r5', action: 'move shelf', at: '2031-03-01T10:06:00.000Z', before: 'Pretty Side · P03', after: 'Pretty Side · P08', by: 'Phone' },
    { id: 'r1', action: 'move shelf', at: '2031-03-01T12:30:00.000Z', before: 'Pretty Side · P08', after: 'Pretty Side · P08', by: 'Tablet' },
    { id: 'r1', action: 'reader note', at: '2031-03-01T13:00:00.000Z', before: [], after: [{ name: 'Ann', status: 'Finished', note: '' }] },
    { id: 'r2', action: 'reader note', at: '2031-03-01T13:01:00.000Z', before: [], after: [{ name: 'Ann', status: 'Finished', note: '' }] },
    { id: 'r3', action: 'reader note', at: '2031-03-01T13:02:00.000Z', before: [{ name: 'Ben', status: 'Reading', note: '' }], after: [{ name: 'Ben', status: 'Reading', note: '', rating: 4 }] },
    { id: 'r6', action: 'edit', at: '2031-03-01T14:00:00.000Z', before: { Title: 'Six' }, after: { Title: 'Six!' } },
    { id: 'r6', action: 'edit', at: '2031-03-01T14:01:00.000Z', before: { Title: 'Six!' }, after: { Title: 'Six' } },
    { id: 'r4', action: 'lend', at: '2031-03-01T15:00:00.000Z', after: { borrower: 'Ben', due: '' } },
  ]`);
  now('var storyRows = activityFeed(storyHistory, state.records)');
  assert.equal(now('storyRows.length'), 12);
  // Moves to one place in one sitting on one device are one line. Another place, another
  // device, or a long while later, is a line of its own; so is one copy changed twice.
  assert.equal(
    now('JSON.stringify(activityStory(storyRows).map(r => r.text))'),
    JSON.stringify([
      'Lent Four to Ben',
      'Edited Six: Title',
      'Ben rated Three 4 stars',
      'Ann marked 2 copies as finished',
      'Moved One from Pretty Side · P08 to Pretty Side · P08',
      'Moved Five from Pretty Side · P03 to Pretty Side · P08',
      'Moved Four from Attic · A1 to Pretty Side · P09',
      'Moved 3 copies to Pretty Side · P08',
    ]),
  );
  assert.equal(
    now('(r => [r.ids.join(), r.keys.length, r.by].join(" "))(activityStory(storyRows).at(-1))'),
    'r3,r2,r1 3 Tablet',
  );
  // Told with a shorter sitting, fewer of them belong together.
  assert.equal(now('activityStory(storyRows, 60000).length'), 10);
  // The story does not change the rows it is told from.
  assert.equal(now('storyRows.every(r => r.keys.length === 1 && r.all.length === 1)'), true);
  // Whose changes they are: a reader's reading, and what was lent to them.
  assert.equal(
    now(
      "['ann', 'ben'].map(k => storyRows.filter(r => r.who.includes(k)).map(r => r.action).join('+')).join()",
    ),
    'reader note+reader note,lend+reader note',
  );
  // The last seven days, for the home page.
  assert.equal(
    now(
      "(w => [w.rows.length, [...w.counts].join(';'), w.lines.length].join(' | '))(weekSummary(storyHistory, state.records, Date.parse('2031-03-02T00:00:00Z')))",
    ),
    '12 | loans,1;catalog,2;reading,3;shelving,6 | 3',
  );
  assert.equal(
    now("weekSummary(storyHistory, state.records, Date.parse('2031-03-20T00:00:00Z')).rows.length"),
    0,
  );
  console.log(
    'PASS: search that finds everything and forgives a slip, recent searches, lists in order with notes and progress, and the activity told as a story.',
  );

  // ---- Sorting, and pages by number ------------------------------------------------------------------
  now(
    "var copy = (id, code, area, title = id) => ({ id, data: { Title: title, 'Shelf Code': code, 'Shelf Area': area } })",
  );
  // By shelf code unless someone chooses otherwise: numbers as numbers, one area at a time, and
  // within a shelf the order the copies were recorded in. No shelf recorded comes last.
  assert.equal(
    now(
      "sortCopies([copy('lost', '', ''), copy('b', 'G10', 'Main'), copy('a', 'G2', 'Main'), copy('second', 'G2', 'Attic', 'Z'), copy('third', 'G2', 'Attic', 'A')], 'shelf').map(r => r.id).join()",
    ),
    'second,third,a,b,lost',
  );
  assert.equal(
    now(
      "sortCopies([copy('1', '', '', ''), copy('2', '', '', 'Zebra'), copy('3', '', '', 'Apple')], 'title').map(r => r.id).join()",
    ),
    '3,2,1',
  );
  // A shelf saved in the original shelf order, which is no longer offered, opens by shelf code.
  now("applyQuery({ search: '', quality: '', sort: 'source', fields: {} })");
  assert.equal(now("currentQuery().sort + ' ' + $('#sort').value"), 'shelf shelf');
  now("applyQuery({ sort: 'title' })");
  assert.equal(now('currentQuery().sort'), 'title');
  now('applyQuery({})');
  // Between the arrows: every page when there are few; otherwise always seven places, with the
  // first and last page, the ones beside this one, and the rest behind an ellipsis.
  now(
    "var slots = (at, pages) => pageSlots(at, pages).map(s => typeof s === 'number' ? (s === at ? '[' + (s + 1) + ']' : s + 1) : (s.from + 1) + '-' + (s.to + 1)).join(' ')",
  );
  assert.equal(now('slots(0, 1)'), '[1]');
  assert.equal(now('slots(2, 7)'), '1 2 [3] 4 5 6 7');
  assert.equal(now('slots(0, 24)'), '[1] 2 3 4 5 6-23 24');
  assert.equal(now('slots(3, 24)'), '1 2 3 [4] 5 6-23 24');
  assert.equal(now('slots(4, 24)'), '1 2-3 4 [5] 6 7-23 24');
  assert.equal(now('slots(19, 24)'), '1 2-18 19 [20] 21 22-23 24');
  assert.equal(now('slots(20, 24)'), '1 2-19 20 [21] 22 23 24');
  // However many pages there are, each is reachable from each, once.
  assert.equal(
    now(
      '[8, 9, 10, 24].every(pages => Array.from({ length: pages }, (_, at) => pageSlots(at, pages)).every(s => s.length === 7 && s.flatMap(x => typeof x === "number" ? [x] : Array.from({ length: x.to - x.from + 1 }, (_, i) => x.from + i)).join() === Array.from({ length: pages }, (_, i) => i).join()))',
    ),
    true,
  );
  // The menu behind an ellipsis says what is on each page.
  assert.equal(
    now("pageSpan([copy('a', 'P08', 'x'), copy('b', 'P11', 'x')], 'shelf')"),
    'P08 to P11',
  );
  assert.equal(
    now("pageSpan([copy('a', 'P08', 'x'), copy('b', '', '')], 'shelf')"),
    'P08 to no shelf code',
  );
  assert.equal(
    now("pageSpan([copy('a', 'P08', 'x')], 'shelf') + pageSpan([copy('a', 'P08', 'x')], 'rating')"),
    'P08',
  );
  now(
    "page = 5; drawPager(Array.from({ length: 240 }, (_, i) => copy('c' + i, 'S' + (i + 1), '<x>')), 24, 'shelf')",
  );
  assert.match(
    now("$('#page').innerHTML"),
    /data-page="0".*<option value="1">2 · S25 to S48<\/option>.*data-page="5" aria-label="Page 6 of 10" aria-current="page" title="S121 to S144">6</s,
  );
  now("drawPager([copy('a', 'P08', 'x')], 24, 'shelf')");
  assert.equal(now("$('#pager').hidden"), true);
  now('page = 0');
  console.log(
    'PASS: copies sorted by shelf code unless asked otherwise, and the pages of the Collection by number.',
  );

  // ---- Goals for anything ----------------------------------------------------------------------------
  now(
    "(() => { const x = structuredClone(state); for (const n of [1, 2, 3]) x.records.push({ id: 'item-film' + n, collectionId: 'set-movies', deleted: false, data: { Title: 'Film ' + n } }); commit(x); })()",
  );
  now('var thisYear = Number(localDay().slice(0, 4))');
  assert.equal(
    now("setGoals('Ann', thisYear, { '': 10, 'set-movies': 2, 'set-puzzles': 0 })"),
    true,
  );
  assert.equal(now("setGoals('Ann', thisYear, { '': 10, 'set-movies': 2 })"), false);
  assert.equal(
    now(
      "setGoals('Ann', thisYear, { '': 10, 'set-movies': 2.5 }) || setGoals('', thisYear, { '': 3 })",
    ),
    false,
  );
  // The goal for books is kept as it always was; another names its collection.
  assert.equal(
    now(
      "JSON.stringify(state.goals.map(g => [g.id.replace(String(thisYear), 'Y'), g.target, g.set || '']))",
    ),
    '[["ann|Y",10,""],["ann|Y|set-movies",2,"set-movies"]]',
  );
  assert.equal(
    now(
      "goalOf('Ann', thisYear) + '/' + goalOf('Ann', thisYear, 'set-movies') + '/' + goalOf('Ben', thisYear, 'set-movies')",
    ),
    '10/2/0',
  );
  // Each counts its own kind, in its own words.
  const films = () =>
    now(
      "JSON.stringify(goalsOf('Ann', thisYear).filter(g => g.set).map(g => [g.done, g.target, g.things, g.word]))",
    );
  assert.equal(films(), '[[0,2,"films","watched"]]');
  now(
    "setReaderStatus('item-film1', 'Ann', 'Finished'); setReaderStatus('item-film2', 'Ben', 'Finished')",
  );
  assert.equal(films(), '[[1,2,"films","watched"]]');
  now("var blocks = goalBlock('Ann', localDay())");
  assert.equal(now('blocks.split(\'class="ring"\').length - 1'), 2);
  assert.equal(
    now(
      "blocks.includes('1 of 2 films watched in ' + thisYear) && blocks.includes(' of 10 books finished in ' + thisYear)",
    ),
    true,
  );
  // How they came out, for the Year in review: one reader's, or everyone's with their names.
  assert.equal(
    now("JSON.stringify(goalResults(thisYear, 'Ann').at(-1))"),
    '["Films","1 of 2 watched"]',
  );
  assert.equal(now('goalResults(thisYear).at(-1)[0]'), 'Ann · Films');
  assert.equal(
    now("goalResults(thisYear, 'Ann', (thisYear + 1) + '-01-05').at(-1)[1]"),
    '1 of 2 watched · 1 short',
  );
  now("setReaderStatus('item-film3', 'Ann', 'Finished')");
  assert.equal(now("goalResults(thisYear, 'Ann').at(-1)[1]"), '2 of 2 watched · goal reached');
  // It is kept with the library and opens again; one that does not add up is refused.
  assert.equal(withCatalog(new Map([[KEY, live.saved.get(KEY)]])).run('storageError'), false);
  for (const bad of [
    "{ id: 'ann|2026', set: 'set-movies' }",
    "{ id: 'ann|2026|movies', set: 'movies' }",
    "{ id: 'ann|2026|set-movies' }",
  ])
    assert.throws(
      () =>
        now(
          "validateBackup({ ...structuredClone(state), goals: [{ reader: 'ann', year: 2026, target: 3, ...(" +
            bad +
            ') }] })',
        ),
      /goal/,
    );
  now("setGoals('Ann', thisYear, { '': 0, 'set-movies': 0 })");
  assert.equal(now('state.goals'), undefined);

  // ---- Photographing any collection ------------------------------------------------------------------
  // A book has its own photos; anything else, the one on its card.
  now("var photoUrls = new Map([['item-photo/one', 'blob:one']])");
  assert.equal(
    now(
      "[{ id: 'a', collectionId: 'set-movies', data: { cover: 'item-photo/one' } }, { id: 'b', collectionId: 'set-movies', data: {} }, { id: 'c', collectionId: 'set-gone', data: {} }].map(r => hasPicture(r)).join()",
    ),
    'true,false,false',
  );
  now("photoUrls.delete('item-photo/one')");
  assert.equal(
    now(
      "describeChange({ action: 'edit item' }, 'Film 1').text + '; ' + describeChange({ action: 'add item' }, 'Film 1').text",
    ),
    'Edited Film 1; Added Film 1',
  );

  // ---- Labels and the cubbies they stand for ---------------------------------------------------------
  // Every cubby of every bookcase, the empty ones too, by the words on its label.
  assert.equal(
    now("JSON.stringify(bookcasePlaces().get('Pretty Side · P24'))"),
    '{"area":"Pretty Side","code":"P24"}',
  );
  assert.equal(
    now(
      "bookcasePlaces().has('Attic · A1') && !bookcasePlaces().has('Attic') && !bookcasePlaces().has('')",
    ),
    true,
  );
  // A place shared with another collection keeps the check that goes through everything there.
  now("state.records.find(r => r.id === 'item-film1').data.location = 'Attic · A1'");
  assert.equal(now("bookcasePlaces().has('Attic · A1')"), false);
  now("delete state.records.find(r => r.id === 'item-film1').data.location");
  // A check that turns up a book from somewhere else can find it by a few words.
  const elsewhere = (typed) =>
    now(
      "booksElsewhere(active(), 'Pretty Side', 'P03', " +
        JSON.stringify(typed) +
        ').map(r => r.id).join()',
    );
  assert.equal(elsewhere('lighthouse'), 'source-row-2');
  assert.equal(elsewhere('tidewater') + elsewhere('t') + elsewhere(''), '');

  // ---- What is waiting to be shared, in words --------------------------------------------------------
  now(
    "var was = { id: 'x', deleted: false, data: { Title: 'X', 'Shelf Area': 'Main', 'Shelf Code': 'G1' } }, then = (changes) => ({ ...structuredClone(was), ...changes })",
  );
  assert.equal(
    now(
      "[waitingWords(undefined, was), waitingWords(was, undefined), waitingWords(was, then({ deleted: true })), waitingWords(was, then({ loan: { borrower: 'Sam' } })), waitingWords(then({ loan: { borrower: 'Sam' } }), was), waitingWords(was, then({ readers: [{ name: 'Ann' }] })), waitingWords(was, then({ data: { ...was.data, 'Shelf Code': 'G2', Notes: 'n' } }))].join('; ')",
    ),
    'added; removed; archived; lent to Sam; returned; reading notes; moved to Main · G2, details edited',
  );
  now('var shared = { records: [was], history: [1] }');
  assert.equal(now('waitingLines(shared, shared, [was], () => undefined).length'), 0);
  assert.equal(
    now(
      "waitingLines({ records: [then({ deleted: true })], history: [1, 2], goals: [{ id: 'g' }] }, shared, [then({ deleted: true })], () => undefined).join('; ')",
    ),
    'X: archived; Goals',
  );
  assert.equal(
    now('waitingLines({ records: [was], history: [1, 2] }, shared, [was], () => undefined).join()'),
    'A shelf check or an activity',
  );
  // Every part the library shares has words of its own.
  assert.equal(now('sharedParts.every(part => waitingParts[part])'), true);
  assert.equal(
    now(
      "[0, 60, 59 * 60, 3600, 23 * 3600].map(s => agoWords(new Date(1e12 - s * 1000).toISOString(), 1e12)).join('; ') + agoWords('', 1e12)",
    ),
    'just now; 1 minute ago; 59 minutes ago; 1 hour ago; 23 hours ago',
  );
  now(
    "var stands = (x) => standingWords({ signedIn: true, unreachable: false, busy: false, error: '', waiting: [], ...x })[0]",
  );
  assert.equal(
    now(
      "[stands({}), stands({ waiting: ['a'] }), stands({ unreachable: true, error: 'e' }), stands({ error: 'e' }), stands({ busy: true }), stands({ signedIn: false })].join('; ')",
    ),
    'Everything is shared; 1 change waiting; You are offline; There is a problem; Syncing…; Not signed in',
  );
  console.log(
    'PASS: goals for films and puzzles as well as books, photos for every collection, the cubby a label stands for, and what is waiting to be shared.',
  );

  // ---- What the camera sees --------------------------------------------------------------------------
  // Run as it is, outside the page: it is arithmetic on pixels and nothing else.
  const eye = new Function(
    script('framing.js') +
      ';return { photoFrames, guideBox, findShape, findShapeAnywhere, shapeSize, isSoundShape, drawnIn, snip, turned, lightOf, crispness, shake, framingAdvice, evenLight, scaleShape };',
  )();
  // A drawn scene: a book with a printed border and a title on a grained table, or among other
  // spines, with the light falling off to one side and a camera's speckle over it all.
  let seed = 11;
  const chance = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const paint = (width, height, colourAt) => {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const rgb = colourAt(x, y);
        for (let n = 0; n < 4; n++) data[(y * width + x) * 4 + n] = n < 3 ? rgb[n] : 255;
      }
    return { data, width, height };
  };
  /** How far along and down a four-cornered shape a point is, near enough for a gentle slant. */
  const within = (shape, x, y) => {
    let u = 0.5,
      v = 0.5;
    for (let i = 0; i < 6; i++) {
      const left = shape[0][0] + (shape[3][0] - shape[0][0]) * v,
        right = shape[1][0] + (shape[2][0] - shape[1][0]) * v;
      u = (x - left) / (right - left);
      const top = shape[0][1] + (shape[1][1] - shape[0][1]) * u,
        bottom = shape[3][1] + (shape[2][1] - shape[3][1]) * u;
      v = (y - top) / (bottom - top);
    }
    return [u, v];
  };
  const book = (
    shape,
    { shelf = false, light = 1, cover = [40, 60, 110], table = [125, 96, 70] } = {},
  ) =>
    paint(270, 480, (x, y) => {
      const [u, v] = within(shape, x, y);
      let rgb = table.map((c) => c + 10 * Math.sin(y * 0.4 + 2 * Math.sin(x * 0.03)));
      if (u >= 0 && u <= 1 && v >= 0 && v <= 1) {
        rgb = cover;
        if (!shelf && u > 0.1 && u < 0.9 && v > 0.07 && v < 0.93) rgb = [225, 205, 160];
        if (u > 0.25 && u < 0.75 && v > 0.2 && v < 0.5 && Math.floor(v * 40) % 3 === 0)
          rgb = [200, 60, 40];
      } else if (shelf && v >= 0 && v <= 1)
        rgb = [
          [150, 40, 40],
          [40, 120, 70],
          [200, 180, 120],
        ][((Math.floor(u) % 3) + 3) % 3];
      const speckle = (chance() - 0.5) * 16;
      return rgb.map((c) => c * light * (1 - 0.2 * (x / 270)) + speckle);
    });
  const farOff = (found, real) =>
    found
      ? Math.max(...found.shape.map((p, i) => Math.hypot(p[0] - real[i][0], p[1] - real[i][1])))
      : Infinity;
  // The box: in the middle, the right shape, with a margin.
  assert.deepEqual(
    eye.guideBox(300, 600, 0.5, 0.8).map((p) => p.map(Math.round)),
    [
      [30, 60],
      [270, 60],
      [270, 540],
      [30, 540],
    ],
  );
  assert.equal(
    Object.values(eye.photoFrames).every(
      (f) => f.hint && f.shapes.length === 3 && f.shapes.every(([name, a]) => name && a > 0),
    ),
    true,
  );
  // A cover held at a slant, smaller than the box and off its middle: its own edge is found,
  // not the border printed inside it.
  const coverBox = eye.guideBox(270, 480, 2 / 3),
    slanted = [
      [34, 84],
      [228, 92],
      [235, 384],
      [27, 376],
    ];
  assert.ok(farOff(eye.findShape(book(slanted), coverBox), slanted) < 4);
  // In poor light, and nearly the colour of the table.
  assert.ok(farOff(eye.findShape(book(slanted, { light: 0.5 }), coverBox), slanted) < 4);
  assert.ok(
    farOff(
      eye.findShape(book(slanted, { cover: [30, 30, 36], table: [70, 54, 44] }), coverBox),
      slanted,
    ) < 4,
  );
  // One spine among others, a good deal wider than its box.
  const wideSpine = [
    [98, 44],
    [172, 47],
    [174, 436],
    [96, 433],
  ];
  assert.ok(
    farOff(
      eye.findShape(book(wideSpine, { shelf: true }), eye.guideBox(270, 480, 1 / 7)),
      wideSpine,
    ) < 4,
  );
  // Nothing is claimed of an empty table, or of one plain colour.
  const faraway = [
    [-900, -900],
    [-890, -900],
    [-890, -890],
    [-900, -890],
  ];
  assert.equal(eye.findShape(book(faraway), coverBox), null);
  assert.equal(
    eye.findShape(
      paint(270, 480, () => [90, 90, 90]),
      coverBox,
    ),
    null,
  );
  // A picture from the photo library, where nobody lined anything up.
  const small = [
    [70, 130],
    [190, 136],
    [188, 316],
    [66, 310],
  ];
  assert.ok(farOff(eye.findShapeAnywhere(book(small), 2 / 3), small) < 6);
  // Corners that cross over, or fold inward, are no shape to lay flat.
  assert.equal(eye.isSoundShape(coverBox), true);
  assert.equal(
    eye.isSoundShape([
      [0, 0],
      [10, 10],
      [10, 0],
      [0, 10],
    ]),
    false,
  );
  assert.equal(
    eye.isSoundShape([
      [0, 0],
      [10, 0],
      [3, 3],
      [0, 10],
    ]),
    false,
  );
  // Snipped along the edges, the book fills the photo and lies straight.
  const flat = eye.snip(book(slanted), eye.drawnIn(slanted, 0.005));
  assert.ok(Math.abs(flat.width - 201) < 4 && Math.abs(flat.height - 292) < 4);
  const colour = (image, u, v) => {
    const i = (Math.floor(v * image.height) * image.width + Math.floor(u * image.width)) * 4;
    return [...image.data.slice(i, i + 3)];
  };
  const bluish = ([r, , b]) => b > r + 25;
  for (const [u, v] of [
    [0.03, 0.03],
    [0.97, 0.03],
    [0.97, 0.97],
    [0.03, 0.97],
    [0.5, 0.02],
    [0.02, 0.5],
  ])
    assert.ok(bluish(colour(flat, u, v)), 'cover at ' + u + ',' + v);
  assert.equal(bluish(colour(flat, 0.15, 0.6)), false);
  assert.equal(
    Math.max(eye.snip(flat, eye.guideBox(flat.width, flat.height, 2 / 3), 100).height),
    100,
  );
  // Turned a quarter to the right: what was bottom left is top left.
  const quarter = eye.turned(paint(3, 2, (x, y) => [x * 10, y * 10, 0]));
  assert.deepEqual([quarter.width, quarter.height, ...quarter.data.slice(0, 2)], [2, 3, 0, 10]);
  // What is wrong is said, the worst first.
  const says = (image, more = {}) =>
    eye.framingAdvice({
      light: eye.lightOf(image, slanted),
      found: { slant: 0.03 },
      moving: 0,
      ...more,
    }).words;
  const sunlit = (image, x0, y0, size) => {
    const data = image.data.slice();
    for (let y = y0; y < y0 + size; y++)
      for (let x = x0; x < x0 + size; x++) data.fill(255, (y * 270 + x) * 4, (y * 270 + x) * 4 + 3);
    return { ...image, data };
  };
  const bright = book(slanted, { light: 1.15 });
  assert.match(says(bright), /^Ready/);
  assert.match(says(book(slanted, { light: 0.25 })), /Too dark/);
  assert.match(says(paint(270, 480, () => [253, 253, 253])), /Too bright/);
  assert.match(says(sunlit(bright, 100, 200, 50)), /glare/);
  assert.match(says(bright, { found: null, hint: 'Line it up.' }), /Line it up/);
  assert.match(says(bright, { found: { slant: 0.4 } }), /straighter/);
  assert.match(says(bright, { moving: 20 }), /still/);
  assert.match(says(bright, { crisp: 0.2, crispest: 0.9 }), /sharp/);
  // A white cover is not taken for glare.
  assert.doesNotMatch(says(book(slanted, { cover: [252, 252, 252], light: 1.2 })), /glare/);
  assert.equal(eye.shake(bright, bright), 0);
  assert.ok(eye.shake(bright, book(small)) > 12);
  // Out of focus, edges turn more slowly.
  const soft = paint(270, 480, (x, y) =>
    [0, 1, 2].map((n) => {
      let sum = 0;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++)
          sum +=
            bright.data[
              (Math.min(479, Math.max(0, y + dy)) * 270 + Math.min(269, Math.max(0, x + dx))) * 4 +
                n
            ];
      return sum / 25;
    }),
  );
  assert.ok(eye.crispness(soft) < eye.crispness(bright) * 0.6);
  // Brightening lifts a dim photo, and leaves a black book in good light black.
  const dim = book(slanted, { light: 0.4 }),
    mean = (image) =>
      image.data.reduce((sum, v, i) => sum + (i % 4 < 3 ? v : 0), 0) / (image.data.length * 0.75);
  assert.ok(mean(eye.evenLight(dim)) > mean(dim) * 1.6);
  const blackBook = paint(40, 60, () => [18, 18, 20]);
  assert.ok(mean(eye.evenLight(blackBook, bright)) < 30);
  console.log(
    'PASS: the camera finds a cover or one spine among others, snips it flat, and says what would spoil the photo.',
  );

  // ---- Shelving by scanning --------------------------------------------------------------------------
  const likeness = (a, b) =>
    now('titleLikeness(' + JSON.stringify(a) + ',' + JSON.stringify(b) + ')');
  assert.equal(likeness('the martian', 'The Martian: A Novel'), 3);
  assert.equal(likeness('Eldest (Inheritance, Book 2)', 'Eldest'), 3);
  assert.equal(likeness('The Final Empire', 'Mistborn: The Final Empire'), 2);
  assert.equal(likeness('The Way of Kings', 'The Way of Kings — Part One'), 2);
  assert.equal(likeness('Keeper of the Lost Citeis', 'Keeper of the Lost Cities'), 1);
  assert.equal(likeness('Dune', 'Emma') + likeness('', 'Emma'), 0);
  assert.equal(
    now(
      "[sameAuthor('J. R. R. Tolkien', 'Tolkien, J.R.R.'), sameAuthor('Nora Roberts', 'Shannon Messenger'), sameAuthor('', 'Anyone')].join()",
    ),
    'true,false,',
  );
  now(
    "var shelfBook = (id, Title, Author, code, more = {}) => ({ id, data: { Title, Author, 'Shelf Area': 'Main', 'Shelf Code': code, Format: 'Paperback', ...more } })",
  );
  now(
    "var ours = [shelfBook('martian', 'The Martian', 'Andy Weir', 'G1'), shelfBook('pb', 'Flashback', 'Shannon Messenger', 'G1'), shelfBook('hc', 'Flashback', 'Shannon Messenger', 'G1', { Format: 'Hardcover' }), shelfBook('sky1', 'Skyward', 'Brandon Sanderson', 'G2'), shelfBook('sky2', 'Skyward', 'Brandon Sanderson', 'G2'), shelfBook('ashes', 'An Inheritance of Ashes', 'Leah Bobet', 'G3'), shelfBook('known', 'Emma', 'Jane Austen', 'G3', { ISBN: '9780306406157' })]",
  );
  const scan = (title, author, code, more = '{}', seen = '[]', isbn = '9781861972712') =>
    now(
      "(m => m.is + ':' + m.copies.map(r => r.id).join())(shelveMatch(ours, '" +
        isbn +
        "', " +
        (title
          ? '{ title: ' +
            JSON.stringify(title) +
            ', author: ' +
            JSON.stringify(author) +
            ', ...' +
            more +
            ' }'
          : 'null') +
        ", { area: 'Main', code: '" +
        code +
        "' }, new Set(" +
        seen +
        ')))',
    );
  // On its own shelf or any other, a title we have once is that copy.
  assert.equal(scan('The Martian', 'Andy Weir', 'G1'), 'sure:martian');
  assert.equal(scan('Martian', '', 'G9'), 'sure:martian');
  // A paperback and a hardcover: asked, unless the binding is known or one is already scanned.
  assert.equal(scan('Flashback', 'Shannon Messenger', 'G1'), 'ask:pb,hc');
  assert.equal(
    scan('Flashback', 'Shannon Messenger', 'G1', "{ binding: 'Mass Market Paperback' }"),
    'sure:pb',
  );
  assert.equal(scan('Flashback', 'Shannon Messenger', 'G1', '{}', "['pb']"), 'sure:hc');
  // A long series: the volume is its number however it is written, and never its neighbour.
  assert.equal(likeness('Haikyu!!, Volume 07', 'Haikyu!!, Vol. 7'), 3);
  assert.equal(likeness('Haikyu!! 12', 'Haikyu!!, Vol. 12'), 3);
  assert.equal(likeness('Haikyu!!, Vol. 1', 'Haikyu!!, Vol. 12'), 0);
  assert.equal(likeness('Malloreon: Volume One', 'Malloreon: Volume Two'), 0);
  now(
    "var kept = ours; ours = [1, 2, 3, 12].map(n => shelfBook('v' + n, 'Haikyu!!, Vol. ' + n, 'Haruichi Furudate', 'G9'))",
  );
  assert.equal(scan('Haikyu!!, Volume 2', 'Haruichi Furudate', 'A01'), 'sure:v2');
  assert.equal(scan('Haikyu!!, Vol. 1', 'Haruichi Furudate', 'A01'), 'sure:v1');
  assert.equal(scan('Haikyu!! 12', '', 'A01'), 'sure:v12');
  assert.equal(scan('Haikyu!!, Vol. 4', 'Haruichi Furudate', 'A01'), 'none:');
  // With no volume named, the ones not yet scanned are offered, lowest first.
  assert.equal(scan('Haikyu!!', 'Haruichi Furudate', 'A01', '{}', "['v1']"), 'ask:v2,v3,v12');
  now('ours = kept');
  assert.equal(scan('Flashback', 'Shannon Messenger', 'G1', '{}', "['pb', 'hc']"), 'again:');
  // Two copies nothing tells apart on this shelf: either will do. Found on another, it asks.
  assert.equal(scan('Skyward', 'Brandon Sanderson', 'G2'), 'sure:sky1');
  assert.equal(scan('Skyward', 'Brandon Sanderson', 'G1'), 'ask:sky1,sky2');
  // A book of the same name by someone else, or one word in common, is not ours.
  assert.equal(scan('Flashback', 'Dan Simmons', 'G1'), 'none:');
  assert.equal(scan('Inheritance', 'Christopher Paolini', 'G3'), 'none:');
  // By its ISBN at once. The same book shown again is not a second copy of it.
  assert.equal(scan('', '', 'G1', '{}', '[]', '9780306406157'), 'sure:known');
  assert.equal(scan('', '', 'G1', '{}', "['known']", '9780306406157'), 'again:');
  // Ours under another ISBN: asked, not offered as a new book.
  assert.equal(scan('Emma', 'Jane Austen', 'G1'), 'ask:known');
  assert.equal(scan('', '', 'G1'), 'none:');
  // Shelving a copy moves it and keeps its ISBN; taking that back leaves no trace.
  now('var stateThen = JSON.stringify([state.records, state.history])');
  now("var change = shelveCopy('r1', '9780306406157', 'Attic', 'A1')");
  assert.equal(
    now(
      "(r => [homeShelf(r), r.data.ISBN, state.history.at(-1).action, change.from].join())(state.records.find(r => r.id === 'r1'))",
    ),
    'Attic · A1,9780306406157,move shelf,Main Shelves · G10',
  );
  assert.equal(now('takeBack(change)'), true);
  assert.equal(now('JSON.stringify([state.records, state.history]) === stateThen'), true);
  // Where it already was, only the ISBN is new, and one it has is never replaced.
  now("shelveCopy('r1', '9780306406157', 'Main Shelves', 'G10')");
  assert.equal(
    now('JSON.stringify(state.history) === JSON.stringify(JSON.parse(stateThen)[1])'),
    true,
  );
  now("shelveCopy('r1', '9781861972712', 'Main Shelves', 'G10')");
  assert.equal(now("state.records.find(r => r.id === 'r1').data.ISBN"), '9780306406157');
  // A new book, added only when asked for, and taken back whole.
  now("var fresh = shelveNew({ Title: 'Brand New', ISBN: '9781861972712' }, 'Attic', 'A1')");
  assert.equal(
    now('homeShelf(state.records.at(-1)) + state.history.at(-1).action'),
    'Attic · A1add',
  );
  now('takeBack(fresh)');
  assert.equal(
    now(
      "state.records.some(r => r.data.Title === 'Brand New') || state.history.some(h => h.after?.Title === 'Brand New')",
    ),
    false,
  );
  // What a shelf's check did not find, until it turns up somewhere or goes to Misplaced. One
  // out on loan (r3, beside r2) is not missing.
  now("saveCubbyCheck('Main Shelves', 'G2', ['r2'])");
  assert.equal(
    now("notFoundYet(active(), state.history, 'Main Shelves').map(r => r.id).join()"),
    'r1',
  );
  now("shelveCopy('r1', '', 'Attic', 'A1')");
  assert.equal(now("notFoundYet(active(), state.history, 'Main Shelves').length"), 0);
  now("misplace(['r1'])");
  assert.equal(
    now("homeShelf(state.records.find(r => r.id === 'r1')) + '|' + state.history.at(-1).after"),
    'Misplaced|Misplaced',
  );
  assert.equal(now("nextShelf('Pretty Side', 'P03') + nextShelf('Pretty Side', 'P24')"), 'P04');
  // Once someone has said what shelves there are, an empty one stays and one that does not
  // exist is kept apart: not walked to, and its books wait to turn up.
  now("saveLayout({ columns: 3, cells: ['G1', 'G2', 'G3'] }, 'Main Shelves')");
  now(
    "state.records.find(r => r.id === 'r1').data['Shelf Area'] = 'Main Shelves'; state.records.find(r => r.id === 'r1').data['Shelf Code'] = 'G10'",
  );
  assert.equal(now("realShelves(active(), 'Main Shelves').join()"), 'G1,G2,G3');
  assert.equal(now("bookcaseLayout(active(), undefined, 'Main Shelves').strays.join()"), 'G10');
  assert.equal(now("nextShelf('Main Shelves', 'G2') + nextShelf('Main Shelves', 'G3')"), 'G3');
  assert.equal(
    now("notFoundYet(active(), state.history, 'Main Shelves').some(r => r.id === 'r1')"),
    true,
  );
  now("addShelf('Main Shelves', 'G4'); addShelf('Main Shelves', 'G4')");
  assert.equal(now("realShelves(active(), 'Main Shelves').join()"), 'G1,G2,G3,G4');
  assert.equal(now("bookcaseLayout(active(), null, 'Main Shelves').strays.length"), 0);
  // A shelf is shared once it is done, not at every book.
  now("shelveStage = 'scan'; shelveShareUntil = 0");
  assert.equal(now('shelveHoldsSync()'), true);
  now('shelveShareUntil = Date.now() + 45000');
  assert.equal(now('shelveHoldsSync()'), false);
  now("shelveStage = ''");
  console.log(
    'PASS: scanning a shelf: which copy a barcode is, when to ask, what it records and takes back, and what has not turned up.',
  );

  // ---- Before a book is added, the nearest of ours ------------------------------------------------------
  now(
    "var lib = [shelfBook('maze', 'The Maze Runner', 'James Dashner', 'G1'), shelfBook('siren', 'Daughter of the Siren Queen', 'Tricia Levenseller', 'G1'), shelfBook('hollow', 'The Legend of Sleepy Hollow', 'Washington Irving', 'G2'), shelfBook('emma', 'Emma', 'Jane Austen', 'G2', { ISBN: '9780306406157' }), shelfBook('souls', 'Kingdom of Souls', 'Rena Barron', 'G3')]",
  );
  const nearest = (title, author = '', seen = '[]') =>
    now(
      'shelveNear(lib, ' +
        JSON.stringify(title) +
        ', ' +
        JSON.stringify(author) +
        ", { area: 'Main', code: 'G9' }, new Set(" +
        seen +
        ')).map(r => r.id).join()',
    );
  // A slip and a missing space, a book of ours misnamed by the same author, a longer title
  // under another editor's name; and nothing for a book that is like none of ours.
  assert.equal(nearest('the mazeruner'), 'maze');
  assert.equal(nearest('Daughter of the Pirate King', 'Tricia Levenseller'), 'siren');
  assert.equal(
    nearest('The Legend of Sleepy Hollow; Rip Van Winkle; The Spectre Bridegroom', 'W.T. Robinson'),
    'hollow',
  );
  assert.equal(nearest('Dune', 'Frank Herbert'), '');
  // One already scanned on this shelf is offered while it has no ISBN, and not once it has.
  assert.equal(nearest('Kingdom of souls', '', "['souls']"), 'souls');
  assert.equal(nearest('Emma', '', "['emma']"), '');
  // A new book is kept tidily: no cataloguer's marks, a title's capitals, a real author.
  const tidied = (text) => now('tidyTitle(' + JSON.stringify(text) + ')');
  assert.equal(tidied('The Three Edwards. --'), 'The Three Edwards');
  assert.equal(tidied('the mazeruner'), 'The Mazeruner');
  assert.equal(tidied('Miracles among Us'), 'Miracles Among Us');
  assert.equal(tidied('HOLY BIBLE'), 'Holy Bible');
  for (const kept of ['Haikyu!!, Vol. 1', "The Hitchhiker's Guide to the Galaxy", 'Spy x Family'])
    assert.equal(tidied(kept), kept);
  assert.equal(
    now(
      "[tidyAuthor('Anon9780063426283'), tidyAuthor('by Thomas B. Costain.'), tidyAuthor('Martin Luther King Jr.')].join('|')",
    ),
    '|Thomas B. Costain|Martin Luther King Jr.',
  );

  // ---- A bookcase made in the app, and a cubby that holds other things ---------------------------------
  assert.equal(now("newBookcase('Den', 5, 1)"), '');
  assert.equal(now("realShelves(active(), 'Den').join()"), 'D01,D02,D03,D04,D05');
  assert.equal(now("shelfAreas().includes('Den')"), true);
  assert.match(now("newBookcase('den', 2, 2)"), /already/);
  assert.match(now("newBookcase('Misplaced', 2, 2)"), /already/);
  assert.match(now("newBookcase('Loft', 0, 2)"), /Across/);
  assert.match(now("newBookcase('', 2, 2)"), /name/);
  assert.equal(
    now("newBookcase('Loft', 2, 2) + realShelves(active(), 'Loft').join()"),
    'L01,L02,L03,L04',
  );
  assert.equal(now("removeBookcase('Loft') && !shelfAreas().includes('Loft')"), true);
  // Its cubbies begin with letters no other bookcase's do, so that a code names one place.
  assert.equal(
    now("newBookcase('Dungeon', 2, 1) + realShelves(active(), 'Dungeon').join()"),
    'DU01,DU02',
  );
  assert.equal(
    now("newBookcase('Deep Nook', 2, 1) + realShelves(active(), 'Deep Nook').join()"),
    'DN01,DN02',
  );
  now("removeBookcase('Dungeon'); removeBookcase('Deep Nook')");
  // A cubby of puzzles is not a shelf to check, until a book stands in it.
  now(
    "saveLayout({ columns: 5, cells: ['D01', 'D02', 'D03', 'D04', 'D05'], notBooks: ['D05'] }, 'Den')",
  );
  assert.equal(
    now("realShelves(active(), 'Den').join() + nextShelf('Den', 'D04')"),
    'D01,D02,D03,D04',
  );
  assert.equal(now("state.layouts.find(l => l.id === 'area:Den').notBooks.join()"), 'D05');
  assert.throws(() =>
    now(
      "validateBackup({ ...structuredClone(state), layouts: [{ id: 'area:Den', columns: 1, cells: ['D01'], notBooks: ['D09'] }] })",
    ),
  );
  now("saveLayout({ columns: 5, cells: ['D01', 'D02', 'D03', 'D04', 'D05'] }, 'Den')");

  // ---- Keeping count of the shelves -------------------------------------------------------------------
  assert.equal(
    now(
      '[shelfTooBig(16, 10), shelfTooBig(15, 10), shelfTooBig(30, 0), shelfTooBig(10, 4)].join()',
    ),
    'true,false,false,true',
  );
  // Nine books: eight waiting in Misplaced, and one the catalog lists on D03.
  now(`(() => {
    const x = structuredClone(state);
    for (let i = 1; i <= 9; i++)
      x.records.push({ id: 't' + i, deleted: false, data: { Title: 'Tome ' + i, Author: 'A. Writer', Format: 'Paperback', 'Shelf Area': i === 8 ? 'Den' : 'Misplaced', 'Shelf Code': i === 8 ? 'D03' : null } });
    commit(x);
  })()`);
  now("var put = (ids, code) => ids.forEach(id => shelveCopy(id, '', 'Den', code))");
  // History is written faster here than anyone scans: a second apart, in the order it happened.
  now(
    'var retime = () => state.history.forEach((h, i) => { if (h && h.at) h.at = new Date(Date.UTC(2020, 0, 1) + i * 1000).toISOString(); })',
  );
  // D01 was scanned as one shelf and was two; D02 and D03 were scanned after it.
  now(
    "put(['t1', 't2', 't3', 't4'], 'D01'); saveCubbyCheck('Den', 'D01', ['t1', 't2', 't3', 't4'])",
  );
  now("put(['t5', 't6'], 'D02'); saveCubbyCheck('Den', 'D02', ['t5', 't6'])");
  now("put(['t7'], 'D03'); saveCubbyCheck('Den', 'D03', ['t7']); retime()");
  assert.equal(
    now("areaScanned(state.history, 'Den') + '' + areaScanned(state.history, 'Loft')"),
    'truefalse',
  );
  assert.equal(now("usualShelfSize(active(), state.history, 'Den')"), 2);
  assert.equal(now("usualShelfSize(active(), state.history, 'Den', 'D01')"), 0);
  assert.equal(
    now("scannedOn(active(), state.history, 'Den', 'D01').map(r => r.id).join()"),
    't1,t2,t3,t4',
  );
  assert.equal(
    now("JSON.stringify(slipPlan(active(), state.history, 'Den', 'D01'))"),
    '{"next":"D02","chain":["D02","D03"],"into":"D04"}',
  );
  assert.equal(now("slipPlan(active(), state.history, 'Den', 'D04')"), null);
  // The second half moves on, and each shelf scanned after it moves down one. A book only
  // listed on a shelf (t8) stays where it is listed, still not found.
  assert.equal(now("fixSlip('Den', 'D01', [])"), false);
  assert.equal(now("fixSlip('Den', 'D01', ['t3', 't4'])"), true);
  const stands = (ids) =>
    now(
      JSON.stringify(ids) +
        ".map(id => state.records.find(r => r.id === id).data['Shelf Code']).join()",
    );
  assert.equal(
    stands(['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8']),
    'D01,D01,D02,D02,D03,D03,D04,D03',
  );
  const found = (code) =>
    now(
      "(c => c.present.join() + '/' + c.missing.join())(lastCheck(state.history, 'Den · " +
        code +
        "'))",
    );
  assert.equal(found('D01'), 't1,t2/');
  assert.equal(found('D02'), 't3,t4/');
  assert.equal(found('D03'), 't5,t6/t8');
  assert.equal(found('D04'), 't7/');
  assert.equal(now("unfinishedShelves(active(), state.history, 'Den').length"), 0);
  // The checks follow one another, so the same can be done again; where the bookcase ends
  // before the last shelf has somewhere to go, nothing is moved.
  assert.equal(
    now("JSON.stringify(slipPlan(active(), state.history, 'Den', 'D02'))"),
    '{"next":"D03","chain":["D03","D04"],"into":"D05"}',
  );
  now("saveLayout({ columns: 4, cells: ['D01', 'D02', 'D03', 'D04'] }, 'Den')");
  assert.equal(now("slipPlan(active(), state.history, 'Den', 'D02').into"), '');
  assert.equal(now("fixSlip('Den', 'D02', ['t4'])"), false);
  assert.equal(stands(['t4', 't7']), 'D02,D04');
  now("saveLayout({ columns: 5, cells: ['D01', 'D02', 'D03', 'D04', 'D05'] }, 'Den'); retime()");
  // A book put on a shelf after its check: the shelf was started again and not marked done.
  now("put(['t9'], 'D01')");
  assert.equal(
    now("JSON.stringify(unfinishedShelves(active(), state.history, 'Den'))"),
    '[{"code":"D01","ids":["t9"]}]',
  );
  assert.equal(now("finishShelf('Den', 'D01')"), true);
  assert.equal(found('D01'), 't1,t2,t9/');
  assert.equal(now("unfinishedShelves(active(), state.history, 'Den').length"), 0);
  // An empty shelf can be checked when it was scanned and found empty, and not otherwise.
  assert.equal(now("saveCubbyCheck('Den', 'D05', [])"), false);
  assert.equal(
    now(
      "saveCubbyCheck('Den', 'D05', [], true) && lastCheck(state.history, 'Den · D05').present.length",
    ),
    0,
  );
  console.log(
    'PASS: the nearest of our books before one is added, a bookcase made in the app, and a shelf that was two put right.',
  );

  // ---- Loose ends -------------------------------------------------------------------------------------
  // What the catalog lists twice is two copies. An entry added in the app that looks like
  // one of ours is a possible double, unless an ISBN, a binding or an edition says otherwise.
  const alike = (a, b) => now('looksTheSame(' + JSON.stringify(a) + ', ' + JSON.stringify(b) + ')');
  const entry = (id, data) => ({ id, data });
  assert.equal(
    alike(entry('copy-a', { Title: 'the mazeruner' }), entry('x', { Title: 'The Maze Runner' })),
    true,
  );
  assert.equal(
    alike(
      entry('copy-a', { Title: 'Skyward', ISBN: '9780306406157' }),
      entry('x', { Title: 'Skyward', ISBN: '9781861972712' }),
    ),
    false,
  );
  assert.equal(
    alike(
      entry('copy-a', { Title: 'Skyward', Format: 'Hardcover' }),
      entry('x', { Title: 'Skyward', Format: 'Paperback' }),
    ),
    false,
  );
  assert.equal(
    alike(entry('copy-a', { Title: 'Skyward' }), entry('x', { Title: 'Starsight' })),
    false,
  );
  // One volume is never the next with a slip in it.
  assert.equal(
    alike(
      entry('copy-a', { Title: 'Haikyu!!, Vol. 1' }),
      entry('x', { Title: 'Haikyu!!, Vol. 2' }),
    ),
    false,
  );
  assert.equal(
    alike(
      entry('copy-a', { Title: 'Haikyu!! Volume 2' }),
      entry('x', { Title: 'Haikyu!!, Vol. 2' }),
    ),
    true,
  );
  now("put(['t2'], 'D04'); retime()");
  now("var twin = shelveNew({ Title: 'tome 2', ISBN: '9781861972712' }, 'Den', 'D02').id");
  now("var other = shelveNew({ Title: 'Tome 1', Format: 'Hardcover' }, 'Den', 'D02').id");
  assert.equal(
    now(
      "possibleDoubles(active()).map(([keep, extra]) => keep.id + '+' + (extra.id === twin)).join()",
    ),
    't2+true',
  );
  assert.equal(now("possibleDoubles(active(), [pairKey({ id: 't2' }, { id: twin })]).length"), 0);
  assert.equal(now('possibleDoubles(active().filter(r => !addedHere(r))).length'), 0);
  // Merging keeps the catalog's entry and its title, where the other was put, with its ISBN.
  assert.equal(
    now(
      "(p => [p.keep.id, p.data.Title, p.data['Shelf Code'], p.data.ISBN, p.data.Author].join('|'))(mergePlan(active().find(r => r.id === twin), active().find(r => r.id === 't2')))",
    ),
    't2|Tome 2|D02|9781861972712|A. Writer',
  );
  now("saveCubbyCheck('Den', 'D02', ['t3', 't4', twin, other])");
  now(
    "state.bookmarks = [{ id: twin + '|sam', copy: twin, reader: 'sam' }, { id: 't2|sam', copy: 't2', reader: 'sam' }]",
  );
  assert.equal(now("mergeDoubles(twin, 't2')"), true);
  assert.equal(
    now(
      "(r => [homeShelf(r), r.data.ISBN, r.data.Title].join('|'))(state.records.find(r => r.id === 't2'))",
    ),
    'Den · D02|9781861972712|Tome 2',
  );
  assert.equal(now('state.records.find(r => r.id === twin).deleted'), true);
  assert.equal(now('state.history.filter(h => h.id === twin).at(-1).action'), 'archive');
  assert.equal(
    now('JSON.stringify(state.bookmarks)'),
    '[{"id":"t2|sam","copy":"t2","reader":"sam"}]',
  );
  assert.equal(
    now(
      "lastCheck(state.history, 'Den · D02').present.includes('t2') && !lastCheck(state.history, 'Den · D02').present.includes(twin)",
    ),
    true,
  );
  assert.equal(now("mergeDoubles(twin, 't2') || mergeDoubles('t2', 't2')"), false);
  now('validateBackup(structuredClone(state))');
  // An entry added in the app is held to its details; the catalog's own only to a binding
  // a lookup could give.
  now(
    "var thin = shelveNew({ Title: 'The Three Edwards. --', ISBN: '9780306406157' }, 'Den', 'D04').id",
  );
  assert.equal(now('thinDetails(active().find(r => r.id === thin)).join()'), 'Title,Author,Format');
  assert.equal(now("thinDetails(active().find(r => r.id === 't1')).length"), 0);
  assert.equal(
    now(
      "JSON.stringify(detailsFrom(active().find(r => r.id === thin), { title: 'The three Edwards', author: 'Thomas B. Costain', binding: 'Mass Market Paperback' }))",
    ),
    '{"Title":"The Three Edwards","Author":"Thomas B. Costain","Format":"Paperback"}',
  );
  assert.equal(
    now('JSON.stringify(detailsFrom(active().find(r => r.id === thin), null))'),
    '{"Title":"The Three Edwards"}',
  );
  // Everything left, by kind: t8 was never found on its shelf, and D04 has a book put on it
  // since its check. D02 was checked after its new books came, so it is finished.
  now('var ends = looseEnds()');
  assert.equal(
    now("ends.unscanned.filter(r => r.data['Shelf Area'] === 'Den').map(r => r.id).join()"),
    't8',
  );
  assert.equal(
    now(
      "ends.unfinished.filter(s => s.area === 'Den').map(s => s.code + ':' + s.ids.length).join()",
    ),
    'D04:1',
  );
  assert.equal(
    now(
      "ends.thin.filter(r => r.data['Shelf Area'] === 'Den').map(r => r.id === thin || r.id === other).join()",
    ),
    'true,true',
  );
  assert.equal(now('ends.misplaced.filter(r => /^t\\d$/.test(r.id)).length'), 0);
  assert.equal(now('looseEndCount(ends) >= 5'), true);
  assert.match(now('looseEndLine(ends)'), /·/);
  assert.equal(
    now(
      "saveDetails(thin, { Title: 'The Three Edwards', Author: 'Thomas B. Costain', Format: 'Paperback' }) && thinDetails(active().find(r => r.id === thin)).length",
    ),
    0,
  );
  assert.equal(
    now(
      "markHere('t8') && looseEnds().unscanned.filter(r => r.data['Shelf Area'] === 'Den').length",
    ),
    0,
  );
  assert.equal(
    now(
      "finishShelf('Den', 'D04') && finishShelf('Den', 'D02') && looseEnds().unfinished.filter(s => s.area === 'Den').length",
    ),
    0,
  );
  console.log(
    'PASS: loose ends: possible doubles and what merging keeps, thin details and what a lookup adds, and what no scan has found.',
  );

  // ---- A release that knows itself, many changed at once, days from Steam, and an order ---------------
  // version.js carries the fingerprint of the app as it stands. If this fails, the app was
  // changed without being stamped: run `node stamp.cjs`.
  const stamp = require('./stamp.cjs');
  assert.equal(stamp.stampIn('.'), stamp.stampOf('.'), 'version.js is stale: run node stamp.cjs');
  assert.equal(
    now('versionFrom(' + JSON.stringify(script('version.js')) + ').id'),
    stamp.stampOf('.'),
  );
  assert.equal(now('runningVersion.id'), stamp.stampOf('.'));
  assert.equal(
    now(
      "[isNewer({ id: 'abcdef1' }, { id: 'abcdef1' }), isNewer({ id: 'abcdef2' }, { id: 'abcdef1' }), isNewer(null, { id: 'a' }), isNewer({ id: 'b' }, null)].join()",
    ),
    'false,true,false,false',
  );
  assert.equal(now("versionFrom('<html>Not found</html>')"), null);
  assert.match(
    now("versionWords({ id: 'abcdef123456', at: '2026-12-20T21:40Z' })"),
    /2026.* · abcdef1$/,
  );

  // Several games given one status, or one tick, in one change.
  now(`(() => {
    const x = structuredClone(state);
    x.collections = [...(x.collections || []), { ...templateSchema('games'), id: 'set-steam', name: 'Steam games' }];
    const game = (id, Title, more = {}) => x.records.push({ id, collectionId: 'set-steam', deleted: false, data: { Title, ...more } });
    game('item-raft', 'Raft', { genre: 'Survival', acquired: '2020-05-01' });
    game('item-sub', 'Subnautica', { genre: 'Survival' });
    game('item-sub2', 'Subnautica 2', { genre: 'Survival', acquired: '2026-06-01' });
    game('item-portal', 'Portal 2', { genre: 'Puzzle', acquired: '2012-01-15' });
    game('item-noita', 'Noita', { genre: 'Action' });
    commit(x);
  })()`);
  now(
    "var steamSet = catalogSchema('set-steam'), games = () => lendable().filter(r => r.collectionId === 'set-steam')",
  );
  assert.equal(
    now("setableCollection(games()).id + '|' + (setableCollection(active().slice(0, 2)) === null)"),
    'set-steam|true',
  );
  assert.equal(now('setableCollection([...games(), active()[0]])'), null);
  assert.equal(now("setMany(['item-raft', 'item-sub'], 'status', 'Playing')"), 2);
  assert.equal(now("setMany(['item-raft', 'item-sub', 'item-noita'], 'status', 'Playing')"), 1);
  assert.equal(
    now("setMany(['item-raft'], 'status', 'Asleep') + setMany(['item-raft'], 'notes', 'x')"),
    0,
  );
  assert.equal(now("setMany(['item-raft', 'item-portal'], 'achievements', true)"), 2);
  assert.equal(
    now("setMany(['item-raft'], 'achievements', false) + setMany(['item-raft'], 'status', '')"),
    2,
  );
  assert.equal(
    now("JSON.stringify(games().map(r => [r.data.status || '', r.data.achievements || false]))"),
    '[["",false],["Playing",false],["",false],["",true],["Playing",false]]',
  );
  assert.equal(
    now("state.history.filter(h => h.action === 'edit item' && h.id === 'item-raft').length"),
    4,
  );

  // A collection in order: by a choice as the collection lists it, by a day with the newest
  // first, by rating; what has nothing to go by comes last, and equals go by title.
  assert.equal(
    now('collectionSorts(steamSet).map(s => s[0]).join()'),
    ',genre,players,status,platform,acquired,steamId,rating',
  );
  const order = (key, rate = '') =>
    now("sortItems(games(), steamSet, '" + key + "'" + rate + ').map(r => r.data.Title).join()');
  assert.equal(order(''), 'Noita,Portal 2,Raft,Subnautica,Subnautica 2');
  assert.equal(order('genre'), 'Noita,Portal 2,Raft,Subnautica,Subnautica 2');
  assert.equal(order('status'), 'Noita,Subnautica,Portal 2,Raft,Subnautica 2');
  assert.equal(order('acquired'), 'Subnautica 2,Raft,Portal 2,Noita,Subnautica');
  assert.equal(
    order(
      'rating',
      ", r => ({ count: r.id === 'item-portal' ? 2 : r.id === 'item-raft' ? 1 : 0, average: r.id === 'item-portal' ? 5 : 3 })",
    ),
    'Portal 2,Raft,Noita,Subnautica,Subnautica 2',
  );

  // The licences page of Steam, pasted: a day, a name, and the column that says how it was
  // got. A free one has "Remove" before its name, and this year's are written without a year.
  now(
    'var pasted = ' +
      JSON.stringify(
        [
          'Licenses and product key activations',
          'Date\tItem\tAcquisition Method',
          'Dec 17\tWindrose\tSteam Store',
          '5 Mar, 2021\tRemove',
          'Subnautica Retail\tRetail',
          'Jun 2, 2026\tSubnautica 2\tSteam Store',
          '14 Jan, 2019\tSubnautica\tSteam Store',
          'Jan 15, 2012\tPortal 2®\tGift/Guest Pass',
          'Nov 3, 2020\t7 Days to Die\tSteam Store',
          'May 1, 2020\tRaft\tSteam Store',
        ].join('\n'),
      ),
  );
  assert.equal(
    now("JSON.stringify(parseSteamLicences(pasted, 2026).map(l => l.date + ' ' + l.name))"),
    JSON.stringify([
      '2026-12-17 Windrose',
      '2021-03-05 Subnautica Retail',
      '2026-06-02 Subnautica 2',
      '2019-01-14 Subnautica',
      '2012-01-15 Portal 2',
      '2020-11-03 7 Days to Die',
      '2020-05-01 Raft',
    ]),
  );
  assert.equal(
    now("parseSteamLicences('nothing of the kind').length + parseSteamLicences('').length"),
    0,
  );
  // A licence names a game by its very name, or with a shop's words after it; never the
  // next game of the series.
  assert.equal(
    now(
      "[licenceNames('Subnautica', 'Subnautica'), licenceNames('Subnautica Retail', 'Subnautica'), licenceNames('Subnautica 2', 'Subnautica'), licenceNames('Subnautica', 'Subnautica 2'), licenceNames('Portal 2 Soundtrack', 'Portal 2')].join()",
    ),
    '2,1,0,0,0',
  );
  now('var matched = matchLicences(parseSteamLicences(pasted, 2026), games())');
  // Each game gets its earliest day; what it already carries is told beside it.
  assert.equal(
    now('JSON.stringify(matched.fills.map(f => [f.title, f.date, f.has]))'),
    '[["Raft","2020-05-01","2020-05-01"],["Subnautica","2019-01-14",""],["Subnautica 2","2026-06-02","2026-06-01"],["Portal 2","2012-01-15","2012-01-15"]]',
  );
  assert.equal(now('matched.others.map(l => l.name).join()'), 'Windrose,7 Days to Die');
  // Only a game with no day is given one, unless the differing ones are asked for too.
  assert.equal(now('fillSteamDays(matched.fills)'), 1);
  assert.equal(
    now(
      "games().find(r => r.id === 'item-sub').data.acquired + games().find(r => r.id === 'item-sub2').data.acquired",
    ),
    '2019-01-142026-06-01',
  );
  assert.equal(now('fillSteamDays(matched.fills) + fillSteamDays(matched.fills, true)'), 1);
  assert.equal(now("games().find(r => r.id === 'item-sub2').data.acquired"), '2026-06-02');
  // A licence for a game not here yet is added as one, with its day and where it is.
  assert.equal(now('addSteamGames(steamSet, matched.others.slice(0, 1))'), 1);
  assert.equal(
    now(
      "(g => [g.id.startsWith('item-'), g.data.acquired, g.data.platform].join())(games().find(r => r.data.Title === 'Windrose'))",
    ),
    'true,2026-12-17,Steam',
  );
  assert.equal(
    now(
      "takesSteamDays(steamSet) + '' + takesSteamDays(catalogSchema('set-puzzles')) + takesSteamDays(null)",
    ),
    'truefalsefalse',
  );
  now('validateBackup(structuredClone(state))');
  console.log(
    'PASS: a release that knows its own stamp, one value for many at once, a collection in order, and days got from a pasted Steam page.',
  );

  // ---- What is new, something to play, and how far along a collection is --------------------------------
  // The notes a device has not seen: those of releases after the day it last looked.
  now(
    "var notes = [{ at: '2026-12-21', notes: ['c'] }, { at: '2026-12-19', notes: ['a'] }, { at: '2026-12-20', notes: ['b'] }]",
  );
  assert.equal(
    now("notesSince('2026-12-19', notes).map(n => n.at).join()"),
    '2026-12-21,2026-12-20',
  );
  assert.equal(
    now("notesSince('', notes).length + '' + notesSince('2026-12-21', notes).length"),
    '30',
  );
  // The app's own notes are in order, each with a day and something said.
  assert.equal(
    now(
      'releaseNotes.every((n, i) => /^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$/.test(n.at) && n.notes.length && (!i || releaseNotes[i - 1].at > n.at))',
    ),
    true,
  );
  // How many are at each stage, in the collection's own order, those with none set last.
  assert.equal(
    now(
      "stageField(steamSet).id + '|' + stageField(catalogSchema('set-movies')).id + '|' + stageField(catalogSchema('set-puzzles'))",
    ),
    'status|watchStatus|null',
  );
  assert.equal(now('JSON.stringify(stageCounts(steamSet, games()))'), '[["Playing",2],["",4]]');
  now(
    "setMany(['item-portal'], 'status', 'Finished'); setMany(['item-raft'], 'status', 'Not started')",
  );
  assert.equal(
    now('JSON.stringify(stageCounts(steamSet, games()))'),
    '[["Not started",1],["Playing",2],["Finished",1],["",2]]',
  );
  assert.equal(now("stageCounts(catalogSchema('set-puzzles'), []).length"), 0);
  // Who a game suits: alone needs a single-player game, together one for more than one.
  assert.equal(
    now(
      "[suitsPlayers('Single-player', 1), suitsPlayers('Single-player', 2), suitsPlayers('Co-op', 1), suitsPlayers('Single-player & co-op', 2), suitsPlayers('Multiplayer', 2), suitsPlayers('', 2), suitsPlayers('Co-op', 0)].join()",
    ),
    'true,false,false,true,true,true,true',
  );
  // Tonight: a favourite first, then what is being played, then what no one has played;
  // what is finished or set aside is not offered, and a genre or a number narrows it.
  now(`(() => {
    const x = structuredClone(state), set = (id, more) => Object.assign(x.records.find(r => r.id === id).data, more);
    set('item-raft', { players: 'Single-player & co-op', status: 'Playing' });
    set('item-sub', { players: 'Single-player', status: undefined });
    set('item-sub2', { players: 'Single-player & co-op', favourite: true });
    set('item-portal', { players: 'Single-player & co-op', status: 'Finished' });
    set('item-noita', { players: 'Single-player', status: 'Set aside' });
    commit(x);
  })()`);
  const picks = (want, seed = 'a') =>
    now(
      'gamePicks(games(), ' +
        JSON.stringify(want) +
        ", '" +
        seed +
        "', r => r.id === 'item-sub').map(p => p.record.data.Title + ':' + p.reason).join(' | ')",
    );
  assert.equal(
    picks({}),
    'Subnautica 2:A favourite | Raft:You are playing it | Windrose:Not played yet | Subnautica:Played before',
  );
  assert.equal(picks({ players: 1 }).split(' | ').length, 4);
  assert.equal(
    picks({ players: 2 }),
    'Subnautica 2:A favourite | Raft:You are playing it | Windrose:Not played yet',
  );
  assert.equal(picks({ genre: 'Puzzle' }), '');
  assert.equal(
    picks({ genre: 'Survival', players: 2 }),
    'Subnautica 2:A favourite | Raft:You are playing it',
  );
  // The same day deals the same; the order among equals changes with the seed.
  assert.equal(picks({}, 'a'), picks({}, 'a'));
  assert.equal(now("Object.keys(homePanelNames).includes('collections')"), true);
  console.log(
    'PASS: what is new since a device last looked, how far along a collection is, and three games for tonight.',
  );

  // ---- The quick pass, a series placed at once, the library's own year, and charts for every collection ----
  // A collection's pile is what has no stage yet, by title; an answer takes a thing off it.
  assert.equal(
    now('passItems(games(), steamSet).map(r => r.data.Title).join()'),
    'Subnautica,Subnautica 2,Windrose',
  );
  assert.equal(now("passItems(games(), steamSet, ['item-sub']).length"), 2);
  assert.equal(now("passItems(games(), catalogSchema('set-puzzles')).length"), 0);
  // Charts for a collection: every field with choices that is in use, its ticks, and the
  // years of its dates, the latest first.
  assert.equal(
    now(
      "(c => c.choices.map(x => x.field.id + ':' + x.rows.map(r => r.join('=')).join(',')).join(' | '))(collectionCharts(steamSet, games()))",
    ),
    'genre:Survival=3,Action=1,Puzzle=1 | players:Single-player & co-op=3,Single-player=2 | status:Finished=1,Playing=1,Set aside=1',
  );
  assert.equal(
    now(
      "(c => c.ticks.map(([f, n]) => f.id + '=' + n).join() + ' | ' + c.years.map(y => y.field.id + ':' + y.rows.map(r => r.join('=')).join(',')).join())(collectionCharts(steamSet, games()))",
    ),
    'achievements=1,favourite=1 | acquired:2026=2,2020=1,2019=1,2012=1',
  );
  assert.equal(now("collectionCharts(catalogSchema('set-puzzles'), []).choices.length"), 0);
  assert.equal(now('itemAddedDays(state.history, games()).length'), 1);

  // An answer gives a thing its stage, and a star with it; one the collection does not
  // list is not saved. What comes back is the change, to be taken back.
  now("var passed = passSetItem('item-sub', 'Endless', true)");
  assert.equal(
    now("(r => r.data.status + '|' + r.data.favourite)(games().find(r => r.id === 'item-sub'))"),
    'Endless|true',
  );
  assert.equal(now('passItems(games(), steamSet).length'), 2);
  assert.equal(now("passSetItem('item-sub2', 'Asleep')"), null);
  assert.equal(now('passed.after === state && passed.before !== state'), true);

  // Books, on a fresh copy of the invented catalog.
  const sorting = withCatalog();
  sorting.load(...everyPage);
  const go = sorting.run;
  const short = (ids) => ids.replaceAll('source-row-', '').replace(/acquisition-[\w-]+/, 'new');
  const pile = (extra = '') =>
    short(go("passBooks(active(), 'Ann', shelfWalk()" + extra + ').map(r => r.id).join()'));
  // In the order the books stand, shelf by shelf; then those with no shelf, a series
  // together and in the order of its volumes.
  assert.equal(pile(), 'new,2,3,10,12,6,8,7,9,4,11');
  assert.equal(pile(", ['source-row-3', 'source-row-6']"), 'new,2,10,12,8,7,9,4,11');
  assert.equal(
    short(
      go(
        "(p => passSeries(p, p.find(r => r.id === 'source-row-6')).map(r => r.id).join())(passBooks(active(), 'Ann', shelfWalk()))",
      ),
    ),
    '8,7',
  );
  assert.equal(go("passSeries(active(), active().find(r => r.id === 'source-row-2')).length"), 0);
  // Read this year counts in this year; read before counts in no year at all.
  const thisYear = String(new Date().getFullYear());
  go("var read = passMark(['source-row-6', 'source-row-8'], 'Ann', 'year')");
  assert.equal(
    go("JSON.stringify(state.records.find(r => r.id === 'source-row-6').readers)"),
    JSON.stringify([{ name: 'Ann', status: 'Finished', note: '', finished: thisYear }]),
  );
  assert.equal(go('booksFinishedIn(state.history, lendable(), ' + thisYear + ", 'Ann').length"), 2);
  go("var before = passMark(['source-row-2'], 'Ann', 'before')");
  assert.equal(
    go("JSON.stringify(state.records.find(r => r.id === 'source-row-2').readers)"),
    JSON.stringify([{ name: 'Ann', status: 'Finished', note: '' }]),
  );
  assert.equal(go("finishes(state.history, lendable()).filter(f => f.key === 'ann').length"), 2);
  assert.equal(go("finishedWhen('source-row-2', 'Ann')"), null);
  assert.equal(go('JSON.stringify(state.history.at(-1))').includes('"action":"read before"'), true);
  assert.equal(
    go("describeChange(state.history.at(-1), 'The Lighthouse Almanac').text"),
    'Ann had read The Lighthouse Almanac before',
  );
  assert.equal(go('entryReaders(state.history.at(-1)).join()'), 'ann');
  go(
    "passMark(['source-row-3'], 'Ann', 'Reading'); passMark(['source-row-10'], 'Ann', 'Want to read')",
  );
  assert.equal(pile(), 'new,12,7,9,4,11');
  // What is saved is a library every device accepts; another reader's pile is untouched.
  assert.equal(go('validateBackup(structuredClone(state)).records.length > 0'), true);
  assert.equal(
    short(go("passBooks(active(), 'Ben', shelfWalk()).map(r => r.id).join()")).split(',').length,
    11,
  );
  assert.equal(
    go("passMark(['source-row-12'], 'Ann', 'Asleep') || passMark(['source-row-12'], '', 'year')"),
    null,
  );
  // An answer already given is not saved twice, and the latest can be taken back.
  assert.equal(go("passMark(['source-row-2'], 'Ann', 'before')"), null);
  go('undoLast(state.undoNothing)');
  go("var last = passMark(['source-row-12'], 'Ann', 'year'); undoLast(last)");
  assert.equal(pile(), 'new,12,7,9,4,11');

  // A series waiting for a shelf is one row, in the order of its volumes.
  assert.equal(
    short(
      go(
        "unshelvedSeries(looseEnds().misplaced).map(g => g.series + ':' + g.copies.map(r => r.id).join('+')).join()",
      ),
    ),
    'Starfall:6+8+7',
  );
  assert.equal(
    go(
      "(c => [volumeSpan(c), volumeSpan(c.slice(0, 2)), volumeSpan(c.slice(0, 1)), volumeSpan([])].join('|'))(unshelvedSeries(looseEnds().misplaced)[0].copies)",
    ),
    '|volumes 1 to 7|volume 1|',
  );
  // It is offered the bookcase with the fewest books, or the one that holds some of it.
  go('var cases = shelfAreas(active()).filter(a => !noBookcase.includes(a))');
  assert.equal(go("seriesBookcase(active(), 'Starfall', cases)"), 'Garage');
  go("var placed = placeTogether(['source-row-6', 'source-row-8'], 'Pretty Side', 'P03')");
  assert.equal(go('placed.moved'), 2);
  assert.equal(
    go("active().filter(r => r.data['Shelf Code'] === 'P03').map(r => r.data.Title).join()"),
    'Starfall, Vol. 1,Starfall, Vol. 7',
  );
  assert.equal(
    go("state.history.slice(-2).map(h => h.action + ':' + h.after).join()"),
    'move shelf:Pretty Side · P03,move shelf:Pretty Side · P03',
  );
  assert.equal(go("seriesBookcase(active(), 'Starfall', cases)"), 'Pretty Side');
  // One left is no longer a series of its own; putting books where they are moves nothing.
  assert.equal(go('unshelvedSeries(looseEnds().misplaced).length'), 0);
  assert.equal(go("placeTogether(['source-row-6'], 'Pretty Side', 'P03')"), null);
  go('undoLast(placed)');
  assert.equal(go('unshelvedSeries(looseEnds().misplaced)[0].copies.length'), 3);

  // The library's own year, from its history: what was shelved, checked and added, on how
  // many days, and the day most was done. Another year's work and an undo are left out.
  go(`var told = [
    { id: 'a', action: 'move shelf', at: '2026-03-01T12:00:00' },
    { id: 'a', action: 'move shelf', at: '2026-03-01T13:00:00' },
    { id: 'b', action: 'move shelf', at: '2026-03-02T12:00:00' },
    { action: 'shelf check', location: 'Garage · G01', at: '2026-03-01T14:00:00' },
    { action: 'shelf check', location: 'Garage · G01', at: '2026-04-09T14:00:00' },
    { id: 'c', action: 'add', at: '2026-04-09T15:00:00' },
    { id: 'g', action: 'add item', at: '2026-04-09T15:00:00' },
    { id: 'h', action: 'add item', at: '2026-04-09T15:00:00' },
    { id: 'c', action: 'archive', at: '2026-04-09T16:00:00' },
    { action: 'undo', at: '2026-04-09T17:00:00' },
    { id: 'z', action: 'move shelf', at: '2025-03-01T12:00:00' },
    { id: 'y', action: 'move shelf', at: 'never' },
    null,
  ], things = [{ id: 'g', collectionId: 'set-games' }, { id: 'h', collectionId: 'set-games' }, { id: 'c' }]`);
  assert.equal(
    go(
      "(y => [y.changes, y.shelved, y.moves, y.shelves, y.checks, y.books, y.items.map(i => i.join(':')).join(), y.archived, y.days, y.busiest.day, y.busiest.count].join('|'))(libraryYear(told, things, 2026))",
    ),
    '9|2|3|1|2|1|set-games:2|1|3|2026-04-09|5',
  );
  assert.equal(
    go("libraryYear(told, things, 2026).months.filter(([, n]) => n).map(m => m.join('=')).join()"),
    '2026-03=4,2026-04=5',
  );
  assert.equal(go('libraryYear(told, things, 2024).busiest'), null);
  assert.equal(
    go(
      'libraryBuilt(libraryYear(told, things, 2026)) + "|" + libraryBuilt(libraryYear([...told, ...Array.from({ length: 6 }, (_, i) => ({ id: "m" + i, action: "move shelf", at: "2026-05-01T10:00:00" }))], things, 2026))',
    ),
    'false|true',
  );
  assert.equal(
    go('libraryLine(libraryYear(told, things, 2026), 2026)'),
    'In 2026 the library itself took shape: 2 copies put on a shelf, 1 shelf checked, 3 things added, over 3 days.',
  );
  assert.equal(go('libraryLine(libraryYear(told, things, 2024), 2024)'), '');
  // Its title card shows what came in or was shelved that year, each thing once.
  assert.equal(
    go(
      "libraryCovers([...told, { id: 'g', action: 'move shelf', at: '2026-06-01T10:00:00' }], things, 2026).map(r => r.id).join()",
    ),
    'g,c,h',
  );
  // The page has what these are drawn in.
  for (const id of ['pass-dialog', 'series-place', 'insight-set', 'review-pass', 'pass-books'])
    assert.match(script('index.html'), new RegExp('id="' + id + '"'), id);
  console.log(
    'PASS: a pile sorted one press at a time, a series placed at once, the year the library was built, and charts for every collection.',
  );

  // ---- The history in its own monthly files, and a history cleared for a fresh start ----------------
  {
    const store = withCatalog();
    store.load(...everyPage);
    const hs = store.run;
    // An entry is filed under the month it says, or with the undated.
    assert.equal(
      hs(
        "[{ at: '2026-12-22T09:00:00.000Z' }, { at: '2026-03-01T12:00:00' }, { at: 'never' }, { at: '2026-13-01' }, {}, null].map(historyMonth).join()",
      ),
      '2026-12,2026-03,undated,undated,undated,undated',
    );
    // A month's first file, its later ones, and the order they are read in.
    assert.equal(
      hs(
        "[historyFileName('2026-12'), historyFileName('2026-12', 2), historyFileName('undated', 3)].join()",
      ),
      '2026-12.json,2026-12.2.json,undated.3.json',
    );
    assert.equal(
      hs(
        "['2026-12.json', '2026-12.2.json', 'undated.json', '2026-12.1.json', '2026-00.json', 'notes.txt', 'README.md', '2026-12.json.bak'].map(n => { const p = historyFilePlace(n); return p ? p.month + '/' + p.part : 'no'; }).join()",
      ),
      '2026-12/1,2026-12/2,undated/1,no,no,no,no,no',
    );
    assert.equal(
      hs(
        "['undated.json', '2026-12.10.json', '2027-01.json', '2026-12.2.json', '2026-12.json', '2026-03.json'].sort(historyFileOrder).join()",
      ),
      '2026-03.json,2026-12.json,2026-12.2.json,2026-12.10.json,2027-01.json,undated.json',
    );
    // A file is written an entry to a line and read back the same; anything else is refused.
    hs(
      "var hA = { id: 'a', action: 'move shelf', at: '2026-11-30T10:00:00.000Z' }, hB = { id: 'b', action: 'edit', at: '2026-12-01T10:00:00.000Z' }, hC = { action: 'shelf check', at: '2026-12-02T10:00:00.000Z', location: 'Garage · G01', present: [], loaned: [], missing: [] }, hD = { id: 'd', action: 'add', at: '2026-12-03T10:00:00.000Z' }, hE = { id: 'e', action: 'undo' }",
    );
    assert.equal(
      hs('historyFileText([hA, hB])'),
      '[\n' +
        '{"id":"a","action":"move shelf","at":"2026-11-30T10:00:00.000Z"},\n' +
        '{"id":"b","action":"edit","at":"2026-12-01T10:00:00.000Z"}\n' +
        ']\n',
    );
    assert.equal(hs('historyFileText([])'), '[]\n');
    assert.equal(
      hs(
        "JSON.stringify(historyFileEntries(historyFileText([hA, hB, hC]), 'x.json')) === JSON.stringify([hA, hB, hC])",
      ),
      true,
    );
    for (const bad of ['{}', '[1]', '[[]]', '[null]', 'not json', '"text"'])
      assert.throws(
        () => hs('historyFileEntries(' + JSON.stringify(bad) + ", '2026-12.json')"),
        /2026-12\.json in the repository is not in the expected format/,
      );
    const ids = (code) => hs('(' + code + ").map(h => h.id || h.action).join('')");
    assert.equal(ids("joinHistory([['x', [hA, hB]], ['y', [hB, hD]], ['z', []]])"), 'abd');
    // A device's history meeting the shared one. On a first meeting, both are kept.
    assert.equal(ids('mergeHistory([], [hA, hB], [hB, hD])'), 'bda');
    // What has gone from the shared history since this device saw it there goes here too,
    // and what is new on this device stays: a cleared history stays cleared.
    assert.equal(ids('mergeHistory([hA, hB, hC], [hA, hB, hC, hD], [hC])'), 'shelf checkd');
    assert.equal(ids('mergeHistory([hA, hB], [hA, hB], [])'), '');
    // What this device has taken back is taken out of the shared history.
    assert.equal(ids('mergeHistory([hA, hB], [hA], [hA, hB])'), 'a');
    // Both at once: another device added an entry, this one took one back and added one.
    assert.equal(ids('mergeHistory([hA, hB], [hA, hD], [hA, hB, hE])'), 'aed');
    // Nothing changed anywhere.
    assert.equal(ids('mergeHistory([hA, hB], [hA, hB], [hA, hB])'), 'ab');
    // The files a history goes in: a file a month, the undated last, each entry once.
    const plan = (code) =>
      hs(
        '(' +
          code +
          ").map(([name, list]) => name + ':' + list.map(h => h.id || h.action).join('')).join(' | ')",
      );
    assert.equal(
      plan('planHistoryFiles([hE, hD, hA, hB, hC, hA])'),
      '2026-11.json:a | 2026-12.json:dbshelf check | undated.json:e',
    );
    // An entry stays in the file it is in, even one that would be filed elsewhere today,
    // and a new one goes at the end of its month's latest file.
    assert.equal(
      plan(
        "planHistoryFiles([hA, hB, hC, hD], [['2026-12.json', [hC, hA]], ['2026-12.2.json', [hB]]])",
      ),
      '2026-12.json:shelf checka | 2026-12.2.json:bd',
    );
    // A month that outgrows one file starts another, and then another.
    assert.equal(
      plan('planHistoryFiles([hB, hC, hD], [], 120)'),
      '2026-12.json:b | 2026-12.2.json:shelf check | 2026-12.3.json:d',
    );
    assert.equal(
      plan("planHistoryFiles([hB, hD], [['2026-12.json', [hB]]], 60)"),
      '2026-12.json:b | 2026-12.2.json:d',
    );
    // What was cleared leaves its file empty; the file stays, to be written so.
    assert.equal(
      plan("planHistoryFiles([hD], [['2026-11.json', [hA]], ['2026-12.json', [hB, hD]]])"),
      '2026-11.json: | 2026-12.json:d',
    );
    assert.equal(ids('joinHistory(planHistoryFiles([hE, hD, hA, hB, hC]))'), 'adbshelf checke');
    // The shared file holds everything but the history, in the present layout, and a
    // library is put back together from the two.
    hs(
      "var whole = { wishes: [], version: 1, catalogRevision: '2030-01-15', records: [], history: [hA, hB] }",
    );
    assert.equal(
      hs('JSON.stringify(sharedMain(whole))'),
      '{"wishes":[],"version":5,"catalogRevision":"2030-01-15","records":[]}',
    );
    assert.equal(
      hs('JSON.stringify(sharedWhole(sharedMain(whole), whole.history)) === JSON.stringify(whole)'),
      true,
    );
    assert.equal(
      hs(
        'sharedOwnHistory(whole).length + sharedOwnHistory(sharedMain(whole)).length + sharedOwnHistory(null).length',
      ),
      2,
    );
    assert.equal(hs('validateBackup(sharedWhole(sharedMain(whole), [])).version'), 1);
    // The layouts before this one are read too: the history inside the file, or beside it.
    assert.equal(
      hs(
        '[1, 2, 3, 4, 5].map(v => sharedWhole({ ...sharedMain(whole), version: v }, whole.history).history.length).join()',
      ),
      '2,2,2,2,2',
    );
    // A file this app cannot read is refused, and one from a newer app says to update.
    assert.throws(
      () => hs('sharedWhole({ ...whole, version: 6 }, [])'),
      /newer version of this app/,
    );
    assert.throws(
      () => hs('sharedWhole({ ...whole, version: 0 }, [])'),
      /not in the expected format/,
    );
    assert.throws(() => hs('sharedWhole([], [])'), /not in the expected format/);
    assert.throws(() => hs('sharedWhole(null, [])'), /not in the expected format/);
    // An app from before the change reads only the older layout: it refuses the shared file
    // as it is written now, and so never writes over it.
    assert.throws(
      () => hs('validateBackup(sharedMain(whole))'),
      /Expected a version 1 library backup/,
    );

    // A fresh start. A library with a year of history of every kind:
    const dayNow = hs('localDay()'),
      yearNow = Number(dayNow.slice(0, 4));
    hs(`(() => {
    const x = structuredClone(state), at = (day, time = '12:00:00') => '2026-' + day + 'T' + time;
    x.records.push({ id: 'copy-new', data: { Title: 'New Arrival', 'Shelf Area': 'Garage', 'Shelf Code': 'G02' }, deleted: false });
    x.records.push({ id: 'copy-gone', data: { Title: 'Gone Again' }, deleted: true });
    x.history.push(
      { id: 'copy-new', action: 'add', at: at('03-01') },
      { id: 'copy-gone', action: 'add', at: at('03-01', '12:30:00') },
      { id: 'copy-nowhere', action: 'add', at: at('03-01', '12:40:00') },
      { id: 'copy-gone', action: 'archive', at: at('03-02') },
      { action: 'create reader', reader: 'Ann', at: at('03-02', '13:00:00') },
      { id: 'source-row-4', action: 'move shelf', at: at('03-03'), before: 'G01', after: 'Garage · G02' },
      { id: 'source-row-4', action: 'move shelf', at: at('03-03', '12:05:00'), before: 'Garage · G02', after: 'Garage · G03' },
      { action: 'shelf check', at: at('03-03', '13:00:00'), location: 'Garage · G02', present: ['source-row-3'], loaned: [], missing: [] },
      { action: 'shelf check', at: at('03-04'), location: 'Garage · G02', present: ['source-row-3', 'copy-new'], loaned: [], missing: [] },
      { action: 'shelf check', at: at('03-04', '12:10:00'), location: 'Pretty Side · P02', present: ['source-row-2'], loaned: [], missing: [] },
      { id: 'source-row-3', action: 'lend', at: at('04-01'), after: { borrower: 'Sam', date: '2026-04-01' } },
      { id: 'source-row-3', action: 'return', at: at('04-20'), before: { borrower: 'Sam', date: '2026-04-01' } },
      { id: 'source-row-2', action: 'edit', at: at('05-01'), before: {}, after: {} },
      { action: 'undo', at: at('05-01', '12:01:00'), label: 'an edit' },
      { action: 'something new', at: at('05-02') },
      { id: 'source-row-9', action: 'move shelf', at: '2025-11-11T10:00:00', before: '', after: 'Garage · G02' },
      { id: 'source-row-9', action: 'edit', at: 'no day at all' },
    );
    commit(x);
  })()`);
    // Ann finishes a book today: only the history says when.
    assert.equal(hs("markFinished(['source-row-6'], 'Ann')"), 1);
    hs(
      "var was = structuredClone(state), fresh = freshStart(state.records, state.history, '2026-12-22T20:00:00.000Z')",
    );
    const kinds = (list) =>
      hs(
        'Object.entries(' +
          list +
          ".reduce((n, h) => ({ ...n, [h.action]: (n[h.action] || 0) + 1 }), {})).map(e => e.join('=')).sort().join()",
      );
    // What only ever read as a line of the diary has gone. What the app still goes by is
    // there as it was: the latest check of each place, the reader, the loan, the arrival of
    // each copy the library still has (an archived one can come back), and a kind of entry
    // this app does not know. The arrival of a copy that is nowhere any more has gone.
    assert.equal(
      kinds('fresh.history'),
      'add=2,create reader=1,history summary=' +
        (yearNow === 2026 ? 2 : 3) +
        ',lend=1,return=1,shelf check=2,something new=1',
    );
    assert.equal(
      hs("fresh.history.filter(h => h.action === 'add').map(h => h.id).join()"),
      'copy-new,copy-gone',
    );
    assert.equal(hs('fresh.cleared + fresh.kept === was.history.length'), true);
    assert.equal(hs('fresh.kept'), 8);
    // Every place's latest check is the same one as before.
    for (const place of ['Garage · G02', 'Pretty Side · P02', 'Garage · G01'])
      assert.equal(
        hs(
          "JSON.stringify(lastCheck(fresh.history, '" +
            place +
            "')) === JSON.stringify(lastCheck(was.history, '" +
            place +
            "'))",
        ),
        true,
        place,
      );
    assert.equal(hs("lastCheck(fresh.history, 'Garage · G02').present.length"), 2);
    // The day Ann finished her book is on her own entry now, and counts as before.
    assert.equal(hs('fresh.dated'), 1);
    assert.equal(
      hs("JSON.stringify(fresh.records.find(r => r.id === 'source-row-6').readers)"),
      JSON.stringify([{ name: 'Ann', status: 'Finished', note: '', finished: dayNow }]),
    );
    assert.equal(
      hs("state.records.find(r => r.id === 'source-row-6').readers[0].finished"),
      undefined,
    );
    const told = (h, r) =>
      hs(
        'JSON.stringify(finishes(' +
          h +
          ', ' +
          r +
          ').map(f => [f.record.id, f.key, f.day, f.exact]))',
      );
    assert.equal(told('fresh.history', 'fresh.records'), told('was.history', 'was.records'));
    assert.equal(
      told('fresh.history', 'fresh.records'),
      JSON.stringify([['source-row-6', 'ann', dayNow, true]]),
    );
    // A year reads the same after the clearing as before it, to the last number.
    for (const year of [2025, 2026, yearNow, 2024])
      assert.equal(
        hs('JSON.stringify(libraryYear(fresh.history, fresh.records, ' + year + '))'),
        hs('JSON.stringify(libraryYear(was.history, was.records, ' + year + '))'),
        'the library in ' + year,
      );
    assert.equal(
      hs(
        '(y => [y.changes, y.shelved, y.moves, y.shelves, y.checks, y.books, y.archived, y.days].join())(libraryYear(fresh.history, fresh.records, 2026))',
      )
        .split(',')
        .slice(1, 7)
        .join(),
      '1,2,2,3,3,1',
    );
    // What was cleared from a year is one entry, which says how much it stands for.
    assert.equal(
      hs(
        "JSON.stringify(fresh.history.find(h => h.action === 'history summary' && h.year === 2025))",
      ),
      JSON.stringify({
        action: 'history summary',
        at: '2026-12-22T20:00:00.000Z',
        year: 2025,
        entries: 1,
        days: [['2025-11-11', 1]],
        moves: 1,
        shelved: ['source-row-9'],
        checks: 0,
        shelves: [],
        books: 0,
        items: [],
        archived: 0,
      }),
    );
    assert.equal(
      hs(
        "describeChange(fresh.history.find(h => h.action === 'history summary' && h.year === 2025)).text",
      ),
      'Earlier history was cleared: 1 entries from 2025, kept as numbers in the Year in review',
    );
    // The loan still counts in its year, and the readers and the arrivals are as they were.
    assert.equal(
      hs(
        "JSON.stringify(loanSpans(fresh.history, '2026-12-22')) === JSON.stringify(loanSpans(was.history, '2026-12-22'))",
      ),
      true,
    );
    hs('var keepState = state');
    hs('commit({ ...state, records: fresh.records, history: fresh.history })');
    assert.equal(hs('knownReaders().join()'), 'Ann');
    assert.equal(hs("addedDates().get('copy-new')"), '2026-03-01');
    assert.equal(
      hs('validateBackup(structuredClone(state)).history.length'),
      hs('fresh.history.length'),
    );
    // Clearing again clears nothing more.
    assert.equal(
      hs(
        "(again => again.cleared + '|' + again.dated + '|' + (JSON.stringify(again.history) === JSON.stringify(fresh.history)))(freshStart(state.records, state.history, '2027-01-01T00:00:00.000Z'))",
      ),
      '0|0|true',
    );
    // Another device still holds the old history, and one entry the shared one never saw.
    // When it meets the cleared history, only that entry and the cleared history are left.
    assert.equal(
      hs(
        "(merged => merged.length === fresh.history.length + 1 && merged.at(-1).action === 'family note')(mergeHistory(was.history, [...was.history, { action: 'family note', at: '2026-12-22T21:00:00.000Z' }], fresh.history))",
      ),
      true,
    );
    // And the cleared history goes into its files: the months that still have something.
    assert.equal(
      hs("planHistoryFiles(fresh.history).map(([name, list]) => name + ':' + list.length).join()"),
      '2026-03.json:5,2026-04.json:2,2026-05.json:1,2026-12.json:' + (yearNow === 2026 ? 2 : 3),
    );
    // The page loads the store before the sync that uses it.
    assert.match(
      script('index.html'),
      /href="history-store\.js" \/>\s*<link rel="preload" as="script" href="family-sync\.js"/,
    );
    console.log(
      'PASS: the history in a file for each month, what a device keeps when it meets a cleared one, and a fresh start that loses no fact.',
    );
  }

  // ---- The parent code: a device that is a parent's, and what a kid's device may save ---------------
  {
    const guarded = withCatalog();
    guarded.load(...everyPage);
    const go = guarded.run;
    // What the app would say is kept, to be looked at.
    go('var said = []; var toast = (message) => said.push(message)');
    // A code is six digits, and nothing else.
    assert.equal(
      go(
        "['246810', '000000', '24681', '2468100', 'abcdef', '', ' 246810', '24 810', null].map(validCode).join()",
      ),
      'true,true,false,false,false,false,false,false,false',
    );
    // What is kept of a code is the code scrambled: never the code, and never the same twice.
    go('var lockA, lockB');
    await go("makeLock('246810', 100000).then((lock) => (lockA = lock))");
    await go("makeLock('246810', 100000).then((lock) => (lockB = lock))");
    assert.equal(go('Object.keys(lockA).join()'), 'id,key,salt,hash,rounds,at');
    assert.equal(go("JSON.stringify(lockA).includes('246810')"), false);
    assert.equal(
      go('lockA.salt !== lockB.salt && lockA.hash !== lockB.hash && lockA.key !== lockB.key'),
      true,
    );
    assert.equal(await go("opensLock(lockA, '246810')"), true);
    assert.equal(await go("opensLock(lockB, '246810')"), true);
    assert.equal(await go("opensLock(lockA, '246811')"), false);
    assert.equal(await go("opensLock(lockA, '24681')"), false);
    assert.equal(await go("opensLock(null, '246810')"), false);
    await assert.rejects(go("makeLock('12345')"), /six digits/);
    // The library takes one such lock and nothing that is not one.
    assert.equal(
      go('validateLocks(undefined) || validateLocks([]) || validateLocks([lockA])'),
      undefined,
    );
    for (const bad of [
      '[lockA, lockB]',
      "[{ ...lockA, id: 'child' }]",
      '[{ ...lockA, rounds: 1000 }]',
      "[{ ...lockA, hash: 'short' }]",
      "[{ ...lockA, salt: '' }]",
      "[{ ...lockA, key: '' }]",
      '[{ ...lockA, at: 5 }]',
      '[null]',
      '{}',
    ])
      assert.throws(() => go('validateLocks(' + bad + ')'), /Invalid parent code/, bad);
    assert.throws(
      () => go("validateBackup({ ...structuredClone(state), locks: [{ id: 'parent' }] })"),
      /Invalid parent code/,
    );
    assert.equal(go("sharedParts.includes('locks') && waitingParts.locks"), 'The parent code');

    // With no code every device may change the library. Setting one makes this device a
    // parent's, and a device that has not had the code entered a kid's.
    assert.equal(go('deviceIsParent()'), true);
    assert.equal(await go("setParentCode('12345')"), 'Choose six digits.');
    assert.equal(await go("setParentCode('246810', '246811')"), 'The two do not match.');
    assert.equal(await go("setParentCode('246810', '246810')"), '');
    assert.equal(
      go(
        "state.locks.length + '|' + (devicePref('parentOf') === parentLock().key) + '|' + deviceIsParent()",
      ),
      '1|true|true',
    );
    assert.equal(go('validateBackup(structuredClone(state)).locks.length'), 1);
    go('makeKidDevice()');
    assert.equal(go('deviceIsParent()'), false);

    // What a kid's device may save. Ann's device may change Ann's own entry on any copy.
    go("deviceVault.prefs.reader = 'Ann'");
    const refuses = (change, reader) =>
      go(
        '(() => { const x = structuredClone(state); ' +
          change +
          '; return kidRefuses(state, x' +
          (reader === undefined ? '' : ', ' + JSON.stringify(reader)) +
          '); })()',
      );
    const copy = "x.records.find(r => r.id === 'source-row-6')";
    assert.equal(refuses(copy + ".readers = [{ name: 'Ann', status: 'Reading', note: '' }]"), '');
    assert.equal(
      refuses(
        copy +
          ".readers = [{ name: 'ann', status: 'Finished', note: 'Loved it', rating: 5 }]; x.history.push({ id: 'source-row-6', action: 'reader note', at: 'now' })",
      ),
      '',
    );
    assert.equal(
      refuses(copy + ".readers = [{ name: 'Ben', status: 'Reading', note: '' }]"),
      'Changing another reader’s reading',
    );
    // A device that is nobody's may keep any reader's reading.
    assert.equal(
      refuses(copy + ".readers = [{ name: 'Ben', status: 'Reading', note: '' }]", ''),
      '',
    );
    // The library itself is a parent's to change.
    assert.equal(refuses(copy + ".data.Title = 'Another title'"), 'Changing the details');
    assert.equal(refuses(copy + ".data['Shelf Code'] = 'P03'"), 'Moving something');
    assert.equal(
      refuses(copy + ".loan = { borrower: 'Sam', date: '2026-12-22' }"),
      'Lending and returning',
    );
    assert.equal(refuses(copy + '.deleted = true'), 'Archiving');
    assert.equal(
      refuses("x.records.push({ id: 'copy-new', data: { Title: 'New' }, deleted: false })"),
      'Adding to the library',
    );
    assert.equal(refuses('x.records.pop()'), 'Taking something out of the library');
    // Wishes: anyone may add one, and change or take back the ones they asked for.
    go(
      "commit({ ...state, wishes: [{ id: 'w1', title: 'Hers', author: '', edition: '', reason: '', wanter: 'Ann' }, { id: 'w2', title: 'His', author: '', edition: '', reason: '', wanter: 'Ben' }, { id: 'w3', title: 'Anyone’s', author: '', edition: '', reason: '' }] }, undefined, undefined, true)",
    );
    assert.equal(
      refuses(
        "x.wishes.push({ id: 'w4', title: 'One more', author: '', edition: '', reason: '' })",
      ),
      '',
    );
    assert.equal(refuses("x.wishes[0].reason = 'For the trip'"), '');
    assert.equal(refuses('x.wishes.shift()'), '');
    assert.equal(refuses("x.wishes[1].reason = 'No'"), 'Changing someone else’s wish');
    assert.equal(refuses('x.wishes.splice(1, 1)'), 'Taking a wish off the list');
    assert.equal(refuses('x.wishes.pop()'), 'Taking a wish off the list');
    assert.equal(
      refuses("x.wishes[0].reason = 'For the trip'", ''),
      'Changing someone else’s wish',
    );
    // Bookmarks, goals and looks: a reader's own, and the family's bookmarks.
    assert.equal(
      refuses(
        "x.bookmarks = [{ id: 'source-row-6|ann', copy: 'source-row-6', reader: 'ann' }, { id: 'source-row-6|', copy: 'source-row-6', reader: '' }]",
      ),
      '',
    );
    assert.equal(
      refuses("x.bookmarks = [{ id: 'source-row-6|ben', copy: 'source-row-6', reader: 'ben' }]"),
      'Changing another reader’s bookmarks',
    );
    assert.equal(
      refuses("x.goals = [{ id: 'ann|2026', reader: 'ann', year: 2026, target: 12 }]"),
      '',
    );
    assert.equal(
      refuses("x.goals = [{ id: 'ben|2026', reader: 'ben', year: 2026, target: 12 }]"),
      'Changing another reader’s goal',
    );
    assert.equal(
      refuses("x.goals = [{ id: 'ann|2026', reader: 'ann', year: 2026, target: 12 }]", ''),
      'Changing another reader’s goal',
    );
    assert.equal(refuses("x.profiles = [{ id: 'reader:ann', reader: 'ann', face: 'A' }]"), '');
    assert.equal(
      refuses("x.profiles = [{ id: 'reader:ben', reader: 'ben', face: 'B' }]"),
      'Changing another reader’s look',
    );
    assert.equal(refuses("x.profiles = [{ id: 'reader:', reader: '' }]", ''), '');
    assert.equal(
      refuses("x.profiles = [{ id: 'reader:', reader: '' }]"),
      'Changing another reader’s look',
    );
    // What the whole family shares is not a kid's device's to change, the code least of all.
    for (const [change, words] of [
      ["x.collections = [{ id: 'set-x' }]", 'Changing a collection'],
      ["x.shelves = [{ id: 's1' }]", 'Changing the saved shelves'],
      ["x.lists = [{ id: 'l1', name: 'Summer' }]", 'Changing the family’s lists'],
      ["x.listItems = [{ id: 'l1|source-row-6' }]", 'Changing the family’s lists'],
      ["x.layouts = [{ id: 'layout:Garage' }]", 'Changing a bookcase'],
      ['delete x.locks', 'Changing the parent code'],
      ["x.locks = [{ ...x.locks[0], hash: 'other' }]", 'Changing the parent code'],
    ])
      assert.equal(refuses(change), words, change);
    // The history grows only by what goes with the above.
    assert.equal(
      refuses(
        "x.history.push({ action: 'family activity', at: 'now' }, { action: 'reader pick', at: 'now' }, { action: 'undo', at: 'now' }, { action: 'read before', at: 'now' })",
      ),
      '',
    );
    assert.equal(
      refuses(
        "x.history.push({ action: 'shelf check', at: 'now', location: 'Garage · G02', present: [], loaned: [], missing: [] })",
      ),
      'Checking a shelf',
    );
    assert.equal(
      refuses("x.history.push({ action: 'create reader', reader: 'Zed', at: 'now' })"),
      'Adding a reader',
    );
    assert.equal(
      refuses("x.history.push({ id: 'source-row-6', action: 'move shelf', at: 'now' })"),
      'Changing the library',
    );
    go(
      "commit({ ...state, history: [...state.history, { action: 'create reader', reader: 'Ann', at: '2026-01-01T10:00:00' }, { action: 'create reader', reader: 'Ben', at: '2026-01-01T10:00:00' }] }, undefined, undefined, true)",
    );
    assert.equal(refuses('x.history.pop()'), 'Changing the history');
    assert.equal(refuses(''), '');

    // The check is made where everything is saved. On Ann's kid's device her own reading
    // is saved; moving a book or reading for Ben is refused, and says a parent is needed.
    const before = go('JSON.stringify(state.records)');
    assert.equal(go("markFinished(['source-row-6'], 'Ann', '2026')"), 1);
    assert.match(go('said.pop()'), /1 book marked as finished/);
    assert.equal(go('said.length'), 0);
    assert.equal(go("moveCopies(['source-row-6'], 'Pretty Side', 'P03')"), false);
    assert.equal(go('said.pop()'), 'Moving something needs a parent.');
    assert.equal(go("markFinished(['source-row-8'], 'Ben', '2026')"), 0);
    assert.equal(go('said.pop()'), 'Changing another reader’s reading needs a parent.');
    assert.equal(go("passMark(['source-row-8'], 'Ben', 'Reading')"), null);
    assert.equal(go("saveCubbyCheck('Garage', 'G02', ['source-row-3'], true)"), false);
    assert.equal(go('said.pop()'), 'Checking a shelf needs a parent.');
    go('said.length = 0');
    assert.equal(
      go(
        "JSON.stringify(state.records.map(r => r.id === 'source-row-6' ? { ...r, readers: undefined } : r)) === JSON.stringify(JSON.parse(" +
          JSON.stringify(before) +
          ").map(r => r.id === 'source-row-6' ? { ...r, readers: undefined } : r))",
      ),
      true,
    );
    // What arrives from another device was allowed where it was made, and is taken as it is.
    assert.equal(
      go(
        "(() => { const x = structuredClone(state); x.records.find(r => r.id === 'source-row-8').data.Title = 'Renamed elsewhere'; return commit(x, undefined, undefined, true); })()",
      ),
      true,
    );
    // Other things that take a parent say so, and are not done.
    assert.equal(go("parentOnly('Signing out')"), true);
    assert.equal(go('said.pop()'), 'Signing out needs a parent.');
    // A kid's device that is someone's stays theirs; one that is nobody's may be made
    // someone's once, by a name the library knows.
    assert.equal(go("chooseReader('Ben')"), false);
    assert.equal(go('said.pop()'), 'Changing whose device this is needs a parent.');
    assert.equal(go('deviceVault.prefs.reader'), 'Ann');
    go("deviceVault.prefs.reader = ''");
    assert.equal(go("chooseReader('Zed')"), false);
    assert.equal(go('said.pop()'), 'Adding a reader needs a parent.');
    assert.equal(go("chooseReader('Ben') + '|' + deviceVault.prefs.reader"), 'true|Ben');
    go("deviceVault.prefs.reader = 'Ann'; said.length = 0");

    // Entering the code. A wrong one is counted, and after five each try has to wait.
    assert.equal(await go("enterParentCode('24681')"), 'The code is six digits.');
    assert.equal(await go("enterParentCode('111111')"), 'That is not the code.');
    assert.equal(go('deviceIsParent() + "|" + codeTries().count'), 'false|1');
    assert.equal(
      go(
        '[codeWait(1000, { count: 4, at: 0 }), codeWait(1000, { count: 5, at: 0 }), codeWait(31000, { count: 5, at: 0 }), codeWait(1000, { count: 7, at: 0 }), codeWait(1000, { count: 99, at: 0 })].join()',
      ),
      '0,29,0,89,299',
    );
    go('setDevicePref("codeTries", { count: 5, at: Date.now() })');
    assert.match(await go("enterParentCode('246810')"), /^Too many tries\. Wait \d+ seconds/);
    go('setDevicePref("codeTries", { count: 5, at: Date.now() - 31000 })');
    assert.equal(await go("enterParentCode('246810')"), '');
    assert.equal(go('deviceIsParent() + "|" + codeTries().count'), 'true|0');
    // A parent's device may do it all again.
    assert.equal(go("moveCopies(['source-row-6'], 'Pretty Side', 'P03')"), true);
    assert.equal(go("state.records.find(r => r.id === 'source-row-6').data['Shelf Code']"), 'P03');

    // A new code closes every device that was opened with the one before; the device it was
    // changed on stays a parent's.
    go('var oldKey = parentLock().key');
    assert.equal(await go("setParentCode('135790', '135790')"), '');
    assert.equal(go('deviceIsParent() && parentLock().key !== oldKey'), true);
    go('setDevicePref("parentOf", oldKey)');
    assert.equal(go('deviceIsParent()'), false);
    assert.equal(
      await go("setParentCode('111111', '111111')"),
      'Only a parent’s device can change the code.',
    );
    assert.equal(await go("enterParentCode('246810')"), 'That is not the code.');
    assert.equal(go('removeParentCode()'), false);
    assert.equal(await go("enterParentCode('135790')"), '');
    // A restored backup never changes the code in force.
    go('pendingImport = { records: [], history: [], locks: [lockA] }');
    assert.equal(go('JSON.stringify(mergedBackup().locks) === JSON.stringify(state.locks)'), true);
    go('pendingImport = null');
    // Taken away, every device may change the library again.
    assert.equal(go('removeParentCode() && state.locks === undefined'), true);
    go('setDevicePref("parentOf", "")');
    assert.equal(go('deviceIsParent()'), true);
    // The shared file carries the code in the layout an older app refuses.
    go(
      'var lockedLibrary = { version: 1, catalogRevision: "x", records: [], history: [], locks: [lockA] }',
    );
    assert.equal(
      go('sharedMain(lockedLibrary).version + "|" + sharedMain(lockedLibrary).locks.length'),
      '5|1',
    );
    assert.match(script('index.html'), /id="parent-card"/);
    assert.match(script('index.html'), /<dialog id="parent-dialog"/);
    console.log(
      'PASS: a parent code that is kept scrambled, a device that is a parent’s or a kid’s, and what a kid’s device may and may not save.',
    );
  }

  // ---- An opening that ends, a device handed to a kid, notes to a parent, an update taken unasked ----
  {
    const handed = withCatalog();
    handed.load(...everyPage);
    const go = handed.run;
    go('var said = []; var toast = (message) => said.push(message)');
    go(
      "commit({ ...state, history: [...state.history, { action: 'create reader', reader: 'Ann', at: '2026-01-01T10:00:00' }] })",
    );
    assert.equal(await go("setParentCode('246810', '246810')"), '');
    // The device the code was set on is a parent's, with no end to it.
    assert.equal(go('deviceIsParent() + "|" + parentMinutesLeft()'), 'true|0');
    go('makeKidDevice()');
    // Opened for ten minutes, it is a parent's for ten minutes and a kid's again after.
    assert.equal(await go("enterParentCode('246810', 10)"), '');
    assert.equal(go('deviceIsParent() + "|" + parentMinutesLeft()'), 'true|10');
    assert.equal(
      go(
        '[deviceIsParent(Date.now() + 9 * 60000), deviceIsParent(Date.now() + 11 * 60000), parentMinutesLeft(Date.now() + 9.5 * 60000), parentMinutesLeft(Date.now() + 11 * 60000)].join()',
      ),
      'true,false,1,0',
    );
    // When the time is up, what takes a parent is refused again.
    go('setDevicePref("parentUntil", Date.now() - 1000)');
    assert.equal(go("moveCopies(['source-row-6'], 'Pretty Side', 'P03')"), false);
    assert.equal(go('said.pop()'), 'Moving something needs a parent.');
    // Opened with no end, it stays open; locking it ends either kind.
    assert.equal(await go("enterParentCode('246810', 0)"), '');
    assert.equal(go('deviceIsParent(Date.now() + 1e9) + "|" + parentMinutesLeft()'), 'true|0');
    go('makeKidDevice()');
    assert.equal(go('deviceIsParent() + "|" + (devicePref("parentUntil") || 0)'), 'false|0');

    // Handing a device to a kid, in one step: theirs, with a face, and a kid's device.
    assert.equal(go("handToKid('Ann')"), 'Only a parent’s device can do this.');
    assert.equal(await go("enterParentCode('246810', 10)"), '');
    assert.equal(go("handToKid('  ')"), 'Say whose device it will be.');
    assert.equal(go("handToKid('Mia', '🦊')"), '');
    assert.equal(
      go(
        "[devicePref('reader'), deviceIsParent(), knownReaders().includes('Mia'), readerFace('Mia').mark].join()",
      ),
      'Mia,false,true,🦊',
    );
    // Mia may change her own face afterwards, and not whose device it is.
    assert.equal(go("saveProfile({ face: '🐼' }) && readerFace('Mia').mark"), '🐼');
    assert.equal(go("chooseReader('Ann')"), false);
    go('said.length = 0');
    // With no code there is nothing to hand over to.
    assert.equal(
      go(
        "(() => { const had = state; state = { ...state, locks: undefined }; const said = handToKid('Ann'); state = had; return said; })()",
      ),
      'Set a parent code first.',
    );

    // A note to a parent. A kid's device may leave one, and it waits on a parent's.
    assert.equal(go("leaveNote('   ')"), false);
    assert.equal(go("leaveNote('Move  Starfall to the manga shelf?', 'source-row-6')"), true);
    assert.equal(go("leaveNote('A second one')"), true);
    assert.equal(
      go("parentNotes().map(n => [n.from, n.text, n.id, n.answer].join('/')).join(' | ')"),
      'Mia/Move Starfall to the manga shelf?/source-row-6/ | Mia/A second one//',
    );
    go('var firstNote = parentNotes()[0].ask, secondNote = parentNotes()[1].ask');
    // On her own device she sees them waiting; there is nothing for her to answer.
    assert.equal(
      go(
        "(n => n.toAnswer.length + '|' + n.mine.map(x => x.answer || 'waiting').join())(notesHere())",
      ),
      '0|waiting,waiting',
    );
    // Answering is a parent's: a kid's device is refused, and may only put its own away.
    assert.equal(go("answerNote(firstNote, 'done')"), false);
    assert.equal(go('said.pop()'), 'Answering a note needs a parent.');
    assert.equal(go("answerNote(secondNote, 'seen')"), true);
    assert.equal(go('parentNotes().length'), 1);
    assert.equal(
      go("answerNote('no-such-note', 'seen') || answerNote(firstNote, 'perhaps')"),
      false,
    );
    // A parent's device has it to answer; once answered it is no longer asked of anyone.
    assert.equal(await go("enterParentCode('246810', 0)"), '');
    go("deviceVault.prefs.reader = 'Ann'");
    assert.equal(
      go(
        "(n => n.toAnswer.map(x => x.from + ': ' + x.text).join() + '|' + n.mine.length)(notesHere())",
      ),
      'Mia: Move Starfall to the manga shelf?|0',
    );
    assert.equal(go("answerNote(firstNote, 'done')"), true);
    assert.equal(go('notesHere().toAnswer.length'), 0);
    // The answer shows where it was asked, until it has been seen.
    go("makeKidDevice(); deviceVault.prefs.reader = 'Mia'");
    assert.equal(
      go("notesHere().mine.map(n => n.answer + ': ' + n.text).join()"),
      'done: Move Starfall to the manga shelf?',
    );
    assert.equal(go("answerNote(firstNote, 'seen') && parentNotes().length"), 0);
    // Without a code nobody is refused, so there are no notes to show.
    assert.equal(
      go(
        "(() => { const had = state; state = { ...state, locks: undefined, history: [...state.history, { action: 'ask', ask: 'x', from: 'Mia', text: 'Hello', at: 'now' }] }; const n = notesHere(); state = had; return n.toAnswer.length + n.mine.length; })()",
      ),
      0,
    );
    // In Latest activity a note and its answer are a line each; putting one away is none.
    assert.equal(
      go(
        "[{ action: 'ask', from: 'Mia', text: 'Move it?' }, { action: 'answer', how: 'done' }, { action: 'answer', how: 'no' }, { action: 'answer', how: 'seen' }].map(h => describeChange(h)?.text || '-').join(' | ')",
      ),
      'Mia asked a parent: “Move it?” | A parent did what a note asked | A parent answered a note: not this time | -',
    );
    // A clearing of the history keeps the notes.
    assert.equal(
      go(
        "freshStart(state.records, state.history).history.filter(h => ['ask', 'answer'].includes(h.action)).length",
      ),
      5,
    );

    // A release this device cannot do without is taken when nobody is in the middle of something.
    const quiet = (doc, now = 10000, touched = 0) =>
      go('pageQuiet(' + now + ', ' + touched + ', ' + doc + ')');
    assert.equal(quiet('{ querySelector: () => null, activeElement: null }'), true);
    assert.equal(quiet('{ querySelector: () => ({}), activeElement: null }'), false);
    assert.equal(
      quiet(
        "{ querySelector: () => null, activeElement: { tagName: 'INPUT', value: 'half a wo' } }",
      ),
      false,
    );
    assert.equal(
      quiet("{ querySelector: () => null, activeElement: { tagName: 'INPUT', value: '' } }"),
      true,
    );
    assert.equal(
      quiet("{ querySelector: () => null, activeElement: { tagName: 'BUTTON' } }"),
      true,
    );
    assert.equal(quiet('{ querySelector: () => null, activeElement: null }', 10000, 7000), false);
    // The refusal that sets it off is marked as such; any other is an ordinary problem.
    assert.equal(
      go(
        "(() => { try { sharedWhole({ version: 9, records: [] }, []); } catch (e) { return e.newer; } })() + '|' + (() => { try { sharedWhole({ version: 0 }, []); } catch (e) { return e.newer; } })()",
      ),
      'true|false',
    );
    assert.match(script('index.html'), /id="update-words"/);
    assert.match(script('index.html'), /<symbol id="icon-lock"/);
    assert.match(script('index.html'), /<form id="note-form"/);
    console.log(
      'PASS: an unlock that ends by itself, a device handed to a kid in one step, notes to a parent and their answers, and when a needed update is taken.',
    );
  }

  // ---- What the last syncs did, a check of what was written, a kid's own pages, the kids at a glance ----
  {
    const seen = withCatalog();
    seen.load(...everyPage);
    const go = seen.run;
    go('var said = []; var toast = (message) => said.push(message)');
    // A sync that read nothing, wrote nothing and had no trouble leaves the list as it was.
    go(
      "var quietSync = { at: '2026-12-22T16:41:00', ms: 420, read: [], wrote: [], arrived: 0, problem: '' }, log0 = []",
    );
    assert.equal(go('noteSyncReport(log0, quietSync) === log0'), true);
    go(
      "var wroteSync = { ...quietSync, ms: 1260, read: ['the shared file'], wrote: ['the shared file (607 changed copies)'], arrived: 3 }, log1 = noteSyncReport(log0, wroteSync)",
    );
    assert.equal(go('log1.length'), 1);
    // The same trouble again is counted on the line it has; other trouble has its own.
    go(
      "var failed = { ...quietSync, problem: 'GitHub returned 500.' }, log2 = noteSyncReport(noteSyncReport(noteSyncReport(log1, failed), failed), { ...failed, at: '2026-12-22T16:43:00' })",
    );
    assert.equal(
      go("log2.length + '|' + log2[1].times + '|' + log2[1].lastAt"),
      '2|3|2026-12-22T16:43:00',
    );
    assert.equal(go("noteSyncReport(log2, { ...failed, problem: 'Other trouble.' }).length"), 3);
    assert.equal(
      go("noteSyncReport(log2, { ...failed, wrote: ['history 2026-12.json (3 entries)'] }).length"),
      3,
    );
    // Only the last ten are kept.
    assert.equal(
      go(
        "Array.from({ length: 14 }, (_, i) => ({ ...wroteSync, at: '2026-12-22T17:' + String(10 + i) + ':00' })).reduce((log, e) => noteSyncReport(log, e), []).map(e => e.at.slice(14, 16)).join()",
      ),
      '14,15,16,17,18,19,20,21,22,23',
    );
    // A sync in a line: how long, what it read and wrote, what arrived, and any trouble.
    assert.match(
      go('syncReportLine(wroteSync)'),
      / · 1\.3 s · read the shared file · wrote the shared file \(607 changed copies\) · 3 changes arrived$/,
    );
    assert.match(
      go('syncReportLine(log2[1])'),
      / · 0\.4 s · stopped: GitHub returned 500\. \(3 times\)$/,
    );
    assert.equal(
      go(
        "syncReportLine({ ...quietSync, at: 'no time', arrived: 1, read: ['history 2026-12.json'] })",
      ),
      'no time · 0.4 s · read history 2026-12.json · 1 change arrived',
    );
    // The report to copy says what the device runs, then the syncs, the latest first.
    assert.equal(
      go(
        "syncReportText(log2, ['About this device']).split('\\n').map(line => line.split(' · ').pop()).join(' | ')",
      ),
      'About this device | stopped: GitHub returned 500. (3 times) | 3 changes arrived',
    );
    assert.match(
      go("syncReportAbout().join(' / ')"),
      /^Anderson Home Library · version [0-9a-f]+ · layout 5 \/ No parent code · \d+ copies · \d+ history entries$/,
    );

    // What was read back against what was written: the same, or how it differs.
    assert.equal(
      go(
        "writtenDifference('the shared file', { version: 3, records: [{ id: 'a' }] }, { version: 3, records: [{ id: 'a' }] })",
      ),
      '',
    );
    assert.equal(
      go(
        "writtenDifference('the shared file', { version: 3, records: [{ id: 'a' }, { id: 'b' }] }, { version: 3, records: [{ id: 'a' }] })",
      ),
      'the shared file: 2 copies written, 1 copies read back',
    );
    assert.equal(
      go(
        "writtenDifference('the shared file', { version: 3, records: [{ id: 'a' }] }, { version: 3, records: [{ id: 'b' }] })",
      ),
      'the shared file: the same count, other contents',
    );
    assert.equal(
      go(
        "writtenDifference('history 2026-12.json', [{ action: 'add' }, { action: 'undo' }], [{ action: 'add' }])",
      ),
      'history 2026-12.json: 2 entries written, 1 entries read back',
    );
    assert.equal(
      go("writtenDifference('history 2026-12.json', [{ action: 'add' }], null)"),
      'history 2026-12.json: 1 entries written, nothing that can be read read back',
    );

    // A kid's own pages. On a parent's device, or with no code, the bar is as it was chosen.
    assert.equal(go('barShown().join()'), 'catalog,store,loans');
    go(
      "commit({ ...state, history: [...state.history, { action: 'create reader', reader: 'Ann', at: '2026-01-01T10:00:00' }] })",
    );
    go("deviceVault.prefs.reader = 'Ann'");
    assert.equal(await go("setParentCode('246810', '246810')"), '');
    assert.equal(go("barShown().join() + '|' + kidsGlance().length"), 'catalog,store,loans|0');
    // Handing the device to Mia marks her as a kid; on her device the bar has the Reading
    // room where Loans was, or the next page when the Reading room is there already.
    assert.equal(go("handToKid('Mia', '🦊')"), '');
    assert.equal(
      go("profileOf('mia').kid + '|' + validateBackup(structuredClone(state)).profiles.length"),
      'true|1',
    );
    assert.equal(go('barShown().join()'), 'catalog,store,reading');
    assert.equal(
      go(
        "barShown(['loans', 'reading', 'catalog']).join() + '|' + barShown(['catalog', 'store', 'series']).join()",
      ),
      'bookmarks,reading,catalog|catalog,store,series',
    );
    assert.equal(go('kidLeavesOut.join()'), 'due,week,series,shelves');
    // Her own device shows nothing of the kids; it is hers.
    assert.equal(go('kidsGlance().length'), 0);
    // Mia reads, sets a goal and leaves a note.
    assert.equal(go("setReaderStatus('source-row-6', 'Mia', 'Reading')"), true);
    assert.equal(go("markFinished(['source-row-8'], 'Mia', String(new Date().getFullYear()))"), 1);
    assert.equal(go("leaveNote('May I have a new bookmark?')"), true);
    // A parent's device has her at a glance: what she reads, her year, her note.
    assert.equal(await go("enterParentCode('246810', 0)"), '');
    go("deviceVault.prefs.reader = 'Ann'");
    assert.equal(
      go("kidsGlance().map(k => k.name + ': ' + k.words).join(' | ')"),
      'Mia: Reading Starfall, Vol. 1 · 1 book finished this year · 1 note waiting',
    );
    go(
      "commit({ ...state, goals: [{ id: 'mia|' + new Date().getFullYear(), reader: 'mia', year: new Date().getFullYear(), target: 12 }] })",
    );
    assert.equal(go("kidsGlance()[0].words.split(' · ')[1]"), '1 of 12 books this year');
    // Ann is a parent: she was never handed a device, so she is not listed.
    assert.equal(go("kidsGlance().some(k => k.name === 'Ann')"), false);
    assert.match(script('index.html'), /<details id="sync-report"/);
    console.log(
      'PASS: the last syncs in words, what was written against what was read back, a kid’s own bar and home page, and the kids at a glance.',
    );
  }

  // ---- A reader's own: themes, type and spacing, favourites, a line, pins, a face that is a photo ----
  {
    const own = withCatalog();
    own.load(...everyPage);
    const go = own.run;
    go('var said = []; var toast = (message) => said.push(message)');
    go("deviceVault.prefs.reader = 'Ann'");
    // A theme of its own is saved with the light or dark one it stands on, which is what an
    // app from before the themes shows.
    assert.equal(
      go("themeChoices.map(([p, t, n]) => n + ':' + p + '/' + t).join()"),
      'Dark:none/dark,Light:none/light,Paper:paper/light,Sepia:sepia/dark,Forest:forest/dark,Midnight:midnight/dark,Day and night:auto/dark',
    );
    assert.equal(
      go("saveProfile({ palette: 'paper', theme: 'light' }) && JSON.stringify(profileOf())"),
      '{"palette":"paper","theme":"light","id":"reader:ann","reader":"ann"}',
    );
    assert.equal(go('(l => l.theme + "/" + l.palette)(shownLook(lookFor()))'), 'light/paper');
    // Should the two ever disagree, the theme's own ground wins.
    assert.equal(
      go(
        "(l => l.theme + '/' + l.palette)(shownLook({ ...lookFor(), theme: 'dark', palette: 'paper' }))",
      ),
      'light/paper',
    );
    // Day and night is light or dark as the device is, and no palette.
    assert.equal(
      go(
        "[true, false].map(dark => (l => l.theme + '/' + l.palette)(shownLook({ ...lookFor(), palette: 'auto' }, dark))).join()",
      ),
      'dark/none,light/none',
    );
    // The usual ones are not kept, and a choice the app does not know is refused.
    assert.equal(
      go(
        "saveProfile({ palette: 'none', theme: 'dark', heads: 'typed', density: 'compact' }) && JSON.stringify(profileOf())",
      ),
      '{"id":"reader:ann","reader":"ann","heads":"typed","density":"compact"}',
    );
    assert.equal(
      go('(l => l.heads + "/" + l.density + "/" + l.palette)(lookFor())'),
      'typed/compact/none',
    );
    for (const bad of ["{ palette: 'neon' }", "{ heads: 'comic' }", "{ density: 'tight' }"])
      assert.throws(
        () =>
          go(
            "validateBackup({ ...structuredClone(state), profiles: [{ id: 'reader:ann', reader: 'ann', ...(" +
              bad +
              ') }] })',
          ),
        /Invalid profile/,
      );
    go("saveProfile({ heads: 'serif', density: 'comfortable' })");
    assert.equal(go('profileOf()'), null);

    // Favourites: a heart given and taken back, the latest first, and what has gone left out.
    assert.equal(
      go(
        "toggleFavourite('source-row-6') + '|' + toggleFavourite('source-row-2') + '|' + isFavourite('source-row-6')",
      ),
      'true|true|true',
    );
    assert.equal(go("favouritesOf().map(r => r.id.replace('source-row-', '')).join()"), '2,6');
    assert.equal(go("toggleFavourite('source-row-6') + '|' + favouritesOf().length"), 'false|1');
    assert.equal(go("toggleFavourite('no-such-copy')"), null);
    assert.equal(
      go("favouritesOf('ann', lendable().filter(r => r.id !== 'source-row-2')).length"),
      0,
    );
    // Another reader has their own, and none yet.
    assert.equal(
      go("favouritesOf('ben').length + '|' + isFavourite('source-row-2', 'ben')"),
      '0|false',
    );
    assert.match(
      go("heartButton(state.records.find(r => r.id === 'source-row-2'))"),
      /data-heart aria-pressed="true".*A favourite/,
    );
    assert.match(
      go("heartButton(state.records.find(r => r.id === 'source-row-6'))"),
      /aria-pressed="false".*>Favourite</,
    );
    // No more than sixty are kept: the oldest give way.
    go("saveProfile({ favourites: Array.from({ length: 60 }, (_, i) => 'old-' + i) })");
    assert.equal(
      go(
        "toggleFavourite('source-row-6') && profileOf().favourites.length + '|' + profileOf().favourites[0] + '|' + profileOf().favourites.at(-1)",
      ),
      '60|source-row-6|old-58',
    );
    go("saveProfile({ favourites: ['source-row-2'] })");

    // A line of one's own, tidied and no longer than it may be.
    assert.equal(go('ownLine()'), '');
    go("saveOwnLine('  Ann’s   reading nook  ')");
    assert.equal(go('ownLine()'), 'Ann’s reading nook');
    go("saveOwnLine('x'.repeat(200))");
    assert.equal(go('ownLine().length'), 80);
    go("saveOwnLine('')");
    assert.equal(go("ownLine() + '|' + ('line' in profileOf())"), '|false');

    // Pins: a series, a collection, a bookcase and a shelf, each once, in the order pinned.
    assert.equal(
      go(
        "[togglePin('series', 'Starfall'), togglePin('bookcase', 'Garage'), togglePin('shelf', 'builtin-recent'), togglePin('collection', 'set-puzzles'), togglePin('poster', 'x'), togglePin('series', '')].join()",
      ),
      'true,true,true,true,,',
    );
    assert.equal(
      go("pinsOf().map(p => p.kind + ':' + p.key).join()"),
      'series:Starfall,bookcase:Garage,shelf:builtin-recent,collection:set-puzzles',
    );
    assert.equal(
      go("isPinned('series', 'Starfall') + '|' + isPinned('series', 'Starfall', 'ben')"),
      'true|false',
    );
    // What each shows on the home page.
    assert.equal(
      go(
        "pinsOf().map(p => (s => s ? s.title + ' / ' + s.note + ' / ' + s.records.length + ' / ' + s.address : 'gone')(pinShows(p))).join(' | ')",
      ),
      'Starfall / Series · 3 volumes / 3 / #/series | Garage / Bookcase · 1 book / 1 / #/pretty | Added this month / Shelf · 0 books / 0 / #/catalog | Puzzles / Collection · 0 / 0 / #/catalog',
    );
    assert.equal(
      go(
        "pinShows({ kind: 'series', key: 'Starfall' }).records.map(r => r.data['Series #'] || '-').join()",
      ),
      '1,7,-',
    );
    // What a pin stood for may have gone: it shows nothing.
    assert.equal(
      go(
        "[pinShows({ kind: 'series', key: 'No such series' }), pinShows({ kind: 'collection', key: 'set-gone' }), pinShows({ kind: 'bookcase', key: 'Attic' }), pinShows({ kind: 'shelf', key: 'gone' })].join()",
      ),
      ',,,',
    );
    // A pin moves up one place at a time, and comes off.
    assert.equal(
      go("raisePin('shelf', 'builtin-recent') && pinsOf().map(p => p.kind).join()"),
      'series,shelf,bookcase,collection',
    );
    assert.equal(go("raisePin('series', 'Starfall') || raisePin('series', 'Nowhere')"), false);
    assert.equal(go("togglePin('bookcase', 'Garage') + '|' + pinsOf().length"), 'false|3');
    // A list that was tampered with is read for what in it is a pin.
    go(
      "saveProfile({ pins: [{ kind: 'series', key: 'Starfall' }, null, { kind: 'series', key: 'Starfall' }, { kind: 'nonsense', key: 'x' }, { kind: 'shelf' }] })",
    );
    assert.equal(go('pinsOf().length'), 1);
    assert.match(
      go("pinButton('series', 'Starfall')"),
      /data-pin="series" data-key="Starfall" aria-pressed="true">On your home page/,
    );
    assert.match(
      go("pinButton('series', 'The Salt Road')"),
      /aria-pressed="false">Pin to your home page/,
    );
    assert.equal(go("Object.keys(homePanelNames).includes('pins')"), true);

    // A face that is a photo: only when the reader chose one and this device has the picture.
    assert.equal(go("facePhotoKey('Ann')"), 'face-photo/ann');
    go('var photoUrls = new Map()');
    assert.equal(go("facePhoto('Ann')"), '');
    go("photoUrls.set('face-photo/ann', 'blob:face')");
    assert.equal(go("facePhoto('Ann')"), '');
    go('saveProfile({ facePhoto: true })');
    assert.equal(
      go("facePhoto('Ann') + '|' + facePhoto('Ben') + '|' + facePhoto('')"),
      'blob:face||',
    );
    assert.match(go("faceHtml('Ann')"), /class="face face-photo"[^>]*><img src="blob:face"/);
    // Choosing a mark again puts the photo aside; any emoji will do for a mark.
    go("saveProfile({ face: '🐙', facePhoto: false })");
    assert.equal(
      go("facePhoto('Ann') + '|' + readerFace('Ann').mark + '|' + ('facePhoto' in profileOf())"),
      '|🐙|false',
    );
    assert.equal(go('validateBackup(structuredClone(state)).profiles.length'), 1);

    // All of it is the reader's own: a kid's device may heart, pin and write its line, and
    // may not do so for someone else.
    go(
      "commit({ ...state, history: [...state.history, { action: 'create reader', reader: 'Ann', at: '2026-01-01T10:00:00' }] })",
    );
    assert.equal(await go("setParentCode('246810', '246810')"), '');
    go('makeKidDevice(); said.length = 0');
    assert.equal(
      go(
        "[toggleFavourite('source-row-6'), togglePin('bookcase', 'Garage'), saveOwnLine('Mine')].join()",
      ),
      'true,true,true',
    );
    assert.equal(go('said.length'), 0);
    assert.equal(go("toggleFavourite('source-row-6', 'ben')"), null);
    assert.equal(go('said.pop()'), 'Changing another reader’s look needs a parent.');
    assert.match(script('index.html'), /id="own-line"/);
    assert.match(script('index.html'), /id="bookcase-pin"/);
    console.log(
      'PASS: themes of their own and day and night, headline type and spacing, favourites, a line of one’s own, pins and what they show, and a face that is a photo.',
    );
  }

  // ---- Lending in two presses, wishes that tick themselves off, and space ---------------------
  {
    const lend = withCatalog();
    // The photos' folder and file names come with the photo sync.
    lend.load(...everyPage.slice(0, everyPage.indexOf('space.js')), 'photo-sync.js');
    lend.load(...everyPage.slice(everyPage.indexOf('space.js')));
    const go = lend.run;
    go('var said = []; var toast = (message) => said.push(message)');
    go(`var recs = [
      { id: 'a', data: { Title: 'Jane Eyre' }, loan: { borrower: 'Sam K.', date: '2026-12-01', due: '2026-12-15' } },
      { id: 'b', data: { Title: 'Dune' }, loan: { borrower: 'sam k', date: '2026-12-10' } },
      { id: 'c', data: { Title: 'Emma' } },
      { id: 'd', data: { Title: 'Persuasion' }, loan: { borrower: 'Rosé', date: '2026-11-20' } },
    ]`);
    go(`var hist = [
      { id: 'c', action: 'lend', at: '2026-10-01T12:00:00.000Z', after: { borrower: 'Sam K', date: '2026-10-01' } },
      { id: 'c', action: 'return', at: '2026-10-11T12:00:00.000Z', before: { borrower: 'Sam K', date: '2026-10-01' }, after: null },
      { id: 'a', action: 'lend', at: '2026-11-01T12:00:00.000Z', after: { borrower: 'Sam K.', date: '2026-11-01' } },
      { id: 'a', action: 'return', at: '2026-11-05T12:00:00.000Z', before: { borrower: 'Sam K.', date: '2026-11-01' }, after: null },
      { id: 'a', action: 'lend', at: '2026-12-01T12:00:00.000Z', after: { borrower: 'Sam K.', date: '2026-12-01', due: '2026-12-15' } },
      { id: 'b', action: 'lend', at: '2026-12-10T12:00:00.000Z', after: { borrower: 'sam k', date: '2026-12-10' } },
      { id: 'c', action: 'moved', at: '2026-12-11T12:00:00.000Z' },
    ]`);
    // One person however the name was typed, in the latest spelling; a loan the history does
    // not tell of counts too. Whoever borrowed last comes first.
    assert.equal(
      go('JSON.stringify(borrowersKnown(recs, hist))'),
      '[{"name":"sam k","out":2,"times":4,"last":"2026-12-10"},{"name":"Rosé","out":1,"times":1,"last":"2026-11-20"}]',
    );
    assert.equal(go('JSON.stringify(borrowersKnown([], []))'), '[]');
    // A name typed again takes the spelling the library has; a new one is kept as typed.
    assert.equal(go("borrowerSpelling(' SAM  K ', borrowersKnown(recs, hist))"), 'sam k');
    assert.equal(go("borrowerSpelling('rose', borrowersKnown(recs, hist))"), 'Rosé');
    assert.equal(go("borrowerSpelling(' Alex ', borrowersKnown(recs, hist))"), 'Alex');
    // Two weeks and a month from a day, across the new year.
    assert.equal(
      go("dayAfter('2026-12-23', 14) + ' ' + dayAfter('2026-12-23', 30)"),
      '2027-01-06 2027-01-22',
    );
    // A borrower's story: what is out, the most pressing first; what came back, the latest
    // first; and how long they usually keep something.
    go("var story = borrowerStory('Sam K', recs, hist, '2026-12-23')");
    assert.equal(go('story.name'), 'sam k');
    assert.equal(go('story.out.map((r) => r.id).join()'), 'a,b');
    assert.equal(go('story.late'), 1);
    assert.equal(
      go("story.back.map((s) => s.record.id + ':' + s.from + '>' + s.to + '=' + s.days).join()"),
      'a:2026-11-01>2026-11-05=4,c:2026-10-01>2026-10-11=10',
    );
    assert.equal(
      go('borrowerLine(story)'),
      '2 out now · 1 overdue · 4 borrowed in all · usually back in about 4 days',
    );
    assert.equal(
      go("borrowerLine(borrowerStory('rose', recs, hist, '2026-12-23'))"),
      '1 out now · 1 borrowed in all',
    );
    assert.equal(
      go("borrowerLine(borrowerStory('Nobody', recs, hist, '2026-12-23'))"),
      'Nothing out now · 0 borrowed in all',
    );
    // The reminder asks for what is late, and is easy about what is not.
    assert.equal(
      go("reminderText('Sam', story.out, '2026-12-23', (d) => d)"),
      'Hi Sam! A note from our home library: you still have “Jane Eyre” (lent 2026-12-01, due back 2026-12-15) and “Dune” (lent 2026-12-10). Could you bring them back when you get the chance? Thank you!',
    );
    assert.equal(
      go("reminderText('Rosé', [recs[3]], '2026-12-23', (d) => d)"),
      'Hi Rosé! A note from our home library: you still have “Persuasion” (lent 2026-11-20). No rush. Just let us know when it is on the way home. Thank you!',
    );
    assert.equal(go("reminderText('Sam', [], '2026-12-23')"), '');
    assert.match(
      go("reminderText('Sam', [recs[0], recs[1], recs[3]], '2026-12-01', (d) => d)"),
      /“Jane Eyre” \(.*\), “Dune” \(.*\) and “Persuasion” \(.*\)\. No rush\. Just let us know when they are/,
    );
    // A name changed, on the loans that are out and in the history; nothing else is touched.
    go("var renamed = withBorrowerRenamed({ records: recs, history: hist }, 'SAM K', 'Sam Kim')");
    assert.equal(
      go('renamed.records.map((r) => r.loan?.borrower || "-").join()'),
      'Sam Kim,Sam Kim,-,Rosé',
    );
    assert.equal(
      go(
        'renamed.history.map((h) => (h.after?.borrower || "") + "/" + (h.before?.borrower || "")).join()',
      ),
      'Sam Kim/,/Sam Kim,Sam Kim/,/Sam Kim,Sam Kim/,Sam Kim/,/',
    );
    assert.equal(go('recs[0].loan.borrower'), 'Sam K.');
    assert.equal(go("withBorrowerRenamed({ records: recs, history: hist }, 'Nobody', 'X')"), null);
    assert.equal(go("withBorrowerRenamed({ records: recs, history: hist }, 'Rosé', ' ')"), null);
    // Given the name of someone else, the two become one person.
    assert.equal(
      go(
        "JSON.stringify(borrowersKnown(...((l) => [l.records, l.history])(withBorrowerRenamed(renamed, 'rose', 'Sam Kim'))))",
      ),
      '[{"name":"Sam Kim","out":3,"times":5,"last":"2026-12-10"}]',
    );
    // In the library itself: the second loan takes the first one's spelling.
    go('var two = active().filter((r) => !r.loan).slice(0, 2).map((r) => r.id)');
    assert.equal(go("saveLoans([two[0]], newLoan('Grandma Rose', todayForLoan()))"), true);
    assert.equal(
      go(
        "saveLoans([two[1]], newLoan(' grandma  rose ', todayForLoan(), dayAfter(todayForLoan(), 14)))",
      ),
      true,
    );
    assert.equal(
      go('state.records.filter((r) => two.includes(r.id)).map((r) => r.loan.borrower).join()'),
      'Grandma Rose,Grandma Rose',
    );
    assert.equal(
      go(
        'JSON.stringify(borrowersKnown(state.records, state.history).map((p) => [p.name, p.out, p.times]))',
      ),
      '[["Grandma Rose",2,2]]',
    );

    // A wish is answered by the same title, or the same ISBN in either form, in the same
    // collection; a longer title is another book.
    go("var isbnWish = { title: 'Some Edition', isbn: '9780306406157', found: false }");
    assert.equal(
      go(`[
        wishAnswered({ title: 'The Hobbit', found: false }, { id: 'x', data: { Title: 'the hobbit!' } }),
        wishAnswered({ title: 'The Hobbit', found: false }, { id: 'x', data: { Title: 'The Hobbit Companion' } }),
        wishAnswered({ title: 'The Hobbit', found: true }, { id: 'x', data: { Title: 'The Hobbit' } }),
        wishAnswered(isbnWish, { id: 'x', data: { Title: 'Other words', ISBN: '0-306-40615-2' } }),
        wishAnswered(isbnWish, { id: 'x', data: { Title: 'Other words', ISBN: '' } }),
        wishAnswered({ title: 'Up', collectionId: 'set-movies', found: false }, { id: 'x', collectionId: 'set-movies', data: { Title: 'UP' } }),
        wishAnswered({ title: 'Up', collectionId: 'set-movies', found: false }, { id: 'x', data: { Title: 'Up' } }),
        wishAnswered({ title: 'Up', found: false }, { id: 'x', collectionId: 'set-movies', data: { Title: 'Up' } }),
        wishAnswered({ title: 'A', collectionId: 'set-puzzles', barcode: '0123', found: false }, { id: 'x', collectionId: 'set-puzzles', barcode: '0123', data: { Title: 'B' } }),
        wishAnswered({ title: 'A', collectionId: 'set-puzzles', found: false }, { id: 'x', collectionId: 'set-puzzles', data: { Title: 'B' } }),
      ].join()`),
      'true,false,false,true,false,true,false,false,true,false',
    );
    // What is new in the library ticks its wish off; what was there, or is archived, does not.
    go(`var wl = [
      { id: 'w1', title: 'Dune', found: false },
      { id: 'w2', title: 'Up', collectionId: 'set-movies', found: false },
      { id: 'w3', title: 'Emma', found: false },
      { id: 'w4', title: 'Dune Messiah', found: false },
      { id: 'w5', title: 'Persuasion', found: false },
    ]`);
    go(`var after = { wishes: wl, records: [
      { id: 'old', data: { Title: 'Persuasion' } },
      { id: 'n1', data: { Title: 'Dune' } },
      { id: 'n2', collectionId: 'set-movies', data: { Title: 'Up' } },
      { id: 'n3', deleted: true, data: { Title: 'Emma' } },
    ] }`);
    assert.equal(
      go("tickWishes({ records: [{ id: 'old', data: { Title: 'Persuasion' } }] }, after).join()"),
      'Dune,Up',
    );
    assert.equal(go('after.wishes.map((w) => +w.found).join("")'), '11000');
    assert.equal(go('wl.map((w) => +w.found).join("")'), '00000');
    assert.equal(go('tickWishes({ records: after.records }, after).length'), 0);
    // And so it goes when a copy is saved in the library itself.
    go(`var wished = structuredClone(state);
      wished.wishes = [...(wished.wishes || []), { id: 'w-test', title: 'A Book Nobody Has', author: '', edition: '', reason: '', isbn: '', found: false }];
      commit(wished)`);
    go(`var got = structuredClone(state);
      got.records.push({ id: 'copy-wished', data: { Title: 'a book nobody has' }, deleted: false });
      said.length = 0`);
    assert.equal(go('commit(got)'), true);
    assert.equal(go("state.wishes.find((w) => w.id === 'w-test').found"), true);
    assert.equal(go('said.join("|")'), 'Off the wish list: A Book Nobody Has.');
    // The list in words: books first, the most wanted first, whose each is when it is
    // everyone's, and the reasons only when asked for.
    go(`var gifts = [
      { id: '1', title: 'Dune', author: 'Frank Herbert', edition: 'hardcover', isbn: '', wanter: 'Ann', top: true, found: false, reason: 'Loved the film' },
      { id: '2', title: 'Up', collectionId: 'set-movies', author: '', edition: '', isbn: '', wanter: 'Ben', found: false, reason: '' },
      { id: '3', title: 'Emma', author: 'Jane Austen', edition: '', isbn: '9780306406157', wanter: 'Ann', found: false, reason: '' },
      { id: '4', title: 'Found Already', author: '', edition: '', isbn: '', wanter: 'Ann', found: true, reason: '' },
    ]; var kindOf = (id) => (id === 'set-movies' ? 'Movies' : '')`);
    assert.equal(
      go("wishListText(gifts, '', kindOf)"),
      'Our family’s wish list\n\nBooks\n★ Dune, by Frank Herbert (hardcover) · for Ann\n• Emma, by Jane Austen (ISBN 9780306406157) · for Ann\n\nMovies\n• Up · for Ben\n\n★ wanted most',
    );
    assert.equal(
      go("wishListText(gifts, 'Ann', kindOf, true)"),
      'Ann’s wish list\n\n★ Dune, by Frank Herbert (hardcover)\n   Loved the film\n• Emma, by Jane Austen (ISBN 9780306406157)\n\n★ wanted most',
    );
    assert.equal(
      go("wishListText(gifts, 'Ben', () => '')"),
      'Ben’s wish list\n\nOther things\n• Up',
    );
    assert.equal(go("wishListText(gifts, 'Zed', kindOf)"), '');
    assert.equal(go("wishListText([], '', kindOf)"), '');

    // Sizes in words.
    assert.equal(
      go('[0, 1, 999, 1000, 308224, 9646899, 1024 ** 3, 1500 * 1024 ** 2].map(sizeWords).join()'),
      '0 bytes,1 byte,999 bytes,1 KB,301 KB,9.2 MB,1 GB,1.5 GB',
    );
    // What a sync saw: the repository's size, its files, and the folders' fingerprints.
    go(`var listing = [
      { name: 'README.md', type: 'file', sha: 'r', size: 2400 },
      { name: 'anderson-library-catalog.json', type: 'file', sha: 'c', size: 1250000 },
      { name: 'anderson-library-sync.json', type: 'file', sha: 's', size: 301000 },
      { name: 'history', type: 'dir', sha: 'h1', size: 0 },
      { name: 'photos', type: 'dir', sha: 'p1', size: 0 },
    ]; var names = { shared: 'anderson-library-sync.json', catalog: 'anderson-library-catalog.json' }`);
    go("var space = spaceNoted(null, 'o/r', { size: 31000 }, listing, '2026-12-23T10:00:00.000Z')");
    assert.equal(
      go('JSON.stringify(space)'),
      '{"repo":"o/r","at":"2026-12-23T10:00:00.000Z","repoKb":31000,"top":[["README.md",2400],["anderson-library-catalog.json",1250000],["anderson-library-sync.json",301000]],"folders":{"history":"h1","photos":"p1"},"measured":{}}',
    );
    // Nothing has been measured in the folders yet, so they are left out, not guessed.
    assert.equal(go('spaceStale(space).join()'), 'history,photos');
    assert.equal(
      go('spaceSummary(space, names).parts.map((p) => p.key).join()'),
      'catalog,library,other',
    );
    assert.equal(go('spaceStale(null).length + String(spaceSummary(null, names))'), '0null');
    // A folder counted: only what belongs, the biggest first.
    go(`space.measured.photos = folderMeasured('p1', [
      { path: 'a.jpg', type: 'blob', size: 500 },
      { path: 'b.jpg', type: 'blob', size: 900 },
      { path: 'notes.txt', type: 'blob', size: 5 },
      { path: 'sub', type: 'tree' },
    ], (path) => path.endsWith('.jpg'));
    space.measured.history = folderMeasured('h1', [{ path: '2026-12.json', type: 'blob', size: 44000 }])`);
    assert.equal(
      go('JSON.stringify(space.measured.photos)'),
      '{"tree":"p1","count":2,"bytes":1400,"largest":[["b.jpg",900],["a.jpg",500]]}',
    );
    go('var sum = spaceSummary(space, names)');
    assert.equal(
      go("sum.parts.map((p) => p.key + ':' + p.count + ':' + p.bytes).join()"),
      'catalog:null:1250000,library:null:301000,history:1:44000,other:1:2400,photos:2:1400',
    );
    assert.equal(
      go('sum.total + " " + sum.pending.length + " " + sum.largest.length'),
      '31744000 0 2',
    );
    assert.equal(
      go('spaceWords(sum)'),
      'The family’s repository is about 30 MB: about 3% of the 1 GB GitHub recommends staying under. There is plenty of room.',
    );
    // GitHub's figure is 0 for a while in a new repository: then what is in it now is said.
    go('var young = { ...space, repoKb: 0 }');
    assert.equal(go('spaceSummary(young, names).total'), 1250000 + 301000 + 44000 + 2400 + 1400);
    assert.equal(
      go("spaceSummary({ repo: 'o/r', top: [], folders: {}, measured: {} }, names).total"),
      null,
    );
    assert.match(go('spaceWords({ total: 5e6, share: 0.004 })'), /less than 1% .* plenty of room/);
    assert.match(go('spaceWords({ total: 6e8, share: 0.6 })'), /More than half/);
    assert.match(go('spaceWords({ total: 9e8, share: 0.9 })'), /getting close/);
    assert.match(go('spaceWords({ total: 13e8, share: 1.2 })'), /past what GitHub recommends/);
    assert.match(go('spaceWords({ total: null, share: null })'), /has not said yet/);
    // The next sync: the photos folder has changed, so it is to be measured again; what was
    // counted in the other is kept. Another repository starts from nothing.
    go("listing[4] = { name: 'photos', type: 'dir', sha: 'p2', size: 0 }");
    go(
      "var later = spaceNoted(space, 'o/r', { size: 32000 }, listing, '2026-12-23T11:00:00.000Z')",
    );
    assert.equal(go('spaceStale(later).join() + " " + later.repoKb'), 'photos 32000');
    assert.equal(
      go(
        'spaceSummary(later, names).parts.map((p) => p.key).join() + " " + spaceSummary(later, names).largest.length',
      ),
      'catalog,library,history,other 0',
    );
    assert.equal(go("JSON.stringify(spaceNoted(space, 'o/other', {}, [], 't').measured)"), '{}');
    assert.equal(go("spaceNoted(space, 'o/r', {}, listing, 't').repoKb"), 31000);
    // A repository with no photos folder has none to measure once that is known.
    go("var bare = spaceNoted(null, 'o/r', { size: 10 }, listing.slice(0, 3), 't')");
    go('for (const name of spaceStale(bare)) bare.measured[name] = folderMeasured(null, [])');
    assert.equal(go('spaceStale(bare).length'), 0);
    assert.equal(go("spaceSummary(bare, names).parts.find((p) => p.key === 'photos').count"), 0);
    // What a photo is of, by its file name.
    go(`var owners = [
      { id: 'copy-1', data: { Title: 'Dune' } },
      { id: 'item-9', collectionId: 'set-puzzles', data: { Title: 'Lighthouse', picture: 'item-photo/abc' } },
    ]`);
    assert.equal(
      go(`JSON.stringify([
        photoSubject(photoFileName('copy-1/Cover'), owners),
        photoSubject(photoFileName('item-photo/abc'), owners),
        photoSubject(photoFileName('item-photo/gone'), owners),
        photoSubject(photoFileName('face-photo/ann'), owners),
        photoSubject(photoFileName('copy-2/Spine'), owners),
      ])`),
      '[{"label":"Dune · cover","id":"copy-1"},{"label":"Lighthouse","id":"item-9"},{"label":"A photo nothing uses now","id":""},{"label":"A reader’s face","id":""},{"label":"A photo of a copy this device does not have","id":""}]',
    );
    console.log(
      'PASS: the people the library lends to and one spelling each, a borrower’s story and reminder, a name changed, wishes for anything that tick themselves off, the list in words, and the space the repository takes.',
    );
  }

  // ---- The Archive, a past change put back, backups, the password's day and the check-up -----
  {
    const mend = withCatalog();
    mend.load(...everyPage.slice(0, everyPage.indexOf('space.js')), 'photo-sync.js');
    mend.load(...everyPage.slice(everyPage.indexOf('space.js')));
    const go = mend.run;
    go('var said = []; var toast = (message) => said.push(message)');
    go(`var lib = { records: [
      { id: 'a', data: { Title: 'Dune', 'Shelf Area': 'Pretty Side', 'Shelf Code': 'P12', Binding: 'Hardcover' }, deleted: false },
      { id: 'b', data: { Title: 'Emma', 'Shelf Area': 'General Side', 'Shelf Code': 'G04' }, deleted: false },
      { id: 'c', data: { Title: 'Persuasion', Author: 'Jane Austen', 'Shelf Area': 'General Side', 'Shelf Code': 'G04' }, deleted: true },
      { id: 'd', data: { Title: 'Old Double', 'Shelf Area': 'General Side', 'Shelf Code': 'G09' }, deleted: true },
      { id: 'e', data: { Title: 'A Ledger Entry' }, deleted: true, historicalOnly: true },
      { id: 'f', data: { Title: 'Lent Out', 'Shelf Area': 'General Side', 'Shelf Code': 'G01' }, deleted: false, loan: { borrower: 'Sam', date: '2026-12-01', due: '2026-12-15' } },
    ], history: [
      { id: 'c', at: '2026-11-01T10:00:00.000Z', action: 'archive', before: {} },
      { id: 'c', at: '2026-12-02T10:00:00.000Z', action: 'archive', before: {}, by: 'Kitchen tablet' },
      { id: 'd', at: '2026-12-20T10:00:00.000Z', action: 'archive', before: {}, into: 'b' },
    ] }`);
    // What is in the Archive, the latest first, with when, where and what it was merged
    // into. A record the catalog keeps only as history is not in it.
    assert.equal(
      go(
        "archivedCopies(lib.records, lib.history).map((a) => [a.record.id, a.at.slice(0, 10), a.by, a.into ? a.into.id : ''].join('/')).join()",
      ),
      'd/2026-12-20//b,c/2026-12-02/Kitchen tablet/',
    );
    assert.equal(go('archivedCopies([], []).length'), 0);
    // Brought back: the copy is in the library again, and the history says so in words.
    go("var back = withCopyRestored(lib, 'c', '2026-12-23T09:00:00.000Z')");
    assert.equal(go("back.records.find((r) => r.id === 'c').deleted"), false);
    assert.equal(
      go('JSON.stringify(back.history.at(-1))'),
      '{"id":"c","at":"2026-12-23T09:00:00.000Z","action":"restore"}',
    );
    assert.equal(
      go("describeChange(back.history.at(-1), 'Persuasion').text"),
      'Brought Persuasion back from the Archive',
    );
    assert.equal(go("lib.records.find((r) => r.id === 'c').deleted"), true);
    assert.equal(
      go('archivedCopies(back.records, back.history).map((a) => a.record.id).join()'),
      'd',
    );
    assert.equal(go("withCopyRestored(lib, 'a', 't')"), null);
    assert.equal(go("withCopyRestored(lib, 'e', 't')"), null);
    // Archived: not what is out on loan, and not twice.
    go("var gone = withCopyArchived(lib, 'a', '2026-12-23T09:00:00.000Z')");
    assert.equal(
      go(
        "gone.records.find((r) => r.id === 'a').deleted + ' ' + gone.history.at(-1).action + ' ' + gone.history.at(-1).before.Title",
      ),
      'true archive Dune',
    );
    assert.equal(
      go("String(withCopyArchived(lib, 'f', 't')) + String(withCopyArchived(lib, 'c', 't'))"),
      'nullnull',
    );

    // A move is put back while the copy still stands where the move put it. It takes the
    // area and code of a book that stands there.
    go(
      "var moved = { id: 'a', action: 'move shelf', at: '2026-12-10T10:00:00.000Z', before: 'General Side · G04', after: 'Pretty Side · P12' }",
    );
    assert.equal(
      go('backPlan(lib, moved).words'),
      'Move Dune from Pretty Side · P12 back to General Side · G04',
    );
    go("var put = putBack(lib, [moved], '2026-12-23T09:00:00.000Z')");
    assert.equal(
      go(
        "JSON.stringify([put.next.records[0].data['Shelf Area'], put.next.records[0].data['Shelf Code'], put.done.length, put.left.length])",
      ),
      '["General Side","G04",1,0]',
    );
    assert.equal(
      go('JSON.stringify(put.next.history.at(-1))'),
      '{"id":"a","action":"move shelf","at":"2026-12-23T09:00:00.000Z","before":"Pretty Side · P12","after":"General Side · G04"}',
    );
    assert.equal(go("lib.records[0].data['Shelf Code']"), 'P12');
    // Once it is back, the same move has nothing left to put back, and says why.
    assert.equal(
      go('backPlan(put.next, moved).refused'),
      'Dune has moved again since: it is at General Side · G04 now.',
    );
    assert.equal(go('putBack(put.next, [moved], "t").next'), null);
    // A place no other book stands at is read from its words; Misplaced has no code.
    go(
      "var place = (words) => { const l = structuredClone(lib); placeCopy(l, l.records[0], words); return JSON.stringify([l.records[0].data['Shelf Area'], l.records[0].data['Shelf Code']]); }",
    );
    assert.equal(go("place('Pretty Side · P03')"), '["Pretty Side","P03"]');
    assert.equal(go("place('Misplaced')"), '["Misplaced",null]');
    assert.equal(go("place('General Side')"), '["General Side",null]');
    assert.equal(go("place('B7')"), '["","B7"]');
    assert.equal(go("place('Shelf unrecorded')"), '["",""]');
    // An entry about a copy in the Archive, about nothing, or of a kind never put back.
    assert.equal(
      go(
        "backPlan(lib, { id: 'c', action: 'move shelf', before: 'X', after: 'General Side · G04' }).refused",
      ),
      'Persuasion is in the Archive now.',
    );
    assert.equal(
      go(
        "String(backPlan(lib, { id: 'zz', action: 'move shelf', before: 'X', after: 'Y' })) + String(backPlan(lib, { id: 'a', action: 'shelf check' })) + String(backPlan(lib, { action: 'undo' })) + String(backPlan(lib, { id: 'a', action: 'edit item' }))",
      ),
      'nullnullnullnull',
    );

    // An edit goes back field by field, unless one of them has been changed again.
    go(
      "var edited = { id: 'a', action: 'edit', at: '2026-12-11T10:00:00.000Z', before: { Title: 'Dune', Binding: 'Paperback' }, after: { Title: 'Dune', Binding: 'Hardcover', Genre: 'SF' } }",
    );
    assert.equal(
      go('String(backPlan(lib, edited).refused)'),
      'Dune has been edited again since (Genre).',
    );
    go("lib.records[0].data.Genre = 'SF'");
    assert.equal(go('backPlan(lib, edited).words'), 'Change Binding, Genre of Dune back');
    go("var unedited = putBack(lib, [edited], '2026-12-23T09:00:00.000Z').next");
    assert.equal(
      go('JSON.stringify(unedited.records[0].data)'),
      '{"Title":"Dune","Shelf Area":"Pretty Side","Shelf Code":"P12","Binding":"Paperback"}',
    );
    assert.equal(
      go(
        "unedited.history.at(-1).action + ' ' + unedited.history.at(-1).before.Binding + '>' + unedited.history.at(-1).after.Binding",
      ),
      'edit Hardcover>Paperback',
    );
    assert.equal(
      go(
        "backPlan(lib, { id: 'b', action: 'edit', before: { Title: 'Emma!' }, after: { Title: 'Emma' } }).words",
      ),
      'Change the Title of Emma back to “Emma!”',
    );

    // A loan taken back, a return undone, and a due day set back.
    go(
      "var lent = { id: 'f', action: 'lend', at: '2026-12-01T10:00:00.000Z', after: { borrower: 'Sam', date: '2026-12-01' } }",
    );
    assert.equal(go('backPlan(lib, lent).words'), 'Take Lent Out back from Sam');
    go("var home = putBack(lib, [lent], '2026-12-23T09:00:00.000Z').next");
    assert.equal(
      go(
        "String(home.records[5].loan) + ' ' + home.history.at(-1).action + ' ' + home.history.at(-1).before.borrower",
      ),
      'undefined return Sam',
    );
    assert.equal(go('backPlan(home, lent).refused'), 'Lent Out has come back since.');
    assert.equal(
      go(
        "backPlan(lib, { id: 'f', action: 'lend', after: { borrower: 'Ann', date: '2026-10-01' } }).refused",
      ),
      'Lent Out has been lent again since.',
    );
    go(
      "var came = { id: 'f', action: 'return', at: '2026-12-23T09:00:00.000Z', before: { borrower: 'Sam', date: '2026-12-01', due: '2026-12-15' }, after: null }",
    );
    assert.equal(
      go('backPlan(home, came).words'),
      'Put Lent Out back on loan to Sam, as lent 2026-12-01',
    );
    go("var out = putBack(home, [came], '2026-12-23T10:00:00.000Z').next");
    assert.equal(
      go("JSON.stringify(out.records[5].loan) + ' ' + out.history.at(-1).action"),
      '{"borrower":"Sam","date":"2026-12-01","due":"2026-12-15"} lend',
    );
    assert.equal(go('backPlan(lib, came).refused'), 'Lent Out is out on loan to Sam now.');
    go(
      "var due = { id: 'f', action: 'loan due date', before: { borrower: 'Sam', date: '2026-12-01' }, after: { borrower: 'Sam', date: '2026-12-01', due: '2026-12-15' } }",
    );
    assert.equal(go('backPlan(lib, due).words'), 'Take the day it is due back off Lent Out');
    assert.equal(
      go("JSON.stringify(putBack(lib, [due], 't').next.records[5].loan)"),
      '{"borrower":"Sam","date":"2026-12-01"}',
    );
    assert.equal(
      go(
        "backPlan(lib, { id: 'f', action: 'loan due date', before: { borrower: 'Sam', date: '2026-12-01', due: '2026-12-08' }, after: { borrower: 'Sam', date: '2026-12-01', due: '2026-12-15' } }).words",
      ),
      'Make Lent Out due back 2026-12-08 again',
    );
    assert.equal(
      go(
        "backPlan(lib, { ...due, after: { borrower: 'Sam', date: '2026-12-01', due: '2026-12-20' } }).refused",
      ),
      'The day Lent Out is due back has been changed again since.',
    );

    // Archiving and adding, each undone by the other.
    assert.equal(
      go('backPlan(lib, lib.history[1]).words'),
      'Bring Persuasion back from the Archive',
    );
    assert.equal(go("putBack(lib, [lib.history[1]], 't').next.history.at(-1).action"), 'restore');
    assert.equal(
      go("backPlan(lib, { id: 'a', action: 'archive' }).refused"),
      'Dune is already back.',
    );
    assert.equal(
      go("backPlan(lib, { id: 'a', action: 'add', before: null, after: {} }).words"),
      'Put Dune in the Archive',
    );
    assert.equal(
      go("backPlan(lib, { id: 'f', action: 'add' }).refused"),
      'Lent Out is out on loan to Sam.',
    );
    assert.equal(
      go("backPlan(lib, { id: 'c', action: 'restore' }).refused"),
      'Persuasion is already in the Archive.',
    );
    // Only the latest leaving or coming back is put back: one copy, one such button.
    assert.equal(
      go('backPlan(lib, lib.history[0]).refused'),
      'Persuasion has been archived again since.',
    );
    assert.equal(
      go("backPlan(back, { id: 'c', action: 'add', at: '2026-10-01T10:00:00.000Z' }).refused"),
      'Persuasion has been to the Archive and back since.',
    );
    assert.equal(go('backPlan(back, back.history.at(-1)).words'), 'Put Persuasion in the Archive');

    // What a reader said, put back as it was, unless they have said something else since.
    go(`lib.records[1].readers = [{ name: 'Ann', status: 'Finished', rating: 5 }, { name: 'Ben', status: 'Reading' }];
      var noted = { id: 'b', action: 'reader note', before: [{ name: 'Ann', status: 'Reading' }, { name: 'Ben', status: 'Reading' }], after: [{ name: 'Ben', status: 'Reading' }, { rating: 5, status: 'Finished', name: 'Ann' }] }`);
    assert.equal(go('backPlan(lib, noted).words'), 'Put what Ann said about Emma back as it was');
    go("var unsaid = putBack(lib, [noted], 't').next");
    assert.equal(
      go('JSON.stringify(unsaid.records[1].readers)'),
      '[{"name":"Ben","status":"Reading"},{"name":"Ann","status":"Reading"}]',
    );
    assert.equal(
      go("unsaid.history.at(-1).action + ' ' + unsaid.history.at(-1).before.length"),
      'reader note 2',
    );
    go('lib.records[1].readers[0].rating = 3');
    assert.equal(
      go('backPlan(lib, noted).refused'),
      'Ann has said something else about Emma since.',
    );
    // A reader who had said nothing before says nothing again.
    go("lib.records[1].readers = [{ name: 'Cy', status: 'Want to read' }]");
    assert.equal(
      go(
        "JSON.stringify(putBack(lib, [{ id: 'b', action: 'reader note', before: [], after: [{ name: 'Cy', status: 'Want to read' }] }], 't').next.records[1].readers)",
      ),
      '[]',
    );

    // Several at once: each against the library as the ones before left it, and what
    // cannot be put back is said, not guessed.
    go(
      "var many = putBack(lib, [moved, lent, { id: 'c', action: 'move shelf', before: 'X', after: 'Y' }, { id: 'a', action: 'shelf check' }], 't')",
    );
    assert.equal(
      go('many.done.join("|")'),
      'Move Dune from Pretty Side · P12 back to General Side · G04|Take Lent Out back from Sam',
    );
    assert.equal(go('many.left.join("|")'), 'Persuasion is in the Archive now.');
    assert.equal(go('many.next.history.length - lib.history.length'), 2);
    // In the library itself: the button under a line, and the change going through.
    go('var first = active().find((r) => !r.loan); var was = homeShelf(first)');
    go(
      "var entry = { id: first.id, action: 'move shelf', at: '2026-12-10T10:00:00.000Z', before: 'Nowhere Side · Z01', after: was }",
    );
    assert.match(
      go("backButton({ key: 'k1', entries: [entry] })"),
      /data-back="k1">Put it back<\/button>$/,
    );
    assert.equal(go("backButton({ key: 'k2', entries: [{ ...entry, after: 'Elsewhere' }] })"), '');
    assert.equal(
      go(
        "backButton({ key: 'k3', entries: [entry, { ...entry, id: 'nobody' }] }).includes('>Put 1 back<')",
      ),
      true,
    );
    go(
      'var before = state.history.length; var res = putBack(state, [entry], new Date().toISOString())',
    );
    assert.equal(go("commit(res.next, 'putting back of 1 change', res.done[0] + ': done.')"), true);
    assert.equal(
      go('homeShelf(state.records.find((r) => r.id === first.id))'),
      'Nowhere Side · Z01',
    );
    assert.equal(go('state.history.length - before'), 1);
    assert.equal(go("backButton({ key: 'k1', entries: [entry] })"), '');

    // Backups: how long ago, how much has changed since, and when it is time for another.
    go(`var hist = (n, from) => Array.from({ length: n }, (x, i) => ({ id: 'a', action: 'edit', at: new Date(Date.parse(from) + i * 60000).toISOString() }));
      var now = Date.parse('2026-12-23T12:00:00.000Z')`);
    assert.equal(
      go('JSON.stringify(backupStanding(null, [], now))'),
      '{"at":"","days":null,"changes":0,"due":false}',
    );
    // A catalog update's entries carry a plain day and are not changes made on a device.
    assert.equal(
      go(
        "JSON.stringify(backupStanding(undefined, [...hist(24, '2026-12-01T00:00:00.000Z'), { at: '2026-12-05' }, null], now))",
      ),
      '{"at":"","days":null,"changes":24,"due":false}',
    );
    assert.equal(go("backupStanding({}, hist(25, '2026-12-01T00:00:00.000Z'), now).due"), true);
    go("var b = { at: '2026-11-20T12:00:00.000Z' }");
    assert.equal(
      go(
        "JSON.stringify(backupStanding(b, [...hist(10, '2026-11-01T00:00:00.000Z'), ...hist(30, '2026-12-01T00:00:00.000Z')], now))",
      ),
      '{"at":"2026-11-20T12:00:00.000Z","days":33,"changes":30,"due":true}',
    );
    assert.equal(go("backupStanding(b, hist(24, '2026-12-01T00:00:00.000Z'), now).due"), false);
    assert.equal(
      go(
        "backupStanding({ at: '2026-12-01T12:00:00.000Z' }, hist(299, '2026-12-02T00:00:00.000Z'), now).due",
      ),
      false,
    );
    assert.equal(
      go(
        "backupStanding({ at: '2026-12-01T12:00:00.000Z' }, hist(300, '2026-12-02T00:00:00.000Z'), now).due",
      ),
      true,
    );
    assert.equal(go("backupStanding({ at: 'nonsense' }, [], now).at"), '');
    assert.equal(
      go("backupWords({ at: '', changes: 0 })"),
      'This device has no backup on record yet.',
    );
    assert.equal(
      go("backupWords({ at: '', changes: 1 })"),
      'This device has no backup on record yet. The library’s history holds 1 change.',
    );
    assert.equal(
      go("backupWords({ at: 'x', changes: 214 }, () => '3 December')"),
      'The last backup from this device was on 3 December: 214 changes since.',
    );
    assert.equal(
      go("backupWords({ at: 'x', changes: 0 }, () => '3 December')"),
      'The last backup from this device was on 3 December, and nothing has changed since.',
    );

    // The password's last day: fine, two weeks or less to go, or gone.
    assert.equal(
      go("JSON.stringify(passwordStanding('2027-01-07', '2026-12-23'))"),
      '{"day":"2027-01-07","left":15,"level":"fine"}',
    );
    assert.equal(
      go("JSON.stringify(passwordStanding('2027-01-06', '2026-12-23'))"),
      '{"day":"2027-01-06","left":14,"level":"soon"}',
    );
    assert.equal(
      go(
        "passwordStanding('2026-12-23', '2026-12-23').level + passwordStanding('2026-12-22', '2026-12-23').level",
      ),
      'soongone',
    );
    assert.equal(
      go(
        "String(passwordStanding('', '2026-12-23')) + String(passwordStanding('soon', '2026-12-23')) + String(passwordStanding(undefined, '2026-12-23'))",
      ),
      'nullnullnull',
    );
    go('var pw = (day) => passwordWords(passwordStanding(day, "2026-12-23"), (d) => d)');
    assert.equal(
      go('passwordWords(null)'),
      'This device has not been told when its password runs out.',
    );
    assert.equal(go("pw('2027-03-01')"), 'This device’s password is good until 2027-03-01.');
    assert.equal(
      go("pw('2026-12-28')"),
      'This device’s password runs out in 5 days, on 2026-12-28.',
    );
    assert.equal(
      go("pw('2026-12-24')"),
      'This device’s password runs out tomorrow, on 2026-12-24.',
    );
    assert.equal(go("pw('2026-12-23')"), 'This device’s password runs out today.');
    assert.equal(
      go("pw('2026-12-01')"),
      'This device’s password ran out on 2026-12-01. It needs a new one to sync.',
    );

    // The check-up: every line in order.
    go(`var well = {
      kid: false,
      sync: { signedIn: true, unreachable: false, error: '', waiting: 0, last: '2 minutes ago' },
      newer: false, version: '23 December',
      backup: { at: 'x', days: 2, changes: 3, due: false }, backupQuiet: false,
      password: passwordStanding('2027-03-01', '2026-12-23'),
      space: { total: 31744000, share: 0.03 }, kept: true, code: true, notes: 0, overdue: 0, loose: 0,
    }; var marks = (facts) => checkupLines(facts, { backup: () => 'D' }).map((l) => l.key + ':' + l.state).join()`);
    assert.equal(
      go('marks(well)'),
      'sync:good,version:good,backup:good,password:good,space:good,kept:good,code:good,loose:good',
    );
    assert.equal(
      go('checkupWords(checkupLines(well)) + " " + checkupNeeds(checkupLines(well))'),
      'Everything is in order 0',
    );
    assert.equal(
      go('checkupLines(well)[0].words'),
      'What is on this device has reached the family’s library, last checked 2 minutes ago.',
    );
    // And with everything amiss. What only a parent can mend is told, not counted.
    go(`var ill = {
      kid: false,
      sync: { signedIn: true, unreachable: false, error: 'GitHub did not accept this password.', waiting: 2 },
      newer: true, version: '1 December',
      backup: { at: '', days: null, changes: 40, due: true }, backupQuiet: false,
      password: passwordStanding('2026-12-28', '2026-12-23'),
      space: { total: 9e8, share: 0.84 }, kept: false, code: false, notes: 2, overdue: 1, loose: 7, looseWords: '4 possible doubles',
    }`);
    assert.equal(
      go('marks(ill)'),
      'sync:look,version:look,backup:look,password:look,space:look,kept:note,code:note,notes:note,overdue:note,loose:note',
    );
    assert.equal(go('checkupWords(checkupLines(ill))'), '5 things need you');
    assert.equal(
      go("checkupLines(ill).map((l) => l.label).join('|')"),
      'Open sharing|Take it now|Back up now|How to replace it|See the largest photos|Ask it to keep it|Set one|Open the home page|Open the loans|Open Loose ends',
    );
    assert.equal(
      go('checkupLines(ill).map((l) => l.go || l.act).join()'),
      'backup,reload,backup,backup,backup,persist,profile,home,loans,tidy',
    );
    // A device told not to ask for backups still says how it stands, without counting it.
    assert.equal(go("marks({ ...ill, backupQuiet: true }).includes('backup:note')"), true);
    assert.equal(go('checkupWords(checkupLines({ ...well, newer: true }))'), '1 thing needs you');
    // Offline, waiting, and not signed in.
    assert.equal(
      go(
        "checkupLines({ ...well, sync: { signedIn: true, unreachable: true, error: 'x', waiting: 3 } })[0].words",
      ),
      '3 changes wait on this device and are sent when it is back online.',
    );
    assert.equal(
      go('checkupLines({ ...well, sync: { signedIn: true, waiting: 1 } })[0].title'),
      '1 change waiting to be sent',
    );
    assert.equal(
      go('checkupLines({ ...well, sync: { signedIn: false, waiting: 1 } })[0].state'),
      'look',
    );
    // A day never told is worth knowing; space not measured yet likewise.
    assert.equal(
      go('marks({ ...well, password: null, space: null, kept: null, loose: null })'),
      'sync:good,version:good,backup:good,password:note,space:note,code:good',
    );
    // A kid's device has the lines about the device and no more.
    assert.equal(
      go('marks({ ...ill, kid: true })'),
      'sync:look,version:look,password:look,space:look,kept:note',
    );
    assert.equal(
      go('marks({ ...well, kid: true, space: null })'),
      'sync:good,version:good,password:good,kept:good',
    );
    // From the library itself: nothing breaks, and a device that has never made a backup
    // of a library with a history is told so on its home page.
    assert.equal(go('checkupLines(checkupFacts(true)).length > 4'), true);
    go('deviceVault.prefs.backupQuiet = false; deviceVault.prefs.backup = null');
    go(
      "var busy = structuredClone(state); busy.history.push(...hist(30, '2026-12-01T00:00:00.000Z')); commit(busy)",
    );
    assert.match(
      go('keepingPanel()'),
      /Time for a backup\.<\/strong> This device has no backup on record yet\. .*data-keep="backup"/,
    );
    go('deviceVault.prefs.backupQuiet = true');
    assert.equal(go('keepingPanel()'), '');
    go(
      'deviceVault.prefs.backupQuiet = false; deviceVault.prefs.backup = { at: new Date().toISOString() }',
    );
    assert.equal(go('keepingPanel()'), '');
    go('deviceVault.prefs.passwordDay = dayAfter(todayForLoan(), 3)');
    assert.match(go('keepingPanel()'), /runs out in 3 days, on .*How to replace it/);
    console.log(
      'PASS: the Archive and a copy brought back, one past change put back and when it no longer can be, backups and the password’s last day, and the check-up.',
    );
  }

  // ---- Movement and touch: the rail, the run of a copy's page, swipes, the peek, moments ----
  {
    const x = withCatalog();
    x.load(...everyPage.slice(0, everyPage.indexOf('space.js')), 'photo-sync.js');
    x.load(...everyPage.slice(everyPage.indexOf('space.js')));
    const go = x.run;
    go('var bk = (id, data = {}, more = {}) => ({ id, data: { Title: id, ...data }, ...more })');
    // The rail files a copy under its shelf, or the first letter of its title or author.
    assert.equal(go("railKey(bk('a', { Title: 'Éowyn' }), 'title')"), 'E');
    assert.equal(go("railKey(bk('a', { Title: '1984' }), 'title')"), '#');
    assert.equal(go("railKey(bk('a', { Author: ' le Guin' }), 'author')"), 'L');
    assert.equal(go("railKey(bk('a', {}), 'author')"), '–');
    assert.equal(go("railKey(bk('a', { 'Shelf Code': 'P08' }), 'shelf')"), 'P08');
    assert.equal(go("railKey(bk('a', {}), 'shelf')"), '–');
    assert.equal(go("railKey(bk('a', {}), 'rating')"), '');
    go(
      "var fruit = ['Apple', 'Avocado', 'Banana', 'banjo', 'Cherry', 'Date', 'Date 2'].map((t) => bk(t))",
    );
    assert.equal(go("railMarks(fruit, 'title').map((m) => m.label + m.at).join()"), 'A0,B2,C4,D5');
    // Nothing to file under, or only one mark: no rail.
    assert.equal(go("railMarks(fruit, 'rating').length"), 0);
    assert.equal(go("railMarks(fruit.slice(0, 2), 'title').length"), 0);
    // Of too many shelves an even choice is shown, the first and the last among them.
    go(
      "var rows = Array.from({ length: 80 }, (_, i) => bk('c' + i, { 'Shelf Code': 'G' + String(Math.floor(i / 2) + 1).padStart(2, '0') }))",
    );
    assert.equal(go("railMarks(rows, 'shelf', 100).length"), 40);
    assert.equal(
      go("railMarks(rows, 'shelf', 8).map((m) => m.label).join()"),
      'G01,G07,G12,G18,G23,G29,G34,G40',
    );
    assert.equal(
      go("railMarks(rows, 'shelf', 8).map((m) => m.at).join()"),
      '0,12,22,34,44,56,66,78',
    );
    go("var marks = railMarks(fruit, 'title')");
    assert.equal(
      go('[0, 1, 2, 3, 4, 6, 99].map((at) => railMarkAt(marks, at)).join()'),
      '0,0,1,1,2,3,3',
    );
    assert.equal(go('railMarkAt([{ label: "B", at: 3 }], 1)'), -1);

    // A copy's page knows where it stands in the list it was opened from.
    assert.equal(
      go("JSON.stringify(runPlace(['a', 'b', 'c'], 'b'))"),
      '{"at":1,"before":"a","after":"c"}',
    );
    assert.equal(
      go("JSON.stringify(runPlace(['a', 'b', 'c'], 'a'))"),
      '{"at":0,"before":"","after":"b"}',
    );
    assert.equal(
      go("JSON.stringify(runPlace(['a', 'b', 'c'], 'c'))"),
      '{"at":2,"before":"b","after":""}',
    );
    assert.equal(
      go("JSON.stringify(runPlace(['a', 'b'], 'z'))"),
      '{"at":-1,"before":"","after":""}',
    );
    assert.equal(go("JSON.stringify(runPlace([], 'z'))"), '{"at":-1,"before":"","after":""}');

    // A row follows a finger only the way it has something to do, and only so far.
    assert.equal(go('[swipeReach(40, true, true), swipeReach(-40, true, true)].join()'), '40,-40');
    assert.equal(go('[swipeReach(40, false, true), swipeReach(-40, true, false)].join()'), '0,0');
    assert.equal(
      go('[swipeReach(900, true, true), swipeReach(-900, true, true)].join()'),
      '150,-150',
    );
    assert.equal(go('swipeNeed < swipeMost'), true);
    assert.equal(go('[pullReach(-30), pullReach(100), pullReach(9000)].join()'), '0,50,124');
    assert.equal(go('pullReach(pullNeed * 2) >= pullNeed'), true);
    assert.equal(
      go('swipeRules.map((r) => r.row).join()'),
      '#loan-list li,.wish-card,.list-row,.tidy-row,.today-row,.book-tile.has-action,.one-card',
    );

    // The peek offers what the device may do with the copy.
    assert.equal(
      go("peekActions(bk('a', { 'Shelf Area': 'Pretty Side', 'Shelf Code': 'P08' }), true).join()"),
      'open,heart,bookmark,lists,lend,map,move',
    );
    assert.equal(
      go(
        "peekActions(bk('a', { 'Shelf Area': 'Pretty Side', 'Shelf Code': 'P08' }, { loan: { borrower: 'Sam' } }), true).join()",
      ),
      'open,heart,bookmark,lists,return,map,move',
    );
    // A kid's device lends, returns and moves nothing.
    assert.equal(
      go(
        "peekActions(bk('a', { 'Shelf Area': 'Pretty Side', 'Shelf Code': 'P08' }), false).join()",
      ),
      'open,heart,bookmark,lists,map',
    );
    // A game has no place on a bookcase; an archived copy only has its page.
    assert.equal(
      go("peekActions(bk('a', {}, { collectionId: 'games' }), true).join()"),
      'open,heart,bookmark,lists,lend,move',
    );
    assert.equal(go("peekActions(bk('a', {}, { deleted: true }), true).join()"), 'open');
    assert.equal(go('peekActions(null, true).join()'), 'open');

    // What a save added to the history says whether there is something to mark.
    go(`var was = { history: [{ action: 'edit', id: 'a' }] };
      var now = { history: [...was.history,
        { action: 'reader note', id: 'a', at: '2026-12-25T10:00:00.000Z', before: [], after: [{ name: 'Ben', status: 'Finished' }] },
        { action: 'reader note', id: 'b', at: '2026-12-25T10:00:01.000Z', before: [{ name: 'Ben', status: 'Finished' }], after: [{ name: 'ben', status: 'Finished', rating: 4 }] },
        { action: 'reader note', id: 'c', at: '2026-12-25T10:00:02.000Z', before: [{ name: 'Ben', status: 'Reading' }], after: [{ name: 'Ben', status: 'Want to read' }] },
        { action: 'shelf check', location: 'Pretty Side · P08', present: ['a', 'b'], loaned: ['c'], missing: [] },
        { action: 'move', id: 'a' }] }`);
    assert.equal(
      go(
        "momentsIn(was, now).map((m) => m.kind + ':' + (m.id || m.location) + ':' + (m.reader || m.present + '/' + m.missing)).join('|')",
      ),
      'finished:a:Ben|shelf:Pretty Side · P08:2/0',
    );
    // Undone, or nothing new: no moment.
    assert.equal(
      go('momentsIn(now, was).length + momentsIn(now, now).length + momentsIn({}, {}).length'),
      0,
    );

    // A series is read through when every volume on the shelves has a copy the reader finished.
    go(`var done = (name) => ({ readers: [{ name, status: 'Finished' }] });
      var saga = [
        bk('one', { Series: 'Saga', 'Series #': '1' }, done('Ben')),
        bk('two', { Series: 'Saga', 'Series #': '2' }),
        bk('two-b', { Series: 'Saga', 'Series #': '2' }, done('ben ')),
        bk('solo', { Series: 'Alone', 'Series #': '1' }, done('Ben')),
        bk('other', {})]`);
    assert.equal(go("seriesReadThrough(saga, 'Saga', 'Ben')"), true);
    assert.equal(go("seriesReadThrough(saga, 'Saga', 'Ann')"), false);
    assert.equal(go("seriesReadThrough(saga.slice(0, 2), 'Saga', 'Ben')"), false);
    // One volume is not a series read through, and no series is none.
    assert.equal(go("seriesReadThrough(saga, 'Alone', 'Ben')"), false);
    assert.equal(go("seriesReadThrough(saga, '', 'Ben')"), false);

    // What the card says.
    go(
      "var fin = (id, at = '2026-12-25T10:00:00.000Z') => ({ kind: 'finished', id, reader: 'Ben', at })",
    );
    assert.equal(
      go("JSON.stringify(momentWords([fin('other')], saga))"),
      '{"title":"Finished!","lines":["other"],"ring":null,"big":false}',
    );
    assert.equal(
      go(
        "momentWords([fin('two-b')], saga).lines.join('|') + ':' + momentWords([fin('two-b')], saga).big",
      ),
      'two-b|That is every Saga book on the shelves.:true',
    );
    // A goal: the ring runs from where it stood, and reaching it is said once.
    go(
      "var goalAt = (done) => () => [{ set: '', done, target: 3, things: 'books', word: 'finished' }]",
    );
    assert.equal(
      go("JSON.stringify(momentWords([fin('other')], saga, goalAt(2), 2026))"),
      '{"title":"Finished!","lines":["other","2 of 3 books this year."],"ring":{"from":1,"done":2,"target":3,"things":"books"},"big":false}',
    );
    assert.equal(
      go(
        "momentWords([fin('other')], saga, goalAt(3), 2026).lines[1] + ':' + momentWords([fin('other')], saga, goalAt(3), 2026).big",
      ),
      'Goal reached: 3 books this year.:true',
    );
    assert.equal(
      go("momentWords([fin('other')], saga, goalAt(4), 2026).lines[1]"),
      '4 of 3 books this year.',
    );
    // A finish written down for a year gone by is no part of this year's goal.
    assert.equal(
      go("momentWords([fin('other', '2019-06-01T00:00:00.000Z')], saga, goalAt(2), 2026).ring"),
      null,
    );
    // Several at once, and a copy that is gone.
    assert.equal(go("momentWords([fin('one'), fin('other')], saga).title"), '2 finished');
    assert.equal(go("momentWords([fin('nobody')], saga)"), null);
    assert.equal(go('momentWords([], saga)'), null);
    go(
      "var chk = (present, missing, location = 'Pretty Side · P08') => ({ kind: 'shelf', location, present, missing })",
    );
    assert.equal(
      go('JSON.stringify(momentWords([chk(14, 0)], saga))'),
      '{"title":"Shelf checked","lines":["Pretty Side · P08","All 14 are here."],"ring":null,"big":false}',
    );
    assert.equal(go('momentWords([chk(12, 2)], saga).lines[1]'), '12 of 14 found.');
    assert.equal(go('momentWords([chk(1, 0)], saga).lines[1]'), 'The one book is here.');
    assert.equal(go('momentWords([chk(0, 0)], saga).lines[1]'), 'It stands empty.');
    assert.equal(
      go(
        "momentWords([chk(5, 0), chk(4, 1)], saga).title + '|' + momentWords([chk(5, 0), chk(4, 1)], saga).lines.join('|')",
      ),
      '2 shelves checked|9 of 10 found.',
    );
    // A number counts up to exactly what it says, never past it and never backwards.
    assert.equal(go('countSteps(0, 589, 20).at(-1)'), 589);
    assert.equal(go('countSteps(0, 589, 20).length'), 20);
    assert.equal(
      go('countSteps(0, 589, 20).every((n, i, all) => n <= 589 && (!i || n >= all[i - 1]))'),
      true,
    );
    assert.equal(go('countSteps(7, 3, 4).join()'), '5,4,3,3');
    assert.equal(go('countSteps(2, 3, 0).join()'), '3');

    // The library itself: finishing a book through the app is a moment, and what another
    // device did is not; the collection says how much of itself it shows.
    go('var shownMoments = []; showMoment = (words) => shownMoments.push(words)');
    go(
      "var first = lendable().find((r) => !r.collectionId); setReaderStatus(first.id, 'Ben', 'Finished')",
    );
    assert.equal(go('shownMoments.length + ":" + shownMoments[0].title'), '1:Finished!');
    go("setReaderStatus(first.id, 'Ben', '')");
    assert.equal(go('shownMoments.length'), 1);
    go(
      "var far = structuredClone(state); far.history.push({ action: 'shelf check', at: new Date().toISOString(), location: 'x', present: [], loaned: [], missing: [] }); commit(far, '', '', true)",
    );
    assert.equal(go('shownMoments.length'), 1);
    console.log(
      'PASS: the rail’s marks and where a reader is among them, the list a copy’s page was opened from, how far a swipe and a pull go, what a peek offers on a parent’s device and a kid’s, and what earns a celebration.',
    );
  }

  // ---- Loans as cards, Loose ends one at a time, and the switches for touch ----
  {
    const x = withCatalog();
    x.load(...everyPage.slice(0, everyPage.indexOf('space.js')), 'photo-sync.js');
    x.load(...everyPage.slice(everyPage.indexOf('space.js')));
    const go = x.run;
    go('var bk = (id, data = {}, more = {}) => ({ id, data: { Title: id, ...data }, ...more })');
    go('var plain = (day) => day');
    go("var lent = (date, due) => ({ borrower: 'Sam', date, ...(due ? { due } : {}) })");
    // How a loan stands against its due date, in a tone and in words.
    const standing = (due) =>
      go(
        "JSON.stringify(Object.values(dueStanding(lent('2026-12-01'" +
          (due ? ", '" + due + "'" : '') +
          "), '2026-12-10', plain)))",
      );
    assert.equal(standing(''), '["open","No due date"]');
    assert.equal(standing('2026-12-09'), '["late","1 day late"]');
    assert.equal(standing('2026-12-03'), '["late","7 days late"]');
    assert.equal(standing('2026-12-10'), '["soon","Due today"]');
    assert.equal(standing('2026-12-11'), '["soon","Due tomorrow"]');
    assert.equal(standing('2026-12-13'), '["soon","Due in 3 days"]');
    assert.equal(standing('2026-12-14'), '["fine","Due 2026-12-14"]');
    // More time runs from the due date while that is ahead, and from today once it is not.
    assert.equal(go("dueLater(lent('2026-12-01', '2026-12-20'), '2026-12-10')"), '2027-01-03');
    assert.equal(go("dueLater(lent('2026-12-01', '2026-12-05'), '2026-12-10')"), '2026-12-24');
    assert.equal(go("dueLater(lent('2026-12-01'), '2026-12-10')"), '2026-12-24');
    assert.equal(go("dueLater(lent('2026-12-01'), '2026-12-10', 7)"), '2026-12-17');
    assert.equal(
      go(
        "['2026-12-01', '2026-12-09', '2026-12-10'].map((d) => loanOutWords(lent(d), '2026-12-10')).join()",
      ),
      'Out 9 days,Out 1 day,Lent today',
    );
    // A card has its three presses, and the date box only while a date is being picked.
    go("var out = bk('<b>', { Title: 'Tom & Jerry' }, { loan: lent('2026-12-01', '2026-12-05') })");
    go("var card = loanCard(out, '2026-12-10', false, plain)");
    assert.equal(
      go(
        "['data-return=', 'data-later=', 'data-pick=', 'data-due=', 'data-no-due='].map((a) => card.includes(a)).join()",
      ),
      'true,true,true,false,false',
    );
    assert.equal(go("card.includes('data-tone=\"late\"') && card.includes('5 days late')"), true);
    assert.equal(go("card.includes('Tom &amp; Jerry') && !card.includes('<b>')"), true);
    go("var picking = loanCard(out, '2026-12-10', true, plain)");
    assert.equal(
      go(
        "['data-return=', 'data-later=', 'data-pick=', 'data-due=', 'data-no-due='].map((a) => picking.includes(a)).join()",
      ),
      'false,false,true,true,true',
    );
    assert.equal(
      go(
        "loanCard(bk('a', {}, { loan: lent('2026-12-01') }), '2026-12-10', true, plain).includes('data-no-due=')",
      ),
      false,
    );
    // The people: whoever is late first, then whoever has something, then the rest.
    go(
      "var folk = [bk('a', {}, { loan: { borrower: 'Ann', date: '2026-12-01' } }), bk('b', {}, { loan: { borrower: 'Bo', date: '2026-11-01', due: '2026-11-20' } }), bk('c', {}, { loan: { borrower: 'bo ', date: '2026-12-02' } })]",
    );
    go(
      "var past = [{ id: 'z', action: 'lend', at: '2026-01-05T10:00:00.000Z', after: { borrower: 'Cy', date: '2026-01-05' } }]",
    );
    assert.equal(
      go(
        "peopleRows(folk, past, '2026-12-10').map((p) => p.name.trim() + ':' + p.out + ':' + p.late).join()",
      ),
      'bo:2:1,Ann:1:0,Cy:0:0',
    );
    assert.equal(
      go("peopleRows(folk, past, '2026-12-10').map((p) => personLine(p, p.late)).join('|')"),
      '2 out · 1 overdue|1 out|Nothing out · 1 borrowed in all',
    );

    // Loose ends: how far along, what waits, and whose turn it is.
    assert.equal(go('JSON.stringify(tidyProgress(40, 50))'), '{"most":50,"cleared":10}');
    assert.equal(go('JSON.stringify(tidyProgress(60, 50))'), '{"most":60,"cleared":0}');
    assert.equal(go('JSON.stringify(tidyProgress(40))'), '{"most":40,"cleared":0}');
    // Once clear, the count begins again from nothing.
    assert.equal(go('JSON.stringify(tidyProgress(0, 50))'), '{"most":0,"cleared":0}');
    assert.equal(go('tidyRing(5, 10).includes(\'stroke-dasharray="50.00 100"\')'), true);
    assert.equal(go("tidyRing(0, 10).includes('ring-mark')"), false);
    go(
      "var ends = { doubles: [[bk('d1'), bk('d2')]], unfinished: [{ area: 'Main Shelves', code: 'G01', ids: ['x', 'y'] }], unchecked: [{ area: 'Main Shelves', code: 'G02', count: 3 }], unscanned: [bk('u1', { 'Shelf Area': 'Main Shelves', 'Shelf Code': 'G03' })], misplaced: [bk('m1', { 'Shelf Area': 'Misplaced' }), bk('m2')], thin: [bk('copy-t1')], noIsbn: [bk('n1'), bk('n2')] }",
    );
    assert.equal(
      go('JSON.stringify(tidyCounts(ends))'),
      '{"doubles":1,"unfinished":2,"unscanned":1,"misplaced":2,"thin":1,"noIsbn":2}',
    );
    go('var queue = tidyQueue(ends)');
    // Everything that is counted waits its turn, and a missing ISBN, not being counted, does not.
    assert.equal(go('queue.length === looseEndCount(ends)'), true);
    assert.equal(go('queue.map((i) => i.kind).join()'), 'double,finish,scan,here,thin,place,place');
    assert.equal(go('new Set(queue.map((i) => i.key)).size'), 7);
    assert.equal(
      go('Object.values(tidyTurn(queue, new Set())).map((v) => v?.key ?? v).join()'),
      'double d1|d2,7,0',
    );
    assert.equal(
      go(
        'Object.values(tidyTurn(queue, new Set([queue[0].key, queue[2].key]))).map((v) => v?.key ?? v).join()',
      ),
      'finish Main Shelves|G01,5,2',
    );
    assert.equal(
      go('JSON.stringify(tidyTurn(queue, new Set(queue.map((i) => i.key))))'),
      '{"item":null,"waiting":0,"skipped":7}',
    );
    assert.equal(
      go('JSON.stringify(tidyTurn([], new Set()))'),
      '{"item":null,"waiting":0,"skipped":0}',
    );
    // The ones a press answers come before the books that need a shelf chosen.
    // Each card has the answer a swipe gives, and Skip; placing is never a swipe.
    go('var cards = Object.fromEntries(queue.map((i) => [i.kind, tidyOneCard(i)]))');
    assert.equal(
      go(
        "['double', 'finish', 'scan', 'here', 'place', 'thin'].map((k) => cards[k].includes('data-yes')).join()",
      ),
      'true,true,true,true,false,true',
    );
    // A thin entry's own title, tidied, is something to save before anything is looked up.
    assert.equal(go('/<button data-yes [^>]*data-save="copy-t1"/.test(cards.thin)'), true);
    assert.equal(go("Object.values(cards).every((c) => c.includes('data-one-skip='))"), true);
    assert.equal(
      go(
        "cards.double.includes('data-merge=\"d1|d2\"') && cards.double.includes('data-two=') && cards.here.includes('data-here=\"u1\"') && cards.here.includes('data-lost=') && cards.place.includes('data-place-form=\"m2\"') && cards.thin.includes('data-edit=')",
      ),
      true,
    );

    // What a finger may do is on until it is switched off, each kind by itself.
    assert.equal(go('touchKinds.map((k) => k[0]).join()'), 'swipe,peek,pull,moments');
    assert.equal(
      go("[touchOn('swipe', undefined), touchOn('swipe', {}), touchOn('swipe', 'no')].join()"),
      'true,true,true',
    );
    assert.equal(
      go("[touchOn('swipe', { swipe: false }), touchOn('peek', { swipe: false })].join()"),
      'false,true',
    );

    // Through the app itself: more time for a loan, and a celebration that is switched off.
    go(
      "var first = lendable().find((r) => !r.collectionId && !r.loan); saveLoans([first.id], newLoan('Sam', todayForLoan()))",
    );
    assert.equal(go('giveMoreTime(first.id)'), go('dayAfter(todayForLoan(), 14)'));
    assert.equal(
      go('state.records.find((r) => r.id === first.id).loan.due'),
      go('dayAfter(todayForLoan(), 14)'),
    );
    assert.equal(go('giveMoreTime(first.id)'), go('dayAfter(todayForLoan(), 28)'));
    assert.equal(
      go(
        "state.history.at(-1).action + ':' + state.history.at(-1).id === 'loan due date:' + first.id",
      ),
      true,
    );
    assert.equal(go("giveMoreTime('nothing-of-ours')"), '');
    go('var shownMoments = []; showMoment = (words) => shownMoments.push(words)');
    go("setTouch('moments', false)");
    assert.equal(go("touchOn('moments') + ':' + touchOn('swipe')"), 'false:true');
    go('var other = lendable().find((r) => !r.collectionId && r.id !== first.id)');
    go("setReaderStatus(other.id, 'Ben', 'Finished')");
    assert.equal(go('shownMoments.length'), 0);
    go(
      "setTouch('moments', true); setReaderStatus(other.id, 'Ben', ''); setReaderStatus(other.id, 'Ben', 'Finished')",
    );
    assert.equal(go("shownMoments.length + ':' + JSON.stringify(devicePref('touch'))"), '1:{}');
    console.log(
      'PASS: how a loan stands against its due date, what more time comes to, a loan as a card, the people and who is late, how far Loose ends has come, whose turn it is one at a time, and what a finger may do once a kind is switched off.',
    );
  }

  // ---- Reviews, recipes and other libraries ----------------------------------------
  {
    const x = withCatalog();
    x.load(...everyPage.slice(0, everyPage.indexOf('space.js')), 'photo-sync.js');
    x.load(...everyPage.slice(everyPage.indexOf('space.js')));
    const go = x.run;
    go('var said = []; toast = (words) => said.push(words); confirm = () => true');
    // What tells a catalog file from anything else is in boot.js, which the page runs first.
    go(script('boot.js').match(/function validCatalog\(c\) \{[\s\S]*?\n\}\n/)[0]);

    // A review is a reader's own words at more length, tidied and kept to a length.
    assert.equal(
      go("reviewText('  Loved it.\\r\\n\\r\\n\\r\\n\\r\\nTwice.  ')"),
      'Loved it.\n\nTwice.',
    );
    assert.equal(go("reviewText('x'.repeat(5000)).length"), 2000);
    go(
      "var book = lendable().find((r) => !r.collectionId); setReaderStatus(book.id, 'Ann', 'Finished'); setReaderRating(book.id, 'Ann', 4)",
    );
    assert.equal(
      go("setReaderReview(book.id, 'Ann', 'A slow start, then I could not stop.')"),
      true,
    );
    go(
      'var entry = () => state.records.find((r) => r.id === book.id).readers.find((n) => n.name === "Ann")',
    );
    assert.equal(
      go("[entry().status, entry().rating, entry().review].join('|')"),
      'Finished|4|A slow start, then I could not stop.',
    );
    assert.equal(go('validateBackup(structuredClone(state)).version'), 1);
    // Changing the rating or the status keeps the review, and the other way about.
    go("setReaderRating(book.id, 'Ann', 5); setReaderStatus(book.id, 'Ann', 'Reading')");
    assert.equal(
      go("entry().review + '|' + entry().rating + '|' + entry().status"),
      'A slow start, then I could not stop.|5|Reading',
    );
    // A review alone is enough to keep a reader's entry, and it goes when the review does.
    go("setReaderReview(book.id, 'Ben', 'Not for me.')");
    assert.equal(
      go('state.records.find((r) => r.id === book.id).readers.map((n) => n.name).join()'),
      'Ann,Ben',
    );
    go("setReaderReview(book.id, 'Ben', '   ')");
    assert.equal(
      go('state.records.find((r) => r.id === book.id).readers.map((n) => n.name).join()'),
      'Ann',
    );
    assert.equal(go("setReaderReview('no-such-copy', 'Ann', 'Words')"), false);
    // The reviews of a copy, this device's reader first; what is written is never markup.
    go("setReaderReview(book.id, 'Zed', '<b>Bold</b> claims & little else.')");
    assert.equal(
      go(
        "copyReviews(state.records.find((r) => r.id === book.id), 'Zed').map((n) => n.name + ':' + n.mine).join()",
      ),
      'Zed:true,Ann:false',
    );
    go("var drawn = reviewsHtml(state.records.find((r) => r.id === book.id), 'Zed', false)");
    assert.equal(
      go(
        "drawn.includes('&lt;b&gt;Bold&lt;/b&gt; claims &amp; little else.') && !drawn.includes('<b>Bold')",
      ),
      true,
    );
    assert.equal(go("drawn.includes('data-review-write') && !drawn.includes('<form')"), true);
    assert.equal(
      go(
        "reviewsHtml(state.records.find((r) => r.id === book.id), 'Zed', true).includes('name=\"review\"')",
      ),
      true,
    );
    // A device that is nobody's reads them and is offered nothing to write.
    assert.equal(
      go(
        "reviewsHtml(state.records.find((r) => r.id === book.id), '', false).includes('data-review-write')",
      ),
      false,
    );
    assert.equal(go("reviewsHtml({ id: 'n', data: {}, readers: [] }, '', false)"), '');
    assert.equal(
      go(
        "reviewIsLong('short') + ':' + reviewIsLong('x'.repeat(481)) + ':' + reviewIsLong('a\\n'.repeat(9))",
      ),
      'false:true:true',
    );
    // A review that is too long, or empty, is not a valid library.
    assert.throws(
      () =>
        go(
          "(() => { const s = structuredClone(state); s.records.find((r) => r.id === book.id).readers[0].review = 'x'.repeat(4001); validateBackup(s); })()",
        ),
      /Invalid reader notes/,
    );
    assert.throws(
      () =>
        go(
          "(() => { const s = structuredClone(state); s.records.find((r) => r.id === book.id).readers[0].review = ' '; validateBackup(s); })()",
        ),
      /Invalid reader notes/,
    );
    // A kid's device may review as its own reader, and not as someone else.
    assert.equal(
      go(
        "(() => { const s = structuredClone(state); s.records.find((r) => r.id === book.id).readers.find((n) => n.name === 'Ann').review = 'Mine.'; return kidRefuses(state, s, 'Ann'); })()",
      ),
      '',
    );
    assert.notEqual(
      go(
        "(() => { const s = structuredClone(state); s.records.find((r) => r.id === book.id).readers.find((n) => n.name === 'Ann').review = 'Not mine.'; return kidRefuses(state, s, 'Zed'); })()",
      ),
      '',
    );

    // ---- Recipes ----
    // The collection: text of several lines for what goes in and how it is made.
    go("var recipes = { ...templateSchema('recipes'), id: 'set-recipes' }");
    assert.equal(
      go(
        "recipes.name + '|' + recipes.icon + '|' + recipes.cover + '|' + recipes.fields.filter((f) => f.type === 'lines').map((f) => f.id).join()",
      ),
      'Recipes|recipe|cover|ingredients,method,notes',
    );
    assert.equal(
      go(
        "fieldTypes.includes('lines') + ':' + fieldTypeName('lines') + ':' + fieldTypeName('photo') + ':' + ('recipe' in collectionIcons) + ':' + doneWordsFor.recipe.done",
      ),
      'true:Long text:Photo:true:Made it',
    );
    assert.equal(
      go(
        'isRecipeSet(recipes) + ":" + isRecipeSet(templateSchema("games")) + ":" + isRecipeSet(undefined)',
      ),
      'true:false:false',
    );
    const k1 = 'item-photo/11111111-1111-4111-8111-111111111111',
      k2 = 'item-photo/22222222-2222-4222-8222-222222222222',
      k3 = 'item-photo/33333333-3333-4333-8333-333333333333';
    go(`var k1 = '${k1}', k2 = '${k2}', k3 = '${k3}'`);
    go(
      "var method = ['Dough:', '1. Mix the flour and water.', '- Knead for ten minutes.', '[photo:' + k1 + '] Smooth and springy', '', 'Bake:', 'Step 3: Bake until golden.'].join('\\n')",
    );
    // A method in parts: headings, steps without the numbers they were typed with, photos.
    assert.equal(
      go("recipeParts(method).map((p) => p.kind + '=' + (p.key ? 'K ' : '') + p.text).join(' / ')"),
      'head=Dough / item=Mix the flour and water. / item=Knead for ten minutes. / photo=K Smooth and springy / head=Bake / item=Bake until golden.',
    );
    assert.equal(go('photoKeysIn(method).join()'), k1);
    assert.equal(
      go(
        "photoKeysIn('No photos here.\\n[photo:nothing]').length + ':' + photoKeysIn(undefined).length",
      ),
      '0:0',
    );
    // A heading stands over something. A line with a colon and nothing under it before the
    // next heading or the end, as when every line was typed with one, is an ingredient or a
    // step itself, and it is written back as it was typed.
    go(
      "var told = (text) => recipeParts(text).map((p) => p.kind + '=' + p.text + (p.colon ? ':' : '')).join(' / ')",
    );
    assert.equal(go("told('1 whole egg:')"), 'item=1 whole egg:');
    assert.equal(
      go("told('Crack egg and cook in pan for 2 minutes:')"),
      'item=Crack egg and cook in pan for 2 minutes:',
    );
    assert.equal(
      go("told('Dough:\\n1. Mix.\\n2. Rest:\\nTo finish:')"),
      'head=Dough / item=Mix. / item=Rest: / item=To finish:',
    );
    assert.equal(
      go("told('Sauce:\\nTopping:\\n1 egg')"),
      'item=Sauce: / head=Topping / item=1 egg',
    );
    // A photo is not what a heading stands over; a step is, with a photo between them or not.
    assert.equal(go("told('Bake:\\n[photo:' + k1 + '] Golden')"), 'item=Bake: / photo=Golden');
    assert.equal(
      go("told('Bake:\\n[photo:' + k1 + '] Golden\\nBake until golden.')"),
      'head=Bake / photo=Golden / item=Bake until golden.',
    );
    assert.equal(
      go("recipeText(recipeParts('Dough:\\nMix.\\nRest:\\nTo finish:'))"),
      'Dough:\nMix.\nRest:\nTo finish:',
    );
    // So a photo set into such a method leaves its lines as they were typed.
    assert.equal(
      go("methodWithPhotos('Crack egg and cook in pan for 2 minutes:', undefined, [k2])"),
      'Crack egg and cook in pan for 2 minutes:\n[photo:' + k2 + ']',
    );
    // The form shows a photo's line as [Photo 1] and puts the photo back on saving.
    go('var shown = photoLinesShown(method)');
    assert.equal(
      go("shown.text.split('\\n')[3] + '|' + shown.keys.join()"),
      '[Photo 1] Smooth and springy|' + k1,
    );
    assert.equal(go("shown.text.includes('item-photo')"), false);
    assert.equal(
      go('photoLinesKept(shown.text, shown.keys) === method.replace("\\n\\n", "\\n\\n")'),
      true,
    );
    // Moved, its caption changed, a number that stands for nothing, and one named twice.
    assert.equal(
      go(
        "photoLinesKept('[Photo 1] First\\r\\nStir.\\n[photo 2]\\n[Photo 1] again\\n[Photo 9] none\\n\\n\\n\\nEnd.  ', [k1, k2])",
      ),
      `[photo:${k1}] First\nStir.\n[photo:${k2}]\n\nEnd.`,
    );
    assert.equal(go("photoLinesKept('Just words.', [])"), 'Just words.');
    // Photos put in where they were asked for, moved, captioned and taken out.
    assert.equal(
      go(
        "recipeParts(methodWithPhotos('One.\\nTwo.', 1, [k2, k3])).map((p) => p.kind[0] + (p.key ? p.key.slice(11, 12) : '')).join()",
      ),
      'i,p2,p3,i',
    );
    assert.equal(
      go("recipeParts(methodWithPhotos('One.', undefined, [k2])).map((p) => p.kind).join()"),
      'item,photo',
    );
    assert.equal(
      go("recipeParts(methodWithPhotos('', 0, [k2])).map((p) => p.kind).join()"),
      'photo',
    );
    go("var m2 = methodWithPhotos('One.\\nTwo.', 1, [k2])");
    assert.equal(
      go("recipeParts(methodPhotoChanged(m2, 1, 'up')).map((p) => p.kind).join()"),
      'photo,item,item',
    );
    assert.equal(
      go("recipeParts(methodPhotoChanged(m2, 1, 'down')).map((p) => p.kind).join()"),
      'item,item,photo',
    );
    assert.equal(
      go(
        "methodPhotoChanged(methodPhotoChanged(m2, 1, 'down'), 2, 'down') === methodPhotoChanged(m2, 1, 'down')",
      ),
      true,
    );
    assert.equal(
      go("methodPhotoChanged(m2, 1, 'caption', '  Ready   to roll ').split('\\n')[1]"),
      `[photo:${k2}] Ready to roll`,
    );
    assert.equal(go("methodPhotoChanged(m2, 1, 'remove')"), 'One.\nTwo.');
    // Something that is not a photo is left as it is.
    assert.equal(go("methodPhotoChanged(m2, 0, 'remove') === m2"), true);

    // The page. With no photos there is nothing where they would be.
    go(
      "var plain = { id: 'item-soup', collectionId: 'set-recipes', deleted: false, data: { Title: 'Leek <soup>', course: 'Main', serves: '4', time: '40 min', ingredients: 'Soup:\\n3 leeks\\n1 potato', method: 'Slice.\\nSimmer.' } }",
    );
    go('var sheet = recipeHtml(plain, recipes, { marks: false })');
    assert.equal(
      go(
        "['<img', 'recipe-hero', 'recipe-photo', 'step-slot', 'figure'].some((w) => sheet.includes(w))",
      ),
      false,
    );
    assert.equal(go("sheet.includes('Leek &lt;soup&gt;') && !sheet.includes('<soup>')"), true);
    assert.equal(
      go(
        "(sheet.match(/class=\"step\"/g) || []).length + ':' + (sheet.match(/data-tick=/g) || []).length + ':' + sheet.includes('has-both')",
      ),
      '2:2:true',
    );
    assert.equal(
      go("sheet.includes('<li><span>Serves</span> 4</li>') && sheet.includes('Recipes · Main')"),
      true,
    );
    // Nothing written yet says so, and offers the way to write it.
    assert.equal(
      go(
        "recipeHtml({ id: 'e', data: { Title: 'Empty' } }, recipes, { marks: false }).includes('Nothing is written for this one yet')",
      ),
      true,
    );
    // With photos: the dish across the top, and each photo at its step with its caption.
    go(
      "var rich = { id: 'item-bread', collectionId: 'set-recipes', deleted: false, data: { Title: 'Bread', cover: k3, ingredients: 'Flour', method: method, notes: 'Keeps two days.' } }",
    );
    go(
      "var urls = { [k1]: 'blob:one', [k3]: 'blob:three' }; sheet = recipeHtml(rich, recipes, { photoOf: (key) => urls[key] || '', marks: false })",
    );
    assert.equal(
      go(
        "sheet.includes('recipe-hero') && sheet.includes('src=\"blob:three\"') && sheet.includes('src=\"blob:one\"') && sheet.includes('<figcaption>Smooth and springy</figcaption>')",
      ),
      true,
    );
    assert.equal(
      go(
        "sheet.indexOf('Knead for ten minutes.') < sheet.indexOf('blob:one') && sheet.indexOf('blob:one') < sheet.indexOf('Bake until golden.')",
      ),
      true,
    );
    assert.equal(go("sheet.includes('Keeps two days.')"), true);
    // A photo that has not reached this device takes no room; arranging shows where it is.
    go("sheet = recipeHtml(rich, recipes, { photoOf: () => '', marks: false })");
    assert.equal(
      go("sheet.includes('recipe-photo') + ':' + sheet.includes('recipe-hero')"),
      'false:false',
    );
    go(
      "sheet = recipeHtml(rich, recipes, { photoOf: (key) => urls[key] || '', arranging: true, marks: false })",
    );
    assert.equal(
      go(
        "(sheet.match(/data-slot=\"\\d+\"/g) || []).length + ':' + sheet.includes('data-photo-remove=\"3\"') + ':' + sheet.includes('data-caption=\"3\"') + ':' + sheet.includes('data-photo-up=\"3\"')",
      ),
      '7:true:true:true',
    );
    // A ticked ingredient is drawn ticked.
    assert.equal(
      go(
        'recipeHtml(plain, recipes, { ticked: new Set([1]), marks: false }).match(/class="ingredient"[^>]*aria-pressed="(true|false)"/g).map((m) => m.slice(m.indexOf("aria"))).join()',
      ),
      'aria-pressed="false",aria-pressed="true"',
    );

    // In the library: a photo named in the method is in use, so syncing does not remove it.
    // Saving the first recipes also writes the standard Recipes collection into the
    // library's own list, once.
    assert.equal(go("(state.collections || []).some((s) => s.id === 'set-recipes')"), false);
    go('(() => { const s = structuredClone(state); s.records.push(plain); commit(s); })()');
    go('(() => { const s = structuredClone(state); s.records.push(rich); commit(s); })()');
    assert.equal(
      go("state.collections.filter((s) => s.id === 'set-recipes').map((s) => s.name).join()"),
      'Recipes',
    );
    assert.equal(go('validateBackup(structuredClone(state)).version'), 1);
    assert.equal(go('[...itemPhotosInUse(state.records)].sort().join()'), [k1, k3].join());
    assert.equal(
      go(
        "copyTitle(state.records.find((r) => r.id === 'item-bread')) + '|' + doneWords(state.records.find((r) => r.id === 'item-bread')).want",
      ),
      'Bread|Want to make',
    );
    // Moving and captioning through the app saves the method; a remove takes the key out.
    assert.equal(go("changeRecipePhoto('item-bread', 3, 'caption', 'After kneading')"), true);
    assert.equal(
      go("state.records.find((r) => r.id === 'item-bread').data.method.split('\\n')[3]"),
      `[photo:${k1}] After kneading`,
    );
    assert.equal(go("changeRecipePhoto('item-bread', 0, 'remove')"), false);
    go(
      'dropReplaced = (keys) => { said.push("dropped " + keys.join()); return Promise.resolve(); }',
    );
    assert.equal(go("changeRecipePhoto('item-bread', 3, 'remove')"), true);
    assert.equal(
      go(
        "photoKeysIn(state.records.find((r) => r.id === 'item-bread').data.method).length + ':' + said.at(-1)",
      ),
      '0:dropped ' + k1,
    );
    assert.equal(go('[...itemPhotosInUse(state.records)].join()'), k3);
    // The shared file's layout went up with this, so an older app updates before it syncs.
    assert.equal(go('sharedLayout + ":" + sharedMain(state).version'), '5:5');

    // ---- Other libraries ----
    // Another household's files: a catalog, and a shared file over it.
    go(`var theirCatalog = {
      version: 1,
      library: { books: [
        { _source_row: 2, Title: 'Dune', Author: 'Frank Herbert', ISBN: '9780441172719', 'Shelf Code': 'A1', Notes: 'Behind the lamp' },
        { _source_row: 3, Title: 'Emma', Author: 'Jane Austen', 'Shelf Code': 'A2' },
        { _source_row: 4, Title: 'Gone', Author: 'Nobody' },
      ], audits: {}, files: [] },
      handoff: { revision: '2030-01-01', rows: { 3: { Title: 'Emma (annotated)' } }, historicalOnly: [4], added: [], placements: [], review: [], ownerDetails: [], displayNotes: [], directOwnerConfirmation: null, identityGroups: [] },
    }`);
    go(`var theirMain = {
      version: sharedLayout,
      collections: [{ ...templateSchema('recipes'), id: 'set-recipes' }, { ...templateSchema('games'), id: 'set-games' }],
      wishes: [
        { id: 'w1', title: 'Tidewater', author: 'Jonas Reed', edition: '', reason: 'Secret reason', found: false, wanter: 'Sam', top: true },
        { id: 'w2', title: 'Found already', author: '', edition: '', reason: '', found: true },
      ],
      locks: [{ key: 'secret' }],
      records: [
        { id: 'source-row-2', deleted: false, data: { Title: 'Dune', Author: 'Frank Herbert', ISBN: '9780441172719', 'Shelf Code': 'A1', Notes: 'Behind the lamp' },
          loan: { borrower: 'Private Person', date: '2026-12-01' },
          readers: [{ name: 'Sam', status: 'Finished', note: 'a private note', rating: 5, review: 'The <best>.' }, { name: 'Lee', status: '', note: 'only a note' }] },
        { id: 'copy-new', deleted: false, data: { Title: 'Persuasion', Author: 'Jane Austen' } },
        { id: 'copy-gone', deleted: true, data: { Title: 'Archived' } },
        { id: 'item-stew', collectionId: 'set-recipes', deleted: false, data: { Title: 'Stew', course: 'Main', method: 'Brown.\\n[photo:' + k1 + '] Browned\\nSimmer.', cover: k2 } },
        { id: 'item-odd', collectionId: 'set-unknown', deleted: false, data: { Title: 'From nowhere' } },
        { id: '', data: {} },
        null,
      ],
    }`);
    go('var theirs = linkedLibrary(theirCatalog, theirMain)');
    // The copies shown: the catalog's with the shared file's over them; nothing archived.
    assert.equal(
      go('theirs.records.map((r) => r.id).sort().join()'),
      'copy-new,item-stew,source-row-2,source-row-3',
    );
    assert.equal(
      go(
        "libraryParts(theirs).map((p) => p.name + ':' + p.records.map((r) => linkedTitle(theirs, r)).join('+')).join(' / ')",
      ),
      'Books:Dune+Emma (annotated)+Persuasion / Recipes:Stew',
    );
    // Only what is shown is kept: not who borrowed it, where it stands, notes, or the code.
    go('var kept = JSON.stringify(theirs)');
    assert.equal(
      go(
        "['Private Person', 'Behind the lamp', 'A1', 'a private note', 'only a note', 'Secret reason', 'secret', 'Found already', 'borrower'].filter((w) => kept.includes(w)).join()",
      ),
      '',
    );
    go("var dune = theirs.records.find((r) => r.id === 'source-row-2')");
    assert.equal(
      go("dune.onLoan + '|' + JSON.stringify(dune.readers)"),
      'true|[{"name":"Sam","status":"Finished","rating":5,"review":"The <best>."}]',
    );
    assert.equal(
      go('JSON.stringify(theirs.wishes)'),
      '[{"title":"Tidewater","author":"Jonas Reed","edition":"","wanter":"Sam","top":true}]',
    );
    assert.equal(
      go("JSON.stringify(linkedStars(dune)) + '|' + linkedStars(theirs.records[1])"),
      '{"average":5,"count":1}|null',
    );
    // A library just begun, with no files yet, is an empty one.
    assert.equal(
      go('JSON.stringify(linkedLibrary(null, null))'),
      '{"records":[],"collections":[],"wishes":[]}',
    );
    assert.equal(go('linkedLibrary(theirCatalog, null).records.length'), 2);
    // Files that are not this app's, or from a newer one, are refused.
    assert.throws(() => go('linkedLibrary({ version: 1 }, null)'), /not in the form/);
    assert.throws(() => go('linkedLibrary(null, { version: 1, records: "x" })'), /not in the form/);
    assert.throws(() => go('linkedLibrary(null, { version: 0, records: [] })'), /not in the form/);
    assert.throws(
      () =>
        go(
          'linkedLibrary(null, { version: sharedLayout, records: [], collections: [{ id: "bad" }] })',
        ),
      /not in the form/,
    );
    assert.throws(
      () => go('linkedLibrary(null, { version: sharedLayout + 1, records: [] })'),
      /newer version/,
    );
    // Searching one part of it, and what of theirs this library has too.
    assert.equal(
      go("searchLinked(theirs, libraryParts(theirs)[0].records, 'austen').map((r) => r.id).join()"),
      'source-row-3,copy-new',
    );
    assert.equal(
      go(
        "searchLinked(theirs, libraryParts(theirs)[0].records, 'sam dune').length + ':' + searchLinked(theirs, libraryParts(theirs)[0].records, 'zzz').length",
      ),
      '1:0',
    );
    go(
      "var ours = [{ id: 'm1', data: { Title: 'DUNE', Author: 'Herbert, Frank', ISBN: '0441172717' } }, { id: 'm2', data: { Title: 'Emma (Annotated)', Author: 'Jane Austen' } }, { id: 'm3', collectionId: 'set-r', data: { Title: 'stew' } }]",
    );
    assert.equal(go('mineLike(theirs, dune, ours).map((r) => r.id).join()'), 'm1');
    assert.equal(
      go(
        "mineLike(theirs, theirs.records.find((r) => r.id === 'source-row-3'), ours).map((r) => r.id).join()",
      ),
      'm2',
    );
    assert.equal(
      go("mineLike(theirs, theirs.records.find((r) => r.id === 'copy-new'), ours).length"),
      0,
    );
    assert.equal(
      go(
        "mineLike(theirs, theirs.records.find((r) => r.id === 'item-stew'), ours, () => ({ name: 'recipes', title: 'Title' })).map((r) => r.id).join()",
      ),
      'm3',
    );
    // What the Bookstore says of a book another library has.
    assert.equal(
      go(
        "elsewhereWords([{ name: 'Sam’s library', library: theirs }, { name: 'Unread', library: null }], '9780441172719', '', '')",
      ),
      'Sam’s library has it (out on loan there).',
    );
    assert.equal(
      go(
        "elsewhereWords([{ name: 'Sam’s library', library: theirs }], '', 'persuasion', 'austen')",
      ),
      'Sam’s library has it.',
    );
    assert.equal(
      go("elsewhereWords([{ name: 'Sam’s library', library: theirs }], '', 'Middlemarch', '')"),
      '',
    );
    // What a link needs before GitHub is asked.
    assert.equal(go("linkProblem('Sam', 'owner/repo', 'key', [], 'me/mine')"), '');
    assert.equal(
      go(
        "[linkProblem('', 'owner/repo', 'key'), linkProblem('Sam', 'repo', 'key'), linkProblem('Sam', 'owner/repo', ''), linkProblem('Sam', 'owner/repo', 'a b'), linkProblem('Sam', 'Me/Mine', 'key', [], 'me/mine'), linkProblem('Sam', 'owner/repo', 'key', [{ repo: 'Owner/Repo' }])].map((w) => !!w).join()",
      ),
      'true,true,true,true,true,true',
    );

    // As drawn. Everything of theirs says where it is, and has nothing to change it with.
    go('var card = linkedCard(theirs, dune, 1)');
    assert.equal(
      go(
        "['Out on loan', '★ 5', 'You have this too', 'data-linked=\"source-row-2\"'].every((w) => card.includes(w)) && !card.includes('Private')",
      ),
      true,
    );
    go(
      "var view1 = libraryHtml('Sam’s <library>', { ...theirs, lookedAt: new Date().toISOString() }, { id: 'x', part: '', query: '', shown: 60 })",
    );
    assert.equal(
      go(
        "view1.includes('Sam’s &lt;library&gt;') && view1.includes('In another house, not on your shelves') && (view1.match(/role=\"tab\"/g) || []).length === 3 && (view1.match(/data-linked=/g) || []).length === 3",
      ),
      true,
    );
    assert.equal(
      go(
        "libraryHtml('S', { ...theirs, lookedAt: '' }, { id: 'x', part: 'set-recipes', query: '', shown: 60 }).includes('data-linked=\"item-stew\"')",
      ),
      true,
    );
    go(
      "var wishesDrawn = libraryHtml('S', { ...theirs, lookedAt: '' }, { id: 'x', part: 'wishes', query: '', shown: 60 }, () => 0, (w) => w.title === 'Tidewater')",
    );
    assert.equal(
      go(
        "['Sam wishes for', 'Tidewater', 'Top wish', 'You have this'].every((w) => wishesDrawn.includes(w)) && !wishesDrawn.includes('data-linked=')",
      ),
      true,
    );
    go("var theirPage = linkedCopyHtml('Sam’s library', theirs, dune, { mine: [ours[0]] })");
    assert.equal(
      go(
        "['At Sam’s library', 'It is out on loan from there just now', 'Readers there', 'The &lt;best&gt;.', 'data-mine=\"m1\"', 'Frank Herbert'].every((w) => theirPage.includes(w))",
      ),
      true,
    );
    assert.equal(
      go(
        "['<form', '<input', '<textarea', 'data-review-write', 'data-mark', 'edit-', 'remove-', 'Private'].some((w) => theirPage.includes(w))",
      ),
      false,
    );
    // A recipe of theirs reads as a recipe, its photos among the steps once they are here.
    go(
      "var stew = theirs.records.find((r) => r.id === 'item-stew'); theirPage = linkedCopyHtml('Sam’s library', theirs, stew, { photoOf: (key) => (key === k1 ? 'blob:theirs' : '') })",
    );
    assert.equal(
      go(
        "theirPage.includes('At Sam’s library') && theirPage.includes('class=\"recipe') && theirPage.includes('src=\"blob:theirs\"') && theirPage.includes('<figcaption>Browned</figcaption>') && !theirPage.includes('detail-marks')",
      ),
      true,
    );
    assert.equal(
      go("linkedPhotoKeys(theirs, stew).join() + '|' + linkedPhotoKeys(theirs, dune).join()"),
      k2 + '|source-row-2/Cover,source-row-2/Spine',
    );
    // The list: a kid's device sees the libraries and no way to link or unlink one.
    go(
      "var list = librariesListHtml([{ id: 'a', name: 'Sam’s library', library: { ...theirs, lookedAt: new Date().toISOString() } }], { parent: true })",
    );
    assert.equal(
      go(
        "['data-library=\"a\"', 'Books 3 · Recipes 1', 'looked at today', 'data-unlink', 'library-add', 'Read-only'].every((w) => list.includes(w))",
      ),
      true,
    );
    go(
      "list = librariesListHtml([{ id: 'a', name: 'Sam', library: null }], { parent: false, trouble: new Map([['a', 'GitHub did not accept this key.']]) })",
    );
    assert.equal(
      go(
        "list.includes('disabled') && list.includes('GitHub did not accept this key.') && !list.includes('data-unlink') && !list.includes('library-add') && list.includes('data-look')",
      ),
      true,
    );

    // Asking GitHub: only ever a GET, with the library's own key, and never for the history.
    const asked = [];
    const files = {
      '': { private: true },
      '/contents/': [
        { name: 'anderson-library-catalog.json', type: 'file', sha: 'c1' },
        { name: 'anderson-library-sync.json', type: 'file', sha: 'm1' },
        { name: 'history', type: 'dir', sha: 'h1' },
        { name: 'photos', type: 'dir', sha: 'p1' },
      ],
    };
    x.context.fetch = async (url, options = {}) => {
      asked.push(
        (options.method || 'GET') +
          ' ' +
          url.replace('https://api.github.com/repos/', '') +
          ' ' +
          options.headers.Authorization,
      );
      const path = url.replace('https://api.github.com/repos/sam/library', '');
      if (x.context.failWith) return { ok: false, status: x.context.failWith };
      if (path === '/contents/anderson-library-catalog.json')
        return { ok: true, text: async () => JSON.stringify(go('theirCatalog')) };
      if (path === '/contents/anderson-library-sync.json')
        return { ok: true, text: async () => JSON.stringify(go('theirMain')) };
      return { ok: true, json: async () => files[path] };
    };
    await (async () => {
      go(
        "var link = { id: 'L1', name: 'Sam’s library', repo: 'sam/library', key: 'github_pat_READONLYTEST' }",
      );
      const first = await go('fetchLibrary(link)');
      assert.equal(
        first.records.length + ':' + first.catalogSha + ':' + first.mainSha + ':' + first.photosSha,
        '4:c1:m1:p1',
      );
      assert.equal(asked.length, 4);
      assert.equal(
        asked.every(
          (a) => a.startsWith('GET sam/library') && a.endsWith('Bearer github_pat_READONLYTEST'),
        ),
        true,
      );
      assert.equal(
        asked.some((a) => a.includes('history')),
        false,
      );
      // Nothing has changed since: the files are not asked for again.
      asked.length = 0;
      x.context.had = first;
      const again = await go('fetchLibrary(link, had)');
      assert.equal(asked.length + ':' + again.records.length, '2:4');
      // A key that has run out, a repository the key is not for, and no connection.
      x.context.failWith = 401;
      await assert.rejects(go('fetchLibrary(link)'), /did not accept this key/);
      x.context.failWith = 404;
      await assert.rejects(go('fetchLibrary(link)'), /would not show that repository/);
      x.context.failWith = 0;
      x.context.fetch = async () => {
        throw Error('offline');
      };
      await assert.rejects(go('fetchLibrary(link)'), /could not be reached/);
      // Nothing in the file can send anything.
      const source = script('libraries.js');
      assert.equal(/method\s*:|'PUT'|'POST'|'PATCH'|'DELETE'|\bbody\s*:/.test(source), false);
      assert.equal((source.match(/\bfetch\(/g) || []).length, 1);
      // And nothing of another library is put into this one.
      assert.equal(/commit\(|state\.records\s*=|\.push\(.*state/.test(source), false);
      console.log(
        'PASS: a review beside a rating, a recipe’s steps and the photos among them, a tidy page with none, and another household’s library read without its private parts and with nothing that can change it.',
      );
    })();
  }

  // ---- Cooking from a recipe, reviews the family sees, and a linked library woven in ----
  {
    const x = withCatalog();
    x.load(...everyPage.slice(0, everyPage.indexOf('space.js')), 'photo-sync.js');
    x.load(...everyPage.slice(everyPage.indexOf('space.js')));
    const go = x.run;
    go('var said = []; toast = (words) => said.push(words); confirm = () => true');

    // An amount made for more or fewer: whole numbers, fractions either way they are written,
    // decimals kept as decimals, a range, and the word after it following along.
    const scaled = (line, by) => go('scaleLine(' + JSON.stringify(line) + ', ' + by + ')');
    assert.equal(scaled('2 cups flour', 2), '4 cups flour');
    assert.equal(scaled('1/2 cup sugar', 2), '1 cup sugar');
    assert.equal(scaled('1 1/2 cups milk', 2), '3 cups milk');
    assert.equal(scaled('½ tsp salt', 3), '1½ tsp salt');
    assert.equal(scaled('1¼ cups stock', 2), '2½ cups stock');
    assert.equal(scaled('1.5 kg beef', 0.5), '0.75 kg beef');
    assert.equal(scaled('3 eggs', 0.5), '1½ eggs');
    assert.equal(scaled('2 eggs', 0.5), '1 egg');
    assert.equal(scaled('1 egg', 3), '3 eggs');
    assert.equal(scaled('1 pinch salt', 3), '3 pinches salt');
    assert.equal(scaled('2 potatoes', 0.5), '1 potato');
    assert.equal(scaled('2-3 tbsp oil', 2), '4-6 tbsp oil');
    assert.equal(scaled('1-1/2 cups water', 2), '3 cups water');
    assert.equal(scaled('1/3 cup oil', 0.5), '⅙ cup oil');
    assert.equal(scaled('about 3 cups spinach', 3), 'about 9 cups spinach');
    assert.equal(scaled('Juice of 1 lemon', 2), 'Juice of 2 lemons');
    // The same amount said another way is changed with it; a size is not.
    assert.equal(scaled('200 g (7 oz) flour', 2), '400 g (14 oz) flour');
    assert.equal(scaled('1 (14 oz) can tomatoes', 2), '2 (14 oz) cans tomatoes');
    assert.equal(scaled('1 pie crust (9 inch)', 2), '2 pie crust (9 inch)');
    assert.equal(scaled('2 cups (2% milk)', 2), '4 cups (2% milk)');
    assert.equal(scaled('1 cup plus 2 tablespoons flour', 0.5), '½ cup plus 1 tablespoon flour');
    // A line with no amount, and a recipe made once, read as written.
    assert.equal(scaled('Salt, to taste', 2), 'Salt, to taste');
    assert.equal(scaled('2 cups flour', 1), '2 cups flour');
    assert.equal(
      go("scaleServes('4-6 people', 2) + '|' + scaleServes('Makes 12', 0.5)"),
      '8-12 people|Makes 6',
    );
    assert.equal(
      go('[amountWords(0.5), amountWords(2), amountWords(1.75), amountWords(2 / 3)].join()'),
      '½,2,1¾,⅔',
    );

    // On the page: the buttons, the amounts and how many it serves; the method as written.
    go("var recipes = catalogSchema('set-recipes')");
    go(
      "var soup = { id: 'item-soup', collectionId: 'set-recipes', deleted: false, data: { Title: 'Leek soup', serves: '4', ingredients: '2 leeks\\n1 tbsp butter\\nSalt', method: 'Melt the butter.\\nSimmer for 20 minutes.' } }",
    );
    go('var sheet = recipeHtml(soup, recipes, { marks: false })');
    assert.equal(
      go(
        "sheet.includes('data-scale=\"2\"') + ':' + sheet.includes('data-scale=\"1\" aria-pressed=\"true\"') + ':' + sheet.includes('Amounts for') + ':' + sheet.includes('data-cook')",
      ),
      'true:true:false:true',
    );
    go('sheet = recipeHtml(soup, recipes, { marks: false, by: 2 })');
    assert.equal(
      go(
        "sheet.includes('>4 leeks<') + ':' + sheet.includes('>2 tbsp butter<') + ':' + sheet.includes('>Salt<') + ':' + sheet.includes('<li><span>Serves</span> 8</li>') + ':' + sheet.includes('Amounts for 2× the recipe') + ':' + sheet.includes('data-scale=\"2\" aria-pressed=\"true\"') + ':' + sheet.includes('Simmer for 20 minutes.')",
      ),
      'true:true:true:true:true:true:true',
    );
    // Nothing kept is changed by it.
    assert.equal(
      go('soup.data.ingredients + "|" + soup.data.serves'),
      '2 leeks\n1 tbsp butter\nSalt|4',
    );
    // A recipe with no amounts has no buttons for them; one being arranged has neither.
    assert.equal(
      go(
        "recipeHtml({ id: 'a', data: { Title: 'Toast', ingredients: 'Bread\\nButter', method: 'Toast it.' } }, recipes, { marks: false, by: 2 }).includes('data-scale')",
      ),
      false,
    );
    assert.equal(
      go(
        '/data-scale|data-cook/.test(recipeHtml(soup, recipes, { marks: false, arranging: true }))',
      ),
      false,
    );
    assert.equal(
      go(
        "recipeHtml({ id: 'b', data: { Title: 'List', ingredients: '2 eggs' } }, recipes, { marks: false }).includes('data-cook')",
      ),
      false,
    );

    // The times a step names, as timers to offer.
    const times = (text) => go('JSON.stringify(stepTimes(' + JSON.stringify(text) + '))');
    assert.equal(
      times('Simmer for 20 minutes, stirring.'),
      '[{"seconds":1200,"words":"20 minutes"}]',
    );
    assert.equal(
      times('Bake 1 hour 30 minutes at 180.'),
      '[{"seconds":5400,"words":"1 hour 30 minutes"}]',
    );
    assert.equal(times('Cook for 1½ hours'), '[{"seconds":5400,"words":"1½ hours"}]');
    assert.equal(
      times('Rest 10-15 min then fry for 30 seconds each side'),
      '[{"seconds":600,"words":"10-15 min"},{"seconds":30,"words":"30 seconds"}]',
    );
    assert.equal(
      times('Mix 2 eggs and bake at 350 for 45 mins.'),
      '[{"seconds":2700,"words":"45 mins"}]',
    );
    assert.equal(times('Stir in 3 cups of stock.'), '[]');
    assert.equal(
      go('[timerWords(725000), timerWords(3725000), timerWords(400), timerWords(-5)].join()'),
      '12:05,1:02:05,0:01,0:00',
    );
    // The method as steps: a heading over its steps, and a photo with the step it follows.
    const k1 = 'item-photo/11111111-1111-4111-8111-111111111111',
      k2 = 'item-photo/22222222-2222-4222-8222-222222222222';
    x.context.k1 = k1;
    x.context.k2 = k2;
    go(
      "var steps = cookSteps('[photo:' + k2 + '] Before\\nThe dough:\\n1. Mix.\\n[photo:' + k1 + '] Mixed\\n2. Rest 1 hour.\\nTo bake:\\nBake 40 minutes.')",
    );
    assert.equal(
      go(
        "steps.map((s) => s.head + '>' + s.text + '>' + s.photos.map((p) => p.text).join('+') + '>' + s.times.length).join(' / ')",
      ),
      'The dough>Mix.>Before+Mixed>0 / The dough>Rest 1 hour.>>1 / To bake>Bake 40 minutes.>>1',
    );
    // A line with a colon and nothing under it is a step to cook from, with its timer.
    assert.equal(
      go(
        "cookSteps('Crack egg and cook in pan for 2 minutes:').map((s) => s.head + '>' + s.text + '>' + s.times.map((t) => t.seconds).join()).join(' / ')",
      ),
      '>Crack egg and cook in pan for 2 minutes>120',
    );
    assert.equal(go("cookSteps('Only a heading:').map((s) => s.text).join()"), 'Only a heading');
    assert.equal(go("cookSteps('').length + cookSteps('[photo:' + k1 + ']').length"), 0);
    // And a recipe written that way can be cooked from, and made for more.
    go(
      "var egg = { id: 'egg', collectionId: recipes.id, data: { Title: 'Test', ingredients: '1 whole egg:', method: 'Crack egg and cook in pan for 2 minutes:' } }",
    );
    go('var eggs = recipeHtml(egg, recipes, { marks: false })');
    assert.equal(
      go(
        "eggs.includes('data-cook') + ':' + eggs.includes('data-scale=\"2\"') + ':' + eggs.includes('step-head') + ':' + eggs.includes('<li class=\"step\">Crack egg and cook in pan for 2 minutes</li>') + ':' + eggs.includes('>1 whole egg<')",
      ),
      'true:true:false:true:true',
    );
    // The cooking screen: what is needed first, then a step, its photo and its timer.
    go(
      "var cook = { title: 'Bread', by: 2, need: recipeParts('2 cups flour\\nFor the top:\\n1 egg'), steps, at: -1, photoOf: (key) => (key === k1 ? 'blob:one' : ''), timers: [], ticked: new Set([1]) }",
    );
    go('var screen = cookHtml(cook, 1000)');
    assert.equal(
      go(
        "screen.includes('Bread · 2×') + ':' + screen.includes('>4 cups flour<') + ':' + screen.includes('>2 eggs<') + ':' + screen.includes('step-head') + ':' + screen.includes('>Start<') + ':' + /data-cook-go=\"-1\" disabled/.test(screen) + ':' + screen.includes('data-tick=\"1\" aria-pressed=\"true\"')",
      ),
      'true:true:true:true:true:true:true',
    );
    go('cook.at = 0; screen = cookHtml(cook, 1000)');
    assert.equal(
      go(
        "screen.includes('Step 1 of 3 · The dough') + ':' + screen.includes('blob:one') + ':' + screen.includes('Mixed</figcaption>') + ':' + screen.includes('data-timer=') + ':' + screen.includes('Next step')",
      ),
      'true:true:true:false:true',
    );
    go(
      "cook.at = 2; cook.timers = [{ id: 't1', step: 1, words: '1 hour', ends: 3601000, over: false }, { id: 't2', step: 2, words: '40 minutes', ends: 0, over: true }]; screen = cookHtml(cook, 1000, false)",
    );
    assert.equal(
      go(
        "screen.includes('Start a timer: 40 minutes') + ':' + screen.includes('>1:00:00</strong> Step 2 · 1 hour') + ':' + screen.includes('Time is up') + ':' + screen.includes('>Done<') + ':' + screen.includes('may let the screen sleep')",
      ),
      'true:true:true:true:true',
    );
    // A recipe with nothing to do has no cooking screen.
    assert.equal(
      go("openCook({ id: 'c', data: { Title: 'List', ingredients: '2 eggs' } }, recipes)"),
      false,
    );

    // ---- A recipe pasted as text ----
    // Sorted by its headings. A card's tick box is a sign of a website, so what the page
    // says of the dish is set aside, and what stood under Nutrition is passed over.
    go(
      "var pasted = recipeFromText('**Leek Soup**\\r\\nA cosy soup.\\nServes 4\\nPrep time: 10 min\\nCook time: 30 min\\n\\nIngredients\\n▢ 2 leeks\\n• 1 tbsp butter\\nFor the top\\n- chives\\n\\nInstructions\\n1. Melt the butter.\\nStep 2\\nAdd leeks and simmer 20 minutes.\\n\\nNutrition\\n200 kcal\\n\\nNotes\\nFreezes well.\\nhttps://example.com/soup')",
    );
    assert.equal(
      go('JSON.stringify(pasted)'),
      JSON.stringify({
        title: 'Leek Soup',
        course: '',
        serves: '4',
        time: 'Prep 10 min · Cook 30 min',
        source: 'https://example.com/soup',
        ingredients: '2 leeks\n1 tbsp butter\nFor the top:\nchives',
        method: 'Melt the butter.\nAdd leeks and simmer 20 minutes.',
        notes: 'Freezes well.',
        about: 'A cosy soup.',
        guessed: false,
        left: [],
        prices: 0,
        under: ['Nutrition'],
        unread: 0,
      }),
    );
    assert.equal(
      go('sortedWords(pasted)'),
      'Sorted into a name, 3 ingredients and 2 steps. Check the boxes below, then save.',
    );
    // With no headings: a line that begins with an amount is an ingredient, the rest the method.
    go(
      "pasted = recipeFromText('Pancakes\\n1 cup flour\\n2 eggs\\n1 1/2 cups milk\\nWhisk everything together.\\nFry in a hot pan until golden.')",
    );
    assert.equal(
      go("[pasted.title, pasted.ingredients, pasted.method].join(' | ')"),
      'Pancakes | 1 cup flour\n2 eggs\n1 1/2 cups milk | Whisk everything together.\nFry in a hot pan until golden.',
    );
    // With only one heading, numbered lines begin the method; a total time is the time.
    go(
      "pasted = recipeFromText('Toast\\nTotal time: 5 minutes\\nIngredients:\\n2 slices bread\\nbutter\\n1. Toast the bread.\\n2) Butter it.')",
    );
    assert.equal(
      go("[pasted.time, pasted.ingredients, pasted.method].join(' | ')"),
      '5 minutes | 2 slices bread\nbutter | Toast the bread.\nButter it.',
    );
    assert.match(go("sortedWords(recipeFromText('Just a thought'))"), /^No ingredients or steps/);
    assert.equal(go("recipeFromText('').title + recipeFromText(null).method"), '');
    // A paste far longer than a recipe (a whole site, a whole book) is read only so far,
    // and the form says that it was.
    go(
      "pasted = recipeFromText('Toast\\n2 slices bread\\n1 knob butter\\n\\nToast the bread.\\nButter it.\\n' + 'Somebody said something else down here.\\n'.repeat(3000))",
    );
    assert.equal(
      go('[pasted.title, pasted.ingredients, pasted.unread].join()'),
      ['Toast', '2 slices bread\n1 knob butter', 506].join(),
    );
    assert.match(go('sortedWords(pasted)'), /only the first part of it was read\. Check/);
    assert.equal(
      go("recipeFromText('Toast\\n2 slices bread\\n1 knob butter\\n\\nToast the bread.').unread"),
      0,
    );
    assert.match(
      go("sortedWords(recipeFromText('word '.repeat(40000)))"),
      /^That is a great deal of text, and no ingredients or steps/,
    );

    // A recipe copied from a website brings the page with it. A line is judged by the kind
    // of line it is: a button, a label that came without its value, the words that stand in
    // for a picture, a price, a step that only says to get the ingredients out.
    go(
      'pasted = recipeFromText("This is the BEST lentil soup recipe. Lentil soup is a cosy supper made from the cupboard.\\nStep-by-step photos are below the recipe card.\\nAUTHOR: Robin Vale\\na pot of lentil soup with a ladle in it\\nSERVINGS\\n servings (1 bowl each)\\nPREP\\n10 minutes mins\\nCOOK\\n35 minutes mins\\nTOTAL\\n45 minutes mins\\nSAVE RECIPE\\nPRINT RECIPE\\nRATE THE RECIPE\\nINGREDIENTS\\n▢ 1 Tbsp olive oil ($0.22)\\n▢ 1 (150 g) onion (diced, $0.40)\\n▢ 2 cups (400 g) red lentils ($1.10*)\\nSPICE MIX\\n▢ 1 tsp ground cumin ($0.10)\\n▢ ½ tsp salt ($0.02)\\nADD TO SHOPPING FAVORITES\\nVIDEO\\nINSTRUCTIONS\\nGather and prepare all ingredients.\\nWarm the oil in a pot and soften the onion for 5 minutes.\\nAdd the lentils, the spice mix and 6 cups of water. Simmer for 30 minutes.")',
    );
    assert.equal(
      go('JSON.stringify(pasted)'),
      JSON.stringify({
        // No line of it is the name, so the name is what the page calls the recipe.
        title: 'Lentil Soup',
        course: '',
        // The count was a box on the page, and did not come with the paste.
        serves: '',
        time: '45 minutes',
        source: 'Robin Vale',
        ingredients:
          '1 Tbsp olive oil\n1 (150 g) onion (diced)\n2 cups (400 g) red lentils\nSpice mix:\n1 tsp ground cumin\n½ tsp salt',
        method:
          'Warm the oil in a pot and soften the onion for 5 minutes.\nAdd the lentils, the spice mix and 6 cups of water. Simmer for 30 minutes.',
        notes: '',
        about:
          'This is the BEST lentil soup recipe. Lentil soup is a cosy supper made from the cupboard.',
        guessed: true,
        left: [
          'Step-by-step photos are below the recipe card.',
          'a pot of lentil soup with a ladle in it',
          'SERVINGS',
          'servings (1 bowl each)',
          'SAVE RECIPE',
          'PRINT RECIPE',
          'RATE THE RECIPE',
          'ADD TO SHOPPING FAVORITES',
          'Gather and prepare all ingredients.',
        ],
        prices: 5,
        under: [],
        unread: 0,
      }),
    );
    assert.equal(
      go('sortedWords(pasted)'),
      'Sorted into a name, 5 ingredients and 2 steps. The name was worked out from what is said of it, so check it. Check the boxes below, then save.',
    );
    // What was left out is shown, with a way to keep what the page says of the dish.
    go('var aside = leftOutHtml(pasted)');
    assert.equal(
      go(
        "aside.includes('<q>This is the BEST lentil soup recipe.') + ':' + aside.includes('data-about') + ':' + aside.includes('<summary>Left out: 9 lines that are no part of the recipe and 5 prices beside the ingredients</summary>') + ':' + aside.includes('<li>SAVE RECIPE</li>') + ':' + (aside.match(/<li>/g) || []).length",
      ),
      'true:true:true:true:9',
    );
    // Every way a card writes a price beside an ingredient, and nothing else of the line.
    assert.equal(
      go(
        "['2 lb ground beef ($8.99)', '1 onion, diced – $0.50', '2 cups milk $1.20', '3 eggs (€0.90)', '1 (15 oz) can beans ($0.89 each)', '2 (5 oz) fillets (about $6.00)', '1 lime ($0.33*)', '1 tsp salt', '$1.25'].map((line) => pasteWithoutPrices(line)).map((p) => p.text + '=' + p.taken).join(' | ')",
      ),
      '2 lb ground beef=1 | 1 onion, diced=1 | 2 cups milk=1 | 3 eggs=1 | 1 (15 oz) can beans=1 | 2 (5 oz) fillets=1 | 1 lime=1 | 1 tsp salt=0 | =1',
    );

    // A card with each label over its value, its buttons side by side, and a question to
    // whoever cooked it, where the recipe ends. A step loses only its "gather the ingredients".
    go(
      'pasted = recipeFromText("Oat Bars\\n4.8 from 212 votes\\nPrint Recipe Pin Recipe\\nPrep Time\\n15 mins\\nCook Time\\n25 mins\\nCourse\\nSnack\\nServings\\n12 bars\\nCalories\\n180 kcal\\nIngredients\\n1x2x3x\\n2 cups rolled oats\\n1/2 cup honey\\nPinch of salt\\nInstructions\\nCook Mode Prevent your screen from going dark\\nGather the ingredients and heat the oven to 350°F.\\nStir the oats, honey and salt together.\\nPress into a tin and bake for 25 minutes.\\nDid you make this recipe?\\nTag @oatbarsdaily on Instagram!")',
    );
    assert.equal(
      go('JSON.stringify(pasted)'),
      JSON.stringify({
        title: 'Oat Bars',
        course: 'Snack',
        serves: '12 bars',
        time: 'Prep 15 mins · Cook 25 mins',
        source: '',
        ingredients: '2 cups rolled oats\n1/2 cup honey\nPinch of salt',
        method:
          'Heat the oven to 350°F.\nStir the oats, honey and salt together.\nPress into a tin and bake for 25 minutes.',
        notes: '',
        about: '',
        guessed: false,
        left: [
          '4.8 from 212 votes',
          'Print Recipe Pin Recipe',
          'Calories',
          '180 kcal',
          '1x2x3x',
          'Cook Mode Prevent your screen from going dark',
          'Did you make this recipe?',
        ],
        prices: 0,
        under: ['Did you make this recipe?'],
        unread: 0,
      }),
    );
    // What a page calls a course, as the form's own choices call it.
    go("var courses = recipes.fields.find((f) => f.id === 'course').choices");
    assert.equal(
      go(
        "['Main Course, Dinner', 'dessert', 'Appetizer & Snack', 'Brunch', 'Soup', ''].map((said) => pasteCourse(said, courses)).join()",
      ),
      'Main,Dessert,Starter,Breakfast,,',
    );

    // Amounts in a column of their own, as some pages are copied: each goes with its line.
    go(
      'pasted = recipeFromText("Weeknight Rice\\nIngredients\\n2 cups\\nbasmati rice\\n1\\nlemon, juiced\\n3\\ntbsp\\nbutter\\nMethod\\nRinse the rice until the water runs clear.\\nSimmer for 12 minutes, then stir in the butter and lemon.")',
    );
    assert.equal(
      go(
        "[pasted.title, pasted.ingredients, pasted.method.split('\\n').length, pasted.left.length].join(' | ')",
      ),
      'Weeknight Rice | 2 cups basmati rice\n1 lemon, juiced\n3 tbsp butter | 2 | 0',
    );

    // A whole page: its story, then its card. The recipe is where the list with the amounts
    // is, the name is the line the page says twice, and the comments are passed over.
    go(
      'pasted = recipeFromText("Home › Recipes › Dinner\\nSkillet Gnocchi\\nBy Dana Wren\\nPublished March 3, 2026\\nJump to Recipe\\nThis skillet gnocchi is on our table most weeks. It began as a way to use up a bag of spinach.\\nWhy you’ll love it\\nIt takes one pan. The sauce makes itself.\\nIngredients\\nYou only need a few things: shelf-stable gnocchi, a tin of tomatoes and a bag of spinach.\\nHow to make it\\nBrown the gnocchi, then simmer it all together. The step-by-step photos below show how.\\nSkillet Gnocchi\\nCrisp gnocchi in a quick tomato sauce.\\nPrep Time: 5 minutes\\nCook Time: 15 minutes\\nServings: 4\\nIngredients\\n1 lb gnocchi\\n1 (14 oz) can chopped tomatoes\\n4 cups spinach\\nInstructions\\nBrown the gnocchi in a little oil for 5 minutes.\\nAdd the tomatoes and spinach and simmer for 10 minutes.\\nNotes\\nKeeps for 2 days in the fridge.\\nNutrition\\nCalories: 320kcal\\nDid you make this?\\nLeave a comment below.\\nComments\\nMaya says: We loved it!")',
    );
    assert.equal(
      go(
        "[pasted.title, pasted.guessed, pasted.source, pasted.serves, pasted.time, pasted.ingredients, pasted.method, pasted.notes, pasted.about, pasted.left.length, pasted.under.join('+')].join(' | ')",
      ),
      'Skillet Gnocchi | false | Dana Wren | 4 | Prep 5 minutes · Cook 15 minutes | 1 lb gnocchi\n1 (14 oz) can chopped tomatoes\n4 cups spinach | Brown the gnocchi in a little oil for 5 minutes.\nAdd the tomatoes and spinach and simmer for 10 minutes. | Keeps for 2 days in the fridge. | Crisp gnocchi in a quick tomato sauce. | 10 | Nutrition+Comments',
    );

    // Written out by an assistant: pictures on its headings, and talk before and after.
    go(
      'pasted = recipeFromText("Sure! Here’s a simple recipe for banana bread:\\n\\n## 🍌 Banana Bread\\n\\n**⏱️ Prep time:** 10 minutes\\n**🍽️ Serves:** 8\\n\\n### 🧂 Ingredients\\n- 3 ripe bananas\\n- 2 cups flour\\n- 1 egg\\n\\n### 👩‍🍳 Instructions\\n1. Mash the bananas in a bowl.\\n2. Stir in the flour and the egg.\\n3. Bake at 350°F for 50 minutes.\\n\\nEnjoy your banana bread! Let me know if you’d like a version with nuts.")',
    );
    assert.equal(
      go(
        "[pasted.title, pasted.guessed, pasted.serves, pasted.time, pasted.ingredients, pasted.method, pasted.notes, pasted.left.join(' + ')].join(' | ')",
      ),
      'Banana Bread | false | 8 | Prep 10 minutes | 3 ripe bananas\n2 cups flour\n1 egg | Mash the bananas in a bowl.\nStir in the flour and the egg.\nBake at 350°F for 50 minutes. |  | Sure! Here’s a simple recipe for banana bread: + Enjoy your banana bread! + Let me know if you’d like a version with nuts.',
    );

    // Typed by hand, with no sign of a website in it: every line of it is kept, also one
    // a card would have ("Difficulty") and one that sounds like a button ("Share with…").
    go(
      'pasted = recipeFromText("Gran’s Shortbread\\nMakes about 20\\nDifficulty: easy\\n\\n6 oz plain flour\\n4 oz butter\\n2 oz caster sugar\\npinch of salt\\n\\nRub the butter into the flour and sugar.\\nPress into a tin, prick all over\\nBake 40 minutes at 150C\\nShare with the neighbours.")',
    );
    assert.equal(
      go('JSON.stringify(pasted)'),
      JSON.stringify({
        title: 'Gran’s Shortbread',
        course: '',
        serves: 'about 20',
        time: '',
        // A name that says whose it is fills "From" too.
        source: 'Gran',
        ingredients: '6 oz plain flour\n4 oz butter\n2 oz caster sugar\npinch of salt',
        method:
          'Rub the butter into the flour and sugar.\nPress into a tin, prick all over\nBake 40 minutes at 150C\nShare with the neighbours.',
        notes: 'Difficulty: easy',
        about: '',
        guessed: false,
        left: [],
        prices: 0,
        under: [],
        unread: 0,
      }),
    );
    assert.equal(go('leftOutHtml(pasted)'), '');

    // Pastes of many kinds, each invented for what it shows: what is said of it, the paste,
    // and what the sorter is to make of it.
    const sorts = (text) =>
      JSON.parse(go('JSON.stringify(recipeFromText(' + JSON.stringify(text) + '))'));
    for (const [why, text, want] of [
      [
        'no headings: what goes in without an amount, and a step that begins with the same word',
        'Brown Butter Biscuits\n2 cups flour\nBrown sugar\nPinch of salt\n1 stick butter\nBrown the butter in a pan.\nStir in the sugar, salt and flour.\nBake 12 minutes at 350.',
        {
          title: 'Brown Butter Biscuits',
          ingredients: '2 cups flour\nBrown sugar\nPinch of salt\n1 stick butter',
          method:
            'Brown the butter in a pan.\nStir in the sugar, salt and flour.\nBake 12 minutes at 350.',
        },
      ],
      [
        'a step with its label run into it',
        'Tomato Rice\nPrint\nIngredients\n1 cup rice\n1 can tomatoes\nInstructions\nStep 1In a large skillet, toast the rice for 2 minutes.\nStep 2Add the tomatoes and simmer for 15 minutes.',
        {
          ingredients: '1 cup rice\n1 can tomatoes',
          method:
            'In a large skillet, toast the rice for 2 minutes.\nAdd the tomatoes and simmer for 15 minutes.',
          left: ['Print'],
        },
      ],
      [
        'a card line that says "Method" beside its others',
        'Bean Stew\nCategory: Dinner\nMethod: Stovetop\nCuisine: Italian\nIngredients\n2 cans beans\n1 onion\nInstructions\nSoften the onion.\nAdd the beans and simmer 20 minutes.',
        {
          course: 'Dinner',
          method: 'Soften the onion.\nAdd the beans and simmer 20 minutes.',
          notes: 'Method: Stovetop\nCuisine: Italian',
        },
      ],
      [
        'a page: the recipe ends where its readers begin',
        'Plum Cake\nJump to Recipe\nIngredients\n6 plums\n1 cup flour\nInstructions\nHalve the plums.\nBake 40 minutes.\nReviews\nPat\nI added cinnamon. Lovely!\nIngredients were easy to find.\nYou might also like\nPear Cake',
        {
          method: 'Halve the plums.\nBake 40 minutes.',
          left: ['Jump to Recipe'],
          under: ['Reviews'],
        },
      ],
      [
        'a book page: lines broken by the page, and set in',
        '112  CAKES AND BAKES\n\nHoney Loaf\n\nServes 8\n\n250 g plain flour, sifted with a pinch\n   of salt\n150 g runny honey, plus extra\n   to glaze\n2 eggs\n\n1  Heat the oven to 170C and line a\nloaf tin with paper.\n2  Beat everything together until\nsmooth, then pour into the tin.\n3  Bake for 45 minutes.',
        {
          title: 'Honey Loaf',
          serves: '8',
          ingredients:
            '250 g plain flour, sifted with a pinch of salt\n150 g runny honey, plus extra to glaze\n2 eggs',
          method:
            'Heat the oven to 170C and line a loaf tin with paper.\nBeat everything together until smooth, then pour into the tin.\nBake for 45 minutes.',
          left: ['112 CAKES AND BAKES'],
        },
      ],
      [
        'step numbers on lines of their own',
        'Pea Soup\nIngredients\n2 cups peas\n1 onion\nDirections\n1\nSoften the onion.\n2\nAdd the peas and simmer for 10 minutes.\n3\nBlend.',
        { method: 'Soften the onion.\nAdd the peas and simmer for 10 minutes.\nBlend.' },
      ],
      [
        'a caption: a picture after the name, tags, keycap numbers',
        'CRISPY CHILI NOODLES 🍜 the ones you keep asking for!! #noodles #easydinner\n\nYou need:\n200g noodles\n2 tbsp chili oil\n1 clove garlic\n\nTo make:\n1️⃣ boil the noodles\n2️⃣ fry the garlic in the oil\n3️⃣ toss it all together\n\nfollow for more 🔥',
        {
          title: 'Crispy Chili Noodles',
          guessed: false,
          ingredients: '200g noodles\n2 tbsp chili oil\n1 clove garlic',
          method: 'boil the noodles\nfry the garlic in the oil\ntoss it all together',
          left: ['the ones you keep asking for!!', 'follow for more', '#noodles #easydinner'],
        },
      ],
      [
        'typed: Equipment and Comments are the cook’s own',
        'Sunday Roast Potatoes\n\nEquipment\nRoasting tin\n\nIngredients\n1 kg potatoes\n3 tbsp oil\n\nMethod\nParboil the potatoes for 8 minutes.\nRoast for 45 minutes.\n\nComments\nDad likes them extra crisp.',
        {
          ingredients: '1 kg potatoes\n3 tbsp oil',
          method: 'Parboil the potatoes for 8 minutes.\nRoast for 45 minutes.',
          notes: 'Equipment:\nRoasting tin\nComments:\nDad likes them extra crisp.',
        },
      ],
      [
        'a letter: hello, the name over the list, goodbye',
        'Hi Sam,\nHere is the soup you asked about.\n\nPotato Soup\n6 potatoes, peeled\n1 onion\n4 cups stock\n\nBoil everything until soft, about 20 minutes.\nMash a little and season.\n\nLove, Mum',
        {
          title: 'Potato Soup',
          source: 'Mum',
          ingredients: '6 potatoes, peeled\n1 onion\n4 cups stock',
          method: 'Boil everything until soft, about 20 minutes.\nMash a little and season.',
          left: ['Hi Sam,', 'Here is the soup you asked about.', 'Love, Mum'],
        },
      ],
      [
        'parts with colons, and a step of one word',
        'Lemon Squares\nCrust:\n1 cup flour\n1/2 cup butter\nFilling:\n2 eggs\n1 cup sugar\nPress the crust into a tin.\nBake.\nPour the filling over and bake 20 minutes more.',
        {
          title: 'Lemon Squares',
          ingredients: 'Crust:\n1 cup flour\n1/2 cup butter\nFilling:\n2 eggs\n1 cup sugar',
          method:
            'Press the crust into a tin.\nBake.\nPour the filling over and bake 20 minutes more.',
        },
      ],
      [
        'steps counted past nine',
        'Stew\nIngredients\n1 onion\nMethod\n9. Stir.\n10. Simmer for 10 minutes.\n11. Serve.',
        { method: 'Stir.\nSimmer for 10 minutes.\nServe.' },
      ],
      [
        'steps that begin "Verb:", and one with arrows',
        'Flatbread\n2 cups flour\n1 cup yogurt\n\nMix: flour and yogurt into a dough\nRest: 10 minutes\nRoll out → cook 2 minutes a side → brush with butter',
        {
          time: '',
          ingredients: '2 cups flour\n1 cup yogurt',
          method:
            'Mix: flour and yogurt into a dough\nRest: 10 minutes\nRoll out → cook 2 minutes a side → brush with butter',
        },
      ],
      [
        'a card on one line',
        'Lemon Chicken\nPrep 15 min | Cook 20 min | Total 35 min | Serves 4\n\nIngredients\n4 chicken thighs\n1 lemon\n\nMethod\nBrown the chicken.\nAdd the lemon and roast for 20 minutes.',
        { serves: '4', time: '35 min', left: [] },
      ],
      [
        'steps under the list with no heading of their own',
        'Pesto\nIngredients:\n2 cups basil\n1/2 cup pine nuts\n1 clove garlic\n\nBlitz everything in a blender.\nLoosen with oil.',
        {
          ingredients: '2 cups basil\n1/2 cup pine nuts\n1 clove garlic',
          method: 'Blitz everything in a blender.\nLoosen with oil.',
        },
      ],
      [
        'amounts in words',
        'Garlic Toast\nhalf a baguette\na knob of butter\ntwo cloves of garlic\nMash the garlic into the butter.\nSpread and grill for 3 minutes.',
        {
          title: 'Garlic Toast',
          ingredients: 'half a baguette\na knob of butter\ntwo cloves of garlic',
          method: 'Mash the garlic into the butter.\nSpread and grill for 3 minutes.',
        },
      ],
      [
        'amounts run into their words',
        'Garlic Pasta\nIngredients\n1(16-ounce) package spaghetti\n3garlic cloves, sliced\n1lemon, cut into wedges\nInstructions\nBoil the pasta.\nFry the garlic and toss.',
        {
          ingredients:
            '1 (16-ounce) package spaghetti\n3 garlic cloves, sliced\n1 lemon, cut into wedges',
        },
      ],
      [
        'a shop: what it sells under each line, with its price',
        'Home → Recipes → Chicken Traybake\nChicken Traybake\nPrep 10 min | Cook 40 min | Serves 4\nIngredients (4)\nShop this recipe\n4 chicken thighs\nGreenway Farm Chicken Thighs, 1 kg\n£4.50\nAdd to basket\n2 red onions\nGreenway Red Onions, each\n45p\nAdd to basket\n1 tbsp olive oil\nGreenway Olive Oil, 500 ml\n£3.20\nAdd to basket\n1 lemon\nGreenway Lemons, each\n40p\nAdd to basket\nAdd all 4 items to basket\nMethod\nHeat the oven to 200C.\nRoast everything in a tray for 40 minutes.',
        {
          title: 'Chicken Traybake',
          serves: '4',
          time: 'Prep 10 min · Cook 40 min',
          ingredients: '4 chicken thighs\n2 red onions\n1 tbsp olive oil\n1 lemon',
          method: 'Heat the oven to 200C.\nRoast everything in a tray for 40 minutes.',
          prices: 0,
          left: [
            'Home → Recipes → Chicken Traybake',
            'Shop this recipe',
            'Greenway Farm Chicken Thighs, 1 kg',
            '£4.50',
            'Add to basket',
            'Greenway Red Onions, each',
            '45p',
            'Add to basket',
            'Greenway Olive Oil, 500 ml',
            '£3.20',
            'Add to basket',
            'Greenway Lemons, each',
            '40p',
            'Add to basket',
            'Add all 4 items to basket',
          ],
        },
      ],
      [
        'typed: steps said twice are done twice',
        'Rough Puff\n2 cups flour\n1 cup butter\nRoll out the dough.\nFold in thirds.\nChill 20 minutes.\nRoll out the dough.\nFold in thirds.\nChill 20 minutes.',
        {
          method:
            'Roll out the dough.\nFold in thirds.\nChill 20 minutes.\nRoll out the dough.\nFold in thirds.\nChill 20 minutes.',
        },
      ],
      [
        'tick boxes, headings between dashes, square bullets',
        '— INGREDIENTS —\n- [ ] 2 eggs\n- [x] 1 cup milk\n☐ 1 cup flour\n— METHOD —\n▪️ Whisk it all together.\n▪️ Fry in a hot pan.',
        {
          title: '',
          ingredients: '2 eggs\n1 cup milk\n1 cup flour',
          method: 'Whisk it all together.\nFry in a hot pan.',
        },
      ],
      [
        'how many and how long, in brackets',
        'Cinnamon Buns\n(serves 12, takes 2 hours start to finish)\n4 cups flour\n1 cup milk\nKnead the dough.\nBake 25 minutes.',
        {
          title: 'Cinnamon Buns',
          serves: '12',
          time: '2 hours',
          ingredients: '4 cups flour\n1 cup milk',
        },
      ],
      [
        'how many, and more said with it',
        'Bean Chili\nfeeds 4 and freezes fine\n2 cans beans\n1 can tomatoes\nSimmer everything for 30 minutes.',
        {
          serves: '4',
          method: 'Simmer everything for 30 minutes.',
          notes: 'feeds 4 and freezes fine',
        },
      ],
      [
        'one word that could head a part is the name when it stands alone',
        'Meatballs\n1 lb mince\n1 egg\nRoll into balls.\nFry for 10 minutes.',
        { title: 'Meatballs', ingredients: '1 lb mince\n1 egg' },
      ],
      [
        'two parts and no name',
        'Crust\n1 cup flour\n1/2 cup butter\n\nFilling\n2 eggs\n1 cup sugar\n\nPress the crust into a pan and bake 15 minutes.\nPour the filling over and bake 20 minutes more.',
        {
          title: '',
          ingredients: 'Crust:\n1 cup flour\n1/2 cup butter\nFilling:\n2 eggs\n1 cup sugar',
          method:
            'Press the crust into a pan and bake 15 minutes.\nPour the filling over and bake 20 minutes more.',
        },
      ],
      [
        'the name said in passing',
        'Okay, this is the flapjack recipe from school.\n\n250g oats\n125g butter\n\nMelt the butter and stir in the oats.\nBake 20 minutes.',
        {
          title: 'Flapjack',
          guessed: true,
          left: ['Okay, this is the flapjack recipe from school.'],
        },
      ],
      [
        'typed: a last line that sounds like a button',
        'Print Shop Cookies\n(the ones Dad brought to work every Friday)\n\n2 cups flour\n1 cup sugar\n\nMix and bake 10 minutes.\nShare with friends',
        {
          title: 'Print Shop Cookies',
          method: 'Mix and bake 10 minutes.',
          notes: '(the ones Dad brought to work every Friday)',
          left: ['Share with friends'],
        },
      ],
      [
        'what goes in "to fill"',
        'Victoria Sponge\nIngredients\n200g butter\n200g sugar\n4 eggs\njam and cream to fill\nMethod\nBeat everything together.\nBake 25 minutes.',
        { ingredients: '200g butter\n200g sugar\n4 eggs\njam and cream to fill' },
      ],
      [
        'bought things with no amount',
        'Chicken Stir Fry\nIngredients\n2 chicken breasts\n1 red pepper\nSoy sauce\nRice\nMethod\nFry the chicken and pepper.\nSplash in the soy sauce and serve over rice.',
        { ingredients: '2 chicken breasts\n1 red pepper\nSoy sauce\nRice' },
      ],
      [
        '"Rice" over a part of the list',
        'Chicken and Rice\nIngredients\nFor the chicken\n2 chicken breasts\n1 tsp paprika\n\nRice\n1 cup rice\n2 cups water\nMethod\nRoast the chicken for 25 minutes.\nSimmer the rice for 12 minutes.',
        {
          ingredients:
            'For the chicken:\n2 chicken breasts\n1 tsp paprika\nRice:\n1 cup rice\n2 cups water',
        },
      ],
      [
        'a method in one paragraph',
        'Tuna Bake\n1 pkg noodles\n2 cans tuna\n1 can soup\n\nMix noodles, tuna and soup in a casserole. Spread crackers over the top. It will look dry. Bake 45 minutes.',
        {
          method:
            'Mix noodles, tuna and soup in a casserole.\nSpread crackers over the top. It will look dry.\nBake 45 minutes.',
        },
      ],
      [
        'a method in lines of several sentences each',
        'Barley Stew\n\nIngredients\n1 onion\n1 cup barley\n\nInstructions\nSoften. Cook the onion in a little oil for 5 minutes.\nSimmer. Add the barley and 4 cups of water. Bring to a boil.\nFinish. Cook for 40 minutes. Season well.',
        {
          method:
            'Soften. Cook the onion in a little oil for 5 minutes.\nSimmer. Add the barley and 4 cups of water. Bring to a boil.\nFinish. Cook for 40 minutes. Season well.',
        },
      ],
      [
        'a page: who wrote it beside the day, what it sells, and what goes with it',
        'Hearth & Crumb\nHome » Baking » Oat Muffins\nOat Muffins\nPublished: Mar 4, 2026 · Modified: Aug 19, 2026 by Marta Lind · This post may contain affiliate links\nJump to Recipe\nIngredients\n1 cup Golden Acre Rolled Oats\n1 cup buttermilk\n1 egg\nBUY NOW\nGolden Acre Rolled Oats\nInstructions\nSoak the oats in the buttermilk.\nStir in the egg and bake for 20 minutes.\nNotes\nFreeze for up to 3 months.\nGoes well with\nSpiced apple butter\nHoney whipped cream',
        {
          title: 'Oat Muffins',
          source: 'Marta Lind',
          ingredients: '1 cup Golden Acre Rolled Oats\n1 cup buttermilk\n1 egg',
          notes: 'Freeze for up to 3 months.',
          under: ['Goes well with'],
          left: [
            'Hearth & Crumb',
            'Home » Baking » Oat Muffins',
            'Published: Mar 4, 2026 · Modified: Aug 19, 2026 by Marta Lind · This post may contain affiliate links',
            'Jump to Recipe',
            'BUY NOW',
            'Golden Acre Rolled Oats',
          ],
        },
      ],
      [
        'an assistant: talk, then the name over what a card says',
        'Absolutely! Flatbread pizza is easier than it sounds. Here’s a reliable version:\n\n**Skillet Flatbread Pizzas**\n*Makes 4 small pizzas · about 45 minutes*\n\n**For the dough**\n* 2 cups flour\n* 3/4 cup yogurt\n\n**Toppings**\n* 1 cup mozzarella\n\n**Instructions**\n1. Stir the flour and yogurt into a dough.\n2. Cook in a dry skillet for 2 minutes per side.\n\nWould you like a gluten-free option? Just let me know!',
        {
          title: 'Skillet Flatbread Pizzas',
          serves: '4 small pizzas',
          time: 'about 45 minutes',
          ingredients: 'For the dough:\n2 cups flour\n3/4 cup yogurt\nToppings:\n1 cup mozzarella',
          method:
            'Stir the flour and yogurt into a dough.\nCook in a dry skillet for 2 minutes per side.',
          notes: 'Flatbread pizza is easier than it sounds.',
          left: [
            'Absolutely!',
            'Here’s a reliable version:',
            'Would you like a gluten-free option?',
            'Just let me know!',
          ],
        },
      ],
      [
        'a note straight after the last step',
        'Honey Dressing\njuice of 2 limes\n1 T honey\n3 T olive oil\n\nShake in a jar.\nKeeps a week in the fridge.',
        { method: 'Shake in a jar.', notes: 'Keeps a week in the fridge.' },
      ],
      [
        'a chat: only what the one who wrote most of it said, and what was said in passing',
        '[18/10, 17:40] Jo: mum can you send the bean thing\n[18/10, 17:42] Mum: ok here goes\n[18/10, 17:42] Mum: 2 tins butter beans\n1 onion\nbig spoon of paprika\n[18/10, 17:43] Mum: fry the onion, add the rest and simmer 15 min\n[18/10, 17:44] Jo: thanks!!\n[18/10, 17:45] Mum: will do. feeds 4 by the way',
        {
          title: '',
          serves: '4',
          time: '',
          source: 'Mum',
          ingredients: '2 tins butter beans\n1 onion\nbig spoon of paprika',
          method: 'fry the onion, add the rest and simmer 15 min',
          notes: '',
          left: [
            '[18/10, 17:40] Jo: mum can you send the bean thing',
            '[18/10, 17:44] Jo: thanks!!',
            'ok here goes',
            'will do.',
          ],
        },
      ],
      [
        'cells out of a spreadsheet',
        'Cheese Scones\t\t\nServes\t8\t\nQty\tUnit\tIngredient\n225\tg\tself-raising flour\n50\tg\tbutter\n100\tg\tcheddar, grated\n120\tml\tmilk\nStep\tWhat to do\t\n1\tRub the butter into the flour.\t\n2\tStir in the cheese and milk.\t\n3\tBake for 12 minutes.\t',
        {
          title: 'Cheese Scones',
          serves: '8',
          time: '',
          source: '',
          ingredients: '225 g self-raising flour\n50 g butter\n100 g cheddar, grated\n120 ml milk',
          method:
            'Rub the butter into the flour.\nStir in the cheese and milk.\nBake for 12 minutes.',
          notes: '',
          left: [],
        },
      ],
      [
        'a clipping: words the page broke in two, and a method that runs on',
        'Plum and Almond Traybake\nServes 12\n200g butter, softened\n200g caster sugar\n3 eggs\n175g self-raising flour\n6 plums, stoned and quar-\ntered\nHeat the oven to 180C and line a heavy-\nbased tin with baking paper. Beat the but-\nter and sugar until pale, then add the eggs\none at a time. Fold in the flour, spoon into\nthe tin and press the plums on top. Bake for\n40 minutes until golden. Cool before cut-\nting into squares.\nPictured overleaf',
        {
          title: 'Plum and Almond Traybake',
          serves: '12',
          time: '',
          source: '',
          ingredients:
            '200g butter, softened\n200g caster sugar\n3 eggs\n175g self-raising flour\n6 plums, stoned and quartered',
          method:
            'Heat the oven to 180C and line a heavy-based tin with baking paper.\nBeat the butter and sugar until pale, then add the eggs one at a time.\nFold in the flour, spoon into the tin and press the plums on top.\nBake for 40 minutes until golden.\nCool before cutting into squares.',
          notes: '',
          left: ['Pictured overleaf'],
        },
      ],
      [
        'a handout: what stands at the head and foot of each page',
        'Riverside Cookery School\nPage 1 of 2\n\nCardamom Buns\nMakes 12 buns\n\n500 g strong flour\n7 g yeast\n300 ml milk\n\nRiverside Cookery School\nPage 2 of 2\n\n1. Knead everything to a soft dough.\n2. Shape into 12 buns and leave to rise.\n3. Bake for 15 minutes.\n\nFor class use only. Please do not copy or share.',
        {
          title: 'Cardamom Buns',
          serves: '12 buns',
          time: '',
          source: '',
          ingredients: '500 g strong flour\n7 g yeast\n300 ml milk',
          method:
            'Knead everything to a soft dough.\nShape into 12 buns and leave to rise.\nBake for 15 minutes.',
          notes: '',
          left: [
            'Riverside Cookery School',
            'Page 1 of 2',
            'Riverside Cookery School',
            'Page 2 of 2',
            'For class use only. Please do not copy or share.',
          ],
        },
      ],
      [
        'a letter: who signed it, and what the tablet added',
        'Hi Priya,\n\nHere is the chutney you liked.\n\nApple Chutney\n1 kg apples, chopped\n2 onions\n300 ml vinegar\n250 g sugar\n\nSimmer everything for an hour, stirring now and then. Pot while hot.\n\nLots of love,\nAunt Meera\n\nSent from my tablet',
        {
          title: 'Apple Chutney',
          serves: '',
          time: '',
          source: 'Aunt Meera',
          ingredients: '1 kg apples, chopped\n2 onions\n300 ml vinegar\n250 g sugar',
          method: 'Simmer everything for an hour, stirring now and then.\nPot while hot.',
          notes: '',
          left: [
            'Hi Priya,',
            'Here is the chutney you liked.',
            'Lots of love,',
            'Aunt Meera',
            'Sent from my tablet',
          ],
        },
      ],
      [
        'a page: what it says of each piece, and what it sells',
        'Oat Bars\nIngredients for 12 pieces\n200 g oats\n100 g honey\nPreparation\nMix the oats and honey.\nBake for 20 minutes.\nNutritional values per piece\nEnergy 120 kcal\nFat 4 g\nFeatured products\nMeadow Oats 1 kg',
        {
          title: 'Oat Bars',
          serves: '12 pieces',
          time: '',
          source: '',
          ingredients: '200 g oats\n100 g honey',
          method: 'Mix the oats and honey.\nBake for 20 minutes.',
          notes: '',
          left: [],
          under: ['Nutritional values per piece', 'Featured products'],
        },
      ],
      [
        'how many, as a main and as a side',
        'Roast Squash Salad\nServes 2 as a main, 4 as a side\n1 squash\n2 handfuls rocket\nRoast the squash for 40 minutes.\nToss with the rocket.',
        {
          title: 'Roast Squash Salad',
          serves: '2 as a main, 4 as a side',
          time: '',
          source: '',
          ingredients: '1 squash\n2 handfuls rocket',
          method: 'Roast the squash for 40 minutes.\nToss with the rocket.',
          notes: '',
          left: [],
        },
      ],
      [
        'how many, in brackets after the name',
        'Cheese scones (makes 8)\n225g flour\n50g butter\n100g cheese\nRub in the butter.\nBake 12 minutes.',
        {
          title: 'Cheese scones',
          serves: '8',
          time: '',
          source: '',
          ingredients: '225g flour\n50g butter\n100g cheese',
          method: 'Rub in the butter.\nBake 12 minutes.',
          notes: '',
          left: [],
        },
      ],
      [
        'a name with its label',
        'Recipe for: Ginger Loaf\n200g flour\n2 tsp ground ginger\n100g treacle\nMix and bake for 45 minutes.',
        {
          title: 'Ginger Loaf',
          serves: '',
          time: '',
          source: '',
          ingredients: '200g flour\n2 tsp ground ginger\n100g treacle',
          method: 'Mix and bake for 45 minutes.',
          notes: '',
          left: [],
        },
      ],
      [
        'a page: its name on the tab, and who cooked and who took the picture',
        'Spiced Carrot Soup | The Tin Kettle\nHome\nRecipes\nSpiced Carrot Soup\nRecipe: Nell Ashby\nPhotograph: Tom Reed\nIngredients\n500 g carrots\n1 tsp cumin\nMethod\nSimmer the carrots with the cumin for 20 minutes.\nBlend until smooth.',
        {
          title: 'Spiced Carrot Soup',
          serves: '',
          time: '',
          source: 'Nell Ashby',
          ingredients: '500 g carrots\n1 tsp cumin',
          method: 'Simmer the carrots with the cumin for 20 minutes.\nBlend until smooth.',
          notes: '',
          left: [
            'Spiced Carrot Soup | The Tin Kettle',
            'Home',
            'Recipes',
            'Recipe: Nell Ashby',
            'Photograph: Tom Reed',
          ],
        },
      ],
      [
        'a card on one line, with how hard it is',
        'Fish Pie\nPrep 30 mins | Cook 45 mins | Serves 6 | Easy\nIngredients\n500 g white fish\n1 kg potatoes\nMethod\nPoach the fish.\nTop with mash and bake.',
        {
          title: 'Fish Pie',
          serves: '6',
          time: 'Prep 30 mins · Cook 45 mins',
          source: '',
          ingredients: '500 g white fish\n1 kg potatoes',
          method: 'Poach the fish.\nTop with mash and bake.',
          notes: 'Difficulty: Easy',
          left: [],
        },
      ],
      [
        'what else is needed is a note',
        'Lemon Tart\nIngredients\n1 sheet pastry\n3 lemons\n3 eggs\nYou will also need: a 23cm tart tin\nMethod\nLine the tin with the pastry.\nFill and bake for 30 minutes.',
        {
          title: 'Lemon Tart',
          serves: '',
          time: '',
          source: '',
          ingredients: '1 sheet pastry\n3 lemons\n3 eggs',
          method: 'Line the tin with the pastry.\nFill and bake for 30 minutes.',
          notes: 'You will also need: a 23cm tart tin',
          left: [],
        },
      ],
      [
        'headings with a dash for their colon',
        'Flapjacks\nIngredients -\n250g oats\n125g butter\ngolden syrup\nMethod -\nMelt butter and syrup. Stir in oats.\nBake 20 min at 180.\nNotes-\nkeeps a week in a tin',
        {
          title: 'Flapjacks',
          serves: '',
          time: '',
          source: '',
          ingredients: '250g oats\n125g butter\ngolden syrup',
          method: 'Melt butter and syrup. Stir in oats.\nBake 20 min at 180.',
          notes: 'keeps a week in a tin',
          left: [],
        },
      ],
      [
        'a newsletter: who sent it, and what stands under it',
        'From: Saltmarsh Kitchen <hello@saltmarsh.example>\nSubject: This week: leek and potato soup\nView in browser\n\nLeek and Potato Soup\nServes 4\n\n3 leeks, sliced\n2 potatoes, diced\n1 litre stock\n\nSoften the leeks in butter.\nAdd the potatoes and stock and simmer for 20 minutes.\n\nUntil next week,\nRowan\n\nYou are receiving this because you signed up at saltmarsh.example.\nUnsubscribe',
        {
          title: 'Leek and Potato Soup',
          serves: '4',
          time: '',
          source: 'Saltmarsh Kitchen',
          ingredients: '3 leeks, sliced\n2 potatoes, diced\n1 litre stock',
          method:
            'Soften the leeks in butter.\nAdd the potatoes and stock and simmer for 20 minutes.',
          notes: '',
          left: [
            'From: Saltmarsh Kitchen <hello@saltmarsh.example>',
            'Subject: This week: leek and potato soup',
            'View in browser',
            'Until next week,',
            'Rowan',
            'You are receiving this because you signed up at saltmarsh.example.',
            'Unsubscribe',
          ],
        },
      ],
      [
        'a range broken at its dash, and a hyphen only the page shows',
        'Oat Biscuits\n100g oats\n50g butter\n2 tbsp golden syrup\nMix every­\nthing together. Bake for 10-\n12 minutes at 180C.',
        {
          title: 'Oat Biscuits',
          serves: '',
          time: '',
          source: '',
          ingredients: '100g oats\n50g butter\n2 tbsp golden syrup',
          method: 'Mix everything together.\nBake for 10-12 minutes at 180C.',
          notes: '',
          left: [],
        },
      ],
      [
        'a comment under a page: who wrote it and when, and the buttons that end it',
        'Marmalade Loaf - Comments\nHome\nRecipes\nComments (14)\nBrambleKate\nMarch 3, 2026 at 6:41 pm\nI make mine like this and it never fails.\nSeville Orange Loaf\n200 g self-raising flour\n100 g butter\n3 tbsp marmalade\n2 eggs\nRub the butter into the flour, stir in the rest and bake for 45 minutes at 170C.\nReply\nReport\nOldTomBakes\nMarch 4, 2026 at 8:02 am\nLovely, thank you!\nReply',
        {
          title: 'Seville Orange Loaf',
          serves: '',
          time: '',
          source: 'BrambleKate',
          ingredients: '200 g self-raising flour\n100 g butter\n3 tbsp marmalade\n2 eggs',
          method:
            'Rub the butter into the flour, stir in the rest and bake for 45 minutes at 170C.',
          notes: '',
          about: 'I make mine like this and it never fails.',
          left: [
            'Marmalade Loaf - Comments',
            'Home',
            'Recipes',
            'BrambleKate',
            'March 3, 2026 at 6:41 pm',
            'Reply',
          ],
          under: ['Reply'],
        },
      ],
      [
        'a page of search results: a row of buttons, and a question that ends the method',
        'All\nImages\nVideos\nShopping\nTools\nQuick Tomato Soup\nNettle & Crumb\n4.8 (212) · 25 min\nIngredients\n1 onion\n2 tins tomatoes\n500 ml stock\nInstructions\nSoften the onion in a little oil.\nAdd the tomatoes and stock and simmer for 15 minutes.\nBlend until smooth.\nRecipe may be summarized.\nCan you freeze tomato soup?\nYes, for up to three months.',
        {
          title: 'Quick Tomato Soup',
          serves: '',
          time: '',
          source: '',
          ingredients: '1 onion\n2 tins tomatoes\n500 ml stock',
          method:
            'Soften the onion in a little oil.\nAdd the tomatoes and stock and simmer for 15 minutes.\nBlend until smooth.',
          notes: '',
          left: [
            'All',
            'Images',
            'Videos',
            'Shopping',
            'Tools',
            'Nettle & Crumb',
            '4.8 (212) · 25 min',
            'Recipe may be summarized.',
            'Can you freeze tomato soup?',
          ],
          under: ['Can you freeze tomato soup?'],
        },
      ],
      [
        'how much it makes, said in the story',
        'Elderflower Cordial\nThis is the cordial we make every June. Makes about 1 litre.\n20 elderflower heads\n1 kg sugar\n2 lemons\nSteep everything overnight.\nStrain and bottle.',
        {
          title: 'Elderflower Cordial',
          serves: 'about 1 litre',
          time: '',
          source: '',
          ingredients: '20 elderflower heads\n1 kg sugar\n2 lemons',
          method: 'Steep everything overnight.\nStrain and bottle.',
          notes: 'This is the cordial we make every June. Makes about 1 litre.',
          left: [],
        },
      ],
      [
        'a chat with each name on a line of its own: what was asked names the dish',
        'Dani\ncan you send me the recipe for those cheese straws\n\nYou\nsure!\n200g puff pastry\n100g grated cheddar\n1 egg, beaten\nroll the cheese into the pastry, cut into strips, brush with egg and bake 12 min at 200\n\nDani\namazing thanks x\n\nYou\nno problem',
        {
          title: 'Cheese Straws',
          guessed: true,
          serves: '',
          time: '',
          source: '',
          ingredients: '200g puff pastry\n100g grated cheddar\n1 egg, beaten',
          method:
            'roll the cheese into the pastry, cut into strips, brush with egg and bake 12 min at 200',
          notes: '',
          left: [
            'can you send me the recipe for those cheese straws',
            'amazing thanks x',
            'sure!',
            'no problem',
          ],
        },
      ],
      [
        'a list written on one line',
        'Pancakes\n2 cups flour, 1 tsp salt, 3 eggs, 1 cup milk\nWhisk everything together and fry in a hot pan.',
        {
          title: 'Pancakes',
          serves: '',
          time: '',
          source: '',
          ingredients: '2 cups flour\n1 tsp salt\n3 eggs\n1 cup milk',
          method: 'Whisk everything together and fry in a hot pan.',
          notes: '',
          left: [],
        },
      ],
      [
        'what is needed, said after a colon',
        'Guacamole\nyou need: 3 ripe avocados, 1 lime, 1 small red onion, a handful of coriander\nMash everything together with a fork.',
        {
          title: 'Guacamole',
          serves: '',
          time: '',
          source: '',
          ingredients: '3 ripe avocados\n1 lime\n1 small red onion\na handful of coriander',
          method: 'Mash everything together with a fork.',
          notes: '',
          left: [],
        },
      ],
      [
        'commas that count nothing off',
        'Meatloaf\nIngredients\n1 onion, finely chopped\n3 eggs, 2 whole and 1 separated, at room temperature\n1 cup mixed nuts (almonds, walnuts, pecans)\nMethod\n2 tbsp oil, 1 onion, 2 carrots go in first. Fry gently.\nAdd the rest and bake 1 hour.',
        {
          title: 'Meatloaf',
          serves: '',
          time: '',
          source: '',
          ingredients:
            '1 onion, finely chopped\n3 eggs, 2 whole and 1 separated, at room temperature\n1 cup mixed nuts (almonds, walnuts, pecans)',
          method:
            '2 tbsp oil, 1 onion, 2 carrots go in first. Fry gently.\nAdd the rest and bake 1 hour.',
          notes: '',
          left: [],
        },
      ],
      [
        'told in one breath, as it is spoken into a telephone',
        'Ok so this is the leek and potato soup dad makes before I forget it. Serves four. You need three leeks, two potatoes, one onion and a litre of stock new line soften the leeks and onion in butter new line add the potatoes and stock and simmer twenty minutes. It freezes well.',
        {
          title: 'Leek and Potato Soup',
          guessed: true,
          serves: 'four',
          time: '',
          source: 'Dad',
          ingredients: 'three leeks\ntwo potatoes\none onion\na litre of stock',
          method:
            'soften the leeks and onion in butter\nadd the potatoes and stock and simmer twenty minutes.',
          notes: 'It freezes well.',
          left: ['Ok so this is the leek and potato soup dad makes before I forget it.'],
        },
      ],
      [
        'what to cook with, before a list that has no heading',
        "Gran's Dinner Rolls\n\nEquipment\nstand mixer\n2 loaf tins\n\n2 cups flour\n1 cup milk\n1 tbsp yeast\n\nMix everything and knead 10 minutes. Prove 1 hour. Bake 25 minutes.",
        {
          title: "Gran's Dinner Rolls",
          serves: '',
          time: '',
          source: 'Gran',
          ingredients: '2 cups flour\n1 cup milk\n1 tbsp yeast',
          method: 'Mix everything and knead 10 minutes.\nProve 1 hour.\nBake 25 minutes.',
          notes: 'Equipment:\nstand mixer\n2 loaf tins',
          left: [],
        },
      ],
      [
        'the name, out of what was said with it',
        "ok here's the dip recipe!!\n\n1 tub cream cheese\n1 cup salsa\n2 cups shredded cheese\n\nmix the cream cheese and salsa, top with the cheese and bake 20 min",
        {
          title: 'Dip',
          guessed: true,
          serves: '',
          time: '',
          source: '',
          ingredients: '1 tub cream cheese\n1 cup salsa\n2 cups shredded cheese',
          method: 'mix the cream cheese and salsa, top with the cheese and bake 20 min',
          notes: '',
          left: ["ok here's the dip recipe!!"],
        },
      ],
      [
        'parts named again over their steps',
        'Lemon Layer Cake\n\nFor the cake\n2 cups flour\n1 cup sugar\n3 eggs\n\nFor the icing\n1 cup butter\n3 cups icing sugar\n\nFor the cake\nBeat the eggs and sugar.\nFold in the flour and bake 25 minutes.\n\nFor the icing\nBeat the butter until pale.\nAdd the icing sugar.',
        {
          title: 'Lemon Layer Cake',
          serves: '',
          time: '',
          source: '',
          ingredients:
            'For the cake:\n2 cups flour\n1 cup sugar\n3 eggs\nFor the icing:\n1 cup butter\n3 cups icing sugar',
          method:
            'For the cake:\nBeat the eggs and sugar.\nFold in the flour and bake 25 minutes.\nFor the icing:\nBeat the butter until pale.\nAdd the icing sugar.',
          notes: '',
          left: [],
        },
      ],
      [
        'typed for a friend: who it is from, how many it is for, an aside, a goodbye',
        "Sticky Ginger Cake - from Aunt Bea\n(for 6)\n\n225g self-raising flour\n1 tbsp ground ginger\n115g butter\n115g treacle\n\n1. Melt the butter and treacle together.\n(don't let it boil!)\n2. Stir into the flour and ginger.\n3. Bake for 45 minutes.\n\nEnjoy!\nBea x",
        {
          title: 'Sticky Ginger Cake',
          serves: '6',
          time: '',
          source: 'Aunt Bea',
          ingredients: '225g self-raising flour\n1 tbsp ground ginger\n115g butter\n115g treacle',
          method:
            "Melt the butter and treacle together. (don't let it boil!)\nStir into the flour and ginger.\nBake for 45 minutes.",
          notes: '',
          left: ['Enjoy!', 'Bea x'],
        },
      ],
      [
        'a letter sent on: it is from whoever wrote it first, and no address is kept',
        'From: Sam Okafor <sam@okafor.example>\nSubject: Fwd: the flatbreads\n\n---------- Forwarded message ---------\nFrom: Nia Hart <nia@hart.example>\nDate: Sun, 4 Jan 2026\nSubject: the flatbreads\n\nHi Sam,\n\nYoghurt Flatbreads\n250 g self-raising flour\n250 g plain yoghurt\n1 tsp salt\n\nMix to a dough, roll out and fry in a dry pan for 2 minutes a side.\n\nNia',
        {
          title: 'Yoghurt Flatbreads',
          serves: '',
          time: '',
          source: 'Nia Hart',
          ingredients: '250 g self-raising flour\n250 g plain yoghurt\n1 tsp salt',
          method: 'Mix to a dough, roll out and fry in a dry pan for 2 minutes a side.',
          notes: '',
          left: [
            'From: Sam Okafor <sam@okafor.example>',
            'Subject: Fwd: the flatbreads',
            'Forwarded message',
            'From: Nia Hart <nia@hart.example>',
            'Date: Sun, 4 Jan 2026',
            'Subject: the flatbreads',
            'Hi Sam,',
            'Nia',
          ],
        },
      ],
      [
        'a page out of an old book: its head, two things to a row, who gave it, the next recipe',
        '148 PUDDINGS\nQueen of Puddings\nMrs. D. Harlow, Thornby\n1 pint milk            2 oz. sugar\n2 oz. breadcrumbs      2 eggs\n3 tbsp. jam            rind of 1 lemon\nWarm the milk and pour over the crumbs. Add the yolks and rind and bake until set. Spread with jam, pile on the whisked whites and brown.\nServes 4.\nRice Mould\n2 oz. rice',
        {
          title: 'Queen of Puddings',
          serves: '4',
          time: '',
          source: 'Mrs. D. Harlow',
          ingredients:
            '1 pint milk\n2 oz. breadcrumbs\n3 tbsp. jam\n2 oz. sugar\n2 eggs\nrind of 1 lemon',
          method:
            'Warm the milk and pour over the crumbs.\nAdd the yolks and rind and bake until set.\nSpread with jam, pile on the whisked whites and brown.',
          notes: '',
          left: ['148 PUDDINGS', 'Mrs. D. Harlow, Thornby', 'Rice Mould'],
          under: ['Rice Mould'],
        },
      ],
      [
        'a card with blanks nobody filled in',
        'Recipe: Cheese Scones\nFrom the kitchen of: Joyce\nServes: 8    Prep time: ______    Cook time: 12 min\nIngredients:\n225 g self-raising flour\n50 g butter\n100 g cheddar\nDirections:\nRub in the butter, add the cheese and bake.\nNotes: ______________',
        {
          title: 'Cheese Scones',
          serves: '8',
          time: 'Cook 12 min',
          source: 'Joyce',
          ingredients: '225 g self-raising flour\n50 g butter\n100 g cheddar',
          method: 'Rub in the butter, add the cheese and bake.',
          notes: '',
          left: [],
        },
      ],
      [
        'a page anyone can edit: what its headings and footnotes carry',
        'Cookbook:Brown Bread\nFrom Open Larder, the cookbook anyone can edit\nJump to navigation\nJump to search\nIngredients[edit | edit source]\n500 g wholemeal flour[1]\n7 g yeast\n350 ml water\nProcedure[edit | edit source]\nMix everything to a dough.\nLeave to rise for an hour.[2]\nBake for 35 minutes.\nReferences[edit | edit source]\n1. Stoneground is best.\nCategory: Bread recipes',
        {
          title: 'Brown Bread',
          serves: '',
          time: '',
          source: '',
          ingredients: '500 g wholemeal flour\n7 g yeast\n350 ml water',
          method: 'Mix everything to a dough.\nLeave to rise for an hour.\nBake for 35 minutes.',
          notes: '',
          left: [
            'From Open Larder, the cookbook anyone can edit',
            'Jump to navigation',
            'Jump to search',
          ],
          under: ['References'],
        },
      ],
      [
        'a magazine: a name on two lines, who made it, a quotation, a tip, the next page',
        'WEEKNIGHT\nSMOKY BEAN\nHOTPOT\nServes 4 | Prep 10 mins | Cook 30 mins\nRECIPE Nell Ashby PHOTOGRAPH Tom Reed\n“The kind of supper that makes itself”\n1 onion, sliced\n2 tins butter beans\n1 tsp smoked paprika\n1 Soften the onion in a little oil.\n2 Add the beans and paprika and simmer for 25 minutes.\nGET AHEAD Make up to two days before and chill.\nTurn the page for more',
        {
          title: 'Smoky Bean Hotpot',
          serves: '4',
          time: 'Prep 10 mins · Cook 30 mins',
          source: 'Nell Ashby',
          ingredients: '1 onion, sliced\n2 tins butter beans\n1 tsp smoked paprika',
          method:
            'Soften the onion in a little oil.\nAdd the beans and paprika and simmer for 25 minutes.',
          notes:
            'WEEKNIGHT\n“The kind of supper that makes itself”\nGet ahead: Make up to two days before and chill.',
          left: ['RECIPE Nell Ashby PHOTOGRAPH Tom Reed', 'Turn the page for more'],
        },
      ],
      [
        'a box of ingredients sent to the door: amounts for two sizes',
        'Harissa Chicken Traybake\n2 | 4 servings\nIngredients\n2 | 4 chicken thighs\n1 | 2 red onions\n300 g | 600 g potatoes\nInstructions\nRoast everything for 35 minutes.',
        {
          title: 'Harissa Chicken Traybake',
          serves: '2 servings',
          time: '',
          source: '',
          ingredients: '2 chicken thighs\n1 red onions\n300 g potatoes',
          method: 'Roast everything for 35 minutes.',
          notes: '',
          left: [],
        },
      ],
      [
        'headings in another language',
        'Tortilla de patatas\nIngredientes\n4 patatas\n6 huevos\n1 cebolla\nPreparación\nFreír las patatas y la cebolla.\nAñadir los huevos y cuajar.',
        {
          title: 'Tortilla de patatas',
          serves: '',
          time: '',
          source: '',
          ingredients: '4 patatas\n6 huevos\n1 cebolla',
          method: 'Freír las patatas y la cebolla.\nAñadir los huevos y cuajar.',
          notes: '',
          left: [],
        },
      ],
      [
        'how many it makes, said at the end of the method',
        'Oat Cookies\n1 cup butter\n2 cups oats\n1 cup sugar\nCream the butter and sugar. Stir in the oats.\nBake 10 minutes. Makes 3 dozen.',
        {
          title: 'Oat Cookies',
          serves: '3 dozen',
          time: '',
          source: '',
          ingredients: '1 cup butter\n2 cups oats\n1 cup sugar',
          method: 'Cream the butter and sugar. Stir in the oats.\nBake 10 minutes.',
          notes: '',
          left: [],
        },
      ],
      [
        'a page that names itself above its menu and below its recipe',
        'The Tin Kettle\nHome\nRecipes\nAbout\nSpiced Plum Jam\nIngredients\n1 kg plums\n750 g sugar\nMethod\nSimmer the plums until soft.\nAdd the sugar and boil to a set.\n© 2026 The Tin Kettle',
        {
          title: 'Spiced Plum Jam',
          serves: '',
          time: '',
          source: 'The Tin Kettle',
          ingredients: '1 kg plums\n750 g sugar',
          method: 'Simmer the plums until soft.\nAdd the sugar and boil to a set.',
          notes: '',
          left: ['The Tin Kettle', 'Home', 'Recipes', 'About', '© 2026 The Tin Kettle'],
        },
      ],
      [
        'a page: its days, what to cook with, a file to fetch, and more of its recipes',
        'Courgette Fritters\nPublished: 12 May 2025\nUpdated: 3 June 2025\nKit\nLarge frying pan\nIngredients\n2 courgettes, grated\n100 g flour\n1 egg\nMethod\nMix everything together.\nFry spoonfuls until golden.\nDownload the recipe card (PDF)\nMore fritter recipes\nSweetcorn Fritters\nPea and Mint Fritters',
        {
          title: 'Courgette Fritters',
          serves: '',
          time: '',
          source: '',
          ingredients: '2 courgettes, grated\n100 g flour\n1 egg',
          method: 'Mix everything together.\nFry spoonfuls until golden.',
          notes: '',
          left: [
            'Published: 12 May 2025',
            'Updated: 3 June 2025',
            'Download the recipe card (PDF)',
          ],
          under: ['Kit', 'More fritter recipes'],
        },
      ],
      [
        'out of an e-book: what the reader adds under what was copied',
        'Pickled Red Onions\n2 red onions, thinly sliced\n150 ml cider vinegar\n1 tbsp sugar\nWarm the vinegar with the sugar and pour over the onions. Leave for an hour.\n\nExcerpt From\nThe Cold Pantry\nNell Ashby\nThis material may be protected by copyright.',
        {
          title: 'Pickled Red Onions',
          serves: '',
          time: '',
          source: 'The Cold Pantry, Nell Ashby',
          ingredients: '2 red onions, thinly sliced\n150 ml cider vinegar\n1 tbsp sugar',
          method: 'Warm the vinegar with the sugar and pour over the onions.\nLeave for an hour.',
          notes: '',
          left: [],
        },
      ],
      [
        'notes under a longer heading, and where it was read',
        'Soda Bread\nIngredients\n450 g flour\n1 tsp bicarbonate of soda\n400 ml buttermilk\nMethod\nMix quickly to a soft dough.\nBake for 40 minutes.\nNotes, tips, and variations\nAdd a handful of raisins for a tea loaf.\nReferences\n1. The Mill Book of Bread',
        {
          title: 'Soda Bread',
          serves: '',
          time: '',
          source: '',
          ingredients: '450 g flour\n1 tsp bicarbonate of soda\n400 ml buttermilk',
          method: 'Mix quickly to a soft dough.\nBake for 40 minutes.',
          notes: 'Add a handful of raisins for a tea loaf.\nReferences:\n1. The Mill Book of Bread',
          left: [],
        },
      ],
    ]) {
      const got = sorts(text);
      for (const [key, value] of Object.entries(want))
        assert.deepStrictEqual(got[key], value, why + ': ' + key);
    }

    // The list of what was left out: nothing of the paste is read as markup, and a long
    // list is cut short.
    go(
      "aside = leftOutHtml({ about: 'Good & <b>hot</b>.', left: ['SAVE <RECIPE>'], prices: 1, under: ['Nutrition', 'Comments'] })",
    );
    assert.equal(
      go(
        "aside.includes('<q>Good &amp; &lt;b&gt;hot&lt;/b&gt;.</q>') + ':' + aside.includes('<li>SAVE &lt;RECIPE&gt;</li>') + ':' + aside.includes('Left out: 1 line that is no part of the recipe, 1 price beside the ingredients and what stood under Nutrition and Comments') + ':' + aside.includes('<b>')",
      ),
      'true:true:true:false',
    );
    go(
      "aside = leftOutHtml({ left: Array.from({ length: 45 }, (_, n) => 'Line ' + n), prices: 0, under: [] })",
    );
    assert.equal(
      go("(aside.match(/<li>/g) || []).length + ':' + aside.includes('<li>and 5 more</li>')"),
      '41:true',
    );
    // Only what is pasted is read: nothing in either file asks anywhere for anything.
    for (const file of ['cooking.js', 'recipe-paste.js'])
      assert.equal(/\bfetch\(|XMLHttpRequest|sendBeacon|import\(/.test(script(file)), false);
    // The page allows no styles written into its markup: the bar's width is set by the script.
    for (const file of ['cooking.js', 'recipe-paste.js'])
      assert.equal(/style="/.test(script(file)), false);
    assert.equal(go('cookHtml(cook, 1000).includes(\'data-share="100"\')'), true);

    // ---- Reviews ----
    go(
      'var book = lendable().find((r) => !r.collectionId), other = lendable().filter((r) => !r.collectionId)[1], today = localDay()',
    );
    go(
      'var entry = (name, id = book.id) => state.records.find((r) => r.id === id).readers.find((n) => n.name === name)',
    );
    // A review keeps the day it was written; one marked as giving the story away keeps that.
    assert.equal(go("setReaderReview(book.id, 'Ann', 'The butler did it.', true)"), true);
    assert.equal(go("entry('Ann').spoiler + '|' + (entry('Ann').reviewed === today)"), 'true|true');
    assert.equal(go('validateBackup(structuredClone(state)).version'), 1);
    // Saving the same again changes nothing; taking the mark off does, and the day stays.
    assert.equal(go("setReaderReview(book.id, 'Ann', 'The butler did it.', true)"), false);
    go(
      "state.records.find((r) => r.id === book.id).readers.find((n) => n.name === 'Ann').reviewed = '2026-11-02'",
    );
    assert.equal(go("setReaderReview(book.id, 'Ann', 'The butler did it.', false)"), true);
    assert.equal(
      go("('spoiler' in entry('Ann')) + '|' + entry('Ann').reviewed"),
      'false|2026-11-02',
    );
    go(
      "setReaderReview(book.id, 'Ann', 'The butler did it.', true); setReaderRating(book.id, 'Ann', 4); setReaderStatus(book.id, 'Ann', 'Finished')",
    );
    assert.equal(
      go(
        "[entry('Ann').spoiler, entry('Ann').reviewed, entry('Ann').rating, entry('Ann').status].join('|')",
      ),
      'true|2026-11-02|4|Finished',
    );
    // New words are a new day; no words take the day and the mark away with them.
    go("setReaderReview(book.id, 'Ann', 'The butler did it. Twice.', true)");
    assert.equal(go("entry('Ann').reviewed === today"), true);
    go(
      "setReaderReview(book.id, 'Ben', 'Fine.'); setReaderStatus(book.id, 'Ben', 'Finished'); setReaderReview(book.id, 'Ben', '')",
    );
    assert.equal(go("Object.keys(entry('Ben')).join()"), 'name,status,note');
    // What is saved is checked: a day that is not one, a mark that is not a plain yes.
    for (const bad of ["reviewed = 'yesterday'", 'spoiler = false', "reviewed = '2026-13-40'"])
      assert.throws(
        () =>
          go(
            'var copyOf = structuredClone(state); copyOf.records.find((r) => r.id === book.id).readers[0].' +
              bad +
              '; validateBackup(copyOf)',
          ),
        /Invalid reader notes/,
      );
    // Folded for everyone but whoever wrote it.
    go("var annSays = copyReviews(state.records.find((r) => r.id === book.id), 'Ann')[0]");
    assert.equal(
      go(
        "reviewHtml(annSays, false).includes('is-spoiler') + ':' + reviewHtml(annSays, false).includes('data-review-spoiler') + ':' + reviewHtml(annSays, true).includes('is-spoiler') + ':' + reviewHtml(annSays, true).includes('folded for everyone else')",
      ),
      'true:true:false:true',
    );
    assert.equal(
      go(
        "reviewsHtml(state.records.find((r) => r.id === book.id), 'Ann', true).includes('name=\"spoiler\" checked')",
      ),
      true,
    );
    assert.equal(
      go(
        "reviewDayWords('') + '|' + /2019/.test(reviewDayWords('2019-03-04')) + '|' + /\\d{4}/.test(reviewDayWords(today))",
      ),
      '|true|false',
    );
    // The newest first, with a day from the history for a review written before days were kept.
    go("setReaderReview(other.id, 'Cy', 'Older words.')");
    go(
      "var cy = state.records.find((r) => r.id === other.id).readers.find((n) => n.name === 'Cy'); delete cy.reviewed; state.history.at(-1).at = '2026-10-05T12:00:00.000Z'; state.history.at(-1).after.forEach((n) => delete n.reviewed)",
    );
    go(
      "var third = lendable().filter((r) => !r.collectionId)[2]; state.records.find((r) => r.id === third.id).readers = [{ name: 'Dee', status: '', note: '', review: 'No day at all.' }]",
    );
    assert.equal(
      go(
        "latestReviews(lendable(), state.history).map((r) => r.name + ':' + (r.day === today ? 'today' : r.day)).join()",
      ),
      'Ann:today,Cy:2026-10-05,Dee:',
    );
    // The home page lists the last three weeks' reviews, and never the words of one that is folded.
    go('var block = reviewsBlock(lendable(), state.history, today)');
    assert.equal(
      go(
        "(block.match(/today-row/g) || []).length + ':' + block.includes('Gives the story away') + ':' + block.includes('butler') + ':' + block.includes('data-copy=\"' + book.id + '\"')",
      ),
      '1:true:false:true',
    );
    assert.equal(
      go("reviewsBlock(lendable(), state.history, '2026-10-20').includes('Older words.')"),
      true,
    );
    assert.equal(go("reviewsBlock(lendable(), state.history, '2027-06-01')"), '');
    assert.equal(
      go(
        "reviewSnippet('word '.repeat(80)).length < 175 && reviewSnippet('word '.repeat(80)).endsWith('…')",
      ),
      true,
    );
    assert.equal(go("Object.keys(homePanelNames).includes('reviews')"), true);
    // The Reading room lists them all, each with what it is about; your own is not folded for you.
    go("var room = roomReviewsHtml(lendable(), state.history, 'Ann')");
    assert.equal(
      go(
        "(room.match(/<article class=\"review/g) || []).length + ':' + room.includes('is-spoiler') + ':' + room.includes('data-copy=\"' + other.id + '\"') + ':' + roomReviewsHtml(lendable(), state.history, 'Cy').includes('is-spoiler')",
      ),
      '3:false:true:true',
    );
    assert.equal(go('roomReviewsHtml([], [])'), '');

    // ---- A linked library, woven in ----
    go(`var theirs = linkedLibrary(null, {
      version: sharedLayout,
      collections: [{ ...templateSchema('movies'), id: 'set-films', name: 'Movies' }],
      records: [
        { id: 'their-1', deleted: false, data: { Title: book.data.Title, Author: book.data.Author }, loan: { borrower: 'Private Person', date: '2026-12-01' },
          readers: [{ name: 'Sam', status: 'Finished', note: '', rating: 4, review: 'She dies at the end.', spoiler: true, reviewed: '2026-12-01' }, { name: 'Lee', status: 'Finished', note: '', rating: 2 }] },
        { id: 'their-2', deleted: false, data: { Title: 'Tidewater', Author: 'Jonas Reed', ISBN: '9780306406157' } },
        { id: 'their-3', deleted: false, data: { Title: 'Tidewater Two', Author: 'Jonas Reed' } },
        { id: 'their-4', deleted: false, data: { Title: 'Tidewater Three', Author: 'Jonas Reed' } },
        { id: 'their-5', deleted: false, data: { Title: 'Tidewater Four', Author: 'Jonas Reed' } },
        { id: 'their-6', collectionId: 'set-films', deleted: false, data: { Title: 'Alien' } },
      ],
    })`);
    go(
      "var linked = [{ id: 'L1', name: 'Sam’s library', library: theirs }, { id: 'L2', name: 'Not read yet', library: null }]",
    );
    // A linked copy keeps the day and the mark of a review, and nothing else new.
    assert.equal(
      go("JSON.stringify(theirs.records.find((r) => r.id === 'their-1').readers[0])"),
      '{"name":"Sam","status":"Finished","rating":4,"review":"She dies at the end.","reviewed":"2026-12-01","spoiler":true}',
    );
    // What they said of the same book, under this library's own reviews, folded as theirs was.
    go('var there = elsewhereReviews(state.records.find((r) => r.id === book.id), linked)');
    assert.equal(
      go(
        "there.length + ':' + there[0].name + ':' + there[0].stars.average + ':' + there[0].stars.count + ':' + there[0].reviews.map((r) => r.name + r.spoiler).join()",
      ),
      '1:Sam’s library:3:2:Samtrue',
    );
    assert.equal(go('elsewhereReviews(third, linked).length'), 0);
    go("var under = reviewsHtml(state.records.find((r) => r.id === book.id), '', false, there)");
    assert.equal(
      go(
        "under.includes('At Sam’s library') + ':' + under.includes('Rated ★ 3 there by 2 readers') + ':' + under.includes('is-spoiler') + ':' + under.includes('Private Person')",
      ),
      'true:true:true:false',
    );
    assert.equal(go("reviewsHtml(third, '', false, []).includes('At ')"), false);
    // Their own page of it folds the review too, and offers the words to ask for it.
    go(
      "var theirPage = linkedCopyHtml('Sam’s library', theirs, theirs.records.find((r) => r.id === 'their-1'))",
    );
    assert.equal(
      go(
        "theirPage.includes('data-review-spoiler') + ':' + theirPage.includes('data-ask') + ':' + theirPage.includes('out on loan from there')",
      ),
      'true:true:true',
    );
    // The search finds what is on their shelves, under their name, three and then the rest.
    go("var groups = findLinked('tidewater', linked)");
    assert.equal(
      go(
        "groups.length + ':' + groups[0].title + ':' + groups[0].rows.map((r) => r.go + '>' + r.title).join('|')",
      ),
      '1:At Sam’s library:linked>Tidewater|linked>Tidewater Four|linked>Tidewater Three|library>All 4 at Sam’s library',
    );
    assert.equal(
      go(
        "groups[0].rows[0].detail + ' / ' + groups[0].rows[0].area + ' / ' + groups[0].rows[3].area",
      ),
      'In another house · Books · Jonas Reed / L1 / tidewater',
    );
    assert.equal(go("findLinked('alien', linked)[0].rows[0].detail"), 'In another house · Movies');
    assert.equal(
      go("findLinked(book.data.Title, linked)[0].rows[0].detail.endsWith('Out on loan there')"),
      true,
    );
    assert.equal(
      go("findLinked('t', linked).length + findLinked('nothing like it', linked).length"),
      0,
    );
    assert.equal(
      go(
        'findRow(groups[0].rows[0]).includes(\'class="find-elsewhere"\') && findRow(groups[0].rows[0]).includes(\'data-area="L1"\')',
      ),
      true,
    );
    // A wish they already have says so: a book by its ISBN or its words, anything else by name.
    assert.equal(
      go(
        "wishElsewhere({ title: 'Something else', author: '', isbn: '978-0-306-40615-7' }, linked).map((l) => l.name + l.copies.length + l.out).join()",
      ),
      'Sam’s library1false',
    );
    assert.equal(
      go("wishElsewhere({ title: 'Tidewater', author: 'Jonas Reed' }, linked)[0].copies[0].id"),
      'their-2',
    );
    assert.equal(
      go('wishElsewhere({ title: book.data.Title, author: book.data.Author }, linked)[0].out'),
      true,
    );
    assert.equal(
      go("wishElsewhere({ title: 'Never heard of it', author: 'Nobody' }, linked).length"),
      0,
    );
    assert.equal(
      go(
        "wishElsewhere({ title: 'alien', collectionId: 'set-movies' }, linked).length + ':' + wishElsewhere({ title: 'Alien', collectionId: 'set-puzzles' }, linked).length",
      ),
      '1:0',
    );
    // The words to send: the app only writes them.
    assert.equal(
      go("borrowAsk('Dune', 'Frank Herbert', 'Ann')"),
      'Hi! I saw you have “Dune” by Frank Herbert in your library. Could I borrow it sometime? No rush. Thank you!\nAnn',
    );
    assert.equal(
      go("borrowAsk('Alien').includes(' by ') + ':' + borrowAsk('Alien').includes('\\n')"),
      'false:false',
    );
    // Looked at once a day: stale when last looked at on an earlier day here, or never.
    go('var noon = new Date(2026, 11, 30, 12, 0)');
    assert.equal(
      go(
        "[libraryStale('', noon), libraryStale('not a date', noon), libraryStale(new Date(2026, 11, 30, 0, 5).toISOString(), noon), libraryStale(new Date(2026, 11, 29, 23, 55).toISOString(), noon)].join()",
      ),
      'true,true,false,true',
    );
    // With no library linked there is nothing to look at, and nothing is asked for.
    (async () => {
      let asked = 0;
      x.context.fetch = async () => {
        asked++;
        throw Error('no');
      };
      assert.equal(await go('lookAtStaleLibraries()'), 0);
      assert.equal(asked, 0);
      // Still nothing in the file that can send anything, or put theirs into this library.
      const source = script('libraries.js');
      assert.equal(/method\s*:|'PUT'|'POST'|'PATCH'|'DELETE'|\bbody\s*:/.test(source), false);
      assert.equal((source.match(/\bfetch\(/g) || []).length, 1);
      assert.equal(/commit\(|state\.records\s*=|\.push\(.*state/.test(source), false);
      console.log(
        'PASS: a recipe made for more or fewer, cooked a step at a time with timers, and sorted from a paste; reviews with their day, folded when they give the story away, on the home page and in the Reading room; and a linked library in the search, on the wish list and looked at once a day.',
      );
    })();
  }

  // ---- The kitchen, a puzzle on the table, and what the numbers say ------------------
  {
    const x = withCatalog();
    x.load(...everyPage.slice(0, everyPage.indexOf('space.js')), 'photo-sync.js');
    x.load(...everyPage.slice(everyPage.indexOf('space.js')));
    const go = x.run;
    go('var said = []; toast = (words) => said.push(words); confirm = () => true');

    // An ingredient's line taken apart: the amount, what it is measured in, and the thing.
    const parsed = (line) =>
      go(
        '(() => { const p = groceryParse(' +
          JSON.stringify(line) +
          '); return [isNaN(p.amount) ? "-" : p.amount, p.unit, p.key, p.ranged ? "range" : ""].join("|"); })()',
      );
    assert.equal(parsed('2 cups flour'), '2|cup|flour|');
    assert.equal(parsed('1 1/2 cups of milk'), '1.5|cup|milk|');
    assert.equal(parsed('½ tsp. salt'), '0.5|tsp|salt|');
    assert.equal(parsed('2 tablespoons olive oil'), '2|tbsp|olive oil|');
    assert.equal(parsed('200g flour'), '200|g|flour|');
    assert.equal(parsed('3 large eggs'), '3||egg|');
    assert.equal(parsed('1 onion, finely chopped'), '1||onion|');
    assert.equal(parsed('2 Onions'), '2||onion|');
    assert.equal(parsed('2 garlic cloves, minced'), '2|clove|garlic|');
    assert.equal(parsed('1 clove garlic'), '1|clove|garlic|');
    assert.equal(parsed('2 boneless, skinless chicken breasts'), '2||chicken breast|');
    assert.equal(parsed('1 (14 oz) can tomatoes'), '1|can|tomato|');
    assert.equal(parsed('2-3 tbsp oil'), '2|tbsp|oil|range');
    assert.equal(parsed('1-1/2 cups water'), '1.5|cup|water|');
    assert.equal(parsed('Salt, to taste'), '-||salt|');
    assert.equal(parsed('about 3 cups spinach (optional)'), '3|cup|spinach|');
    assert.equal(parsed('2 tomatoes:'), '2||tomato|');
    assert.equal(
      go(
        '["berries", "cookies", "potatoes", "radishes", "glass", "hummus", "peas", "eggs"].map(groceryOne).join()',
      ),
      'berry,cookie,potato,radish,glass,hummus,pea,egg',
    );

    // The same thing from several recipes is one row with the amounts added up. A
    // different measure, or a different kind, is a row of its own.
    const rowsOf = (lines) =>
      go(
        'groceryRows(' +
          JSON.stringify(lines.map((text, i) => ({ id: 'shop-' + i, text }))) +
          ').map((r) => r.words + (r.ids.length > 1 ? " [" + r.ids.length + "]" : "")).join(" / ")',
      );
    assert.equal(rowsOf(['2 onions', '1 onion, chopped']), '3 onions [2]');
    assert.equal(rowsOf(['1 onion', '1 large onion']), '2 onions [2]');
    assert.equal(rowsOf(['1 cup flour', '1/2 cup flour']), '1½ cups flour [2]');
    assert.equal(rowsOf(['½ cup milk', '½ cup milk']), '1 cup milk [2]');
    assert.equal(rowsOf(['200 g butter', '150g butter']), '350 g butter [2]');
    assert.equal(rowsOf(['2 tbsp butter', '1 cup butter']), '2 tbsp butter / 1 cup butter');
    assert.equal(rowsOf(['1 onion', '1 red onion']), '1 onion / 1 red onion');
    assert.equal(rowsOf(['Salt', 'Salt, to taste', '1 tsp salt']), 'Salt [2] / 1 tsp salt');
    assert.equal(rowsOf(['2-3 tbsp oil', '2-3 tbsp oil']), '2-3 tbsp oil ×2 [2]');
    assert.equal(rowsOf(['1 clove garlic', '2 garlic cloves']), '3 cloves garlic [2]');
    assert.equal(
      rowsOf(['1 (14 oz) can tomatoes', '1 (14 oz) can tomatoes', '1 (28 oz) can tomatoes']),
      '2 cans (14 oz) tomatoes [2] / 1 (28 oz) can tomatoes',
    );

    // Three recipes in the library.
    go(`(() => {
      const next = structuredClone(state);
      next.records.push(
        { id: 'item-soup', collectionId: 'set-recipes', deleted: false, data: { Title: 'Leek soup', course: 'Main', favourite: true, ingredients: 'For the soup:\\n2 leeks\\n1 onion, chopped\\n1 tbsp butter\\nSalt', method: 'Melt the butter.\\nSimmer for 20 minutes.' } },
        { id: 'item-pie', collectionId: 'set-recipes', deleted: false, data: { Title: 'Onion pie', course: 'Main', ingredients: '2 red onions\\n2 onions\\n3 eggs\\n100 g butter\\n1 pie crust', method: 'Bake.' } },
        { id: 'item-cake', collectionId: 'set-recipes', deleted: false, data: { Title: 'Plain cake', course: 'Dessert', ingredients: '3 eggs\\n200 g butter\\n2 cups flour', method: 'Mix.\\nBake.' } },
        { id: 'item-toast', collectionId: 'set-recipes', deleted: false, data: { Title: 'Toast', ingredients: 'Bread\\nButter', method: 'Toast it.' } },
      );
      commit(next);
    })()`);
    assert.equal(go('kitchenRecipes().length'), 4);
    // A recipe goes on the list at the size it is being made, a line each, under its name.
    assert.equal(go("addRecipeToGrocery(state.records.find((r) => r.id === 'item-soup'), 2)"), 4);
    assert.equal(
      go('state.shopping.map((i) => i.text + (i.recipe === "item-soup" ? "" : "?")).join(" / ")'),
      '4 leeks / 2 onions, chopped / 2 tbsp butter / Salt',
    );
    assert.equal(go('said.pop()'), '4 things added to the shopping list for Leek soup.');
    assert.equal(go('/^shop-[0-9a-f-]{36}$/.test(state.shopping[0].id)'), true);
    go("addRecipeToGrocery(state.records.find((r) => r.id === 'item-pie'))");
    go("addRecipeToGrocery(state.records.find((r) => r.id === 'item-cake'))");
    go("addToGrocery(['Milk', '  ', '6 eggs'])");
    assert.equal(
      go('groceryRows().map((r) => r.words).join(" / ")'),
      '4 leeks / 4 onions / 2 tbsp butter / Salt / 2 red onions / 12 eggs / 300 g butter / 1 pie crust / 2 cups flour / Milk',
    );
    assert.equal(go('groceryLeft() + ":" + state.shopping.length'), '10:14');
    // Ticking a row ticks every line added up into it; the ticked go to the end.
    go('var onions = groceryRows()[1]');
    assert.equal(go('onions.ids.length + ":" + onions.recipes.join()'), '2:item-soup,item-pie');
    assert.equal(go('tickGrocery(onions.ids, true)'), true);
    assert.equal(go('state.shopping.filter((i) => i.got).length + ":" + groceryLeft()'), '2:9');
    assert.equal(
      go('groceryRows().at(-1).words + ":" + groceryRows().at(-1).got'),
      '4 onions:true',
    );
    assert.equal(
      go('groceryText().split("\\n").slice(0, 3).join("|")'),
      'Shopping list|- 4 leeks|- 2 tbsp butter',
    );
    assert.equal(go('groceryText().includes("onions\\n")'), true);
    assert.equal(go('groceryText().includes("4 onions")'), false);
    go('tickGrocery(onions.ids, false)');
    assert.equal(go('state.shopping.some((i) => "got" in i)'), false);
    // The list as the dialog draws it.
    go('drawGrocery()');
    assert.equal(x.el('#grocery-count').textContent, '10 to get.');
    assert.equal(
      go(
        "[$('#grocery-rows').innerHTML.split('data-grocery-tick').length - 1, $('#grocery-rows').innerHTML.includes('Leek soup, Onion pie'), $('#grocery-rows').innerHTML.includes('style=')].join()",
      ),
      '10,true,false',
    );
    // Adding a recipe that is on the list already asks first.
    go('confirm = () => false');
    assert.equal(go("addRecipeToGrocery(state.records.find((r) => r.id === 'item-soup'))"), 0);
    go('confirm = () => true');
    // What is ticked is cleared in one press, and the list is part of what is shared.
    go('tickGrocery(groceryRows()[0].ids, true); dropGrocery([], true)');
    assert.equal(go('state.shopping.length + ":" + groceryRows()[0].words'), '13:4 onions');
    assert.equal(go('sharedParts.includes("shopping") && sharedParts.includes("meals")'), true);
    assert.equal(go('sharedMain(state).shopping.length + ":" + sharedMain(state).version'), '13:5');
    assert.equal(go('validateBackup(structuredClone(state)).shopping.length'), 13);
    for (const bad of [
      "[{ id: 'shop-1', text: '' }]",
      "[{ id: 'shop-1', text: 'x'.repeat(201) }]",
      "[{ id: 'shop-1', text: 'Milk', got: false }]",
      "[{ id: 'shop-1', text: 'Milk' }, { id: 'shop-1', text: 'Eggs' }]",
      "[{ id: 'shop-1', text: 'Milk', recipe: 7 }]",
      "'milk'",
    ])
      assert.throws(() =>
        go('validateBackup({ ...structuredClone(state), shopping: ' + bad + ' })'),
      );
    // A kid's device leaves the shopping list and the week to a parent's.
    assert.equal(
      go(
        "kidRefuses(state, { ...state, shopping: [] }) + '|' + kidRefuses(state, { ...state, meals: [{ id: '2030-01-01|item-soup', day: '2030-01-01', recipe: 'item-soup' }] })",
      ),
      'Changing the shopping list|Changing the week’s meals',
    );

    // ---- The week's meals ----
    go('var today = localDay(), tomorrow = mealDayAfter(today, 1)');
    assert.equal(
      go("mealDayAfter('2026-12-31', 1) + '|' + mealDayAfter('2027-03-01', -1)"),
      '2027-01-01|2027-02-28',
    );
    assert.equal(
      go(
        "[mealDayName(today), mealDayName(tomorrow), mealDayName('2027-01-03', '2027-01-01'), mealDayShort('2027-01-03')].join()",
      ),
      'Today,Tomorrow,Sunday,3 Jan',
    );
    assert.equal(
      go('mealWeek().length + ":" + mealWeek()[0].name + ":" + mealWeek()[6].day'),
      '7:Today:' + go('mealDayAfter(today, 6)'),
    );
    assert.equal(go("planMeal(today, 'item-soup')"), true);
    assert.equal(go("planMeal(today, 'item-soup')"), false);
    assert.equal(go("planMeal(tomorrow, '', '  Leftovers  ')"), true);
    assert.equal(go("planMeal(tomorrow, '', '   ') || planMeal('soon', 'item-pie')"), false);
    assert.equal(
      go(
        'mealWeek().slice(0, 2).map((d) => d.meals.map((m) => m.title + (m.recipe ? "*" : "")).join()).join("|")',
      ),
      'Leek soup*|Leftovers',
    );
    assert.equal(
      go(
        "state.meals[0].id === today + '|item-soup' && state.meals[1].id.startsWith(tomorrow + '|w|')",
      ),
      true,
    );
    assert.equal(go('validateBackup(structuredClone(state)).meals.length'), 2);
    for (const bad of [
      "[{ id: 'x', day: '2030-01-01', recipe: 'item-soup' }]",
      "[{ id: '2030-01-01|item-soup', day: '2030-13-01', recipe: 'item-soup' }]",
      "[{ id: '2030-01-01|w|1', day: '2030-01-01', words: '' }]",
      "[{ id: '2030-01-01|item-soup', day: '2030-01-01', recipe: 'item-soup', words: 'Soup' }]",
    ])
      assert.throws(() => go('validateBackup({ ...structuredClone(state), meals: ' + bad + ' })'));
    // The week is filled from what the family likes: no desserts, nothing already on it.
    assert.equal(go('mealSuggestions(today).map((s) => s.record.id).includes("item-cake")'), false);
    assert.equal(
      go('mealSuggestions(today)[0].record.id + ":" + mealSuggestions(today)[0].reason'),
      'item-soup:A favourite',
    );
    assert.equal(go('fillWeek()'), 2);
    assert.equal(
      go('mealWeek().flatMap((d) => d.meals.map((m) => m.recipe)).filter(Boolean).sort().join()'),
      'item-pie,item-soup,item-toast',
    );
    assert.equal(go('mealWeek().filter((d) => d.meals.length).length'), 4);
    assert.equal(
      go('fillWeek() + ":" + said.pop()'),
      '0:There are no recipes to suggest yet. Add a few first.',
    );
    // The week goes to the shopping list: only the recipes not on it already.
    go('said.length = 0');
    assert.equal(go('weekToGrocery()'), 2);
    assert.equal(
      go('said.pop()'),
      '2 things for 1 recipe added to the shopping list. 2 were on it already.',
    );
    assert.equal(
      go('weekToGrocery() + ":" + said.pop()'),
      '0:Everything for the week is on the shopping list already.',
    );
    // A recipe archived leaves the week; a meal a month gone is let go at the next change.
    go(`(() => {
      const next = structuredClone(state);
      next.meals.push({ id: '2020-01-01|item-pie', day: '2020-01-01', recipe: 'item-pie' });
      commit(next);
    })()`);
    assert.equal(
      go(
        "unplanMeal(state.meals.find((m) => m.words).id) + ':' + state.meals.some((m) => m.day === '2020-01-01' || m.words)",
      ),
      'true:false',
    );
    // The home page: dinner tonight with a button to start cooking, and what is left to buy.
    go('var dinner = dinnerBlock()');
    assert.equal(
      go(
        "[dinner.includes('data-cook-now=\"item-soup\"'), dinner.includes('Tonight'), dinner.includes('data-grocery-open'), dinner.split('data-cook-now').length - 1, /style=/.test(dinner)].join()",
      ),
      'true,true,true,1,false',
    );
    assert.equal(go("Object.keys(homePanelNames).includes('dinner')"), true);

    // ---- Cooked ----
    // Done on the last step writes it down, once in an evening.
    go("var soup = state.records.find((r) => r.id === 'item-soup')");
    assert.equal(go('madeWords(soup) + "|" + lastMade(soup) + "|" + timesCooked(soup.id)'), '||0');
    // (The page's clock is stood in for: nothing is timed here.)
    go('var setInterval = () => 0, clearInterval = () => {}');
    go("openCook(soup, catalogSchema('set-recipes'), {})");
    go('cookGo(1); cookGo(1); cookGo(1)');
    assert.equal(go('cooking === null || !cooking'), true);
    assert.equal(
      go("state.history.filter((h) => h.action === 'cooked').map((h) => h.id).join()"),
      'item-soup',
    );
    assert.equal(go('said.pop()'), 'Leek soup cooked for the first time.');
    assert.equal(go('recordCooked(soup.id)'), false);
    assert.equal(
      go('recordCooked(soup.id, new Date(Date.now() + 4 * 3600 * 1000)) + "|" + said.pop()'),
      'true|Leek soup cooked. That is 2 times now.',
    );
    assert.equal(go("recordCooked('no-such-recipe')"), false);
    assert.equal(
      go(
        'timesCooked(soup.id) + "|" + (lastMade(soup) >= today) + "|" + madeWords(soup).startsWith("2 times, last on ")',
      ),
      '2|true|true',
    );
    // Made this week, it is not suggested for the week again.
    assert.equal(go('mealSuggestions(today).at(-1).record.id'), 'item-soup');
    assert.equal(
      go(
        "describeChange(state.history.find((h) => h.action === 'cooked'), 'Leek soup', 'set-recipes').text",
      ),
      'Cooked Leek soup',
    );
    // The recipe's page: the buttons for the list and the week, and how often it is made.
    go(
      "var sheet = recipeHtml(soup, catalogSchema('set-recipes'), { marks: false, kitchen: true, made: madeWords(soup) })",
    );
    assert.equal(
      go(
        "[sheet.includes('data-grocery'), sheet.includes('data-plan'), sheet.includes('<li><span>Made</span> 2 times, last on ')].join()",
      ),
      'true,true,true',
    );
    assert.equal(
      go(
        "/data-grocery|data-plan/.test(recipeHtml(soup, catalogSchema('set-recipes'), { marks: false }))",
      ),
      false,
    );

    // ---- What can I make? ----
    assert.equal(
      go(
        '["Red onions", "unsalted butter", "chicken breasts", "bay leaves", "peanut butter", "Lemon juice", "kosher salt", "bell pepper", "coconut milk", "whole milk"].map(pantryCore).join()',
      ),
      'onion,butter,chicken,bay,peanut butter,lemon,salt,bell pepper,coconut milk,milk',
    );
    assert.equal(
      go("recipeNeeds(state.records.find((r) => r.id === 'item-pie')).map((n) => n.core).join()"),
      'onion,egg,butter,pie crust',
    );
    assert.equal(go('pantryThings()[0].join() + "|" + pantryThings().length'), 'butter,4|8');
    assert.equal(go('pantryMatches().length'), 0);
    go(
      "setPantry('Butter', true); setPantry('eggs', true); setPantry('onions', true); setPantry('  ', true)",
    );
    assert.equal(go('[...pantryHave()].join()'), 'butter,egg,onion');
    assert.equal(
      go(
        'pantryMatches().map((m) => copyTitle(m.record) + ":" + m.missing.map((n) => n.core).join("+")).join(" / ")',
      ),
      'Onion pie:pie crust / Plain cake:flour / Toast:bread / Leek soup:leek+salt',
    );
    go("setPantry('bread', true)");
    assert.equal(
      go('pantryMatches()[0].missing.length + ":" + copyTitle(pantryMatches()[0].record)'),
      '0:Toast',
    );
    go("setPantry('bread', false)");
    assert.equal(go('pantryHave().has("bread")'), false);
    go('var fold = pantryHtml(kitchenRecipes())');
    assert.equal(
      go(
        '[fold.includes(\'data-pantry="butter" aria-pressed="true"\'), fold.includes(\'data-pantry="leek" aria-pressed="false"\'), fold.includes(\'Still needs: pie crust.\'), fold.includes(\'data-pantry-buy="item-pie"\'), /style=/.test(fold)].join()',
      ),
      'true,true,true,true,false',
    );
    // None of it asks anything of anywhere else.
    assert.equal(
      /\bfetch\(|XMLHttpRequest|sendBeacon|\bimport\(/.test(script('kitchen.js')),
      false,
    );
    // ---- A puzzle on the table ----
    go(`(() => {
      const next = structuredClone(state);
      next.records.push(
        { id: 'item-sea', collectionId: 'set-puzzles', deleted: false, data: { Title: 'The sea', pieces: 1000 }, readers: [{ name: 'Ann', note: '', status: 'Finished' }] },
        { id: 'item-farm', collectionId: 'set-puzzles', deleted: false, data: { Title: 'Farm', pieces: 300 } },
        { id: 'item-map', collectionId: 'set-puzzles', deleted: false, data: { Title: 'Old map', pieces: 2000, missing: 'One corner' } },
        { id: 'item-cats', collectionId: 'set-puzzles', deleted: false, data: { Title: 'Cats', pieces: 500 } },
      );
      commit(next);
    })()`);
    go("var puzzles = () => lendable().filter((r) => r.collectionId === 'set-puzzles')");
    // Started, it is on the table with the day and who is doing it; not twice, and not a book.
    assert.equal(go("puzzleTable('item-farm') + '|' + puzzleStats('item-farm')"), 'null|');
    assert.equal(go("startPuzzle('item-farm', ['Ann', 'Ben'], '2030-03-01')"), true);
    assert.equal(
      go("startPuzzle('item-farm', [], '2030-03-02') || startPuzzle(active()[0].id, [])"),
      false,
    );
    assert.equal(
      go(
        "puzzleTable('item-farm').date + '|' + puzzleTable('item-farm').people + '|' + puzzlesOut().map((p) => p.record.id).join()",
      ),
      '2030-03-01|Ann, Ben|item-farm',
    );
    assert.equal(go('said.pop()'), 'Farm is on the table.');
    // Completed: the entry the history form writes, with the days it took, first and last counted.
    assert.equal(go("completePuzzle('item-farm', '2030-02-27')"), false);
    assert.equal(go("completePuzzle('item-farm', '2030-03-05')"), true);
    assert.equal(
      go(
        "(() => { const h = state.history.at(-1); return [h.action, h.date, h.people, h.note, h.days, h.photo === ''].join('|'); })()",
      ),
      'family activity|2030-03-05|Ann, Ben|Took 5 days.|5|true',
    );
    assert.equal(
      go(
        "state.records.find((r) => r.id === 'item-farm').data.completed + '|' + puzzleTable('item-farm') + '|' + puzzleStats('item-farm')",
      ),
      '2030-03-05|null|Completed once · fastest 5 days · last on 5 Mar 2030',
    );
    assert.equal(go('said.pop()'), 'Farm completed in 5 days.');
    assert.equal(go('validateBackup(structuredClone(state)).history.length > 0'), true);
    // Put away unfinished, it is off the table and counts as no completion.
    go("startPuzzle('item-cats', [], '2030-03-10')");
    assert.equal(
      go(
        "putAwayPuzzle('item-cats') + '|' + puzzleTable('item-cats') + '|' + puzzleTimes('item-cats').length + '|' + putAwayPuzzle('item-cats')",
      ),
      'true|null|0|false',
    );
    assert.equal(
      go(
        "[...puzzleDoneBy(puzzles().find((r) => r.id === 'item-farm'))].sort().join() + '|' + [...puzzleDoneBy(puzzles().find((r) => r.id === 'item-sea'))].join()",
      ),
      'ann,ben|ann',
    );
    // What to do next: new to whoever is sitting down first, pieces missing last.
    assert.equal(
      go(
        "puzzlePicks(puzzles(), { pieces: '', who: new Set(['Ben']), deal: 0 }).map((p) => copyTitle(p.record) + ' (' + p.reason + ')').join(' / ')",
      ),
      'Cats (500 pieces · never completed) / The sea (1000 pieces · new to Ben) / Farm (300 pieces · last done 5 Mar 2030) / Old map (2000 pieces · pieces missing)',
    );
    assert.equal(
      go(
        "puzzlePicks(puzzles(), { pieces: 'small', who: new Set(), deal: 0 }).map((p) => p.record.id).sort().join()",
      ),
      'item-cats,item-farm',
    );
    go("startPuzzle('item-sea', ['Ann'])");
    assert.equal(
      go(
        "puzzlePicks(puzzles(), { pieces: '', who: new Set(), deal: 0 }).some((p) => p.record.id === 'item-sea')",
      ),
      false,
    );
    go("drawPuzzleNext(catalogSchema('set-puzzles'), puzzles())");
    assert.equal(
      go(
        "(() => { const h = $('#custom-puzzles').innerHTML; return [$('#custom-puzzles').hidden, h.includes('Puzzle next · 1 on the table'), h.includes('Day 1 · Ann'), h.includes('data-pieces=\"small\"'), /style=/.test(h)].join(); })()",
      ),
      'false,true,true,true,false',
    );
    go("drawPuzzleNext(catalogSchema('set-recipes'), kitchenRecipes())");
    assert.equal(x.el('#custom-puzzles').hidden, true);
    // A puzzle with pieces missing is lent only once that has been said.
    assert.equal(
      go("puzzleLendWarning(puzzles().filter((r) => r.id !== 'item-sea'))"),
      'Old map has pieces missing. Lend it anyway?',
    );
    assert.equal(go('puzzleLendWarning([active()[0]])'), '');
    go('var asked = []; confirm = (words) => (asked.push(words), false)');
    assert.equal(
      go("saveLoans(['item-map'], { borrower: 'Sam', date: todayForLoan() }) + '|' + asked.length"),
      'false|1',
    );
    go('confirm = () => true');
    assert.equal(go("saveLoans(['item-map'], { borrower: 'Sam', date: todayForLoan() })"), true);
    assert.equal(
      go(
        "saveLoans(['item-cats'], { borrower: 'Sam', date: todayForLoan() }) + '|' + asked.length",
      ),
      'true|1',
    );
    // The history says it in words; a start with no day is refused from a backup.
    assert.equal(
      go(
        "describeChange(state.history.find((h) => h.action === 'puzzle started'), 'Farm', 'set-puzzles').text + '|' + describeChange({ action: 'puzzle put away' }, 'Cats').text",
      ),
      'Started the puzzle Farm · Ann, Ben|Put the puzzle Cats away unfinished',
    );
    assert.throws(
      () =>
        go(
          "validateBackup({ ...structuredClone(state), history: [{ id: 'item-farm', action: 'puzzle started', at: '2030-03-01T10:00:00.000Z', date: 'soon', people: '' }] })",
        ),
      /Invalid puzzle start/,
    );
    assert.throws(
      () =>
        go(
          "validateBackup({ ...structuredClone(state), history: [{ id: 'item-soup', action: 'cooked', at: 'lately' }] })",
        ),
      /Invalid cooking/,
    );
    assert.equal(
      go("['cooked', 'puzzle started', 'puzzle put away'].every((a) => kidHistory.includes(a))"),
      true,
    );

    // ---- What stands out, on Insights ----
    go(
      "var found = setFindings(catalogSchema('set-recipes'), kitchenRecipes(), state.history).map((f) => f.words + ' [' + f.ids.length + ']')",
    );
    assert.equal(
      go('found.join(" / ")'),
      'Leek soup is the most-cooked recipe: 2 times. [1] / 3 of the 4 recipes have not been made yet. [3]',
    );
    go(
      "found = setFindings(catalogSchema('set-puzzles'), puzzles(), state.history).map((f) => f.words + ' [' + f.ids.join() + ']')",
    );
    assert.equal(
      go('found.slice(0, 2).join(" / ")'),
      'The sea has been on the table for 1 day. [item-sea] / 2 of the 4 puzzles have never been completed. [item-map,item-cats]',
    );
    assert.equal(
      go(
        'found.some((f) => f.startsWith("3 of the 4 puzzles have not been marked by anyone yet."))',
      ),
      true,
    );
    // The books: the author and the genre the most finished, and the loan out longest.
    go("for (const n of [6, 7, 8, 4]) setReaderStatus('source-row-' + n, 'Ann', 'Finished')");
    go("saveLoans(['source-row-12'], { borrower: 'Sam', date: mealDayAfter(today, -20) })");
    go(
      'found = bookFindings(active(), state.history).map((f) => f.words + " [" + f.ids.length + "]")',
    );
    assert.match(go('found[0]'), /was the month the most got read: 4 books finished\. \[4\]$/);
    assert.equal(
      go('found.slice(1).join(" / ")'),
      'Ines Kato is the most-read author here: 3 books finished. [3] / Manga is what gets read the most: 3 of the 4 books finished. [3] / Quantum Gardens has been with Sam for 20 days. [1]',
    );
    assert.equal(
      go('bookFindings([], []).length + setFindings(catalogSchema("set-puzzles"), [], []).length'),
      0,
    );
    // On the page: a sentence each with a button, and the charts only a kitchen has.
    // (The menu of collections is drawn by the collection page's code, which is not loaded here.)
    go("var optionTag = (value, label) => '<option>' + label + '</option>'");
    go("insightSet = 'set-recipes'; drawInsights()");
    assert.equal(
      go(
        "(() => { const h = $('#insight-findings').innerHTML; return [$('#insight-findings').hidden, h.includes('What stands out'), h.includes('data-finding=\"1\"'), h.includes('Show the 3'), h.includes('Open it'), /style=/.test(h)].join(); })()",
      ),
      'false,true,true,true,true,false',
    );
    assert.equal(
      go(
        "(() => { const h = $('#insight-charts').innerHTML; return [h.includes('Cooked the most'), h.includes('Cooked, month by month'), h.includes('Recipes by course')].join(); })()",
      ),
      'true,true,true',
    );
    go("insightSet = 'set-puzzles'; drawInsights()");
    assert.equal(go("$('#insight-charts').innerHTML.includes('Completed, month by month')"), true);
    go("insightSet = ''; drawInsights()");
    assert.equal(go("$('#insight-findings').innerHTML.includes('Ines Kato')"), true);
    assert.equal(
      /\bfetch\(|XMLHttpRequest|sendBeacon|\bimport\(/.test(script('puzzle-log.js')),
      false,
    );
    console.log(
      'PASS: a shopping list added up from recipes and ticked off, the week’s meals and dinner tonight, what can be made from what is in the house, a puzzle on the table and the days it took, and what the numbers say in words.',
    );
  }

  // ---- The page itself ---------------------------------------------------------
  // The offline worker saves the scripts index.html lists; each must exist, and none may be inline.
  const html = script('index.html');
  const listed = [...html.matchAll(/(?:src|href)="([\w-]+\.(?:js|css))"/g)].map((m) => m[1]);
  assert.equal(listed.includes('boot.js'), true);
  for (const name of listed)
    assert.equal(fs.existsSync(name), true, name + ' is listed but missing');
  assert.equal(/<script(?![^>]*\bsrc=)/.test(html), false, 'inline scripts are not allowed');
  assert.equal(/\son\w+="/.test(html), false, 'inline event handlers are not allowed');
  assert.match(html, /http-equiv="Content-Security-Policy"/);
  // Before any script runs, the page shows the sign-in screen and nothing of the library.
  assert.match(html, /<body class="signing-in">/);
  assert.match(html, /<section id="sync-panel">/);
  // The sign-in screen has the library's mark above the form, and no header.
  assert.match(html, /<div id="signin-mark"[^>]*>[\s\S]{0,200}<section id="sync-panel">/);
  assert.match(html, /<header class="app-bar" hidden>/);
  assert.equal(fs.existsSync('icon.svg'), true);
  // The library can be installed as an app: the manifest and every icon it names must exist.
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest"/);
  assert.match(html, /manifest-src 'self'/);
  const manifest = JSON.parse(script('manifest.webmanifest'));
  assert.equal(manifest.display, 'standalone');
  for (const icon of manifest.icons) assert.equal(fs.existsSync(icon.src), true, icon.src);
  assert.equal(fs.existsSync('icons/apple-touch-icon.png'), true);
  // The sign-in form is three bars: Repository, Password and Sign In. Without a connection
  // the same button reads Use offline.
  const form = html.slice(
    html.indexOf('<form id="sync-form">'),
    html.indexOf('</form>', html.indexOf('<form id="sync-form">')),
  );
  assert.match(form, />\s*Repository\s*<input/);
  assert.match(form, />\s*Password\s*<input/);
  assert.match(form, /<button id="sync-submit">Sign In<\/button>/);
  // The vault loads before the script that starts the app, and the reset stays out of sight.
  assert.match(
    html,
    /<script src="vault\.js" defer><\/script>\s*<script src="boot\.js" defer><\/script>/,
  );
  assert.match(html, /<div id="reset-device" hidden>/);
  assert.equal((form.match(/<input/g) || []).length, 2);
  for (const id of [
    'home',
    'catalog',
    'bookstore',
    'reading',
    'loans',
    'activity',
    'bookmarks',
    'wishes',
    'explore',
    'series',
    'review',
    'settings',
    'profile',
    'history',
    'backup-page',
  ])
    assert.match(
      html,
      new RegExp('<section id="' + id + '"[^>]* hidden'),
      id + ' must start hidden',
    );
  // The sync form is marked as a sign-in form so a password manager can keep the token.
  assert.match(html, /id="sync-repo"[^>]*autocomplete="username"/);
  assert.match(html, /id="sync-token"[^>]*type="password"[^>]*autocomplete="current-password"/);
  console.log('PASS: every listed script and style exists, and the page has no inline script.');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
