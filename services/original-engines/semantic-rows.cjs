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
  const effects = [], controls = [], open = [];
  const names = {b:'bold',i:'italic',u:'underline',size:'size',align:'align','font-weight':'weight',pos:'pos'};
  function close(index,end) {
    const effect = open.splice(index,1)[0];
    if (end > effect.start) effects.push({...effect,end});
  }
  const {text, spans} = richTextColors(marked + source.slice(offset), (tag,at) => {
    if (/^<page\s*\/?>$/i.test(tag)) controls.push({at,type:'page'});
    const m = /^<(\/?)([\w-]+)(?:\s*=\s*["']?([^"'>]+?)["']?)?\s*>$/i.exec(tag);
    const type = m && names[m[2].toLowerCase()];
    if (!type || typeof type !== 'string') return;
    if (m[1]) {
      const i = open.findLastIndex(e=>e.type===type);
      if (i >= 0) close(i,at);
    } else open.push({type,start:at,value:m[3] ?? 'true'});
  });
  while (open.length) close(open.length-1,text.length);
  return {text, ...(effects.length && {effects}), ...(controls.length && {controls}), ...(ruby.length && {ruby, readings}), ...(spans.length && {colors:spans})};
}

// A slot at either end makes adjacent spaces interior to the displayed
// line. Render the whole marked string once, then remove just the slots
// and rebase spans in visible UTF-16 units (including slots inside ruby).
function formattedSlots(text,slots) {
  let mark='\ufffc';
  while (text.includes(mark)) mark+='\uffff';
  let raw='',pos=0;
  for (const {start} of slots) {
    raw+=text.slice(pos,start)+mark;
    pos=start;
  }
  const out=rendered(raw+text.slice(pos)), parts=out.text.split(mark);
  // A marker swallowed by a tag attribute is not a visible text slot.
  if (parts.length!==slots.length+1) return rendered(text);
  out.text=parts.join('');
  const positions=[];
  let at=0;
  out.refs=slots.map(({ref},i)=>{
    at+=parts[i].length;
    positions.push(at+i*mark.length);
    return {start:at,end:at,ref};
  });
  function visible(index) {
    let lo=0,hi=positions.length;
    while (lo<hi) {
      const mid=(lo+hi)>>>1;
      if (positions[mid]<index) lo=mid+1; else hi=mid;
    }
    return index-lo*mark.length;
  }
  for (const key of ['colors','effects','readings']) if (out[key]) {
    out[key]=out[key].map(r=>({...r,start:visible(r.start),end:visible(r.end)})).filter(r=>r.end>r.start);
    if (!out[key].length) delete out[key];
  }
  for (const c of out.controls||[]) {
    if (positions.includes(c.at)) c.beforeRef=true;
    c.at=visible(c.at);
  }
  if (out.readings) out.ruby=out.readings.map(r=>[out.text.slice(r.start,r.end),r.reading]);
  else delete out.ruby;
  return out;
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
  const options = rows.map(row => {
    const option = {text:row.text, target:row.target};
    // Keep visibility separate from enablement. A disabled option can still
    // be displayed, and a case value need not be a branch address.
    for (const key of ['targetKind','targetTemplate','langs','conditional','condition','enabledWhen','selection','refs','setExpression','returnTarget']) {
      if (row[key] != null) option[key] = row[key];
    }
    return option;
  });
  // A label with a live substitution is incomplete until this exact
  // screen has been observed. Do not offer the stripped literal as a choice.
  scene.choices.push({id, after, options,...(options.some(o=>o.refs?.length)&&{partial:true})});
}

module.exports = {add, addGroup, rendered, unityRuby, formattedSlots};
