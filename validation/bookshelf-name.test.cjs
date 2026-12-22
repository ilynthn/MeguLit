// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const web = path.join(root, 'web');

/* the text a user can see: string literals, not comments (storage keys, CSS classes and API fields keep their old words) */
function literals(source, json) {
  const out = [];
  let i = 0;
  while (i < source.length) {
    const c = source[i], d = source[i + 1];
    if (!json && c === '/' && d === '*') { const e = source.indexOf('*/', i + 2); i = e < 0 ? source.length : e + 2; continue; }
    if (!json && c === '/' && d === '/' && !/[:\w\\]/.test(source[i - 1] || '')) { const e = source.indexOf('\n', i); i = e < 0 ? source.length : e; continue; }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < source.length && source[j] !== c) { if (source[j] === '\\') j++; else if (c !== '`' && source[j] === '\n') break; j++; }
      out.push(source.slice(i + 1, j));
      i = source[j] === c ? j + 1 : j;
      continue;
    }
    i++;
  }
  return out;
}

function shownFiles() {
  const files = [];
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { if (!['vendor', 'fonts', 'data'].includes(entry.name)) walk(full); continue; }
      if (/\.(js|cjs|mjs)$/.test(entry.name)) files.push(full);
    }
  };
  for (const dir of ['web', 'core', 'services']) walk(path.join(root, dir));
  /* settings-search keeps the old words as search synonyms, so typing 游戏库 still finds the page */
  return files.filter(file => !/settings-search\.js$/.test(file)).concat(path.join(web, 'credits.json'));
}

test('顶部导航和各页文字把书籍页叫作「小说 / Novels / 小説」', async () => {
  const { messages } = await import('../web/i18n.js');
  assert.deepEqual([messages.zh.novel, messages.en.novel, messages.ja.novel], ['小说', 'Novels', '小説']);
  const { historyMessages } = await import('../web/history-i18n.js');
  assert.deepEqual(['zh', 'en', 'ja'].map(locale => historyMessages[locale]?.book), ['小说', 'Novels', '小説']);
  /* 来源「青空文库」是站名，不在改名范围 */
  for (const file of ['i18n.js', 'history-i18n.js', 'statistics-i18n.js', 'leaderboard-view.js', 'grammar.js', 'grammar-howto.js', 'app.js', 'credits.json']) {
    const text = fs.readFileSync(path.join(web, file), 'utf8').replace(/青空文库|青空文庫/g, '');
    assert(!/文库/.test(text), `${file} 里还有「文库」`);
  }
});

test('界面文字只叫「库」和「来源」：没有「游戏库」「作品库」「书架」「书源」「书本档案」，英文和日文也一样', () => {
  const old = /游戏库|作品库|书架|书源|书本档案|[Bb]ook sources?|[Gg]ame library|[Bb]ookshelf|Book profile|書籍ソース|ゲームライブラリ|本棚|本のプロフィール/;
  const left = [];
  for (const file of shownFiles()) {
    for (const literal of literals(fs.readFileSync(file, 'utf8'), file.endsWith('.json'))) {
      const text = literal.replace(/\/\*[\s\S]*?\*\//g, '');
      if (old.test(text)) left.push(`${path.relative(root, file)}: ${text.replace(/\s+/g, ' ').slice(0, 80)}`);
    }
  }
  assert.deepEqual(left, []);
  const { PAGES, navigation, WHERE } = require('../web/settings-layout.js');
  assert.deepEqual(navigation.find(group => group.ids.includes('novel-sources')).label, { zh: '库', en: 'Library', ja: 'ライブラリ' });
  assert.deepEqual(PAGES.library.name, { zh: '游戏', en: 'Games', ja: 'ゲーム' });
  assert.deepEqual(PAGES['novel-sources'].name, { zh: '来源与书库', en: 'Sources and libraries', ja: '取得元と書庫' });
  assert.deepEqual(WHERE.shelf, { zh: '小说', en: 'Novels', ja: '小説' });
});
