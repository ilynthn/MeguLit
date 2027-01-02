// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 播放页的操作：进度条上的小图和台词、字幕菜单、台词列表、一句一句地听、收藏一句。真实页面在无头 Edge 里点。 */
const assert = require('node:assert/strict'), { test, before, after } = require('node:test'), path = require('node:path'), { pathToFileURL } = require('node:url');
const { stage, hasEdge, V, LAYER } = require('./helpers/video-stage.cjs');
const skip = hasEdge ? false : '没有 Edge';
/* 三句话：前两句挨着，第二句后面空十几秒 */
const say = list => [[2, 4], [5, 7], [20, 22]].map(([start, end], at) => ({ start, end, text: list[at] }));
const FILM = { '/film.mkv': [['ja', say(['王都が見えてきたね', '現金なもんだ', '人生のほうが長いんだ'])], ['zh', say(['看得到王都了呢', '真是够现实的', '今后的人生还很长'])], ['en', say(['I can see the capital.', 'How mercenary.', 'Life is longer.'])], ['ko', say(['왕도가 보이네', '계산적이네', '인생이 더 길어'])]] };
const FOUR = ['日语', '韩语', '中文', '英语'];
let video;
before(async () => { if (!skip) video = await stage({ films: FILM, seconds: 40, translate: async (text, options) => `${options.targetLanguage || 'zh'} ${text}` }); });
after(() => video?.stop());
const ev = js => video.evaluate(js), key = async k => { await ev(`document.body.dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(k)},bubbles:true,cancelable:true}))`); };
const at = time => ev(`(async()=>{const v=${V};v.currentTime=${time};await new Promise(d=>v.addEventListener('seeked',d,{once:true}));await v.play().catch(()=>{});return 1})()`);
const BOX = css => `(b=>({left:b.left,top:b.top,right:b.right,bottom:b.bottom,width:b.width}))(document.querySelector(${JSON.stringify(css)}).getBoundingClientRect())`;

test('小图的仓库：不超过给定的字节，满了先丢离得远的', async () => {
  globalThis.window ??= globalThis;
  const { shelf, speech } = await import(pathToFileURL(path.join(__dirname, '../web/video-progress.js')));
  const store = shelf({ spots: 100, most: 1000 }); store.length(1000);
  for (let time = 0; time < 1000; time += 10) store.put(time, { size: 100 });
  assert.ok(store.size() <= 1000 && store.count() === 10, `${store.size()} 字节，${store.count()} 张`);
  assert.ok(store.has(990) && !store.has(0), '留下的是眼下附近的');
  assert.equal(store.near(0), null, '离得远的不拿来凑');
  store.put(5, { size: 5000 }); assert.ok(store.size() <= 1000, '一张就超了的不收');
  assert.deepEqual(speech([{ start: 1, end: 2 }, { start: 2.5, end: 4 }, { start: 9, end: 10 }]), [{ start: 1, end: 4 }, { start: 9, end: 10 }]);
});

test('打开要等的时候写着是哪一部', { skip, timeout: 60000 }, async () => {
  await video.clean(); const call = video.service.call; let go; const wait = new Promise(done => { go = done; });
  video.service.call = async (request, ms) => { if (request.action === 'video_play') await wait; return call(request, ms); };
  const opened = video.open('/film.mkv');
  try { await video.until("getComputedStyle(document.querySelector('.vp-opening')).visibility==='visible'&&document.querySelector('.vp-opening b').textContent==='film'", '还没开始放就有片名', 8000); }
  finally { go(); video.service.call = call; await opened; }
  await video.until("getComputedStyle(document.querySelector('.vp-opening')).visibility==='hidden'", '放起来就收掉'); await video.close();
});

