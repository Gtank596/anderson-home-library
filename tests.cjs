const fs = require('node:fs'),
  vm = require('node:vm'),
  assert = require('node:assert/strict'),
  crypto = require('node:crypto');
const path = require('node:path');
process.chdir(__dirname);
const nodes = new Map();
function el(s) {
  if (!nodes.has(s))
    nodes.set(s, {
      value: s === '#sort' ? 'source' : '',
      innerHTML: '',
      textContent: '',
      dataset: {},
      classList: { toggle() {} },
      querySelectorAll() {
        return [];
      },
      showModal() {
        this.open = true;
      },
      close() {
        this.open = false;
      },
    });
  return nodes.get(s);
}
const mem = new Map();
const context = vm.createContext({
  document: { querySelector: el, querySelectorAll: () => [] },
  localStorage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) },
  structuredClone,
  alert: () => {},
  console,
  crypto: crypto.webcrypto,
  setTimeout,
  Blob,
  URL,
});
vm.runInContext(
  ['data.js', 'handoff.js', 'handoff-ui.js', 'collections-model.js', 'app.js']
    .map((f) => fs.readFileSync(f, 'utf8'))
    .join('\n'),
  context,
);
const run = (s) => vm.runInContext(s, context);
assert.equal(run('active().length'), 572);
assert.equal(run('new Set(state.records.map(r=>r.id)).size'), 574);
assert.equal(
  run('JSON.stringify(original)'),
  JSON.stringify(JSON.parse(fs.readFileSync('source/books.json', 'utf8'))),
);
assert.equal(run("active().filter(r=>binding(r.data)==='Unknown').length"), 3);
assert.equal(run("matches(original[0],'[title removed]')"), true);
assert.equal(run("matches(original[1],'[author removed]')"), true);
assert.equal(run('original.filter(b=>contained(b).length).length'), 17);
assert.equal(run("original.filter(b=>matches(b,'[title removed]')).length"), 1);
assert.equal(run('original.filter(b=>/[series removed]/i.test(b.Title)).length'), 1);
assert.equal(run('original.filter(b=>/[title removed]/i.test(b.Title)).length'), 1);
assert.equal(
  run(
    "(()=>{let x=structuredClone(state);x.records.push({...structuredClone(x.records[0]),id:'copy-distinct'});return validateBackup(x).records.length})()",
  ),
  575,
);
assert.throws(() => run('validateBackup({...state,records:[state.records[0],state.records[0]]})'));
assert.throws(() =>
  run(
    "validateBackup({...state,records:[{id:'source-row-9999',data:{_source_row:9999},deleted:false}]})",
  ),
);
assert.equal(run('commit(structuredClone(state))'), true);
assert.equal(JSON.parse(mem.values().next().value).records.length, 574);
assert.equal(
  run(
    "(()=>{localStorage.setItem=()=>{throw Error('full')};let x=structuredClone(state);x.records[0].data.Title='Must not save';return commit(x)})()",
  ),
  false,
);
assert.equal(run('state.records[0].data.Title'), '[title removed]');
for (const [name, hash] of Object.entries(
  JSON.parse(fs.readFileSync('source-sha256.json', 'utf8')),
)) {
  assert.equal(
    crypto
      .createHash('sha256')
      .update(fs.readFileSync(path.join('source', name)))
      .digest('hex'),
    hash,
    name,
  );
}
// handoff.js stores only what differs from the original catalog. The records and the
// list of changes rebuilt from it must equal the full reconciliation, key order included.
assert.equal(
  run('JSON.stringify(HANDOFF)'),
  JSON.stringify(JSON.parse(fs.readFileSync('reconciliation.json', 'utf8'))),
);
assert.equal(run('HANDOFF.changes.length'), 1400);
assert.equal(run('HANDOFF.placements.length'), 139);
assert.equal(run("HANDOFF.placements.filter(p=>p.position==='P18').length"), 7);
assert.equal(run("active().filter(r=>r.data['Shelf Code']==='P18').length"), 7);
assert.equal(
  run(
    "active().filter(r=>r.data['Shelf Code']==='P18'&&r.data.Title.startsWith('[title removed]')).length",
  ),
  3,
);
assert.equal(run('active().filter(r=>contained(r.data).length).length'), 17);
assert.equal(
  run("state.records.find(r=>r.id==='source-row-29').data.Title.includes('1990')"),
  true,
);
assert.equal(
  run(
    "contained(state.records.find(r=>r.id==='source-row-29').data)[0]['Contained works'].includes('Straight')",
  ),
  true,
);
assert.equal(
  run("state.records.find(r=>r.id==='acquisition-2026-11-21-[title removed]').data['Shelf Code']"),
  'P11',
);
assert.equal(
  run(
    "state.records.find(r=>r.id==='acquisition-2026-11-21-[title removed]').data['Shelf Code']",
  ),
  'P20',
);
assert.equal(
  run('new Set(HANDOFF.placements.filter(x=>x.copy_id).map(x=>x.copy_id)).size'),
  run('HANDOFF.placements.filter(x=>x.copy_id).length'),
);
// Upgrade an old browser catalog: keep personal changes, archive state, history and manual copies.
run(`var oldSave={version:1,records:original.map(b=>({id:sourceId(b),data:structuredClone(b),deleted:false})),history:[{action:'personal-note'}]};
oldSave.records[11].data['Shelf Code']='My desk';oldSave.records[11].deleted=true;
oldSave.records.push({id:'copy-personal',data:{Title:'My own entry'},deleted:false});
var upgraded=migrateHandoff(oldSave);`);
assert.equal(run("upgraded.records.find(r=>r.id==='source-row-13').data['Shelf Code']"), 'My desk');
assert.equal(run("upgraded.records.find(r=>r.id==='source-row-13').deleted"), true);
assert.equal(run("upgraded.records.find(r=>r.id==='source-row-13').data.Format"), 'Paperback');
assert.equal(run("upgraded.records.some(r=>r.id==='copy-personal')"), true);
assert.equal(run('upgraded.records.length'), 575);
assert.equal(run('upgraded.handoffConflicts.length'), 1);
assert.equal(run('JSON.stringify(migrateHandoff(upgraded))===JSON.stringify(upgraded)'), true);
assert.equal(run('oldSave.records[11].data.Format'), 'Hardcover');
// The handoff is committed only as handoff-source.zip, so its hashes are checked against the zip's contents.
function zipFiles(file) {
  const zip = fs.readFileSync(file),
    zlib = require('node:zlib'),
    files = new Map();
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  assert.notEqual(end, -1, file + ' is not a zip archive');
  let at = zip.readUInt32LE(end + 16);
  for (let left = zip.readUInt16LE(end + 10); left--; ) {
    assert.equal(zip.readUInt32LE(at), 0x02014b50, file + ' has a damaged directory');
    const method = zip.readUInt16LE(at + 10),
      size = zip.readUInt32LE(at + 20),
      nameLength = zip.readUInt16LE(at + 28),
      local = zip.readUInt32LE(at + 42);
    const name = zip.toString('utf8', at + 46, at + 46 + nameLength);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28),
      packed = zip.subarray(start, start + size);
    assert.ok(method === 0 || method === 8, name + ' uses an unsupported zip compression method');
    if (!name.endsWith('/')) files.set(name, method ? zlib.inflateRawSync(packed) : packed);
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return files;
}
const handoffFolder = 'handoff-2026-11-21/',
  handoffFiles = zipFiles('handoff-source.zip'),
  handoffHashes = JSON.parse(fs.readFileSync('handoff-sha256.json', 'utf8'));
