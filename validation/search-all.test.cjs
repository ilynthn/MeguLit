// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* web/search-all.js：一个搜索框同时搜所有在线来源的那一层，不带页面（游戏库现在用，统一库直接拿去用）。查的是约定本身：
   停顿以后各来源同时开始；谁先回谁先交出去，不等别人；一个来源失败只报它自己；连续打字只搜最后那次，被换掉的那次的结果
   不会再交出来；太短的词清空；后来注册的来源（比如后台浏览器驱动的站）自动加入；按种类（games / books）只跑对应的来源。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = () => import(pathToFileURL(path.join(__dirname, '..', 'web', 'search-all.js')).href);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

test('search-all：同时开始、各自交结果、失败只报自己、只搜最后那次、后注册的来源加入、按种类筛', async () => {
  const { createSearchAll, registerSearchProvider, searchProviders } = await load();
  assert.deepEqual(searchProviders('games').map(p => p.id), ['aggregate', 'site-index', 'resources'], '内置：聚合搜索、已接入的清单入口、自己加的资源');
  const started = [], log = [];
  const provider = (id, kind, ms, { fail = false } = {}) => ({ id, kind, name: id, search: async (query, { signal, emit }) => {
    started.push([id, query, Date.now()]);
    await sleep(ms);
    if (signal.aborted) return;
    if (fail) throw Error('DOWN');
    emit([{ name: id + ' 站', tags: [], items: [{ name: query + ' @' + id, url: 'https://example.invalid/' + id }] }]);
  } });
  assert.equal(registerSearchProvider(provider('slow', 'test', 120)), true);
  assert.equal(registerSearchProvider(provider('fast', 'test', 10)), true);
  assert.equal(registerSearchProvider(provider('broken', 'test', 30, { fail: true })), true);
  assert.equal(registerSearchProvider(provider('fast', 'test', 10)), false, '同一个 id 不重复注册');
  registerSearchProvider(provider('a-book', 'books', 5));

  let settled;
  const done = () => new Promise(resolve => { settled = resolve; });
  const runner = createSearchAll({ kinds: 'test', delay: 80,
    onStart: (words, count) => log.push(['start', words, count]),
    onGroups: (groups, p) => log.push(['groups', p.id, groups[0].items[0].name]),
    onFail: (e, p) => log.push(['fail', p.id, e.message]),
    onSettled: (p, left) => { log.push(['settled', p.id, left]); if (!left) settled?.(); },
    onClear: () => log.push(['clear']) });

  /* 一个字不搜，清空 */
  assert.equal(runner.query('星'), false);
  assert.deepEqual(log.splice(0), [['clear']]);

  /* 连续打字：只有停下来的那次真正发出去；onStart 每次都告诉调用方「在等」 */
  const finished = done();
  runner.query('星降');
  await sleep(30);
  runner.query('星降る');
  await finished;
  assert.deepEqual(started.map(s => s[1]), ['星降る', '星降る', '星降る'], '途中的词没有发出去');
  assert.ok(Math.max(...started.map(s => s[2])) - Math.min(...started.map(s => s[2])) < 40, '三个来源同时开始');
  assert.deepEqual(log.filter(l => l[0] === 'start'), [['start', '星降', 3], ['start', '星降る', 3]]);
  const order = log.filter(l => l[0] !== 'start').map(l => l.slice(0, 2).join(':'));
  assert.deepEqual(order, ['groups:fast', 'settled:fast', 'fail:broken', 'settled:broken', 'groups:slow', 'settled:slow'],
    '快的先交，不等慢的；坏的只报自己，慢的照样交');
  assert.equal(runner.pending, 0);

  /* 新词换掉正在跑的那次：旧的结果不再交出来 */
  log.length = 0; started.length = 0;
  const second = done();
  runner.now('月影');
  await sleep(40);
  runner.now('白鷺');
  await second;
  assert.deepEqual(log.filter(l => l[0] === 'groups' && l[2].startsWith('月影')).map(l => l[1]), ['fast'], '换掉之前已经回来的照常交了；换掉以后才回来的（慢的）不再出现');
  assert.deepEqual(log.filter(l => l[0] === 'groups' && l[2].startsWith('白鷺')).map(l => l[2]).sort(), ['白鷺 @fast', '白鷺 @slow']);

  /* 取消：什么都不再交出来 */
  log.length = 0;
  runner.now('紅茶');
  runner.cancel();
  await sleep(160);
  assert.deepEqual(log.filter(l => l[0] !== 'start'), [], '取消以后没有回调');

  /* 统一库按两种一起跑：书的来源也在 */
  const both = createSearchAll({ kinds: ['test', 'books'], delay: 0 });
  assert.equal(both.query('潮騒'), true);
  assert.equal(both.pending, 4);
  both.cancel();
});
