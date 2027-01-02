// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31 (owner: 复习翻到答案面，读音、释义、例句叠在一起，评分按钮下面的时间被横线穿过) On the real review page no part of a card lies on
   another one, whatever the window, the length of the meanings and the sentence, with or without a picture. */
const test = require('node:test'), assert = require('node:assert/strict');
let chromium; try { ({chromium} = require('./helpers/playwright.cjs')); } catch {}
const {serve, openCard, settle, parts, overlaps, spilled, cardFrame} = require('./helpers/anki-review-page.cjs'), M = require('../web/anki-hud-model.js');

const MEANINGS = ['安全；牢靠；稳妥；无虑；没问题；没关系', '确实；必然；无疑', '不用了；谢了；算了', '大丈夫；堂堂正正的男子汉', '结实；耐用', '可靠；可以放心', '有把握', '（口语）委婉地拒绝'];
const SENTENCE = '「……<b class="tm-hl"><ruby>大丈夫<rt>だいじょうぶ</rt></ruby></b>、<ruby>僕<rt>ぼく</rt></ruby>はこの<ruby>世界<rt>せかい</rt></ruby>でも<ruby>先輩<rt>せんぱい</rt></ruby>のそばにずっといるからね」';
const card = (lines, {long = false, image} = {}) => ({meanings:MEANINGS.slice(0, lines), sentence:long ? SENTENCE.repeat(4) : SENTENCE,
  translation:'「……没关系，在这个世界里我也会一直陪在前辈身边的」'.repeat(long ? 4 : 1), source:'例文', ...(image === '' && {image})});
const CARDS = {'一行释义':card(1), '四行释义':card(4), '八行释义':card(8), '八行释义、长例句':card(8, {long:true}), '四行释义、没有图':card(4, {image:''}), '长例句、没有图':card(8, {long:true, image:''})};
const LEAST = {'单词':20, '读音':13, '释义':13, '例句':17, '译文':11, '按钮':9};

async function check(page, label, wanted) {
  const look = async where => {
    const list = await parts(page);
    assert.deepEqual(overlaps(list), [], label + where); assert.deepEqual(spilled(list), [], label + where + '：文字超出按钮');
    for (const q of list) { const least = LEAST[q.name.slice(0, 2)]; if (least && q.font) assert.ok(q.font >= least, `${label}${where}：${q.name}只有 ${q.font.toFixed(1)}px`); }
    return new Set(list.map(q => q.name));
  };
  const seen = await look(''), frame = cardFrame(page);
  const room = await frame.evaluate(() => { const s = document.querySelector('#hud-stage'); return getComputedStyle(s).overflowY === 'auto' ? s.scrollHeight - s.clientHeight : 0; });
  /* a card too tall for the window: every part can be scrolled to, and nothing lies on anything on the way */
  for (let y = 0; y < room;) { y = Math.min(room, y + 90); await frame.evaluate(to => { document.querySelector('#hud-stage').scrollTop = to; }, y); await page.waitForTimeout(80); for (const name of await look('，滚到 ' + y)) seen.add(name); }
  for (const name of wanted) assert.ok(seen.has(name), label + '：看不到' + name);
  if (room) await frame.evaluate(() => { document.querySelector('#hud-stage').scrollTop = 0; });
}
const wantedOf = c => ['单词', '读音', '释义', '例句', '译文', ...(c.image === '' ? [] : ['图'])];

