// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 (an RPG Maker MV game on 32-bit NW.js, never calibrated): the library starts 32-bit games in the Japanese system
   environment, and that start never prepared the page's reading path, so the game's lines were on screen and MeguLit read none.
   Bridge.launch with its real flow; only OS and game side effects are replaced (as validation/emulator-games.test.cjs). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const x86 = () => { const b = Buffer.alloc(0x100); b.write('MZ', 0); b.writeUInt32LE(0x80, 60); b.write('PE\0\0', 0x80, 'binary'); b.writeUInt16LE(0x14c, 0x84); return b; };

async function launch(t, files, { direct = [], debugServer = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'web-locale-')), dir = path.join(root, 'game'), exe = path.join(dir, 'Game.exe');
  fs.mkdirSync(path.join(root, 'logs')); fs.mkdirSync(dir); fs.writeFileSync(exe, x86());
  for (const name of files) { fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); fs.writeFileSync(path.join(dir, name), name === 'nw.dll' && debugServer ? 'DevTools listening on ' : name === 'package.json' ? '{"name":"","main":"www/index.html"}' : '{}'); }
  const saved = process.env.MEGULIT_ROOT; process.env.MEGULIT_ROOT = root;
  t.after(() => { if (saved === undefined) delete process.env.MEGULIT_ROOT; else process.env.MEGULIT_ROOT = saved; fs.rmSync(root, { recursive: true, force: true }); });
  const starts = [], programs = [], file = path.join(__dirname, '../services/bridge.cjs'), req = require('node:module').createRequire(file), mod = { exports: {} };
  const page = { attached: null, tracked: null };
  const session = { stopped: false, async stop() { this.stopped = true; }, exited() {} };
  const Paths = require('../core/text-paths-launch.cjs');
  /* the real decision which path the game takes; the debugging port itself is never opened */
  const prepare = async options => { const p = await Paths.prepare({ ...options, shadowRoot: path.join(root, 'shadow') }); if (!p) return null; await p.session.stop().catch(() => {}); return { ...p, session, connect: async () => true }; };
  const modules = {
    './relay-gate.cjs': { install() {} }, './import-source.cjs': { backfill() {}, targetOf: () => '' }, './background-games.cjs': { foreground: async () => {}, unmute: async () => {} },
    '../core/steam-owned.cjs': { launchAppid: () => null, installPrograms: () => [] }, './patch-swap.cjs': { replacedProgram: () => false }, './game-language.cjs': { originalExecutable: () => ({ blocked: false }) },
    '../core/drm-wrap.cjs': { plan: () => null }, './shared-adaptation.cjs': { importFor() {} }, './japanese-restore-options.cjs': { forExecutable: () => ({}) },
    '../core/japanese-restore.cjs': { repairNameColumns: () => ({}), repairShared: () => ({}), _internal: { yurisPlan: () => null } }, './japanese-auto-run.cjs': { beforeLaunch() {} },
    '../core/directplay.cjs': { prepare: () => ({ copied: [], declined: [], missing: [] }) }, '../core/windows-features.cjs': { prepareDotnet: () => [], watch: () => ({ stop() {}, found: [] }) },
    '../core/japanese-auto.cjs': { launchResult() {} }, './adapt-components.cjs': { start: () => null, bindAlias() {} }, '../core/glyph-dots.cjs': { wanted: () => false, earlyStart: () => null },
    '../core/launcher-imports.cjs': { missing: () => [] },
    '../core/text-paths-launch.cjs': { prepare, steamDirect: () => null, fontDot: () => null, attach: (p, hook) => { page.attached = [p.path, hook.name]; } },
    './game-process.cjs': { gameProcess: async () => 'absent', gameProcesses: async () => [{ pid: process.pid, visible: true }] },
    './game-readiness.cjs': {
      startProcess: async (file, args) => { programs.push(file); starts.push({ how: 'plain', args }); return { pid: process.pid, exit: null }; },
      waitForVisibleGame: async query => { const next = direct.shift(); if (next) throw next; return (await query())[0]; } },
  };
  new Function('require', 'module', 'exports', '__dirname', '__filename', fs.readFileSync(file, 'utf8'))(name => name in modules ? modules[name] : req(name), mod, mod.exports, path.dirname(file), file);
  const row = { id: 'g1', title: 'Story', executable: exe, original: JSON.stringify({ library: { engine: '', localeMode: direct.length ? 'off' : 'japanese' } }) };
  const locale = { async ensure() {}, async launch(program, options = {}) { programs.push(program); starts.push({ how: 'locale', args: options.args || [] }); return { gamePid: process.pid }; } };
  const runtime = { prepareGame() {}, bindLaunched() {}, library: () => ({ locale }), reader: { gal: { hooks: { name: 'reader' } } }, trackTextPath: p => { page.tracked = p.path; } };
  const result = await mod.exports.launch({ prepare: () => ({ get: () => row, run() {} }) }, row.id, runtime);
  t.after(() => { session.stopped = true; });
  return { result, starts, page, dir, programs };
}
const PORT = /^--remote-debugging-port=\d+$/;
const NW = ['nw.dll', 'icudtl.dat', 'package.json', 'www/js/rpg_core.js', 'www/js/rpg_windows.js', 'www/data/System.json'];

test('a 32-bit NW.js game started in the Japanese environment gets its page read', async t => {
  const { result, starts, page } = await launch(t, NW);
  assert.equal(result.action, 'launched');
  assert.deepEqual(starts.map(s => s.how), ['locale']);
  assert.ok(starts[0].args.some(a => PORT.test(a)), 'the page can be reached: ' + JSON.stringify(starts[0].args));
  assert.deepEqual(page, { attached: ['web', 'reader'], tracked: 'web' });
});

test('when the plain start ends at once and the Japanese environment is tried, the page is still read', async t => {
  const { starts, page } = await launch(t, NW, { direct: [Object.assign(Error('GAME_PROCESS_EXITED'), { exitedAt: Date.now() })] });
  assert.deepEqual(starts.map(s => [s.how, s.args.some(a => PORT.test(a))]), [['plain', true], ['locale', true]]);
  assert.deepEqual(page.attached, ['web', 'reader']);
});

test('a game that is no web page is started in the Japanese environment as before, with nothing added', async t => {
  const { starts, page } = await launch(t, ['data.xp3']);
  assert.deepEqual(starts, [{ how: 'locale', args: [] }]);
  assert.deepEqual(page, { attached: null, tracked: null });
});

/* 2026-12-24: the NW.js of RPG Maker MV opens no debugging port */
test('a web game whose runtime opens no debugging port gets its page read, from a folder beside the game\'s own', async t => {
  const { result, starts, page, dir, programs } = await launch(t, NW, { debugServer: false });
  assert.equal(result.action, 'launched');
  assert.deepEqual(starts, [{ how: 'locale', args: [] }]);
  const run = path.dirname(programs[0]);
  assert.notEqual(run, dir);
  assert.equal(JSON.parse(fs.readFileSync(path.join(run, 'package.json'), 'utf8')).inject_js_start, 'megulit-link.js');
  assert.deepEqual(page, { attached: ['web', 'reader'], tracked: 'web' });
});
