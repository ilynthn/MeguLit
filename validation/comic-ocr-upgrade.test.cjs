// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const pack = require('../core/comic-ocr-pack.cjs');
const descriptor = (file, bytes) => ({ file, size:bytes.length, sha256:createHash('sha256').update(bytes).digest('hex'), urls:[file] });

test('升级只请求缺失或损坏的文件，迁移旧词表、手动模型和已校验缓存不占下载字节', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'comic-upgrade-'));
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  const write = (rel, data) => {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive:true });
    fs.writeFileSync(file, data);
  };
  const prefix = 'runtime/comic-ocr/';
  const items = [
    ['manga-ocr-onnx/vocab.txt', 'word'], ['ctd.onnx', 'held'], ['eng.traineddata', 'lang'],
    ['encoder.onnx', 'new-network'], ['decoder.onnx', 'corrupt'], ['charspot.onnx', 'staged']
  ];
  const weights = pack.weights.splice(0, pack.weights.length, ...items.map(args => descriptor(...args)));
  const contents = '{"name":"ocr-helper","version":"1.0.0"}';
  const entry = 'package.json\0'+createHash('sha256').update(contents).digest('hex')+'\n';
  const module = { ...descriptor('ocr-helper.tgz','tar'), name:'ocr-helper', tree:createHash('sha256').update(entry).digest('hex') };
  const modules = pack.modules.splice(0, pack.modules.length, module);
  t.after(() => { pack.weights.splice(0, pack.weights.length, ...weights); pack.modules.splice(0, pack.modules.length, ...modules); });
  write('runtime/python/python.exe', ''); write('runtime/node.exe', '');
  write(prefix+'managed/node_modules/ocr-helper/package.json', contents);
  write(prefix+'managed/manga-ocr-base/vocab.txt', 'word');
  write(prefix+'managed/ctd.onnx', 'held'); write(prefix+'eng.traineddata', 'lang');
  write(prefix+'managed/decoder.onnx', 'INVALID'); write(prefix+'download-v2/ready/charspot.onnx', 'staged');
  t.mock.method(require('../core/python-installer.cjs'), 'ensurePip', async () => {});
  const job = { controller:new AbortController(), received:0 };
  const requests = [], partial = [];
  await pack.install(root, job, {
    command:async () => {},
    download:async ({ dest, urls:[file], onProgress }) => {
      requests.push(file);
      onProgress({ received:2 });
      partial.push({ total:job.total, received:job.received });
      fs.writeFileSync(dest, items.find(([name]) => name === file)[1]);
    }
  });
  assert.deepEqual(requests.sort(), ['decoder.onnx','encoder.onnx']);
  assert.equal(partial[0].total, 18);
  assert.equal(partial[0].received, 2);
  assert.equal(job.received, 18);
  assert.equal(fs.readFileSync(path.join(root,prefix,'managed/node_modules/ocr-helper/package.json'),'utf8'), contents);
  for (const [file, bytes] of items) assert.equal(fs.readFileSync(path.join(root,prefix,'managed',file),'utf8'), bytes);
});

test('复用固定版本和生效的间接依赖，旧引擎不进入新组件，损坏文件拒绝复用', t => {
  const { spawnSync } = require('node:child_process');
  const run = args => spawnSync('python', ['-I', ...args], { windowsHide:true, encoding:'utf8' });
  if (run(['-c','from pip._vendor.packaging.requirements import Requirement; from hashlib import file_digest']).status !== 0) return t.skip('Python 3.11+ with pip');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'comic-wheels-'));
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  const source = path.join(root,'old'), target = path.join(root,'new');
  for (const name of ['reader','shared','torch']) {
    const meta = name+'-1.dist-info', folder = path.join(source,meta);
    fs.mkdirSync(folder,{recursive:true});
    const files = { [name+'.py']:name, [meta+'/METADATA']:'Metadata-Version: 2.1\nName: '+name+'\nVersion: 1\n'+
      (name==='reader'?'Requires-Dist: shared>=1\nRequires-Dist: torch; extra == "old"\n':'') };
    const rows = [];
    for (const [file,bytes] of Object.entries(files)) {
      fs.writeFileSync(path.join(source,file),bytes);
      rows.push(file+',sha256='+createHash('sha256').update(bytes).digest('base64url')+','+bytes.length);
    }
    fs.writeFileSync(path.join(folder,'RECORD'),[...rows,meta+'/RECORD,,'].join('\n'));
  }
  const args = [path.resolve(__dirname,'../core/comic-ocr-reuse.py'),source,target,'reader==1'];
  const copy=run(args);
  assert.equal(copy.status,0,copy.stderr);
  assert.deepEqual(fs.readdirSync(target).sort(),['reader-1.dist-info','reader.py','shared-1.dist-info','shared.py']);
  fs.writeFileSync(path.join(source,'shared.py'),'bad');
  assert.notEqual(run(args).status,0);
});
