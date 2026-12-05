// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
/* Japanese line font: when the game names no font of its own the reader drew MS Gothic, which comes from the bitmap strikes inside
   the font at 22 px and under (owner, 2026-12-03, ひぐらしのなく頃に奉 綿流し編: a shrunk line read as another, monospaced font). The
   default is the Noto Sans JP that ships with MeguLit (web/fonts, SIL OFL 1.1), loaded from the bundled file whether or not the PC
   has it installed. Users still on the old default move to it once; MS Gothic picked by hand (japaneseFontSource 'user') and
   every other font stay.
   The translation's default, Noto Sans SC, ships the same way (it used to need a system install and fell back to Microsoft YaHei). */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { setTimeout: sleep } = require('node:timers/promises');

const ROOT = path.join(__dirname, '..');
const web = path.join(ROOT, 'web');
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));

function tempRoot(name) {
 return fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-' + name + '-'));
}
function remove(dir) {
 try { fs.rmSync(dir, {recursive:true, force:true, maxRetries:10, retryDelay:150}); }
 catch (error) { if (!['EBUSY','EPERM','ENOTEMPTY'].includes(error?.code)) throw error; }
}

const FLAG = 'japanese-font-noto-v1';

test('the Japanese line defaults to Noto Sans JP for a new user (shared settings and the reader copy)', () => {
 for (const file of ['../core/game-style.js', '../web/reader/modules/game-style.js']) {
  const gs = require(file);
  assert.equal(gs.defaults.japaneseFont, 'notoSansJP', file);
  assert.equal(gs.clean({}).japaneseFont, 'notoSansJP', file + ': nothing saved yet');
  assert.equal(gs.clean({japaneseFont:'no-such-font'}).japaneseFont, 'notoSansJP', file + ': an unknown value falls back to the default');
  assert.match(gs.japaneseFonts[gs.defaults.japaneseFont], /^"Noto Sans JP",/, file + ': the family the reader paints the line with');
  assert.deepEqual(gs.fontOptions.japaneseFont[0], ['notoSansJP', 'Noto Sans JP', 'sans', 'bundled'], file);
  assert.equal(gs.fontOptions.japaneseFont.filter(([id]) => id === 'notoSansJP').length, 1, file + ': listed once');
  assert.equal(gs.fontOptions.rubyFont.filter(([id]) => id === 'notoSansJP').length, 1, file + ': once in the furigana list too');
  /* fonts picked by hand are still accepted, MS Gothic among them */
  for (const id of ['originalGothic', 'originalMincho', 'yuGothic']) assert.equal(gs.clean({japaneseFont:id}).japaneseFont, id, file);
  assert.match(gs.japaneseFonts.originalGothic, /^"MS Gothic",/, file);
  /* the translation: Noto Sans SC is the default, listed first and bundled */
  assert.equal(gs.clean({}).chineseFont, 'notoSansSC', file);
  assert.match(gs.chineseFonts.notoSansSC, /^"Noto Sans SC",/, file);
  assert.deepEqual(gs.fontOptions.chineseFont[0], ['notoSansSC', 'Noto Sans SC', 'sans', 'bundled'], file);
  assert.equal(gs.fontOptions.chineseFont.filter(([id]) => id === 'notoSansSC').length, 1, file + ': listed once');
  assert.equal(gs.clean({chineseFont:'yahei'}).chineseFont, 'yahei', file + ': a font picked by hand is still accepted');
 }
 const {fields} = require('../services/settings-schema.cjs');
 const field = fields.find(f => f.scope === 'text' && f.key === 'japaneseFont');
 const noto = field.options.find(o => o.value === 'notoSansJP');
 assert.match(JSON.stringify(noto), /自带/);
 assert.match(JSON.stringify(noto), /bundled/);
 assert.match(JSON.stringify(noto), /同梱/);
 assert.equal(field.options[0].value, 'notoSansJP', 'first in the home list too');
 assert.ok(field.options.some(o => o.value === 'originalGothic'));
 const zh = fields.find(f => f.scope === 'text' && f.key === 'chineseFont'), sc = zh.options.find(o => o.value === 'notoSansSC');
 assert.match(JSON.stringify(sc), /自带/);
 assert.match(JSON.stringify(sc), /bundled/);
 assert.match(JSON.stringify(sc), /同梱/);
 assert.equal(zh.options[0].value, 'notoSansSC');
});

