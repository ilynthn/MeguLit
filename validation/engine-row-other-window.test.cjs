// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-01 (S25, a game nobody calibrated): the game's own 「クイックロードしますか？」 was read as the next line of the story and stood in the message
   window under the box. The engine says which layer the lines stand in and which one holds the question. Through the real HookNative. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {PassThrough}=require('node:stream'),{EventEmitter}=require('node:events');
const {HookNative}=require('../core/hook-native.cjs'),Profiles=require('../core/profiles/index.cjs');
const tmp=p=>fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),p));
const T='ToMe_ENGINE_TEXT engine=artemis ',wait=ms=>new Promise(r=>setTimeout(r,ms));
const row=(id,text)=>T+'ev=text role=probe id='+id+' x=0 y=360 size=65 hidden=0 text='+text;
const ASK='クイックロードしますか？';
async function game(t,learned=true){
 const dir=tmp('window-game-'),native=tmp('n-'),hook=tmp('h-'),logs=tmp('l-');
 fs.writeFileSync(path.join(dir,'system.ini'),'[WINDOWS]\r\nWIDTH = 1920\r\nHEIGHT = 1080\r\n');
 const out=new PassThrough(),child=Object.assign(new EventEmitter(),{stdout:out,stdin:{write:()=>true,on(){}},kill(){}});
 fs.writeFileSync(path.join(native,'HookBridge.exe'),'');for(const n of ['LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(hook,n),'');
 const lines=[];let skew=0;
 const h=new HookNative({native,hook,logs},e=>{if(e.type==='hook'&&e.hookSource&&e.hookSource!==lines.at(-1))lines.push(e.hookSource);},()=>child,()=>Date.now()+skew);
 clearInterval(h.timer);h.start({pid:process.pid,hwnd:'1',name:'game.exe',started:'1234567890123'});h.process=child;h.send=()=>{};h.trace=()=>{};
 h.setProfile(Profiles.profileFor({engine:'artemis',exe:'D:/g/Unknown.exe'}),{folder:dir,engine:'artemis',exe:'D:/g/Unknown.exe'},h.identity||HookNative.runOf(process.pid,'1234567890123'));
 t.after(()=>{require('../core/engine-body-row.cjs').reset(h);clearInterval(h.timer);for(const d of [dir,native,hook,logs])fs.rmSync(d,{recursive:true,force:true});});
 const send=async(...all)=>{for(const m of all)out.write(JSON.stringify(m)+'\n');for(let i=0;i<3;i++)await new Promise(r=>setImmediate(r));};
 const g={h,lines,tell:(...all)=>send(...all.map(line=>({type:'hookEngineText',line}))),
  say(text){skew+=2000;h.sourcePage({sourceName:'Artemis64x',sourceCode:'HS8@0:game.exe',origin:'live',text},'game');}};
 if(learned)await send({type:'hookEngineDraw',engine:'artemis',line:'ToMe_DRAWRUN engine=artemis learned v=1 line=1.80.mw.adv_adv whole=1'});
 g.say('季節は夏――――');return g;
}
test('the question of the game\'s own box never becomes the line; the story goes on after it',async t=>{
 const g=await game(t);
 await g.tell(row('600.dl.text',ASK));g.say(ASK);g.say(ASK);
 assert.deepEqual(g.lines,['季節は夏――――']);
 await wait(600);g.h.pageOver=true;await wait(1100);
 assert.deepEqual(g.lines,['季節は夏――――'],'a page stood over the line');
 g.h.pageOver=false;await g.tell(T+'ev=gone id=600.dl.text');g.say('今日も暑い。');
 assert.deepEqual(g.lines,['季節は夏――――','今日も暑い。']);
});
test('answered before the page was seen: the words left with their box and are not read',async t=>{
 const g=await game(t);
 await g.tell(row('600.dl.text',ASK));g.say(ASK);await g.tell(T+'ev=gone id=600.dl.text');await wait(1700);
 assert.deepEqual(g.lines,['季節は夏――――']);
});
test('a second message window is read: its first line after the wait, the next ones at once',async t=>{
 const g=await game(t);
 await g.tell(row('700.novel','夜が来た。'));g.say('夜が来た。');await wait(1700);
 assert.equal(g.lines.at(-1),'夜が来た。');
 await g.tell(row('700.novel','星が見える。'));g.say('星が見える。');assert.equal(g.lines.at(-1),'星が見える。');
});
test('the message window itself, words in no other layer, and a game whose window is not known yet: read at once',async t=>{
 const g=await game(t);
 await g.tell(row('1.80.mw.adv_sub','ここは港だ。'),row('600.dl.text','港だ'));
 g.say('ここは港だ。');assert.equal(g.lines.at(-1),'ここは港だ。');
 g.say('風が強い。');assert.equal(g.lines.at(-1),'風が強い。');
 const n=await game(t,false);await n.tell(row('600.dl.text',ASK));n.say(ASK);assert.equal(n.lines.at(-1),ASK);
});
