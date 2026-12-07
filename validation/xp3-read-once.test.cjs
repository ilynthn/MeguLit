// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Reading a KiriKiri game's scripts (docs/perf-baseline.md, archive.xp3: 6.7-8.3 s for 20000 scripts) opened and closed the
   archive once per script. The scripts of one scan are now read in one open (xp3.readMany): the same lines come out, and an
   archive replaced between two scans, even within one task, is read anew by the second. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const xp3=require('../services/original-engines/xp3.cjs'),scenes=require('../services/original-engines/scenes.cjs');
const u64=n=>{const b=Buffer.alloc(8);b.writeBigUInt64LE(BigInt(n));return b;},u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;},u16=n=>{const b=Buffer.alloc(2);b.writeUInt16LE(n);return b;};
const chunk=(tag,body)=>Buffer.concat([Buffer.from(tag,'latin1'),u64(body.length),body]);
function writeXp3(file,entries){const datas=[],index=[];let at=11+8;
 for(const [name,content] of entries){const data=Buffer.from(content),n=Buffer.from(name,'utf16le');
  index.push(chunk('File',Buffer.concat([chunk('info',Buffer.concat([u32(0),u64(data.length),u64(data.length),u16(name.length),n])),chunk('segm',Buffer.concat([u32(0),u64(at),u64(data.length),u64(data.length)])),chunk('adlr',u32(0))])));datas.push(data);at+=data.length;}
 const idx=Buffer.concat(index);fs.writeFileSync(file,Buffer.concat([xp3.MAGIC,u64(at),...datas,Buffer.from([0]),u64(idx.length),idx]));}
const ks=lines=>Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from('*start\r\n'+lines.map(t=>t+'[p]\r\n').join('')+'@s\r\n','utf16le')]);
const script=(i,tag)=>['scenario/s'+i+'.ks',ks(['「'+tag+'の台詞その'+i+'。」','二行目'+i+'です。'])];

test('the scripts of one archive are read in one open, with the same lines as one read each',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-xp3-once-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'data.xp3');writeXp3(file,Array.from({length:40},(_,i)=>script(i,'旧')));fs.writeFileSync(path.join(dir,'game.exe'),'MZ');
 const one=xp3.list(file).files.filter(e=>e.name.endsWith('.ks')).map(e=>xp3.read(file,e));
 const real=fs.openSync;let opens=0;t.mock.method(fs,'openSync',function(p,...r){if(path.resolve(String(p))===path.resolve(file))opens++;return real.call(this,p,...r);});
 const lines=scenes.read('kirikiri',dir).flatMap(s=>s.lines);
 assert.equal(lines.length,80);assert.equal(lines[0],'「旧の台詞その0。」');
 assert.ok(opens<=3,'opens of the archive for 40 scripts: '+opens);/* the index, the plain-text probe, the scripts */
 t.mock.restoreAll();
 assert.deepEqual(xp3.readMany(file,xp3.list(file).files.filter(e=>e.name.endsWith('.ks')).map(e=>[e])).map(r=>r.data),one,'readMany gives read()\'s bytes');
});

test('an archive replaced between two scans in the same task is read anew',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-xp3-swap-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'data.xp3');writeXp3(file,Array.from({length:5},(_,i)=>script(i,'旧')));fs.writeFileSync(path.join(dir,'game.exe'),'MZ');
 const before=scenes.read('kirikiri',dir).flatMap(s=>s.lines);
 writeXp3(file+'.new',Array.from({length:5},(_,i)=>script(i,'新')));fs.renameSync(file+'.new',file);
 const after=scenes.read('kirikiri',dir).flatMap(s=>s.lines);
 assert.equal(before[0],'「旧の台詞その0。」');assert.equal(after[0],'「新の台詞その0。」');
 /* a bad entry still fails alone, as one read did */
 const list=xp3.list(file).files;const broken={...list[0],segments:[{offset:1e9,packed:10,zlib:true}]};
 const r=xp3.readMany(file,[[broken],[list[1]]]);assert.ok(r[0].error);assert.deepEqual(r[1].data,xp3.read(file,list[1]));
});
