// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {rld,rldSay,rldChoice}=require('./helpers/engine-fixtures-e.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const reader=require('../services/original-engines/exhibit.cjs');
const fields=row=>require('../core/script-line-sync.cjs').scriptFields(row);
const op=(code,ints=[],strs=[])=>({op:code,ints,strs});
const definition=(id,name)=>op(0x30,[],[[id,0,1,name,...Array(10).fill('')].join(',')]);
const say=(id,label,body,variant=5)=>({...op(0x1c,[id,...Array(13).fill(0)],[label,body]),variant});
// E588's fixture covers the seven-word shape. Set the high nibble on
// each extended instruction before optional RLD encryption.
function extended(commands,seed){
 const data=rld(commands);
 let at=data.readUInt32LE(8);
 for(const cmd of commands){
  if(cmd.variant)data[at+3]|=cmd.variant<<4;
  at+=4+cmd.ints.length*4;
  for(const s of cmd.strs)at+=(Buffer.isBuffer(s)?s:sjis(s)).length+1;
 }
 assert.equal(at,data.length);
 return seed?reader.crypt(data,seed):data;
}
function folder(t,files){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rld-instructions-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [file,data] of Object.entries(files)){
  const f=path.join(dir,file);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,data);
 }
 return dir;
}
function read(dir){
 const scenes=reader.semanticScenes?.(dir)||reader.engine.scenes(dir).map(s=>({
  name:s.name,records:reader.parse(s.read()).lines.map(text=>({text})),
 }));
 return Object.fromEntries(scenes.map(s=>[s.name,s]));
}

test('ExHIBIT resolves extended actor IDs inside one RLD directory without replacing hidden or ruby display labels',t=>{
 const seed=0xAD2B78EA;
 const data=extended([say(5,'？？？','声を聞いた。'),say(5,'《葵:あおい》','《海:うみ》だよ。'),
  say(5,'葵','別の版だ。',3),rldSay('記述','地の文。')],seed);
 const dir=folder(t,{
  'defChara.rld':extended([definition(5,'別人')]),
  'rld/defChara.rld':extended([definition(5,'春')],seed),
  'rld/scene.rld':data,
  'dat/other.rld':extended([say(5,'？？？','他の作品。')]),
 });
 const scenes=read(dir),rows=scenes['scene.rld'].records;
 assert.equal(rows[1]?.speakerId,'春');
 assert.equal(rows[1].speaker,'？？？');
 assert.equal(fields(rows[1]).hiddenName,true);
 assert.equal(rows[3].speaker,'葵');
 assert.equal(rows[3].speakerId,'春');
 assert.deepEqual(rows[2].readings,[{start:0,end:1,reading:'あおい'}]);
 assert.deepEqual(rows[3].readings,[{start:0,end:1,reading:'うみ'}]);
 assert.equal(fields(rows[5]).speakerId,'unknown');
 assert.equal(fields(rows[7]).speakerId,'unknown');
 assert.equal(rows[7].speaker,'記述');
 assert.equal(fields(scenes['other.rld'].records[1]).speakerId,'unknown');
 assert.equal(scenes['defChara.rld'],undefined);
 assert.deepEqual(reader.parse(data).lines,['？？？','声を聞いた。','《葵:あおい》','海だよ。','葵','別の版だ。','記述','地の文。']);
});

test('ExHIBIT rejects conflicting, empty and malformed actor definitions and requires the matching defChara table',t=>{
 const data=extended([1,2,3,4,5].map(i=>say(i,'？？？','誰だろう。')));
 const dir=folder(t,{
  'defChara.rld':extended([definition(1,'葵'),definition(1,'雪'),definition(2,'？？？'),
   op(0x30,[],['3,0,1,春']),definition(4,'夏')]),
  'wrong.rld':extended([definition(5,'秋')]),'scene.rld':data,
 });
 const body=read(dir)['scene.rld'].records.filter(r=>r.kind==='dialogue');
 assert.deepEqual(body.map(r=>fields(r).speakerId),['unknown','unknown','unknown','夏','unknown']);
 assert.ok(body.every(r=>r.speaker==='？？？'));
});

test('ExHIBIT 15 retains sparse option slots, independent annotations and immediate 1E clears',t=>{
 const data=extended([rldSay('《美:み》美《美:び》','風だ。'),op(0x1e),
  rldChoice(['*','《山:やま》へ','','海へ','*','町へ']),op(0x14,[99]),
  rldSay('*','空を見る。'),op(0xf0,[19]),op(0x1e),rldSay('*','星を見る。'),op(0x1e,[3])]);
 const rows=read(folder(t,{'scene.rld':data}))['scene.rld'];
 assert.deepEqual(rows.records.map(r=>r.text),['美美美','風だ。','山へ','海へ','町へ','空を見る。','星を見る。']);
 assert.deepEqual(rows.records[0].readings,[{start:0,end:1,reading:'み'},{start:2,end:3,reading:'び'}]);
 assert.equal(rows.choices[0].after,1);
 assert.deepEqual(rows.choices[0].options.map(o=>o.selection),[1,3,5]);
 assert.ok(rows.choices[0].options.every(o=>o.target==null&&o.targetKind==null));
 assert.deepEqual(rows.records[2].ruby,[['山','やま']]);
 assert.deepEqual(rows.records[1].controls,[{type:'clear',at:3}]);
 for(const r of rows.records.slice(5)){
  assert.equal(fields(r).controls,'unknown');
  assert.equal(fields(r).voice,'unknown');
 }
});
