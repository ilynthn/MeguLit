// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 店主 12-16：服务器今日额度用完，不在窗口顶上挂一枚提示（莫名其妙）；改在社区页说一声，顺便请大家赞赏。
   查两件事：顶栏那枚 #relay-quota-note 不再生成；社区页的提示三种语言都有恢复时间和去「关于」赞助区的按钮。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const WEB = path.join(__dirname, '..', 'web');

test('额度用完：顶栏不再挂提示，交给社区页', () => {
  const app = fs.readFileSync(path.join(WEB, 'app.js'), 'utf8');
  assert.doesNotMatch(app, /relay-quota-note/);
  assert.match(app, /setRelayQuotaSpent\(!!q,locale\)/);
  assert.match(app, /\[data-quota-support\][\s\S]{0,80}navigate\('about'\)/);
});

test('社区页的额度提示：三种语言，写明几点恢复，带赞赏按钮', async () => {
  const { quotaNoteHTML } = await import(pathToFileURL(path.join(WEB, 'leaderboard-view.js')).href);
  for (const [locale, hour, tip] of [['zh', '8 点', '赞赏'], ['ja', '9 時', '応援'], ['en', '08:00', 'tip']]) {
    const html = quotaNoteHTML(locale);
    assert.match(html, /class="lb-quota"/, locale);
    assert.ok(html.includes(hour), `${locale} 写明恢复时间`);
    assert.match(html, new RegExp(`<button type="button" data-quota-support>[^<]*${tip}`, 'i'), `${locale} 有赞赏按钮`);
  }
});
