'use strict';
// Stamps the app with a version: a fingerprint of its page, scripts and styles, written to
// version.js. The app compares its own stamp with the published one to notice a new
// release (updates.js). Run it after changing the app:
//
//   node stamp.cjs
//
// The tests fail while version.js does not match the files, so a release cannot go out
// unstamped.
const fs = require('fs'),
  path = require('path'),
  crypto = require('crypto');
/** The fingerprint of the app in a folder: twelve characters, the same on any computer. */
function stampOf(dir) {
  const read = (name) => fs.readFileSync(path.join(dir, name), 'utf8').replace(/\r\n/g, '\n'),
    listed = [...read('index.html').matchAll(/(?:src|href)="([\w-]+\.(?:js|css))"/g)].map(
      (m) => m[1],
    ),
    names = [...new Set(['index.html', 'library-worker.js', ...listed])]
      .filter((name) => name !== 'version.js')
      .sort(),
    hash = crypto.createHash('sha256');
  for (const name of names) hash.update(name + '\0' + read(name) + '\0');
  return hash.digest('hex').slice(0, 12);
}
/** The stamp version.js carries now, or ''. */
function stampIn(dir) {
  try {
    return /id: '([0-9a-f]+)'/.exec(fs.readFileSync(path.join(dir, 'version.js'), 'utf8'))[1];
  } catch {
    return '';
  }
}
module.exports = { stampOf, stampIn };
if (require.main === module) {
  const id = stampOf(__dirname);
  if (stampIn(__dirname) === id) console.log('version.js is up to date: ' + id);
  else {
    fs.writeFileSync(
      path.join(__dirname, 'version.js'),
      "'use strict';\n// Written by stamp.cjs: which release this is, and when it was made. Do not edit by hand.\nconst appVersion = { id: '" +
        id +
        "', at: '" +
        new Date().toISOString().slice(0, 16) +
        "Z' };\n",
    );
    console.log('version.js stamped: ' + id);
  }
}
