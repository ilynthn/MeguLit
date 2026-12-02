// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Release.ps1 refuses to ship while the adapt component trust list still holds the development key. The loader in
   services/adapt-components.cjs runs signed engine JS as soon as data/adapt-components exists, so a release must trust
   only the maintainer's key. The maintainer replaces c1 on the signing PC; nothing here generates or holds a key. */
const fs = require('node:fs'), path = require('node:path');
const DEVELOPMENT_KEYS = new Set(['MCowBQYDK2VwAyEA+RfeFLHDz/tT54WdVe9CEBE4N2OMVssm5fscVXfxC5k=']);

function problems(file = path.join(__dirname, '..', 'services', 'adapt-component-keys.json')) {
  const keys = JSON.parse(fs.readFileSync(file, 'utf8')).keys;
  if (!Array.isArray(keys)) return ['no key list'];
  const active = keys.filter(key => key && !key.revoked);
  const found = active.filter(key => DEVELOPMENT_KEYS.has(key.publicKey)).map(key => key.id + ' is the development key');
  return active.length ? found : ['no active key'];
}

if (require.main === module) {
  const found = problems(process.argv[2]);
  for (const line of found) console.error('adapt component keys: ' + line);
  process.exitCode = found.length ? 1 : 0;
}
module.exports = {problems, DEVELOPMENT_KEYS};
