// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const legacy=require('../services/original-engines/makers.cjs').ENGINES.director;
const file=path.join(__dirname,'../services/original-engines/director.cjs');
const reader=fs.existsSync(file)?require(file):legacy;
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}

const {rifxMovie,afterburner,stxtData}=require('./helpers/engine-fixtures-f3.cjs');
const {rifx}=require('../services/original-engines/makers.cjs');
const join=parts=>Buffer.concat(parts.map(p=>Buffer.isBuffer(p)?p:Buffer.from(p)));
const u16=n=>{const b=Buffer.alloc(2);b.writeUInt16BE(n);return b;};
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
const syms=['mouseUp','alert','member','text','fontSize','unused','exitFrame'];
function lnam(){
 const body=join(syms.map(s=>join([[s.length],Buffer.from(s)])));
 return join([Buffer.alloc(8),u32(20+body.length),u32(20+body.length),u16(20),u16(syms.length),body]);
}
function lscr(version,literals,commands,{unused=false,shadow=false}={}){
 const h=Buffer.alloc(92),code=commands.map(ins=>Buffer.from(ins)),entries=[],values=[];
 const stride=version>=0x4b1?8:6,width=version>=0x6a4?46:42;
 let pos=h.length,data=0;
 for(const [i,c] of code.entries()){
  entries.push(join([u16(i===0?(shadow?1:0):6),u16(0),u32(c.length),u32(pos),Buffer.alloc(width-12)]));
  pos+=c.length;
 }
 const table=literals.map(s=>{
  const t=stride===6?u16:u32;
  if(typeof s==='number')return join([t(4),u32(s)]);
  const b=sjis(s),offset=data;
  values.push(join([u32(b.length+1),b,[0]]));data+=5+b.length;
  return join([t(1),u32(offset)]);
 });
 const pool=pos+width*entries.length,start=pool+stride*literals.length;
 h.writeUInt32BE(start+data,8);h.writeUInt32BE(start+data,12);h.writeUInt16BE(h.length,16);
 if(unused)h.writeUInt32BE(1,38);
 h.writeUInt16BE(entries.length,72);h.writeUInt32BE(pos,74);
 h.writeUInt16BE(table.length,78);h.writeUInt32BE(pool,80);
 h.writeUInt32BE(data,84);h.writeUInt32BE(start,88);
 return join([h,...code,...entries,...table,...values]);
}
function film(version,strings,commands,opts={}){
 const cfg=Buffer.alloc(80),ctx=Buffer.alloc(42);
 cfg.writeUInt16BE(cfg.length);cfg.writeUInt16BE(version,36);
 ctx.writeUInt32BE(2,8);ctx.writeUInt32BE(2,12);ctx.writeUInt16BE(42,16);ctx.writeUInt16BE(12,18);
 ctx.writeUInt32BE(opts.wrongTable?5:6,32);ctx.writeUInt16BE(1,36);ctx.writeUInt16BE(1,40);
 const record=(id,next=65535)=>join([u32(0),u32(id),u16(0),u16(next)]);
 const hidden=lscr(version,['未使用の警告です。'],[[0x44,0,0x42,1,0x57,1,1]]);
 const list=[
  ['VWCF',cfg],['STXT',stxtData(sjis('旧版の文字一覧だけに載る文章です。'))],
  ['free',Buffer.alloc(0)],['Lnam',lnam()],['Lscr',lscr(version,strings,commands,opts)],
  ['Lscr',hidden],['Lctx',join([ctx,record(7),record(8,opts.cycle?1:65535)])],['Lscr',hidden]
 ];
 return opts.packed?afterburner(list):rifxMovie(list,{le:opts.le});
}

