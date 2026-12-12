// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {richTextColors} = require('../../core/rich-text.cjs');
// Unity scripts accept a bare attribute or a value delimited by either kind of quote.
const unityRuby = /<ruby\s*=\s*(["']?)([^<>]*?)\1\s*>([\s\S]*?)<\/ruby>/gi;

function rendered(raw) {
  const readings = [], ruby = [];
  const source = String(raw || '').replace(/\\n/g, '\n').trim();
  let marked = '', offset = 0;
  for (const m of source.matchAll(unityRuby)) {
    const [, , reading, body] = m;
    marked += source.slice(offset, m.index);
    const start = richTextColors(marked).text.length;
    marked += body;
    const base = richTextColors(body).text;
    if (reading && base) {
      readings.push({start, end:start + base.length, reading});
      ruby.push([base, reading]);
    }
    offset = m.index + m[0].length;
  }
  const {text, spans} = richTextColors(marked + source.slice(offset));
  return {text, ...(ruby.length && {ruby, readings}), ...(spans.length && {colors:spans})};
}

function add(scene, position, kind, raw, fields) {
  const row = {id:scene.name + '#' + position, index:scene.records.length, lineId:position, kind,
    ...rendered(raw), ...fields};
  scene.records.push(row);
  return row;
}

function addGroup(scene, after, rows) {
  if (!rows.length) return;
  const id = scene.name + '@' + rows[0].lineId;
  for (const row of rows) {
    row.choiceGroup = id;
    if (typeof row.target === 'string' && row.target) row.targetKind ??= 'label';
  }
  scene.choices.push({id, after, options:rows.map(({text,target,targetKind,langs}) => ({text,target,...(targetKind&&{targetKind}),...(langs&&{langs})}))});
}

module.exports = {add, addGroup, rendered, unityRuby};
