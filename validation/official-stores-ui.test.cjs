// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 库的搜索框里的「正版商店」。真实的服务和 web/ 在无头 Edge 里（临时数据目录），商店的回应由测试代答，不联网；作品是虚构的。
   查用户看得到的：几家各自一到就显示，封面、原名、价格、商店名都在，中英日三种文字；一家没搜成只占一行；窄窗口不横向溢出；
   点一条交给服务打开那个商店页；名字当文字写，不当网页。
   OFFICIAL_STORES_SHOTS=<目录> 时另存三种语言的截图。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const { startService, startWeb, startEdge, png } = require('./library-views-perf.cjs');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const SHOTS = process.env.OFFICIAL_STORES_SHOTS;
const PAGE = { steam:id => `https://store.steampowered.com/app/${id}/`, dlsite:id => `https://www.dlsite.com/home/work/=/product_id/RJ0000${id}.html`, gog:id => `https://www.gog.com/en/game/made_up_${id}` };
const EVIL = '<img src=x onerror="window.injected=1">月影の譚';
const rows = (store, currency, list) => list.map(([title, amount], i) => ({ title, url:PAGE[store](10 + i), cover:`cover:${store}:${i}`, price:amount === null ? null : { amount, currency } }));
const NAMES = { steam:'Steam', dlsite:'DLsite', gog:'GOG', fanza:'FANZA GAMES' };