test('Director 4 XFIR follows Lctx IDs across free entries and keeps whole-field writes apart from STXT and alert',t=>{
 const b=film(0x45b,['装飾','本文\r続き','警告です。','Bold,Italic','center',27,'通常の変数に代入。'],[[
  0x44,36,0x41,2,0x59,0x11, // assignment to a global
  0x44,6,0x41,8,0x59,0x16,
  0x41,8,0x44,18,0x41,3,0x5d,11,
  0x41,8,0x44,24,0x41,6,0x5d,11,
  0x41,8,0x44,30,0x41,7,0x5d,11,
  0x41,8,0x41,74,0x41,17,0x5d,11,
  0x44,12,0x42,1,0x57,1,1
 ]],{le:true});
 const dir=game(t,{'game.dxr':b});
 const rows=reader.semanticScenes?.(dir)?.flatMap(s=>s.records)??[];
 assert.deepEqual(rows.map(r=>r.text),['本文\n続き','警告です。']);
 assert.deepEqual(rows.map(r=>[r.kind,r.command]),[['unknown','putInto'],['system','alert']]);
 assert.equal(rows[0].role,'draw');
 assert.deepEqual(rows[0].window,{id:8});
 assert.deepEqual(rows[0].effects,['bold','italic','palette'].map((type,i)=>({type,value:i===2?'74':'true',start:0,end:5})));
 assert.equal(rows[0].align,'center');assert.equal(rows[0].size,27);
 assert.deepEqual(scriptFields(rows[0]).controls,[{at:2,type:'break'}]);
 assert.ok(rows.every(r=>!isBody(r)));
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'test.exe');
 assert.equal(scripts.backend(exe,'director'),'director');
 assert.equal(scripts.read(dir,exe,'director'),null);
 assert.deepEqual(legacy.parse(b).lines,['旧版の文字一覧だけに載る文章です。']);
 assert.deepEqual(Object.keys(rifx(b).res[0]),['tag','data']);
 assert.equal(rifx(b,0,true).res.find(r=>r.tag==='Lscr').id,7);
});

test('Director 5 RIFX separates handlers, selectors and put variants, following only reachable instruction boundaries',t=>{
 const b=film(0x4b1,['文字','結合','無視','挿入','前'],[[
  0x53,8, 0x44,16,0x42,1,0x57,1, // unreachable alert
  0x41,5,3,0x44,0,0x44,8,0x0b,0x41,2,0x5d,9,
  0x41,5,0x41,1,0x41,26,0x41,7,0x5d,9, // another cast
  0x44,24,0x41,5,3,0x59,0x26,
  0x44,32,0x41,5,3,0x59,0x36,1
 ],[
  0x44,16,0x42,1,0x53,2,0x57,1, // jump goes straight to the call, losing the stack
  0x44,0,0x44,8,0x0a,0x42,1,0x57,1,1
 ]]);
 const scenes=reader.semanticScenes?.(game(t,{'movie.dir':b}))??[];
 assert.deepEqual(scenes.map(s=>s.records.map(r=>r.text)),[['文字 結合','挿入','前'],['文字結合']]);
 assert.deepEqual(scenes[0].records.map(r=>r.command),['setText','putAfter','putBefore']);
 assert.equal(scriptFields(scenes[0].records[0]).size,'unknown');
});

test('Director 8.5 Afterburner resolves member().text and Lnam properties with wide pushes and unit literal indices',t=>{
 const b=film(0x6a4,['表示先','物語の一部とは限らない。','動的'],[[
  0x44,0,0x41,2,0x43,2,0x57,2,0x84,0,1,0x62,3,
  0x44,0,0x41,2,0x43,2,0x57,2,0xee,0,0,0,32,0x62,4,
  0x44,2,0x43,1,0x57,1,1 // alert expected as statement
 ]],{packed:true});
 const rows=reader.semanticScenes?.(game(t,{'web.dcr':b}))?.flatMap(s=>s.records)??[];
 assert.deepEqual(rows.map(r=>r.text),['物語の一部とは限らない。']);
 assert.deepEqual(rows[0].window,{id:'表示先',cast:2});
 assert.equal(rows[0].size,32);
});

test('Director rejects unused or malformed contexts, duplicate handler names, mid-operand jumps and truncated literals',t=>{
 const alert=[0x44,0,0x42,1,0x57,1,1];
 const film4=(opts,commands=alert)=>film(0x45b,['意図しないメッセージ。'],[commands],opts);
 const damaged=film4({}),off=rifx(damaged).res.find(r=>r.tag==='Lscr').data();
 off.writeUInt32BE(65536,off.readUInt32BE(88));
 const short=film4({}),badEntry=film4({});
 // Both the map size and each referenced tag must agree with the container.
 const map=badEntry.readUInt32BE(24);
 badEntry.writeUInt16BE(0,map+10);
 const elem=short.readUInt32BE(24)+8+24+7*20;
 short.write('STXT',short.readUInt32BE(elem+8),'latin1');
 const dir=game(t,{
  'short.dir':short,'stride.dir':badEntry,
  'cycle.dir':film4({cycle:true}),'unused.dir':film4({unused:true}),'wrong.dir':film4({wrongTable:true}),
  'name.dir':film4({shadow:true}),'jump.dir':film4({},[0x53,3,...alert]),'truncated.dir':damaged,
  'one.dir':film4({},[...alert,0x84,1]),'ref.dir':film4({},[0x44,1,0x42,1,0x57,1,1])
 });
 assert.deepEqual(reader.semanticScenes?.(dir),[]);
});