test('review card: nothing lies on anything else', {skip:!chromium && 'playwright-core not installed', timeout:180000}, async t => {
  const site = await serve(), browser = await chromium.launch({channel:'msedge', headless:true});
  t.after(async () => { await browser.close(); site.close(); });
  const open = async ([width, height]) => { const context = await browser.newContext({viewport:{width, height}, reducedMotion:'reduce'}); return context.newPage(); };
  await Promise.all([[1280, 820], [1920, 1080], [2560, 1440], [920, 720]].map(size => t.test(size.join('×'), async () => {
    const page = await open(size);
    for (const [name, c] of Object.entries(CARDS)) {
      await openCard(page, site.url, c, {testBuild:'测试版'}); await check(page, name, wantedOf(c));
      await page.evaluate(() => document.querySelector('[data-fit]').click()); await settle(page); await check(page, name + '，原始大小', wantedOf(c));
    }
  })));
  await Promise.all(Object.keys(M.PRESETS).map(name => t.test('ready layout ' + name, async () => {
    const page = await open([1280, 820]);
    for (const lines of [1, 8]) { await openCard(page, site.url, card(lines), {layout:M.preset(name)}); await check(page, name + ' ' + lines, wantedOf(card(lines))); }
  })));
  await t.test('blocks the user placed stay where they are', async () => {
    const page = await open([1280, 820]), layout = {...M.preset('classic'), example:{x:10, y:30, w:80, h:14}, shot:{x:30, y:50, w:40, h:34}};
    await openCard(page, site.url, card(8), {layout}); await check(page, '拖过例句和图', ['单词', '读音', '释义', '例句', '图']);
    const at = await cardFrame(page).evaluate(() => Object.fromEntries(['example', 'shot'].map(id => { const q = document.querySelector('[data-hud=' + id + ']').getBoundingClientRect(); return [id, {x:q.x / innerWidth * 100, y:q.y / innerHeight * 100, w:q.width / innerWidth * 100, h:q.height / innerHeight * 100}]; })));
    for (const id of ['example', 'shot']) for (const k of ['x', 'y', 'w', 'h']) assert.ok(Math.abs(at[id][k] - layout[id][k]) < .2, `${id}.${k}: ${at[id][k]}`);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('megulit-anki-hud')).layout); assert.deepEqual(saved, layout, 'the saved layout is not rewritten');
    /* 调整布局 shows every saved box as it is, also one a long card had moved; leaving it brings the card back */
    const example = () => cardFrame(page).evaluate(() => { const q = document.querySelector('[data-hud=example]').getBoundingClientRect(); return Math.round(q.y / innerHeight * 1000) / 10; });
    await openCard(page, site.url, card(8)); const shown = await example(); assert.ok(shown > 30);
    await page.evaluate(() => document.querySelector('[data-hud-layout]').click()); await settle(page); assert.equal(await example(), M.LAYOUT.example.y);
    await page.evaluate(() => document.querySelector('[data-hud-layout]').click()); await settle(page); assert.equal(await example(), shown);
  });
});
/* CI, 2027-01-02: 「四行释义」 at 2560×1440 was measured before the card had its first frame, and every part lay on every other one. The card is laid
   out in an animation frame; a busy machine gives none for longer than the page's sizes were watched */
test('a machine that is slow to draw a frame: the card is measured once it is laid out', {skip:!chromium && 'playwright-core not installed', timeout:120000}, async t => {
  const site = await serve(), browser = await chromium.launch({channel:'msedge', headless:true});
  t.after(async () => { await browser.close(); site.close(); });
  const page = await (await browser.newContext({viewport:{width:1280, height:820}, reducedMotion:'reduce'})).newPage();
  await page.addInitScript(() => { if (window === window.top) return; const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = fn => raf(() => setTimeout(() => fn(performance.now()), 700)); });
  await openCard(page, site.url, card(4)); await check(page, '四行释义', wantedOf(card(4)));
});
test('which blocks count as placed by the user', () => {
  assert.deepEqual(M.moved(M.cleanLayout({})), []);
  for (const name of Object.keys(M.PRESETS)) assert.deepEqual(M.moved(M.preset(name)), []);
  assert.deepEqual(M.moved(M.cleanLayout({info:{x:5, y:16.5, w:90, h:10}})), [], 'the default from before 读音 and 释义 were two blocks');
  assert.deepEqual(M.moved({...M.preset('split'), word:{x:50, y:10, w:39, h:15}}), ['word']);
});
