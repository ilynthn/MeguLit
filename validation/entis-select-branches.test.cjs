// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const entis=require('../services/original-engines/entis.cjs');
const {csx,noa}=require('./helpers/engine-fixtures-c.cjs');

const b=(...v)=>Buffer.from(v),join=(...parts)=>Buffer.concat(parts);
const int=n=>{const v=Buffer.alloc(4);v.writeInt32LE(n);return v;};
const wide=s=>join(int(s.length),Buffer.from(s,'utf16le'));
const number=(n,mode=0)=>join(b(2,mode,4),int(n));
const text=s=>join(b(2,0,6),wide(s));
const call=(name,argc,mode=5)=>join(b(8,mode),int(argc),wide(name));
const option=(s,v=0,mode=5)=>join(text(s),number(v),call('AddSelect',2,mode),b(1));
const start=call('StartSelect',0),end=b(9,1);
const menu=join(option('山へ'),option('海へ'),start,b(1));
const check=(i,mode=5)=>join(number(i),call('ChkSelect',1,mode));
const say=s=>join(text(s),call('Mess',1),b(1));
const branch=(flag,to,delta=0)=>({flag,to,delta,length:flag===null?5:6});
const jump=to=>branch(null,to);
function assemble(...parts){
 const labels={};
 let size=0;
 for(const part of parts){
  if(typeof part==='string')labels[part]=size;
  else size+=part.length;
 }
 let at=0;
 const code=Buffer.concat(parts.filter(p=>typeof p!=='string').map(p=>{
  at+=p.length;
  if(Buffer.isBuffer(p))return p;
  assert.ok(p.to in labels);
  return join(p.flag===null?b(6):b(7,p.flag),int(labels[p.to]-at+p.delta));
 }));
 const data=join(csx([]).subarray(0,64),Buffer.from('image   '),int(size),int(0),code);
 // On the PR base the paired reader returns only physical lines.
 const model=entis.semanticImage?entis.semanticImage(data,'chapter.csx'):entis.parse(data);
 return {model,data,labels};
}
const options=model=>model?.choices?.[0]?.options;
const targets=model=>options(model)?.map(o=>o.target);

test('Cotopha ChkSelect uses one-based registration order and both CJump polarities, even with identical flags',()=>{
 const {model,data,labels}=assemble(say('どちら？'),menu,
  check(2),branch(0,'test1'),'sea',say('海だ。'),jump('exit'),
  'test1',check(1),branch(1,'mountain'),jump('exit'),
  'mountain',say('山だ。'),'exit',end);
 const expected=[['山へ',0,'byte',labels.mountain],['海へ',0,'byte',labels.sea]];
 const tuple=r=>[r.text,r.selection,r.targetKind,r.target];
 assert.deepEqual(options(model)?.map(tuple),expected);
 assert.deepEqual(model.records.filter(r=>r.kind==='choice').map(tuple),expected);
 assert.equal(model.choices[0].after,0);
 assert.deepEqual(entis.parse(data),{lines:['どちら？','山へ','海へ','海だ。','山だ。'],anchors:[]});
});

test('Cotopha accepts a signed backward true edge, with no implicit target for an unchecked alternative',()=>{
 const {model,labels}=assemble('earlier',say('前の場面。'),end,
  option('残る',30),option('戻る',20),start,b(1),check(2),branch(1,'earlier'),end);
 assert.deepEqual(targets(model),[undefined,labels.earlier]);
 assert.equal(options(model)[0].targetKind,undefined);
 assert.equal(options(model)[1].targetKind,'byte');
});

test('Cotopha keeps registration order across rotated tests, mixed jump directions and repeated flags',()=>{
 for(let n=1;n<=8;n++)for(let trial=0;trial<32;trial++){
  const order=Array.from({length:n},(_,i)=>(i+trial)%n);
  if(trial%2)order.reverse();
  const parts=[say('始まる。')],later=[];
  for(let i=0;i<n;i++)parts.push(option('選択肢'+i,(trial+i)%3));
  parts.push(number(5),call('StartSelect',1),b(1));
  for(const [j,i] of order.entries()){
   parts.push('check'+j,check(i+1));
   const body=['option'+i,say('台詞'+i),jump('finish')];
   if((trial>>>(j%5))&1){
    parts.push(branch(1,'option'+i));
    later.push(...body);
   }else parts.push(branch(0,'check'+(j+1)),...body);
  }
  const {model,labels}=assemble(...parts,'check'+n,jump('finish'),...later,'finish',end);
  assert.deepEqual(targets(model),order.map((_,i)=>labels['option'+i]));
 }
});

test('Cotopha routes through the saved StartSelect status guards without mapping exit or return codes to choices',()=>{
 const status=number(1,3);
 const equal=n=>join(status,number(n),b(14,1));
 const {model,labels}=assemble(option('続ける'),option('待つ'),status,start,b(3,255,1),
  equal(30),equal(20),b(12,6),branch(0,'maybeReturn'),
  text('EXIT_SCENARIO'),call('Change',1),b(1),end,
  'maybeReturn',equal(40),branch(0,'choice'),end,
  'choice',check(1),branch(0,'exit'),'continue',say('続けよう。'),'exit',end);
 assert.deepEqual(targets(model),[labels.continue,undefined]);
 assert.deepEqual(model.records.map(r=>r.text),['続ける','待つ','続けよう。']);
});

