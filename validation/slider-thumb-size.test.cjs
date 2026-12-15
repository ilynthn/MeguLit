// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-15 (owner: 所有拉条的菱形缩小，含 Alt+T): the launcher's and the Alt+T menu's slider diamonds are painted smaller while
   the thumb box (what the pointer grabs) keeps its size. The painted diamond is the box minus a transparent border on each side. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', 'web', file), 'utf8');
const thumb = (css, prefix) => {
  const rules = [...css.matchAll(/([^{}]*)::-webkit-slider-thumb\{([^}]*)\}/g)].filter(([, sel]) => sel.includes(prefix));
  const base = rules.find(([sel]) => !/:(hover|active|disabled)/.test(sel.split(prefix).pop()));
  assert.ok(base, 'diamond thumb rule for ' + prefix);
  const px = name => Number((new RegExp('(?:^|;)\\s*' + name + ':(\\d+)px').exec(base[2]) || [])[1]);
  const border = /border:(\d+)px solid transparent/.exec(base[2]);
  return { box: px('width'), height: px('height'), painted: px('width') - 2 * Number(border?.[1] || 0), clearBorder: !!border,
    states: rules.filter(r => r !== base).map(([, , body]) => body) };
};

for (const [file, prefix, box] of [['controls-b.css', '&', 15], ['reader/modules/controls-b.js', '.megulit-cn-dialog input[type=range]', 14]]) {
  test(`${file}: the slider diamond is painted smaller in an unchanged grab box`, () => {
    const t = thumb(read(file), prefix);
    assert.ok(t.box >= box, `the thumb box is ${t.box}px, not smaller than ${box}px, so the grab area does not shrink`);
    assert.equal(t.height, t.box, 'and it stays square');
    assert.ok(t.clearBorder, 'a transparent border keeps the paint inside the box');
    assert.equal(t.painted, 9, `the painted diamond is ${t.painted}px; the launcher and Alt+T share one size, 9px`);
    for (const body of t.states) assert.doesNotMatch(body, /border-color:(?!transparent)|border:1px/, 'hover / active / disabled do not paint the clear border back in');
  });
}
