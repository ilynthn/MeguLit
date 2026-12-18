// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path');
const { error }=require('../remote-connections.cjs');
const { nameOK }=require('./paths.cjs');
/* A split archive: x.part1.rar…, x.7z.001…, x.zip.001…, x.zip with x.z01…, and the old RAR naming x.rar with x.r00, x.r01…
   (2026-12-18). index counts in the order the bytes run; the volume you open is index 0 (x.zip, x.rar) or 1 (the others). */
const FIRST={zip:0,'rar.old':0};
function volume(name) {
  const m=/^(.*?)(?:\.part(\d+)\.rar|\.(7z|zip)\.(\d{3,})|\.z(\d{2,})|\.r(\d{2,})|\.(zip|rar))$/i.exec(name);
  if (!m) return null;
  if (m[2]) return { stem:m[1],type:'rar',index:Number(m[2]),end:false };
  if (m[3]) return { stem:m[1],type:m[3].toLowerCase()+'.split',index:Number(m[4]),end:false };
  if (m[5]) return { stem:m[1],type:'zip',index:Number(m[5]),end:false };
  if (m[6]) return { stem:m[1],type:'rar.old',index:Number(m[6])+1,end:false };
  return { stem:m[1],type:m[7].toLowerCase()==='zip'?'zip':'rar.old',index:0,end:true };
}
/* the work's name for its install folder: release-name.cjs reads it (the one set of rules) */
function title(name) {
  const clean=require('./release-name.cjs').parse(name).title, raw=volume(name)?.stem || name.replace(/\.(7z|rar|exe)$/i,'');
  return nameOK(clean)?clean:nameOK(raw)?raw:name;
}
function siblings(a,b) {
  const x=volume(a),y=volume(b);
  return x&&y&&x.type===y.type&&x.stem.toLowerCase()===y.stem.toLowerCase();
}
function ordered(rows) {
  const parts=rows.map(row=>({row,...volume(row.name)})).sort((a,b)=>a.index-b.index);
  if (!parts.length || parts.length>1000) throw error('LIMIT');
  const first=FIRST[parts[0].type]??1;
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
/* one row per split archive in a listing: the volume you open */
function visible(row) {
  const v=!row.dir && volume(row.name);
  return !v || v.index===(FIRST[v.type]??1);
}
module.exports={volumeAt,volume,title,siblings,ordered,selection,visible};