test('Cotopha discards ambiguous choice state at a merge, across a scope or after another menu',()=>{
 const entry=number(1);
 for(const parts of [
  [entry,branch(0,'common'),menu,'common'],
  [entry,branch(0,'common'),menu,check(1),branch(0,'common'),end,'common'],
  [menu,check(1),branch(0,'common'),say('先に合流。'),'common'],
  [menu,b(5)],
  [menu,call('Other',0),b(1)],
  [menu,option('別の選択肢'),start,b(1)],
 ]){
  const {model}=assemble(...parts,check(2),branch(1,'last'),end,'last',end);
  assert.equal(options(model)?.length,2);
  assert.equal(options(model)[1].target,undefined);
 }
});

test('Cotopha rejects discarded, computed, wrong-mode, mismatched and non-selection branch conditions',()=>{
 for(const ops of [
  check(0),check(3),check(1,2),join(check(1),b(1),number(1)),
  join(check(1),number(1),b(14,1)),join(number(1,3),call('ChkSelect',1)),
  join(number(1),call('ChkSelect',2)),join(number(1),call('ChkFlagOn',1)),
  join(number(1,3),number(30),b(14,1)),join(number(1),b(1),call('ChkSelect',1)),
 ]){
  const {model}=assemble(menu,ops,branch(0,'end'),say('無関係。'),'end',end);
  assert.deepEqual(targets(model),[undefined,undefined]);
 }
 for(const prefix of [
  join(option('甲'),call('Select',0)),join(option('甲',0,2),start),
  join(option('甲'),call('StartSelect',0,3)),join(call('AddSelect',2),option('甲'),start),
 ]){
  const {model}=assemble(prefix,b(1),check(1),branch(1,'end'),say('無関係。'),'end',end);
  assert.deepEqual(targets(model),[undefined]);
 }
 for(const [slot,value] of [[2,30],[1,1],[1,50]]){
  const {model}=assemble(option('甲'),number(1,3),start,b(3,255,1),
   number(slot,3),number(value),b(14,1),branch(0,'check'),end,
   'check',check(1),branch(1,'exit'),say('別の条件。'),'exit',end);
  assert.deepEqual(targets(model),[undefined]);
 }
});

test('Cotopha keeps signed targets and unknowns in cached loose and NOA scenes without changing the paired reader',t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cotopha-choice-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const {data,labels}=assemble('back',say('朝だ。'),menu,check(1),branch(1,'back'),end);
 fs.mkdirSync(path.join(root,'system'));
 fs.writeFileSync(path.join(root,'system','intro.csx'),data);
 fs.writeFileSync(path.join(root,'data.noa'),noa({'script/packed.csx':data}));
 const snapshot=()=>entis.engine.scenes(root).map(s=>[s.name,entis.parse(s.read())]);
 const previous=snapshot(),sources=entis.engine.sources(root);
 assert.equal(previous.length,2);
 for(const [,physical] of previous)assert.deepEqual(physical,{lines:['朝だ。','山へ','海へ'],anchors:[]});
 const scripts=require('../services/script-model.cjs');
 const read=()=>entis.semanticScenes?scripts.read(root,path.join(root,'game.exe'),'entis'):previous.map(([,scene])=>scene);
 const scenes=read();
 assert.deepEqual(scenes?.map(targets),[[labels.back,undefined],[labels.back,undefined]]);
 const {scriptFields,ScriptLineSync}=require('../core/script-line-sync.cjs');
 for(const scene of scenes){
  const rows=scene.records.filter(r=>r.kind==='choice').map(r=>scriptFields(r));
  assert.deepEqual(rows.map(r=>[r.target,r.targetKind]),[[labels.back,'byte'],['unknown','unknown']]);
  const sync=new ScriptLineSync([scene]);
  sync.observe('朝だ。');
  assert.deepEqual(sync.choiceGroup(['山へ','海へ'])?.options.map(o=>o.target),[labels.back,undefined]);
 }
 assert.deepEqual(read().map(targets),scenes.map(targets));
 assert.deepEqual(entis.engine.sources(root),sources);
 assert.deepEqual(snapshot(),previous);
});

test('Cotopha requires an actual instruction on the matching edge',()=>{
 const bad=assemble(menu,check(1),branch(1,'body',1),'body',say('候補。'),end);
 assert.equal(bad.model,null);
 for(const parts of [
  [branch(1,'empty'),end,'empty'],[branch(0,'same'),'same',end],
  [branch(2,'end'),say('複合条件。'),'end',end],
 ]){
  const {model}=assemble(menu,check(1),...parts);
  assert.deepEqual(targets(model),[undefined,undefined]);
 }
});
