// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 AliceSoft System4 (Rance 03, Rance 01: the builds that carry their libraries inside the exe). A game no seed
   knows showed the game's own text with nothing placed: the message window is drawn by the script, one part a character,
   so no Windows glyph call and no text hook says where a character is. The engine's own reader (native/megulithook/
   AliceDraw.h, core/alice-draw.cjs) now gives each character the box the engine gave it and keeps the game's characters
   unseen while MeguLit shows its own. Here: the library calls read from a game's .ain, the control file, and the records
   turned into the reader's lines. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const HLL=require('../services/original-engines/system4-hll.cjs');
const A=require('../core/alice-draw.cjs'),ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs');
const {parseChars}=require('../core/text-paths.cjs');

/* a small .ain: VERS, then HLL0 with the given libraries [[name,[[function,ret,[arg types]]]]] */
function sections(version,libs){
 const parts=[Buffer.from('VERS'),i32(version),Buffer.from('HLL0'),i32(libs.length)];
 const type=t=>version<14?[i32(t)]:[i32(t),i32(-1),i32(0)];
 for(const [name,fns] of libs){
  parts.push(z(name),i32(fns.length));
  for(const [fn,ret,args] of fns){parts.push(z(fn),...type(ret),i32(args.length));args.forEach((t,k)=>parts.push(z('a'+k),...type(t)));}
 }
 parts.push(Buffer.from('OBJG'),i32(0));
 return Buffer.concat(parts);
}
function i32(v){const b=Buffer.alloc(4);b.writeInt32LE(v);return b;}
function z(s){return Buffer.concat([Buffer.from(s,'latin1'),Buffer.from([0])]);}
function packed(plain){const body=zlib.deflateSync(plain);return Buffer.concat([Buffer.from('AI2\0\0\0\0\0','latin1'),i32(plain.length),i32(body.length),body]);}
const filler=n=>Array.from({length:n},(_,i)=>['Unused'+i,0,[]]);
/* the parts library as Rance 03 numbers it (the text setter is its 6th function here) and as Rance 01 names it */
const PARTS03=['PartsEngine',[['Release',0,[10]],...filler(2),['SetComponentAlpha',0,[10,10]],['GetComponentAlpha',10,[10]],['Parts_SetText',47,[10,12,10]],
 ['Parts_GetPartsUpperLeftPosX',11,[10,10]],['Parts_GetPartsUpperLeftPosY',11,[10,10]],['Parts_GetPartsWidth',10,[10,10]],['Parts_GetPartsHeight',10,[10,10]]]];
const PARTS01=['GUIEngine',[['Release',0,[10]],['Parts_SetText',47,[10,12,10]],['Parts_SetAlpha',0,[10,10]],['Parts_GetPartsAlpha',10,[10]],
 ['Parts_GetPartsUpperLeftPosX',10,[10,10]],['Parts_GetPartsUpperLeftPosY',10,[10,10]],['Parts_GetPartsWidth',10,[10,10]],['Parts_GetPartsHeight',10,[10,10]]]];
const LOG=['AnteaterADVEngine',[['ADVLogList_Clear',0,[]],['ADVLogList_AddText',0,[20,10]]]];
function game(t,name,ain,ini='AliceStart.ini'){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-alice-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.writeFileSync(path.join(dir,name+'.ain'),ain);
 fs.writeFileSync(path.join(dir,ini),'ViewWidth\t= 1024\r\nViewHeight\t= 768\r\nCodeName\t= "'+name+'.ain"\r\n','latin1');
 return path.join(dir,name+'.exe');
}

test('the libraries of an .ain are read in the order the game numbers them, packed or encrypted',()=>{
 const plain=sections(6,[['Math',filler(3)],PARTS03,LOG]);
 for(const [what,file] of [['packed',packed(plain)],['encrypted',HLL.mtBytes(plain,0x5D3E3)]]){
  const libs=HLL.libraries(file);
  assert.deepEqual([...libs.keys()],['Math','PartsEngine','AnteaterADVEngine'],what);
  assert.equal(libs.get('PartsEngine').findIndex(f=>f.name==='Parts_SetText'),5,what);
  assert.deepEqual(libs.get('PartsEngine')[5],{name:'Parts_SetText',ret:47,args:[10,12,10]},what);
 }
 assert.equal(HLL.libraries(Buffer.from('not an ain file at all, just bytes')),null);
 /* the 2018 format writes a type as three numbers */
 assert.equal(HLL.libraries(packed(sections(14,[PARTS03,LOG]))).get('AnteaterADVEngine')[1].name,'ADVLogList_AddText');
});

