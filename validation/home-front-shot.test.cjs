// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 首页大卡的门面图、按钮和「已适配」（2027-01-02 店主：满屏文字的截图不能当大图；玩过的不再写「开始游玩」；沙耶の唄（沙耶之歌）在 The Seed 里却没写已适配）。
   前几条不开浏览器；最后一条在无头 Edge 里打开真实 web/ 界面，联网的回答都是假的，不联网。 */
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), test = require('node:test');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const { startService, startWeb, startEdge, png } = require('./library-views-perf.cjs');
const { W, H, PAGE, LINE, frame, picture } = require('./helpers/text-shot.cjs');
const sleep = ms => new Promise(done => setTimeout(done, ms));
const offline = t => { const was = process.env.MEGULIT_OFFLINE; process.env.MEGULIT_OFFLINE = '1'; t.after(() => { if (was === undefined) delete process.env.MEGULIT_OFFLINE; else process.env.MEGULIT_OFFLINE = was; }); };

test('看得出一张截图是满屏文字、带台词还是没有字', async () => {
  const { textLevel } = await import('../web/textbox-detect.js'), level = lines => textLevel(frame(lines), W, H);
  assert.deepEqual([level([]), level([60]), level(LINE), level(PAGE)], [0, 1, 2, 3], '没有字、上半截只有一行（说不准）、下面有台词、满屏文字');
});

test('库里的游戏按适配目录标出已适配，资料没取到也一样', async t => {
  offline(t); const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megu-front-seed-')); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const got = await require('../services/home-works.cjs').games(root, ['v97', 'v9999999']);
  assert.deepEqual(got, { facts: {}, seeds: ['v97'] });
});

test('玩的时候留下的没有台词的画面：新的在前、样子差不多的只要一张；没确认全年龄的作品不给', t => {
  offline(t); const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megu-front-scene-')); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const scenes = require('../services/sentence-scenes.cjs'), { scenes: front } = require('../services/home-works.cjs'), dir = scenes.dirOf(root, 'g1'); fs.mkdirSync(dir, { recursive: true });
  for (const name of ['00000000ffffffff-100.jpg', '00000000fffffffe-200.jpg', 'ffffffff00000000-150.jpg', 'notes.txt']) fs.writeFileSync(path.join(dir, name), 'x');
  const db = { prepare: () => ({ get: id => id === 'g1' ? { original: JSON.stringify({ library: { vndbId: 'v50' } }) } : undefined }) }, config = path.join(root, 'data', 'config'); fs.mkdirSync(config, { recursive: true });
  const rated = age => fs.writeFileSync(path.join(config, 'cover-ratings.json'), JSON.stringify({ vn: { v50: { at: Date.now(), dv: 2, sexual: 0, violence: 0, age } }, failedAt: Date.now() }));
  rated('all-ages'); assert.deepEqual(front(root, db, 'g1').files, ['00000000fffffffe-200.jpg', 'ffffffff00000000-150.jpg']);
  rated('adult'); assert.deepEqual(front(root, db, 'g1').files, []);
  assert.deepEqual(front(root, db, 'none').files, []);
});

const cover = 'data:image/png;base64,' + png(120, 160, [110, 60, 70], [230, 200, 170]).toString('base64');
const page = picture(PAGE), line = picture(LINE), clean = picture([]), kept = picture([], [40, 90, 70]);
/* 每部的四张截图各是什么 */
const SHOTS = { v1: [page, page, clean, clean], v2: [page, page, page, page], v3: [line, line, line, line], v97: [page, clean, page, page] };
const game = (vndb, title, extra) => ({ vndb, title, latin: title, zh: '', dev: '会社', devLatin: '', year: 2012, released: '2012-04-01', rating: 8, votes: 900, chinese: false, lang: 'ja', genres: ['drama'], themes: [], cover: `https://t.vndb.org/cv/${vndb}.jpg`,
  shots: [1, 2, 3, 4].map(i => ({ url: `https://t.vndb.org/sf/${vndb}-${i}.jpg`, thumb: `https://t.vndb.org/st/${vndb}-${i}.jpg` })), seed: false, ...extra });

