// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {mjoCode,majiroArc}=require('../../validation/helpers/engine-fixtures.cjs');
const engine=require('../../services/original-engines/majiro.cjs');
const scripts=require('../../services/script-model.cjs');
const {executable}=require('../../services/original-engines/rust-reader.cjs');

const code=(...ops)=>mjoCode(ops);
function tag(buf,opcode){buf.writeUInt16LE(opcode);return buf;}
const jump=(opcode,delta)=>tag(code(['br',delta]),opcode);
const local=(store,flags=0x60,hash=0x13579,slot=2)=>tag(code(['st',flags,hash,slot]),store?0x1b0:0x802);
const pop=Buffer.from([0x2f,0x08]);
const line=code(['line',3]),end=code(['ret']);
const concat=(...parts)=>Buffer.concat(parts);
function ask(labels,discard=false) {
 const push=code(...labels.slice().reverse().map(s=>['ldstr',s]));
 const call=tag(code(['callp',0x0a7a489c,labels.length]),discard?0x810:0x80f);
 return concat(push,call);
}
function object(body){
 const header=Buffer.alloc(32);header.write('MajiroObjX1.000');header.writeUInt32LE(body.length,28);
 return concat(header,engine.crypt(body));
}
function cases(head,arms){
 const parts=[head,jump(0x830,0)],offsets={};
 for(const [button,payload] of arms){
  parts.push(line,code(['ldc',button]),line,jump(0x831,line.length+payload.length),line);
  offsets[button]=String(Buffer.concat(parts).length);
  parts.push(payload);
 }
 return {body:concat(...parts,end),offsets};
}
function game(t,files){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'majiro-case-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'game'),exe=path.join(dir,'sample.exe');
 fs.mkdirSync(dir);fs.mkdirSync(path.dirname(executable(root)));
 fs.copyFileSync(process.env.TEST_ENGINE,executable(root));
 for(const [name,bytes]of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return {dir,root,exe,read:(options={fields:true})=>engine.semanticScenes(dir,root,options)};
}
const message=code(['text','春　「行こう」'],['proc'],['ctrl','p'],['ctrl','w']);
const left=code(['callp',0x245,0],['text','左だ。'],['proc'],['ctrl','p']);
const right=code(['ldstr','resource.ogg'],['callp',0x246,1],['text','右だ。'],['proc'],['ctrl','p']);
const labels=['左を選ぶ','右を選ぶ'];
const choice=ask(labels),cleanup=code(['callp',0x7531,0]);

test('Majiro locates inline arms by their one-based comparison and decoded instruction addresses',t=>{
 const {body,offsets}=cases(concat(message,choice,line),[[2,right],[1,left]]);
 const {root,exe,read}=game(t,{'path.mjo':object(body)});
 const original=read({}),[m]=read(),group=m.choices[0];
 assert.deepEqual(group.options.map(o=>[o.text,o.target,o.targetKind,o.selection]),[
  [labels[0],offsets[1],'byte',1],[labels[1],offsets[2],'byte',2]]);
 assert.equal(group.after,1);
 assert.deepEqual(m.records.filter(r=>r.kind==='choice').map(r=>r.target),[offsets[1],offsets[2]]);
 assert.deepEqual(m.records.filter(r=>r.kind!=='choice'),original[0].records.filter(r=>r.kind!=='choice'));
 assert.ok(original[0].choices[0].options.every(o=>o.target==null));
 assert.deepEqual(read({fields:true,live:true}),original);
 assert.deepEqual(scripts.read(root,exe,'majiro'),[m]);
 assert.deepEqual(read({}),original);
});

test('Majiro reloads an unchanged integer local and tracks cancellation separately from captions',t=>{
 const slot=concat(local(true),pop,line,cleanup,line,local(false));
 const head=concat(choice,slot),exec=code(['ldstr','day_two'],['syscallp',0x718ef651,1]);
 const {body,offsets}=cases(head,[[1,left],[-1,jump(0x82c,0)],[2,exec]]);
 // Cancellation jumps back to byte zero, not to option number zero.
 body.writeInt32LE(-Number(offsets[-1])-6,Number(offsets[-1])+2);
 const {read}=game(t,{'stored.mjo':object(body)});
 const [m]=read(),[group]=m.choices;
 assert.deepEqual(group.options.map(o=>[o.target,o.targetKind]),[[offsets[1],'byte'],['day_two','label']]);
 assert.equal(group.cancelTarget,'0');
 assert.equal(group.cancelTargetKind,'byte');
 assert.deepEqual(m.records.filter(r=>r.kind==='choice').map(r=>r.text),labels);
 assert.equal(read({})[0].choices[0].cancelTarget,undefined);
});

test('Majiro CALLP displays the same choice helper but discards its selection',t=>{
 const next=cases(ask(labels,true),[[1,left],[2,right]]);
 const data=concat(message,ask(['確認'],true),next.body);
 const {read}=game(t,{'drop.mjo':object(data)});
 const [m]=read();
 assert.deepEqual(m.choices.map(g=>g.options.map(o=>o.text)),[['確認'],labels]);
 assert.ok(m.choices.every(g=>g.options.every(o=>o.target==null&&o.targetKind==null)));
 assert.deepEqual(read({})[0].choices,[]);
});

test('Majiro refuses clobbered locals, alternate predecessors, cycles, duplicate cases and invalid addresses',t=>{
 const stored=concat(local(true),pop),load=local(false);
 const via=(between,tail=load)=>concat(choice,stored,between,tail);
 const arms=[[1,left],[2,right]],files={};
 const variants={
  valid:via(line),
  overwrite:via(concat(code(['ldc',1]),stored)),
  wrongSlot:via(line,local(false,0x60,0x13579,1)),
  wrongHash:via(line,local(false,0x60,0x24680)),
  modified:via(line,local(false,0x61)),
  global:concat(choice,local(true,0x20),pop,local(false,0x20)),
  parameter:concat(choice,local(true,0x60,99,-1),pop,local(false,0x60,99,-1)),
  wrongStack:via(code(['callp',0x999,1])),
  redirected:concat(jump(0x82d,choice.length+stored.length),via(line)),
  jumpIn:concat(jump(0x82d,choice.length),via(line)),
 };
 for(const [name,head] of Object.entries(variants))files[name+'.mjo']=object(cases(head,arms).body);
 files['duplicate.mjo']=object(cases(choice,[[1,left],[1,right]]).body);
 files['badAddress.mjo']=object(cases(choice,[[1,jump(0x82c,1)],[2,right]]).body);
 const cyclic=cases(choice,arms).body;
 const first=choice.length+6;
 cyclic.writeInt32LE(first-(first+line.length*2+12),first+line.length*2+8);
 files['cycle.mjo']=object(cyclic);
 const bad=cases(choice,arms).body;
 bad.writeInt32LE(1,choice.length+2);
 files['operand.mjo']=object(bad);
 const {read}=game(t,files),models=read();
 assert.deepEqual(models.find(m=>m.name==='valid.mjo').choices[0].options.map(o=>o.targetKind),['byte','byte']);
 assert.equal(models.length,Object.keys(files).length);
 for(const scene of models)if(scene.name!=='valid.mjo'){
  const options=scene.choices[0].options;
  assert.deepEqual(options.map(o=>o.text),labels,scene.name);
  assert.ok(options.every(o=>o.target==null&&o.targetKind==null),scene.name);
 }
});

test('Majiro patch replacement uses its own arm offsets while preserving an unpatched scenario',t=>{
 const original=cases(choice,[[2,right],[1,left]]);
 const update=cases(concat(message,ask(['北へ','南へ'])),[[1,left],[2,right]]);
 const base={'same.mjo':object(original.body),'other.mjo':object(original.body)};
 const {read}=game(t,{'scenario.arc':majiroArc(base),'update.arc':majiroArc({'same.mjo':object(update.body)})});
 const models=read();
 assert.deepEqual(models.map(s=>s.choices[0].options.map(o=>[o.text,o.target])),[
  [[labels[0],original.offsets[1]],[labels[1],original.offsets[2]]],
  [['北へ',update.offsets[1]],['南へ',update.offsets[2]]],
 ]);
 assert.ok(read({}).every(m=>m.choices[0].options.every(o=>o.target==null)));
});