test('the observer is told this game\'s own library calls',t=>{
 assert.deepEqual(A.controlLines(game(t,'Rance03',packed(sections(6,[['Math',filler(3)],PARTS03,LOG])))),[
  '#alice parts PartsEngine n=10 text=5 alpha=3 getalpha=4 release=0 x=6f y=7f w=8 h=9',
  '#alice log AnteaterADVEngine n=2 add=1']);
 /* the older library: other names, whole-number answers */
 assert.deepEqual(A.controlLines(game(t,'Rance01',packed(sections(6,[LOG,PARTS01])))),[
  '#alice parts GUIEngine n=8 text=1 alpha=2 getalpha=3 release=0 x=4 y=5 w=6 h=7',
  '#alice log AnteaterADVEngine n=2 add=1']);
});

test('a game whose .ain does not carry both libraries asks for nothing',t=>{
 /* the 2006 games draw through SACT2.dll: no parts library */
 assert.deepEqual(A.controlLines(game(t,'Sengoku',HLL.mtBytes(sections(5,[['SACT2',[['SP_TextDraw',0,[10,12,10]]]],['MsgLogManager',[['AddString',0,[10,12]]]]]),0x5D3E3),'System40.ini')),[]);
 /* a text setter with other arguments is not the one the observer knows */
 const odd=['PartsEngine',PARTS03[1].map(f=>f[0]==='Parts_SetText'?['Parts_SetText',47,[12,10]]:f)];
 assert.deepEqual(A.controlLines(game(t,'Odd',packed(sections(6,[odd,LOG])))),[]);
 assert.deepEqual(A.controlLines(path.join(os.tmpdir(),'megulit-alice-none','Game.exe')),[]);
 assert.deepEqual(A.controlLines(''),[]);
});

