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
