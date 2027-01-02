// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 库左栏的分区切换：全部、游戏、小说、漫画、影视（web/library-sections.js、video-library.js）。
   「全部」和「游戏」还是原来的库，背景和光晕哪个分区都不变，左栏一直是同一块。
   无头 Edge 跑真实的服务和 web/（临时数据目录，作品都是现做的，推荐和榜单用固定回答，不联网）；没装 Edge 时跳过。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const { startService, startWeb, startEdge } = require('./library-views-perf.cjs');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const web = file => import(pathToFileURL(path.join(__dirname, '..', 'web', file)).href);
const NOW = Math.floor(Date.now() / 1000);
const REPLY = { items: Array.from({ length: 9 }, (_, at) => ({ id: 'al:' + (at + 1), title: 'おすすめ' + (at + 1), names: { zh: '推荐' + (at + 1) }, year: 2020, episodes: 12, minutes: 24, language: 'ja', form: 'anime', url: 'https://anilist.co/anime/' + (at + 1),
  reason: at % 2 ? { kind: 'score', score: 8.5, votes: 1200 } : { kind: 'also', title: '朝の街', votes: 40 } })) };

test('以前的类型条件换成分区：只选一类的进那个分区，游戏两类进「游戏」，混选留在「全部」', async () => {
  const { sectionFromKinds, stepSection } = await web('library-sections.js');
  assert.deepEqual(sectionFromKinds([]), { section: 'all', kind: [] });
  assert.deepEqual(sectionFromKinds(['comic']), { section: 'comic', kind: [] });
  assert.deepEqual(sectionFromKinds(['gal', 'otome']), { section: 'games', kind: [] });
  assert.deepEqual(sectionFromKinds(['otome']), { section: 'games', kind: ['otome'] });
  assert.deepEqual(sectionFromKinds(['novel', 'comic']), { section: 'all', kind: ['novel', 'comic'] });
  assert.deepEqual(['ArrowRight', 'ArrowLeft', 'Home', 'End', 'a'].map(key => stepSection('video', key)), ['all', 'comic', 'all', 'video', '']);
});

test('影视的种类：电影先认，真人剧按语言分日剧和美剧', async () => {
  const { formOf, passesVideo, reasonText } = await web('video-library.js');
  assert.deepEqual([{ form: 'anime' }, { form: 'anime', film: true }, { form: 'series', language: 'ja' }, { form: 'series', language: 'en' }, { form: 'series', language: 'ko' }].map(formOf), ['anime', 'film', 'jdrama', 'usdrama', '']);
  assert.equal(passesVideo({ video: { form: 'series', language: 'en' } }, { form: 'usdrama', language: 'ja' }), false);
  for (const locale of ['zh', 'en', 'ja']) for (const reason of [{ kind: 'also', title: 'A' }, { kind: 'writer', title: 'A' }, { kind: 'director', title: 'A' }, { kind: 'score', score: 8, votes: 300 }]) assert.ok(reasonText(reason, locale).length > 4);
  assert.equal(reasonText({}, 'zh'), '', '没有依据就不写');
});