test('a System4 game without a seed asks for the engine\'s reader; the control file carries it only with the game\'s calls',t=>{
 const p=Profiles.profileFor({engine:'system4'});
 assert.match(p.layers,/engine-uncalibrated/);
 assert.equal(Profiles.get(p,'draw.aliceText',null),true);
 assert.ok(!('aliceText' in ED.settings(p)),'no library calls: nothing is asked of the game');
 const calls=A.controlLines(game(t,'Rance03',packed(sections(6,[PARTS03,LOG]))));
 const cfg=ED.settings({...p,aliceCalls:calls});
 assert.equal(cfg.aliceText,true);
 const shown=ED.krkrControlText(cfg);
 assert.match(shown,/^#cfg [^\r\n]* aliceText=1\r\n/);
 assert.doesNotMatch(shown,/aliceHide/);
 assert.ok(shown.includes('\r\n#alice parts PartsEngine n=10 text=5 ')&&shown.includes('\r\n#alice log AnteaterADVEngine n=2 add=1\r\n'));
 /* the reader hides the game's text: the observer hears it through the same file */
 let written=null;
 const draw=new ED.EngineDraw({profile:{...p,aliceCalls:calls},transport:{write(c){written=ED.krkrControlText(c);},stop(){written='';}},hiding:true});
 assert.match(written,/ aliceText=1 aliceHide=1\r\n/);
 draw.setHiding(false);
 assert.match(written,/ aliceText=1\r\n/);
 /* a line that is not a library call never reaches the file */
 assert.ok(!('aliceText' in ED.settings({...p,aliceCalls:['#alice parts PartsEngine n=1 text=0\r\n#cfg embedAll=1','#alice log X n=1 add=0']})));
});

test('every other game keeps the kernel: the key is off',()=>{
 for(const engine of ['kirikiri','nscripter','unknown']){
  const p=Profiles.profileFor({engine});
  assert.equal(Profiles.get(p,'draw.aliceText',null),false,engine);
  assert.ok(!('aliceText' in ED.settings({...p,aliceCalls:['#alice parts PartsEngine n=10 text=5 alpha=3 getalpha=4 release=0 x=6f y=7f w=8 h=9','#alice log AnteaterADVEngine n=2 add=1']})),engine);
 }
 const off=Profiles.apply(Profiles.profileFor({engine:'system4'}),{draw:{aliceText:false}},'test');
 assert.equal(Profiles.get(off,'draw.aliceText',null),false,'a later diff that turns the reader off wins');
});

/* the observer's records for 「あい」 drawn one character at a time, then cleared */
const R='ToMe_DRAWRUN engine=alicesoft ev=';
function live(view=[1024,768]){
 const out=[],pending=[];
 const timers={set(f){const t={f};pending.push(t);return t;},clear(t){const i=pending.indexOf(t);if(i>=0)pending.splice(i,1);}};
 const l=new A.AliceLive({view,emit:r=>out.push(parseChars(r)),timers});
 return {l,out,quiet(){for(const t of pending.splice(0))t.f();}};
}
test('the characters of a piece become one line with the boxes the engine gave them',()=>{
 const {l,out,quiet}=live();
 l.feed(R+'msg m=7 win=0 text=「あ　い」');
 l.feed(R+'g m=7 hid=1 g=5000:0:1:120:560:28:30,5001:1:1:148:560:28:30 text=「あ');
 assert.equal(out.length,0,'a piece still being drawn is not a line yet');
 l.feed(R+'g m=7 hid=1 g=5002:2:1:204:560:28:30,5003:3:1:232:560:28:30 text=い」');
 assert.equal(out.length,1);
 assert.equal(out[0].engine,'alicesoft');
 assert.equal(out[0].text,'「あい」');
 assert.equal(out[0].hidden,true);
 assert.deepEqual([out[0].sw,out[0].sh],[1024,768]);
 assert.deepEqual(out[0].rects,[[120,560,28,30],[148,560,28,30],[204,560,28,30],[232,560,28,30]]);
 /* the same records again say nothing new */
 l.feed(R+'g m=7 hid=1 g=5003:3:1:232:560:28:30 text=」');
 assert.equal(out.length,1);
 /* the window moved one character */
 l.feed(R+'g m=7 hid=1 g=5003:3:1:232:590:28:30 text=」');
 assert.deepEqual(out[1].rects[3],[232,590,28,30]);
 assert.equal(out[1].line,out[0].line,'the same piece is the same line');
 /* the page ends */
 l.feed(R+'gone ids=5000,5001,5002,5003');
 assert.equal(out[2].line,out[0].line);
 assert.equal(out[2].text,'');
 assert.deepEqual(out[2].rects,[]);
 quiet();
 assert.equal(out.length,3);
});

test('a piece the window stops adding to is given out as far as it was drawn',()=>{
 const {l,out,quiet}=live();
 l.feed(R+'msg m=1 win=0 text=これは長い');
 l.feed(R+'g m=1 hid=0 g=10:0:1:100:500:24:24,11:1:1:124:500:24:24 text=これ');
 assert.equal(out.length,0);
 quiet();
 assert.equal(out[0].text,'これ');
 assert.equal(out[0].hidden,false,'drawn by the game and not hidden: the reader must not claim it is');
 /* the page is turned: what comes next is another line */
 l.feed(R+'gone ids=10,11');
 assert.deepEqual([out[1].text,out[1].line],['',out[0].line]);
 l.feed(R+'msg m=2 win=0 text=次');
 l.feed(R+'g m=2 hid=0 g=12:0:1:100:530:24:24 text=次');
 assert.equal(out[2].text,'次');
 assert.notEqual(out[2].line,out[0].line);
});

/* 2026-12-23 Rance 03 in the test VM, its first line 「ん……そうみたいね。/ 外が下品な足音だらけで、うるさいったら」: the script hands a
   sentence over one row at a time, and each row was taken for a sentence of its own. The second row replaced the first in the
   reader, so the game's first row was hidden with nothing drawn in its place. */
test('the rows of a page are one line and one sentence, told once the page is whole',()=>{
 const out=[],said=[],pending=[];
 const timers={set(f){const t={f};pending.push(t);return t;},clear(t){const i=pending.indexOf(t);if(i>=0)pending.splice(i,1);}};
 const l=new A.AliceLive({view:[1024,768],emit:r=>out.push(parseChars(r)),say:t=>said.push(t),timers});
 l.feed(R+'msg m=10 win=1 text=「ん。');
 l.feed(R+'g m=10 hid=1 g=1:0:1:27:630:26:36,2:1:1:52:630:26:36,3:2:1:77:630:26:36 text=「ん。');
 assert.deepEqual(said,[],'an open quote is not a sentence yet');
 l.feed(R+'msg m=11 win=1 text=　外」');
 l.feed(R+'g m=11 hid=1 g=4:1:1:52:671:26:36,5:2:1:77:671:26:36 text=外」');
 assert.deepEqual(said,['「ん。外」']);
 assert.equal(out.at(-1).text,'「ん。\n外」');
 assert.deepEqual(out.at(-1).rects,[[27,630,26,36],[52,630,26,36],[77,630,26,36],[52,671,26,36],[77,671,26,36]]);
 assert.equal(new Set(out.map(r=>r.line)).size,1,'both rows are the same line of the reader');
 /* rows that are only spaces (the script pads the window with them) change nothing */
 const before=out.length;
 l.feed(R+'msg m=12 win=1 text=　　　');
 assert.equal(out.length,before);
 for(const t of pending.splice(0))t.f();
 assert.deepEqual(said,['「ん。外」'],'told once');
 /* narration has no quote to close: told when the window has been still */
 l.feed(R+'gone ids=1,2,3,4,5');
 l.feed(R+'msg m=20 win=1 text=夜。');
 l.feed(R+'g m=20 hid=1 g=6:0:1:27:630:26:36,7:1:1:52:630:26:36 text=夜。');
 l.feed(R+'msg m=21 win=1 text=雨。');
 l.feed(R+'g m=21 hid=1 g=8:0:1:27:671:26:36,9:1:1:52:671:26:36 text=雨。');
 assert.equal(said.length,1);
 for(const t of pending.splice(0))t.f();
 assert.deepEqual(said,['「ん。外」','夜。雨。']);
});

/* 2026-12-23 Rance 03 in the test VM. With no seed the kernel also selected the text-hook stream of the engine (resource and
   setting names such as Ｅ＿システム効果音設定), showed them as the sentence and began writing blanks back into them; the game
   window then stopped answering. The observer alone says what the sentence is and the bridge is told to leave the streams be. */
function hooked(t,engine,files,name){
 const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
 const {HookNative}=require('../core/hook-native.cjs');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-alice-own-'));
 for(const [file,body] of Object.entries(files))fs.writeFileSync(path.join(dir,file),body);
 for(const file of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(dir,file),'');
 const exe=path.join(dir,name),events=[],bridge=new EventEmitter();
 Object.assign(bridge,{stdout:new PassThrough(),stderr:new PassThrough(),stdin:new PassThrough(),kill(){}});
 bridge.stdin.on('finish',()=>bridge.emit('exit',0));
 let env=null;
 const h=new HookNative({native:dir,hook:dir,logs:dir},m=>events.push(m),(file,args,options)=>{env=options?.env||null;return bridge;});
 t.after(()=>{h.stop();fs.rmSync(dir,{recursive:true,force:true});});
 const prefs={hookAutoStart:true,bindEnabled:true,hookProfile:'read',hookHide:true};
 const state={gameProcessId:process.pid,gameHwnd:'123',processName:path.parse(name).name,gameStarted:'6393074252169613',bound:true,clientWidth:640,clientHeight:480};
 h.setProfile(Profiles.profileFor({engine,exe,title:'zz-no-seed'}),{exe});
 h.configure(prefs,state);
 const send=m=>bridge.stdout.write(JSON.stringify(m)+'\n');
 send({type:'hookProcess',path:exe});
 const settle=()=>new Promise(done=>setTimeout(done,60));
 return {h,events,send,settle,prefs,state,env:()=>env};
}
test('with the observer asked for, it alone gives the sentence: the bridge selects no stream and hiding follows the user\'s switch',async t=>{
 const {h,events,send,settle,prefs,state,env}=hooked(t,'system3',{'X3SA.ALD':''},'SYSTEM35.EXE');
 await settle();
 assert.equal(JSON.parse(env().MEGULIT_PROFILE).textTarget,'alicesoft','the bridge starts knowing it');
 assert.equal(h.hidingWanted,true,'no stream is needed for 隐藏游戏原文 to reach the observer');
 send({type:'hookSource',hookSource:'Ｅ＿システム効果音設定',sourceName:'System43',sourceCode:'EDNHSN4'});
 send({type:'hookEngineDraw',engine:'alicesoft',line:R+'c hid=1 sw=640 sh=480 g=1:16:400:16:16,2:32:400:16:16 text=あい'});
 await new Promise(done=>setTimeout(done,300));
 assert.deepEqual(events.filter(m=>m.hookSource).map(m=>m.hookSource),['あい']);
 assert.deepEqual(events.filter(m=>m.type==='hookCharRects').map(m=>[m.engine,m.text,m.hidden]),[['alicesoft','あい',true]]);
 /* the user shows the game's text again */
 h.configure({...prefs,hookHide:false},state);
 assert.equal(h.hidingWanted,false);
 /* the observer could not be installed in this process: the text streams are the source again, as before */
 send({type:'hookEngineDraw',engine:'alicesoft',line:'ToMe_DRAWRUN engine=alicesoft off: no text call found'});
 await settle();
 assert.equal(h.bridgeProfile().textTarget,undefined);
});
test('a game the observer is not asked for keeps the text streams',async t=>{
 /* no scenario archive, no .ain: nothing to observe */
 const bare=hooked(t,'system4',{},'Game.exe');
 await bare.settle();
 assert.equal(JSON.parse(bare.env().MEGULIT_PROFILE).textTarget,undefined);
 /* a diff that turns the key off */
 const off=hooked(t,'system3',{'X3SA.ALD':''},'SYSTEM35.EXE');
 off.h.setProfile(Profiles.apply(off.h.profile,{draw:{aliceText:false}},'test'));
 assert.equal(off.h.bridgeProfile().textTarget,undefined);
});

test('hiding and showing the game\'s text re-states the lines on screen; a reset withdraws them',()=>{
 const {l,out}=live();
 l.feed(R+'msg m=3 win=0 text=あ');
 l.feed(R+'g m=3 hid=0 g=20:0:1:100:500:24:24 text=あ');
 assert.equal(out[0].hidden,false);
 l.feed(R+'hid v=1');
 assert.equal(out[1].hidden,true);
 assert.equal(out[1].text,'あ');
 l.feed(R+'reset');
 assert.equal(out[2].text,'');
 l.feed(R+'gone ids=20');
 assert.equal(out.length,3);
});

test('a part that carries several characters shares its box; malformed records are ignored',()=>{
 const {l,out}=live();
 l.feed(R+'msg m=4 win=0 text=――');
 l.feed(R+'g m=4 hid=1 g=30:0:2:100:500:48:24 text=――');
 assert.deepEqual(out[0].rects,[[100,500,24,24],[124,500,24,24]]);
 const before=out.length;
 for(const bad of [R+'g m=4 hid=1 g=30:0:3:100:500:48:24 text=―',R+'g m=4 hid=2 g=1:0:1:1:1:1:1 text=あ',R+'g m=4 hid=1 g=1:0:1:1:1:1 text=あ','ToMe_DRAWRUN engine=alicesoft on: parts=PartsEngine@e86d0',R+'gone ids=x',null,'x'.repeat(2000)])
  l.feed(bad);
 assert.equal(out.length,before);
 /* without the game's view size nothing can be placed */
 const none=live(null);
 none.l.feed(R+'msg m=1 win=0 text=あ');none.l.feed(R+'g m=1 hid=1 g=1:0:1:1:1:1:1 text=あ');
 assert.equal(none.out.length,0);
});

/* System 3.x (SYSTEM35.EXE, System39.exe: Rance 1 to 4.2, 鬼畜王ランス, Rance5D). Every character is one GDI call into the
   game's screen bitmap; the observer reports each with its place, and this side lays the characters on screen out as lines. */
test('a game with a System 3.x scenario archive asks for the GDI observer, whatever its exe is called',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-alice3-'));
 try{
  fs.writeFileSync(path.join(dir,'RANCESA.ALD'),'');
  const exe=path.join(dir,'SYSTEM35.EXE');
  assert.deepEqual(A.controlLines(exe),['#alice gdi System3 n=1']);
  const profile=Profiles.profileFor({engine:'System 3.x (AliceSoft)',exe,title:'zz-no-seed'});
  assert.equal(Profiles.get(profile,'draw.aliceText'),true);
  const s=ED.settings({...profile,aliceCalls:A.controlLines(exe)});
  assert.equal(s.aliceText,true);
  assert.match(ED.krkrControlText({...s,aliceHide:true}),/#cfg [^\n]* aliceText=1 aliceHide=1[^\n]*\r?\n(?:.*\n)*#alice gdi System3 n=1/);
  /* one library line alone is not a System4 request */
  assert.equal(ED.settings({...profile,aliceCalls:['#alice parts PartsEngine n=5 text=1 alpha=2 getalpha=3 release=0 x=1 y=2 w=3 h=4']}).aliceText,undefined);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('the characters on screen become lines: rows in reading order, a shadow counted once, two windows apart, gone when cleared',()=>{
 const out=[],said=[];let fire=null;
 const p=new A.AlicePage({emit:r=>out.push(parseChars(r)),say:t=>said.push(t),timers:{set:f=>(fire=f,1),clear(){fire=null;}}});
 const R='ToMe_DRAWRUN engine=alicesoft ev=';
 /* 「あい」 with a shadow one pixel off, a second row, and a menu item far to the right */
 p.feed(R+'c hid=1 sw=640 sh=480 g=1:17:401:16:16,2:16:400:16:16,3:33:401:16:16,4:32:400:16:16 text=ああいい');
 p.feed(R+'c hid=1 sw=640 sh=480 g=5:16:418:16:16,6:400:400:16:16,7:416:400:16:16 text=うはい');
 assert.equal(out.length,0,'nothing is given out while the game is still drawing');
 fire();
 const byText=Object.fromEntries(out.map(r=>[r.text,r]));
 assert.deepEqual(Object.keys(byText).sort(),['あい\nう','はい']);
 assert.deepEqual(byText['あい\nう'].rects,[[16,400,16,16],[32,400,16,16],[16,418,16,16]]);
 assert.equal(byText['あい\nう'].hidden,true);
 assert.deepEqual([byText['はい'].sw,byText['はい'].sh],[640,480]);
 assert.deepEqual(said.sort(),['あい\nう','はい']);
 /* shown again by the user: the same lines, not hidden */
 out.length=0;p.feed(R+'hid v=0');
 assert.deepEqual(out.map(r=>[r.text,r.hidden]).sort(),[['あい\nう',false],['はい',false]]);
 /* the message window is cleared, the menu stays */
 out.length=0;p.feed(R+'gone ids=1,2,3,4,5');fire();
 assert.equal(out.length,1);
 assert.deepEqual([out[0].text,out[0].rects.length,out[0].line],['',0,byText['あい\nう'].line]);
 /* records that are not whole are left out */
 out.length=0;
 for(const bad of [R+'c hid=1 sw=640 sh=480 g=9:1:1:16:16 text=あい',R+'c hid=1 sw=640 sh=480 g=9:1:1:0:16 text=あ',R+'c hid=2 sw=640 sh=480 g=9:1:1:16:16 text=あ'])p.feed(bad);
 assert.equal(fire,null);assert.equal(out.length,0);
});
