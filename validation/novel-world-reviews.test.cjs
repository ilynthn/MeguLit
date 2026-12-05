// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { GameReviews } = require('../services/game-reviews.cjs');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');
const { isbnOf } = require('../services/novel/identity.cjs');

function fixture(t, respond) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'book-voices-'));
  const db = openStore(root);
  const id = 'novel-aaaaaaaaaaaaaaaa';
  db.prepare("INSERT INTO novels(id,title,author,source,status,added_at,original) VALUES (?,?,?,'local','active',1,?)")
    .run(id, '海辺の図書館', '山田文', JSON.stringify({ isbn: isbnOf('4062733277') }));
  const calls = [];
  const net = new GameReviews(root, async (href, options) => {
    const url = new URL(href);
    calls.push(url.href);
    assert.ok(options.signal);
    const data = respond(url, options);
    return data instanceof Response ? data : new Response(typeof data === 'string' ? data : JSON.stringify(data));
  });
  t.after(() => { net.stop(); db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  return { db, calls, id, call: (provider, action = 'novel_community_score') =>
    dispatch({ action, provider, id }, { db, root, runtime: { reviews: () => net } }) };
}

const narou = { title: '海辺の図書館', writer: '山田文', ncode: 'N1234AB', all_point: 86, all_hyoka_cnt: 10,
  global_point: 110, fav_novel_cnt: 12, impression_cnt: 3 };
const media = { id: 42, idMal: 77, format: 'NOVEL', title: { native: '海辺の図書館' }, averageScore: 82,
  stats: { scoreDistribution: [{ amount: 3 }, { amount: 7 }] },
  staff: { edges: [{ role: 'Story', node: { name: { native: '山田文' } } }] } };

test('なろう区分书签与评分，按作品页的链接取日文感想，重复打开复用缓存', async t => {
  const { call, calls } = fixture(t, url => {
    if (url.host === 'api.syosetu.com') return [{ allcount: 2 }, { ...narou, writer: '别作者' }, narou];
    if (url.host === 'ncode.syosetu.com') return '<a href="https://novelcom.syosetu.com/impression/list/ncode/123/?ref=ncodeheader">感想</a>';
    assert.equal(url.href, 'https://novelcom.syosetu.com/impression/list/ncode/123/');
    return '<div class="c-postedtext"><div class="c-postedtext__main">また読みたい</div><li class="c-postedtext__info-list-item">投稿者：読者</li></div>';
  });
  const score = await call('syosetu');
  assert.deepEqual([score.score, score.votes, score.bookmarks, score.reviewCount], [8.6, 10, 12, 3]);
  const page = await call('syosetu', 'novel_online_reviews');
  assert.equal(page.items[0].text, 'また読みたい');
  assert.equal(page.items[0].author, '読者');
  await call('syosetu', 'novel_online_reviews');
  assert.equal(calls.length, 3);
});

test('読書メーター以 ISBN 核对版次，保留登记数并排除隐藏剧透', async t => {
  const { call } = fixture(t, url => {
    if (url.pathname === '/b/4062733277') return Response.redirect('https://bookmeter.com/books/12', 302);
    if (url.pathname === '/books/12') return '<link rel="canonical" href="https://bookmeter.com/books/12"><a href="https://www.amazon.co.jp/dp/4062733277/"></a>' +
      '<h1 class="inner__title">海辺の図書館</h1><dt>登録数</dt><dd><span>75</span></dd>' +
      '<span class="supplement__value average">81</span><span class="supplement__value count">6</span>';
    assert.equal(url.pathname, '/books/12/reviews.json');
    return { resources: [{ id: 5, content: '好きな一冊', user: { name: '読者' } },
      { id: 6, content: '結末', netabare: { netabare: true } }] };
  });
  const score = await call('bookmeter');
  assert.deepEqual([score.score, score.registrations, score.reviewCount, score.votes], [81, 75, 6, undefined]);
  assert.deepEqual((await call('bookmeter', 'novel_online_reviews')).items.map(item => item.text), ['好きな一冊']);
});

test('同一笔 AniList 匹配为英文两站定位，分别展示自己的评分、人数与短评', async t => {
  const { call, calls } = fixture(t, (url, options) => {
    if (url.host === 'graphql.anilist.co') {
      const { variables } = JSON.parse(options.body);
      if (variables.id) return { data: { Media: { reviews: { nodes: [{ id: 9, summary: 'A quiet surprise.', user: { name: 'Reader' } }] } } } };
      assert.deepEqual(variables.formats, ['NOVEL']);
      return { data: { Page: { media: [media] } } };
    }
    assert.equal(url.href, 'https://myanimelist.net/manga/77/_/reviews');
    return '<span itemprop="ratingValue">8.7</span><span itemprop="ratingCount">35</span>' +
      '<div class="review-element js-review-element"><div class="username">Reader</div><div class="text">A memorable ending.</div>' +
      '<a href="https://myanimelist.net/reviews.php?id=10">Permalink</a></div>';
  });
  const [ani, mal] = await Promise.all([call('anilist'), call('myanimelist')]);
  assert.deepEqual([ani.score, ani.scale, ani.votes, mal.score, mal.scale, mal.votes], [82, 100, 10, 8.7, 10, 35]);
  assert.equal((await call('anilist', 'novel_online_reviews')).items[0].text, 'A quiet surprise.');
  assert.equal((await call('myanimelist', 'novel_online_reviews')).items[0].text, 'A memorable ending.');
  assert.equal(calls.length, 3);
});

test('同名多条、作者不符和不同 ISBN 都不展示，英文关联不访问猜测的作品页', async t => {
  const { call } = fixture(t, url => {
    if (url.host === 'api.syosetu.com') return [{ allcount: 2 }, narou, { ...narou, ncode: 'N5555AA' }];
    if (url.host === 'graphql.anilist.co') return { data: { Page: { media: [{ ...media, staff: { edges: [] } }] } } };
    assert.equal(url.host, 'bookmeter.com');
    return '<link rel="canonical" href="https://bookmeter.com/books/33"><a href="https://www.amazon.co.jp/dp/4101010013/"></a>';
  });
  for (const provider of ['syosetu', 'myanimelist', 'anilist', 'bookmeter']) assert.equal(await call(provider), null);
});
