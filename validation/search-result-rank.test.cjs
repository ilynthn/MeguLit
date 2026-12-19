// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 店主：在线结果的排序要综合匹配度、热度、人气；冷门、几乎没人评价的作品不能只凭字面匹配排到最前，只有完全同名的可以优先。
   The order comes from web/result-rank.js, which the library's game blocks (remote-aggregate.js siteResults) and the novel and
   comic groups (novel-search.js groupWorks) both call. Drawn in headless Edge from made-up results: a well-known work that holds
   the words goes before unknown works that hold them or even start with them, and a work of exactly that name goes first. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { startWeb, startEdge } = require('./library-views-perf.cjs');
const edge = [process.env.MEGULIT_EDGE,...['ProgramFiles(x86)','ProgramFiles'].map(v => path.join(process.env[v] || '','Microsoft/Edge/Application/msedge.exe'))].some(p => p && fs.existsSync(p));

test('在线结果：名气大的部分匹配排在冷门的字面匹配前面，完全同名的最前（游戏与小说同一套）', { skip:!edge }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'result-rank-'));
  let browser, web;
  t.after(async () => { await browser?.stop(); web?.close(); await fs.promises.rm(root, { recursive:true, force:true, maxRetries:10, retryDelay:200 }); });
  web = await startWeb(); browser = await startEdge(path.join(root, 'edge'));
  await browser.send('Page.navigate', { url:'http://127.0.0.1:' + web.address().port + '/remote-aggregate.js' });
  const out = JSON.parse(await browser.evaluate(`(async () => {
    const { siteResults } = await import('/remote-aggregate.js');
    const { groupWorks } = await import('/novel-search.js');
    const until = async (fn, what) => { for (let i = 0; i < 300; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 10)); } throw Error('wait timed out: ' + what); };
    /* games: one site each, so only the words and the ratings differ; the well-known one arrives last */
    const host = document.createElement('div'); document.body.append(host);
    const asked = [];
    const results = siteResults(host, { locale:'zh', byWork:true, query:() => 'album',
      popularity:async names => { asked.push(...names); return { 'WHITE ALBUM2':5200, 'My Album Story':3 }; } });
    results.add([
      { name:'站点甲', items:[{ name:'Album of Memories', url:'https://a.example/1' }] },
      { name:'站点乙', items:[{ name:'My Album Story', url:'https://b.example/1' }] },
      { name:'站点丙', items:[{ name:'ALBUM', url:'https://c.example/1' }] },
      { name:'站点丁', items:[{ name:'WHITE ALBUM2', url:'https://d.example/1' }] }
    ]);
    const games = () => [...host.querySelectorAll('.ag-work')].map(work => work.dataset.work);
    await until(() => games()[1] === 'WHITE ALBUM2', 'blocks re-ranked by popularity: ' + games().join(' / '));
    /* novels: なろう points for the readable ones, Bangumi ratings for catalogue-only ones */
    const item = (title, extra) => ({ source:extra.source, id:title, title, workKey:title, format:extra.format || 'web', ...extra });
    const novels = groupWorks([
      item('アルバムの少女', { source:'syosetu', match:'prefix', points:15 }),
      item('ぼくらのアルバム', { source:'syosetu', match:'partial', points:4 }),
      item('約束のアルバム', { source:'syosetu', match:'partial', points:420000 }),
      item('アルバム', { source:'syosetu', match:'exact', points:0 }),
      item('古いアルバム', { source:'bangumi', format:'catalog', match:'partial', votes:2 }),
      item('白いアルバム', { source:'bangumi', format:'catalog', match:'partial', votes:6100 })
    ]);
    return JSON.stringify({ games:games(), asked, readable:novels.readable.map(w => w.items[0].title), catalog:novels.catalog.map(w => w.items[0].title) });
  })()`));
  assert.deepEqual(out.games.slice(0, 2), ['ALBUM', 'WHITE ALBUM2'], '游戏作品块的先后：' + out.games.join(' / '));
  assert.deepEqual(out.games.slice(2).sort(), ['Album of Memories', 'My Album Story']);
  assert.ok(out.asked.includes('WHITE ALBUM2'), '没有问作品的人气');
  assert.deepEqual(out.readable.slice(0, 2), ['アルバム', '約束のアルバム'], '小说作品组的先后：' + out.readable.join(' / '));
  assert.deepEqual(out.catalog, ['白いアルバム', '古いアルバム'], '只有书目的作品组的先后');
});

test('人气只问在线结果里出现过的作品名，一次一批，按库的规则认作品', async () => {
  const { rememberPublicWork, popularity } = require('../services/work-store.cjs');
  const bodies = [];
  const fetch = async (url, request) => {
    assert.equal(url, 'https://api.vndb.org/kana/vn');
    bodies.push(JSON.parse(request.body));
    return Response.json({ more:false, results:[
      { id:'v7771', title:'White Album 2', alttitle:'WHITE ALBUM2', votecount:5200 },
      { id:'v9999', title:'Album Days', alttitle:'アルバムの日々', votecount:12 }
    ] });
  };
  for (const name of ['WHITE ALBUM2', 'アルバムの日々', '誰も知らない作品']) rememberPublicWork(name);
  const found = await popularity(['WHITE ALBUM2', 'アルバムの日々', '誰も知らない作品', 'D:/私のゲーム/archive.rar', 'local only'], { fetch });
  assert.deepEqual(found, { 'WHITE ALBUM2':5200, 'アルバムの日々':12 });
  assert.equal(bodies.length, 1);
  const asked = bodies[0].filters.slice(1).map(f => f[2]);
  assert.deepEqual(asked, ['WHITE ALBUM2', 'アルバムの日々', '誰も知らない作品'], '本机的名字不发出去');
  /* answered again from memory */
  assert.deepEqual(await popularity(['WHITE ALBUM2'], { fetch }), { 'WHITE ALBUM2':5200 });
  assert.equal(bodies.length, 1);
});
