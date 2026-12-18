// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Text architecture ① in the normal launch flow (core/glyph-dots.cjs): with 文字显示 = compositor a game MeguLit starts
   as a plain process goes through MeguLitLaunch<bit>.exe (dots before the first glyph, dot-blind + the remembered dialogue
   font); HookBridge starts in dot mode; Steam / Locale Emulator / shell-open launches keep the late attach. */
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('glyph-dots: off by default; the placed setting turns on the launcher and place mode; seed from the remembered font', () => {
  const g = require('../core/glyph-dots.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'glyph-dots-'));
  try {
    fs.mkdirSync(path.join(root, 'native')); fs.mkdirSync(path.join(root, 'data', 'config'), {recursive: true}); fs.mkdirSync(path.join(root, 'data', 'glyph-hide'));
    const exe = path.join(root, 'ゲーム.exe'); fs.writeFileSync(exe, 'MZ' + 'x'.repeat(98));
    const saved = process.env.MEGULIT_GLYPH_MODE; delete process.env.MEGULIT_GLYPH_MODE;
    try {
      assert.equal(g.wanted(root), false); assert.deepEqual(g.bridgeEnv(root), {}); assert.equal(g.earlyStart(root, exe, [], true), null, 'off: no launcher');
      fs.writeFileSync(path.join(root, 'data', 'config', 'gal-preferences.json'), JSON.stringify({textRenderer: 'compositor'}));
      assert.equal(g.mode(root), 'blank', 'the old compositor choice now means placement (blank glyphs + positions)');
      fs.writeFileSync(path.join(root, 'data', 'config', 'gal-preferences.json'), JSON.stringify({textRenderer: 'placed'}));
      assert.equal(g.wanted(root), true); assert.deepEqual(g.bridgeEnv(root), {MEGULIT_GLYPH_MODE: 'blank', MEGULIT_GLYPH_ALL: '1'});
      process.env.MEGULIT_GLYPH_MODE = 'dot'; assert.equal(g.mode(root), 'blank', 'dot glyphs are retired (owner 2026-11-21): a request for them is blank'); delete process.env.MEGULIT_GLYPH_MODE;
      process.env.MEGULIT_CAPTURE_COMPOSITOR = '1'; assert.deepEqual(g.bridgeEnv(root), {MEGULIT_GLYPH_MODE: 'blank', MEGULIT_GLYPH_ALL: '1'}, 'dot glyphs are retired: the capture compositor gets blank glyphs too'); delete process.env.MEGULIT_CAPTURE_COMPOSITOR;
      assert.equal(g.earlyStart(root, exe, [], true), null, 'launcher binaries missing: plain start');
      for (const f of ['MeguLitLaunch32.exe', 'MeguLitFont32.dll']) fs.writeFileSync(path.join(root, 'native', f), 'x');
      let e = g.earlyStart(root, exe, ['-a'], true, {PATH: 'p', MEGULIT_GLYPH_FONT: 'stale'});
      assert.equal(path.basename(e.file), 'MeguLitLaunch32.exe'); assert.deepEqual(e.args.slice(1), [exe, '-a']); assert.equal(path.basename(e.args[0]), 'MeguLitFont32.dll');
      assert.equal(e.env.MEGULIT_GLYPH_MODE, 'blank'); assert.equal(e.env.PATH, 'p'); assert.equal(e.env.MEGULIT_GLYPH_FONT, undefined, 'no stale font without a memory');
      fs.writeFileSync(path.join(root, 'data', 'glyph-hide', '___.exe-100.json'), JSON.stringify({face: 'MS Gothic', size: 20}));
      e = g.earlyStart(root, exe, [], true); assert.equal(e.env.MEGULIT_GLYPH_FONT, '20 MS Gothic', 'remembered font, HookBridge file naming');
      assert.equal(g.earlyStart(root, exe, [], false), null, '64-bit game needs MeguLitLaunch64');
      const le = path.join(root, 'le'); fs.mkdirSync(le);
      const l = g.earlyLocale(root, le, exe, {}, ['-language=jp', '-wheel=message']);
      assert.equal(l.file, path.join(le, 'MeguLitLaunch32.exe'), '日文环境: the launcher runs from a copy in the LE folder');
      assert.ok(fs.existsSync(l.file)); assert.equal(l.env.MEGULIT_LAUNCH_LE, le); assert.equal(l.env.MEGULIT_GLYPH_MODE, 'blank');
      assert.deepEqual(l.args.slice(1), [exe, '-language=jp', '-wheel=message']);
      assert.equal(g.earlyLocale(root, path.join(root, 'missing'), exe), null, 'copy fails: LEProc path');
    } finally { if (saved === undefined) delete process.env.MEGULIT_GLYPH_MODE; else process.env.MEGULIT_GLYPH_MODE = saved; }
  } finally { fs.rmSync(root, {recursive: true, force: true}); }
});

test('direct and locale starts bypass the glyph helper in play only and use it for placed text when learning', async t => {
  const f = require('./helpers/learning-launch.cjs')(t);
  const locale = new (require('../core/locale-emulator.cjs').LocaleEmulator)(f.root);
  const dir = path.join(f.root, 'locale'), proc = path.join(dir, 'LEProc.exe');
  fs.mkdirSync(dir);
  t.mock.method(locale, 'status', async () => ({installed:true, path:proc, profile:'fixture', dir}));
  for (const playOnly of [true, false]) {
    assert.equal((await f.run(playOnly)).action, 'launched');
    const [file, args] = f.start.mock.calls.at(-1).arguments;
    assert.equal(file, playOnly ? f.exe : f.launcher);
    assert.deepStrictEqual(args, playOnly ? [] : [f.dll, f.exe]);
    const [, wait] = f.wait.mock.calls.at(-1).arguments;
    assert.equal(wait.helper, !playOnly);
    assert.equal(wait.indirect, false);
    await locale.launch(f.exe, {playOnly, args:['-windowed']});
    const [le, leArgs, , , , env] = f.start.mock.calls.at(-1).arguments;
    assert.equal(le, playOnly ? proc : path.join(dir, 'MeguLitLaunch32.exe'));
    assert.deepStrictEqual(leArgs, playOnly ? ['-runas', 'fixture', f.exe, '-windowed'] : [f.dll, f.exe, '-windowed']);
    if (!playOnly) assert.equal(env.MEGULIT_LAUNCH_LE, dir);
    assert.deepStrictEqual(f.glyphCalls(), {wanted:0, earlyStart:playOnly ? 0 : 1, earlyLocale:playOnly ? 0 : 1});
  }
  // A failed early spawn still hands off to LEProc, preserving the original arguments.
  f.start.mock.mockImplementationOnce(async () => { throw Error('LE_SPAWN_FAILED'); });
  const result = await locale.launch(f.exe, {args:['-windowed']});
  assert.equal(result.gamePid, 42);
  assert.deepStrictEqual(f.start.mock.calls.slice(-2).map(call => call.arguments[0]), [path.join(dir, 'MeguLitLaunch32.exe'), proc]);
  assert.deepStrictEqual(f.start.mock.calls.at(-1).arguments[1], ['-runas', 'fixture', f.exe, '-windowed']);
});

test('HookBridge gets the dot env and the native launcher uses the locale loader', t => {
  // The bridge HookNative really spawns: placement on gives it the glyph env next to the adapt component keys.
  const {hookBridge} = require('./helpers/hook-bridge-start.cjs');
  const saved = process.env.MEGULIT_GLYPH_MODE; delete process.env.MEGULIT_GLYPH_MODE;
  t.after(() => { if (saved !== undefined) process.env.MEGULIT_GLYPH_MODE = saved; });
  const launch = textRenderer => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'glyph-bridge-'));
    t.after(() => fs.rmSync(root, {recursive:true, force:true}));
    fs.mkdirSync(path.join(root, 'data', 'config'), {recursive:true});
    fs.writeFileSync(path.join(root, 'data', 'config', 'gal-preferences.json'), JSON.stringify({textRenderer}));
    const bridge = hookBridge(t, root);
    bridge.start('Game');
    assert.equal(bridge.spawned.length, 1);
    assert.equal(bridge.spawned[0].file, path.join(root, 'native', 'HookBridge.exe'));
    return bridge.spawned[0].env;
  };
  const placed = launch('placed');
  assert.equal(placed.MEGULIT_GLYPH_MODE, 'blank');
  assert.equal(placed.MEGULIT_GLYPH_ALL, '1');
  assert.equal(placed.MEGULIT_ADAPT_HOOK, '', 'no adapt component launched: the key is still set, empty');
  assert.equal(placed.MEGULIT_ADAPT_HOOK_SHA256, '');
  assert.ok(placed.MEGULIT_PROFILE);
  // A launch with an adapt component hook: both sets reach the same bridge.
  const components = require('../services/adapt-components.cjs'), hook = path.join(os.tmpdir(), 'adapt-native', 'MeguLitHook32.dll');
  const session = {snapshot:{native:new Map([['runtime/megulithook/MeguLitHook32.dll', hook]]), hashes:new Map([['runtime/megulithook/MeguLitHook32.dll', 'ab'.repeat(32)]])}, used:new Set()};
  components.bindAlias(path.join(os.tmpdir(), 'game', 'Game.exe'), session);
  t.after(() => components.end(session));
  const both = launch('placed');
  assert.equal(both.MEGULIT_GLYPH_MODE, 'blank');
  assert.equal(both.MEGULIT_GLYPH_ALL, '1');
  assert.equal(both.MEGULIT_ADAPT_HOOK, path.dirname(hook));
  assert.equal(both.MEGULIT_ADAPT_HOOK_SHA256, 'MeguLitHook32.dll=' + 'ab'.repeat(32));
  const off = launch('canvas');
  assert.equal(off.MEGULIT_GLYPH_MODE, undefined);
  assert.equal(off.MEGULIT_GLYPH_ALL, undefined);
  assert.ok(read('native/fontprobe/Launch.cpp').includes('GetProcAddress(m, "LeCreateProcess")'),'launcher creates through LE loader');
});
