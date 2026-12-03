// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {prefixForGame, deploy, probe, payload} = require('../services/macos/bottle.cjs');

test('selected game keeps its bottle and an interrupted or changed installation never overwrites it', t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'wine-bottle-'));
  t.after(() => fs.rmSync(base, {recursive:true, force:true}));
  const prefix = path.join(base, 'game bottle'), root = path.join(base, 'app');
  const game = path.join(prefix, 'drive_c', '日本語', 'sample.exe');
  fs.mkdirSync(path.dirname(game), {recursive:true});
  fs.writeFileSync(game, 'original game');
  fs.writeFileSync(path.join(prefix, 'system.reg'), 'fixture');
  assert.equal(prefixForGame(game), fs.realpathSync(prefix));
  const external = path.join(base, 'outside.exe');
  fs.writeFileSync(external, 'external');
  assert.throws(() => prefixForGame(external), /WINE_BOTTLE_REQUIRED/);
  assert.equal(prefixForGame(external, prefix), fs.realpathSync(prefix));
  assert.throws(() => deploy(root, prefix), /WINE_BRIDGE_MISSING/);
  assert.equal(fs.existsSync(path.join(prefix, 'drive_c', 'MeguLit-Bridge')), false);
  for (const name of payload) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), {recursive:true});
    fs.writeFileSync(file, name);
  }
  const installed = deploy(root, prefix);
  assert.equal(deploy(root, prefix), installed);
  const extra = path.join(path.dirname(installed), 'extra.dll');
  fs.writeFileSync(extra, 'unexpected');
  assert.throws(() => deploy(root, prefix), /WINE_BRIDGE_CHANGED/);
  fs.unlinkSync(extra);
  fs.writeFileSync(installed, 'changed');
  assert.throws(() => deploy(root, prefix), /WINE_BRIDGE_CHANGED/);
  fs.writeFileSync(path.join(root, payload[0]), 'new version');
  assert.notEqual(deploy(root, prefix), installed);
  assert.equal(fs.readFileSync(installed, 'utf8'), 'changed');
  assert.equal(fs.readFileSync(game, 'utf8'), 'original game');
});

test('probe binds the supplied Wine runner to the selected prefix and requires an ABI reply', async t => {
  const prefix = fs.mkdtempSync(path.join(os.tmpdir(), 'reader bottle-'));
  t.after(() => fs.rmSync(prefix, {recursive:true,force:true}));
  const runner = path.join(prefix, 'test runner'), bridge = path.join(prefix, 'drive_c', 'fixture', 'HookBridge.exe');
  for (const crossover of [false, true]) {
    if (crossover) fs.writeFileSync(path.join(prefix, 'cxbottle.conf'), '');
    const count = await probe(prefix, bridge, runner, async (bin, args, {env}) => {
      assert.equal(bin, runner);
      assert.equal(env.WINEPREFIX, prefix);
      const expected = ['C:\\fixture\\HookBridge.exe', '--probe'];
      if (crossover) {
        expected.unshift('--bottle', path.basename(prefix));
        assert.equal(env.CX_BOTTLE_PATH, path.dirname(prefix));
      }
      assert.deepEqual(args, expected);
      return {stdout:JSON.stringify({type:'probe',available:true,exports:9})};
    });
    assert.equal(count, 9);
  }
  await assert.rejects(probe(prefix, bridge, runner, async () => ({stdout:'{}'})), /WINE_BRIDGE_PROBE_FAILED/);
});
