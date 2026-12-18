// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { alignWindows, overlaps, uncertainWindows } = require('../tools/novel-vecalign/align.cjs');

// Orthonormal vectors stand for unrelated meanings. No model, book files,
// network access or user data are needed to exercise the interval solver.
function solve(ja, zh, equivalents, trusted = []) {
  const windows = uncertainWindows(ja, zh, trusted);
  const groups = new Map();
  for (const list of equivalents) {
    const id = groups.size;
    for (const text of list) groups.set(text, id);
  }
  const candidates = new Set(windows.flatMap(w => [w.ja, w.zh].flatMap(side => overlaps(side).flat())));
  for (const text of candidates) if (!groups.has(text)) groups.set(text, groups.size);
  const matches = alignWindows(windows, text => {
    const v = new Float32Array(groups.size);
    v[groups.get(text)] = 1;
    return v;
  }, .45);
  const result = new Map();
  for (const [k, { ja, zh }] of windows.entries()) {
    for (const [a, b, c, d] of matches[k]) {
      const translation = zh.slice(c, d).map(u => u.text).join('');
      for (const unit of ja.slice(a, b)) result.set(unit.text, translation);
    }
  }
  return { candidates, result };
}

const paragraph = (index, ...texts) => texts.map(text => ({ paragraph: index, text }));

test('语义试验保留前后可信句，不把缺失的一句或两句短段塞给相邻段', () => {
  for (const missing of [['風が吹いた。'], ['風が吹いた。', '寒かった。']]) {
    const ja = [...paragraph(0, '朝。'), ...paragraph(1, ...missing), ...paragraph(2, '雪が降った。'), ...paragraph(3, '夜。')];
    const zh = [...paragraph(0, '早上。'), ...paragraph(1, '下雪了。'), ...paragraph(2, '夜晚。')];
    const n = ja.length;
    const { candidates, result } = solve(ja, zh, [['雪が降った。', '下雪了。']], [[0, 1, 0, 1], [n - 1, n, 2, 3]]);
    assert.deepEqual([...result], [['雪が降った。', '下雪了。']]);
    for (const locked of ['朝。', '夜。', '早上。', '夜晚。']) assert.ok(!candidates.has(locked));
    assert.ok(!candidates.has(missing.at(-1) + ' 雪が降った。'));
  }
});

test('原文首段缺失时，译者附记与首句均可跳过', () => {
  const { result } = solve(paragraph(0, '川に着いた。', '雨だ。'), paragraph(0, '翻译小记。', '下雨了。'),
    [['雨だ。', '下雨了。']]);
  assert.deepEqual([...result], [['雨だ。', '下雨了。']]);
});

test('单独缺译的说话结尾留空，确实合译的两句仍有译文', () => {
  for (const tag of ['と言った。', 'と聞いた。']) {
    const ja = paragraph(0, tag, '静かになった。');
    const zh = paragraph(0, '四周安静了。');
    const { result } = solve(ja, zh, [['静かになった。', '四周安静了。']]);
    assert.deepEqual([...result], [['静かになった。', '四周安静了。']]);
    const joined = solve(ja, paragraph(0, '说完就安静了。'), [[tag + ' 静かになった。', '说完就安静了。']]);
    assert.deepEqual([...joined.result.values()], ['说完就安静了。', '说完就安静了。']);
  }
});

test('一对多按原顺序显示，单边缺口与已确认的调序不参与重算', () => {
  const ja = paragraph(0, '日が沈んで暗くなった。', '犬。', '猫。', '星。');
  const zh = paragraph(0, '日落了。', '天黑了。', '猫。', '狗。');
  const { candidates, result } = solve(ja, zh, [['日が沈んで暗くなった。', '日落了。 天黑了。']], [[1, 3, 2, 4]]);
  assert.deepEqual([...result], [['日が沈んで暗くなった。', '日落了。天黑了。']]);
  assert.ok(!candidates.has('星。'));
  assert.ok(!candidates.has('猫。'));
});