test('选集：原文标题下面是译名，没有译名的只写一行', { skip, timeout: 60000 }, async () => {
  await video.clean(); const call = video.service.call;
  video.service.call = async (request, ms) => {
    const reply = await call(request, ms); if (request.action !== 'video_detail') return reply;
    const [one] = reply.episodes, more = { ...one, id: 'another', number: 2, progress: null };
    return { ...reply, episodes: [{ ...one, number: 1 }, more], work: { ...reply.work, info: { ...reply.work.info, titles: { origin: 'ja', rows: { [one.id]: { ja: '出発の朝', zh: '启程的早晨' }, another: { ja: '遠い町' } } } } } };
  };
  try {
    await video.open('/film.mkv');
    const list = await ev("(()=>{document.querySelector('[data-vp=episodes]').click();return [...document.querySelectorAll('.vp-episodes [data-episode]')].map(one=>[one.querySelector('time')?.textContent,one.querySelector('b').textContent,one.querySelector('b').lang,one.querySelector('.vp-told')?.textContent||''])})()");
    assert.deepEqual(list, [['1', '出発の朝', 'ja', '启程的早晨'], ['2', '遠い町', 'ja', '']]);
  } finally { video.service.call = call; }
  await video.evaluate("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true,cancelable:true}))"); await video.close();
});

test('连着换两集、资料回来的先后反了：还是后点的那一集', { skip, timeout: 60000 }, async () => {
  await video.clean(); const call = video.service.call; let go = null, late = false;
  const current = "(()=>{const list=()=>[...document.querySelectorAll('.vp-episodes [data-episode]')];if(document.querySelector('.vp-menu').hidden)document.querySelector('[data-vp=episodes]').click();return list().filter(one=>one.getAttribute('aria-current')==='true').map(one=>one.querySelector('b').textContent).join()})()";
  video.service.call = async (request, ms) => {
    const reply = await call(request, ms); if (request.action !== 'video_detail') return reply;
    if (late) { late = false; await new Promise(done => { go = done; }); }
    const [one] = reply.episodes;
    return { ...reply, episodes: [{ ...one, title: '第一集', number: 1 }, { ...one, id: 'another', title: '第二集', number: 2, progress: null }] };
  };
  const pick = at => ev(`(()=>{const list=()=>document.querySelectorAll('.vp-episodes [data-episode]');if(document.querySelector('.vp-menu').hidden)document.querySelector('[data-vp=episodes]').click();list()[${at}].click()})()`);
  try {
    await video.open('/film.mkv'); await pick(0); await video.until("document.querySelector('.vp-video').currentTime>0", '第一集在放');
    late = true; await pick(1);
    for (let at = 0; at < 50 && !go; at++) await video.sleep(100);
    assert.ok(go, '第二集的资料还没回来'); await pick(0);
    await video.until("!document.querySelector('.vp').classList.contains('is-loading')", '第一集又放起来'); go(); go = null; await video.sleep(500);
    assert.equal(await ev(current), '第 1 集');
  } finally { go?.(); video.service.call = call; }
  await video.close();
});

test('教程的提示不盖在播放页上：已经弹出来的收掉，放着的时候不再弹', { skip, timeout: 60000 }, async () => {
  await video.clean(); const visit = route => ev(`dispatchEvent(new CustomEvent('megulit-route',{detail:{route:'${route}'}}))`), asks = "!!document.querySelector('.tut-ask')";
  for (const route of ['settings', 'novel', 'learning']) { await visit(route); await video.sleep(1200); if (await ev(asks)) break; }
  assert.ok(await ev(asks), '平时照样问'); await video.open('/film.mkv'); assert.equal(await ev(asks), false, '放起来就收掉');
  await ev("import(new URL('tutorial-help.js',document.querySelector('script[src*=\"app.js\"]').src).href).then(one=>Promise.all(['library','learning','novel','game'].map(route=>one.firstVisit(route))))"); await video.sleep(300);
  assert.equal(await ev("!!document.querySelector('body > .vp')"), true); assert.equal(await ev(asks), false, '放着的时候不弹');
  await video.close();
});

