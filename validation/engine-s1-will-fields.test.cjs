// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const test=require('node:test'),assert=require('node:assert/strict');
const {sjis,u16,wsc,willArc}=require('./helpers/engine-fixtures-f4a.cjs');
const reader=require('../services/original-engines/advhd.cjs');
const b=(...xs)=>Buffer.from(xs),str=s=>Buffer.concat([sjis(s),b(0)]);
const audio=(channel,voice,later=false)=>Buffer.concat([b(0x23,channel),Buffer.alloc(later?8:6),str(voice)]);
const message=(name,body)=>Buffer.concat([b(0x42,1,0,0,0),str(name),str(body)]);
function archive(t,scripts){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'will-fields-')),dir=path.join(root,'game');
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.mkdirSync(dir);
 fs.writeFileSync(path.join(dir,'Rio.arc'),willArc({WSC:scripts}));
 const scenes=(fields=true)=>reader.semanticScenes(dir,root,{wsc:true,fields});
 return {dir,root,scenes};
}

test('Will attributes explicit channels and sleep durations only to the adjacent script message',t=>{
 const story=Buffer.concat([
  b(0x22,0x42,0x41,0x23,0,0x26,0x42,0,0x29,0x41,0x42,0x23,0),
  audio(0,'a001'),message('？？？','「{雪:ゆき}だ'),b(0xb6,2,0),str('ね」%K'),
  b(0x82),u16(125),b(0),audio(3,'b001'),audio(7,'c001'),message('二人','「朝だ」'),
  b(0x82,255,255,0,0x41,3,0,0),str('窓を開けた。'),b(0xff)]);
 const {dir,root,scenes}=archive(t,{a01:story,broken:story.subarray(0,4)});
 const result=scenes();
 assert.deepEqual(result[0]?.records[1]?.voiceTracks,[{voice:'a001',channel:0}]);
 assert.equal(result.length,1);
 const [,single,,group,last]=result[0].records;
 assert.equal(single.voice,'a001');assert.equal(single.voiceOwner,undefined);
 assert.equal(single.text,'「雪だね」');
 assert.deepEqual(single.controls,[{at:5,type:'wait'},{at:5,type:'pause',value:'125ms'}]);
 assert.deepEqual(group.voiceTracks,[{voice:'b001',channel:3},{voice:'c001',channel:7}]);
 assert.equal(group.voice,undefined);assert.equal(group.controls,undefined);
 assert.equal(last.voiceTracks,undefined);
 assert.deepEqual(require('../services/script-model.cjs').read(root,path.join(dir,'Rio.exe'),'willadv'),result);
 assert.deepEqual(scenes(false),[]);
});

test('Will later 0x23 has the same channel prefix and keeps the old single voice projection for bind',t=>{
 const story=Buffer.concat([audio(6,'v21',true),wsc('葵','「おはよう」','朝だ。')]);
 const {scenes}=archive(t,{a02:story});
 const detail=scenes()[0]?.records[1];
 assert.deepEqual(detail?.voiceTracks,[{voice:'v21',channel:6}]);
 const {voiceTracks,...legacy}=detail;
 assert.deepEqual(scenes(false)[0].records[1],legacy);
 assert.equal(legacy.voice,'v21');assert.equal(legacy.color,undefined);
});
