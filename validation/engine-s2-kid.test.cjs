// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const kid=require('../services/original-engines/kid.cjs');
const {lnk}=require('./helpers/engine-fixtures-f4b.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}
const bytes=(...xs)=>Buffer.concat(xs.map(x=>typeof x==='number'?Buffer.from([x]):x));
const le=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};

function script(events,dialogs,files=[],gap=0){
 const offsets=(p,items)=>items.map(b=>{const value=le(p);p+=b.length;return value;});
 const first=12+4*events.length+gap;
 const table=first+events.reduce((sum,b)=>sum+b.length,0);
 const filenames=table+4*dialogs.length;
 const start=filenames+4*files.length;
 const fileStart=start+dialogs.reduce((sum,b)=>sum+b.length,0);
 return bytes(Buffer.from('SC3\0'),le(table),le(filenames),...offsets(first,events),Buffer.alloc(gap),
  ...events,...offsets(start,dialogs),...offsets(fileStart,files),...dialogs,...files);
}
const ref=i=>bytes(0xff,i&255,i>>8);

test('KID LNK + LND > SC3 follows FF references, skips non-script data and binds 0D voice, 01 line break and 02 wait',t=>{
 const events=bytes(0x10,5,sjis('雨の音'),0,0,0,0x10,0x0d,0,0,0,0x10,0x19,0x10,0x44,0xff,0,
  0xfe,0xe0,0xff,0,0,0,0,0,ref(2),ref(1),0,6,ref(0));
 const scr=script([events,bytes(0,8,0,2,0),ref(0)],[
  bytes(sjis('出てはいけない。'),0),bytes(sjis('夜が来た。'),0),
  bytes(0x0e,0x0d,Buffer.from('ka_002'),0,5,0x80,0,0,sjis('朝が来た。'),1,sjis('空は青い。'),2,0)
 ],[bytes(sjis('背景画像'),0)],5);
 const dir=game(t,{'script.dat':lnk({'day.scr':scr,'system.scr':scr,'copy.txt':scr},{pack:['day.scr']})});
 const models=kid.semanticScenes?.(dir);
 assert.deepEqual(models?.map(s=>s.name),['day.scr']);
 assert.deepEqual(kid.semanticSources(dir),kid.engine.sources(dir));
 const [scene]=models;
 assert.deepEqual(scene.records.map(r=>r.text),['朝が来た。\n空は青い。','夜が来た。']);
 const [first,second]=scene.records.map(r=>scriptFields(r));
 assert.equal(isBody(scene.records[0]),true);
 assert.equal(first.voice,'ka_002');
 assert.deepEqual(first.controls,[{at:5,type:'break'},{at:11,type:'wait'}]);
 for(const field of ['kind','speaker','voiceOwner','colors','window','size'])assert.equal(first[field],'unknown');
 assert.equal(second.voice,'unknown');
 assert.deepEqual(Object.keys(kid.engine.parse(scr)),['lines','anchors']);
});

test('KID 0B conditional choices remain in source order and never use the question ID as a destination',t=>{
 const menu=bytes(0x0b,0,19,0,0x0b,1,sjis('東へ'),1,0x0b,2,0x81,0,0,sjis('西へ'),1,0);
 const scr=script([bytes(ref(1),ref(0),ref(1))],[menu,bytes(sjis('行こう。'),0)]);
 const dir=game(t,{'script.dat':lnk({'choice.scr':scr})});
 const scene=kid.semanticScenes?.(dir)?.[0];
 assert.deepEqual(scene?.records.map(r=>r.text),['行こう。','東へ','西へ','行こう。']);
 assert.notEqual(scene.records[0].id,scene.records[3].id);
 assert.equal(scene.choices.length,1);
 assert.equal(scene.choices[0].after,0);
 assert.equal(scene.records[2].conditional,true);
 assert.equal(scene.choices[0].options[1].conditional,true);
 assert.equal(scriptFields(scene.records[2]).conditional,true);
 for(const r of scene.records.slice(1,3)){
  assert.equal(r.kind,'choice');
  assert.equal(scriptFields(r).target,'unknown');
  assert.equal(scriptFields(r).targetKind,'unknown');
 }
});

test('KID malformed tables and unknown event instructions do not turn payload bytes into dialogue',t=>{
 const dialogs=[bytes(sjis('読み込まない。'),0)];
 const invalid=script([ref(0)],dialogs);
 invalid.writeUInt32LE(invalid.length+1,invalid.readUInt32LE(4));
 const dir=game(t,{'script.dat':lnk({
  'broken.scr':invalid,'unknown.scr':script([bytes(0x42,0x42,ref(0))],dialogs),
  'offset.scr':script([ref(8)],dialogs),'wide.scr':script([bytes(0xfe,0xe0,ref(0))],dialogs),
  'text.scr':script([ref(0)],[bytes(0x0d,sjis('台詞ではない'),0,0)]),
  'short.scr':Buffer.from('SC3\0')
 })});
 assert.deepEqual(kid.semanticScenes?.(dir),[]);
});