test('还在等字幕层时按了暂停：字幕层好了也不自己放起来，这一句留在画面上', { skip, timeout: 60000 }, async () => {
  /* 接着上次的地方开：画面早就停在那一刻，字幕层还没起来 */
  await video.ready('/film.mkv'); await video.close();
  /* 让字幕层听我们的，叫它好它才好 */
  await ev("import(new URL('lookup-host.js',document.querySelector('script[src*=\"app.js\"]').src).href).then(({lookupHost:one})=>{const real=one.video;one.video=(...given)=>{one.video=real;return new Promise(done=>{window.__letLayer=done}).then(()=>real.apply(one,given))}})");
  await video.enter('/film.mkv'); await video.until(`${V}?.readyState>=2&&${V}.currentTime>5`, '停在上次的地方');
  try { assert.equal(await ev('typeof window.__letLayer'), 'function'); await ev(`${V}.play()`); await ev(`${V}.pause()`); } finally { await ev('window.__letLayer()'); }
  await video.until(`${LAYER}?.querySelectorAll('.sentence-text,[data-row]').length===2`, '字幕层'); await video.sleep(2200);
  assert.equal(await ev(`${V}.paused`), true, '按了暂停就一直停着'); assert.deepEqual(await ev(`[...${LAYER}.querySelectorAll('[data-row]')].map(n=>n.textContent)`), ['真是够现实的']);
  await video.close();
});

test('停在进度条上：写着那一刻的台词；网上的片子不为小图多取数据', { skip, timeout: 90000 }, async () => {
  await video.ready('/film.mkv'); await video.sleep(1500);
  const asked = await ev("performance.getEntriesByType('resource').length"), box = await ev(BOX('.vp-seek')), players = await ev("document.querySelectorAll('video').length");
  await video.mouse('mouseMoved', box.left + box.width * 21.5 / 40, (box.top + 12)); await video.sleep(600);
  assert.equal(await ev("document.querySelector('.vp-at p').textContent"), '人生のほうが長いんだ');
  assert.equal(await ev("document.querySelector('.vp-at time').textContent"), '0:21');
  assert.equal(await ev("document.querySelector('.vp-thumb').hidden"), true, '没放到过的地方没有小图');
  assert.equal(await ev("performance.getEntriesByType('resource').filter(one=>!/svc|svg/.test(one.name)).length") <= asked, true, '没有多要数据');
  assert.equal(await ev("document.querySelectorAll('video').length"), players);
  await video.mouse('mouseMoved', 400, 200);
});

test('停在进度条中段：卡片让到字幕上面，字幕不动', { skip, timeout: 60000 }, async () => {
  await video.ready('/film.mkv');
  const texts = `[...${LAYER}.querySelectorAll('.sentence-text,[data-row]')].filter(n=>n.textContent.trim()).map(n=>(b=>({left:b.left,top:b.top,right:b.right,bottom:b.bottom}))(n.getBoundingClientRect()))`;
  const before = await ev(texts), bar = await ev(BOX('.vp-seek')); assert.equal(before.length, 2);
  for (const share of [0.1, 0.45, 0.5, 0.52, 0.55, 0.9]) {
    await video.mouse('mouseMoved', bar.left + bar.width * share, bar.top + 12); await video.sleep(150);
    const card = await ev(BOX('.vp-at')); assert.ok(card.width > 0 && card.top >= 0);
    for (const line of before) assert.ok(card.right <= line.left || card.left >= line.right || card.bottom <= line.top || card.top >= line.bottom, `${share}：卡片 ${JSON.stringify(card)} 盖住字幕 ${JSON.stringify(line)}`);
    if (share === 0.1) assert.ok(bar.top - card.bottom < 24, '旁边没有字幕就贴着进度条');
    assert.deepEqual(await ev(texts), before, '字幕一直在原处');
  }
  await video.mouse('mouseMoved', 400, 200); await video.sleep(200);
});