async function openLibrary(t, { games = 2, books = true, videos = true, prefs = null, recommend = null } = {}) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-sections-')), root = path.join(temp, 'root');
  fs.mkdirSync(root);
  { const db = require('../services/store.cjs').openStore(root);
    const game = db.prepare('INSERT INTO games(id,title,executable,source,original,last_launched_at) VALUES(?,?,?,?,?,?)');
    for (let at = 0; at < games; at++) game.run('game-' + at, (['夜の庭', '春の音'][at] || '作品 ' + String.fromCharCode(0x3042 + at)), path.join(temp, 'g' + at, 'game.exe'), 'folder', JSON.stringify({ library: { source: 'folder', key: 'scan-' + at, engine: 'KiriKiri' } }), NOW - 60 - at);
    const book = db.prepare('INSERT INTO novels(id,title,author,languages,local_path,added_at,last_opened_at,original) VALUES(?,?,?,?,?,?,?,?)');
    if (books) { book.run('novel-a000000000000001', '朝の手紙', '', 'ja', 'a.txt', 1, NOW - 100, '{}'); book.run('novel-c000000000000001', '星の本', '', 'ja', 'c.cbz', 1, null, JSON.stringify({ bookKind: 'comic' })); }
    db.close();
    if (videos) { const store = require('../services/video/store.cjs'), video = store.open(root); store.shelf(video);
      const work = video.prepare("INSERT INTO video_works(id,title,source,ref,added_at,opened_at,form) VALUES(?,?,'local',?,?,?,?)"), part = video.prepare('INSERT INTO video_episodes(work_id,episode_id,position,title,ref,number,minutes) VALUES(?,?,?,?,?,?,24)');
      for (const [id, title, form, opened] of [['video-0000000000000001', '朝の街', 'anime', NOW - 50], ['video-0000000000000002', '海の駅', 'series', null]]) { work.run(id, title, JSON.stringify(id), 1, opened, form); for (const n of [1, 2]) part.run(id, 'e' + n, n, '第' + n + '話', JSON.stringify(id + n), n); }
      video.prepare("INSERT INTO video_progress(work_id,episode_id,seconds,duration,updated_at) VALUES('video-0000000000000001','e1',300,1440,?)").run(NOW - 50); video.close(); } }
  const service = startService(root), real = service.call, asked = [];
  service.call = (request, ms) => {
    if (request.action === 'video_recommend') { asked.push(request); if (recommend) return recommend(request); return Promise.resolve(request.operation ? request.operation === 'names' ? { names: {} } : { data: '', summary: '' } : REPLY); }
    if (request.action === 'charts_view') return Promise.resolve(request.board === 'anime' ? { board: 'anime', source: 'one', sources: [{ id: 'one', name: 'One' }, { id: 'two', name: 'Two' }], items: [{ rank: 1, title: '一番', zh: '第一', url: 'https://example.invalid/1' }] } : { board: 'gal', items: [] });
    return real(request, ms);
  };
  let server, edge;
  t.after(async () => { await edge?.stop(); server?.close(); await service.stop().catch(() => {}); await sleep(300);
    try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  server = await startWeb(service);
  edge = await startEdge(path.join(temp, 'edge'));
  await edge.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await edge.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('megulit-first-run-folders', '1');localStorage.setItem('megulit-library-view-intro', '1');sessionStorage.setItem('megulit.startupNoticeShown','1');localStorage.setItem('megulit-onboarding',JSON.stringify({seen:true}));
    window.__errors=[];addEventListener('error',e=>__errors.push(e.message));addEventListener('unhandledrejection',e=>__errors.push(String(e.reason?.stack||e.reason)));
    if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');${prefs ? `localStorage.setItem('megulit-library-manage',${JSON.stringify(JSON.stringify(prefs))});` : ''}} } catch {}` });
  const until = async (js, what) => { for (let at = 0; at < 100; at++) { if (await edge.evaluate(js).catch(() => false)) return; await sleep(200); } assert.fail('没有等到：' + what); };
  const open = async url => { await openAppPage(edge, 'home', url); await until('!!window.__megulitTest', '页面就绪');
    await edge.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());window.__megulitTest.navigate('library');1"); await until("!!document.querySelector('.lm-sections') && !!document.querySelector('.lm-side .lm-item')", '库'); };
  await open(`http://127.0.0.1:${server.address().port}/#${encodeURIComponent(JSON.stringify({ color: '#204060' }))}`);
  return { edge, until, open, asked, evaluate: js => edge.evaluate(js), go: async key => { await edge.evaluate(`document.querySelector('.lm-sections [data-section=${key}]').click();1`); await sleep(350); } };
}
const now = "document.querySelector('.lm-sections [aria-checked=true]').dataset.section";
const wall = "[...document.querySelectorAll('.lm-grid .lm-card')].map(n=>n.dataset.bookId||n.dataset.memberId).sort().join()";

test('五个分区一点就换：内容对，左栏始终是同一块，自定义背景和光晕层不变，重启后还在上次那个', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const { evaluate, until, go, open } = await openLibrary(t);
  assert.equal(await evaluate(now), 'all');
  /* 库后面的几层：自定义背景、玻璃、光晕，和库自己的底 */
  await until("!!document.querySelector('.stage-cover > .grimoire-glow')", '光晕层');
  const layers = `document.querySelector('.lm-main').getAnimations().forEach(one => one.finish());JSON.stringify(['.app-backdrop','.stage-cover','.stage-cover > .grimoire-glow','#library-results','.lm-main'].map(pick => { const node = document.querySelector(pick); if (!node) return pick; const s = getComputedStyle(node);
    return [pick, s.backgroundImage, s.backgroundColor, s.opacity, s.filter, s.backdropFilter, s.maskImage, s.position, s.zIndex]; }))`;
  /* 背景图淡入、光晕换色都要走完才算数 */
  await until("getComputedStyle(document.querySelector('.app-backdrop')).opacity==='1'", '自定义背景出来');
  let plain = '', quiet = 0;
  for (let at = 0; at < 40 && quiet < 4; at++) { const next = await evaluate(layers); quiet = next === plain ? quiet + 1 : 0; plain = next; await sleep(250); }
  const look = JSON.parse(plain);
  assert.equal(look[3][2], 'rgba(0, 0, 0, 0)', '库不铺实色底');
  await evaluate("window.__side=document.querySelector('.lm-side');window.__glow=document.querySelector('.stage-cover > .grimoire-glow');window.__backdrop=document.querySelector('.app-backdrop');1");
  const shown = { games: 'game-0,game-1', novel: 'novel-a000000000000001', comic: 'novel-c000000000000001', video: 'video:video-0000000000000001,video:video-0000000000000002', all: '' };
  for (const key of ['games', 'novel', 'comic', 'video', 'all']) {
    await go(key);
    assert.equal(await evaluate(now), key);
    if (shown[key]) await until(`${wall} === '${shown[key]}'`, key + ' 里只有自己的');
    assert.deepEqual(JSON.parse(await evaluate(layers)), look, key + '：背景和光晕层和「全部」一样');
    assert.deepEqual(await evaluate("[document.querySelector('.lm-side')===__side,document.querySelector('.stage-cover > .grimoire-glow')===__glow,document.querySelector('.app-backdrop')===__backdrop]"), [true, true, true], key + '：左栏、光晕、背景都没换节点');
  }
  assert.equal(await evaluate("document.querySelectorAll('.lm-grid .lm-card').length"), 6);
  await go('comic');
  await evaluate("window.__old=1");
  await open();
  assert.equal(await evaluate("!window.__old && " + now), 'comic', '重启后还在漫画');
  assert.deepEqual(await evaluate('window.__errors'), []);
});

