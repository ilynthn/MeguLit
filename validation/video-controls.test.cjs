// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 播放页的操作：进度条上的小图和台词、字幕菜单、台词列表、一句一句地听、收藏一句。真实页面在无头 Edge 里点。 */
const assert = require('node:assert/strict'), { test, before, after } = require('node:test'), path = require('node:path'), { pathToFileURL } = require('node:url');
const { stage, hasEdge, V, LAYER } = require('./helpers/video-stage.cjs');
const skip = hasEdge ? false : '没有 Edge';
/* 三句话：前两句挨着，第二句后面空十几秒 */
const say = list => [[2, 4], [5, 7], [20, 22]].map(([start, end], at) => ({ start, end, text: list[at] }));
const FILM = { '/film.mkv': [['ja', say(['王都が見えてきたね', '現金なもんだ', '人生のほうが長いんだ'])], ['zh', say(['看得到王都了呢', '真是够现实的', '今后的人生还很长'])], ['en', say(['I can see the capital.', 'How mercenary.', 'Life is longer.'])]] };
let video;
before(async () => { if (!skip) video = await stage({ films: FILM, seconds: 40 }); });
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
  const call = video.service.call; let go; const wait = new Promise(done => { go = done; });
  video.service.call = async (request, ms) => { if (request.action === 'video_play') await wait; return call(request, ms); };
  const opened = video.open('/film.mkv');
  try { await video.until("getComputedStyle(document.querySelector('.vp-opening')).visibility==='visible'&&document.querySelector('.vp-opening b').textContent==='film'", '还没开始放就有片名', 8000); }
  finally { go(); video.service.call = call; await opened; }
  await video.until("getComputedStyle(document.querySelector('.vp-opening')).visibility==='hidden'", '放起来就收掉'); await video.close();
});

test('停在进度条上：写着那一刻的台词；网上的片子不为小图多取数据', { skip, timeout: 90000 }, async () => {
  await video.open('/film.mkv'); await video.until(`${LAYER}?.querySelector('.megulit-hook-reader')`, '字幕层');
  await at(5.5); await ev(`${V}.pause()`); await video.sleep(1500);
  const asked = await ev("performance.getEntriesByType('resource').length"), box = await ev(BOX('.vp-seek')), players = await ev("document.querySelectorAll('video').length");
  await video.mouse('mouseMoved', box.left + box.width * 21 / 40, (box.top + 12)); await video.sleep(600);
  assert.equal(await ev("document.querySelector('.vp-at p').textContent"), '人生のほうが長いんだ');
  assert.equal(await ev("document.querySelector('.vp-at time').textContent"), '0:21');
  assert.equal(await ev("document.querySelector('.vp-thumb').hidden"), true, '没放到过的地方没有小图');
  assert.equal(await ev("performance.getEntriesByType('resource').filter(one=>!/svc|svg/.test(one.name)).length") <= asked, true, '没有多要数据');
  assert.equal(await ev("document.querySelectorAll('video').length"), players);
  await video.mouse('mouseMoved', 400, 200);
});

test('字幕菜单：一种语言一组，名字不重复，选的时候不盖住字幕', { skip, timeout: 60000 }, async () => {
  await key('c'); await video.until("!document.querySelector('.vp-menu').hidden", '菜单'); await video.sleep(300);
  const menu = await ev(BOX('.vp-menu')), line = await ev(`(b=>({top:b.top,right:b.right}))(${LAYER}.querySelector('.sentence-text').getBoundingClientRect())`);
  assert.ok(menu.bottom <= line.top || menu.left >= line.right, `菜单 ${JSON.stringify(menu)} 压在字幕 ${JSON.stringify(line)} 上`);
  await at(5.2); await video.until(`!${LAYER}.querySelector('.sentence-text')?.textContent.trim()`, '说完了'); await video.sleep(200);
  assert.deepEqual(await ev(BOX('.vp-menu')), menu, '换句时菜单不跟着挪'); await ev(`${V}.pause()`);
  await ev("document.querySelector('[data-page=assist]').click()");
  const names = await ev("[...document.querySelectorAll('.vp-menu [data-pick]')].map(b=>b.textContent)");
  assert.equal(new Set(names).size, names.length, names.join()); assert.equal(names[0], '中文', '自己的语言排第一');
  await key('Escape'); assert.ok(await ev("!!document.querySelector('.vp-modes')"), 'Esc 先回上一层'); await key('Escape'); assert.ok(await ev("document.querySelector('.vp-menu').hidden"));
});

test('台词列表：画面不缩，能搜，一点就收藏，还能撤销', { skip, timeout: 60000 }, async () => {
  await at(5.5); await ev(`${V}.pause()`); await video.sleep(300);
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
  await at(2.2); await key('r'); await video.sleep(4200);
  const now = await ev(`${V}.currentTime`); assert.ok(now >= 1.9 && now <= 4.6, `还在第一句里：${now}`); await key('r');
  await key('g'); await at(8.5); await video.until(`${V}.playbackRate===3`, '空着的地方快放', 3000);
  await video.until(`${V}.currentTime>19.5&&${V}.playbackRate===1`, '开口之前回到原速', 15000); assert.ok(await ev(`${V}.currentTime`) < 20.1, '没有切到话头'); await key('g');
  await at(5.2); await key('p'); await video.until(`${V}.paused`, '说完停下', 6000); assert.ok(Math.abs(await ev(`${V}.currentTime`) - 7) < 0.4); await key('p');
});