/* 画面上的每一行：写什么、在哪里，从上到下 */
const LINES = `[...${LAYER}.querySelectorAll('.sentence-text,[data-row]')].map(n=>{const b=n.getBoundingClientRect(),c=getComputedStyle(n);return {key:n.dataset.row||'main',lang:n.lang,text:n.querySelector('.char-token')?[...n.querySelectorAll('.char-token')].map(x=>x.dataset.char||x.textContent).join(''):n.textContent,size:parseFloat(c.fontSize),opacity:Number(c.opacity),left:b.left,top:b.top,right:b.right,bottom:b.bottom}}).filter(one=>one.text.trim()&&one.bottom>one.top).sort((a,b)=>a.top-b.top)`;
const screen = (width, height) => video.edge.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
const item = name => `[...document.querySelectorAll('.vp-menu [data-tick]')].find(one=>one.textContent===${JSON.stringify(name)})`;
const shownNames = "[...document.querySelectorAll('.vp-pick .vp-item')].map(one=>one.textContent)";

test('菜单从自己的按钮上长出来：底边挨着按钮、按钮在菜单宽度里；进二级页底边不动；字幕不动', { skip, timeout: 90000 }, async () => {
  await video.ready('/film.mkv');
  try {
    for (const [width, height] of [[1280, 720], [1920, 1080], [2560, 1440]]) {
      await screen(width, height); await video.sleep(500); await ev("document.querySelector('.vp-row [data-vp=episodes]').hidden=false"); const before = await ev(LINES); assert.equal(before.length, 2);
      for (const name of ['subtitles', 'speed', 'episodes']) {
        const button = `.vp-row [data-vp=${name}]`, say = `${width} ${name}`; await ev(`document.querySelector('${button}').click()`); await video.sleep(260);
        const near = async () => {
          const menu = await ev(BOX('.vp-menu')), own = await ev(BOX(button)), gap = own.top - menu.bottom, middle = own.left + own.width / 2;
          assert.ok(gap >= 8 && gap <= 12.5, `${say}：离按钮 ${gap}`); assert.ok(middle > menu.left && middle < menu.right, `${say}：按钮不在菜单宽度里`); assert.ok(menu.top >= 0 && menu.left >= 0 && menu.right <= width, say);
          for (const line of before) assert.ok(menu.left >= line.right || menu.right <= line.left || menu.top >= line.bottom || menu.bottom <= line.top, `${say}：菜单盖住字幕`);
          assert.deepEqual(await ev(LINES), before, `${say}：字幕挪了`); return menu;
        };
        const menu = await near(), by = width === 2560 ? 1.25 : 1, [x, y] = (await ev("getComputedStyle(document.querySelector('.vp-menu')).transformOrigin")).split(' ').map(parseFloat), own = await ev(BOX(button));
        assert.ok(Math.abs(menu.left + x * by - own.left - own.width / 2) < 2 && y * by > menu.bottom - menu.top, `${say}：从按钮那里展开`);
        if (name === 'subtitles') for (const page of ['audio', 'translate']) { await ev(`document.querySelector('.vp-menu [data-page="${page}"]').click()`); await video.sleep(80); assert.ok(Math.abs((await near()).bottom - menu.bottom) < 1, '二级页底边不动'); await ev("document.querySelector('.vp-menu header [data-page]').click()"); }
        await key('Escape'); assert.ok(await ev("document.querySelector('.vp-menu').hidden"), 'Esc 收起');
      }
    }
  } finally { await ev("document.querySelector('.vp-row [data-vp=episodes]').hidden=true"); await video.edge.send('Emulation.clearDeviceMetricsOverride'); await video.sleep(400); }
});

