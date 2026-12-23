// SPDX-License-Identifier: GPL-3.0-or-later
// Results leave a public repository's machines encrypted: node seal.cjs seal <folder> <file> | open <file> <folder>
// Passphrase in CLOUD_MATRIX_KEY. A tar.gz of the folder, AES-256-GCM, key by scrypt.
'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto'), { execFileSync } = require('node:child_process');
const MAGIC = Buffer.from('MGLCLD1\0');
const key = salt => { const p = process.env.CLOUD_MATRIX_KEY; if (!p || p.length < 24) throw Error('CLOUD_MATRIX_KEY is not set'); return crypto.scryptSync(p, salt, 32); };
const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
function temp(run) { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'seal-')); try { return run(path.join(d, 'x.tgz')); } finally { fs.rmSync(d, { recursive: true, force: true }); } }
function seal(folder, file) {
  temp(t => { execFileSync(tar, ['-czf', t, '-C', folder, '.']);
    const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key(salt), iv), body = Buffer.concat([c.update(fs.readFileSync(t)), c.final()]);
    fs.writeFileSync(file, Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), body])); });
}
function open(file, folder) {
  const b = fs.readFileSync(file); if (!b.subarray(0, 8).equals(MAGIC)) throw Error('not a sealed result');
  const d = crypto.createDecipheriv('aes-256-gcm', key(b.subarray(8, 24)), b.subarray(24, 36)); d.setAuthTag(b.subarray(36, 52));
  const plain = Buffer.concat([d.update(b.subarray(52)), d.final()]);
  fs.mkdirSync(folder, { recursive: true }); temp(t => { fs.writeFileSync(t, plain); execFileSync(tar, ['-xzf', t, '-C', folder]); });
}
module.exports = { seal, open };
if (require.main === module) { const [cmd, a, b] = process.argv.slice(2); if (cmd === 'seal') seal(a, b); else if (cmd === 'open') open(a, b); else throw Error('seal | open'); }
