// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { joinWraps } = require('../core/translation-format.cjs');
test('a sentence the game box wrapped goes to the translator as one', () => {
  assert.equal(joinWraps('マニュアルの通りに自己紹介をしたあとで、少女の名前を尋ね\nる。'), 'マニュアルの通りに自己紹介をしたあとで、少女の名前を尋ねる。');
  assert.equal(joinWraps('駅から数えて九つ目の角を曲がると、その先は急な坂道になっ\nていた。'), '駅から数えて九つ目の角を曲がると、その先は急な坂道になっていた。');
});
/* source.joinWraps: only a game whose profile asks for it (a KiriKiri, NScripter, Ren'Py or Unity game nobody calibrated: there the sentence comes from the
   rows the engine laid out) has its wraps joined; every
   other game sends the line with its breaks, as before */
test('source.joinWraps decides what the translator gets: off sends the rows as they are, on sends one sentence', () => {
  const src = fs.readFileSync(path.join(__dirname, '../services/reader.cjs'), 'utf8');
  const call = /translator\(\)\.translate\((require\('\.\.\/core\/profiles\/index\.cjs'\)\.get\(this\.gal\?\.hooks\?\.profile,'source\.joinWraps',false\)===true\?joinWraps\(text,this\.gal\?\.placement\?\.wraps\?\.\(text\)\):text),opts/.exec(src);
  assert.ok(call, 'the reader picks the text it translates by the profile switch');
  const Profiles = require('../core/profiles/index.cjs'), { seededFor } = require('./helpers/kirikiri-seeded.cjs');
  const sent = profile => new Function('require', 'joinWraps', 'text', 'return ' + call[1].replace('this.gal?.hooks?.profile', 'arguments[3]').replace('this.gal', 'arguments[4]'))(require.bind(null), joinWraps, 'マニュアルの通りに自己紹介をしたあとで、少女の名前を尋ね\nる。', profile);
  /* require from this file: the expression names ../core/profiles/index.cjs relative to services/, which is the same depth */
  for (const p of [Profiles.profileFor({}), seededFor('renpy'), seededFor('unity'), seededFor('kirikiri'), seededFor('nscripter')])
    assert.equal(sent(p), 'マニュアルの通りに自己紹介をしたあとで、少女の名前を尋ね\nる。', p.engine + ' ' + p.layers);
  for (const engine of ['kirikiri', 'nscripter', 'renpy', 'unity']) assert.equal(sent(Profiles.profileFor({ engine })), 'マニュアルの通りに自己紹介をしたあとで、少女の名前を尋ねる。', engine);
});
test('the author\'s own breaks stay', () => {
  for (const t of ['花が咲く\n鳥が歌う', '街は、とても静かだったと思う。\n白い息が、空へのぼっていく。', '今日はどこへ行こうかと考えていた\n「おはよう」', '一行だけ。', 'A long English row without an end\nand more'])
    assert.equal(joinWraps(t), t);
});
/* 2026-12-25 blind run of a KiriKiri game (804 x 604): lines follow one another in the same row, so the first row of a line can be two characters
   long and still have been ended by the window's edge */
test('a line that starts in the middle of a row is joined where the window ended it, and an author\'s short row is not', () => {
  const { OverlayPlacement } = require('../core/overlay-placement.cjs'), Profiles = require('../core/profiles/index.cjs');
  const p = new OverlayPlacement(() => {}); p.profile = Profiles.profileFor({ engine: 'kirikiri' }); p.client = [804, 604];
  let y = 107; const at = (x, text) => { const rects = []; for (const row of text.split('\n')) { for (const c of row) { if (c !== '　') rects.push([x, y, 24, 24]); x += 24; } x = 40; y += 29; } y -= 29; return rects; };
  const line = (id, x, text) => p.rows({ id, text, rects: at(x, text) });
  const first = '　十月もなかばを過ぎたばかりだというのに、その日は北寄りの\n強かった。';
  line('krkr:1', 40, first); assert.equal(p.wraps(first), null, 'nothing has shown the width yet');
  const people = '人々\nは砂や埃に目を細め、追い立てられるように家路を急いでいる。';
  y = 165; line('krkr:2', 664, people);
  assert.equal(joinWraps(people, p.wraps(people)), people.replace('\n', ''));
  y = 252; const poem = '花が咲く\n鳥が歌う'; line('krkr:3', 40, poem);
  assert.equal(joinWraps(poem, p.wraps(poem)), poem);
  y = 340; const stopped = '街はとても静かだったと思って\n白い息をのぼらせている'; line('krkr:4', 40, stopped);
  assert.equal(joinWraps(stopped, p.wraps(stopped)), stopped, 'the author ended the row with room left');
});
