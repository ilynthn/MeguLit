// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24: RPG Maker MV ships an NW.js that opens no debugging port, so no line of such a game was read (core/nw-link.cjs). */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), vm = require('node:vm');
const Launch = require('../core/text-paths-launch.cjs'), L = require('../core/nw-link.cjs');
const until = async check => { for (let i = 0; i < 200 && !check(); i++) await new Promise(r => setTimeout(r, 10)); assert.ok(check(), 'in time: ' + check); };

function game(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nw-link-')), dir = path.join(root, 'game'), exe = path.join(dir, 'Game.exe');
  for (const [name, body] of Object.entries({ 'Game.exe': 'MZ', 'icudtl.dat': '', 'nw.dll': 'no server here', ...files })) { const f = path.join(dir, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); }
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { root, dir, exe, shadowRoot: path.join(root, 'shadow') };
}
const MV = { 'package.json': '﻿{"name":"","main":"www/index.html","window":{"width":816}}', 'www/index.html': '<html>', 'www/js/rpg_core.js': '' };
const tree = dir => fs.readdirSync(dir, { recursive: true }).map(String).sort().map(n => [n, fs.statSync(path.join(dir, n)).isFile() ? fs.readFileSync(path.join(dir, n), 'utf8') : '']);
const start = g => Launch.prepare({ root: g.root, exe: g.exe, enabled: true, shadowRoot: g.shadowRoot });

test('the game runs from a shadow folder: its own folder is unchanged and its saves still land there', async t => {
  const g = game(t, MV), before = tree(g.dir), p = await start(g); t.after(() => p.session.stop().catch(() => {}));
  assert.equal(path.basename(p.exe), 'Game.exe'); assert.notEqual(path.dirname(p.exe), g.dir);
  assert.deepEqual(tree(g.dir), before);
  const pkg = JSON.parse(fs.readFileSync(path.join(p.cwd, 'package.json'), 'utf8'));
  assert.deepEqual(pkg, { name: '', main: 'www/index.html', window: { width: 816 }, inject_js_start: L.SCRIPT });
  fs.mkdirSync(path.join(p.cwd, 'www', 'save')); fs.writeFileSync(path.join(p.cwd, 'www', 'save', 'file1.rpgsave'), 'save');
  assert.equal(fs.readFileSync(path.join(g.dir, 'www', 'save', 'file1.rpgsave'), 'utf8'), 'save');
  /* what the game writes beside the program outlives the next start; a file gone from the game does not */
  fs.writeFileSync(path.join(p.cwd, 'user.cfg'), 'mine'); fs.unlinkSync(path.join(g.dir, 'icudtl.dat')); fs.writeFileSync(path.join(g.dir, 'package.nw'), '');
  fs.writeFileSync(path.join(g.dir, 'icudtl.dat'), 'new');
  const again = await start(g); t.after(() => again.session.stop().catch(() => {}));
  assert.equal(again.cwd, p.cwd); assert.equal(fs.readFileSync(path.join(p.cwd, 'user.cfg'), 'utf8'), 'mine'); assert.equal(fs.readFileSync(path.join(p.cwd, 'icudtl.dat'), 'utf8'), 'new');
});

test('a runtime with a debugging port, a page whose saves would not reach the game, and a package that injects by itself start as before', async t => {
  for (const files of [{ ...MV, 'nw.dll': 'x'.repeat(9e6) + 'DevTools listening on ' }, { ...MV, 'package.json': '{"main":"index.html"}' }, { ...MV, 'package.json': '{"main":"www/index.html","inject_js_start":"own.js"}' }]) {
    const g = game(t, files), p = await start(g); await p.session.stop().catch(() => {});
    assert.equal(p.exe, g.exe); assert.ok(p.args.some(a => a.startsWith('--remote-debugging-port=')));
  }
});

test('the page reports through the link, a stranger does not get in, and the game draws its text again when MeguLit goes', async t => {
  const g = game(t, MV), p = await start(g), chars = [], sockets = [];
  t.after(() => p.session.stop().catch(() => {}));
  p.session.onChars = line => chars.push(line);
  const page = script => {
    const calls = [], w = { location: { href: 'chrome-extension://odlameecjipmbmbejkplpemijjgpljce/www/index.html' }, addEventListener() {}, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, JSON, String,
      require: name => { const net = require(name); return { connect: (...a) => { const s = net.connect(...a); sockets.push(s); return s; } }; },
      __megulitText: { want: v => calls.push(['want', v]), hide: v => calls.push(['hide', v]), config() {} }, __megulitRpgm: { hide() {}, want() {}, config: c => calls.push(['config', c.roles]) } };
    w.window = w.top = w; vm.createContext(w); w.eval = code => vm.runInContext(code, w); vm.runInContext(script, w); return { w, calls };
  };
  const script = fs.readFileSync(path.join(p.cwd, L.SCRIPT), 'utf8');
  page(script.replace(/"[0-9a-f]{32}"/, '"' + '0'.repeat(32) + '"'));
  const real = page(script);
  assert.equal(await p.connect(), true);
  assert.equal(p.session.pages.size, 1);
  await p.session.hide(true); await until(() => real.calls.some(c => c[0] === 'hide' && c[1] === true));
  real.w.__megulitReport(JSON.stringify({ engine: 'rpgm', line: 1, done: true, hidden: 1, sw: 816, sh: 624, text: '王', rects: [[10, 20, 28, 28]] }));
  await until(() => chars.some(line => line.includes('王')));
  real.calls.length = 0; for (const c of p.session.connections) c.close(); /* MeguLit killed: only the connection ends */
  await until(() => real.calls.some(c => c[0] === 'hide' && c[1] === false) && real.calls.some(c => c[0] === 'config' && c[1] === false));
});
