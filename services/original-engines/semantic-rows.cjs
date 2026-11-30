// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {richTextColors} = require('../../core/rich-text.cjs');

function record(scene, lineId, kind, raw, fields = {}) {
  const readings = [], ruby = [];
  const source = String(raw || '').replace(/\\n/g, '\n').trim();
  let marked = '', offset = 0;
  for (const m of source.matchAll(/<ruby=([^>]*)>([\s\S]*?)<\/ruby>/gi)) {
    marked += source.slice(offset, m.index);
    const start = richTextColors(marked).text.length;
    marked += m[2];
    const base = richTextColors(m[2]).text;
    if (m[1] && base) {
      readings.push({start, end:start + base.length, reading:m[1]});
      ruby.push([base, m[1]]);
    }
    offset = m.index + m[0].length;
  }
  const {text, spans} = richTextColors(marked + source.slice(offset));
  return {id:scene.name + '#' + lineId, index:scene.records.length, lineId, kind, text,
    ...(ruby.length && {ruby, readings}), ...(spans.length && {colors:spans}), ...fields};
}

function add(scene, position, kind, raw, fields) {
  const row = record(scene, position, kind, raw, fields);
  scene.records.push(row);
  return row;
}

function addGroup(scene, after, rows) {
  if (!rows.length) return;
  const id = scene.name + '@' + rows[0].lineId;
  for (const row of rows) row.choiceGroup = id;
  scene.choices.push({id, after, options:rows.map(({text,target,langs}) => ({text,target,...(langs && {langs})}))});
}

module.exports = {add, addGroup};