test('「游戏」和「全部」是同一个版式：库里只有游戏时两边一模一样，没有小说、漫画、影视的大卡和影视那一排', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const { evaluate, until, go } = await openLibrary(t, { books: false, videos: false });
  await until("document.querySelectorAll('.lm-shelf .lm-recent').length===2", '最近货架');
  const body = "document.querySelector('.lm-main').innerHTML";
  await sleep(800);
  const all = await evaluate(body);
  await go('games');
  assert.equal(await evaluate(body), all);
  assert.equal(await evaluate("document.querySelectorAll('.is-reading,.is-video,.lm-video-bar,.lm-charts,.lm-recommend').length"), 0);
});

test('搜索词、左栏宽度、筛选条件各分区各记各的；方向键能切，焦点跟着走', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const { evaluate, until, go } = await openLibrary(t, { games: 40 });
  const type = word => evaluate(`(()=>{const q=document.querySelector('#game-search');q.value=${JSON.stringify(word)};q.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
  const width = "Math.round(document.querySelector('.lm-side').getBoundingClientRect().width)", settled = "!document.querySelector('#library-results').getAnimations().length";
  const shared = await evaluate(width);
  await go('games');
  await evaluate("document.querySelector('.lm-list').scrollTop=200;document.querySelector('.lm-list').dispatchEvent(new Event('scroll'));1");
  await go('novel');
  assert.equal(await evaluate("document.querySelector('.lm-list').scrollTop"), 0);
  await type('手紙');
  await evaluate("(()=>{const h=document.querySelector('.lm-resize');h.focus();h.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));return 1})()");
  await until(`${width}===${shared + 8} && ${settled}`, '小说的左栏宽 8px');
  await go('games');
  await sleep(600);
  assert.equal(await evaluate(width), shared, '游戏的左栏还是原来的宽度');
  assert.equal(await evaluate("document.querySelector('#game-search').value"), '', '小说里搜的词不带过来');
  assert.equal(await evaluate("document.querySelector('.lm-list').scrollTop"), 200, '左栏回到原来滚到的地方');
  await go('novel');
  await until(`${width}===${shared + 8}`, '回到小说，宽度也回来');
  assert.equal(await evaluate("document.querySelector('#game-search').value"), '手紙');
  const key = name => evaluate(`document.querySelector('.lm-sections [aria-checked=true]').focus();document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'${name}',bubbles:true,cancelable:true}));1`);
  await key('ArrowRight');
  assert.deepEqual(await evaluate(`[${now},document.activeElement.dataset.section,[...document.querySelectorAll('.lm-sections [tabindex="0"]')].length]`), ['comic', 'comic', 1]);
  await key('Home');
  assert.equal(await evaluate(now), 'all');
});

test('影视分区：大卡接着看，第一排就有写着依据的推荐、能换一批；种类和语言直接点；旧的影视入口还进得来', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const { evaluate, until, asked } = await openLibrary(t);
  await evaluate("window.__megulitTest.navigate('video');1");
  await until(`window.__megulitRoute().route==='library' && ${now}==='video' && document.querySelectorAll('.lm-shelf .is-recommended').length===6`, '旧入口进影视分区，推荐出来');
  const seen = await evaluate(`({ watch: document.querySelector('.lm-hero.is-video [data-watch]')?.dataset.watch, why: [...document.querySelectorAll('.lm-shelf .is-recommended')].map(n=>n.textContent),
    top: document.querySelector('.lm-shelf .is-recommended').getBoundingClientRect().bottom < innerHeight, paste: !!document.querySelector('.lm-video-bar .vh-paste input'), group: [...document.querySelectorAll('.lm-side .lm-group')].map(g=>g.dataset.group) })`);
  assert.equal(seen.watch, 'video-0000000000000001');
  assert.ok(seen.top, '推荐在第一屏');
  assert.ok(seen.paste, '贴链接还在');
  assert.match(seen.why[0], /看过「朝の街」的人也爱看/);
  assert.match(seen.why[1], /1,200 人打了 8\.5 分/);
  assert.ok(seen.group.includes('video:half'), '左栏有「看到一半」：' + seen.group);
  await evaluate("document.querySelector('[data-recommend-next]').click();1");
  assert.deepEqual(await evaluate("[...document.querySelectorAll('.lm-shelf .is-recommended')].map(n=>n.dataset.recommend)"), ['al:7', 'al:8', 'al:9'], '换了一批');
  await until("!!document.querySelector('.lm-charts [data-chart-source=two]')", '榜单和来源');
  await evaluate("document.querySelector('[data-video-form=jdrama]').click();1");
  await until("document.querySelector('[data-video-form=jdrama]').getAttribute('aria-checked')==='true' && !document.querySelector('.lm-grid [data-book-id=\"video:video-0000000000000001\"]')", '日剧里没有番剧');
  assert.ok(!await evaluate("!!document.querySelector('.lm-charts')"), '作品榜没有这个榜时不显示，也不报错');
  for (const one of asked) assert.deepEqual(Object.keys(one).filter(key => !['action', 'operation', 'form', 'language', 'learning', 'locale', 'id', 'ids', 'title'].includes(key)), [], '只问种类、语言和编号');
  /* 推荐点开是介绍，没有播放链接 */
  await evaluate("document.querySelector('.is-recommended').click();1");
  await until("!!document.querySelector('dialog.is-about[open]')", '介绍');
  assert.equal(await evaluate("document.querySelectorAll('dialog.is-about a[href], dialog.is-about [data-watch]').length"), 0);
  assert.deepEqual(await evaluate('window.__errors'), []);
});

test('影视分区补海报和中文名：同时最多问三个，放着片子时停下，放完接着问', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  let busy = 0, most = 0;
  const bare = { items: REPLY.items.map(one => ({ ...one, names: {} })) };
  const { evaluate, until, asked } = await openLibrary(t, { recommend: async request => {
    if (!request.operation) return bare;
    most = Math.max(most, ++busy); await sleep(250); busy -= 1; return request.operation === 'names' ? { names: {} } : { data: '', summary: '' };
  } });
  const count = name => asked.filter(one => one.operation === name).length;
  await evaluate("window.__megulitTest.navigate('video');1");
  await until("document.querySelectorAll('.lm-shelf .is-recommended').length===6", '推荐出来');
  await evaluate("document.body.append(Object.assign(document.createElement('section'),{className:'vp'}));1"); await sleep(400);
  const all = await evaluate("new Set([...document.querySelectorAll('[data-recommend]')].map(one=>one.dataset.recommend)).size"), before = asked.length; await sleep(1200);
  assert.ok(count('names') < all, '还没问完'); assert.equal(asked.length, before, '放着片子时不问');
  await evaluate("document.querySelector('body > .vp').remove();1");
  for (let at = 0; at < 60 && count('names') < all; at++) await sleep(100);
  assert.equal(new Set(asked.filter(one => one.operation === 'names').map(one => one.ids[0])).size, all, '放完接着问，一部都不少'); assert.ok(most <= 3, '同时问了 ' + most + ' 个');
});

test('影视的大卡也有封面：左边封面，右边停下的那一帧，字和按钮夹在中间不互相压', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const { evaluate } = await openLibrary(t, { videos: false, books: false });
  const boxes = JSON.parse(await evaluate(`(async () => {
    const { createVideoSection } = await import('/video-library.js'), esc = value => String(value ?? '');
    const pixel = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
    const shelf = createVideoSection({ env: { esc, locale: () => 'zh', api: async () => ({}) }, prefs: { video: { form: 'all', language: '' } }, remember() {}, redraw() {} });
    const item = { title: '朝の街', video: { id: 'v', still: pixel, line: '朝だ', language: 'ja', seconds: 60, left: 60, number: 1, episodes: 2 } };
    const host = document.createElement('div'); host.className = 'lm-shelf';
    host.innerHTML = shelf.shelfHTML([item], { esc, opener: () => '', picture: () => '<img class="t-cover" src="' + pixel + '">', svg: () => '', icons: {}, names: { continueWatching: '接着看', heroDetails: '详情' } });
    document.querySelector('.lm-main').prepend(host);
    const box = pick => { const b = host.querySelector(pick)?.getBoundingClientRect(); return b && [b.left, b.right, b.width, b.height].map(Math.round); };
    return JSON.stringify({ cover: box('.lm-hero .lm-cover'), img: !!host.querySelector('.lm-hero .lm-cover .t-cover'), frame: box('.lm-hero-frame'), acts: box('.lm-hero-acts'), title: box('.lm-recent-body strong') });
  })()`));
  assert.ok(boxes.img && boxes.cover, '有封面');
  assert.ok(Math.abs(boxes.cover[2] / boxes.cover[3] - 5 / 7) < .02, '和别的分区同一个比例：' + boxes.cover);
  assert.ok(boxes.acts[3] <= 40, '中文的两颗按钮在一行：' + boxes.acts);
  for (const part of ['acts', 'title']) assert.ok(boxes[part][0] >= boxes.cover[1] && boxes[part][1] <= boxes.frame[0], part + ' 在封面和画面中间：' + JSON.stringify(boxes));
});

test('没看过片子：大卡就是推荐的第一部，下面接着推荐', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const { evaluate, until, go } = await openLibrary(t, { videos: false });
  await go('video');
  await until("document.querySelector('.lm-hero.is-video [data-recommend]')?.dataset.recommend==='al:1'", '大卡是第一部推荐');
  assert.ok(!await evaluate("!!document.querySelector('[data-watch]')"));
  assert.equal(await evaluate("document.querySelectorAll('.lm-shelf .is-recommended[data-recommend=\"al:1\"]').length"), 0, '旁边不再重复第一部');
  assert.equal(await evaluate("document.querySelectorAll('.lm-more [data-recommend]').length"), 2, '作品墙的位置接着放后面的推荐');
  assert.deepEqual(await evaluate("[!!document.querySelector('.lm-toolbar'),document.querySelector('.lm-side .lm-status-group,.lm-side [data-group=status]')?.textContent.includes('想看')]"), [false, true], '没有空工具条，状态写「想看」');
});
