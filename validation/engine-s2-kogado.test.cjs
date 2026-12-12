// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const reader=require('../services/original-engines/kogado.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}

const join=(...parts)=>Buffer.concat(parts);
const u16=n=>{const b=Buffer.alloc(2);b.writeUInt16LE(n);return b;};
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const {encodeSjis}=require('../services/original-engines/kit.cjs');
const arg=(op,n)=>join(u16(op),u32(n>>>0)),push=n=>arg(1,n);
function fn(...ops){
 const code=join(...ops.map(x=>typeof x==='number'?u16(x):x));
 const title=Buffer.from('main\0\0');
 const n=12+title.length+code.length;
 return join(u32(n),u16(title.length),u16(0),u32(code.length),title,code);
}
function kgo(strings,...funcs){
 const text=join(...strings.map(t=>{
  const raw=encodeSjis(t);
  return join(u16(3+raw.length),raw,Buffer.alloc(1));
 }));
 const code=join(...funcs),h=Buffer.alloc(52);
 h.write('SR01');h.writeUInt32LE(52+code.length+text.length,4);
 h.writeUInt32LE(52,28);h.writeUInt32LE(code.length,32);h.writeUInt32LE(funcs.length,36);
 h.writeUInt32LE(52+code.length,40);h.writeUInt32LE(text.length,44);h.writeUInt32LE(strings.length,48);
 return join(h,code,text);
}
function archive(files){
 const head=Buffer.alloc(16),entries=[],parts=[];
 head.write('HyPack');head.writeUInt16LE(0x300,6);
 let length=0;
 for(const [name,data] of Object.entries(files)){
  const type=parts.length%2?3:0,e=Buffer.alloc(48);
  e.write(name.slice(0,-4));e.write(name.slice(-3),21);
  e.writeUInt32LE(length,24);e.writeUInt32LE(data.length,28);e.writeUInt32LE(data.length,32);
  e[36]=type;
  parts.push(type?data.map(n=>n^255):data);entries.push(e);length+=data.length;
 }
 head.writeUInt32LE(length,8);head.writeUInt32LE(entries.length,12);
 return join(head,...parts,...entries);
}
function read(t,files){
 const dir=game(t,{'Script.pak':archive(files)});
 return reader.semanticScenes?.(dir)||[];
}
test('Kogado SR01 pops text and speaker slots, keeping repeats, edits, line movement, waits and clear',t=>{
 const bytes=kgo(['無関係な画像','明日は%r%sの番だ','？？？','「やあ」'],
  fn(push(3),0x47,push(4),8,0x40,0x41,0x40,0x49,0x43,push(0),0x47,push(2),0x40,0x42,14));
 const dir=game(t,{'Script.pak':archive({'one.kgo':bytes,'two.kgo':bytes})});
 const old=()=>reader.engine.scenes(dir).map(s=>reader.engine.parse(s.read()));
 const physical=old();
 const models=reader.semanticScenes?.(dir);
 assert.deepEqual(models?.map(m=>m.records.map(r=>r.text)),Array(2).fill(['？？？','「やあ」','「やあ」','明日は\nの番だ']));
 const [a,b,c]=models[0].records.filter(isBody).map(r=>scriptFields(r));
 assert.equal(a.hiddenName,true);
 assert.equal(a.speaker,'？？？');
 assert.equal(b.speaker,'？？？');
 assert.equal(a.kind,'dialogue');
 assert.deepEqual(a.controls,[{type:'break',at:4}]);
 assert.deepEqual(b.controls,[{type:'wait',at:4},{type:'clear',at:4}]);
 assert.equal(c.speaker,'unknown');
 assert.equal(c.kind,'unknown');
 assert.deepEqual(c.refs,[{start:4,end:4,ref:'%s'}]);
 assert.deepEqual(c.controls,[{type:'break',at:3},{type:'wait',at:7}]);
 assert.deepEqual(old(),physical);
 assert.deepEqual(reader.semanticSources(dir),reader.engine.sources(dir));
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'game.exe');
 assert.equal(scripts.backend(exe,'kogado'),'kogado');
 assert.deepEqual(scripts.read(dir,exe,'kogado'),models);
});
test('Kogado SR01 relative jump, constant branch, call, return and operand stack are command bounded',t=>{
 const skipped=join(push(2),u16(64));
 const a=fn(arg(3,14),skipped,push(0),arg(4,14),skipped,push(1),0x40,arg(6,42),push(3),0x40,14,skipped);
 const b=fn(push(2),2,push(4),0x40,0x44,14);
 const bytes=kgo(['最初','未到達','帰り','中の関数'],a,b);
 const [model]=read(t,{'fn.kgo':bytes});
 assert.deepEqual(model?.records.map(r=>r.text),['最初','中の関数','帰り']);
 assert.deepEqual(model.records[1].controls,[{type:'wait',at:4}]);
});
test('Kogado SR01 accepts only functions with valid command starts, slots and enclosing table lengths',t=>{
 const yes=kgo(['始まり'],fn(push(1),0x40,14)),badSig=Buffer.from(yes);
 badSig.write('SK20');
 const files={'empty.kgo':kgo(['未参照']),'badslot.kgo':kgo(['未参照'],fn(push(2),64)),
  'inside.kgo':kgo(['未参照'],fn(arg(3,8),push(1),64)),'remaster.kgo':badSig,
  'unknown.kgo':kgo(['未参照'],fn(0xffff,push(1),64)),'copy.tbl':yes,'done.kgo':yes};
 for(const [at,value] of [[32,14],[48,2],[52,7],[60,4],[70,3]]){
  const bad=Buffer.from(yes);bad.writeUInt32LE(value,at);files[at+'.kgo']=bad;
 }
 assert.deepEqual(read(t,files).map(m=>m.name),['Script.pak/done.kgo']);
});
test('Kogado SR01 keeps dynamic speaker and value references, never sharing ambiguous operands at a join',t=>{
 const file=kgo(['%s','あと%v日','誤った割当'],
  fn(push(1),0x47,push(2),arg(3,6),0x40,push(0),0x21,arg(4,12),push(3),0x40,14));
 const onlyName=kgo(['名前のみ'],fn(push(1),0x47,14));
 const scenes=read(t,{'ok.kgo':file,'name.kgo':onlyName});
 assert.equal(scenes.length,1);
 const rows=scenes[0].records.filter(isBody);
 assert.equal(rows.length,1);
 const fields=scriptFields(rows[0]);
 assert.equal(fields.text,'あと日');
 assert.equal(fields.speakerRef,'%s');
 assert.equal(fields.speaker,'unknown');
 assert.deepEqual(fields.refs,[{start:2,end:2,ref:'%v'}]);
});
