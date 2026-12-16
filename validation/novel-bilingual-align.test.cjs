// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { align } = require('../services/novel/bilingual.cjs');

function translations(source, target) {
  return align([{ idx: 0, paragraphs: source }], [{ idx: 0, paragraphs: target }])[0];
}

test('引号后紧接旁白时，短句的对白和旁白都能取得译文', () => {
  assert.deepEqual(align(
    [{ idx: 0, paragraphs: ['「おはよう」と彼は言った。'] }],
    [{ idx: 0, paragraphs: ['「早上好」他这样说道。'] }]
  ), { 0: { '0:0': '「早上好」', '0:6': '他这样说道。' } });
});

test('连续多段引号后接旁白时，各段译文都留在正确位置', () => {
  assert.deepEqual(translations(
    ['「おはよう」と彼は言った。', '「うん」と彼女は答えた。', '「じゃあね」と彼は笑った。'],
    ['「早上好」他这样说道。', '“嗯”她回答道。', '「那再见啦」他笑着说。']
  ), {
    '0:0': '「早上好」', '0:6': '他这样说道。',
    '1:0': '“嗯”', '1:4': '她回答道。',
    '2:0': '「那再见啦」', '2:6': '他笑着说。'
  });
});

test('原文与译文的对白同位置跨段时仍逐段返回', () => {
  assert.deepEqual(translations(
    ['「星野さん！', '急いで！」', '時計台の鐘が鳴った。'],
    ['「星野先生！', '快走！」', '钟楼的钟响了。']
  ), {
    '0:0': '「星野先生！',
    '1:0': '快走！」',
    '2:0': '钟楼的钟响了。'
  });
});

test('译文独有的跨段对白连起来时保留拉丁单词间的空格和后续译文', () => {
  assert.deepEqual(translations(
    ['「赤い狐」', '時計台の鐘が鳴った。'],
    ['「Red', 'Fox」', '钟楼的钟响了。']
  ), { '0:0': '「Red Fox」', '1:0': '钟楼的钟响了。' });
});

test('原文独有的跨段对白对齐整句译文并保留后续段落位置', () => {
  assert.deepEqual(translations(
    ['「星野さん！', '急いで！」', '時計台の鐘が鳴った。'],
    ['「星野先生！快走！」', '钟楼的钟响了。']
  ), { '0:0': '「星野先生！快走！」', '2:0': '钟楼的钟响了。' });
});

test('目录插章、缺章和同形短句：逐句核对译文与应留空的位置', t => {
  const chapters = list => list.map(([title, ...paragraphs], idx) => ({ idx, title, paragraphs }));
  const source = chapters([
    ['第一章 海岸', '「おはよう。」', '「ありがとう。」'],
    ['第二章', '「どうして？」', '「もういい。」'],
    ['第３章', '「こんにちは。」', '「さようなら。」'],
    ['冬の記憶', '「おやすみ。」', '「また明日。」'],
    ['終章', '銀色の羅針盤が回った。', '夕凪図書館の扉を開けた。']
  ]);
  const target = chapters([
    ['序章', '「很久以前。」', '「在海边。」'],
    ['第1章 海边', '「早上好。」', '「谢谢你。」'],
    ['插曲', '「回来吧？」', '「没关系。」'],
    ['第三章', '「你好呀。」', '「再见了。」'],
    ['冬的记忆', '「晚安啦。」', '「明天见。」'],
    ['终章', '银色的罗盘转动了。', '我推开了夕凪图书馆的大门。']
  ]);
  const expected = ['「早上好。」', '「谢谢你。」', null, null, '「你好呀。」', '「再见了。」',
    '「晚安啦。」', '「明天见。」', '银色的罗盘转动了。', '我推开了夕凪图书馆的大门。'];
  const result = align(source, target);
  const actual = source.flatMap(({ idx, paragraphs }) => paragraphs.map((_, i) => result[idx]?.[i + ':0'] ?? null));
  t.diagnostic('逐句正确（含应留空） ' + actual.filter((text, i) => text === expected[i]).length + '/' + expected.length);
  assert.deepEqual(actual, expected);
});

test('同章两句短对白只有一句译文时，不把它随意塞给其中一句', () => {
  const source = ['夕凪図書館の扉を開けた。', '「うん。」', '「はい。」', '銀色の羅針盤が回った。'];
  const target = ['我推开了夕凪图书馆的大门。', '「嗯。」', '银色的罗盘转动了。'];
  assert.deepEqual(translations(source, target), { '0:0': target[0], '3:0': target[2] });
});

test('长短相似但内容无关的章节不能仅凭句数配满', () => {
  const result = translations(['銀色の羅針盤が回った。', '時計塔の鐘が鳴った。'], ['门外传来了小狗的叫声。', '山顶覆盖着厚厚的雪。']);
  assert.deepEqual(result || {}, {});
  const anchored = translations(['夕凪図書館の扉を開けた。', '銀色の羅針盤が回った。', '時計塔の鐘が鳴った。'],
    ['我推开了夕凪图书馆的大门。', '门外传来了小狗的叫声。', '钟声从时钟塔传来。']);
  assert.equal(anchored['1:0'], undefined);
});
