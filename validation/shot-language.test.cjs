// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 店主：预览图按界面语言取。中文界面先给中文版的截图，英文界面先给英文版的，其他界面语言也先给英文版的。
   截图的语言是它所属发行版的语言（VNDB screenshots.release.languages），home-feed 带上，web/shot-language.js 一处排序。不联网。 */
const test = require('node:test'), assert = require('node:assert/strict');
const { work } = require('../services/home-feed.cjs');

const shot = (n, langs) => ({ url:`https://t.vndb.org/sf/${n}.jpg`, thumbnail:`https://t.vndb.org/st/${n}.jpg`, sexual:0, violence:0, dims:[1280, 720],
  release:{ languages:langs.map(lang => ({ lang })) } });

test('作品截图带发行版语言，按界面语言排：中文界面中文版在前，英文和日文界面英文版在前，日英双语的排在单一语言后面', async () => {
  const w = work({ id:'v4', title:'Clannad', alttitle:'クラナド', screenshots:[shot(1, ['ja']), shot(2, ['en', 'ja']), shot(3, ['zh-Hans']), shot(4, ['en']), shot(5, [])] });
  assert.deepEqual(w.shots.map(s => s.langs || []), [['ja'], ['en', 'ja'], ['zh-Hans'], ['en'], []]);
  const { shotsFor } = await import('../web/shot-language.js');
  const order = locale => shotsFor(w.shots, locale).map(s => s.url.match(/(\d)\.jpg/)[1]).join('');
  assert.equal(order('zh'), '31245', '中文界面：中文版在前，其余照原顺序');
  assert.equal(order('en'), '42135', '英文界面：只有英文的在前，日英双语的其次');
  assert.equal(order('ja'), '42135', '其他界面语言用英文版');
  assert.deepEqual(shotsFor(undefined, 'zh'), []);
});
