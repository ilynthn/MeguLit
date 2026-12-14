// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 阅读器的字体与排版：日文、中文各一套设置，自动项不改变原来的样式，损坏的存档值被清掉。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = () => import(pathToFileURL(path.join(__dirname, '..', 'web', 'novel-reader-type.js')).href);
const fakeRoot = () => {
  const style = new Map();
  return { style: { setProperty: (name, value) => style.set(name, value), removeProperty: name => style.delete(name) }, vars: style };
};
const base = type => ({ size: 19, lineHeight: 1.95, paper: 'cream', font: 'serif', type });

test('stored typography is cleaned: numbers are clamped, unknown values fall back to auto', async () => {
  const { cleanType, AUTO } = await load();
  const type = cleanType({ ja: { font: 'sys:Yu Mincho', size: 400, weight: 'bold', lh: 1.5, track: -3 }, zh: 'nope', en: {} });
  assert.deepEqual(type.ja, { font: 'sys:Yu Mincho', size: 40, weight: AUTO, lh: 1.5, track: -0.05 });
  assert.deepEqual(type.zh, { font: AUTO, size: AUTO, weight: AUTO, lh: AUTO, track: AUTO });
  assert.deepEqual(cleanType(null).ja, cleanType(undefined).zh);
});

test('a Japanese book uses the Japanese set for the text and the Chinese set for the translation; a Chinese book is the other way round', async () => {
  const { roles } = await load();
  assert.deepEqual(roles('ja'), { main: 'ja', translation: 'zh' });
  assert.deepEqual(roles('jpn'), { main: 'ja', translation: 'zh' });
  assert.deepEqual(roles('zh'), { main: 'zh', translation: 'ja' });
  assert.deepEqual(roles(''), { main: 'ja', translation: 'zh' });
});

test('everything on auto leaves the translation styling alone and keeps the old text variables', async () => {
  const { applyType, typeDefaults } = await load();
  const root = fakeRoot();
  applyType(root, base(typeDefaults()), 'ja');
  for (const name of ['--nr-tr-font', '--nr-tr-size', '--nr-tr-weight', '--nr-tr-lh', '--nr-tr-track', '--nr-track']) assert.equal(root.vars.has(name), false, name);
  assert.equal(root.vars.get('--nr-weight'), '400');
  assert.equal(root.vars.get('--nr-lh'), '1.8947', '19px × 1.95 落到 4px 网格上的 36px');
  assert.match(root.vars.get('--nr-font'), /Noto Serif SC/);
  const bold = fakeRoot();
  applyType(bold, { ...base(typeDefaults()), paper: 'bold' }, 'ja');
  assert.equal(bold.vars.get('--nr-weight'), '700');
});

test('each language writes its own variables: the Japanese set to the text, the Chinese set to the translation', async () => {
  const { applyType, typeDefaults } = await load();
  const type = typeDefaults();
  Object.assign(type.ja, { font: 'sys:Yu Mincho', weight: 500, lh: 2.2, track: 0.1 });
  Object.assign(type.zh, { font: 'meg-sans', size: 15, weight: 300, lh: 1.5, track: 0.05 });
  const root = fakeRoot();
  applyType(root, base(type), 'ja');
  assert.match(root.vars.get('--nr-font'), /Yu Mincho/);
  assert.equal(root.vars.get('--nr-weight'), '500');
  assert.equal(root.vars.get('--nr-lh'), '2.1053', '19px × 2.2 落到 4px 网格上的 40px');
  assert.equal(root.vars.get('--nr-track'), '0.1em');
  assert.match(root.vars.get('--nr-tr-font'), /MeguLit Sans/);
  assert.equal(root.vars.get('--nr-tr-size'), '15px');
  assert.equal(root.vars.get('--nr-tr-weight'), '300');
  assert.equal(root.vars.get('--nr-tr-lh'), '1.5');
  assert.equal(root.vars.get('--nr-tr-track'), '0.05em');
  /* the same settings on a Chinese book swap the roles */
  const zh = fakeRoot();
  applyType(zh, base(type), 'zh');
  assert.match(zh.vars.get('--nr-font'), /MeguLit Sans/);
  assert.match(zh.vars.get('--nr-tr-font'), /Yu Mincho/);
});

test('every language name in the font list is drawn in its own typeface', async () => {
  const { BUNDLED, stackOf } = await load();
  for (const font of BUNDLED) assert.ok(font.stack.includes(font.label.replace(/ JP$/, '')) || font.stack.includes('MeguLit'), font.id);
  assert.match(stackOf('sys:Meiryo'), /^"Meiryo"/);
  assert.equal(stackOf('nonsense'), '');
});

test('the saved-website rows keep the class their styles target, and auto leaves translation letter-spacing inherited', () => {
  const fs = require('node:fs');
  const web = name => fs.readFileSync(path.join(__dirname, '..', 'web', name), 'utf8');
  assert.match(web('novel-discover.js'), /class="nv-website-settings-row"/);
  assert.match(web('novel.css'), /\.nv-website-settings-row summary/);
  assert.match(web('novel-source-look.js'), /\.nv-website-settings-row summary/);
  assert.match(web('novel-reader-type.js'), /letter-spacing:var\(--nr-tr-track,inherit\)/);
});
