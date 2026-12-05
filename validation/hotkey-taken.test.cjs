// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-06 (owner's PC, two monitors, NVIDIA overlay): 回到原文位置 (#1897, default Alt+R) did nothing: RegisterHotKey failed because
   the NVIDIA overlay holds Alt+R (its statistics key; AMD Adrenalin uses it too), and nothing told the player.
   - the hotkeys panel (Settings › 热键 and the Alt+T menu, one component) says on the row that another program holds the key, in three
     languages, from what GalWindowBridge reports (hotkeyTaken -> core/hotkeys.cjs -> every page);
   - no default is a key the usual overlays / recorders / chat apps take; 回到原文位置 is Alt+B now;
   - a player who chose a key keeps it; one who never touched 回到原文位置 gets the new default (a save of another key no longer
     writes every default into hotkeys.json). */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const {launch, findBrowser} = require('../services/cardinal/cdp.cjs');
const {startWeb} = require('./library-views-perf.cjs');
const H = require('../web/hotkeys.js');
const store = require('../core/hotkeys.cjs');
const repo = path.join(__dirname, '..');

/* default keys of NVIDIA App / GeForce Experience, AMD Adrenalin, Xbox Game Bar, Steam, Discord, WeChat / QQ (see web/hotkeys.js) */
const OVERLAY_KEYS = ['Alt+Z', 'Alt+R', 'Alt+F1', 'Alt+F2', 'Alt+F3', 'Alt+F9', 'Alt+F10', 'Alt+F12', 'Alt+Shift+F10', 'Ctrl+Alt+M', 'Win+G',
  'Shift+Tab', 'F12', 'Shift+Backquote', 'Ctrl+Shift+M', 'Ctrl+Shift+D', 'Alt+A', 'Ctrl+Alt+A'];

test('no default key is one the usual overlays, recorders or chat apps hold', () => {
  for (const [action, key] of Object.entries(H.DEFAULTS)) assert.ok(!OVERLAY_KEYS.includes(key), action + ' defaults to ' + key + ', which overlays take');
  assert.equal(H.DEFAULTS.follow, 'Alt+B');
  const spec = H.nativeSpec({});
  assert.deepEqual([spec.followMods, spec.followKey], [1, 0x42], 'GalWindowBridge gets Alt+B');
  assert.match(fs.readFileSync(path.join(repo, 'native', 'BridgeHotkeys.cs'), 'utf8'), /Set\(Follow,1,0x42,0\)/, 'the bridge starts with the same default');
});

test('a chosen 回到原文位置 key is kept; one never chosen follows the new default', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-hotkey-taken-')), folder = path.join(root, 'config');
  try {
    store.save(folder, {menu: 'Alt+K'});
    const disk = JSON.parse(fs.readFileSync(store.file(folder), 'utf8'));
    assert.deepEqual(disk, {menu: 'Alt+K'}, 'saving one key does not write the defaults of the others');
    assert.equal(store.read(folder).follow, 'Alt+B');
    store.save(folder, {menu: null});
    assert.deepEqual(JSON.parse(fs.readFileSync(store.file(folder), 'utf8')), {}, '恢复默认 goes back to following the default');
    store.save(folder, {follow: 'Ctrl+Alt+G'});
    store.save(folder, {cover: 'Alt+J'});
    assert.equal(store.read(folder).follow, 'Ctrl+Alt+G', 'a player\'s own key stays');
    assert.throws(() => store.save(folder, {log: 'Alt+T'}), /HOTKEY_CONFLICT:menu/, 'a key another action keeps by default is still refused');
  } finally { fs.rmSync(root, {recursive: true, force: true}); }
});

test('the keys another program holds reach every page from the bridge', () => {
  assert.match(fs.readFileSync(path.join(repo, 'native', 'GalWindowBridge.cs'), 'utf8'), /Emit\(new\{type="hotkeyTaken",taken=taken\}\)/);
  assert.match(fs.readFileSync(path.join(repo, 'core', 'gal-native.cjs'), 'utf8'), /message\.type==='hotkeyTaken'\)\{this\.onEvent\(message\)/);
  assert.match(fs.readFileSync(path.join(repo, 'services', 'reader.cjs'), 'utf8'), /message\.type==='hotkeyTaken'.*setTaken\(message\.taken\).*publishPages/);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-hotkey-taken-')), folder = path.join(root, 'config'), events = [];
  try {
    assert.equal(store.setTaken(['follow', 'nonsense']), true);
    assert.equal(store.setTaken(['follow']), false, 'the same list again is no change');
    assert.deepEqual(store.state(folder).taken, ['follow'], 'a panel opened later reads it');
    store.publishPages(folder, {emit: (channel, m) => events.push([channel, m])});
    assert.deepEqual(events, [['reader-event', {type: 'hotkeys', bindings: store.read(folder), taken: ['follow']}]]);
  } finally { store.setTaken([]); fs.rmSync(root, {recursive: true, force: true}); }
});

