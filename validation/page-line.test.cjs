// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A page of the game opened over the line whose own text was read before the picture showed the page (core/page-line.cjs). */
const test = require('node:test'), assert = require('node:assert/strict');
const { profileFor } = require('../core/profiles/index.cjs'), { live } = require('./helpers/engine-body-live.cjs'), { GalNative } = require('../core/gal-native.cjs');
const { parseChars } = require('../core/text-paths.cjs');

const LINE = '「私は浮かれない、愚かな群衆とは違うのよ！」', PAGE = 'スライダー背景スライダータブ'.repeat(20), NEXT = '「ああそうだよ悪いか！！」';
const box = (line, text, gone) => parseChars('ToMe_CHARS engine=krkr line=' + line + ' hidden=' + (gone ? 0 : 1) + ' sw=800 sh=600 vx=0 vy=0 vw=0 vh=0 n=' + (gone ? 0 : text.length) +
  ' rects=' + (gone ? '' : [...text].map((c, i) => [185 + i * 20, 476, 20, 23].join()).join(';')) + ' text=' + (gone ? '' : text));

function game(t, exe = 'Z:/no/game.exe') {
  const g = live(t, profileFor({ engine: 'kirikiri', exe })), gal = Object.assign(Object.create(GalNative.prototype), { hooks: g.hook, placement: g.place, state: {}, send() {} });
  let now = 100000; g.hook.now = () => now;
  const at = ms => { now = ms; };
  const read = text => g.hook.emitSource(text, 'live', '', 0, { type: 'hookSource' });
  const page = (visible, inputAt) => gal.visualEvent({ type: 'dialogScene', visible, box: true, page: true, inputAt });
  const drawn = (line, text) => g.place.hook(box(line, text));
  drawn(1, '「前の台詞」'); g.place.hook(box(1, '', true)); /* this game says when a line leaves its page */
  read(LINE); drawn(2, LINE); return { ...g, at, read, page, drawn, line: () => g.hook.lastSource };
}

test('back from the settings the line that is still in the box is read again, not the names of the controls', t => {
  const g = game(t); g.at(110200); g.read(PAGE); assert.equal(g.line(), PAGE);
  g.at(110450); g.page(false, 110100); g.at(120000); g.page(true, 119800);
  assert.equal(g.line(), LINE);
});

test('a line the story wrote while the page was up stays; so does one that was read before the page was opened', t => {
  const g = game(t); g.at(110200); g.read(PAGE); g.at(110450); g.page(false, 110100);
  g.at(115000); g.place.hook(box(2, '', true)); g.read(NEXT); g.drawn(3, NEXT); g.at(120000); g.page(true, 119800); assert.equal(g.line(), NEXT);
  const early = game(t); early.at(105000); early.read(NEXT); early.at(110450); early.page(false, 110100); early.at(120000); early.page(true, 119800); assert.equal(early.line(), NEXT);
});

test('a line says which page of the game was known when it was told of, so that the bridge knows one that crossed with the page', t => {
  const sent = [], gal = Object.assign(Object.create(GalNative.prototype), { stopped: false, preferences: {}, state: { bound: true }, process: { stdin: { writable: true, write: line => { sent.push(JSON.parse(line)); return true; } } } });
  gal.send({ type: 'dialogSceneLine' }); gal.sceneTold = 110100; gal.send({ type: 'dialogSceneLine' });
  assert.deepEqual(sent.map(m => m.scene), [undefined, 110100]);
});
