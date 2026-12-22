// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { joinWraps } = require('../core/translation-format.cjs');
test('a sentence the game box wrapped goes to the translator as one', () => {
  assert.equal(joinWraps('マニュアルの通りに自己紹介をしたあとで、少女の名前を尋ね\nる。'), 'マニュアルの通りに自己紹介をしたあとで、少女の名前を尋ねる。');
  assert.equal(joinWraps('駅から数えて九つ目の角を曲がると、その先は急な坂道になっ\nていた。'), '駅から数えて九つ目の角を曲がると、その先は急な坂道になっていた。');
  assert.match(fs.readFileSync(path.join(__dirname, '../services/reader.cjs'), 'utf8'), /translator\(\)\.translate\(joinWraps\(text\)/);
});
test('the author\'s own breaks stay', () => {
  for (const t of ['花が咲く\n鳥が歌う', '街は、とても静かだったと思う。\n白い息が、空へのぼっていく。', '今日はどこへ行こうかと考えていた\n「おはよう」', '一行だけ。', 'A long English row without an end\nand more'])
    assert.equal(joinWraps(t), t);
});