test('the 热键 panel says on the row that another program holds the key, in three languages', {skip: !findBrowser()}, async t => {
  const web = await startWeb({call() {}});
  t.after(() => new Promise(resolve => web.close(resolve)));
  const browser = await launch({viewport: {width: 1200, height: 900}});
  t.after(() => browser.close());
  const {page} = browser;
  await page.addInitScript(() => {
    window.__TAURI_INTERNALS__ = {transformCallback: () => 1, invoke: async (cmd, args) => {
      const r = args?.request || {};
      if (cmd === 'service' && r.action === 'home') return {preferences: {language: 'zh', themeMode: 'dark'}, games: []};
      if (cmd === 'service' && r.action === 'reader_bootstrap') return {engines: [], native: {}};
      return {replies: []};
    }};
  });
  await openAppPage(page, 'reader', 'http://127.0.0.1:' + web.address().port + '/reader/index.html');
  const messages = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.megu-hotkeys-row')].map(row => [row.dataset.action, row.querySelector('.megu-hotkeys-msg').textContent])));
  await page.evaluate(() => {
    const host = document.createElement('div'); host.id = 'hotkeys-under-test'; document.body.append(host);
    window.__panel = window.MeguHotkeys.mountPanel(host, {lang: () => document.documentElement.lang || 'zh',
      load: async () => ({bindings: {}, taken: ['follow']}), save: async () => ({bindings: {}}), pause() {}});
  });
  await page.waitForFunction(() => /占用/.test(document.querySelector('.megu-hotkeys-row[data-action=follow] .megu-hotkeys-msg')?.textContent || ''));
  let m = await messages();
  assert.match(m.follow, /被其他程序占用.*请换一个/);
  assert.deepEqual(['bind', 'menu', 'cover', 'log'].map(a => m[a]), ['', '', '', ''], 'only the key that is held elsewhere');
  for (const [lang, words] of [['en', /Another program already uses this key/], ['ja', /他のプログラム.*別のキー/]]) {
    await page.evaluate(lang => { document.documentElement.lang = lang; }, lang);
    await page.waitForFunction(re => new RegExp(re).test(document.querySelector('.megu-hotkeys-row[data-action=follow] .megu-hotkeys-msg').textContent), words.source);
  }
  await page.evaluate(() => { document.documentElement.lang = 'zh'; });
  // The bridge took the key after all (the other program let go): the service sends the new list to every page.
  await page.evaluate(() => window.MeguHotkeys.set({}, []));
  await page.waitForFunction(() => document.querySelector('.megu-hotkeys-row[data-action=follow] .megu-hotkeys-msg').textContent === '');
  // A key held elsewhere that is not set (cleared) says nothing.
  await page.evaluate(() => window.MeguHotkeys.set({log: ''}, ['log']));
  m = await messages();
  assert.equal(m.log, '');
});

test('恢复默认 onto a key another program also holds keeps the warning instead of saying it was saved', {skip: !findBrowser()}, async t => {
  /* Codex #1922: the bridge reports the taken list only when it changes, so a "saved" line over a key that is still held never
     went away: the panel said the key works while it did nothing */
  const web = await startWeb({call() {}});
  t.after(() => new Promise(resolve => web.close(resolve)));
  const browser = await launch({viewport: {width: 1200, height: 900}});
  t.after(() => browser.close());
  const {page} = browser;
  await page.addInitScript(() => {
    window.__TAURI_INTERNALS__ = {transformCallback: () => 1, invoke: async (cmd, args) => {
      const r = args?.request || {};
      if (cmd === 'service' && r.action === 'home') return {preferences: {language: 'zh', themeMode: 'dark'}, games: []};
      if (cmd === 'service' && r.action === 'reader_bootstrap') return {engines: [], native: {}};
      return {replies: []};
    }};
  });
  await openAppPage(page, 'reader', 'http://127.0.0.1:' + web.address().port + '/reader/index.html');
  const msg = () => page.evaluate(() => document.querySelector('#hotkeys-under-test .megu-hotkeys-row[data-action=follow] .megu-hotkeys-msg').textContent);
  await page.evaluate(() => {
    const host = document.createElement('div'); host.id = 'hotkeys-under-test'; document.body.append(host);
    /* a chosen key another program holds; its default is held by another program too */
    window.MeguHotkeys.mountPanel(host, {lang: () => 'zh', load: async () => ({bindings: {follow: 'Ctrl+Alt+F'}, taken: ['follow']}),
      save: async () => ({bindings: {}, taken: ['follow']}), pause() {}});
  });
  await page.waitForFunction(() => /占用/.test(document.querySelector('#hotkeys-under-test .megu-hotkeys-row[data-action=follow] .megu-hotkeys-msg')?.textContent || ''));
  await page.evaluate(() => document.querySelector('#hotkeys-under-test [data-reset=follow]').click());
  await page.waitForFunction(() => document.querySelector('#hotkeys-under-test .megu-hotkeys-row[data-action=follow] [data-record]').textContent.trim() === 'Alt+B');
  await new Promise(r => setTimeout(r, 300));
  assert.match(await msg(), /被其他程序占用.*请换一个/, 'still held by another program after 恢复默认');
  assert.doesNotMatch(await msg(), /已保存/);
});