test('想显示几种语言就勾几种：拖着排顺序，能学的每一行都点得动，只看第一行切得回来，关掉再开还记得', { skip, timeout: 110000 }, async () => {
  await video.ready('/film.mkv');
  await key('c'); await video.until("!document.querySelector('.vp-menu').hidden", '菜单');
  const names = await ev("[...document.querySelectorAll('.vp-menu [data-tick]')].map(one=>one.textContent)");
  assert.deepEqual(names, ['日语', '中文', '英语', '韩语', '中文 · 自动翻译'], '有哪些就列哪些，名字不重复');
  for (const name of ['英语', '韩语']) { await ev(`${item(name)}.click()`); await video.until(`${shownNames}.includes('${name}')`, name); }
  await video.until(`${LINES}.length===4`, '四行'); const four = await ev(LINES);
  assert.deepEqual(four.map(one => one.lang), ['ja', 'zh-Hans', 'en', 'ko']); assert.ok(four[0].size > four[1].size * 1.5 && Math.abs(four[1].size - four[3].size) < 1, '第一行大，其余小一号');
  for (let n = 1; n < 4; n++) assert.ok(four[n].top >= four[n - 1].bottom - 8, `第 ${n + 1} 行没和上一行叠着 ${JSON.stringify(four)}`);
  /* 韩语拖到第二行 */
  const grip = n => ev(`(b=>({x:b.x+b.width/2,y:b.y+b.height/2}))(document.querySelectorAll('[data-grip]')[${n}].getBoundingClientRect())`), from = await grip(3), to = await grip(1);
  await video.mouse('mouseMoved', from.x, from.y); await video.mouse('mousePressed', from.x, from.y); for (const part of [0.3, 0.7, 1]) await video.mouse('mouseMoved', from.x, from.y + (to.y - from.y) * part); await video.mouse('mouseReleased', to.x, to.y);
  await video.until(`${shownNames}.join()==='日语,韩语,中文,英语'`, '菜单里的顺序'); assert.deepEqual((await ev(LINES)).map(one => one.lang), ['ja', 'ko', 'zh-Hans', 'en'], '画面上的顺序一样');
  await key('Escape');
  /* 每一行按自己的语言查；母语那一行点了不查 */
  const asked = [], call = video.service.call; video.service.call = (request, ms) => { const { message, context } = request; if (message?.type === 'learningRequest' && message.command === 'lookup_at_position') asked.push([context.studyLanguage || 'ja', message.args.text, context.translation]); return call(request, ms); };
  try {
    for (const [lang, want] of [['en', ['en', 'How mercenary.', '真是够现实的']], ['ko', ['ko', '계산적이네', '真是够现实的']], ['ja', ['ja', '現金なもんだ', '真是够现实的']]]) {
      const box = (await ev(LINES)).find(one => one.lang === lang); await video.click(box.left + 30, (box.top + box.bottom) / 2);
      await video.until(`!!${LAYER}.querySelector('.megulit-selection-card')`, lang + ' 的点词卡'); await video.sleep(500); assert.deepEqual(asked.at(-1), want);
      const card = await ev(`(b=>({top:b.top,bottom:b.bottom}))(${LAYER}.querySelector('.megulit-selection-card').getBoundingClientRect())`), all = await ev(`[...${LAYER}.querySelectorAll('.sentence-text .char-token,[data-row]')].filter(n=>n.textContent.trim()).map(n=>n.getBoundingClientRect().top)`); assert.ok(card.top >= 0 && card.bottom <= Math.min(...all), `${lang}：点词卡不盖住任何一行 ${JSON.stringify({ card, all })}`); assert.equal(await ev(`${V}.paused`), true);
      await key('Escape'); await video.until(`!${LAYER}.querySelector('.megulit-selection-card')`, '关了'); await video.sleep(300); await ev(`${V}.pause()`);
    }
    const count = asked.length, own = (await ev(LINES)).find(one => one.lang === 'zh-Hans'); await video.click(own.left + 30, (own.top + own.bottom) / 2); await video.sleep(500); assert.equal(asked.length, count); await ev(`${V}.pause()`);
  } finally { video.service.call = call; }
  const hide = () => ev("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'h',code:'KeyH',altKey:true,bubbles:true,cancelable:true}))");
  await hide(); await video.until(`${LINES}.map(one=>one.lang).join()==='ja'`, '只看第一行'); await hide(); await video.until(`${LINES}.length===4`, '又是四行');
  await video.sleep(600); await video.close(); await video.open('/film.mkv'); await at(5.5); await ev(`${V}.pause()`);
  await video.until(`${LINES}.map(one=>one.lang).join()==='ja,ko,zh-Hans,en'`, '关掉再打开还是这四行');
});

