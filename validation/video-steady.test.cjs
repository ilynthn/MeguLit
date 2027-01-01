// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 影视字幕不许上下动：逐帧量原文最后一行在哪，一路经过操作条出没、换句、译文晚到、没有译文、一行变两行、有没有注音、
   暂停、点词、开菜单，始终是同一条线。注音多大、离字多远也在这里量。没装 Edge 时跳过。 */
const { test, before, after } = require('node:test'), assert = require('node:assert/strict');
const { stage, hasEdge, sleep, V, LAYER } = require('./helpers/video-stage.cjs');
const skip = !hasEdge && '没装 Edge';
const SAYS = [['今日はいい天気ですね', '今天天气真好'], ['ここで待っていてほしいと\n昨日あなたに言いましたよね', '我昨天不是说了让你在这里等我吗'], ['うん、そうだよね', ''], ['駅の前で待っています', '我在车站前面等你']];
const LINES = Array.from({ length: 10 }, (_, at) => ({ start: 0.2 + at * 4, end: 4.1 + at * 4, text: SAYS[at % 4][0] }));
const READINGS = { 今日: 'キョウ', 天気: 'テンキ', 待っ: 'マッ', 昨日: 'キノウ', 言い: 'イイ', 駅: 'エキ', 前: 'マエ' };
const tokens = text => Object.entries(READINGS).filter(([surface]) => text.includes(surface)).sort((a, b) => text.indexOf(a[0]) - text.indexOf(b[0])).map(([surface, reading]) => ({ surface, reading, dictionaryForm: surface, partOfSpeech: '' }));
const SENTENCE = `${LAYER}.querySelector('.megulit-hook-reader .sentence-text')`, CN = `(${LAYER}.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent||'')`;
let video;
before(async () => { if (hasEdge) video = await stage({ films: { '/ja': ['ja', LINES] }, tokens,
  /* 机翻晚半秒才到，有一句一直没有 */
  translate: async text => { await sleep(500); return SAYS.find(one => one[0] === text)?.[1] || ''; } }); });
after(() => video?.stop());
const key = (name, code = name) => video.evaluate(`document.body.dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(name)},code:${JSON.stringify(code)},bubbles:true,cancelable:true}))`);

test('字幕停在一条线上：操作条、换句、译文、注音、暂停、点词、菜单都不挪动它', { skip, timeout: 120000 }, async () => {
  await video.open('/ja'); await video.until(`!!${SENTENCE}?.querySelector('[data-megulit-reading]')&&!!${CN}`, '第一句、注音和译文');
  /* 每画一帧量一次：最后一行字的底边，连同这一刻是什么情形 */
  await video.evaluate(`(()=>{const seen=window.__seen=[];window.__step='放着';(function look(){const s=${SENTENCE},t=s&&[...s.querySelectorAll('.char-token')].filter(x=>x.textContent.trim());
    if(t?.length){const b=t.map(x=>x.getBoundingClientRect()),low=Math.max(...b.map(r=>r.bottom)),tops=new Set(b.map(r=>Math.round(r.top/8)));seen.push([window.__step,Math.round(low*10)/10,tops.size>1?'两行':'一行',s.querySelector('[data-megulit-reading]')?'有注音':'没注音',${CN}?'有译文':'没译文',document.querySelector('.vp').classList.contains('is-awake')?'有操作条':'没操作条'])}
    requestAnimationFrame(look)})()})()`);
  const step = name => video.evaluate(`window.__step=${JSON.stringify(name)}`), bar = on => video.until(`document.querySelector('.vp').classList.contains('is-awake')===${on}`, on ? '操作条出来' : '操作条收起', 8000);
  await step('换句'); await video.evaluate(`${V}.playbackRate=2`);
  for (let at = 0; at < 3; at++) { await video.mouse('mouseMoved', 700 + at * 40, 300); await bar(true); await bar(false); }
  await video.evaluate(`${V}.playbackRate=1`);
  await step('暂停'); await key(' '); await video.until(`${V}.paused`, '停了'); await sleep(400);
  await step('菜单'); await key('c'); await video.until("!document.querySelector('.vp-menu').hidden", '菜单'); await sleep(300); await key('Escape'); await sleep(200);
  await step('点词'); await key(' '); await video.until(`!${V}.paused&&${SENTENCE}?.textContent.includes('待')`, '有一句能点的');
  const word = await video.evaluate(`(()=>{const o=document.querySelector('iframe.mg-lookup-host').getBoundingClientRect(),r=[...${SENTENCE}.querySelectorAll('.char-token')].find(x=>x.textContent==='待').getBoundingClientRect();return [o.x+r.x+r.width/2,o.y+r.y+r.height/2]})()`);
  await video.click(...word); await video.until(`${V}.paused`, '点词就停'); await sleep(600);
  const seen = await video.evaluate('window.__seen'), met = new Set(seen.flatMap(one => one.slice(2)));
  for (const what of ['一行', '两行', '有注音', '没注音', '有译文', '没译文', '有操作条', '没操作条']) assert.ok(met.has(what), '要经过：' + what);
  const places = {}; for (const [name, low, ...how] of seen) (places[low] ??= new Set()).add([name, ...how].join(' '));
  const lows = Object.keys(places).map(Number), moved = Math.max(...lows) - Math.min(...lows);
  assert.ok(moved <= 0.5, `原文上下动了 ${moved} 像素：` + JSON.stringify(Object.fromEntries(Object.entries(places).map(([low, how]) => [low, [...how].slice(0, 3)]))));
});

