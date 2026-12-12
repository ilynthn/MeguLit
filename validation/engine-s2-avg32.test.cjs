// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const reader=require('../services/original-engines/avg32.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}

const join=(...parts)=>Buffer.concat(parts.map(p=>Buffer.isBuffer(p)?p:Buffer.from(p)));
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const hex=s=>Buffer.from(s,'hex');
const msg=(key,s,op=0xff)=>join([op],key==null?[]:u32(key),hex(s),[0]);

function script(code,keys){
 const header=Buffer.alloc(99+keys*4);
 header.write('TPC32');
 header.writeUInt32LE(keys,24);
 header.writeUInt32LE(code.length,header.length-4);
 return join(header,code);
}
function pacl(...files){
 const index=Buffer.alloc(32+32*files.length),blocks=[];
 index.write('PACL');
 index.writeUInt32LE(files.length,16);
 let offset=index.length;
 for(const [i,bytes] of files.entries()){
  const chunks=[];
  for(let j=0;j<bytes.length;j+=8)chunks.push(Buffer.from([255]),bytes.subarray(j,j+8));
  const size=bytes.length+16+chunks.length/2;
  blocks.push(join('PACK',u32(0),u32(bytes.length),u32(size),...chunks));
  const at=32+i*32;
  index.write('SEEN'+String(i+1).padStart(3,'0')+'.TXT',at);
  index.writeUInt32LE(offset,at+16);
  index.writeUInt32LE(size,at+20);
  index.writeUInt32LE(bytes.length,at+24);
  index.writeUInt32LE(1,at+28);
  offset+=size;
 }
 return join(index,...blocks);
}
function scene(t,files,ini=''){
 const dir=game(t,{'SEEN.TXT':pacl(...files),'GAMEEXE.INI':ini});
 const models=reader.semanticScenes?.(dir);
 assert.ok(models?.length,'A complete TPC32 program should produce a semantic scene');
 assert.equal(models.length,1);
 return {dir,...models[0]};
}

test('AVG32 dispatches keyed packets, voice and title without treating media filenames as dialogue',t=>{
 const code=join([0x60,4],msg(null,'92a9'),[0],[0x0e,1],hex('96e98bf3'),[0],
  [0x0e,0x20,0x25,6],msg(0,'8179814881488148817a986282b7'),msg(1,'21',0xfe),[1],
  msg(2,'817a8bf3'),[4,4,0]);
 const {records}=scene(t,[script(code,3)]);
 assert.deepEqual(records.map(r=>[r.kind,r.text]),[['title','朝'],['speaker-name','？？？'],['dialogue','話す!'],['unknown','空']]);
 const [title,name,line,narrative]=records.map(r=>scriptFields(r));
 assert.equal(isBody(title),false);
 assert.equal(isBody(name),false);
 assert.equal(line.speaker,'？？？');
 assert.equal(line.hiddenName,true);
 assert.equal(line.voice,'koe:101');
 assert.equal(line.voiceOwner,'unknown');
 assert.deepEqual(line.controls,[{at:3,type:'wait'},{at:3,type:'break'}]);
 assert.equal(isBody(narrative),true);
 assert.equal(narrative.speaker,'unknown');
 assert.equal(narrative.voice,'unknown');
 assert.deepEqual(narrative.controls.map(c=>c.type),['wait','page','clear']);
});

test('AVG32 keeps the mutable name even when the default index has expanded it',t=>{
 const ini=join('#NAME.A="',hex('8f89'),'"\r\n#SEEN_START=001');
 const raw=script(join(msg(null,'817981968260817a8c4e82cd819682608148'),[3,0]),0);
 const {dir,records}=scene(t,[raw],ini);
 assert.deepEqual(reader.sources(dir).map(f=>path.basename(f)),['SEEN.TXT']);
 assert.deepEqual(reader.semanticSources(dir).map(f=>path.basename(f)),['SEEN.TXT','GAMEEXE.INI']);
 assert.ok(reader.scenes(dir)[0].read().includes(hex('81798f89817a8c4e82cd8f898148')));
 const row=scriptFields(records[0]);
 assert.equal(row.kind,'dialogue');
 assert.equal(row.speaker,'unknown');
 assert.equal(row.speakerRef,'＊Ａ');
 assert.equal(row.speakerDefault,'初');
 assert.equal(row.text,'君は？');
 assert.deepEqual(row.refs,[{start:2,end:2,ref:'＊Ａ',defaultValue:'初'}]);
 assert.equal(row.read,'unknown');
 assert.equal(row.backlog,'unknown');
});

