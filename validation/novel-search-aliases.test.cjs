// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 店主：小说和漫画搜索不认别名和简称，搜「re0」什么都找不到。要求别名、简称、罗马字和假名、繁简、错一两个字都能找到，
   re0、リゼロ、从零开始三个都找到同一部。别名只有 services/novel/title-aliases.cjs 一处负责。
   这里走文库服务的真实动作 novel_search_all，不连网：维基百科的回答是 12-19 从 zh / ja.wikipedia.org 录下来的
   （fixtures/novel-aliases/wikipedia.json），成为小说家吧的搜索接口记下收到的搜索词。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openStore } = require('../services/store.cjs');
const { createFetcher } = require('../services/novel/webnovel/fetch.cjs');
const { dispatch } = require('../services/novel/index.cjs');

const WIKI = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'novel-aliases', 'wikipedia.json'), 'utf8'));
const TITLE = 'Re：ゼロから始める異世界生活';

function fixture(t, { limited = false } = {}) {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-search-aliases-'));
  const db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const words = [], requests = [];
  /* 录下来的维基百科；没录的搜索词当作维基百科没有这个条目 */
  const wiki = url => {
    const u = new URL(url), titles = u.searchParams.get('titles');
    return WIKI[u.host + ' ' + (titles ? 'titles=' + titles : 'search=' + u.searchParams.get('gsrsearch'))] || { batchcomplete: true, query: { pages: [] } };
  };
  const transport = async url => {
    requests.push(url);
    if (limited && url.includes('.wikipedia.org/')) return { status: 429, body: 'Too many requests' };
    if (limited && url.startsWith('https://api.syosetu.com/')) {
      const query = new URL(url).searchParams.get('word');
      words.push(query);
      const row = query === 'Re:ゼロ' ? { title: TITLE, ncode: 'N1234AB', global_point: 50000 } : { title: 're0-x', ncode: 'N5555XY' };
      return { status: 200, body: JSON.stringify([{ allcount: 1 }, row]) };
    }
    if (url.includes('.wikipedia.org/')) return { status: 200, body: JSON.stringify(wiki(url)) };
    if (url.startsWith('https://api.syosetu.com/')) { words.push(new URL(url).searchParams.get('word')); return { status: 200, body: JSON.stringify([{ allcount: 0 }]) }; }
    return { status: 404, body: 'not found' };
  };
  const ctx = { db, root, runtime: null, web: { fetcher: createFetcher({ transport, sleep: async () => {} }), proxy: '' } };
  return { root, words, requests, call: (action, request = {}) => dispatch({ action, ...request }, ctx) };
}

test('搜索别名：re0、リゼロ、从零开始、罗马字、繁体、拼错都找到书架上的 Re:ゼロ；问联网来源时用日文原名', async t => {
  const { root, words, requests, call } = fixture(t);
  const file = path.join(root, TITLE + '.txt');
  fs.writeFileSync(file, '第一章\n本文です。\n');
  const { imported, failed } = await call('novel_import', { paths: [file] });
  assert.deepEqual(failed, []);
  const id = imported[0].id;
  const shelf = await call('novel_search_all', { source: 'local', query: 'ゼロから始める' });
  assert.deepEqual(shelf.items.map(item => item.id), [id], '书名本身搜得到');

  const unprimed = await call('novel_search_all', { source: 'local', query: 're0' });
  assert.deepEqual(unprimed.items.map(item => item.id), [id], '数字简称无需等待公共别名查询');
  await call('novel_search_all', { source: 'hosted:unconfigured', query: 'private-title-未公開' });
  assert.deepEqual(requests, [], 'local and private queries never invoke the public resolver');

  for (const query of ['re0', 'リゼロ', '从零开始', 'rizero', '從零開始', 'rezrro']) {
    await call('novel_search_all', { source: 'syosetu', query });
    const before = requests.length;
    const result = await call('novel_search_all', { source: 'local', query });
    assert.deepEqual(result.items.map(item => item.id), [id], `「${query}」找到 ${TITLE}`);
    assert.equal(requests.length, before, 'local reuses the public alias without making any request');
  }
  const unrelated = await call('novel_search_all', { source: 'local', query: 'ソードアート' });
  assert.deepEqual(unrelated.items, [], '对不上的不算');

  for (const query of ['re0', 'リゼロ', '从零开始']) {
    words.length = 0;
    const online = await call('novel_search_all', { source: 'syosetu', query });
    assert.equal(online.alias, 'Re:ゼロから始める異世界生活', `「${query}」写出日文原名`);
    assert.equal(words[0], 'Re:ゼロから始める異世界生活', `「${query}」用日文原名问成为小说家吧`);
  }
});

test('别名接口限流时，保留原搜索结果，并用数字读法找到原作', async t => {
  const { call, words } = fixture(t, { limited: true });
  const online = await call('novel_search_all', { source: 'syosetu', query: 're0' });
  assert.deepEqual(online.items.map(item => item.title), [TITLE, 're0-x']);
  assert.ok(words.includes('Re:ゼロ'));
  assert.ok(!online.alias, '推导出的搜索词并不是已经确认的原名');
});

test('统一库按数字简称匹配书名，零不能丢失，也不能串联多个字段', () => {
  const { matchesBookSearch, searchTerms } = require('../web/book-search.js');
  const matches = (title, query = 're0') => matchesBookSearch({ title, author: '零' }, searchTerms(query));
  for (const title of [TITLE, 'Re:Zero', 'Re：从零开始的异世界生活', 'Re:從零開始的異世界生活']) assert.ok(matches(title), title);
  assert.ok(matches('Project：ゼロ', 'ＰＲＯＪＥＣＴ０'));
  assert.ok(matches('re0-x'));
  for (const title of ['Rewrite', 're', 'Re:ゼルダ']) assert.equal(matches(title), false, title);
});
