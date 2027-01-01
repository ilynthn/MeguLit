// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-01 两部显卡层的游戏，云端录像和日志：
   うたわれるもの 散りゆく者への子守唄（传颂之物 致逝者的摇篮曲）第二次启动，位置早就学会了，第一句还是先露原文再空 1.2 秒；
   Fate/stay night REMASTERED（命运之夜 重制版）第二次启动第一句没人画，第一次启动时读画面得来的那句旁边又多画了一份。
   这里走核心的真实模块：学会的位置存在本机 -> 下次启动 HookNative 一开始就让桥隐藏 -> 第一句交给阅读层。
   原生那一段在 native/gpuhide/selftest/redraw.cpp 和 remember.cpp，桥那一段在 HookBridge --self-test */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {HookNative}=require('../core/hook-native.cjs'),{HookControl}=require('../core/hook-control.cjs'),Profiles=require('../core/profiles/index.cjs'),auto=require('../core/auto-profile.cjs');
const KEY='a'.repeat(64),GPU='v=1 rt=1280,720,0 bb=1280,720 area=0,540,1280,170 gh=24.5 tex=1024x1024',FIRST='深い森の中を、一台の馬車が進んでいた。',SECOND='「見えてきました」',THIRD='車輪の音だけが響く。';
const pause=ms=>new Promise(r=>setTimeout(r,ms));