test('平时藏着的一行停上去才显示；大小只改这一行', { skip, timeout: 60000 }, async () => {
  await video.ready('/film.mkv', { rows: FOUR });
  await key('c'); const line = await ev("document.querySelectorAll('.vp-pick')[3].dataset.key"); await ev(`document.querySelector('[data-page="line:${line}"]').click()`);
  const before = await ev(LINES); await ev("(()=>{const i=document.querySelector('[data-style=size]');i.value=100;i.dispatchEvent(new Event('input',{bubbles:true}))})()"); await video.sleep(700);
  const after = await ev(LINES), size = (list, lang) => list.find(one => one.lang === lang).size; assert.ok(size(after, 'en') > size(before, 'en') * 1.4); assert.equal(size(after, 'zh-Hans'), size(before, 'zh-Hans'));
  await ev("document.querySelector('[data-switch=peek]').click()"); await video.until("document.querySelector('[data-switch=peek]').ariaChecked==='true'", '开了'); await key('Escape'); await key('Escape');
  await video.mouse('mouseMoved', 300, 200); await ev(`${V}.play()`); await at(5.3); await video.until(`${LINES}.find(one=>one.lang==='en')?.opacity===0`, '放着的时候藏着'); assert.equal((await ev(LINES)).find(one => one.lang === 'ja').opacity, 1);
  const main = (await ev(LINES)).find(one => one.lang === 'ja'); await at(5.1); await video.mouse('mouseMoved', (main.left + main.right) / 2, main.top + 20); await video.until(`${LINES}.find(one=>one.lang==='en')?.opacity===1`, '停上去就出来', 3000);
  await video.mouse('mouseMoved', 300, 200); await at(5.5); await ev(`${V}.pause()`);
});

test('翻成十几种语言一起放：不重叠、不出画面、不盖住操作条，还能全部收起', { skip, timeout: 90000 }, async () => {
  await video.ready('/film.mkv', { rows: FOUR });
  await video.service.call({ action: 'settings_save', scope: 'translation', values: { provider: 'google' } });
  await key('c'); await ev("document.querySelector('[data-page=translate]').click()"); const all = await ev("[...document.querySelectorAll('.vp-menu [data-tick]')].map(one=>one.dataset.tick)"); assert.ok(all.length >= 12, all.join());
  for (const one of all) { await ev(`document.querySelector('[data-tick="${one}"]').click()`); await video.until(`document.querySelector('[data-tick="${one}"]').ariaChecked==='true'`, one); }
  await key('Escape'); await key('Escape'); await video.until(`${LINES}.length===${4 + all.length}`, '每种都翻出来', 30000); await video.sleep(300);
  const list = await ev(LINES), bar = await ev(BOX('.vp-bar')); assert.ok(list[0].top >= 0); assert.ok(list.at(-1).bottom <= bar.top + 12, JSON.stringify([list.at(-1), bar]));
  for (let n = 1; n < list.length; n++) assert.ok(list[n].top >= list[n - 1].bottom - 8, `${list[n].key} 和 ${list[n - 1].key} 叠着`);
  await key('c'); await ev("document.querySelector('[data-switch=none]').click()"); await video.until(`${LAYER}.body.classList.contains('is-none')`, '全部收起'); await ev("document.querySelector('[data-switch=none]').click()");
  await key('Escape');
});

