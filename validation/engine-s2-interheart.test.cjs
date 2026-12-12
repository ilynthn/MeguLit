// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {zlc2,fpk}=require('./helpers/engine-fixtures-e.cjs');
const reader=require('../services/original-engines/interheart.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}
function words(...n){
 const b=Buffer.alloc(n.length*4);
 n.forEach((v,i)=>b.writeInt32LE(v,4*i));return b;
}
const act='ACT_A.txt',ptr='ACT_A_JA.PTR',txd='ACT_A_JA.TXD',script='A0020_001.spt';
function assets(){
 const text=[',雪が降る。','？？？,来たね、\\nきみ&heart;',',どこへ行く？',',西,東',',南へ'];
 const bodies=text.map(s=>Buffer.from(s));
 let at=0;
 const ranges=bodies.map((b,i)=>{const p=words(i+1,at,b.length);at+=b.length;return p;});
 const lines=['***SC_A0020_001','雪が降る。[1]','？？？　[2]','来たね、','きみ&heart;',
  '***SS_A0020_001_2_A0012_A0013','どこへ行く？[3]','// [12345]','西,東[4]','南へ[5]'];
 const msg=(id,line,n=1)=>words(1,0,808,0,line,n,7,id);
 return {
  [act]:Buffer.from(lines.join('\r\n')),
  [ptr]:Buffer.concat([Buffer.from('PTR '),words(bodies.length,0,0),...ranges]),
  [txd]:Buffer.concat(bodies),
  [script]:Buffer.concat([words(6),msg(2,2,3),words(5,0,0,0,99,99,7,2),msg(1,1),msg(3,6),msg(4,8),msg(5,9)]),
 };
}
const scenes=dir=>reader.semanticScenes?.(dir)??[];
test('Interheart SPT 1/7 binds ACT anchors, name and JA pool in command order',t=>{
 const dir=game(t,assets()),[m]=scenes(dir);
 assert.deepEqual(m?.records.map(r=>r.kind),['speaker-name','dialogue','narration','ui','choice','choice']);
 const row=scriptFields(m.records[1]);
 assert.deepEqual([row.speaker,row.hiddenName,row.text,row.voice],['？？？',true,'来たね、きみ','unknown']);
 assert.deepEqual(row.controls,[{at:4,type:'break'}]);
 assert.deepEqual(row.refs,[{start:6,end:6,ref:'&heart;'}]);
 assert.deepEqual(m.records.filter(isBody).map(r=>r.lineId),[4,68]);
 assert.deepEqual(m.choices.map(g=>[g.after,...g.options.map(o=>o.text)]),[[2,'西,東','南へ']]);
 assert.equal(m.records[3].role,'prompt');
 assert.equal(scriptFields(m.records[4]).target,'unknown');
 assert.equal(reader.semanticSources(dir).length,4);
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'game.exe');
 assert.equal(scripts.backend(exe,'interheart'),'interheart');
 assert.deepEqual(scripts.read(dir,exe,'interheart')[0].records.map(r=>r.text),m.records.map(r=>r.text));
 assert.deepEqual(reader.engine.sources(dir),[]);
});
test('Interheart semantic FPK reuses ZLC2 while legacy discovery still excludes PTR and TXD',t=>{
 const files=assets();
 for(const key in files)files[key]=zlc2(files[key]);
 files['stray.scr']=Buffer.from('これは本文ではありません。');
 const dir=game(t,{'data.fpk':fpk(files,{encrypted:true})});
 assert.deepEqual(scenes(dir).map(m=>m.name),['data.fpk/'+script]);
 assert.deepEqual(reader.engine.scenes(dir).map(s=>s.name),[script,act,'stray.scr']);
 assert.deepEqual(reader.semanticSources(dir),[path.join(dir,'data.fpk')]);
 files[ptr]=files[ptr].subarray(0,-1);
 assert.deepEqual(scenes(game(t,{'data.fpk':fpk(files,{encrypted:true})})),[]);
});
test('Interheart rejects conflicting ACT/SPT, bad extents, stale selections and unbound strings',t=>{
 assert.equal(scenes(game(t,assets())).length,1);
 for(const [key,i] of [[ptr,0],[ptr,8],[ptr,20],[ptr,32],[txd,2],[script,0],[script,4],
  [script,20],[script,24],[script,28],[script,32],[script,4+4*32+28]]){
  const files=assets();files[key][i]^=1;
  assert.deepEqual(scenes(game(t,files)),[]);
 }
 for(const [from,to] of [['[2]','[1]'],['？？？','花'],['南へ','海へ'],['_2_A','_3_A'],['SS_A0020','SS_A0099']]){
  const files=assets();files[act]=Buffer.from(files[act].toString().replace(from,to));
  assert.deepEqual(scenes(game(t,files)),[]);
 }
 const files=assets();delete files[script];
 assert.deepEqual(scenes(game(t,files)),[]);
});
