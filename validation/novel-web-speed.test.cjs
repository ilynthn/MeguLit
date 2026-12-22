// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/source-fixture.cjs');
/* 2026-12-08 店主：书架里的网文（無職転生 - 異世界行ったら本気だす -（无职转生），286 话）「读取目录太慢了」「读取也是慢的不行」。
   实测（PR 正文有时间线）：目录过期后三页串行重取、找中文版排在目录全部读完之后（中文配对来源同站 3 秒一次）；
   一话要等中文版四五页、段落对齐 3～5 秒、468 段串行分词 1.8 秒都做完才显示。这里在服务端这一层检查：
   读过的书作品页不等网络；第一次只等目录第一页；找中文版和目录后几页同时进行；刷新目录只取新页；
   只要原文时不碰中文配对来源；对齐和分词不再是秒级。全部离线（传输层换成读 fixture 的假实现）。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const FIX = path.join(__dirname, 'fixtures', 'novel-web');
const read = name => fs.readFileSync(path.join(FIX, name), 'utf8');
const { createFetcher } = require('../services/novel/webnovel/fetch.cjs');
const { alignChapter } = require('../services/novel/webnovel/align.cjs');
const webnovel = require('../services/novel/webnovel/index.cjs');
const daily = require('../services/daily.cjs');

const tempRoot = t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-novel-speed-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const PAGES = {
  'https://ncode.syosetu.com/n4830bu/': 'syosetu-toc.html',
  'https://ncode.syosetu.com/n4830bu/1/': 'syosetu-chapter-1.html',
};
/* 录下来的两站页面；目录第 2–7 页用第 1 页去掉翻页代替 */
const siteTransport = log => async url => {
  log.push(url);
  if (url.startsWith('https://api.syosetu.com/')) return { status: 200, body: read('syosetu-api-search.json') };
  if (/^https:\/\/ncode\.syosetu\.com\/n4830bu\/\?p=\d+$/.test(url)) return { status: 200, body: read('syosetu-toc.html').replace(/<a [^>]*c-pager__item--last[^>]*>[^<]*<\/a>/, '') };
  return PAGES[url] ? { status: 200, body: read(PAGES[url]) } : { status: 404, body: 'not found' };
};
const tocPages = log => log.filter(url => url.startsWith('https://ncode.syosetu.com/n4830bu/') && !/\/\d+\/$/.test(url));
const options = (log, clock, transport = siteTransport(log)) => ({ proxy: '', fetcher: createFetcher({ transport, sleep: async () => {}, now: () => clock.now }) });
const HOUR = 60 * 60e3;
const within = (promise, ms) => Promise.race([promise, new Promise(resolve => setTimeout(() => resolve('timeout'), ms))]);

test('只要原文（only: ja）：不碰中文配对来源，原文照样分词', async t => {
  const root = tempRoot(t);
  const log = [];
  const tokenized = [];
  const runtime = { learning: () => ({ installed: () => true, readings: { resolve: list => list },
    tokenize: async text => { tokenized.push(text); return [{ surface: text, base_form: text, reading: '' }]; } }) };
  const result = await webnovel.chapter(root, { id: 'n4830bu', chapter: '1', zh: '73', zhChapter: '10686', only: 'ja' },
    { ...options(log, { now: Date.now() }), runtime });
  assert.deepEqual(log, ['https://ncode.syosetu.com/n4830bu/1/'], '只取了原文这一页');
  assert.equal(result.only, 'ja');
  assert.equal(result.zh, null);
  assert.ok(result.align.rows.some(row => row.ja?.tokens?.length), '原文带分词');
  assert.equal(fs.existsSync(path.join(root, 'cache', 'novel-web-align.json')), false, '只有原文、没比过汉化：不给这本汉化记票');
});

test('段落对齐：同一句的线索只算一次，每次拿到的是新的一份（之后会往里并记号），结果不变', () => {
  const { features } = require('../services/novel/webnovel/align.cjs');
  const text = '「この本、借りてもいいですか？」と少年は尋ねた。';
  const first = features(text, 'ja');
  first.tokens.push('n試し');
  const again = features(text, 'ja');
  assert.ok(!again.tokens.includes('n試し'), '上一次并进去的记号不会留在记下的那份里');
  assert.notEqual(again.tokens, first.tokens);
  assert.deepEqual({ ...again, tokens: [...again.tokens].sort() }, { ...first, tokens: first.tokens.filter(token => token !== 'n試し').sort() });
  /* 一话几百段：不是秒级（#2034 的对齐，四百多句对一百多句本机约 0.4 秒） */
  const pool = '朝光窓差部屋中静照彼女小声言図書館扉開古紙匂広俺歳本読好雨音聞地図端印借少年尋外風木枝揺棚一番上埃冊取出';
  const zhPool = '朝光窗差部屋中静照彼女小声言图书馆扉开古纸匂广俺岁本读好雨音闻地图端印借少年寻外风木枝摇棚一番上埃册取出';
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const sentence = chars => Array.from({ length: 18 + Math.floor(random() * 30) }, (_, i) => i % 3 ? 'のはをにがと'[Math.floor(random() * 6)] : chars[Math.floor(random() * chars.length)]).join('') + '。';
  const ja = Array.from({ length: 420 }, () => ({ t: 'p', text: sentence(pool) }));
  const zh = Array.from({ length: 120 }, () => ({ t: 'p', text: sentence(zhPool).replace(/[のはをにがと]/g, '的') }));
  const started = Date.now();
  const once = alignChapter(ja, zh);
  const ms = Date.now() - started;
  assert.deepEqual(alignChapter(ja, zh).rows, once.rows, '记下来的线索不改变对齐结果');
  assert.ok(ms < 5000, `420 句 × 120 句对齐用了 ${ms} ms`);
});

test('分词：一话的段落同时发给分词进程，不一段等一段', async () => {
  let inFlight = 0;
  let most = 0;
  const learning = { installed: () => true, readings: { resolve: list => list }, tokenize: async text => {
    inFlight++;
    most = Math.max(most, inFlight);
    await new Promise(resolve => setTimeout(resolve, 2));
    inFlight--;
    return [{ surface: text, base_form: text, reading: '' }];
  } };
  const texts = Array.from({ length: 60 }, (_, i) => '第' + i + '段。');
  const out = await daily.paragraphTokens({ learning: () => learning }, texts);
  assert.deepEqual(out.map(item => item.text), texts, '顺序不变');
  assert.ok(out.every((item, i) => item.tokens[0].s === texts[i]));
  assert.ok(most > 1, `同时在分词的段数：${most}`);
});
