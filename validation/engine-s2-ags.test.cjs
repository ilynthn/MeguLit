// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const legacy=require('../services/original-engines/makers.cjs').ENGINES.ags;
const file=path.join(__dirname,'../services/original-engines/ags.cjs');
const reader=fs.existsSync(file)?require(file):legacy;
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}

function words(...values){
 const b=Buffer.alloc(values.length*4);
 values.forEach((v,i)=>b.writeUInt32LE(v>>>0,i*4));
 return b;
}
function scom(program,{version=90,utf8=false}={}){
 const pool=[],imports=[],code=[38,0],types=[],fixups=[];
 function str(txt){
  const index=pool.reduce((sum,b)=>sum+b.length,0);
  pool.push(Buffer.concat([utf8?Buffer.from(txt):sjis(txt),Buffer.of(0)]));
  return index;
 }
 function imp(symbol){
  let i=imports.indexOf(symbol);
  if(i===-1){i=imports.length;imports.push(symbol);}
  return i;
 }
 function lit(reg,value,type){
  code.push(6,reg,value);
  if(type){types.push(type);fixups.push(code.length-1);}
 }
 function invoke(name,args,who,options={}){
  code.push(36,code.length);
  for(const value of args.slice().reverse()){
   if(typeof value==='string')lit(3,str(value),options.untyped?0:3);
   else if(value?.offset!=null)lit(3,value.offset,3);
   else lit(3,value,0);
   code.push(34,3);
  }
  if(options.interrupt)code.push(...options.interrupt);
  if(who){lit(2,imp(who),4);code.push(3,2,3,45,3);}
  code.push(39,args.length);
  lit(3,imp(name),options.unlinked?0:4);
  code.push(33,3,35,args.length);
 }
 program({str,invoke,code});
 code.push(5);
 const raw=Buffer.concat(pool);
 return Buffer.concat([Buffer.from('SCOM'),words(version,4,code.length,raw.length,0,...code),raw,
  words(types.length),Buffer.from(types),words(...fixups),words(imports.length),Buffer.from(imports.map(s=>s+'\0').join('')),
  words(1),Buffer.from('start$0\0'),words(0x01000000,1),Buffer.from('room1.asc\0'),words(0,0xbeefcafe)]);
}

test('AGS SCOM calls resolve imports, receiver and voice tokens in code order, independently of the pool',t=>{
 const b=scom(({str,invoke})=>{
  str('使われない文字列です。');
  const line={offset:str('心の声だ。')};
  invoke('Character::Say^101',['&003 おはよう[また明日\\[仮]'],'cAki');
  invoke('Character::Think^101',[line],'cAki');
  invoke('Character::SayAt^4',[15,80,240,'あの空。'],'cHaru');
  invoke('Character::SayBackground^1',['少し待って。'],'cHaru');
  invoke('Character::Think^101',[line],'cAki');
 });
 const dir=game(t,{'ac2game.dat':b});
 const before=legacy.parse(b);
 assert.ok(before.lines.includes('使われない文字列です。'));
 const scenes=reader.semanticScenes?.(dir)??[];
 assert.deepEqual(scenes.flatMap(s=>s.records.map(r=>r.text)),['おはよう\nまた明日[仮]','心の声だ。','あの空。','少し待って。','心の声だ。']);
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'Game.exe');
 assert.equal(scripts.backend(exe,'ags'),'ags');
 assert.deepEqual(scripts.read(dir,exe,'ags'),scenes);
 const [first,inner,at,bg,repeat]=scenes[0].records;
 assert.equal(first.kind,'dialogue');
 assert.equal(first.speakerId,'cAki');
 assert.equal(scriptFields(first).speaker,'unknown');
 assert.equal(first.voice,'3');
 assert.equal(first.voiceOwner,'cAki');
 assert.deepEqual(scriptFields(first).controls,[{at:4,type:'break'}]);
 assert.equal(inner.kind,'monologue');
 assert.notEqual(inner.id,repeat.id);
 assert.deepEqual(at.window,{x:15,y:80,w:240});
 assert.equal(at.speakerId,'cHaru');
 assert.equal(scriptFields(bg).voice,'unknown');
 assert.deepEqual(legacy.parse(b),before);
 assert.deepEqual(reader.semanticSources(dir),legacy.sources(dir));
});

test('AGS old Display calls distinguish numeric character IDs from display names and preserve unknown routing',t=>{
 const b=scom(({invoke})=>{
  invoke('DisplaySpeech^102',[0,'&17 行くぞ。']);
  invoke('DisplayThought',[3,'どうしよう。']);
  invoke('DisplaySpeechAt',[1,2,90,4,'ここだよ。']);
  invoke('DisplayAtY^102',[73,'朝になった。']);
  invoke('Display^101',['雨が降る。']);
 },{version:83,utf8:true});
 const dir=game(t,{'room1.crm':b});
 const rows=reader.semanticScenes?.(dir)?.[0]?.records??[];
 assert.deepEqual(rows.map(r=>[r.kind,r.speakerId]),[
  ['dialogue','0'],['monologue','3'],['dialogue','4'],['unknown',undefined],['unknown',undefined]
 ]);
 assert.equal(rows[0].voiceOwner,'0');
 assert.equal(rows[1].text,'どうしよう。');
 assert.deepEqual(rows[2].window,{x:1,y:2,w:90});
 assert.deepEqual(rows[3].window,{y:73});
 assert.ok(isBody(rows[4]));
});

test('AGS malformed modules, untyped literals, non-display calls and control joins never leak into the dialogue',t=>{
 const noise=scom(({invoke})=>invoke('Display',['ここにあるはずがない。']));
 const unsupported=Buffer.from(noise);
 unsupported.writeUInt32LE(91,4);
 const damaged=noise.subarray(0,-1);
 const valid=scom(({invoke})=>{
  invoke('GUI::SetText^1',['設定を変更する。'],'gOptions');
  invoke('Character::Say^101',['...'],'cAki');
  invoke('Display',['未解決の関数です。'],null,{unlinked:true});
  invoke('Display',['ただの整数です。'],null,{untyped:true});
  invoke('Display',['%sが来る。','春']);
  invoke('Display',['分岐からは引き継がない。'],null,{interrupt:[28,0]});
  invoke('Character::Say^101',['受け手が不明。']);
  invoke('Display',['最後の一文。']);
 });
 const dir=game(t,{'game28.dta':Buffer.concat([unsupported,damaged,valid])});
 assert.deepEqual(reader.semanticScenes?.(dir)?.flatMap(s=>s.records.map(r=>r.text)),['最後の一文。']);
});
