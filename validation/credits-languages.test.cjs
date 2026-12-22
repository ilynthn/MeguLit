// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 鸣谢页的英文、日文说明里夹着中文界面名（「传火碑 and the setup window」「Opened from 学习 → 五十音」「传火碑とセットアップ画面」）。
   英文说明不该有汉字和假名；日文说明不该有只在简体中文里用的字形。 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const credits = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../web/credits.json'), 'utf8'));
const notes = [];
(function walk(value) {
  if (Array.isArray(value)) return value.forEach(walk);
  if (!value || typeof value !== 'object') return;
  if (value.note && typeof value.note === 'object') notes.push({ name: value.name, ...value.note });
  Object.values(value).forEach(walk);
})(credits);

/* simplified forms whose Japanese form differs (伝 進 選 設 頁 書 網 読 詞 訳 漢 戯 庫 図 習 動 為 時 …) */
const SIMPLIFIED_ONLY = /[传进选设页书网读词译汉戏库图习动为时们这说话对发开关后单个东务级线显实从广门问间题种资码样电视观认记让应现]/;

test('鸣谢说明：英文里没有中文，日文里没有简体字形', () => {
  assert.ok(notes.length > 20, 'credits.json 读到了说明');
  assert.deepEqual(notes.filter(note => /[぀-ヿ㐀-鿿]/.test(note.en || '')).map(note => `${note.name}: ${note.en}`), [], '英文说明夹着汉字或假名');
  assert.deepEqual(notes.filter(note => SIMPLIFIED_ONLY.test(note.ja || '')).map(note => `${note.name}: ${note.ja}`), [], '日文说明里有简体中文字形');
});
