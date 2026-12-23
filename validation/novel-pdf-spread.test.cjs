// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 日文漫画默认从左往右翻，也没有双页。没选过方向的人按这本书的读法来；自己选过的不动。 */
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { pathToFileURL } = require('node:url');
const load = () => import(pathToFileURL(path.join(__dirname, '..', 'web', 'novel-pdf-settings.js')).href);
const KEY = 'megulit-pdf-reader-settings';
const store = values => { const kept = new Map(Object.entries(values)); globalThis.localStorage = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: k => kept.delete(k) }; return kept; };

test('没选过翻页方向：日文漫画从右往左，别的书从左往右', async () => {
  const { pdfSettingsState } = await load();
  store({});
  assert.equal(pdfSettingsState('a', 'page-rtl').values.mode, 'page-rtl');
  assert.equal(pdfSettingsState('b').values.mode, 'page-ltr');
});

test('已经选过方向的用户保持原样；改别的设置不会把默认方向写成他的选择', async () => {
  const { pdfSettingsState } = await load();
  store({ [KEY]: JSON.stringify({ mode: 'page-ltr', brightness: 90 }) });
  assert.equal(pdfSettingsState('a', 'page-rtl').values.mode, 'page-ltr');
  store({ [KEY]: JSON.stringify({ brightness: 90 }) });
  const comic = pdfSettingsState('a', 'page-rtl');
  comic.assign({ contrast: 110 });
  assert.equal(comic.values.mode, 'page-rtl');
  assert.equal(pdfSettingsState('b').values.mode, 'page-ltr', '普通 PDF 没被漫画的方向带走');
  comic.assign({ mode: 'double-rtl' });
  assert.equal(pdfSettingsState('b').values.mode, 'double-rtl', '自己选的才对所有书生效');
});

test('双页怎么配对：封面单独，跨页大图单独，最后落单的一页单独', async () => {
  const { pdfSpread } = await load(), none = () => false;
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(p => pdfSpread(p, 6, { cover: true, wide: none })), [[1], [2, 3], [2, 3], [4, 5], [4, 5], [6]]);
  assert.deepEqual([1, 2, 3].map(p => pdfSpread(p, 3, { cover: false, wide: none })), [[1, 2], [1, 2], [3]]);
  assert.deepEqual(pdfSpread(2, 6, { cover: true, wide: p => p === 3 }), [2]);
});
