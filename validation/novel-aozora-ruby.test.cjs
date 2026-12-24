// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 青空文庫的注音不写｜时，属于《前面同一种字连成的一串。前五行抄自『三四郎』『ドグラ・マグラ』，分法和青空文庫的
   XHTML 版、转换器 aozora2html（ruby_buffer.rb）一样 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { parse } = require('../services/novel/parse-aozora.cjs');

const LINES = [
  ['この時 answer《アンサー》 という字は', 'この時 answer（アンサー） という字は', ['answer:アンサー']],
  ["Pity's《ピチーズ》 akin《アキン》 to《ツー》 love《ラッブ》", "Pity's（ピチーズ） akin（アキン） to（ツー） love（ラッブ）", ["Pity's:ピチーズ", 'akin:アキン', 'to:ツー', 'love:ラッブ']],
  ['nd-swaru《アンド・スワル》 から', 'nd-swaru（アンド・スワル） から', ['nd-swaru:アンド・スワル']],
  ['勿体《もったい》なくもＫ《ケー》・Ｃ《シー》・ＭＡＳＡＲＫＥＹ《マサーキー》会社', '勿体（もったい）なくもＫ（ケー）・Ｃ（シー）・ＭＡＳＡＲＫＥＹ（マサーキー）会社', ['勿体:もったい', 'Ｋ:ケー', 'Ｃ:シー', 'ＭＡＳＡＲＫＥＹ:マサーキー']],
  ['その……　？《インタロゲーションマーク》', 'その……　？（インタロゲーションマーク）', ['？:インタロゲーションマーク']],
  ['彼はロンドン《倫敦》で', '彼はロンドン（倫敦）で', ['ロンドン:倫敦']],
  ['東京のらんぷ《洋灯》を', '東京のらんぷ（洋灯）を', ['のらんぷ:洋灯']],
  ['Hello!《ハロー》と', 'Hello!（ハロー）と', ['Hello!:ハロー']],
  /* 汉字和写了｜的照旧 */
  ['お師匠《ししょう》さま、一ヶ月《いっかげつ》と〆切《しめきり》', 'お師匠（ししょう）さま、一ヶ月（いっかげつ）と〆切（しめきり）', ['師匠:ししょう', '一ヶ月:いっかげつ', '〆切:しめきり']],
  ['霧の｜ロンドン警視庁《スコットランドヤード》へ', '霧のロンドン警視庁（スコットランドヤード）へ', ['ロンドン警視庁:スコットランドヤード']],
];
test('青空文庫：英文、假名和符号上的注音转成 ruby，不留《》', () => {
  for (const [line, text, ruby] of LINES) {
    const [chapter] = parse(['題', '作者', '-'.repeat(55), '【テキスト中に現れる記号について】', '-'.repeat(55), line, '底本：「本」'].join('\n')).chapters;
    assert.equal(chapter.paragraphs[0], text);
    const chars = [...text];
    assert.deepEqual(chapter.ruby[0].map(([from, to, reading]) => chars.slice(from, to).join('') + ':' + reading), ruby, line);
    for (const [from, to, reading, through] of chapter.ruby[0]) assert.equal(chars.slice(to, through).join(''), '（' + reading + '）');
  }
});
