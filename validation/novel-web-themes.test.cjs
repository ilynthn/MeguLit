// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 网文阅读页的阅读主题（web/novel-web-themes.js）：5 亮 5 暗，每套写明出处，正文对比度 ≥ 7、译文 ≥ 4.5；
   引用的官方色值（Pantone 年度色、Dulux Colour Awards 2025 Grand Prix 色板、Material 暗面、日本传统色）原样在主题里；
   自定义主题导出、导入、坏数据。真实页面上的切换和对比度在 novel-web-book.test.cjs 里测。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = () => import(pathToFileURL(path.join(__dirname, '..', 'web', 'novel-web-themes.js')).href);

test('10 套内置主题：5 亮 5 暗，对比度达标，三语名字和出处齐全', async () => {
  const { THEMES, contrast } = await load();
  assert.equal(THEMES.length, 10);
  assert.equal(THEMES.filter(theme => theme.dark).length, 5);
  assert.equal(new Set(THEMES.map(theme => theme.id)).size, 10);
  for (const theme of THEMES) {
    assert.ok(contrast(theme.paper, theme.ink) >= 7, `${theme.id} 正文 ${contrast(theme.paper, theme.ink).toFixed(2)}`);
    assert.ok(contrast(theme.paper, theme.tr) >= 4.5, `${theme.id} 译文 ${contrast(theme.paper, theme.tr).toFixed(2)}`);
    for (const locale of ['zh', 'en', 'ja']) {
      assert.ok(theme.name[locale], `${theme.id} ${locale} 名字`);
      assert.ok(theme.source[locale], `${theme.id} ${locale} 出处`);
    }
  }
});

test('引用的官方色值原样用在主题里', async () => {
  const { THEMES } = await load();
  const of = id => THEMES.find(theme => theme.id === id);
  assert.equal(of('cloud-dancer').paper, '#F0EEE9', 'PANTONE 11-4201 Cloud Dancer');
  assert.equal(of('cloud-dancer').accent, '#BB2649', 'PANTONE 18-1750 Viva Magenta');
  assert.equal(of('mocha-mousse').accent, '#A47864', 'PANTONE 17-1230 Mocha Mousse');
  assert.equal(of('peach-fuzz').accent, '#FFBE98', 'PANTONE 13-1023 Peach Fuzz');
  assert.equal(of('very-peri').accent, '#6667AB', 'PANTONE 17-3938 Very Peri');
  assert.deepEqual([of('delta-break').paper, of('delta-break').accent], ['#EEECE5', '#978E47'], 'Dulux Natural White / Delta Break');
  assert.equal(of('mangrove-night').ink, '#EEECE5', 'Dulux Natural White');
  assert.equal(of('material-dark').paper, '#121212', 'Material 暗面');
  assert.equal(of('sumi-ai').paper, '#27221F', '墨色');
});

test('自定义主题：导出再导入一样；坏数据不收', async () => {
  const { cleanTheme, exportTheme, importTheme, THEMES } = await load();
  const mine = cleanTheme({ ...THEMES[0], id: undefined, name: '我的纸' });
  const back = importTheme(exportTheme(mine, 'zh'));
  for (const key of ['paper', 'ink', 'tr', 'ruby', 'accent', 'texture', 'shade', 'name']) assert.equal(back[key], mine[key], key);
  assert.notEqual(back.id, mine.id, '导入的是一套新主题');
  assert.equal(importTheme('{"megulitReaderTheme":1,"paper":"red"}'), null);
  assert.equal(importTheme('not json'), null);
  assert.equal(importTheme('{"paper":"#FFFFFF"}'), null);
  assert.equal(cleanTheme({ paper: '#000000', ink: '#FFFFFF', tr: '#AAAAAA', ruby: '#999999', accent: '#FF0000' }).dark, true);
});
