// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-unity-ruby-'));
process.env.MEGULIT_ROOT = process.env.MEGULIT_WORK = root;
/* a game reading is used on another line only when the dictionary or a name bears it out (realReading) */
const dictionary=path.join(root,'runtime','dictionaries');fs.mkdirSync(dictionary,{recursive:true});
fs.writeFileSync(path.join(dictionary,'jmdict.json'),JSON.stringify(Object.entries({桜:['さくら'],羽:['はね','は','ば'],山:['やま'],田:['た']}).map(([spelling,readings],id)=>({id,spellings:[spelling],readings}))));
test.after(() => fs.rmSync(root, {recursive:true, force:true}));

const {source} = require('../services/original-engines/naninovel-rows.cjs');
const {withGameRuby} = require('../core/furigana.js');
const {extractSourceRuby} = require('../core/source-ruby.cjs');
const {GameRuby} = require('../core/game-ruby.cjs');
const utage = require('../services/original-engines/utage.cjs');
const sentence = '<ruby="さくらば">桜羽</ruby>エマは周囲の悪意に[br]耳を塞ぎたかった。';

test('Naninovel renders the game reading above the surname without its attribute delimiters', () => {
  const row = source('Chapter01', sentence).records[0];
  assert.equal(row.text, '桜羽エマは周囲の悪意に\n耳を塞ぎたかった。');
  const expected = {start:0, end:2, reading:'さくらば'};
  assert.deepEqual(row.readings, [expected]);
  assert.deepEqual(withGameRuby(row.text, [], Object.fromEntries(row.ruby)), [{...expected, game:true}]);
});

test('Utage script ruby agrees with live ruby and retains unquoted readings and inner apostrophes', () => {
  const quoted = `<ruby='つき'>月</ruby>と<ruby="ほし">星</ruby>`;
  assert.deepEqual(utage._internal.clean(quoted).ruby, extractSourceRuby(quoted).ruby);
  const mixed = `<ruby=つき>月</ruby>と<ruby="don't">秘密</ruby>`;
  assert.deepEqual(utage._internal.clean(mixed).ruby, [['月','つき'],['秘密',"don't"]]);
  assert.deepEqual(source('S', mixed).records[0].ruby, [['月','つき'],['秘密',"don't"]]);
});

test('a previously learned quoted kana reading is usable on the next unmarked line', () => {
  const key = 'a'.repeat(64);
  const works = {[key]:{桜羽:'"さくらば"', 山田:'やまだ', 合言葉:'"open sesame"'}};
  fs.writeFileSync(path.join(root, 'game-ruby.json'), JSON.stringify({version:1, works}));
  const learned = new GameRuby(root).dict(key);
  assert.deepEqual(withGameRuby('桜羽エマ', [], learned), [{start:0, end:2, reading:'さくらば', game:true}]);
  assert.equal(learned.山田, 'やまだ');
  /* a gloss without kana belongs to its own line (core/game-reading.cjs): it is not kept as the word's reading */
  assert.equal(learned.合言葉, undefined);
});
