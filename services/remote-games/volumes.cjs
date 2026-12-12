// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path');
const { error }=require('../remote-connections.cjs');
const { nameOK }=require('./paths.cjs');
function volume(name) {
  const m=/^(.*?)(?:\.part(\d+)\.rar|\.(7z|zip)\.(\d{3,})|\.z(\d{2,})|\.zip)$/i.exec(name);
  if (!m) return null;
  const type=m[2]?'rar':m[3]?m[3].toLowerCase()+'.split':'zip';
  return { stem:m[1],type,index:Number(m[2]||m[4]||m[5]||0),end:!m[2]&&!m[4]&&!m[5] };
}
function title(name) {
  const raw=volume(name)?.stem || name.replace(/\.(7z|rar|exe)$/i,'');
  const clean=raw.replace(/^(?:\[[^\]]{1,50}\]\s*)+/,'').replace(/(?:\s*(?:【[^】]+】|\[[^\]]+\]|[(（](?:Steam|DL|汉化|中文|日文|原版|v\d)[^）)]*[）)]|v\d+(?:\.\d+)+))+$/i,'').trim();
  return nameOK(clean)?clean:nameOK(raw)?raw:name;
}
function siblings(a,b) {
  const x=volume(a),y=volume(b);
  return x&&y&&x.type===y.type&&x.stem.toLowerCase()===y.stem.toLowerCase();
}
function ordered(rows) {
  const parts=rows.map(row=>({row,...volume(row.name)})).sort((a,b)=>a.index-b.index);
  if (!parts.length || parts.length>1000) throw error('LIMIT');
  const first=parts[0].type==='zip'?0:1;
  if (parts.some((p,i)=>p.index!==i+first || p.end!==(i+first===0))) throw error('VOLUMES');
  return parts.map(p=>p.row);
}
async function selection(source,key) {
  const group=[],name=path.posix.basename(key);
  let selected;
  for await (const item of source.list(path.posix.dirname(key))) {
    if (item.path===key) selected=item;
    if (selected && (selected.dir || !volume(name))) break;
    if (!item.dir && siblings(name,item.name)) group.push(item);
    if (group.length>1000) throw error('LIMIT');
  }
  if (!selected) throw error('MISSING');
  if (selected.dir && source.singleFile) throw error('FORMAT');
  return selected.dir || !volume(name)?[selected]:ordered(group);
}
// 7-Zip exposes extraction percent, not its input handle. Estimate using actual part sizes.
function volumeAt(sizes,percent) {
  const offset=sizes.reduce((a,b)=>a+b,0)*percent/100;
  let end=0;
  for (let i=0;i<sizes.length;i++) if ((end+=sizes[i])>offset) return i+1;
  return sizes.length;
}
function visible(row) {
  const v=!row.dir && volume(row.name);
  return !v || v.end || v.type!=='zip'&&v.index===1;
}
module.exports={volumeAt,volume,title,siblings,ordered,selection,visible};
