// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {GalNative}=require('../core/gal-native.cjs');
const naninovel=require('../core/naninovel-ui-source.cjs');

for(const engine of ['Naninovel','SiglusEngine4'])test(engine+' keeps stationary choices without repeating capture',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-choices-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const gal=new GalNative({native:dir,config:dir,hook:dir,logs:dir},0,()=>{});
 gal.state.bound=true;
 const hooks=gal.hooks,commands=[];
 gal.send=m=>commands.push(m);
 hooks.wanted=true;hooks.windowState={bound:true};hooks.lastSource='今日はどこへ行こうか。';
 const options=['学校へ戻る','公園へ向かう'];
 if(engine==='Naninovel'){
  const panels=new Map();
  for(const [id,text] of options.entries())naninovel.choice(hooks,panels,{panel:'1',event:'add',id:String(id),text});
 }else{
  hooks.originalText={choiceGroupAfter:()=>options};
  for(const text of [...options,options.join('／')])hooks.auxText({type:'hookAuxText',sourceName:engine,role:0,text});
  t.mock.timers.tick(450);
 }
 const requests=()=>commands.filter(m=>m.type==='choiceLocate'&&m.options?.length).length;
 const initial=requests();assert.ok(initial>0);
 for(const ms of [2000,4000,6000]){
  t.mock.timers.tick(ms);
  assert.equal(requests(),initial,'unchanged buttons must not request another screenshot');
 }
});
