// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 店主 12-16：服务器今日额度用完，不在窗口顶上挂一枚提示（莫名其妙），也别到处放；只在社区页、个人主页、关于页赞助区说一声，
   顺便请大家赞赏（不说「免费额度」）。查：顶栏那枚 #relay-quota-note 不再生成；只挂这三处；三种语言都有恢复时间，
   社区和个人主页带去「关于」的按钮，赞助区本身不带。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const WEB = path.join(__dirname, '..', 'web');

test('额度用完：顶栏不再挂提示，只交给社区、个人主页、关于赞助区', () => {
  const app = fs.readFileSync(path.join(WEB, 'app.js'), 'utf8');
  assert.doesNotMatch(app, /getElementById\('relay-quota-note'\)|\.id='relay-quota-note'/);
  assert.match(app, /setRelayQuotaSpent\(!!q,locale\)/);
  assert.match(app, /\[data-quota-support\][\s\S]{0,80}navigate\('about'\)/);
  const note = fs.readFileSync(path.join(WEB, 'relay-quota-note.js'), 'utf8');
  const hosts = note.match(/const HOSTS = (\[.*\]);/)[1];
  assert.deepEqual([...hosts.matchAll(/\['([^']+)'/g)].map(m => m[1]), ['.leaderboard-page', '[data-profile-page]', '.ab-support']);
});

test('额度提示：三种语言，写明几点恢复，不说免费；社区带赞赏按钮，赞助区不带', async () => {
  const { quotaNoteHTML } = await import(pathToFileURL(path.join(WEB, 'relay-quota-note.js')).href);
  for (const [locale, hour, tip] of [['zh', '8 点', '赞赏'], ['ja', '9 時', '応援'], ['en', '08:00', 'tip']]) {
    const html = quotaNoteHTML(locale);
    assert.match(html, /class="mg-quota"/, locale);
    assert.doesNotMatch(html, /免费|無料|free/i, `${locale} 不说免费额度`);
    assert.doesNotMatch(quotaNoteHTML(locale, false), /<button/, `${locale} 赞助区不再带按钮`);
    assert.ok(html.includes(hour), `${locale} 写明恢复时间`);
    assert.match(html, new RegExp(`<button type="button" data-quota-support>[^<]*${tip}`, 'i'), `${locale} 有赞赏按钮`);
  }
});