/* one start: the bridge is there, the exe's storage is bound, the text stream has spoken; stored: what an earlier start left */
function start(t,{stored=GPU,profile=Profiles.profileFor({exe:'D:/g/old.exe',exeSha256:KEY}),embeddable=false,preferences={}}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-gpu-first-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 if(stored)assert.equal(auto.learnedStore(root,KEY,'gpu',stored),true);
 const sent=[],events=[],h=new HookNative({native:root,hook:root,logs:root},m=>events.push(m),()=>{},()=>1000);clearInterval(h.timer);t.after(()=>{clearTimeout(h.gpuAnswer?.timer);clearTimeout(h.layoutHeldTimer);});
 h.trace=()=>{};h.ownTextFn=()=>true;h.compositedFn=()=>false;h.target={pid:123,hwnd:'456',started:'1'};h.pid=123;h.started='1';h.identity='123|1';
 h.process={kill(){},stdin:{writable:true,write:s=>{sent.push(JSON.parse(s));}}};
 h.learnedStorage={run:HookNative.runOf(123,'1'),load:l=>auto.learnedLoad(root,KEY,l),save:(l,text)=>auto.learnedStore(root,KEY,l,text)};
 h.state.hookThreads=[{id:'a',name:'GetGlyphOutlineW',selected:true,embeddable,sample:FIRST}];
 const state={bound:true,gameProcessId:123,gameStarted:'1',gameHwnd:'456',coverEnabled:true,layout:{clientWidth:1280,clientHeight:720}};
 const host={state,hooks:h,preferences:{hookProfile:'read',hookHide:true,hookAutoStart:true,bindEnabled:true,maskMode:'hook',hookFast:true,autoGameStyle:true,...preferences},
  styleSync:{latest:null,status(){},request(){},begin(){},stop(){}},send(){},notify(){},onEvent(){},save(p){host.preferences=p;h.configure(p,state);}};
 const control=new HookControl(host);control.running=true;control.plan=host.preferences.hookProfile;h.onRemembered=()=>control.remembered();h.onGpuKnown=()=>control.gpuKnown();
 h.configure(host.preferences,state);h.setProfile(profile,{exe:'D:/g/old.exe'});control.apply();
 const line=text=>{const before=events.length;h.source({type:'hookSource',text,origin:'live',sourceName:'GetGlyphOutlineW',sourceCode:'HW8'},'GetGlyphOutlineW');return events.slice(before);};
 const chars=text=>h.charRects(`ToMe_CHARS engine=gpu line=1 hidden=1 sw=1280 sh=720 vx=0 vy=0 vw=0 vh=0 n=${[...text].length} rects=${[...text].map((_,i)=>`${200+i*30},560,30,30`).join(';')} text=${text}`);
 const picture=text=>{h.ocr={shown:new Map(),said:new Map(),done:new Set(),timer:null,lastText:''};h.publishOcrLine(text,[{id:'1'}],null);};
 return {picture,h,sent,events,control,host,root,line,chars,hides:()=>h.enabled===true,aside:()=>h.state.hookGameDraws===true,last:()=>sent.filter(m=>m.type==='enable'||m.type==='disable').at(-1)?.type};
}
for(const embeddable of [true,false])test('位置上次就学会了：这次第一句到之前就藏着，第一句归阅读层画（文本流'+(embeddable?'能':'不能')+'写回）',async t=>{
 const g=start(t,{embeddable});await pause(20);
 assert.deepEqual(g.sent.filter(m=>m.type==='learned'),[{type:'learned',layer:'gpu',text:GPU}]);
 assert.equal(g.hides(),true,'第一句还没来，隐藏已经开着');assert.equal(g.last(),'enable');
 g.line(FIRST);assert.equal(g.h.state.hookSource,FIRST);assert.equal(g.h.state.hookSourceShownByGame,false,'这一句不是游戏自己显示的');assert.equal(g.aside(),false,'阅读层不让开');
 g.chars(FIRST);for(const text of [SECOND,THIRD]){g.line(text);assert.equal(g.hides(),true,text);assert.equal(g.aside(),false,text);}
});
test('没学过的游戏照旧：第一句留给游戏，先看清楚再藏',async t=>{
 const g=start(t,{stored:null,embeddable:true});await pause(20);assert.equal(g.hides(),false);
 g.line(FIRST);assert.equal(g.h.state.hookSourceShownByGame,true);assert.equal(g.hides(),false);
});
test('显卡层说位置对不上了：原文照常显示，回到先看清楚再藏，存着的那份也删掉',async t=>{
 const g=start(t,{embeddable:true});await pause(20);assert.equal(g.hides(),true);g.line(FIRST);
 require('../core/engine-learned.cjs').keep(g.h,'gpu','none');require('../core/gpu-known.cjs').refuse(g.h,'test');assert.equal(auto.learnedLoad(g.root,KEY,'gpu'),null);
 assert.equal(g.hides(),false);assert.equal(g.last(),'disable');assert.equal(g.aside(),true,'屏幕上这一句是游戏的');
 g.line(SECOND);assert.equal(g.aside(),true,'下一句也是游戏的');assert.equal(g.hides(),false);
});
test('连着三句显卡层一声不吭：不再当作已经藏住，游戏的字照常显示',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});const g=start(t,{embeddable:true});await null;await null;assert.equal(g.hides(),true);
 const {ANSWER_MS}=require('../core/gpu-known.cjs');
 g.line(FIRST);assert.equal(g.aside(),false);t.mock.timers.tick(ANSWER_MS);assert.equal(g.aside(),true,'没有回音：这一句让给游戏');assert.equal(g.hides(),true);
 for(const text of [SECOND,THIRD]){g.line(text);t.mock.timers.tick(ANSWER_MS);t.mock.timers.tick(ANSWER_MS);}assert.equal(g.hides(),false);
});
test('玩家关了隐藏原文、按了 Alt+H：记得位置也不藏',async t=>{
 const off=start(t,{preferences:{hookHide:false}});await pause(20);assert.equal(off.hides(),false);assert.notEqual(off.last(),'enable');
 const g=start(t,{embeddable:true});await pause(20);assert.equal(g.hides(),true);g.host.state.coverEnabled=false;g.h.configure(g.host.preferences,g.host.state);g.control.modeChanged();assert.equal(g.hides(),false);
});
test('从画面上读来的一句就在画面上：没校准过的游戏里不再另画一份日文；视频字幕不算',t=>{
 const g=start(t,{stored:null});g.picture('プロローグ');
 assert.equal(g.h.state.hookSource,'プロローグ');assert.equal(g.h.state.hookSourceShownByGame,true);
 g.h.movieLine({ja:'どこかで、鐘が鳴っている。'});assert.equal(g.h.state.hookSource,'どこかで、鐘が鳴っている。');assert.equal(g.h.state.hookSourceShownByGame,false);
});
test('校准过的游戏：存着什么都不提前藏，读画面得来的句子照旧画',async t=>{
 const g=start(t,{profile:Profiles.profileFor({})});await pause(20);assert.deepEqual(g.sent.filter(m=>m.type==='learned'),[]);assert.equal(g.h.gpuKnown?.()||false,false);
 g.picture('プロローグ');assert.equal(g.h.state.hookSourceShownByGame,false);
});
