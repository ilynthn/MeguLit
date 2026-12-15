// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-03 (owner, test pack combined-1203a, ひぐらしのなく頃に奉 綿流し編): Alt+T → 校准 → 校准当前句 said 「请在游戏里推进一句」 and
   measured only after the next line; until then the game's line and the speaker name 「圭一の母」 stood under the reader's line.
   hook-events of that run: `replacement paused for baseline`, `text path unity: legacy TextArea hide=0` (the current line is back
   in the original 25 ms after the click), then nothing for 14 s until the player advanced. This game's hide is a switch, so the
   line to measure is on screen as soon as the hide is paused. The real HookNative, HookControl, GameStyleSync and Reader message
   handler run here; only the bridge process and the probe process are not started. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const {HookNative}=require('../core/hook-native.cjs'),{HookControl}=require('../core/hook-control.cjs'),{GameStyleSync}=require('../core/game-style-sync.cjs'),{Reader}=require('../services/reader.cjs'),Profiles=require('../core/profiles/index.cjs');
const PREVIOUS='　…何だってこんな健全な時間に起きちゃったんだ。',CURRENT='「圭一〜、起きてる〜？！',NEXT='「圭一〜、起きてる〜？！　電話よー！」';
const HIGURASHI={exeSha256:'ddccddb5679519199196854fe5020c73c79bcceceb3125c674dc1bfbbcbbb75c'},MANOSABA={exeSha256:'8bccd5415151accc86f2f6e093b45fac29da2a7bfdf06df953e62edf5b17c5be'};
function rig(t,input,{hide=true,coverEnabled=true}={}){
 t.mock.timers.enable({apis:['setTimeout']});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-calibrate-current-'));fs.writeFileSync(path.join(dir,'GameStyleProbe.exe'),'fixture');
 let now=1000;const events=[],bridge=[],hooks=new HookNative({native:dir,hook:dir,logs:path.join(dir,'logs')},m=>events.push(m),()=>{},()=>now);
 clearInterval(hooks.timer);hooks.trace=()=>{};hooks.send=v=>bridge.push(v);hooks.state={...hooks.state,hookActive:true,receivedText:true};
 hooks.profile=Profiles.profileFor(input);
 const child=new EventEmitter();child.stdout=new PassThrough();child.stdin=new PassThrough();child.kill=()=>child.emit('exit',0);
 const requests=[];child.stdin.on('data',d=>{for(const l of String(d).split('\n'))if(l.trim())requests.push(JSON.parse(l));});
 const state={bound:true,gameProcessId:123,gameStarted:'1',gameHwnd:'456',coverEnabled,processAttached:true,streamSelected:true};
 const preferences={hookProfile:hide?'embed':'read',hookHide:hide,hookAutoStart:true,bindEnabled:true,maskMode:'hook',autoGameStyle:false}; // 新作品自动校准 is not what is tested here
 let control;const style=new GameStyleSync({native:dir,config:dir},m=>{events.push(m);if(m.gameStyleState==='measured')control.finishStyleSync(true);else if(['timeout','unavailable','unmatched'].includes(m.gameStyleState))control.finishStyleSync(false);},()=>child);
 const host={hooks,styleSync:style,state,preferences,onEvent:m=>events.push(m),notify(){},send(){},save(){},placement:{current:null}};
 control=new HookControl(host,()=>now);control.running=true;control.plan=hide?'embed':'read';
 Object.assign(hooks,{ownTextFn:()=>false,compositedFn:()=>false,process:{stdin:{writable:false}},pid:123,started:'1'});
 hooks.configure(preferences,state);style.configure(preferences,state);
 const line=text=>{now+=1600;hooks.emitSource(text,'live');style.observe(text);control.source(text);};
 line(PREVIOUS);line(CURRENT);bridge.length=0;events.length=0;
 t.after(()=>{control.finishStyleSync(false,true);style.stop();child.stdout.end();child.stdin.end();fs.rmSync(dir,{recursive:true,force:true});});
 const reader={active:()=>true,gal:{...host,controller:control}};
 return {hooks,control,style,events,bridge,requests,line,
  click:part=>Reader.prototype.message.call(reader,{type:'gameStyleSync',key:'',part,owner:'reader:1'}),
  tick:ms=>{now+=ms;t.mock.timers.tick(ms);},
  states:()=>events.filter(m=>m.gameStyleState).map(m=>m.gameStyleState),
  /* what the player sees: the bridge hides the line while its last switch is 'enable'; the reader steps aside on gameStyleReveal */
  hiding:()=>bridge.filter(v=>v.type==='enable'||v.type==='disable').at(-1)?.type==='enable',
  aside:()=>events.filter(m=>'gameStyleReveal' in m).at(-1)?.gameStyleReveal===true,
  answer:(id,found)=>child.stdout.write(JSON.stringify(found?{id,capture:'wgc',result:{valid:true,width:1280,height:720,inkLeft:232,inkTop:596,inkHeight:27,style:{x:18.1,y:82.7,width:48,japaneseSize:30,textColor:'#ffffff'}}}:{id,capture:'wgc',result:{valid:false,reason:'source-not-found',width:1280,height:720}})+'\n')};
}
const flush=()=>new Promise(done=>setImmediate(done));
const CLANNAD={engine:'siglus',exe:'SiglusEngine_Steam.exe',title:'CLANNAD',exeSha256:'116a1b6ab5902bb6dc49e25086b1ef6f07d941dbb090b497fb7a158e997dea2d'};
for(const [title,game] of [['CLANNAD（克兰娜德）',CLANNAD],['魔法少女ノ魔女裁判（魔法少女的魔女审判）',MANOSABA]]){
 test(title+' 关闭隐藏后沿用内嵌方案，校准当前可见原文，无需推进或重新打开隐藏',async t=>{
  const r=rig(t,game,{coverEnabled:false});
  const line='「今度、歌詞とかちゃんと聴いてみてよ、イカしてるから」';
  r.line(line);
  await r.click('all');await flush();
  assert.equal(r.states().includes('advance'),false,'原文可见时不能提示已经清空');
  assert.equal(r.requests.length,1);
  assert.equal(r.requests[0].source,line);
  r.answer(r.requests[0].id,true);await flush();
  assert.equal(r.events.find(m=>m.gameStyleState==='measured')?.gameStyle.inkTop,596);
  assert.equal(r.hiding(),false);
  assert.equal(r.aside(),false);
 });
}
for(const part of ['all','text'])test('ひぐらしのなく頃に奉 綿流し編, 隐藏原文 on: 校准当前句 ('+part+') measures the line that is on screen, without advancing',async t=>{
 const r=rig(t,HIGURASHI);assert.equal(r.hooks.profile.gameKey,'higurashi-hou-ch2-watanagashi');assert.equal(r.hiding(),false,'no switch since the line was hidden');
 await r.click(part);await flush();
 assert.equal(r.states().includes('advance'),false,'the player is not asked to advance a line');
 assert.equal(r.hiding(),false,'the hide is paused: the game shows the current line in the original');
 assert.deepEqual(r.bridge.filter(v=>v.type==='disable').length,1);
 assert.equal(r.aside(),true,'the reader steps aside at once: the original never stands under the reader\'s line');
 assert.equal(r.requests.length,1,'the probe is asked right away');assert.equal(r.requests[0].source,CURRENT,'for the current line');
 assert.equal(r.requests[0].manual,true);
 r.answer(r.requests[0].id,true);await flush();
 const measured=r.events.find(m=>m.gameStyleState==='measured');
 assert.equal(measured?.gameStyle.inkTop,596);assert.equal(measured.gameStyleOwner,'reader:1');
 assert.equal(r.hiding(),true,'the line is hidden again');assert.equal(r.aside(),false,'and the reader draws it again');
});
test('ひぐらしのなく頃に奉 綿流し編: a first read that came before the game drew the line again is repeated on the same line',async t=>{
 const r=rig(t,HIGURASHI);await r.click('text');await flush();
 r.answer(r.requests[0].id,false);await flush();
 assert.equal(r.states().at(-1),'waitingOriginal');assert.equal(r.aside(),true);
 r.tick(1300);await flush();
 assert.equal(r.requests.length,2);assert.equal(r.requests[1].source,CURRENT);
 r.answer(r.requests[1].id,true);await flush();
 assert.ok(r.events.some(m=>m.gameStyleState==='measured'));assert.equal(r.hiding(),true);
});
test('ひぐらしのなく頃に奉 綿流し編: clicking 校准当前句 again while it measures still measures the current line',async t=>{
 const r=rig(t,HIGURASHI);await r.click('text');await flush();await r.click('text');await flush();
 assert.equal(r.states().includes('advance'),false);assert.equal(r.aside(),true);
 assert.equal(r.requests.at(-1).source,CURRENT);
});
test('ひぐらしのなく頃に奉 綿流し編, 隐藏原文 off: the reader keeps its line while the visible original is measured (as before)',async t=>{
 const r=rig(t,HIGURASHI,{hide:false});await r.click('text');await flush();
 assert.equal(r.requests[0]?.source,CURRENT);assert.equal(r.events.some(m=>'gameStyleReveal' in m),false);
});
test('a hide that writes the line itself (魔法少女ノ魔女裁判, TMP write-back) cannot give the line back: it still measures the next line (as before)',async t=>{
 const r=rig(t,MANOSABA);assert.equal(r.hooks.profile.gameKey,'magical-girl-witch-trials');
 await r.click('all');await flush();
 assert.equal(r.states().at(-1),'advance');assert.equal(r.requests.length,0);assert.equal(r.aside(),false,'the reader stays while it waits');
 r.line(NEXT);r.tick(500);await flush();
 assert.equal(r.requests.at(-1)?.source,NEXT);assert.equal(r.aside(),true);
});
test('the profile key: off by default, on for the 07th Unity TMP text target only',()=>{
 assert.equal(Profiles.profileFor({}).hide.pauseShowsLine,false);
 assert.equal(Profiles.profileFor({engine:'unity'}).hide.pauseShowsLine,false);
 assert.equal(Profiles.profileFor(MANOSABA).hide.pauseShowsLine,false);
 assert.equal(Profiles.profileFor(HIGURASHI).hide.pauseShowsLine,true);
});
