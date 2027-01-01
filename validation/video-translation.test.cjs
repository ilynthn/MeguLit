// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 没有译文轨的片子，第二行的自动翻译。没装 Edge 时跳过。 */
const { test, before, after } = require('node:test'), assert = require('node:assert/strict');
const { stage, hasEdge, LAYER } = require('./helpers/video-stage.cjs');
const skip = !hasEdge && '没装 Edge';
const timed = text => Array.from({ length: 9 }, (_, at) => ({ start: 0.2 + at * 4, end: 4 + at * 4, text: text + (at + 1) }));
const OFFER = "document.querySelector('.vp-offer:not([hidden])')", SECOND = `(${LAYER}?.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent||'')`;
let video, sent = [];
before(async () => { if (hasEdge) video = await stage({ films: { '/en': ['en', timed('We should be going')], '/ja': ['ja', timed('今日はいい天気ですね')] },
  translate: async (text, options) => { sent.push([options.provider, options.sourceLanguage || 'ja', text]); return '译：' + text; } }); });
after(() => video?.stop());

test('日文字幕没有译文轨：不用选就有自动翻译', { skip, timeout: 120000 }, async () => {
  await video.open('/ja');
  await video.until(`${SECOND}.startsWith('译：今日はいい天気ですね')`, '日文的译文');
  assert.equal(await video.evaluate(`!!${OFFER}`), false); await video.close();
});

test('英文字幕没有译文轨、也没选过翻译服务：说清楚缺什么，点一下就出译文；没点以前一句也不发出去', { skip, timeout: 120000 }, async () => {
  sent = []; await video.open('/en');
  await video.until(`${OFFER}?.innerText.includes('翻译')`, '说明还没选翻译服务');
  assert.deepEqual(sent, [], '没选服务以前不发出去');
  await video.evaluate(`${OFFER}.querySelector('[data-vp=useGoogle]').click()`);
  await video.until(`${SECOND}.startsWith('译：We should be going')`, '英文的译文');
  assert.equal(await video.evaluate(`!!${OFFER}`), false, '提示收起'); assert.deepEqual(sent[0].slice(0, 2), ['google', 'en']);
  await video.close();
  /* 选过一次就记住：再打开直接有 */
  await video.open('/en?again'); await video.until(`${SECOND}.startsWith('译：We should be going')`, '再打开直接有译文');
  assert.equal(await video.evaluate(`!!${OFFER}`), false); await video.close();
});
