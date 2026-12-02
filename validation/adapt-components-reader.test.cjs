// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'adapt-reader-'));
process.env.MEGULIT_ROOT=root;process.env.MEGULIT_WORK=root;process.env.MEGULIT_RELAY_BASE='off';
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));
const {Reader}=require('../services/reader.cjs');
const components=require('../services/adapt-components.cjs');

function session(t){
  const stages=[],ends=[];
  t.mock.method(components,'end',s=>ends.push(s));
  const component={finish:stage=>stages.push(stage)};
  const reader=Object.assign(Object.create(Reader.prototype),{
    root,active:()=>true,emit(){},logVisibility(){},syncDialogSurface(){},setWorkPrompt(){},
    gamePid:7,gal:{hooks:{pid:7},send(){}},immersion:{bind(){},choices(){},source(){}},stats:{reset(){},line(){}},
    runtime:{config:()=>({}),services:()=>({gameEvent:async()=>{}}),localLearning:null},componentGame:component,componentRead:false,
  });
  const send=message=>Reader.prototype.event.call(reader,message);
  return {stages,ends,component,reader,send};
}
const gaveUp={hookGaveUp:true,hookReselectState:'connectionFailed'};
const line={hookSource:'今日はいい天気ですね',hookActive:true,processAttached:true};

test('a hook that stops reconnecting before the first real line is a hook-connect outcome',t=>{
  const s=session(t);
  s.send(gaveUp);
  assert.deepEqual(s.stages,['hook-connect']);
});

test('a hook lost after the session showed a real line is not a failure, and closing the game reports success',t=>{
  const s=session(t);
  s.send(line);s.send(gaveUp);
  assert.deepEqual(s.stages,[]);
  s.send({type:'gameClosed'});
  assert.deepEqual(s.stages,['ok']);
  assert.deepEqual(s.ends,[s.component]);
  assert.equal(s.reader.componentGame,null);
});

test('a game closed without any real line leaves the launch without an outcome',t=>{
  const s=session(t);
  s.send({...line,hookSourceOrigin:'history'});
  s.send({type:'gameClosed'});
  assert.deepEqual(s.stages,[]);
  assert.deepEqual(s.ends,[s.component]);
});