test('users still on the old default (MS Gothic) move to Noto Sans JP once; fonts picked by hand stay', () => {
 const {openStore} = require('../services/store.cjs');
 const {Settings} = require('../services/settings.cjs');
 const dir = tempRoot('jp-font'), cfg = path.join(dir, 'data', 'config');
 fs.mkdirSync(cfg, {recursive:true});
 /* an existing install: the earlier one-time moves (font-follow-game-v1 cleared every hand-picked font once) have run, this one has not */
 {const db = openStore(dir); db.prepare('DELETE FROM meta WHERE key=?').run(FLAG); db.close();}
 const write = (name, value) => fs.writeFileSync(path.join(cfg, name), JSON.stringify(value));
 const read = name => JSON.parse(fs.readFileSync(path.join(cfg, name), 'utf8'));
 write('gal-preferences.json', {japaneseFont:'originalGothic', japaneseFontSource:'game', chineseFont:'simhei', japaneseSize:40});
 write('text-defaults.json', {japaneseFont:'originalGothic', textColor:'#ffeedd'});
 write('game-style-profiles.json', {version:3, entries:{
  old: {name:'old', prefs:{japaneseFont:'originalGothic', japaneseFontSource:'game', japaneseSize:38},
   history:[{savedAt:1, prefs:{japaneseFont:'originalGothic'}}, {savedAt:2, prefs:{japaneseFont:'originalGothic', japaneseFontSource:'user'}}]},
  picked: {name:'picked', prefs:{japaneseFont:'originalGothic', japaneseFontSource:'user'}},
  mincho: {name:'mincho', prefs:{japaneseFont:'originalMincho', japaneseFontSource:'game'}},
  engine: {name:'engine', prefs:{japaneseFont:'engine:ＭＳ ゴシック', japaneseFontSource:'game'}},
  game: {name:'game', prefs:{japaneseFont:'game:0123456789', japaneseFontSource:'game'}},
  yu: {name:'yu', prefs:{japaneseFont:'yuGothic', japaneseFontSource:'user'}},
  unset: {name:'unset', prefs:{japaneseSize:30}},
 }});
 try {
  openStore(dir).close();
  const g = read('gal-preferences.json'), p = read('game-style-profiles.json').entries, preset = read('text-defaults.json');
  assert.equal(g.japaneseFont, 'notoSansJP');
  assert.equal(g.japaneseFontSource, 'game', 'still following the game');
  assert.equal(g.chineseFont, 'simhei', 'other settings untouched');
  assert.equal(g.japaneseSize, 40);
  assert.equal(preset.japaneseFont, 'notoSansJP');
  assert.equal(preset.textColor, '#ffeedd');
  assert.equal(p.old.prefs.japaneseFont, 'notoSansJP');
  assert.equal(p.old.prefs.japaneseSize, 38);
  assert.equal(p.old.history[0].prefs.japaneseFont, 'notoSansJP');
  assert.equal(p.old.history[1].prefs.japaneseFont, 'originalGothic', 'MS Gothic picked by hand in the history stays');
  assert.deepEqual(p.picked.prefs, {japaneseFont:'originalGothic', japaneseFontSource:'user'}, 'MS Gothic picked by hand stays');
  assert.equal(p.mincho.prefs.japaneseFont, 'originalMincho');
  assert.equal(p.engine.prefs.japaneseFont, 'engine:ＭＳ ゴシック', 'a face the game reported stays');
  assert.equal(p.game.prefs.japaneseFont, 'game:0123456789');
  assert.equal(p.yu.prefs.japaneseFont, 'yuGothic');
  assert.equal(p.unset.prefs.japaneseFont, undefined, 'nothing saved: the default already applies');
  assert.equal(new Settings(dir).read('text').japaneseFont, 'notoSansJP', 'what the home text settings show afterwards');

  /* MS Gothic chosen after the migration, with or without the mark: the next start keeps it */
  write('gal-preferences.json', {japaneseFont:'originalGothic', japaneseFontSource:'game'});
  write('text-defaults.json', {japaneseFont:'originalGothic'});
  openStore(dir).close();
  assert.equal(read('gal-preferences.json').japaneseFont, 'originalGothic');
  assert.equal(read('text-defaults.json').japaneseFont, 'originalGothic');
 } finally {
  remove(dir);
 }
});

