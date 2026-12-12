// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {scnpac,sjis}=require('./helpers/engine-fixtures-e.cjs');
const {deflateSync}=require('node:zlib');
const reader=require('../services/original-engines/seraph.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}
const u=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const cat=(...parts)=>Buffer.concat(parts.map(v=>Buffer.isBuffer(v)?v:Buffer.from(Array.isArray(v)?v:[v])));
const item=s=>cat(0,sjis(s),0);
const block=(...ops)=>cat(0x43,...ops,255);
const imm=v=>cat(5,u(v),255);
function pack(t,...scripts){
 const file=scnpac(scripts.map(s=>cat(u(1),deflateSync(s))));
 return game(t,{'ScnPac.dat':file});
}
const scenes=dir=>reader.semanticScenes?.(dir)??[];
function menu(start,delta=0){
 const head=cat(0x52,imm(3),imm(0),imm(0),imm(0),imm(0));
 const a=cat(sjis('森へ'),0),b=cat(sjis('湖へ'),0);
 const next=start+head.length+4+6+a.length;
 const last=next+8+b.length;
 return cat(head,u(last+1),[0xfe,1],u(next+delta),a,[0x00,2,0xff,1],u(last),b,255);
}
test('Seraph SCN 43 reads voice, speed, cell width, break, wait and pages without inventing an actor',t=>{
 const first=block(0x18,u(403),item('静か'),[8,20],item('に'),0x14,[5,10],item('歩く'),
  [0x15,0x17],item('朝だ'),0x15);
 const script=cat([0xa5],sjis('画像の名前'),0,first,255);
 const dir=pack(t,script),[scene]=scenes(dir);
 assert.deepEqual(scene?.records.filter(isBody).map(r=>r.text),['静かに歩く','朝だ']);
 const row=scriptFields(scene.records[0]);
 assert.deepEqual([row.speaker,row.kind,row.voice,row.voiceOwner,row.size],['unknown','unknown','403','unknown','unknown']);
 assert.deepEqual(row.controls,[{at:2,type:'speed',value:20},{at:3,type:'break'},{at:3,type:'cellWidth',value:10},
  {at:5,type:'wait'},{at:5,type:'page'}]);
 assert.equal(scriptFields(scene.records[1]).voice,'unknown');
 assert.deepEqual(reader.engine.scenes(dir)[0].read(),script);
 assert.deepEqual(reader.semanticSources(dir),reader.engine.sources(dir));
});
test('Seraph SCN 52 validates bounds and records conditional options without treating menu end as their target',t=>{
 const prompt=block(item('どこへ？'),0x15);
 const script=cat(prompt,menu(prompt.length),block(item('次の場面')),255);
 const [scene]=scenes(pack(t,script));
 assert.deepEqual(scene?.records.map(r=>r.text),['どこへ？','森へ','湖へ','次の場面']);
 assert.deepEqual(scene.choices.map(g=>[g.after,...g.options.map(o=>o.text)]),[[0,'森へ','湖へ']]);
 assert.equal(scriptFields(scene.records[1]).target,'unknown');
 assert.equal(scene.choices[0].options[1].condition.expression,'0002');
 assert.deepEqual(scenes(pack(t,cat(prompt,menu(prompt.length,1),255))),[]);
});
test('Seraph SCN direct jumps order relocated blocks and suppress unreferenced data',t=>{
 const later=cat(block(item('二番目')),255);
 const first=block(0x18,u(31),item('最初'),0x18,u(32),item('だよ'));
 const assign=cat([0,0,1,255,10],sjis('値'),0);
 const start=assign.length+5;
 const script=cat(assign,10,u(start+later.length),later,first,10,u(start));
 const [scene]=scenes(pack(t,script));
 assert.deepEqual(scene?.records.map(r=>r.text),['最初だよ','二番目']);
 assert.deepEqual(scene.records[0].voiceTracks,[{voice:'31',at:0},{voice:'32',at:2}]);
 assert.equal(scriptFields(scene.records[0]).voice,'unknown');
 assert.deepEqual(scenes(pack(t,cat(255,first,255),cat([255,1],imm(0),u(12),first,255))),[]);
 const branch=cat([1],imm(1),u(11+later.length),later,first,255);
 assert.deepEqual(scenes(pack(t,branch))[0].records.map(r=>r.text),['二番目','最初だよ']);
});
test('Seraph SCN rejects short expressions, false text headers, corrupt instructions and interior targets',t=>{
 const say=block(item('桜の花'));
 assert.equal(scenes(pack(t,cat(say,255))).length,1);
 const bad=[say.subarray(0,-1),cat(say,0x43,0x1b,255),cat(say,0x01,255,u(0)),
  cat(say,10,u(3)),cat(say,13,imm(1),[1,0],u(2)),cat(67,0,0x81,0,255),cat(say,0x45,imm(3)),
  cat(say,0x98,0x03,[0,0,0,0],255),cat(item('桜の花'),255)];
 assert.deepEqual(scenes(pack(t,...bad)),[]);
});

test('Seraph semantic reads distinguish stored, LZ and double-packed scripts without executing a damaged header',t=>{
 const scripts=require('../services/script-model.cjs');
 const say=cat(block(item('朝が来た')),255);
 const good=cat(u(say.length),say.length-1,say);
 // A malformed unpacked-length header also looks like a valid jump to +5.
 const bad=cat(10,u(5),say);
 const dir=game(t,{'ScnPac.dat':scnpac([say,good,deflateSync(good),bad,deflateSync(bad)])});
 const exe=path.join(dir,'game.exe'),id=scripts.backend(exe,'seraph');
 assert.equal(id,'seraph');
 const models=scripts.read(dir,exe,id);
 assert.deepEqual(models.map(m=>[m.name,m.records[0].text]),[['00000','朝が来た'],['00001','朝が来た'],['00002','朝が来た']]);
 assert.deepEqual(reader.engine.scenes(dir)[3].read(),bad);
});
