// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { seal, open } = require('../tools/cloud-matrix/seal.cjs');
test('云端实测的结果加密后能原样解开，文件名带日文和孤立代理也行', t => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'seal-')), old = process.env.CLOUD_MATRIX_KEY; process.env.CLOUD_MATRIX_KEY = 'k'.repeat(30);
  t.after(() => { fs.rmSync(d, { recursive: true, force: true }); if (old === undefined) delete process.env.CLOUD_MATRIX_KEY; else process.env.CLOUD_MATRIX_KEY = old; });
  const from = path.join(d, 'a'), files = { 'result.json': '{}', 'logs/ゲーム＿体験版・壱.log': 'あ', '空.txt': '' };
  if (process.platform === 'win32') files['logs/x\ud83c.log'] = 'half a pair';
  for (const [n, v] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(from, n)), { recursive: true }); fs.writeFileSync(path.join(from, n), v); }
  seal(from, path.join(d, 'x.sealed')); assert.ok(!fs.readFileSync(path.join(d, 'x.sealed')).includes('result.json'));
  open(path.join(d, 'x.sealed'), path.join(d, 'b')); for (const [n, v] of Object.entries(files)) assert.equal(fs.readFileSync(path.join(d, 'b', n), 'utf8'), v);
});