async function openLibrary(t, { adult = false } = {}) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-official-stores-ui-')), root = path.join(temp, 'root');
  fs.mkdirSync(root);
  { const db = require('../services/store.cjs').openStore(root);
    db.prepare('INSERT INTO games(id,title,original,hidden_at) VALUES(?,?,?,?)').run('game-a', '春風のソナタ', JSON.stringify({ library:{ engine:'KiriKiri' } }), null); db.close(); }
  const calls = [], state = { gog:'ok', delay:{} };
  const service = startService(root), real = service.call;
  service.call = async (request, ms) => {
    if (request.action.startsWith('store_')) calls.push(request);
    switch (request.action) {
      case 'store_list': return ['steam', 'dlsite', ...(adult ? ['fanza'] : []), 'gog'].map(id => ({ id, name:NAMES[id] }));
      case 'store_search': {
        const id = request.store, base = { id, name:NAMES[id] };
        if (state.delay[id]) await sleep(state.delay[id]);
        if (id === 'fanza') return { ...base, items:[], link:'https://dlsoft.dmm.co.jp/search/?searchstr=' + encodeURIComponent(request.query) };
        if (id === 'gog' && state.gog === 'down') return { ...base, items:[], error:'NETWORK' };
        return { ...base, items:{
          steam:rows('steam', 'JPY', [['月影の譚', 3980], ['月影の譚 -After Story-', 0]]),
          dlsite:rows('dlsite', 'JPY', [['月影の譚 ～霧の館に残された長い長い手紙と、春を待つふたりの約束～ 完全版', 5980], [EVIL, 1320], ['月影の譚 体験版', 0], ['月影の譚 サウンドトラック', 2200], ['月影の譚 設定資料集', null]]),
          gog:rows('gog', 'USD', [['Tale of Moonshade', 19.99]]) }[id] };
      }
      case 'store_cover': {
        const [, store, n] = String(request.url).split(':');
        if (store === 'gog') return { src:'' };
        const hue = store === 'steam' ? [70, 110, 160] : [150, 80 + 25 * Number(n), 110];
        return { src:'data:image/png;base64,' + png(96, 54, hue, hue).toString('base64') };
      }
      case 'store_open': return { opened:true };
      case 'remote_game_library': return { aggregate_search:{ groups:[], total:0, completed:0, done:true, error:null, cursor:null }, search:{ items:[], errors:[], done:true, cursor:null },
        list:{ libraries:[] }, state:{ jobs:[], destination:'Games' }, groups:{ groups:['games'] }, sites:{ sites:[], accepted:true } }[request.operation] || {};
      case 'novel_search_sources': return { sources:[{ id:'local' }] };
      case 'detail_banner': return {};
      case 'work_popularity': return {};
    }
    return real(request, ms);
  };
  let web, edge;
  t.after(async () => { await edge?.stop(); web?.close(); await service.stop().catch(() => {}); await sleep(300);
    try { fs.rmSync(temp, { recursive:true, force:true, maxRetries:10, retryDelay:300 }); } catch {} });
  web = await startWeb(service);
  edge = await startEdge(path.join(temp, 'edge'));
  const until = async (js, what) => {
    for (let i = 0; i < 80; i++) { if (await edge.evaluate(js).catch(() => false)) return; await sleep(125); }
    assert.fail('没有等到：' + what + ' · ' + await edge.evaluate("document.querySelector('[data-lo-stores]')?.outerHTML.slice(0, 900) || 'no section'").catch(() => ''));
  };
  const size = (width, height) => edge.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor:1, mobile:false });
  const open = async language => {
    await real({ action:'save_preferences', values:{ language } });
    await size(1440, 900);
    await openAppPage(edge, 'home', `http://127.0.0.1:${web.address().port}/?lang=${language}#%7B%7D`);
    await edge.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());localStorage.setItem('megulit-library-edition','new');window.__megulitTest.navigate('library');1");
    await until("!!document.querySelector('#library-results .lm-toolbar') && !!document.querySelector('.main [data-library-online]')", '库');
  };
  const type = text => edge.evaluate(`(()=>{const i=document.querySelector('#game-search');i.focus();i.value=${JSON.stringify(text)};i.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);
  const shot = async name => { if (!SHOTS) return; await sleep(400); fs.mkdirSync(SHOTS, { recursive:true }); const { data } = await edge.send('Page.captureScreenshot', { format:'png' }); fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(data, 'base64')); };
  return { edge, until, calls, state, open, type, size, shot };
}
const CARDS = `[...document.querySelectorAll('[data-lo-stores] .ag-group')].map(c=>[c.querySelector('.ag-site').textContent,[...c.querySelectorAll('.ag-item')].map(b=>[b.querySelector('.ag-name').textContent,b.querySelector('[data-kind=price]')?.textContent||''])])`;
const CARD = name => `[...document.querySelectorAll('[data-lo-stores] .ag-group')].find(c=>c.dataset.site===${JSON.stringify(name)})`;
const FOUND = "document.querySelector('[data-library-online]').dataset.state==='found'";

test('输入作品名，几家商店各自一到就列出来；一家没搜成只占一行；点一条打开那家的作品页', { skip:!hasEdge && 'Edge not installed', timeout:120000 }, async t => {
  const { edge, until, calls, state, open, type, shot } = await openLibrary(t);
  await open('zh');
  state.gog = 'down'; state.delay = { dlsite:1500 };
  await type('月影の譚');
  await until(`!!(${CARD('Steam')})`, 'Steam 先到');
  assert.equal(await edge.evaluate(`!!(${CARD('DLsite')})`), false, '慢的那家不挡先到的');
  await until(FOUND, '都到了');
  const cards = new Map(await edge.evaluate(CARDS));
  assert.deepEqual(cards.get('Steam'), [['月影の譚', 'JP¥3,980'], ['月影の譚 -After Story-', '免费']]);
  assert.equal(cards.get('DLsite').length, 5);
  assert.deepEqual(cards.get('DLsite')[1], [EVIL, 'JP¥1,320'], '名字原样显示');
  assert.equal(await edge.evaluate('window.injected'), undefined);
  assert.deepEqual([cards.get('DLsite')[4][1], cards.has('GOG')], ['', false], '没有价格的不写');
  assert.equal(await edge.evaluate("document.querySelector('[data-lo-stores] [data-ag-quiet] summary').textContent.trim()"), '1 个站出错');
  assert.equal(await edge.evaluate("document.querySelector('[data-lo-status]').textContent"), '2 个站有结果');
  await until(`(${CARD('Steam')}).querySelectorAll('.lo-thumb img').length===2`, '封面');
  await shot('zh-一家连不上');
  await edge.evaluate(`(${CARD('Steam')}).querySelector('.ag-item').click();1`);
  await until(`(${CARD('Steam')}).querySelector('.ag-line').textContent==='已在浏览器里打开 Steam'`, '说清在浏览器里打开了');
  assert.deepEqual(calls.filter(c => c.action === 'store_open').map(c => c.url), [PAGE.steam(10)]);
  assert.deepEqual([...new Set(calls.filter(c => c.action === 'store_search').map(c => c.query))], ['月影の譚']);
  await type('');
  await until("document.querySelector('[data-library-online]').hidden && document.querySelector('[data-lo-stores]').hidden", '清空');
});

test('中英日三种文字，宽窗口和窄窗口都放得下；FANZA 只是一个入口，不算有结果', { skip:!hasEdge && 'Edge not installed', timeout:180000 }, async t => {
  const { edge, until, open, type, size, shot } = await openLibrary(t, { adult:true });
  const want = { zh:['正版商店', '免费', '在 FANZA GAMES 里搜「月影の譚」', '3 个站有结果'], en:['Official stores', 'Free', 'Search FANZA GAMES for “月影の譚”', '3 sites have results'],
    ja:['公式ストア', '無料', 'FANZA GAMES で「月影の譚」を検索', '3 サイトで見つかりました'] };
  for (const language of ['zh', 'en', 'ja']) {
    await open(language);
    await type('月影の譚');
    await until(`${FOUND} && document.querySelectorAll('[data-lo-stores] .ag-group').length===4`, language + ' 四家');
    const seen = await edge.evaluate(`({ title:document.querySelector('[data-lo-stores] h3').textContent, cards:Object.fromEntries(${CARDS}), status:document.querySelector('[data-lo-status]').textContent })`);
    assert.deepEqual([seen.title, seen.cards.Steam[1][1], seen.cards['FANZA GAMES'][0][0], seen.status], want[language]);
    /* 这一段只是去商店看，文字、提示和给读屏软件的名字里都没有「下载」 */
    const words = await edge.evaluate(`(()=>{const box=document.querySelector('[data-lo-stores]');return [box.textContent,...[box,...box.querySelectorAll('*')].flatMap(e=>['title','aria-label','alt','placeholder'].map(a=>e.getAttribute(a)||''))].join('\\n')})()`);
    assert.doesNotMatch(words, /下载|下載|download|ダウンロード/i, language);
    await until(`(${CARD('DLsite')}).querySelectorAll('.lo-thumb img').length>=3`, '封面');
    for (const [width, height] of [[1920, 1080], [1440, 900], [960, 900], [640, 900]]) {
      await size(width, height); await sleep(350);
      const over = await edge.evaluate(`(()=>{const box=document.querySelector('[data-lo-stores]'),r=box.getBoundingClientRect();
        return { wide:box.scrollWidth-box.clientWidth, out:[...box.querySelectorAll('.ag-group,.ag-item,.lo-credit,[data-kind=price]')].filter(e=>{const q=e.getBoundingClientRect();return q.width&&(q.right>r.right+1||q.left<r.left-9)}).length,
          prices:[...box.querySelectorAll('.ag-body>.ag-items [data-kind=price]')].filter(e=>e.scrollWidth>e.clientWidth+1).length }})()`);
      assert.deepEqual(over, { wide:0, out:0, prices:0 }, `${language} ${width}`);
      await edge.evaluate("document.querySelector('[data-lo-stores]').scrollIntoView({block:'center'});1");
      await shot(`${language}-${width}`);
    }
  }
});
