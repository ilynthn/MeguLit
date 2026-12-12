// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const sc=require('../services/original-engines/scenes.cjs');
const body=Buffer.from('「今日は晴れですね」'),name='story.txt';
function adpack(){
 const h=Buffer.alloc(80);h.write('ADPACK32');h.writeUInt32LE(2,12);h.write(name,16);
 h.writeUInt32LE(80,44);h.writeUInt32LE(80+body.length,76);
 return {'data.pak':Buffer.concat([h,body])};
}
function mrg(){
 const h=Buffer.alloc(92);h.write('mrg0');h.writeUInt32LE(1,4);h.writeUInt32LE(92,8);
 h.write(name,16);h.writeUInt32LE(body.length,80);
 return {'data.mrg':Buffer.concat([h,body])};
}
function flt(){
 const data=zlib.deflateSync(body),h=Buffer.alloc(512);
 h.write('LIB_PACKDATA0000');h.writeUInt32LE(1,20);h.write(name,256,'utf16le');
 h[490]=1;h.writeUInt32LE(data.length,496);h.writeUInt32LE(body.length,500);h.writeBigUInt64LE(512n,504);
 return {'script.flt':Buffer.concat([h,data])};
}
function gsd(){
 const h=Buffer.alloc(42);h.write('LSDARC V.100');h.writeUInt32LE(1,12);h.writeUInt32LE(body.length,24);h.writeUInt32LE(body.length,28);h.write(name,32);
 return {'script.bin':h,'script.arc':body};
}
function az(){
 const h=Buffer.alloc(48),idx=Buffer.alloc(86);
 h.write('ARC\x1a');h.writeUInt32LE(1,4);h.writeUInt32LE(1,8);h.writeUInt32LE(idx.length,12);
 idx.writeUInt32LE(1,4);idx.writeUInt32LE(65,12);idx.writeUInt32LE(64,16);idx[21]=63;
 idx.writeUInt32LE(body.length,26);idx.write(name,38);idx.writeUInt32LE(zlib.crc32(idx.subarray(20)));
 return {'data.arc':Buffer.concat([h,idx,body])};
}
function odn(){
 const end=body.length.toString(16).padStart(8,'0');
 return {'game.odn':Buffer.concat([Buffer.from('scrp000000000000menu0000'+end+'ffffffffffffffff'),body,Buffer.from('音量設定を変更します')])};
}
for(const [id,fixture] of Object.entries({a98sys:adpack,fc01:mrg,fweditor:flt,gsd,azsys:az,valkyria:odn})){
 test(id+' lists the scenario, excludes UI and rejects truncated packs',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'scenario-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const files=fixture();
  for(const [n,b] of Object.entries(files))fs.writeFileSync(path.join(dir,n),b);
  assert.equal(sc.detect(dir),id);
  assert.deepEqual(sc.read(id,dir).flatMap(s=>s.lines),[body.toString()]);
  const member=sc.ENGINES[id].scenes(dir)[0].name.toLowerCase();
  const [translated]=sc.read(id,dir,new Map([[member,Buffer.from('「今天天气很好」')]]));
  assert.equal(translated.patched,true);
  assert.deepEqual(translated.lines,['「今天天气很好」']);
  const first=path.join(dir,Object.keys(files)[0]),before=sc.fingerprint(id,dir);
  fs.truncateSync(first,11);
  assert.notEqual(sc.fingerprint(id,dir),before);
  assert.equal(sc.readable(id,dir),false);
 });
}
