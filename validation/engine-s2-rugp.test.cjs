// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const reader=require('../services/original-engines/rugp.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}

const join=(...parts)=>Buffer.concat(parts);
const u16=n=>{const b=Buffer.alloc(2);b.writeUInt16LE(n);return b;};
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
function cls(name){
 if(name==='CVmMsg3')return Buffer.from('ffff1500056ada317dff','hex');
 if(name==='CVmRet')return Buffer.from('ffff1500046aea81f9','hex');
 // Packed class names can use uncompressed characters.
 const bytes=Buffer.alloc(Math.ceil((8+14*name.length)/8));
 let n=0;
 function bits(value,width){for(let j=0;j<width;j++,n++)bytes[n>>3]|=(value>>j&1)<<(n&7);}
 bits(1,1);
 for(const ch of name){bits(1,6);bits(ch.charCodeAt(0),8);}
 bits(127,7);
 return join(u16(65535),u16(21),Buffer.from([bytes.length]),bytes);
}
function commands(){
 let pool='\0';
 const list=[];
 function cell(text){const at=pool.length;pool+=text+'\0';return at;}
 function add(head,...args){list.push(join(head,u32(list.length*4+4),u32(0),...args));}
 function message(id,annotation=0,other=0,reference=0,voice=Buffer.alloc(0),directive=0){
  add(reference?u16(0x8000|reference):cls('CVmMsg3'),
   u16(1),u16(0),Buffer.from([2,voice.length/10]),
   u32(id),u32(annotation),u32(directive),u32(other),u32(0),u32(0),voice);
 }
 function build(suffix=u16(0)){
  const data=Buffer.from(pool,'utf16le');
  return join(u16(48),u16(1),u32(0xffff0000),u32(18),u32(4096),u32(list.length),u32(0),
   ...list,u32(data.length/2),data,suffix);
 }
 return {cell,add,message,build};
}
// Synthetic unencrypted RIO directory containing one checked CRsa block.
function rio(data){
 let key=0x7e6b8ce2;
 const blocks=[];
 for(let off=0;off<data.length;off+=32){
  const part=Buffer.from(data.subarray(off,off+32));
  let crc=0;
  for(let i=0;i<part.length;i++){
   crc+=part[i]*(part.length-i);
   part[i]^=key&255;
   key=~((key>>>15&1)+Math.imul(key,2)+0xa3b376c9);
  }
  blocks.push(part);
  if(part.length===32)blocks.push(u16(crc&65535));
 }
 const script=join(Buffer.from([0,5,0x6e]),Buffer.alloc(8),u32((~data.length^0xc92e568b)>>>0),
  u32(((data.length<<3)^0xc92e568f)>>>0),...blocks);
 return join(u32(0x596e32cd),u16(17),u16(0),u16(65535),u16(1),Buffer.from([1,0]),
  u16(1),u16(0x0208),u16(0),u16(0),u32(30),u32(script.length),script);
}
function read(t,data){
 const dir=game(t,{'data.rio':rio(data)});
 return reader.semanticScenes?.(dir)||[];
}
test('rUGP v18 walks CVmMsg3 in command order, taking only source text and directly bound readings',t=>{
 const b=commands();
 const other=b.cell('翻訳文'),unused=b.cell('使われない台詞'),sun=b.cell('朝だ。');
 const greeting=b.cell('\x05【？？？】「今は朝だ」'),note=b.cell('朝:あさ;今:いま');
 b.message(greeting,note,other,0,Buffer.alloc(10,253),unused);
 b.message(sun,0,other,2);
 b.message(greeting,note,0,2);
 b.add(cls('CVmRet'));
 const [model]=read(t,b.build());
 assert.deepEqual(model?.records.map(r=>r.text),['？？？','「今は朝だ」','朝だ。','？？？','「今は朝だ」']);
 const rows=model.records.filter(isBody);
 assert.equal(rows.length,3);
 const f=scriptFields(rows[0]);
 assert.equal(f.kind,'dialogue');
 assert.equal(f.hiddenName,true);
 assert.equal(f.speaker,'？？？');
 assert.equal(f.voice,'unknown');
 assert.deepEqual(f.readings,[{start:1,end:2,reading:'いま'},{start:3,end:4,reading:'あさ'}]);
 assert.deepEqual(f.ruby,[['今','いま'],['朝','あさ']]);
 assert.equal(rows[1].kind,'unknown');
 assert.equal(rows[1].role,'body');
});
test('rUGP does not present call strings, units after a return, or stale and ambiguous ruby pointers',t=>{
 const b=commands();
 const arg=Buffer.from('【偽】「表示しない」','utf16le');
 b.add(cls('CVmCall'),Buffer.alloc(3),u16(1),u32(1),Buffer.from([255,254,255,arg.length/2]),arg,Buffer.from([0]));
 const first=b.cell('日と日'),note=b.cell('日:ひ');
 b.message(first,note);
 b.message(b.cell('日'),note+1,0,3);
 b.add(cls('CVmRet'));
 b.message(b.cell('不要です。'),0,0,3);
 const [model]=read(t,b.build(join(u16(1),u16(1))));
 assert.deepEqual(model?.records.map(r=>r.text),['日と日','日']);
 assert.ok(model.records.every(r=>!r.ruby));
});
test('rUGP rejects corrupted class cache, missing command boundaries and interior source cells',t=>{
 const b=commands(),id=b.cell('台詞だ。');
 b.message(id);
 b.message(id,0,0,2);
 const valid=b.build();
 assert.equal(read(t,valid)[0]?.records.length,2);
 for(const [at,value] of [[8,17],[16,1],[26,20],[48,id+1],[72,0x8003]]){
  const data=Buffer.from(valid);data.writeUInt16LE(value,at);
  assert.deepEqual(read(t,data),[]);
 }
 const bad=commands();
 bad.add(cls('CVmUnknown'));bad.message(bad.cell('無効です。'));
 assert.deepEqual(read(t,bad.build()),[]);
 assert.deepEqual(read(t,valid.subarray(0,-1)),[]);
 assert.deepEqual(read(t,join(valid,Buffer.from([1]))),[]);
});
test('rUGP semantic projection keeps the existing physical line with its unparsed name and keeps split source files',t=>{
 const b=commands();
 b.message(b.cell('【春】「朝です」'),0,b.cell('Morning!'));
 b.add(cls('CVmRet'));
 const data=b.build();
 data.writeUInt32LE(0xffffffff,data.indexOf(cls('CVmRet'))+cls('CVmRet').length);
 const bytes=rio(data),cut=bytes.length-15;
 const dir=game(t,{'data.rio':bytes.subarray(0,cut),'data.rio.002':bytes.subarray(cut)});
 const old=()=>reader.scenes(dir).map(s=>reader.parse(s.read()));
 const expected=[{lines:['【春】「朝です」'],anchors:[]}];
 assert.deepEqual(old(),expected);
 assert.equal(reader.semanticScenes?.(dir)[0]?.records[1]?.speaker,'春');
 assert.deepEqual(reader.semanticSources(dir),reader.sources(dir));
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'game.exe');
 assert.equal(scripts.backend(exe,'rugp'),'rugp');
 assert.deepEqual(scripts.read(dir,exe,'rugp'),reader.semanticScenes(dir));
 assert.deepEqual(old(),expected);
});
