// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert'), { plan, blinks, gap, merge } = require('../tools/cloud-matrix/guest/turn.cjs');
const row = (s, y) => [...s].map((c, i) => [c, 100 + i * 30, y, 30, 30]), all = (t, a, b = []) => ({ t, old: a, fresh: b });
test('同页接下一句：留着的字少一帧就记一次，只被挡一个字不算', () => {
  const set = plan(row('今日は雨', 0), [...row('今日は雨', 0), ...row('明日は晴', 40)]); assert.equal(set.same, true); assert.equal(set.old.length, 4); assert.equal(set.fresh[0][0], '明');
  const on = [true, true, true, true], off = [false, false, false, false];
  assert.deepEqual(blinks([all(0, on), all(16, off), all(33, on)]), [{ t: 16, frames: 1, gone: 4, of: 4, ms: 17 }]);
  assert.equal(blinks([all(0, on), all(16, [false, true, true, true]), all(33, on)]).length, 0); assert.equal(blinks([all(0, on), all(16, on)]).length, 0);
});
test('换页：旧句消失到新句第一个字', () => {
  assert.equal(plan(row('今日は雨', 0), row('明日も晴', 0)).same, false);
  assert.equal(gap([all(0, [true, true], [false]), all(16, [false, false], [false]), all(116, [false, false], [true])]), 100);
  assert.equal(gap([all(0, [true, true], [false]), all(16, [false, false], [true])]), 0); assert.equal(gap([all(0, [true, true], [false])]), null);
});
test('没有快截屏时：字还在页面上，但窗口形状把它裁掉了，也算闪', () => {
  const g = row('今日は雨', 0), set = plan(g, g), whole = [0, 0, 900, 100];
  assert.equal(blinks(merge([{ t: 0, g }], [[0, true, 0, 0, whole], [50, true, 0, 0, [0, 50, 900, 100]], [70, true, 0, 0, whole]], set))[0].ms, 20);
  assert.equal(blinks(merge([{ t: 0, g }, { t: 30, g: [] }, { t: 40, g }], [[0, true, 0, 0, null]], set))[0].ms, 10);
});