test('大卡：满屏文字的截图不当大图，玩过的写「接着玩」，在 The Seed 里的写「已适配」', { timeout: 180000 }, async t => {
  offline(t); const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megu-front-')), root = path.join(temp, 'root'); fs.mkdirSync(root);
  const service = startService(root); let web, edge;
  t.after(async () => { await edge?.stop(); web?.close(); await service.stop(); await sleep(300); try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch { /* 临时目录，删不掉不算失败 */ } });
  for (const title of ['あそんだゲーム', 'まだのゲーム']) { const exe = path.join(temp, title, 'game.exe'); fs.mkdirSync(path.dirname(exe)); fs.writeFileSync(exe, 'MZ'); await service.call({ action: 'save_game', title, executable: exe }); }
  const ids = Object.fromEntries((await service.call({ action: 'home' })).games.map(g => [g.title, g.id])), call = service.call;
  const answers = {
    home_feed: r => r.genres?.length ? { genre: [] } : { spotlight: [game('v1', 'もじのおおいゲーム'), game('v2', 'もじだけのゲーム'), game('v3', 'せりふのゲーム', { gameId: ids['まだのゲーム'] })], hot: [], fresh: [], top: [], manga: [], offline: false },
    home_works: () => ({ items: [], pending: false, offline: false }), home_books: () => ({}), home_videos: () => ({ works: [] }), home_volumes: () => ({ covers: [] }), charts_view: () => ({ state: 'ok', items: [] }),
    home_image: r => { const hit = /s[ft]\/(v\d+)-(\d)\.jpg/.exec(r.url); return hit ? SHOTS[hit[1]][hit[2] - 1] : cover; }, home_synopsis: () => ({ text: '', lang: 'zh' }), home_subject: () => null,
    home_scenes: r => ({ files: r.id === ids['あそんだゲーム'] ? ['00000000ffffffff-100.jpg'] : [] }), sentence_scene: () => ({ mime: 'image/png', data: kept.split(',')[1] }),
    learning_languages: () => [{ language: 'ja' }], novel_wish_find: () => ({}), work_difficulty: () => null, detail_banner: () => null
  };
  service.call = (r, ms) => { const a = r?.action || '';
    if (a === 'home') return call(r, ms).then(m => { for (const g of m.games || []) Object.assign(g, { cover }, g.title === 'あそんだゲーム' ? { vndbId: 'v97', lastPlayedAt: Date.now() - 6e4, readingSeconds: 2160, characters: 4731 } : { vndbId: 'v3' }); return m; });
    return answers[a] ? Promise.resolve(answers[a](r)) : call(r, ms); };
  web = await startWeb(service);
  try { edge = await startEdge(path.join(temp, 'edge')); } catch (error) { if (error.message === 'EDGE_NOT_FOUND') return t.skip('Edge unavailable'); throw error; }
  const { send, evaluate } = edge;
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await openAppPage(edge, 'home', `http://127.0.0.1:${web.address().port}/#%7B%7D`);
  const until = async (js, label) => { const end = Date.now() + 30000; while (!await evaluate(js).catch(() => false)) { if (Date.now() > end) assert.fail(label + '：' + await evaluate(`JSON.stringify({cards:[...document.querySelectorAll('.hc-card')].map(c=>c.getAttribute('aria-label')),open:document.querySelector('.hc-card.is-info')?.innerText})`).catch(() => '')); await sleep(100); } };
  const OPEN = `!!document.querySelector('.hc-card.is-info .hc-acts')&&!document.querySelector('.hc-card.is-info').getAnimations({subtree:true}).some(a=>a.playState==='running')`;
  await until(OPEN, '首页发牌');
  await evaluate(`document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});1`);
  const open = async title => { await evaluate(`[...document.querySelectorAll('.hc-card')].find(c=>c.getAttribute('aria-label').startsWith(${JSON.stringify(title)}))?.click(),1`);
    await until(`document.querySelector('.hc-card.is-info .hc-title')?.textContent===${JSON.stringify(title)}&&` + OPEN + `&&!!document.querySelector('.hc-card.is-info .hc-shot.in')`, '翻开 ' + title); await sleep(700);
    return evaluate(`(()=>{const c=document.querySelector('.hc-card.is-info'),i=c.querySelector('.hc-shot');return {mode:c.dataset.mode,src:i.src,small:[...c.querySelectorAll('.hc-thumb:not([hidden]) img')].map(n=>n.src),button:c.querySelector('.dh-primary').textContent,by:[...c.querySelectorAll('.hc-by>span')].map(n=>n.textContent)};})()`); };
  const name = { [page]: '满屏文字', [line]: '带台词', [clean]: '没有字', [kept]: '自己玩时留下的', [cover]: '封面' }, seen = one => [one.mode, name[one.src], one.small.map(src => name[src])];

  await t.test('有没有字的截图时，满屏文字的哪儿都不放', async () => assert.deepEqual(seen(await open('もじのおおいゲーム')), ['shots', '没有字', ['没有字', '没有字']]));
  await t.test('全是满屏文字时用封面', async () => assert.deepEqual(seen(await open('もじだけのゲーム')), ['cover', '封面', []]));
  await t.test('只有带对话框的官方截图时照用，不退到封面；没玩过的还是「开始游玩」', async () => { const one = await open('せりふのゲーム'); assert.deepEqual([...seen(one).slice(0, 2), one.button], ['shots', '带台词', '开始游玩']); });
  const played = await open('あそんだゲーム');
  await t.test('英文、日文界面里，右栏标签比中文长，那一列跟着加宽', async () => {
    const widths = await evaluate(`(()=>{const root=document.documentElement,was=root.lang,dt=document.querySelector('.hc-card.is-info .hc-now dt'),out=['zh-CN','en-US','ja-JP'].map(lang=>{root.lang=lang;return dt.getBoundingClientRect().width;});root.lang=was;return out;})()`);
    assert.ok(widths[1] > widths[0] && widths[2] > widths[0], widths.join());
  });
  await t.test('大图来得慢、先露出来的那张认出有字时，换成没有字的', async () => {
    const one = picture([60]);
    await evaluate(`(async()=>{const {mountHomeCards,cleanFirst}=await import('/home-cards.js'),stage=document.createElement('div');stage.id='slow';stage.style.width='1200px';document.querySelector('.hd').prepend(stage);
      const big={a:${JSON.stringify(one)},b:${JSON.stringify(clean)}},gate=new Promise(done=>{window.__arrive=done;}),fetchImage=url=>url in big?gate.then(()=>big[url]):Promise.resolve(${JSON.stringify(cover)});
      const w={key:'slow',kind:'game',title:'おそいゲーム',cover:'c',shots:[{url:'a',thumb:'ta'},{url:'b',thumb:'tb'}]};
      mountHomeCards(stage,{works:[w],locale:'zh',esc:x=>x,fetchImage,info:()=>({html:'',synopsis:''}),more(){},media:x=>cleanFirst(x,fetchImage,'zh').then(shots=>({mode:'shots',shots})),paintStates(){}});})()`);
    await until(`document.querySelector('#slow .hc-shot')?.dataset.url==='a'`, '大图没到，先露缩略图');
    await evaluate('window.__arrive();1');
    await until(`document.querySelector('#slow .hc-shot')?.dataset.url==='b'`, '换成没有字的那张');
  });
  await t.test('自己玩时留下的没有台词的画面放在最前', () => assert.deepEqual([played.mode, name[played.src]], ['shots', '自己玩时留下的']));
  await t.test('有自己玩时留下的画面，带对话框的官方截图就不跟在后面', async () => assert.deepEqual(await evaluate(`import('/home-cards.js').then(m=>m.cleanFirst({shots:[{url:${JSON.stringify(line)}},{url:${JSON.stringify(clean)}}]},async url=>url,'zh',6,[{url:${JSON.stringify(kept)}}])).then(list=>list.map(s=>s.url))`).then(list => list.map(url => name[url])), ['自己玩时留下的', '没有字']));
  await t.test('玩过的写「接着玩」', () => assert.equal(played.button, '接着玩'));
  await t.test('在 The Seed 里的写「已适配」', () => assert.ok(played.by.includes('已适配'), played.by.join()));
});