test('注音是字的四成多，贴着自己那一行的字', { skip, timeout: 120000 }, async () => {
  await video.evaluate(`(()=>{const s=document.querySelector('.vp-seek');s.value=5.5/${V}.duration*Number(s.max);s.dispatchEvent(new Event('change'))})()`);
  await video.until(`${SENTENCE}?.textContent.includes('昨日')&&${SENTENCE}.querySelectorAll('[data-megulit-reading]').length>=3`, '两行带注音的那一句');
  const list = await video.evaluate(`[...${SENTENCE}.querySelectorAll('[data-megulit-reading]')].map(base=>{const w=base.ownerDocument.defaultView,before=w.getComputedStyle(base,'::before'),glyph=base.firstElementChild.getBoundingClientRect(),size=parseFloat(w.getComputedStyle(base.firstElementChild).fontSize),box=base.getBoundingClientRect(),low=box.top+parseFloat(before.top),ruby=parseFloat(before.fontSize),middle=(glyph.top+glyph.bottom)/2;
    return {ratio:ruby/size,gap:(middle-size/2-low)/size,top:low-ruby,bottom:low,middle,size}})`);
  for (const one of list) { assert.ok(one.ratio >= 0.38 && one.ratio <= 0.46, '大小 ' + one.ratio); assert.ok(one.gap >= -0.04 && one.gap <= 0.08, '离字 ' + one.gap); }
  /* 第二行的注音离上一行的字，比离自己的字远 */
  const rows = [...new Set(list.map(one => Math.round(one.middle)))].sort((a, b) => a - b); assert.equal(rows.length, 2);
  const lower = list.find(one => Math.round(one.middle) === rows[1]), above = lower.top - (rows[0] + lower.size / 2), own = lower.middle - lower.size / 2 - lower.bottom;
  assert.ok(above >= own * 2, `离上一行 ${above}，离自己 ${own}`);
  const tall = await video.evaluate(`(()=>{const own=[...${LAYER}.querySelectorAll('.megulit-hook-reader .sentence-text,.megulit-hook-reader .megulit-cn-row')].map(x=>x.getBoundingClientRect()).filter(r=>r.width&&r.height);return (Math.max(...own.map(r=>r.bottom))-Math.min(...own.map(r=>r.top)))/innerHeight})()`);
  assert.ok(tall < 0.25, '两行原文加译文占画面 ' + tall); await video.close();
});
