// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 测试用的本机签名组件：测试自己生成的密钥签名，读取器是中性的假来源（*.invalid），只给 site-code.test.cjs 用。 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const packs = require('../../services/adapter-packs.cjs');

function key(id) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  return { privateKey, entry: { id, alg: 'ed25519', publicKey: publicKey.export({ format: 'der', type: 'spki' }).toString('base64') } };
}

/* a neutral component: one comic source and one browsable entry of the data list in site-code.test.cjs */
const SOURCE = {
  'index.cjs': `'use strict';
const titles = require('./lib/titles.cjs');
module.exports = { api: 1, activate(host) {
  return {
    books: { 'comics-a': { async browse(site, ctx, query, page) { return { more: false, items: titles(host, query) }; } } },
    indexes: { 'files-a': { open() { throw host.remote.error('ADDRESS'); },
      fields: { needs: ['root', 'directories', 'listing', 'downloads'], unused: [...host.remote.browserFields, 'cover'] } } },
    noise: ['^来自示例来源$'],
  };
} };
`,
  'lib/titles.cjs': `'use strict';
module.exports = (host, query) => [{ id: 'w1', title: '示例作品' + (query ? ' ' + host.text.simplify(query) : '') }];
`,
};

/* writes the component into root/data/site-code/<dir>/ and signs its manifest; change() may alter the manifest before signing */
function install(root, { signer, keyId = signer?.entry.id, dir = 'test-readers', files = SOURCE, change = m => m, sign = true } = {}) {
  const out = path.join(root, 'data', 'site-code', dir);
  fs.mkdirSync(out, { recursive: true });
  const entries = Object.entries(files).map(([rel, text]) => [rel, Buffer.from(text)]);
  for (const [rel, bytes] of entries) {
    fs.mkdirSync(path.dirname(path.join(out, rel)), { recursive: true });
    fs.writeFileSync(path.join(out, rel), bytes);
  }
  let manifest = change({ schema: 'megulit.site-code', format: 1, api: 1, name: 'test readers', version: '1.0.0', main: 'index.cjs',
    files: Object.fromEntries(entries.map(([rel, bytes]) => [rel, { size: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') }])) });
  if (sign) manifest = packs.sign(manifest, signer.privateKey, keyId);
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 1));
  return out;
}

module.exports = { key, install, SOURCE };