test('a settings file that cannot be replaced keeps its content and the move is tried again at the next start', t => {
 const {openStore} = require('../services/store.cjs');
 const dir = tempRoot('jp-font-locked'), cfg = path.join(dir, 'data', 'config');
 fs.mkdirSync(cfg, {recursive:true});
 {const db = openStore(dir); db.prepare('DELETE FROM meta WHERE key=?').run(FLAG); db.close();}
 const file = path.join(cfg, 'gal-preferences.json'), saved = JSON.stringify({japaneseFont:'originalGothic', japaneseFontSource:'game', japaneseSize:40});
 fs.writeFileSync(file, saved);
 const rename = fs.renameSync, warn = console.warn;
 try {
  console.warn = () => {};
  fs.renameSync = (from, to) => { if (to === file) throw Object.assign(new Error('locked'), {code:'EBUSY'}); return rename(from, to); };
  let db = openStore(dir);
  assert.equal(fs.readFileSync(file, 'utf8'), saved, 'the original file is untouched');
  assert.equal(db.prepare('SELECT value FROM meta WHERE key=?').get(FLAG), undefined, 'not marked as done');
  db.close();
  assert.deepEqual(fs.readdirSync(cfg).filter(n => /.tmp$/.test(n)), [], 'no temporary file left behind');
  fs.renameSync = rename;
  db = openStore(dir);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).japaneseFont, 'notoSansJP', 'moved at the next start');
  assert.ok(db.prepare('SELECT value FROM meta WHERE key=?').get(FLAG));
  db.close();
 } finally {
  fs.renameSync = rename; console.warn = warn;
  remove(dir);
 }
});

