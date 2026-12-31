// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path'), { pathToFileURL } = require('node:url');
const load = () => import(pathToFileURL(path.join(__dirname, '..', 'web', 'video-lines.js')).href);
const cue = (start, end, text) => ({ start, end, text });

test('时间轴差一点的几条字幕同一句一起出现、一起消失', async () => {
  const { lines } = await load();
  const all = lines([[cue(10, 12, '行くよ')], [cue(10.4, 12.6, '走了')], [cue(9.7, 11.8, "Let's go")]]);
  assert.equal(all.at(9.8), null, '第三条早到的 0.3 秒不能先跳出来');
  assert.deepEqual(all.at(10.1).rows, ['走了', "Let's go"]);
  assert.deepEqual(all.at(11.9).rows, ['走了', "Let's go"]);
  assert.equal(all.at(12.3), null, '第二条晚走的不留在画面上');
});
test('一句译文对两句原文、两句译文对一句原文', async () => {
  const { lines } = await load();
  const all = lines([[cue(0, 2, 'ねえ'), cue(2, 4, '聞いてる？'), cue(6, 10, '長い話')], [cue(0, 4, '喂，在听吗？'), cue(6, 8, '说来'), cue(8, 10, '话长')]]);
  assert.equal(all.at(1).rows[0], '喂，在听吗？');
  assert.equal(all.at(3).rows[0], '喂，在听吗？');
  assert.equal(all.at(6.5).rows[0], '说来\n话长');
});
test('对不上的空着，没人说话时的副字幕单独出现', async () => {
  const { lines } = await load();
  const all = lines([[cue(0, 2, 'はい'), cue(3, 5, 'うん')], [cue(1.7, 3.3, '旁边那句'), cue(20, 22, '三年后')]]);
  assert.equal(all.at(1).rows[0], '');
  assert.equal(all.at(4).rows[0], '');
  assert.deepEqual([all.at(21).text, all.at(21).rows[0]], ['', '三年后']);
});
test('副字幕接成一行，两个人的话照样分行', async () => {
  const { flat } = await load();
  assert.equal(flat('我知道了\n走吧'), '我知道了　走吧');
  assert.equal(flat('I know\nyou do'), 'I know you do');
  assert.equal(flat('- 好\n- 走'), '- 好\n- 走');
});
test('两句叠在一起时最多两行，尾巴压着下一句的先走', async () => {
  const { lines } = await load();
  const tail = lines([[cue(0, 3.2, '前の\n台詞'), cue(3, 6, '次の\n台詞')]]);
  assert.equal(tail.at(3.1).text, '次の\n台詞');
  assert.equal(tail.at(2.9).text, '前の\n台詞');
  const both = lines([[cue(0, 9, '一人目の\n長い台詞'), cue(1, 9, '二人目の\n長い台詞'), cue(2, 4, '三人目')]]);
  assert.equal(both.at(1.5).text, '一人目の　長い台詞\n二人目の　長い台詞');
  assert.equal(both.at(3).text.split('\n').length, 2);
});
test('音符不跟译文配对：歌词单独出现，不挂在 ♪ 那一句下面', async () => {
  const { lines } = await load(), all = lines([[cue(0.5, 5, '♪～'), cue(8, 10, '行こう')], [cue(0.7, 5.4, '如同童话传说'), cue(8, 10, '走吧')]]);
  assert.deepEqual(all.list().map(one => [one.text, one.rows[0]]), [['♪～', ''], ['行こう', '走吧']]);
  assert.equal(all.at(2).rows[0], '如同童话传说');
});
test('只沾到一小段的译文是别处的，宁可空着', async () => {
  const { lines } = await load(), all = lines([[cue(10, 16, '王様が広場に　僕たちの彫像を作ってくれるそうだ')], [cue(15, 16.4, '别处的一句')]]);
  assert.equal(all.list()[0].rows[0], '');
  assert.equal(all.at(12).rows[0], '');
});
