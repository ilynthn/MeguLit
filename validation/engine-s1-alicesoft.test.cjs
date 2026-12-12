// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),zlib=require('node:zlib');
const {sco,A,R,expr,ald,ain39,sjis,u16,u32}=require('./helpers/engine-fixtures-c.cjs');
const alice=require('../services/original-engines/alicesoft.cjs');
const original=require('../services/original-text.cjs');
const B=s=>Buffer.from(s,'latin1');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'s1-alice-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [file,buf] of Object.entries(files))fs.writeFileSync(path.join(dir,file),buf);
 return dir;
}
const texts=scenes=>scenes.flatMap(s=>s.records.map(r=>r.text));
function read(id,dir){
 const file=path.join(__dirname,'../services/original-engines',id+'.cjs');
 return fs.existsSync(file)?require(file).semanticScenes?.(dir,null,'Story')||[]:[];
}

test('System 3 SCO keeps R and A, $ targets are verified instruction offsets, ] separates menus',t=>{
 const prefix=(left,right)=>[B('LC'),expr(1),expr(2),B('bg01:'),'夜の庭',R,'「誰？」',A,
  B('$'),u32(right),'右へ',B('$$'),u32(left),B('/!'),'左へ',B('\0$]'),
  B('$'),u32(left+1),'戻る',B('$]')];
 const left=sco(prefix(0,0)).length,right=sco([...prefix(0,0),'月の道。',A]).length;
 const page=sco([...prefix(left,right),'月の道。',A,'星の道。',A,'背景素材',B('\0')]);
 const dir=game(t,{'StorySA.ALD':ald([{name:'01.sco',volume:1,data:page}])});
 const legacy=['夜の庭\n「誰？」','右へ','左へ','戻る','月の道。','星の道。'];
 assert.deepEqual(alice.parse(page),{lines:legacy,anchors:[]});
 const scenes=read('alicesoft',dir);
 assert.deepEqual(texts(scenes),legacy);
 const [{records,choices}]=scenes;
 assert.deepEqual(records.map(r=>r.kind),['unknown','choice','choice','choice','unknown','unknown']);
 assert.equal(records[0].role,'body');
 assert.deepEqual(require('../core/script-line-sync.cjs').scriptFields(records[0]).controls,
  [{type:'break',at:3},{type:'wait',at:8}]);
 assert.deepEqual(choices.map(g=>[g.after,g.options.map(o=>[o.text,o.target,o.targetKind])]),
  [[0,[['右へ',right,'byte'],['左へ',left,'byte']]],[0,[['戻る',undefined,undefined]]]]);
 assert.deepEqual(records.slice(-2).map(r=>r.lineId),[left,right]);
 const bad=game(t,{'1.sco':sco([B('\x01'),'データ',A]),'2.sco':sco([B('$'),u32(left),'未完']),
  '3.sco':page.subarray(0,page.length-1)});
 assert.deepEqual(read('alicesoft',bad),[]);
});

test('System 3.9 reads MSGI through /| only, in SCO order, refreshing a changed AIN',t=>{
 const refs=[1,0,1].flatMap(id=>[B('/|'),u32(id),A]);
 const table=ain39(['雨の庭。','月の道。','使わない。']);
 const dir=game(t,{'System39.ain':table});
 assert.equal(alice.parse(table).lines.length,3);
 assert.deepEqual(read('alicesoft',dir),[]);
 fs.writeFileSync(path.join(dir,'story.sco'),sco(refs,{version:'S380'}));
 assert.deepEqual(texts(read('alicesoft',dir)),['月の道。','雨の庭。','月の道。']);
 fs.writeFileSync(path.join(dir,'System39.ain'),ain39(['雨の庭。','雪の道。']));
 assert.deepEqual(texts(read('alicesoft',dir)),['雪の道。','雨の庭。','雪の道。']);
});

const op=(command,...args)=>Buffer.concat([u16(command),...args.map(u32)]);
function ain(version,code,strings,compressed=false){
 const data=Buffer.concat(code),text=strings.map(sjis);
 const messages=compressed?[B('MSG1'),u32(text.length),u32(0),...text.flatMap(s=>[u32(s.length),s.map((b,i)=>b+i+0x60)])]:
  [B('MSG0'),u32(text.length),...text.flatMap(s=>[s,B('\0')])];
 const raw=Buffer.concat([B('VERS'),u32(version),B('KEYC'),u32(123),B('CODE'),u32(data.length),data,...messages]);
 if(!compressed)return raw;
 const z=zlib.deflateSync(raw);
 return Buffer.concat([B('AI2\0'),u32(0),u32(raw.length),u32(z.length),z]);
}

for(const version of [6,11])test('System4 v'+version+' reads CODE MSG references, not table order or other operands',t=>{
 const args=version>=11?[0,1,2]:[0,1],strings=['雨が降る。','星が見える。','使わない。'];
 const code=[op(0x61,1),op(0x00,0x59),op(0x41,2),op(0x5a,...args),op(0x59,1),
  op(0x76,...(version>=11?[0,1]:[])),op(0x59,0),op(0x7e,1),op(0x61,2),op(0x59,1),op(0x7e,2)];
 const story=ain(version,code,strings,version>=11);
 const dir=game(t,{'Story.ain':story,'Extra.ain':ain(version,[op(0x59,0)],['別の作品です。'.repeat(32)])});
 assert.deepEqual(original.readAin(story).lines,strings);
 const scenes=read('system4',dir);
 assert.deepEqual(texts(scenes),[strings[1],strings[0],strings[1]]);
 assert.deepEqual(scenes.map(s=>s.records.length),[2,1]);
 assert.equal(scenes[0].records[0].lineId,version>=11?32:28);
 assert.ok(scenes.every(s=>s.records.every(r=>r.kind==='unknown'&&r.role==='body')));
 const reader=require('../services/original-engines/system4.cjs');
 assert.deepEqual(reader.semanticSources(dir,null,'Story'),[path.join(dir,'Story.ain')]);
 const scripts=require('../services/script-model.cjs');
 const exe=path.join(dir,'Story.exe'),root=game(t,{});
 assert.equal(scripts.backend(exe,'system4'),'system4');
 assert.deepEqual(texts(scripts.read(root,exe,'system4')),texts(scenes));
 assert.deepEqual(texts(scripts.read(root,path.join(dir,'Extra.exe'),'system4')),['別の作品です。'.repeat(32)]);
 for(const bad of [[op(0xffff),op(0x59,1)],[u16(0x59)],[op(0x59,3)],[]]){
  fs.writeFileSync(path.join(dir,'Story.ain'),ain(version,bad,strings));
  assert.deepEqual(read('system4',dir),[]);
 }
});