test('the reader draws the Japanese line with the bundled Noto Sans JP by default and lists it as bundled', {skip:!hasEdge && 'Edge not installed', timeout:120000}, async () => {
 const {startEdge} = require('./library-views-perf.cjs');
 const types = {'.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'text/javascript', '.svg':'image/svg+xml', '.webp':'image/webp', '.woff2':'font/woff2'};
 const temp = tempRoot('jp-font-edge');
 const served = [];
 const stub = `<script>(${function () {
  localStorage.clear();
  window.__TAURI_INTERNALS__ = {transformCallback: () => 1, invoke: async (cmd, args) => {
   if (cmd !== 'service') return null;
   const {action} = args.request;
   if (action === 'home') return {preferences:{language:'zh', themeMode:'dark'}, games:[]};
   if (action === 'ui_state') return {};
   if (action === 'reader_bootstrap') return {engines:[], native:{}};
   if (action === 'reader_message') return {replies:[]};
   return {};
  }};
 }.toString()})();</script>`;
 const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const file = path.join(web, rel);
  served.push(rel);
  if (!file.startsWith(web + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end(); return; }
  const content = fs.readFileSync(file);
  res.writeHead(200, {'content-type':types[path.extname(file)] || 'application/octet-stream'});
  res.end(rel === '/reader/index.html' ? String(content).replace('<head>', '<head>' + stub) : content);
 });
 let cdp;
 const waitFor = async (condition, timeout = 20000) => {
  const deadline = performance.now() + timeout;
  do { if (await cdp.evaluate(condition).catch(() => false)) return; await sleep(50); } while (performance.now() < deadline);
  assert.fail(condition + ' did not become true');
 };
 try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  cdp = await startEdge(path.join(temp, 'edge'));
  await cdp.send('Emulation.setDeviceMetricsOverride', {width:1280, height:720, deviceScaleFactor:1, mobile:false});
  const url = `http://127.0.0.1:${server.address().port}/reader/index.html`;
  await openAppPage(cdp, 'reader', url);

  /* a bound game that names no font of its own: the Japanese line is drawn with the default */
  const firstGlyphHeight = await cdp.evaluate(`(() => {
   const b = window.__megulitChinese; window.__megulitMode.set('translation'); b.galStatus({bound:true, interfaceMode:'translation'});
   b.galLayout({clientX:0, clientY:0, clientWidth:1280, clientHeight:720, readerX:100, readerY:500, readerWidth:1080, readerHeight:160, surfaceWidth:1280, surfaceHeight:720});
   b.restoreGalSettings(${JSON.stringify(require('../core/game-style.js').clean({japaneseSize:20}))});
   const win = document.createElement('div'); win.className = 'sentence-window megulit-hook-reader';
   win.innerHTML = '<div class="sentence-text">' + [...'土曜の晩はたっぷり夜更かしをして、日曜は'].map(c => '<span class="char-token">' + c + '</span>').join('') + '</div><div class="megulit-cn-row"><span class="megulit-cn-output" data-state="ready">星期六晚上悠闲地熬了整晚，星期日</span></div>';
   document.body.append(win);
   // The token's layout height is independent of the window's entrance transform.
   return win.querySelector('.char-token').offsetHeight;
  })()`);
  const font = await cdp.evaluate(`(async () => {
   const family = getComputedStyle(document.documentElement).getPropertyValue('--megulit-gal-jp-font').trim();
   const token = document.querySelector('.sentence-window.megulit-hook-reader .char-token');
   const faces = await document.fonts.load('20px ' + family, '土曜の晩はたっぷり夜更かし、。');
   return {family, drawn: getComputedStyle(token).fontFamily, loaded: faces.map(f => f.family + ':' + f.status), check: document.fonts.check('20px ' + family, '土曜の晩はたっぷり夜更かし、。'), glyphHeight:token.offsetHeight};
  })()`);
  assert.match(font.family, /^"Noto Sans JP"/, 'the default family of the Japanese line: ' + font.family);
  assert.match(font.drawn, /^"Noto Sans JP"/, 'the family a Japanese character on the page is drawn with: ' + font.drawn);
  assert.doesNotMatch(font.drawn, /MS Gothic/);
  assert.ok(font.loaded.includes('Noto Sans JP:loaded'), JSON.stringify(font));
  assert.ok(firstGlyphHeight > 0, 'the first Japanese glyph is laid out');
  assert.equal(firstGlyphHeight, font.glyphHeight, 'the first Japanese glyph has its final font metrics as soon as it is drawn');
  assert.equal(font.check, true);
  assert.ok(served.includes('/fonts/NotoSansJP.woff2'), 'the face came from the bundled web/fonts/NotoSansJP.woff2, not a system install');

  /* the translation under it: the bundled Noto Sans SC */
  const zh = await cdp.evaluate(`(async () => {
   const family = getComputedStyle(document.documentElement).getPropertyValue('--megulit-gal-cn-font').trim();
   const faces = await document.fonts.load('20px ' + family, '星期六晚上悠闲地熬了整晚，。');
   return {family, drawn: getComputedStyle(document.querySelector('.sentence-window.megulit-hook-reader .megulit-cn-output')).fontFamily, loaded: faces.map(f => f.family + ':' + f.status)};
  })()`);
  assert.match(zh.family, /^"Noto Sans SC"/, 'the default family of the translation: ' + zh.family);
  assert.match(zh.drawn, /^"Noto Sans SC"/, 'the family the translation on the page is drawn with: ' + zh.drawn);
  assert.ok(zh.loaded.includes('Noto Sans SC:loaded'), JSON.stringify(zh));
  assert.ok(served.includes('/fonts/NotoSansSC.woff2'), 'the face came from the bundled web/fonts/NotoSansSC.woff2, not a system install');

  /* a font picked by hand (Alt+T writes japaneseFontSource 'user') is what the line is drawn with */
  await cdp.evaluate(`window.__megulitChinese.restoreGalSettings(${JSON.stringify(require('../core/game-style.js').clean({japaneseSize:20, japaneseFont:'originalGothic', japaneseFontSource:'user'}))})`);
  const picked = await cdp.evaluate(`getComputedStyle(document.querySelector('.sentence-window.megulit-hook-reader .char-token')).fontFamily`);
  assert.match(picked, /^"MS Gothic"/, 'MS Gothic picked by hand stays: ' + picked);
  await cdp.evaluate(`window.__megulitChinese.restoreGalSettings(${JSON.stringify(require('../core/game-style.js').clean({japaneseSize:20}))})`);

  /* Alt+T → 文字 → 日文字体 */
  const key = {code:'KeyT', key:'t', modifiers:1, windowsVirtualKeyCode:84};
  await cdp.send('Input.dispatchKeyEvent', {type:'rawKeyDown', ...key});
  await cdp.send('Input.dispatchKeyEvent', {type:'keyUp', ...key});
  await waitFor(`!!document.querySelector('.megulit-cn-dialog select[name=galJapaneseFont] option[value=notoSansJP]')`);
  const list = await cdp.evaluate(`(() => {
   const select = document.querySelector('.megulit-cn-dialog select[name=galJapaneseFont]');
   const option = select.querySelector('option[value=notoSansJP]'), own = [...select.options].filter(o => !/^@|^game:|^engine:/.test(o.value));
   const sc = document.querySelector('.megulit-cn-dialog select[name=galChineseFont] option[value=notoSansSC]');
   return {firstOwn: own[0]?.value, name: option.dataset.fontName, note: option.dataset.fontNote, gothic: !!select.querySelector('option[value=originalGothic]'), scNote: sc?.dataset.fontNote || '', scSelected: sc?.selected === true};
  })()`);
  assert.equal(list.firstOwn, 'notoSansJP', 'first of the built-in fonts');
  assert.equal(list.name, 'Noto Sans JP');
  assert.match(list.note, /自带/, 'marked as bundled: ' + list.note);
  assert.doesNotMatch(list.note, /系统字体|需本机安装/);
  assert.equal(list.gothic, true, 'MS Gothic is still a choice');
  /* Alt+T → 文字 → 译文字体 */
  assert.equal(list.scSelected, true, 'Noto Sans SC is the selected translation font');
  assert.match(list.scNote, /自带/, 'marked as bundled: ' + list.scNote);
  assert.doesNotMatch(list.scNote, /系统字体|需本机安装/);
 } finally {
  await cdp?.stop();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  remove(temp);
 }
});