test('AVG32 choice results are one-based, with conditional labels and proven branch destinations',t=>{
 const menu=join([0x58,1,0x25,6,0x22,0,0x28,0x37,0x10,0x11,0x29],msg(null,'966b'),[0],
  msg(null,'93ec'),[0,0x23,0x73,0x1d,0x11,0x74,2,0x10,0x19,0x10]);
 const north=menu.length+11,south=north+3;
 function branch(slot){
  return script(join(menu,[0x15,0x28,0x3b,slot,6,0x11,0x29],u32(south),[0x16,2,0x11,0x16,2,0x12,0]),0);
 }
 const {records,choices}=scene(t,[branch(0x25)]);
 assert.equal(choices[0].after,-1);
 assert.deepEqual(choices[0].options.map(o=>[o.text,o.selection,o.targetKind,o.target]),[['北',1,'byte',99+north],['南',2,'byte',99+south]]);
 assert.deepEqual(records[0].condition,{expression:'2837101129'});
 assert.equal(records[0].conditional,true);
 assert.equal(scriptFields(records[1]).conditional,'unknown');
 const other=scene(t,[branch(0x26)]);
 assert.deepEqual(other.records.map(r=>scriptFields(r).target),['unknown','unknown']);
});

test('AVG32 reads colour and font size ranges and keeps the grid separate from pixel coordinates',t=>{
 const ini='#SEEN_START=001\r\n#FONT_SIZE=026\r\n#MSG_MOJI_SIZE=012,029\r\n#COLOR_TABLE.001=000,128,255\r\n#COLOR_TABLE.002=255,096,032';
 const code=join([0x76,1,0x11,0x72,0x11,0x13,0x14,0x73,2,0x29,1,0x1e,0x73,6,0x1c,0x2e,1],
  [0x18,1,0x11,5,0x11],msg(null,'90c2'),[2,1,0x18,1,0x12,5,0x12],msg(null,'8bf3'),[4,5,0]);
 const {records}=scene(t,[script(code,0)],ini);
 const row=scriptFields(records[0]);
 assert.equal(row.text,'青空');
 assert.deepEqual(row.window,{type:'nvl',x:3,y:4,columns:25,rows:14,cellWidth:12,cellHeight:30});
 assert.equal(row.layout,'unknown');
 assert.deepEqual(row.controls,[{at:1,type:'break'},{at:2,type:'clear'}]);
 assert.deepEqual(row.colors,[{start:0,end:1,color:'#0080ff'},{start:1,end:2,color:'#ff6020'}]);
 assert.deepEqual(row.effects,[{start:0,end:1,type:'size',value:'24'},{start:1,end:2,type:'size',value:'48'}]);
});

test('AVG32 skips invalid tables, jump-into-payload and unknown opcodes, never inherits a bypassed voice',t=>{
 const menu=join([0x58,2,0x12,0x22],msg(null,'966b'),[0],msg(null,'93ec'),[0,0x23]);
 const jump=menu.length+11,first=jump+5,second=first+7;
 const data=script(join(menu,[0x1e,2,0x12],u32(first),u32(second),[0x1c],u32(second),
  msg(null,'8bf3'),[0x0e,0x21,0x13],msg(null,'9597'),[3,0]),0);
 const f=msg(null,'96e98bf3');
 const {records,choices}=scene(t,[script(join([0x1c],u32(6),f),0),script(join(f,[0x80,0]),0),
  script(msg(3,'96e98bf3'),1),script(join([0x1c],u32(5+f.length),f,[0]),0),data]);
 assert.deepEqual(records.map(r=>r.text),['北','南','空','風']);
 assert.deepEqual(choices[0].options.map(o=>o.target),[99+first,99+second]);
 assert.equal(scriptFields(records.at(-1)).voice,'unknown');
});

test('AVG32 tracks the selected register through display commands and a call but not through a clobber',t=>{
 const menu=join([0x58,1,0x12,0x22],msg(null,'966b'),[0],msg(null,'93ec'),[0,0x23]);
 const hide=join([0x6d,0x20,0x0b,5],'image',[0,0x11]);
 const call=menu.length+hide.length+5+2;
 const guard=call+10+3+5,first=guard+10,second=first+4;
 function program(index){
  return script(join(menu,hide,[0x1b],u32(call),[0x20,1],
   [0x15,0x28,0x3b,0x13,0x10,0x29],u32(guard),[0x3b,index,0x11,0x1c],u32(guard),
   [0x15,0x28,0x3b,0x12,0x11,0x29],u32(second),msg(null,'8bf3'),msg(null,'9597'),[0x20,1,0]),0);
 }
 const decoded=scene(t,[program(0x13)]);
 assert.deepEqual(decoded.choices[0].options.map(o=>o.target),[99+first,99+second]);
 for(const reg of [0x12,0x92]){
  const other=scene(t,[program(reg)]);
  assert.ok(other.choices[0].options.every(o=>o.target==null));
 }
 const models=require('../services/script-model.cjs');
 const exe=path.join(decoded.dir,'Demo.exe');
 assert.equal(models.backend(exe,'avg32'),'avg32');
 const [loaded]=models.read(decoded.dir,exe,'avg32');
 assert.deepEqual(loaded.choices,decoded.choices);
});
