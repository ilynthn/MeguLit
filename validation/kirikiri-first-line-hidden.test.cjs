// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 云端实测（没校准过的 KAG3 游戏）：每次启动的第一句都由游戏自己画出来，两秒后才藏。引擎层在这句之前一秒就已经接管隐藏，
   内核却还要先露一句原文来核对，把隐藏撤了。它要等第一句报上位置，才知道引擎层在。
   这里走真实的 HookNative 和 HookControl，断言桥收到的隐藏开关；没有启动游戏和桥。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {HookNative}=require('../core/hook-native.cjs'),{HookControl}=require('../core/hook-control.cjs'),Profiles=require('../core/profiles/index.cjs');
const {seededFor}=require('./helpers/kirikiri-seeded.cjs');
function rig(t,profile,embeddable){
 t.mock.timers.enable({apis:['setTimeout']});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-krkr-first-'));let now=1000;const bridge=[],events=[];
 const hooks=new HookNative({native:dir,hook:dir,logs:path.join(dir,'logs')},m=>events.push(m),()=>{},()=>now);
 clearInterval(hooks.timer);hooks.trace=()=>{};hooks.send=v=>bridge.push(v);hooks.profile=profile;
 hooks.state={...hooks.state,hookActive:true,receivedText:true,hookThreads:[{id:'k:1',selected:true,embeddable,name:'KAGParser.dll'}]};
 const state={bound:true,gameProcessId:123,gameStarted:'1',gameHwnd:'456',coverEnabled:true};
 const styleSync={latest:null,status(){},request(){},begin(){},cancel(){},endWindowCapture(){},configure(){}};
 const host={hooks,styleSync,state,preferences:{hookProfile:'embed',hookHide:true,hookAutoStart:true,bindEnabled:true,maskMode:'hook',autoGameStyle:true},onEvent:m=>events.push(m),notify(){},send(){},placement:{current:null,on:true}};
 host.save=p=>{host.preferences=p;hooks.configure(p,state);};
 const control=new HookControl(host,()=>now);
 Object.assign(hooks,{ownTextFn:()=>true,compositedFn:()=>true,process:{stdin:{writable:false}},pid:123,started:'1',identity:'123|1'});
 t.after(()=>{control.finishStyleSync(false,true);clearTimeout(hooks.giveWayTimer);fs.rmSync(dir,{recursive:true,force:true});});
 return {hooks,control,bridge,host,state,line(text){now+=1600;hooks.emitSource(text,'live');control.source(text);},
  hiding:()=>bridge.filter(v=>v.type==='enable'||v.type==='disable').at(-1)?.type==='enable'};
}
for(const embeddable of [true,false])test('没校准过的 KiriKiri 游戏：第一句从头到尾都藏着，不先露给游戏画（'+(embeddable?'能写回的文字流':'只能读的文字流')+'）',t=>{
 const r=rig(t,Profiles.profileFor({engine:'kirikiri',exe:'krkr.exe'}),embeddable);
 /* as at the start of a game process (core/gal-native.cjs): the first line is to be looked at before the hide */
 r.hooks.preflight=true;r.hooks.configure(r.host.preferences,r.state);r.control.start(embeddable?'embed':'read',true);
 r.line('朝の駅には、まだ誰もいなかった。');
 assert.equal(r.hooks.enabled,true,'隐藏开着');assert.deepEqual(r.bridge.filter(v=>v.type==='disable'),[]);
});
test('有种子的 KiriKiri 游戏照原来的流程；引擎层三句都没报位置就让回去，重新先看后藏',()=>{
 const hide=p=>[p.hide.preflight,p.hide.drawsHidden];
 assert.deepEqual(hide(seededFor('kirikiri',{engine:'kirikiri',exe:'krkr.exe'})),[null,null]);
 const back=Profiles.profileFor({engine:'kirikiri',exe:'krkr.exe',advice:false,noPlaces:true});
 assert.deepEqual(hide(back),[null,null]);assert.equal(back.placement.calibrateThenHide,true);
});