test('台词列表：画面不缩，能搜，一点就收藏，还能撤销', { skip, timeout: 60000 }, async () => {
  await video.ready('/film.mkv');
  const wide = (await ev(BOX('.vp-video'))).width, size = () => ev(`getComputedStyle(${LAYER}.querySelector('.sentence-text')).fontSize`), font = await size();
  await key('l'); await video.until("document.querySelectorAll('.vp-panel [data-line]').length===3", '三句'); await video.sleep(400);
  assert.equal((await ev(BOX('.vp-video'))).width, wide); assert.equal(await size(), font, '字号不变');
  const panel = await ev(BOX('.vp-panel')), line = await ev(`${LAYER}.querySelector('.sentence-text').getBoundingClientRect().right`), bar = await ev(BOX('.vp-bar'));
  assert.ok(line <= panel.left && bar.right <= panel.left + 1, '字幕和操作条都让开列表');
  const find = text => ev(`(()=>{const i=document.querySelector('.vp-find input');i.value=${JSON.stringify(text)};i.dispatchEvent(new Event('input',{bubbles:true}));return [...document.querySelectorAll('.vp-panel li:not([hidden]) b')].map(b=>b.textContent)})()`);
  assert.deepEqual(await find('人生'), ['人生のほうが長いんだ']); assert.deepEqual(await find('够现实'), ['現金なもんだ'], '译文也搜得到'); assert.equal((await find('没有这句')).length, 0); assert.equal((await find('')).length, 3);
  const star = "document.querySelector('.vp-panel [data-star=\"1\"]')";
  await ev(`${star}.click()`); await video.until(`${star}.ariaPressed==='true'&&!!document.querySelector('.vp-toast button')`, '收藏了');
  await ev("document.querySelector('.vp-toast button').click()"); await video.until(`${star}.ariaPressed==='false'`, '撤销了');
  await key('l');
});

test('循环这一句、没人说话时快放、每句停一下', { skip, timeout: 90000 }, async () => {
  await video.ready('/film.mkv');
  await at(2.2); await key('r'); await video.sleep(4200);
  const now = await ev(`${V}.currentTime`); assert.ok(now >= 1.9 && now <= 4.6, `还在第一句里：${now}`); await key('r');
  await key('g'); await at(8.5); await video.until(`${V}.playbackRate===3`, '空着的地方快放', 3000);
  await video.until(`${V}.currentTime>19.5&&${V}.playbackRate===1`, '开口之前回到原速', 15000); assert.ok(await ev(`${V}.currentTime`) < 20.1, '没有切到话头'); await key('g');
  await at(5.2); await key('p'); await video.until(`${V}.paused`, '说完停下', 6000); assert.ok(Math.abs(await ev(`${V}.currentTime`) - 7) < 0.4); await key('p');
});

test('大屏幕上点词卡和控件一起放大，不盖住字幕、不出画面', { skip, timeout: 60000 }, async () => {
  await video.ready('/film.mkv');
  const open = async (width, height) => {
    await video.edge.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await video.sleep(600);
    const word = await ev(`(b=>({x:b.left+b.width/2,y:b.top+b.height/2}))(${LAYER}.querySelector('.sentence-text .char-token').getBoundingClientRect())`);
    await video.click(word.x, word.y); await video.until(`!!${LAYER}.querySelector('.megulit-selection-card')`, '点词卡'); await video.sleep(700);
    const found = await ev(`(()=>{const r=n=>(b=>({left:b.left,top:b.top,right:b.right,bottom:b.bottom,width:b.width}))(n.getBoundingClientRect()),c=${LAYER}.querySelector('.megulit-selection-card');return {card:r(c),own:c.offsetWidth,line:r(${LAYER}.querySelector('.sentence-text .char-token'))}})()`);
    await key('Escape'); await video.until(`!${LAYER}.querySelector('.megulit-selection-card')`, '关了'); await ev(`${V}.pause()`); return found;
  };
  try {
    const small = await open(1920, 1080), large = await open(2560, 1440);
    assert.ok(Math.abs(small.card.width - small.own) < 1); assert.ok(Math.abs(large.card.width - large.own * 1.25) < 1.5, JSON.stringify(large));
    for (const { card, line } of [small, large]) assert.ok(card.top >= 0 && card.left >= 0 && card.bottom <= line.top && line.top - card.bottom < 48, JSON.stringify({ card, line }));
  } finally { await video.edge.send('Emulation.clearDeviceMetricsOverride'); }
});
