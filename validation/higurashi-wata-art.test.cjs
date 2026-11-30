// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Reader } = require('../services/reader.cjs');
const Profiles = require('../core/profiles/index.cjs');

test('the four opening pictures show their preset Japanese readings and Chinese and clear on exit', async () => {
 const r = Object.create(Reader.prototype), events = [];
 r.runtime = {emit:(_, message) => events.push(message)};
 r.gal = {profile:Profiles.profileFor({exe:'HigurashiEp02.exe', steamAppId:'410890'})};
 r.targetLanguage = () => 'zh';
 r.localTranslation = () => '';
 r.chainTranslate = async () => ({text:''});
 r.baseOptions = () => ({});
 r.zeroLatencyEnabled = () => false;
 r.embedCached = () => {};
 const samples = [
  ['あなたの乾きを癒せない。','我无法解你的渴。','乾き','かわき'],
  ['この物語はフィクションです。','本故事纯属虚构。','物語','ものがたり'],
  ['昭和58年初夏','昭和五十八年初夏','初夏','しょか'],
  ['～最多可能性～','～ 最多的可能性 ～','可能性','かのうせい']
 ];
 for (const [text, zh, word, kana] of samples) {
  const row = {text,x:100,y:120,w:450,h:32};
  const m = {type:'artText',source:'ocr',id:2,visible:true,foreign:text.includes('最多')||text.includes('58'),rows:[row],text,sw:1280,sh:720};
  await r.artText(m);
  assert.equal(events.at(-1)?.translation, zh);
  assert.equal(events.at(-1).rows[0].ruby[word], kana);
  await r.artText({...m,visible:false,rows:[]});
  assert.equal(events.at(-1).visible, false);
 }
});
