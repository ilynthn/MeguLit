// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {once} = require('node:events');

test('stopping a refresh with a pending cover leaves the library root safe to remove', async t => {
 const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-refresh-speed-'));
 const root = path.join(temp, 'root');
 t.after(() => fs.rmSync(temp, {recursive:true, force:true}));
 process.env.MEGULIT_ROOT = root;
 const layout = require('../core/layout.cjs');
 const games = path.join(temp, 'games');
 const game = path.join(games, '作品0');
 fs.mkdirSync(game, {recursive:true});
 fs.writeFileSync(path.join(game, 'data.xp3'), 'x');
 const exe = Buffer.alloc(400000);
 exe.write('MZ');
 fs.writeFileSync(path.join(game, 'game.exe'), exe);
 fs.writeFileSync(path.join(layout.config, 'library.json'), JSON.stringify({folders:[games], setupDone:true}));

 const started = Promise.withResolvers();
 const release = Promise.withResolvers();
 const cover = 'https://t.vndb.org/cv/0.jpg';
 t.mock.method(globalThis, 'fetch', async (url, {signal}) => {
  if (url === cover) {
   return {ok:true, async arrayBuffer() {
    started.resolve();
    await Promise.race([release.promise, once(signal, 'abort').then(() => { throw signal.reason; })]);
    return Uint8Array.of(0xff, 0xd8, 0xff, 0xd9).buffer;
   }};
  }
  assert.equal(url, 'https://api.vndb.org/kana/vn');
  return Response.json({results:[{id:'v1000', title:'作品0', image:{url:cover}}]});
 });

 const {Runtime} = require('../services/runtime.cjs');
 const runtime = new Runtime(root);
 runtime.metadata(); // A foreground refresh has already initialized the enrichment queue.
 const scan = runtime.libraryNetworkPass({}, true);
 await Promise.race([started.promise, scan.then(() => assert.fail('scan never requested the fixture cover'))]);
 await runtime.stop();
 // Split recursive removal at its final rmdir to expose any writes after shutdown.
 for (const name of fs.readdirSync(root)) fs.rmSync(path.join(root, name), {recursive:true});
 release.resolve();
 await scan;
 fs.rmdirSync(root);
});
