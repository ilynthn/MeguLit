// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 库主页大卡的 CG：只取 VNDB 上色情、暴力评级都是 0 的横图；找到的存本机不再联网，没找到的一周后再问。网络由测试代答。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolve } = require('../services/work-cg.cjs');

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
function fetcher(shots) {
  const seen = [];
  const fn = async (url, init) => {
    seen.push(init?.method === 'POST' ? ['vndb', JSON.parse(init.body).filters] : ['image', url]);
    if (init?.method === 'POST') return { ok: true, json: async () => ({ results: [{ screenshots: shots }] }) };
    return { ok: true, body: (async function* () { yield JPEG; })() };
  };
  fn.seen = seen;
  return fn;
}

test('只取色情、暴力都是 0 的横图；存下来以后不再联网', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-work-cg-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const fetch = fetcher([
    { url: 'https://t.vndb.org/sf/01/1.jpg', sexual: 1, violence: 0, dims: [1280, 720] },
    { url: 'https://t.vndb.org/sf/02/2.jpg', sexual: 0, violence: 2, dims: [1280, 720] },
    { url: 'https://t.vndb.org/sf/03/3.jpg', sexual: 0, violence: 0, dims: [600, 800] },
    { url: 'https://t.vndb.org/sf/04/4.jpg', sexual: 0, violence: 0, dims: [1280, 720] }
  ]);
  const art = await resolve(root, 'v100', { fetch });
  assert.deepEqual(art, { source: 'vndb', mime: 'image/jpeg', data: JPEG.toString('base64') });
  assert.deepEqual(fetch.seen, [['vndb', ['id', '=', 'v100']], ['image', 'https://t.vndb.org/sf/04/4.jpg']], '只发作品号；色情或暴力不是 0、竖图都跳过');
  const again = fetcher([]);
  assert.deepEqual(await resolve(root, 'v100', { fetch: again }), art);
  assert.deepEqual(again.seen, [], '第二次直接用本机存的');
});

test('没有合格截图：返回空（库主页用清晰封面），一周内不再问', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-work-cg-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const now = Date.UTC(2026, 11, 17);
  const first = fetcher([{ url: 'https://t.vndb.org/sf/01/1.jpg', sexual: 2, violence: 0, dims: [1280, 720] }]);
  assert.equal(await resolve(root, 'v200', { fetch: first, now }), null);
  const soon = fetcher([]);
  assert.equal(await resolve(root, 'v200', { fetch: soon, now: now + 3 * 86400000 }), null);
  assert.deepEqual(soon.seen, [], '三天后不再问');
  const later = fetcher([{ url: 'https://t.vndb.org/sf/05/5.jpg', sexual: 0, violence: 0, dims: [1280, 720] }]);
  assert.equal((await resolve(root, 'v200', { fetch: later, now: now + 8 * 86400000 }))?.mime, 'image/jpeg', '一周后再问，有了就用');
  assert.equal(await resolve(root, '../x', { fetch: later }), null, '不是作品号的不查');
});
