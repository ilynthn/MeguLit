// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 online-acquire audit U3 U4 U5 U7 (a player was told to click 日文恢复 and could not find it: the same action had three
   names). One name everywhere — 换成日文 / Switch to Japanese / 日本語版へ — on the game page button, the window title, the tool and the
   launch hints; the read-only pairing import and the locale launch no longer sound like it; the Steam note shows only for Steam
   releases; the hard-coded site names are gone (the 自动获取日文数据 card lists the list entries as buttons). */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const web = f => fs.readFileSync(path.join(__dirname, '..', 'web', f), 'utf8');

test('one name for switching to Japanese, in three languages, everywhere it is offered', () => {
  for (const f of ['app.js', 'game-detail.js', 'game-language.js', 'grimoire.js', 'launch-feedback.js', 'cn-version-guide.js', 'reader/modules/gal.js', 'reader/modules/hook-panel.js', 'tools-page.js', 'tutorial-catalog.js', 'tutorial-demo.js'])
    assert.doesNotMatch(web(f), /汉化版换回日文|中国語版を日本語に戻す|translated release back to Japanese|日文原版与恢复|Switch translated release to Japanese|Japanese original & restore|翻訳版を日本語に戻す|日本語版と復元/, f);
  assert.match(web('game-detail.js'), /japanese:'换成日文'/); assert.match(web('game-detail.js'), /japanese:'Switch to Japanese'/); assert.match(web('game-detail.js'), /japanese:'日本語版へ'/);
  assert.match(web('game-language.js'), /zh:\['换成日文'/); assert.match(web('tools-page.js'), /'jp-restore':\{name:'换成日文'/); assert.match(web('tools-page.js'), /'jp-restore':\{name:'Switch to Japanese'/); assert.match(web('tools-page.js'), /'jp-restore':\{name:'日本語版へ'/);
  assert.match(web('app.js'), /title:'换成日文'/);
  assert.match(web('launch-feedback.js'), /工具 → 换成日文/);
});

test('the pairing import and the locale launch have their own names; the LE helper hint points at the current switch', () => {
  const lang = web('game-language.js');
  assert.match(lang, /original:'用日文原版的文本做对照（不改游戏）'/);
  assert.match(lang, /localeWords=\{zh:\['日文区域启动（转区）'/);
  assert.match(web('launch-feedback.js'), /在作品页的「启动选项」里关掉「日文区域启动（转区）」试试/);
  assert.doesNotMatch(web('launch-feedback.js'), /以日文系统环境启动/);
});

test('the Steam note only for Steam releases; no hard-coded site names; a release without Japanese gets the fetch card', () => {
  const app = web('app.js');
  assert.match(app, /if\(only&&keyNote\)keyNote\.hidden=!\(r\.appid\|\|r\.adapter==='language-switch'/);
  assert.doesNotMatch(app, /JP_SOURCE_SITE|https?:\/\/[^\s\x27"]+\.(?:zip|7z)\b/);
  /* 2026-12-14: a release the quick check knows nothing about is first checked folder-deep, then gets the card */
  assert.match(app, /if\(\['none','translated-only','importable'\]\.includes\(r\.state\)&&r\.reason!=='NO_JAPANESE_TEXT'\)void checkFolder\(r,expected,status\);\s*else if\(\['translated-only','importable','none'\]\.includes\(r\.state\)\)offerJapanese\(r,expected,status\);/);
  assert.match(app, /const offerJapanese=\(r,expected,status\)=>import\('\.\/japanese-fetch\.js'\)/);
});
