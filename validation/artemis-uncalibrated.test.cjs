// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 an Artemis game no seed knows (core/profiles/engines/artemis.cjs `uncalibrated`): what the layout hook says about the
   game's text layers (native/megulithook/ArtemisTags.h, checked by selftest/artemistags.cpp) through the real HookNative: where the
   line is put, what stays the game's own, and when the line leaves with its window. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {PassThrough}=require('node:stream'),{EventEmitter}=require('node:events');
const {HookNative}=require('../core/hook-native.cjs'),Profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs');
const {seededFor}=require('./helpers/kirikiri-seeded.cjs');
const tmp=p=>fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),p));
const bare=Profiles.profileFor({engine:'artemis',exe:'D:/g/Unknown.exe'});
const T='ToMe_ENGINE_TEXT engine=artemis ';
const probe=(id,x,y,text,size=28)=>T+'ev=text role=probe id='+id+' x='+x+' y='+y+' size='+size+' hidden=0 text='+text;

async function game(t,profile=bare,files={}){
 const dir=tmp('artemis-game-');files={'system.ini':'[WINDOWS]\r\nWIDTH = 1280\r\nHEIGHT = 720\r\n',...files};
 for(const [name,text] of Object.entries(files)){fs.mkdirSync(path.dirname(path.join(dir,name)),{recursive:true});fs.writeFileSync(path.join(dir,name),text);}
 const out=new PassThrough(),child=Object.assign(new EventEmitter(),{stdout:out,stdin:{write:()=>true,on(){}},kill(){}});
 const native=tmp('n-'),hook=tmp('h-'),logs=tmp('l-');
 fs.writeFileSync(path.join(native,'HookBridge.exe'),'');for(const n of ['LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(hook,n),'');
 const events=[];let clock=1e12;
 const h=new HookNative({native,hook,logs},e=>events.push(e),()=>child,()=>clock);
 clearInterval(h.timer);
 h.start({pid:process.pid,hwnd:'1',name:'game.exe',started:'1234567890123'});h.process=child;h.send=()=>{};h.trace=()=>{};
 h.setProfile(profile,{folder:dir,engine:'artemis',exe:'D:/g/Unknown.exe'},h.identity||HookNative.runOf(process.pid,'1234567890123'));
 t.after(()=>{clearInterval(h.timer);clearTimeout(h.engineBodyRows?.timer);for(const d of [dir,native,hook,logs])fs.rmSync(d,{recursive:true,force:true});});
 return {h,events,
  async raw(m){out.write(JSON.stringify(m)+'\n');for(let i=0;i<3;i++)await new Promise(r=>setImmediate(r));},
  async tell(...lines){for(const line of lines)out.write(JSON.stringify({type:'hookEngineText',line})+'\n');for(let i=0;i<3;i++)await new Promise(r=>setImmediate(r));},
  say(text){clock+=2000;h.sourcePage({sourceName:'Artemis2',sourceCode:'HS8@0:game.exe',origin:'live',text},'game');
   const last=events.filter(e=>e.type==='hook'&&typeof e.hookSource==='string').at(-1);return last&&{text:last.hookSource,box:last.hookSourceLayout||null};},
  dialog:()=>events.filter(e=>e.type==='hookDialog').map(e=>e.visible)};
}

test('the line stands where the layer that holds it stands, in that layer\'s size; the name and a button are not the line',async t=>{
 const g=await game(t);
 await g.tell(probe('1.80.mw.adv_name',150,500,'ロベルト'),probe('1.80.mw.adv_text',180,560,'今日は晴れだから、'),probe('1.80.mw.adv_text',180,560,'今日は晴れだから、散歩に行こう。'),probe('9.1',1100,690,'SAVE',14));
 assert.deepEqual(g.say('今日は晴れだから、散歩に行こう。'),{text:'今日は晴れだから、散歩に行こう。',box:{client:[1280,720],x:180,y:560,w:920,h:160}});
 assert.deepEqual(g.h.state.hookDialogueMetrics,{width:1280,size:28});
 /* another speaker, another window place: the place follows */
 await g.tell(probe('1.80.mw.adv_text',300,540,'え？'));
 assert.deepEqual(g.say('え？').box,{client:[1280,720],x:300,y:540,w:680,h:180});
});

test('a later sentence of a page that keeps the earlier ones, a layer in the right half or without a canvas: no place is made up',async t=>{
 const g=await game(t);
 await g.tell(probe('5.1',100,80,'夜が来た。'));assert.equal(g.say('夜が来た。').box.y,80);
 await g.tell(probe('5.1',100,80,'夜が来た。星が見える。'));assert.equal(g.say('星が見える。').box,null);
 await g.tell(probe('5.1',900,80,'月も出ている。'));assert.equal(g.say('月も出ている。').box,null);
 const n=await game(t,bare,{'system.ini':''});
 await n.tell(probe('5.1',100,80,'夜が来た。'));assert.equal(n.say('夜が来た。').box,null);
});

test('the line leaves with its layer (menu, title) and comes back with it or with the next line; other layers move nothing',async t=>{
 const g=await game(t);
 await g.tell(probe('7.1',100,560,'雨が降っている。'),probe('menu.1',20,20,'セーブ'));g.say('雨が降っている。');
 const wait=()=>new Promise(r=>setTimeout(r,360));
 /* a caption that showed the words once is not yet the dialogue layer */
 await g.tell(probe('cap.1',400,40,'朝。'));g.say('朝。');await g.tell(T+'ev=gone id=cap.1');await wait();assert.deepEqual(g.dialog(),[]);
 await g.tell(probe('7.1',100,560,'風が強い。'));g.say('風が強い。');await g.tell(probe('7.1',100,560,'空が暗い。'));g.say('空が暗い。');
 await g.tell(T+'ev=gone id=menu.1');await wait();assert.deepEqual(g.dialog(),[]);
 await g.tell(T+'ev=show id=7.1 value=0');await wait();assert.deepEqual(g.dialog(),[false]);
 await g.tell(T+'ev=show id=7.1 value=1');assert.deepEqual(g.dialog(),[false,true]);
 /* between two lines the script closes and opens the window: no absence */
 await g.tell(T+'ev=gone id=7.1',probe('7.1',100,560,'傘がない。'));g.say('傘がない。');await wait();assert.deepEqual(g.dialog(),[false,true]);
 await g.tell(T+'ev=gone id=7.1');await wait();assert.equal(g.dialog().at(-1),false);
 g.say('どこの層にもない行。');assert.equal(g.dialog().at(-1),true,'a line no layer explains is never kept away');
});

const IET={'system/adv_gptran.lua':'POSZ_NAME_WIN = 910\nPOSZ_SELECT_WIN = 950\nPOSZ_BACKLOG = 2500\n',
 'system/adv_talk_name.lua':'function AD_AdvSpeakerApp(e)\n local root_id = POSZ_NAME_WIN\nend\nfunction AD_AdvSpeakerApp01(e, root_id)\n id = root_id..".1"\n e:tag{ "chgmsg", id = id, layered = 1 }\nend\n',
 'system/adv_select_win.lua':'function AD_SelectWinMake(e)\n local root_id = POSZ_SELECT_WIN\nend\nfunction AD_SelectWinMake00(e)\n local base_id = string.format("%d.%d", root_id, index)\n for i=0,1 do\n  id = string.format("%s.1.%d", base_id, i)\n  AD_SelectWinFontFrame00(e, param, id, text)\n end\nend\nfunction AD_SelectWinFontFrame00(e, param, root_id)\n local id = root_id\n e:tag{ "chgmsg", id = id, layered = 1 }\nend\n'};
const wire=(g,p)=>{g.h.setProfile(p,{folder:g.h.profileInput.folder});return ED.krkrControlText(ED.settings(g.h.hookDrawProfile())).split('\r\n').filter(s=>/^#(layer |names)/.test(s));};
test('names, options and history: only the layers the scripts name, the name only when the player asked; every other layer is read, never blanked',async t=>{
 const g=await game(t,bare,IET);g.h.enabled=true;
 assert.deepEqual(wire(g,bare),['#layer 910.1=name','#layer 950.*.1.*=choice','#layer **=probe'],'no #names line: the hook leaves the name to the game');
 g.h.preferences={...g.h.preferences,hookHideNames:true};
 assert.ok(wire(g,bare).includes('#names'));
 const u=await game(t);u.h.enabled=true;assert.deepEqual(wire(u,bare),['#layer **=probe'],'scripts built another way: the game keeps its names and options');
 u.h.enabled=false;assert.deepEqual(wire(u,bare),['#layer **=probe']);
});

test('a calibration left by the version before: the line is drawn once, at its layer, and hidden by the write-back alone',async t=>{
 for(const mode of ['hide','read']){
  const p=Profiles.profileFor({engine:'artemis',exe:'D:/g/Unknown.exe',auto:{calibrate:{positionSource:'engine',textBox:{x:90,y:540,w:1000,h:140,client:[1280,720]},hideMethod:mode},page:{effectFrames:null},hide:{textEffectsRead:mode==='read'},placement:{firstLineAnchor:'box'}}});
  assert.match(p.layers,/engine-uncalibrated\+auto/);
  const g=await game(t,p,IET);g.h.enabled=true;
  assert.deepEqual(g.h.bridgeProfile().embedGlyphPieces,['^(?:Artemis2|EmbedArtemis|Artemis64x)$'],'one hand hides the line');
  await g.tell(probe('900.1',180,560,'今日は晴れ。'));
  assert.deepEqual(g.say('今日は晴れ。'),{text:'今日は晴れ。',box:{client:[1280,720],x:180,y:560,w:920,h:160}},mode);
  assert.equal(g.events.filter(e=>e.type==='hook'&&e.hookSource==='今日は晴れ。').length,1);
 }
});

test('a game with a seed: no layer is probed, nothing about the place or the size changes',async t=>{
 const seeded=seededFor('artemis'),g=await game(t,seeded,IET);g.h.enabled=true;
 assert.doesNotMatch(seeded.layers,/engine-uncalibrated/);
 assert.deepEqual(wire(g,seeded),[]);
 await g.tell(probe('900.1',180,560,'今日は晴れ。'));
 assert.equal(g.say('今日は晴れ。').box,null);assert.equal(g.h.state.hookDialogueMetrics??null,null);assert.deepEqual(g.dialog(),[]);
});

test('the brackets and a line without kana are blanked with the dialogue on every writable build; a seeded game keeps its list',()=>{
 const pieces=p=>p.source.embedGlyphPieces.map(s=>new RegExp(s)),blanked=(p,name)=>pieces(p).some(r=>r.test(name));
 for(const name of ['Artemis2','EmbedArtemis','Artemis64x'])assert.ok(blanked(bare,name),name);
 for(const name of ['Artemis1','Artemis4A','Artemis4W','Artemis'])assert.equal(blanked(bare,name),false,name);
 assert.deepEqual(seededFor('artemis').source.embedGlyphPieces,['^Artemis2$']);
});

test('the size on the screen is read off the lines the game draws first, then the text is hidden; a seeded game hides from the first line',async t=>{
 assert.equal(seededFor('artemis').placement.calibrateThenHide,false);
 const g=await game(t);assert.equal(g.h.layoutWaits,true,'the game draws the first lines itself');
 await g.tell(probe('5.1',100,80,'夜が来た。',40));g.say('夜が来た。');
 assert.ok(!g.h.layoutOther,'a layer that only knows its corner and a nominal size does not stand in for the picture');
});

test('the dialogue layer is hidden as a layer, so the line on screen can come back at once; a seeded game keeps the blanks',()=>{
 const text=p=>ED.krkrControlText(ED.settings(p)).split('\r\n');
 assert.ok(text(Profiles.profileFor({engine:'artemis'})).includes('#layerhide'));
 assert.equal(text(seededFor('artemis')).includes('#layerhide'),false);assert.equal(Profiles.DEFAULTS.draw.artemisLayerHide,false);
});

/* 2026-12-24 the characters the engine laid out (native/megulithook/ArtemisLines.h, run by selftest/run-artemisbody.cmd) */
const rowCells=(rows,x=160,y=500)=>rows.map((row,i)=>(i?'0,0,0,0,a;':'')+[...row].map((ch,j)=>[x+j*24,y+i*40,24,24,ch.charCodeAt(0).toString(16)].join(',')+';').join('')).join('');
const laid=(page,rows,size=[1,1])=>['ToMe_UNITYLINE cells','line',page,1,...size,24,'ffffff',0,rows.join('\n').length,rowCells(rows)].join('\t');
test('a line the engine laid out is the line, in the rows and places it has on the game\'s canvas; the picture is not waited for, the streams are not read',async t=>{
 const g=await game(t);g.h.windowState={bound:true,gameProcessId:4242,clientWidth:1920,clientHeight:1080};
 const rects=()=>g.events.filter(e=>e.type==='hookCharRects'&&e.rects?.length).at(-1);
 const lines=()=>[...new Map(g.events.filter(e=>e.type==='hook'&&e.hookSource).map(e=>[e.hookSequence,e.hookSource])).values()];
 const {receive}=require('../core/unity-lines.cjs');
 assert.equal(g.h.layoutWaits,true,'until then the game draws its text');
 receive(g.h,laid(1,['「今日は晴れだから、','散歩に行こう。」']));
 assert.equal(g.h.layoutWaits,false);
 assert.equal(g.h.profile.hide.engineAlone,true,'the engine says when the line leaves, not the wait marker of the picture');
 assert.deepEqual(lines().map(s=>s.replace(/\n/g,'')),['「今日は晴れだから、散歩に行こう。」']);
 assert.deepEqual([rects().engine,rects().sw,rects().sh,rects().hidden,rects().rects[0],rects().rects.at(-1)],['artemis',1280,720,true,[160,500,24,24],[328,540,24,24]]);
 /* a layer the engine had already fitted to the window: its places are the window's */
 receive(g.h,laid(1,['「今日は晴れだから、','散歩に行こう。」'],[1851,1041]));assert.deepEqual([rects().sw,rects().sh],[1851,1041]);
 /* the layout call's own stream brings the same words in pieces */
 g.h.sourcePage({sourceName:'Artemis2',sourceCode:'HS8@0:game.exe',origin:'live',text:'散歩に行こう。'},'game');
 receive(g.h,laid(2,['え？']));await new Promise(r=>setTimeout(r,800));
 assert.deepEqual(lines().map(s=>s.replace(/\n/g,'')),['「今日は晴れだから、散歩に行こう。」','え？']);
 receive(g.h,laid(3,['「……」']));await new Promise(r=>setTimeout(r,800));
 assert.equal(lines().at(-1),'「……」');assert.equal(rects().rects.length,4,'a silence has its place too');
});

/* 2026-12-24 (live): the reader drew the line in the window the game's scripts describe, at its own size and out of the game's box, and
   nothing brought it back after the history; the places of the line's own characters were there all the time */
test('a line whose characters the engine placed gets no window of its own from the scripts or from its layer',async t=>{
 const g=await game(t),text='「今日は晴れだから、散歩に行こう。」';g.h.windowState={bound:true,gameProcessId:4242,clientWidth:1920,clientHeight:1080};
 assert.equal(g.h.profile.placement.scriptLayout,true);
 await g.tell(probe('1.80.mw.adv',160,500,text));
 assert.ok(g.say(text).box,'until the engine said the characters the layer gives the box');
 require('../core/unity-lines.cjs').receive(g.h,laid(1,[text]));
 await g.tell(probe('1.80.mw.adv',160,500,'え？本当に行くの？'));
 require('../core/unity-lines.cjs').receive(g.h,laid(2,['え？本当に行くの？']));await new Promise(r=>setTimeout(r,800));
 assert.equal(g.h.profile.placement.scriptLayout,false);
 const last=g.events.filter(e=>e.type==='hook'&&e.hookSource).at(-1);
 assert.deepEqual([last.hookSource,last.hookSourceLayout],['え？本当に行くの？',null]);
});

/* 2026-12-24 (live): 1.2 s into the first line of a scene the picture took the box that had faded in for a closed window; the reader left, the
   game's text was hidden, and the box stood empty until the next click */
test('while the engine reports the line, a picture in which the text box changed is no closed window',async t=>{
 const g=await game(t);g.h.windowState={bound:true,gameProcessId:4242,clientWidth:1920,clientHeight:1080};
 const {GalNative}=require('../core/gal-native.cjs'),{receive}=require('../core/unity-lines.cjs');
 const stale=box=>Object.assign(Object.create(GalNative.prototype),{hooks:g.h}).staleScene({type:'dialogScene',visible:false,box});
 assert.equal(stale(true),false);
 receive(g.h,laid(1,['「今日は晴れだから、散歩に行こう。」']));
 assert.equal(stale(true),true);assert.equal(stale(false),false,'a whole scene that changed is still asked of the picture');
 receive(g.h,'ToMe_UNITYLINE gone\tline\t1');
 assert.equal(stale(true),false,'the engine took the line away');
});

/* 2026-12-24 (live): learning switched on over a standing line. The reader's page takes seconds to load and asks for the state then */
test('the stream picked again after the line says nothing about it: a reader page that loads later is given the line',async t=>{
 const g=await game(t);g.h.windowState={bound:true,gameProcessId:4242,clientWidth:1920,clientHeight:1080};
 require('../core/unity-lines.cjs').receive(g.h,laid(1,['「今日は晴れだから、散歩に行こう。」']));
 await g.raw({type:'hookStatus',hookMessage:'x',hookActive:true,processAttached:true,streamSelected:true,receivedText:false,replacementState:'clear-requested'});
 assert.equal(g.h.state.receivedText,true);
 assert.equal(g.h.state.hookSource,'「今日は晴れだから、散歩に行こう。」');
 require('../core/unity-lines.cjs').receive(g.h,'ToMe_UNITYLINE gone\tline\t1');
 await g.raw({type:'hookStatus',hookMessage:'x',hookActive:true,processAttached:true,streamSelected:true,receivedText:false});
 assert.equal(g.h.state.receivedText,false);
});

/* 2026-12-24 (live): the reader's page takes seconds to load after learning is switched on, and the box stood empty until it had.
   2026-12-26: a seeded game too (its page never came up on a first start, and its text was gone); a page that loads again gives it back */
test('the original stays until the reader page stands, then it is hidden, in a seeded game as well; a page that loads again gives it back',async t=>{
 const {Runtime}=require('../services/runtime.cjs');
 for(const [profile,bareGame] of [[bare,true],[seededFor('artemis'),false]]){
  const g=await game(t,profile),h=g.h,runtime={readerReady:false,libraryOnly:()=>false,emit(){},readerStatus:()=>({}),healthLog:()=>'',watchPage(){},reader:{gal:{hooks:h}}};
  h.readerPageReady=()=>runtime.readerReady===true;
  const state={...h.state,bound:true,coverEnabled:true,gameProcessId:process.pid,gameStarted:'1234567890123',gameHwnd:'1',processName:'game'};
  h.layoutLearn=null;if(bareGame)h.layoutFound('artemis');
  h.configure({hookAutoStart:true,bindEnabled:true,hookHide:true,hookProfile:'embed'},state);
  assert.equal(h.enabled,false,'nobody draws the line yet');
  await Runtime.prototype.readerHealth.call(runtime,{phase:'ready'}).catch(()=>{});
  assert.equal(h.enabled,true);
  await Runtime.prototype.readerHealth.call(runtime,{phase:'loading:gal'}).catch(()=>{});
  assert.equal(h.enabled,false,'the page loads again: the game draws its own line');
 }
});

test('the sentences of the game\'s log are no options; options found while the line was away go when it is back',async t=>{
 const g=await game(t),h=g.h;h.windowState={bound:true,gameProcessId:4242,clientWidth:1920,clientHeight:1080};
 const {receive}=require('../core/unity-lines.cjs');
 receive(h,laid(1,['　第一の文です。']));receive(h,'ToMe_UNITYLINE gone\tline\t1');receive(h,laid(2,['　第二の文です。']));
 await new Promise(r=>setTimeout(r,800));receive(h,'ToMe_UNITYLINE gone\tline\t2');
 for(const text of ['　第一の文です。','　第二の文です。'])h.auxText({text,sourceName:'Artemis64x',role:0});
 assert.equal(h.choice?.items?.length||0,0);
 const cleared=[];h.clearChoices=why=>{cleared.push(why);h.state.hookChoices=null;};
 h.state.hookChoices={items:[{text:'右'},{text:'左'}]};
 receive(h,laid(2,['　第二の文です。']));
 assert.equal(cleared.length,1);
 /* the options of the line itself: the player hid the window and brought it back */
 h.state.hookChoices={items:[{text:'右'},{text:'左'}]};
 receive(h,'ToMe_UNITYLINE gone\tline\t2');receive(h,laid(2,['　第二の文です。']));
 assert.equal(cleared.length,1);
});

test('a hint read on the settings page gives way to the line when the page is closed, whether the engine side lost its line there or not',async t=>{
 for(const lost of [false,true]){
  const g=await game(t),h=g.h;h.windowState={bound:true,gameProcessId:4242,clientWidth:1920,clientHeight:1080};
  const {receive}=require('../core/unity-lines.cjs'),shown=()=>g.events.filter(e=>e.type==='hook'&&e.hookSource).at(-1).hookSource;
  receive(h,laid(1,['　第一の文です、長い文です。']));receive(h,'ToMe_UNITYLINE gone\tline\t1');receive(h,laid(2,['　第二の文です、長い文です。']));
  receive(h,'ToMe_UNITYLINE gone\tline\t2');if(lost)receive(h,'ToMe_UNITYLINE lost');
  g.say('前の画面に戻ります。');await new Promise(r=>setTimeout(r,600));
  assert.equal(shown(),'前の画面に戻ります。');
  receive(h,laid(2,['　第二の文です、長い文です。']));await new Promise(r=>setTimeout(r,800));
  assert.equal(shown(),'　第二の文です、長い文です。');
 }
});

test('the hook is asked for the characters, and to hide the layer only while MeguLit draws; a seeded game is not asked',()=>{
 const sent=[],draw=p=>new ED.EngineDraw({profile:p,transport:{write:c=>sent.push(ED.krkrControlText(c).split('\r\n')),stop(){}}});
 const d=draw(bare);assert.ok(sent.at(-1).includes('#layerlines'));
 d.setHiding(true);assert.ok(sent.at(-1).includes('#layerlines hide'));
 d.setHiding(false);assert.ok(sent.at(-1).includes('#layerlines'));
 assert.equal(ED.krkrControlText(ED.settings(seededFor('artemis'))).includes('#layerlines'),false);assert.equal(Profiles.DEFAULTS.draw.artemisLines,false);
 const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
 for(const b of ['build-x86.cmd','build-x64.cmd'])for(const f of ['ArtemisLines.h','LineReport.h'])assert.ok(read('native/megulithook/'+b).includes(f),b+' '+f);
});

/* 2026-12-24 (a game on the 64-bit layout hook, live): the title and the dialogue are layers of one hook. The bridge moved from the title's
   stream to the dialogue's, the hook was ruled out with the stream that was left, and the game's text stayed on the screen for good */
test('the reader moves to another text layer of the same hook: the original goes on being hidden; a hook it left for another one is ruled out',async t=>{
 const {HookControl}=require('../core/hook-control.cjs'),code='ENHVXN-24@194060:game.exe';
 for(const [from,plan] of [['140194060:0:7e9e9538','embed'],['140777000:0:0','read']]){
  const g=await game(t),to='140194060:0:83fae86d';
  await g.raw({type:'hookStreamLeft',id:from,code,to});
  const state={...g.h.state,bound:true,coverEnabled:true,processName:'game',hookThreads:[{id:to,code,name:'Artemis64x',embeddable:true,selected:true,sample:'　喜劇、夢。'}]};
  g.h.state=state;g.h.configure=()=>{};
  const host={state,hooks:g.h,preferences:{hookAutoStart:true,hookHide:true,hookProfile:'read'},send(){},notify(){},save(p){this.preferences=p;}};
  const control=new HookControl(host);control.running=true;control.apply();
  assert.equal(control.plan,plan);
 }
});

test('the game\'s own reading over a word (「聖地」 read ウタキ) is the reading the line gets, not the dictionary\'s せいち; a seeded game as before',async t=>{
 const text='そこは聖地だ。',said=require('../core/text-paths.cjs').formatChars({engine:'artemis',line:3,hidden:true,sw:1280,sh:720,rects:[...text].map((_,i)=>[200+i*30,560,30,30]),text,ruby:[[3,2,'ウタキ']]});
 const g=await game(t);g.h.gamePid=()=>process.pid;g.h.charRects(said);assert.deepEqual(g.h.sourceRuby.get(text),[['聖地','ウタキ',3]]);
 const s=await game(t,seededFor('artemis'));s.h.gamePid=()=>process.pid;s.h.charRects(said);assert.equal(s.h.sourceRuby?.get(text),undefined);
});
