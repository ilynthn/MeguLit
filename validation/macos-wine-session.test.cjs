// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {payload} = require('../services/macos/bottle.cjs');
const {prepare, windowsPath} = require('../services/macos/wine-session.cjs');

test('only the selected mapped game in its own bottle can supply dialogue', async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wine-reader-'));
  t.after(() => fs.rmSync(tmp, {recursive:true, force:true}));
  const prefix = path.join(tmp, 'Bottle A');
  const image = path.join(prefix, 'drive_c', 'Game Folder', 'Game.exe');
  fs.mkdirSync(path.dirname(image), {recursive:true});
  fs.writeFileSync(image, '');
  const game = fs.realpathSync(image);
  fs.writeFileSync(path.join(prefix, 'system.reg'), '');
  fs.writeFileSync(path.join(prefix, 'cxbottle.conf'), '');
  const root = path.join(tmp, 'MeguLit');
  // Populate exactly the files packaged by stage-dev-runtime.sh.
  for (const name of payload) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), {recursive:true});
    fs.writeFileSync(file, name);
  }
  const target = {owner:123, windowID:42};
  const selection = {game, runner:path.join(tmp, 'wine'), title:'物語の窓'};
  const calls = [];
  const spec = await prepare(root, target, selection, async (exe, args) => {
    calls.push(args);
    return {stdout:exe === selection.runner ? '320 128 638000000000000099\r\n' : 'p123\0\nftxt\0n' + game + '\0'};
  });
  assert.deepEqual(calls[0], ['-a','-p','123','-d','txt','-Fn0']);
  assert.deepEqual(calls[1].slice(-2), ['C:\\Game Folder\\Game.exe', '物語の窓']);
  assert.deepEqual(spec.args.slice(0,2), ['--bottle','Bottle A']);
  assert.deepEqual(spec.args.slice(-5), ['320','128','Game','638000000000000099','--read-only']);
  assert.equal(spec.env.WINEPREFIX, fs.realpathSync(prefix));
  await assert.rejects(prepare(root, target, selection, async () => ({stdout:'n' + game + '.bak\0'})),
    /WINE_WINDOW_GAME_MISMATCH/);
  assert.throws(() => windowsPath(prefix, path.join(tmp, 'Other', 'Game.exe')), /OUTSIDE_BOTTLE/);
});