assert.deepEqual(
  [...handoffFiles.keys()].map((name) => handoffFolder + name).sort(),
  Object.keys(handoffHashes).sort(),
);
for (const [name, hash] of Object.entries(handoffHashes)) {
  assert.equal(
    crypto
      .createHash('sha256')
      .update(handoffFiles.get(name.slice(handoffFolder.length)))
      .digest('hex'),
    hash,
    name,
  );
}
console.log(
  'PASS: 572 copies; 139 placements; seven P18 books; original and handoff hashes; 17 anthology links; identity, search, backup validation, and safe browser migration.',
);

assert.equal(run("active().filter(r=>r.data.Title==='[title removed]').length"), 2);
assert.equal(run('state.records.filter(r=>r.historicalOnly).length'), 2);
assert.equal(run("active().some(r=>r.id==='source-row-34'||r.id==='source-row-52')"), false);
assert.equal(
  run("active().find(r=>r.id==='inventory-2026-11-21-[title removed]-hardcover').data['Shelf Code']"),
  'P16',
);
assert.equal(run('upgraded.records.filter(r=>!r.historicalOnly).length'), 573);

vm.runInContext(fs.readFileSync('reading.js', 'utf8'), context);
const titan = run("seriesGuide(active(),'[series removed]')");
assert.equal(titan.rows.length, 34);
assert.equal(titan.rows[0][1].length, 0);
assert.match(titan.rows[3][1][0].data.Title, /Omnibus 2/);
assert.equal(titan.rows[3][1][0].id, titan.rows[5][1][0].id);
assert.equal(
  run("seriesGuide(active(),'[series removed]').rows.filter(([,copies])=>copies.length).length"),
  45,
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
  'PASS: series gaps, omnibus membership, reader status, family recommendations and duplicate editions.',
);
context.document.addEventListener = () => {};
context.window = { addEventListener() {} };
vm.runInContext(fs.readFileSync('bookstore.js', 'utf8'), context);
assert.equal(run("canonicalISBN('ISBN-10: 0-306-40615-2')"), '9780306406157');
assert.equal(run("canonicalISBN('0-8044-2957-X')"), '9780804429573');
assert.equal(run("canonicalISBN('9780306406158')"), '');
assert.equal(run("searchBookstore(active(),'9781424558155','','').copies.length"), 1);
assert.equal(
  run("searchBookstore(active(),'9780306406157','[title removed]','flanagan').copies.length"),
  2,
);
assert.equal(run("searchBookstore(active(),'9780306406157','','').copies.length"), 0);
assert.equal(
  run(`(()=>{
  const records=[{data:{Title:'Title'},readers:[{name:'Ann',status:'Want to read',note:'Try this'},{name:'Ben',status:'Finished',note:''}]}];
  return profileLists(records,'ann').lists.get('Want to read').length===1 &&
    profileLists(records,'Ben').lists.get('Finished').length===1 && profileLists(records,'Ben').notes.length===0;
})()`),
  true,
);
console.log('PASS: ISBN validation and matching, edition fallback, personal reading lists.');
const wished = {
  id: 'test-wish',
  title: 'Winter book',
  author: '',
  edition: 'Matching hardcover',
  reason: 'Complete set',
  found: false,
};
context.wished = wished;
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
console.log('PASS: loan dates, availability, wish list validation and backup merging.');
vm.runInContext(fs.readFileSync('discovery.js', 'utf8'), context);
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
  const records=active(), titan=seriesGuide(records,'[series removed]');
  const finished=titan.rows.find(([number])=>number==='4')[1];
  const html=profileDiscoveries(records,'Test reader',finished);
  return html.includes('Volume 7') && html.includes('Omnibus 3');
})()`),
  true,
);
console.log('PASS: wish ISBN equivalence, found wishes excluded, next readable omnibus.');

const customFixture = run("templateSchema('blank')");
customFixture.id = 'set-fixture';
customFixture.name = 'Games';
context.customFixture = customFixture;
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
  () => run("validateCatalogs({collections:[{...customFixture,details:['missing']}],records:[]})"),
  /card layout/,
);
assert.equal(run("catalogSchemas([]).map(s=>s.name).join(',')"), 'Puzzles,Movies');
console.log(
  'PASS: collection templates, backup definitions, item references and layout validation.',
);
const oldMovies = run("templateSchema('movies')");
oldMovies.fields = oldMovies.fields.filter((f) => !['runtime', 'watchStatus'].includes(f.id));
context.oldMovies = oldMovies;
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
  'PASS: legacy movie definitions gain activity filters without rewriting saved definitions.',
);
