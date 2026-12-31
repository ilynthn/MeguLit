// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 AliceSoft System4 (Rance 03, Rance 01: the builds that carry their libraries inside the exe). A game no seed
   knows showed the game's own text with nothing placed: the message window is drawn by the script, one part a character,
   so no Windows glyph call and no text hook says where a character is. The engine's own reader (native/megulithook/
   AliceDraw.h, core/alice-draw.cjs) now gives each character the box the engine gave it and keeps the game's characters
   unseen while MeguLit shows its own. Here: the library calls read from a game's .ain, the control file, and the records
   turned into the reader's lines. */
require('./helpers/floating-box.cjs'); /* 悬浮框 offered */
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

test('the games of 2018 on: the message window lays its text out inside the engine, one line asks for it',t=>{
 const view=['PartsEngine',[...filler(4),['SetMessageWindowText',0,[10,12,10,12,10,10]]]];
 const calls=A.controlLines(game(t,'Rance10',packed(sections(12,[['AnteaterADVLogList',[['AddText',0,[12,12]]]],view]))));
 assert.deepEqual(calls,['#alice view PartsEngine n=5 text=4']);
 const p=Profiles.profileFor({engine:'system4'});
 assert.match(ED.krkrControlText(ED.settings({...p,aliceCalls:calls})),/ aliceText=1\r\n(?:.*\n)*#alice view PartsEngine n=5 text=4/);
});

test('the games of 2010 to 2012: a sprite a character through the CharSprite functions of the exe, one line asks for it',t=>{
 /* ランス・クエスト（兰斯任务）: nothing asked for them, the generic text streams took over and the title showed made-up lines */
 const lib=['ChipmunkSpriteEngine',[['Update',47,[]],['SP_GetFontDescent',47,[18]],['SP_GetFontWidth',47,[12,18]],['CharSpriteManager_ReleaseHandle',0,[10]],['CharSpriteManager_Clear',0,[]],
  ['CharSpriteManager_Save',47,[21]],['CharSprite_Release',0,[10]],['CharSprite_SetChar',0,[10,20,21]],['CharSprite_SetPos',0,[10,10,10]],['CharSprite_SetAlphaRate',0,[10,10]],
  ['CharSprite_GetAlphaRate',10,[10]],['CharSprite_SetShow',0,[10,47]]]],log=['AnteaterADVEngine',[['ADVLogList_AddText',0,[20]]]];
 const calls=A.controlLines(game(t,'Quest',packed(sections(6,[lib,log]))));
 assert.deepEqual(calls,['#alice chars ChipmunkSpriteEngine n=12']);
 assert.match(ED.krkrControlText(ED.settings({...Profiles.profileFor({engine:'system4'}),aliceCalls:calls})),/ aliceText=1\r\n(?:.*\n)*#alice chars ChipmunkSpriteEngine n=12/);
 assert.deepEqual(A.controlLines(game(t,'NoLog',packed(sections(6,[lib])))),[],'nothing would say what the message is');
 assert.deepEqual(A.controlLines(game(t,'Part',packed(sections(6,[['ChipmunkSpriteEngine',lib[1].slice(1)],log])))),[],'a library without every function is not taken');
});

test('the page kept for the back scene is written with its text in sight, as a saved game is',t=>{
 /* ランス03（兰斯03）: learning mode left an empty message window on the back scene screen, and Alt+H did not bring the text back */
 const lib=['PartsEngine',[...PARTS03[1],['Save',47,[22]],['SaveBackScene',47,[22]],['ClearBackScene',0,[]],['LoadBackScene',47,[22]],['SaveParts',47,[10,22]],
  ['Parts_SetFont',47,[10,10,10,10,10,10,11,10,10,10,11,10]],['Parts_SetPartsFontColor',47,[10,10,10,10,10]],['Parts_GetPartsShow',47,[10]],['Parts_GetParentPartsNumber',10,[10]],['SetComponentShow',0,[10,47]]]];
 const calls=A.controlLines(game(t,'Rance03',packed(sections(6,[lib,LOG]))));
 assert.match(calls[0],/ save=10 saveback=11 saveone=14 back=13 backend=12 /);
 /* the game's library has every one of them, and the line still goes to the game whole */
 assert.ok(ED.krkrControlText(ED.settings({...Profiles.profileFor({engine:'system4'}),aliceCalls:calls})).includes(calls[0]+'\r\n'));
});

test('the colour of a balloon\'s text is asked for where the library has it: brown on cream, not white',t=>{
 const lib=['PartsEngine',[...PARTS03[1],['Parts_SetFont',47,[10,10,10,10,10,10,11,10,10,10,11,10]],['Parts_SetPartsFontColor',47,[10,10,10,10,10]],
  ['Parts_GetPartsShow',47,[10]],['Parts_GetParentPartsNumber',10,[10]],['Save',47,[21]],['SaveWithoutHideParts',47,[21]]]];
 const calls=A.controlLines(game(t,'Rance9',packed(sections(6,[lib,LOG]))));
 assert.match(calls[0],/ save=14 savepart=15 font=10 ink=11$/);
 assert.match(ED.krkrControlText(ED.settings({...Profiles.profileFor({engine:'system4'}),aliceCalls:calls})),/ font=10 ink=11\r\n/);
});

/* ランスIX（兰斯9）: the caption stands before the other arguments of 選択_項目追加 */
test('a caption with other arguments behind it is one of the game\'s choices, the note under it is not',t=>{
 assert.deepEqual(A.choicesOf(game(t,'Rance9',itemScript([['立ち去る',''],['ロードする','続きから@始めます']]))),['立ち去る','ロードする']);
});

test('the games of 2007 to 2010: a sprite a character, asked for with the DLL and the script machine beside the game',t=>{
 /* cloud sample S49: characters the engine had kept from before never went through GDI again, so the generic hide left them
    standing and MeguLit's line lay over half a sentence */
 const one=name=>[name,10,[10]],lib=['StoatSpriteEngine',[['Update',10,[]],one('SP_Delete'),['SP_DeleteAll',47,[]],['SP_SetBlendRate',10,[10,10]],one('SP_GetBlendRate'),
  one('SP_GetPosX'),one('SP_GetPosY'),one('SP_GetWidth'),one('SP_GetHeight'),['SP_SetTextSprite',47,[10,12]],
  /* it can draw a run into a sprite as well; its messages are not drawn that way */
  ['SP_TextDraw',10,[10,12,13]],one('SP_TextClear'),one('SP_GetTextPosX'),one('SP_GetTextPosY')]];
 const exe=game(t,'Stoat',HLL.mtBytes(Buffer.concat([sections(4,[lib]),Buffer.from('MSG0'),i32(1),z('m')]),0x5D3E3),'System40.ini'),dll=path.join(path.dirname(exe),'DLL');
 assert.deepEqual(A.controlLines(exe),[]);
 fs.mkdirSync(dll);fs.writeFileSync(path.join(dll,'StoatSpriteEngine.dll'),'');
 assert.deepEqual(A.controlLines(exe),[],'nothing would say what the message is');
 fs.writeFileSync(path.join(dll,'Sys42VM.dll'),'');
 const calls=A.controlLines(exe);
 assert.deepEqual(calls,['#alice sprite StoatSpriteEngine n=14']);
 assert.match(ED.krkrControlText(ED.settings({...Profiles.profileFor({engine:'system4'}),aliceCalls:calls})),/ aliceText=1\r\n(?:.*\n)*#alice sprite StoatSpriteEngine n=14/);
});

test('a SACT game without a log library: the script machine says the message, so the title menu is never taken for one',t=>{
 /* cloud sample S48: no observer was asked for, and the first text the game drew, its menu はじめから, became the sentence */
 const one=name=>[name,10,[10]],lib=['SACTDX',[['SP_TextDraw',10,[10,12,13]],...['SP_TextClear','SP_Delete','SP_GetTextPosX','SP_GetTextPosY','SP_GetPosX','SP_GetPosY'].map(one)]];
 const text=n=>Buffer.concat([Buffer.from('MSG0'),i32(n),...Array.from({length:n},(_,i)=>z('m'+i))]);
 const make=n=>{const exe=game(t,'Sact',HLL.mtBytes(Buffer.concat([sections(4,[lib]),text(n)]),0x5D3E3),'System40.ini'),dll=path.join(path.dirname(exe),'DLL');
  fs.mkdirSync(dll);fs.writeFileSync(path.join(dll,'SACTDX.dll'),'');return [exe,dll];};
 const [exe,dll]=make(3);
 assert.deepEqual(A.controlLines(exe),[],'nothing would say what the message is');
 fs.writeFileSync(path.join(dll,'Sys42VM.dll'),'');
 const calls=A.controlLines(exe);
 assert.deepEqual(calls,['#alice sact SACTDX n=7']);
 assert.match(ED.krkrControlText(ED.settings({...Profiles.profileFor({engine:'system4'}),aliceCalls:calls})),/ aliceText=1\r\n(?:.*\n)*#alice sact SACTDX n=7/);
 fs.writeFileSync(path.join(path.dirname(exe),'System40.ini'),'ViewWidth = 800\r\nViewHeight = 600\r\n');
 assert.match(ED.krkrControlText(ED.settings({...Profiles.profileFor({engine:'system4'}),aliceCalls:[...calls,...A.screenLine(exe,calls)]})),/\n#alice screen w=800 h=600\r?\n/,'the observer knows what is outside the picture');
 const [silent,beside]=make(0);fs.writeFileSync(path.join(beside,'Sys42VM.dll'),'');
 assert.deepEqual(A.controlLines(silent),[],'a scenario without message texts passes them some other way');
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
 assert.match(written,/ aliceText=1 aliceHold=1\r\n/,'the reader has no line yet: the first one may be held back, nothing is hidden for good');
 draw.setProfile({...p,aliceCalls:calls,aliceReady:true});
 assert.match(written,/ aliceText=1 aliceHide=1\r\n/);
 draw.setHiding(false);
 assert.match(written,/ aliceText=1\r\n/);
 /* learning mode switched on again while the game runs: the observer sees that this is another session and says again what it reads */
 const session=text=>/ aliceReader=(\d{1,5}) aliceText=1/.exec(text)?.[1];
 const first=session(written);
 assert.ok(first);
 draw.setHiding(true);
 assert.equal(session(written),first,'one session keeps its number');
 const numbers=new Set([first]);
 for(let i=0;i<5;i++){new ED.EngineDraw({profile:{...p,aliceCalls:calls},transport:{write(c){written=ED.krkrControlText(c);},stop(){}}});numbers.add(session(written));}
 assert.ok(numbers.size>1);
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

/* a scenario that hands はい and いいえ to the function that registers a choice, and another text to another function */
function choiceScript(name='選択肢',said=['はい','いいえ']){
 const sjis=HLL.sjis,op=(code,...args)=>{const b=Buffer.alloc(2);b.writeUInt16LE(code);return Buffer.concat([b,...args.map(i32)]);};
 const texts=[...said,'ログ'].map(t=>Buffer.concat([sjis(t),Buffer.from([0])]));
 const code=Buffer.concat([op(97,1),op(97,2),op(0,1),op(65,0),op(48,1),op(0,2),op(65,1),op(48,1),op(65,2),op(48,2)]);
 const fn=(at,name)=>Buffer.concat([i32(at),sjis(name),Buffer.from([0])]);
 const section=(tag,body)=>Buffer.concat([Buffer.from(tag),i32(body.length),body]);
 return packed(Buffer.concat([sections(6,[PARTS03,LOG]),section('CODE',code),Buffer.from('FUNC'),fn(6,name),fn(12,'記録'),Buffer.from('STR0'),i32(texts.length),...texts]));
}
/* the same through 選択_項目追加(値, 見出し, 数, 数, 数, 補助, 数) */
function itemScript(rows){
 const sjis=HLL.sjis,op=(code,...args)=>{const b=Buffer.alloc(2);b.writeUInt16LE(code);return Buffer.concat([b,...args.map(i32)]);};
 const texts=rows.flat().map(t=>Buffer.concat([sjis(t),Buffer.from([0])]));
 const code=Buffer.concat([op(97,1),...rows.flatMap((_,i)=>[op(0,i),op(65,2*i),op(0,-1),op(0,-1),op(0,-1),op(65,2*i+1),op(0,-1),op(48,1)])]);
 const section=(tag,body)=>Buffer.concat([Buffer.from(tag),i32(body.length),body]);
 return packed(Buffer.concat([sections(6,[PARTS03,LOG]),section('CODE',code),Buffer.from('FUNC'),i32(6),sjis('選択_項目追加'),Buffer.from([0]),Buffer.from('STR0'),i32(texts.length),...texts]));
}
test('the choices of the scenario: the observer is told what to look for, the reader gets each one with its place and leaves the game its own',t=>{
 const exe=game(t,'Rance03',choiceScript());
 assert.deepEqual(A.choicesOf(exe),['はい','いいえ']);
 const lines=A.choiceLines(A.choicesOf(exe));
 assert.match(lines.join(),/^#alice choices [0-9a-f]{8}$/);
 assert.deepEqual(ED.settings({engine:'alicesoft',draw:{aliceText:true},aliceCalls:[...A.controlLines(exe),...lines]}).aliceCalls.slice(2),lines);
 const out=[],l=new A.AliceLive({view:[800,600],captions:()=>A.choicesOf(exe),emit(){},choices:m=>out.push(m)});
 l.feed(R+'opt i=0 n=3 at=120:300:72:24 text=いいえ');l.feed(R+'opt i=1 n=3 at=120:260:48:24 text=はい');
 assert.equal(out.length,0,'told whole');
 l.feed(R+'opt i=2 n=3 at=10:10:40:20 text=装備');
 assert.deepEqual(out,[{items:[{text:'はい',x0:120,y0:260,x1:168,y1:284},{text:'いいえ',x0:120,y0:300,x1:192,y1:324}],drawn:true,sw:800,sh:600}],
  'from the top down; a text that only shares the hash is not one');
 l.feed(R+'opt i=0 n=0');
 assert.deepEqual(out.slice(1),[null]);
 /* 戦国ランス（战国兰斯）: a skill's name in a battle has 腕 in it, which is a choice elsewhere */
 const alone=[],b=new A.AliceLive({view:[800,600],captions:()=>['腕','頭'],emit(){},choices:m=>alone.push(...m.items.map(o=>o.text))});
 b.feed(R+'opt i=0 n=1 at=233:269:24:24 text=腕');
 assert.deepEqual(alone,[]);
 b.feed(R+'opt i=0 n=2 at=233:269:24:24 text=腕');b.feed(R+'opt i=1 n=2 at=233:299:24:24 text=頭');
 assert.deepEqual(alone,['腕','頭']);
});

/* the observer's records for 「あい」 drawn one character at a time, then cleared */
const R='ToMe_DRAWRUN engine=alicesoft ev=';
function live(view=[1024,768]){
 const out=[],pending=[];
 const timers={set(f){const t={f};pending.push(t);return t;},clear(t){const i=pending.indexOf(t);if(i>=0)pending.splice(i,1);}};
 const l=new A.AliceLive({view,emit:r=>out.push(parseChars(r)),timers});
 return {l,out,quiet(){for(const t of pending.splice(0))t.f();}};
}
/* ランス03（兰斯03）: at a change of scene the box went and the sentence stood on the background 0.2 s longer: the reader keeps a cleared page
   for the next one, and nothing said that the window had closed */
test('the window put away with its text is told to the reader, a turned page is not',t=>{
 const lib=['PartsEngine',[...PARTS03[1],['Parts_GetParentPartsNumber',10,[10]],['SetComponentShow',0,[10,47]],['IsComponentShow',47,[10]]]];
 const [parts]=A.controlLines(game(t,'Rance3',packed(sections(6,[lib,LOG])))),n=Number(/ n=(\d+)/.exec(parts)[1]);
 assert.ok(parts.endsWith(` show=${n-1} parent=${n-3} setshow=${n-2}`),parts);
 const {OverlayPlacement}=require('../core/overlay-placement.cjs'),sent=[],placement=new OverlayPlacement({send:m=>sent.push(m.type)});
 placement.profile=Profiles.profileFor({engine:'system4'});placement.configure({},{bound:true,clientWidth:1024,clientHeight:768});
 const reader=new A.AliceLive({view:[1024,768],emit(){},shut:()=>placement.hook({type:'hookWindowShut'})}),over=()=>sent.filter(x=>x==='textPlaceOver').length;
 const say=m=>{reader.feed(R+'msg m='+m+' win=0 text=あ');reader.feed(R+'g m='+m+' hid=1 g='+(5000+m)+':0:1:120:560:28:30 text=あ');};
 say(1);reader.feed(R+'gone ids=5001');say(2);
 assert.equal(over(),0);
 reader.feed(R+'gone ids=5002');reader.feed(R+'shut');
 assert.equal(over(),1);
 const boot=fs.readFileSync(path.join(__dirname,'..','web','reader','bootstrap.js'),'utf8');assert.match(boot,/textPlaceOver:'textPlaceTurnOver'/);
 reader.reset();
});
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

test('the line carries the colour the game draws it in: the one most of its characters have; none where the engine does not say',()=>{
 const {l,out}=live([800,600]);
 l.feed(R+'msg m=1 win=1 text=ああう');
 l.feed(R+'g m=1 hid=1 g=1:0:1:0:0:24:24,2:1:1:24:0:24:24 c=402010 text=ああ');l.feed(R+'g m=1 hid=1 g=3:2:1:48:0:24:24 c=ff0000 text=う');
 assert.deepEqual(out.map(r=>[r.text,r.color]),[['ああう','#402010']]);
 l.feed(R+'gone ids=1,2,3');l.feed(R+'msg m=2 win=1 text=え');l.feed(R+'g m=2 hid=1 g=4:0:1:0:0:24:24 text=え');
 assert.equal(out.at(-1).text,'え');assert.equal(out.at(-1).color,undefined);
 /* dark brown text on a light message window is painted in its own colour, not taken for an outline */
 const Style=require('../web/reader/modules/game-style.js'),profile=Profiles.profileFor({engine:'system4'});
 globalThis.MeguLitProfile={get:(key,fallback)=>Profiles.get(profile,key,fallback)};
 try{assert.equal(Style.linePaint({...Style.defaults},'も、もう！','#400e11')?.color,'#400e11');}finally{delete globalThis.MeguLitProfile;}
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
const ON='ToMe_DRAWRUN engine=alicesoft on: parts=PartsEngine@1 log=AnteaterADVEngine@2';
const AIN=()=>packed(sections(6,[PARTS03,LOG]));
const draw=(h,send,line)=>send({type:'hookEngineDraw',engine:'alicesoft',line});
/* ランスX（兰斯10） live: the game closes its text window when the options come up; the reader left with it, and they had neither readings
   nor translations. hookChoices is what keeps the reader up (services/reader.cjs) and gives the options both (choice-overlay.js) */
test('the options are choices on screen for the reader until the observer says they are gone',async t=>{
 const {h,events,send,settle}=hooked(t,'system4',{'Game.ain':choiceScript(),'AliceStart.ini':'CodeName = "Game.ain"\r\n'},'Game.exe');
 await settle();draw(h,send,ON);await settle();
 const shown=()=>events.filter(m=>'hookChoices' in m).at(-1)?.hookChoices;
 draw(h,send,R+'opt i=0 n=2 at=300:200:32:16 text=はい');draw(h,send,R+'opt i=1 n=2 at=300:240:48:16 text=いいえ');
 await settle();
 assert.deepEqual(shown()?.items,[{text:'はい',x0:300,y0:200,x1:332,y1:216},{text:'いいえ',x0:300,y0:240,x1:348,y1:256}]);
 assert.deepEqual([shown().sw,shown().sh],[640,480]);
 /* the sentence before them is told once its window is still, after them */
 h.emitSource('「どうする？」','live','alicesoft',0);await settle();
 assert.equal(shown()?.items.length,2,'a sentence told late does not take them away');
 draw(h,send,R+'opt i=0 n=0');await settle();
 assert.equal(shown(),null);
});
/* ランス01（兰斯01） and ランス03（兰斯03） register theirs with 制御／選択肢: 11 of 118 captions were found */
test('the choices of a game whose function has a longer name',t=>{
 assert.deepEqual(A.choicesOf(game(t,'Rance01',choiceScript('制御／選択肢'))),['はい','いいえ']);
 assert.deepEqual(A.choicesOf(game(t,'Other',choiceScript('選択肢を消す'))),[],'only a name that ends so');
});
/* 戦国ランス（战国兰斯）: what the characters shout in a battle is in a box of its own; it had neither readings nor a translation */
test('a line said in a battle: the reader gets the whole line beside its rows, and nothing once it is gone',async t=>{
 const exe=game(t,'Sengoku',choiceScript('Ｐ合戦会話',['負けるつもりは@ないんだから！','参る！']));
 assert.deepEqual(A.talkOf(exe),[['負けるつもりは','ないんだから！'],['参る！']]);assert.deepEqual(A.choicesOf(exe),[]);
 const {h,events,send,settle}=hooked(t,'system4',{'Game.ain':choiceScript('Ｐ合戦会話',['負けるつもりは@ないんだから！','参る！']),'AliceStart.ini':'CodeName = "Game.ain"\r\n'},'Game.exe');
 await settle();draw(h,send,ON);await settle();
 const shown=()=>events.filter(m=>m.type==='hookDrawUi').at(-1),gone=[],ui=new ED.UiTracker({defer:fn=>fn()});
 draw(h,send,R+'opt i=0 n=2 at=60:90:168:24 c=201008 text=負けるつもりは');draw(h,send,R+'opt i=1 n=2 at=60:120:168:24 c=201008 text=ないんだから！');await settle();
 const [art]=ui.feed(shown());
 assert.equal(art.text,'負けるつもりはないんだから！','translated as one line');assert.equal(art.role,'menu');assert.ok(!art.originalHidden,'the game keeps drawing it');
 assert.deepEqual(art.rows,[{text:'負けるつもりは',x:60,y:90,w:168,h:24,color:'#201008'},{text:'ないんだから！',x:60,y:120,w:168,h:24,color:'#201008'}]);
 assert.equal(events.some(m=>m.hookChoices),false,'not options');
 draw(h,send,R+'opt i=0 n=1 at=60:90:80:24 c=201008 text=参る！');await settle();
 const next=ui.feed(shown(),list=>gone.push(...list));
 assert.deepEqual(gone,[{type:'artText',id:art.id,visible:false}],'the line before is taken down without waiting for the next translation');assert.notEqual(next[0].id,art.id);
 assert.ok([art,next[0]].every(m=>m.speech===true));
 draw(h,send,R+'opt i=0 n=0');await settle();
 assert.equal(shown().text,'');
});
/* 戦国ランス（战国兰斯）: a speaker whose name is an option elsewhere got a translation on the name plate; and a click on an option's text did nothing */
test('the name of who speaks is not an option, and a press on an option goes to the game',()=>{
 let menu=null;const live=new A.AliceLive({view:[800,600],captions:()=>['ランス','謙信'],emit(){},choices:m=>menu=m});
 live.feed(R+'msg m=1 win=1001 text=【ランス】');live.feed(R+'opt i=0 n=1 at=20:345:48:16 text=ランス');
 assert.equal(menu?.items?.length||0,0);
 live.feed(R+'opt i=0 n=2 at=300:200:48:16 text=ランス');live.feed(R+'opt i=1 n=2 at=300:240:32:16 text=謙信');
 assert.equal(menu.items.length,2);
 for(const engine of ['system4','system3'])assert.equal(Profiles.get(Profiles.profileFor({engine}),'input.choicesToGame',false),true,engine);
});
/* review of #2691: with no picture size in the ini (or no ini at all) the game's text was hidden and the reader got nothing */
for(const [what,files] of [['an ini without the picture size',{'AliceStart.ini':'CodeName = "Game.ain"\r\n'}],['no ini at all',{}]])
test('System4 with '+what+': the streams stay until the observer is at work, the window gives the size, hiding waits for the first line',async t=>{
 const {h,events,send,settle,prefs,state,env}=hooked(t,'system4',{'Game.ain':AIN(),...files},'Game.exe');
 await settle();
 const hide=()=>h.engineDraw?.cfg.aliceHide===true;
 assert.equal(JSON.parse(env().MEGULIT_PROFILE).textTarget,undefined,'nothing is taken from the streams before the observer reports');
 assert.equal(h.engineDraw?.cfg.aliceText,true);
 assert.equal(h.bridgeProfile().scriptStringsWait,true,'the game is still loading: nothing is written into its strings before the observer answers');
 draw(h,send,ON);await settle();
 assert.equal(h.bridgeProfile().scriptStringsWait,undefined);assert.equal(h.bridgeProfile().textTarget,'alicesoft');
 assert.equal(h.hidingWanted,true,'no stream is needed for 隐藏游戏原文 to reach the observer');
 assert.equal(hide(),false,'the reader has no line yet: the game keeps its text');
 send({type:'hookSource',hookSource:'Ｅ＿システム効果音設定',sourceName:'System43',sourceCode:'EDNHSN4'});
 draw(h,send,R+'msg m=1 win=1 text=「あ」');draw(h,send,R+'g m=1 hid=0 g=1:0:1:16:400:16:16,2:1:1:32:400:16:16,3:2:1:48:400:16:16 text=「あ」');
 await settle();
 assert.deepEqual(events.filter(m=>m.hookSource).map(m=>m.hookSource),['「あ」']);
 const rec=events.find(m=>m.type==='hookCharRects');assert.deepEqual([rec.text,rec.sw,rec.sh],['「あ」',640,480]);
 assert.equal(hide(),true);
 /* the reader window, the 悬浮框: MeguLit does not draw in the text's place, the game keeps its text and the lines go on */
 for(const other of [{textRenderer:'overlay'},{coverFrame:true}]){
  h.configure({...prefs,...other},state);
  assert.equal(hide(),false,JSON.stringify(other));assert.equal(h.bridgeProfile().textTarget,'alicesoft');
  h.configure(prefs,state);assert.equal(hide(),true);
 }
 /* the user shows the game's text again */
 h.configure({...prefs,hookHide:false},state);
 assert.equal(h.hidingWanted,false);assert.equal(hide(),false);
 /* the observer could not be installed in this process: the text streams are the source again, as before */
 send({type:'hookEngineDraw',engine:'alicesoft',line:'ToMe_DRAWRUN engine=alicesoft off: no text call found'});
 await settle();
 assert.equal(h.bridgeProfile().textTarget,undefined);assert.equal(h.bridgeProfile().scriptStringsWait,undefined);
});
/* 戦国ランス: every line lost its translation and its reader window at the next two-second heartbeat of the bridge */
test('the observer gives the line: the idle text streams\' heartbeat does not retire it, the end of the observer does',async t=>{
 const {h,send,settle}=hooked(t,'system4',{'Game.ain':AIN()},'Game.exe');
 const beat=async()=>{send({type:'hookHeartbeat',processAttached:true,streamSelected:false,receivedText:false,hookActive:false});await settle();};
 await settle();draw(h,send,ON);
 draw(h,send,R+'msg m=1 win=1 text=「あ」');draw(h,send,R+'g m=1 hid=0 g=1:0:1:16:400:16:16,2:1:1:32:400:16:16,3:2:1:48:400:16:16 text=「あ」');
 await settle();
 assert.equal(h.state.hookActive,true);
 await beat();await beat();
 assert.deepEqual([h.state.hookActive,h.state.receivedText,h.state.hookSource],[true,true,'「あ」']);
 draw(h,send,'ToMe_DRAWRUN engine=alicesoft off: no text call found');await settle();await beat();
 assert.equal(h.state.hookActive,false,'from here on the streams speak for themselves');
});
/* ランスX: the ini has no picture size and the window's was not known; the title's buttons came as a sentence just before the takeover */
test('the engine tells the picture size: its lines are given with it; what a stream gave before the takeover is withdrawn',async t=>{
 const {h,events,send,settle}=hooked(t,'system4',{'Game.ain':AIN()},'Game.exe');
 h.configure({hookAutoStart:true,bindEnabled:true,hookProfile:'read',hookHide:true},{...h.windowState,clientWidth:0,clientHeight:0});
 await settle();
 h.notify({hookSource:'最初からロード',hookActive:true,hookSequence:1});
 draw(h,send,ON);await settle();
 assert.equal(h.state.hookSource,'');
 draw(h,send,R+'view w=1920 h=1080');
 draw(h,send,R+'msg m=1 win=0 text=大陸');draw(h,send,R+'g m=1 hid=0 g=1:0:1:337:922:42:58,2:1:1:377:922:42:58 text=大陸');
 await settle();
 const rec=events.find(m=>m.type==='hookCharRects'&&m.text);
 assert.deepEqual([rec?.text,rec?.sw,rec?.sh],['大陸',1920,1080]);
});
/* a game this machine calibrated before the update (auto): the reader changes to the observer without a hidden line nobody draws */
test('an auto-calibrated game after the update: no blank page on the way, and the line is hidden once, with its replacement',async t=>{
 const {h,events,send,settle}=hooked(t,'system4',{'Game.ain':AIN(),'AliceStart.ini':'ViewWidth = 1024\r\nViewHeight = 768\r\nCodeName = "Game.ain"\r\n'},'Game.exe');
 h.setProfile(Profiles.profileFor({engine:'system4',exe:h.profileInput.exe,auto:{calibrate:{hideMethod:'glyph'}}}));
 assert.match(h.profile.layers,/engine-uncalibrated\+auto/);assert.equal(h.profile.calibrate.hideMethod,'glyph','what was measured stays');
 await settle();
 const seen=[];const write=h.engineDraw.transport.write.bind(h.engineDraw.transport);h.engineDraw.transport.write=c=>{seen.push([c.aliceHide===true,events.some(m=>m.type==='hookCharRects'||m.hookSource)]);write(c);};
 draw(h,send,ON);draw(h,send,R+'msg m=1 win=1 text=「あ」');draw(h,send,R+'g m=1 hid=0 g=1:0:1:16:400:16:16,2:1:1:32:400:16:16,3:2:1:48:400:16:16 text=「あ」');
 await settle();
 draw(h,send,R+'hid v=1');await settle();
 assert.equal(seen.filter(([hide])=>hide).length,1,'one hide, once the line is there');
 const recs=events.filter(m=>m.type==='hookCharRects');
 assert.deepEqual(recs.map(m=>[m.text,m.hidden]),[['「あ」',false],['「あ」',true]]);
 assert.equal(events.filter(m=>m.hookSource).length,1,'the sentence is told once');
});
/* S49, started again: the observer says it is at work with the first sentence. That one was typed by the game under the reader's, and then
   shown once more for the look at the original that comes before the hide in other games */
test('a game started again: its text is held before the first sentence, which is not shown for a look at it either',async t=>{
 const {HookControl}=require('../core/hook-control.cjs');
 const {h,send,settle,prefs,state}=hooked(t,'system4',{'Game.ain':AIN()},'Game.exe');
 const styleSync={latest:null,status(){},request(){},begin(){},cancel(){},endWindowCapture(){},configure(){}};
 const host={hooks:h,styleSync,state:{...state,coverEnabled:true},preferences:{...prefs,autoGameStyle:true},onEvent(){},notify(){},send(){},placement:{current:null,on:true}};
 host.save=p=>{host.preferences=p;h.configure(p,host.state);};
 h.ownTextFn=()=>true;
 const control=new HookControl(host);t.after(()=>{control.finishStyleSync(false,true);clearTimeout(h.giveWayTimer);});
 await settle();
 const text=()=>{const c=h.engineDraw.cfg;return c.aliceHide===true?'hidden':c.aliceHold===true?'held':'shown';},seen=[];
 const write=h.engineDraw.transport.write.bind(h.engineDraw.transport);h.engineDraw.transport.write=c=>{write(c);seen.push(text());};
 assert.equal(h.hidingWanted,false,'no stream, no observer yet');
 assert.equal(text(),'held','asked for before the game says anything');
 h.preflight=true;h.configure(host.preferences,host.state);control.start('read',true);
 draw(h,send,ON);draw(h,send,R+'msg m=1 win=1 text=「あ」');draw(h,send,R+'g m=1 hid=0 g=1:0:1:16:400:16:16,2:1:1:32:400:16:16,3:2:1:48:400:16:16 text=「あ」');
 await settle();control.beginStyleSync();control.source('「あ」');await settle();
 assert.equal(text(),'hidden');assert.equal(seen.includes('shown'),false,seen.join(' '));
 /* the user's switch and the reader window give the game its text back */
 for(const other of [{hookHide:false},{textRenderer:'overlay'},{coverFrame:true}]){h.configure({...prefs,...other},host.state);assert.equal(text(),'shown',JSON.stringify(other));}
});
test('an observer that cannot work holds nothing back',async t=>{
 const {h,send,settle}=hooked(t,'system4',{'Game.ain':AIN()},'Game.exe');await settle();
 assert.equal(h.engineDraw.cfg.aliceHold,true);
 draw(h,send,'ToMe_DRAWRUN engine=alicesoft off: no text call found');await settle();
 assert.equal(h.engineDraw.cfg.aliceHold,undefined);
});
/* only a game nobody calibrated has the reader, and each of them is drawn as the game types */
test('no profile has the AliceSoft reader without the growing page',()=>{
 const all=require('./helpers/profile-cases.cjs').cases(Profiles).map(([label,input])=>[label,Profiles.profileFor(input)]).filter(([,p])=>Profiles.get(p,'draw.aliceText',false)===true);
 assert.ok(all.length);
 for(const [label,p] of all)assert.equal(Profiles.get(p,'page.rowsAsTyped',false),true,label);
});
test('Rance VI and its seed: nothing of the AliceSoft reader reaches it',()=>{
 const seed=Profiles.profileFor(require('./helpers/profile-cases.cjs').cases(Profiles).find(([label])=>label==='game:rance-vi-zeth-houkai')[1]);
 assert.equal(seed.seedStatus,'skeleton');
 assert.equal(seed.layers,'core+seed-skeleton','the layers main gives it');
 assert.equal(Profiles.get(seed,'draw.aliceText',null),false);
 assert.ok(!('aliceText' in ED.settings({...seed,aliceCalls:['#alice sact SACT2 n=9','#alice sactlog MsgLogManager n=9']})));
});
test('a game the observer is not asked for keeps the text streams',async t=>{
 /* no scenario archive, no .ain: nothing to observe */
 const bare=hooked(t,'system4',{},'Game.exe');
 await bare.settle();
 assert.equal(JSON.parse(bare.env().MEGULIT_PROFILE).textTarget,undefined);assert.notEqual(bare.h.engineDraw?.cfg.aliceText,true);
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
/* one page of a scenario archive: message commands, a menu of two items, status text (System 3.5 byte code) */
function sjis(text){const d=new TextDecoder('shift_jis'),out=[];
 for(const ch of text){let hit=null;for(let a=0x81;a<=0x9f&&!hit;a++)for(let b=0x40;b<=0xfc;b++)if(b!==0x7f&&d.decode(Uint8Array.of(a,b))===ch){hit=[a,b];break;}out.push(...hit);}
 return Buffer.from(out);}
function scenario(dir,body){
 const code=Buffer.concat(body),sco=Buffer.alloc(32);sco.write('S351',0,'latin1');sco.writeUInt32LE(32,4);sco.writeUInt32LE(32+code.length,8);
 const file=Buffer.concat([sco,code]),head=Buffer.alloc(32);head.writeUInt32LE(32,0);head.writeUInt32LE(file.length,4);head.write('A.SCO',16,'latin1');
 const sec=n=>Buffer.from([n&255,n>>8&255,n>>16&255]),pad=(b,n)=>Buffer.concat([b,Buffer.alloc(n-b.length)]);
 /* sectors of 256 bytes: the pointer table, the link table (volume 1, file 1), the file, the footer */
 const data=pad(Buffer.concat([head,file]),Math.ceil((head.length+file.length)/256)*256),tail=Buffer.alloc(16);
 tail.writeUInt32LE(0x14c4e,0);tail.writeUInt32LE(16,4);tail[8]=1;
 fs.writeFileSync(path.join(dir,'XSA.ALD'),Buffer.concat([pad(Buffer.concat([sec(1),sec(2),sec(2+data.length/256)]),256),pad(Buffer.from([1,1,0]),256),data,tail]));
}
const MENU=t=>Buffer.concat([Buffer.from([0x24,0,0,0,0]),sjis(t),Buffer.from([0x24])]);
const PAGE=[sjis('あいうえ、おはなす。'),Buffer.from([0x41]),sjis('ねこ'),Buffer.from([0x52]),MENU('はなす'),MENU('にげる'),Buffer.from([0x5d])];
/* the page's records: a block of characters drawn by routine `site` with its first character at x, y */
function drawn(next,site,x,y,text,hid=0){const ids=[],cells=[...text].map((ch,i)=>{const id=next.id++;ids.push(id);return id+':'+(x+16*i)+':'+y+':16:16';});return {ids,line:R+'c hid='+hid+' s='+site+' sw=640 sh=480 g='+cells.join(',')+' text='+text};}
function screen(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-alice3-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));scenario(dir,PAGE);
 const menus=[],out=[],said=[],told=[],kept=[],spans=[];let fire=null,tick=null;
 const p=new A.AlicePage({emit:r=>out.push(parseChars(r)),choices:m=>menus.push(m),say:(x,c)=>{said.push(x);spans.push(c);},windows:l=>told.push(l),keep:v=>kept.push(v),script:()=>A.scriptOf(dir),timers:{set:(f,ms)=>ms?(fire=f,1):(tick=f,2),clear(id){if(id===1)fire=null;if(id===2)tick=null;}}});
 return {p,out,menus,said,told,kept,spans,tick(){const f=tick;tick=null;f?.();},fire(){const f=fire;fire=null;f?.();},get waiting(){return !!fire;}};
}
/* review of #2691: a menu, the choices and the status line were hidden and told as sentences like the dialogue; the last block on
   screen (HP) became the current sentence */
test('System 3.x: only what the script prints as a message is dialogue; a menu and a status line stay the game\'s own',t=>{
 const S=screen(t),n={id:1},MSG='0000aaaa',SEL='0000bbbb';
 S.p.feed(drawn(n,MSG,16,400,'あいうえ、').line);
 const rest=drawn(n,MSG,16,418,'おはなす。');S.p.feed(rest.line);
 S.p.feed(drawn(n,SEL,440,20,'はなす').line);S.p.feed(drawn(n,SEL,440,38,'にげる').line);
 S.p.feed(drawn(n,MSG,440,300,'ＨＰ').line);
 assert.equal(S.out.length,0,'nothing is given out while the game is still drawing');
 S.fire();
 assert.deepEqual(S.said,['あいうえ、\nおはなす。'],'one sentence');
 const lines=S.out;
 assert.deepEqual(lines.map(r=>[r.text,r.rects.length,r.rects[0],r.rects[5]]),[['あいうえ、\nおはなす。',10,[16,400,16,16],[16,418,16,16]]]);
 assert.deepEqual(S.menus.at(-1).items,[{text:'はなす',x0:440,y0:20,x1:488,y1:36},{text:'にげる',x0:440,y0:38,x1:488,y1:54}]);
 assert.ok(!S.out.some(r=>/ＨＰ/.test(r.text)),'a block nobody can name is not reported at all');
 /* the observer hears of the message window only */
 assert.deepEqual(S.told.at(-1),['#alice window x=16 y=400 w=80 h=34 site='+MSG]);
 const profile=Profiles.profileFor({engine:'system3'});
 const cfg=ED.settings({...profile,aliceCalls:['#alice gdi System3 n=1',...S.told.at(-1)]});
 assert.ok(ED.krkrControlText(cfg).includes('\r\n#alice window x=16 y=400 w=80 h=34 site=0000aaaa\r\n'));
 /* now hidden: the same line, stated again */
 S.out.length=0;S.p.feed(drawn({id:1},MSG,16,400,'あいうえ、',1).line);S.p.feed(drawn({id:6},MSG,16,418,'おはなす。',1).line);S.fire();
 assert.deepEqual(S.out.map(r=>[r.text,r.hidden]),[['あいうえ、\nおはなす。',true]]);
 assert.equal(S.said.length,1);
});
test('System 3.x: a sentence the script composes is dialogue in the known window; cleared lines go, a shadow counts once',t=>{
 const S=screen(t),n={id:1},MSG='0000aaaa';
 const one=drawn(n,MSG,17,401,'あいうえ、おはなす。'),two=drawn(n,MSG,16,400,'あいうえ、おはなす。');
 S.p.feed(one.line);S.p.feed(two.line);S.fire();
 assert.equal(S.out[0].rects.length,10);assert.deepEqual(S.out[0].rects[0],[16,400,16,16]);
 S.out.length=0;S.p.feed(R+'gone ids='+[...one.ids,...two.ids].join(','));S.p.feed(drawn(n,MSG,16,400,'ねこ').line);S.fire();
 assert.deepEqual(S.out.map(r=>r.text),['','ねこ'],'the old line ends before the new one: an empty line is what clears the reader');
 assert.deepEqual(S.said,['あいうえ、おはなす。','ねこ']);
 S.out.length=0;
 for(const bad of [R+'c hid=1 s=0000aaaa sw=640 sh=480 g=9:1:1:16:16 text=あい',R+'c hid=1 s=0000aaaa sw=640 sh=480 g=9:1:1:0:16 text=あ',R+'c hid=1 sw=640 sh=480 g=9:1:1:16:16 text=あ'])S.p.feed(bad);
 assert.equal(S.waiting,false);
});
/* ランス4（兰斯4）: the opening is written on the board under the 480 rows of the picture and scrolled in from there. It was wiped, and stood
   in the reader's own box over the version page and the first chapter's title */
test('System 3.5: text drawn below the picture, to be scrolled in, stays the game\'s; the message in the picture is read',t=>{
 const S=screen(t),n={id:1},MSG='0000aaaa',board=drawn(n,MSG,80,772,'あいうえ、おはなす。');
 S.p.feed(board.line);S.tick();S.fire();
 assert.deepEqual([S.out,S.said,S.told,S.kept],[[],[],[],[]],'neither told nor hidden');
 S.p.feed(R+'gone ids='+board.ids.join(','));S.p.feed(drawn(n,MSG,104,340,'あいうえ、おはなす。').line);S.fire();
 assert.deepEqual(S.said,['あいうえ、おはなす。']);
 assert.deepEqual(S.told.at(-1),['#alice window x=104 y=340 w=160 h=16 site='+MSG]);
});
/* ランス4（兰斯4）: a proportional font set 18 apart. The reader sized a sentence by its characters' widths: 17 px one time, 22 px the next */
test('System 3.5: every sentence of a proportional font set at one distance has the same cells',()=>{
 const sizes=[];
 const p=new A.AlicePage({emit:r=>{const m=parseChars(r);if(m.rects.length)sizes.push([...new Set(m.rects.map(q=>q[2]))]);},say(){},script:()=>({begins:()=>true,label:()=>false,message:()=>true}),timers:{set:(f,ms)=>{if(ms)fire=f;return 1;},clear(){}}});let fire,id=1;
 const put=(text,widths)=>{const ids=widths.map(()=>id++);p.feed(R+'c hid=1 s=0000aaaa sw=640 sh=480 g='+widths.map((w,i)=>ids[i]+':'+(104+18*i)+':340:'+w+':18').join(',')+' text='+text);fire();p.feed(R+'gone ids='+ids.join(','));fire();};
 put('「まだか、メリム。」',[12,20,21,23,15,16,17,22,15,12]);
 put('「メリム、どうかしたのか？」',[12,16,17,22,15,20,16,23,17,21,23,23,23,12]);
 put('「あ',[12,22]);
 assert.deepEqual(sizes,[[18],[18],[18]]);
});
/* ランス4（兰斯4）'s title, met in the dialogue's window after a restart: a blank after a narrow letter made a sentence of its own of what follows,
   and the reader, which shows one sentence, had only the end of the page while all of it was hidden */
test('System 3.5: a page of a proportional font stays one sentence across its blanks',()=>{
 const said=[];let fire;
 const p=new A.AlicePage({emit(){},say:s=>said.push(s),script:()=>({begins:()=>true,label:()=>false,message:()=>true}),timers:{set:(f,ms)=>{if(ms)fire=f;return 1;},clear(){}}});
 const rows=[[340,'［Ｆｏｒ','Ｗｉｎ９５］',[[392,23],[428,15],[446,14],[464,9]],[[500,22],[518,6],[536,14],[554,16],[572,16],[590,12]]],
  [400,'Ｃｐｅｃ','７：',[[392,16],[446,14],[464,13],[482,13]],[[554,16],[572,12]]]];
 let id=1;for(const [y,a,b,...at] of rows)[a,b].forEach((text,i)=>p.feed(R+'c hid=1 s=0000aaaa sw=640 sh=480 g='+at[i].map(([x,w])=>[id++,x,y,w,18].join(':')).join(',')+' text='+text));
 fire();
 assert.deepEqual(said.slice(0,1).map(s=>s.split('\n')[0]),['［ＦｏｒＷｉｎ９５］']);
});
/* ランス4（兰斯4）, opened again: its script was read only when the first sentence came, which stood empty for as long */
test('System 3.x: the script is read once the observer is at work, before the first sentence',()=>{
 let read=0;const p=new A.AlicePage({emit(){},script:()=>{read++;return {begins:()=>true,label:()=>false,message:()=>true};},timers:{set:()=>1,clear(){}}});
 p.feed('ToMe_DRAWRUN engine=alicesoft on: gdi textout=1 blit=2');assert.equal(read,1);
 p.feed(R+'c hid=1 s=0000aaaa sw=640 sh=480 g=1:104:340:18:18 text=あ');assert.equal(read,1);
});
/* Rance 1: the status (rows 20 apart) ends 15 pixels above the message window, and a full row of the message reaches under it */
test('System 3.x: the status right above a long message row stays the game\'s own, and the message stays a sentence',t=>{
 const S=screen(t),n={id:1},MSG='0000aaaa',one=drawn(n,MSG,16,304,'あいうえ、おはなす。');
 S.p.feed(one.line);S.fire();S.p.feed(R+'gone ids='+one.ids.join(','));
 ['体力：２０','魔力：５','経験値：０','ＧＯＬＤ：'].forEach((text,i)=>S.p.feed(drawn(n,MSG,446,213+20*i,text).line));
 ['・・・・しまった','、サイフも武器も','みんな忘れてしま','った。'].forEach((text,i)=>S.p.feed(drawn(n,MSG,16+128*i,304,text).line));
 S.p.feed(drawn(n,MSG,16,322,'ここは、酒場の前です。').line);S.fire();
 assert.deepEqual(S.said.slice(1),['・・・・しまった、サイフも武器もみんな忘れてしまった。\nここは、酒場の前です。']);
 assert.ok(!S.out.some(r=>/体力|ＧＯＬＤ/.test(r.text)),'the status is not part of the line');
 assert.deepEqual(S.told.at(-1),['#alice window x=16 y=304 w=432 h=34 site='+MSG],'only the message window is hidden');
});
/* Rance 1's first page: two columns in the message window came as two lines, the reader showed the last one and the rest was hidden */
test('System 3.x: two columns under a full row of the message window are one page, side by side windows stay two',t=>{
 const S=screen(t),n={id:1},MSG='0000aaaa';
 S.p.feed(drawn(n,MSG,16,304,'あいうえ、').line);S.p.feed(drawn(n,MSG,96,304,'おはなす。').line);
 S.p.feed(drawn(n,MSG,16,322,'ねこ').line);S.p.feed(drawn(n,MSG,128,322,'ねこ').line);S.fire();
 assert.deepEqual(S.said,['あいうえ、おはなす。\nねこねこ']);
 assert.deepEqual(S.out.map(r=>r.rects.length),[14],'every character of the page is in the one line');
 const T=screen(t),m={id:1};
 T.p.feed(drawn(m,MSG,16,304,'あいうえ、').line);T.p.feed(drawn(m,MSG,16,322,'おはなす。').line);
 T.p.feed(drawn(m,MSG,300,304,'ＨＰ').line);T.p.feed(drawn(m,MSG,300,322,'ＭＰ').line);T.fire();
 assert.deepEqual(T.said,['あいうえ、\nおはなす。']);
});
test('System 3.x: a menu the message routine draws in the message window ends hiding there',t=>{
 const S=screen(t),n={id:1},MSG='0000aaaa',one=drawn(n,MSG,16,400,'あいうえ、おはなす。');
 S.p.feed(one.line);S.fire();assert.equal(S.told.at(-1).length,1);
 S.p.feed(R+'gone ids='+one.ids.join(','));S.p.feed(drawn(n,MSG,16,400,'はなす').line);S.p.feed(drawn(n,MSG,16,418,'にげる').line);S.fire();
 assert.deepEqual(S.told.at(-1),[],'the options are on screen again');
 assert.deepEqual(S.said,['あいうえ、おはなす。']);
});
/* Rance 1's first page: the game typed it for two seconds, in its own characters, before anybody knew it for dialogue */
test('System 3.x: a message is known by its first characters; a status that only begins like one is the game\'s again',t=>{
 const S=screen(t),n={id:1},MSG='0000aaaa';
 S.p.feed(drawn(n,MSG,16,400,'あいうえ').line);S.tick();
 assert.deepEqual(S.told.at(-1),['#alice window x=16 y=400 w=64 h=16 site='+MSG],'the window goes to the observer while the game is typing');
 assert.deepEqual(S.kept,[],'not sure yet');
 S.p.feed(drawn(n,MSG,80,400,'、おはなす。').line);S.fire();
 assert.deepEqual(S.said,['あいうえ、おはなす。']);assert.deepEqual(S.kept,['v=1 windows=16:400:160:16:16:'+MSG]);
 const T=screen(t),m={id:1};
 T.p.feed(drawn(m,MSG,16,400,'あいうえ').line);T.tick();assert.equal(T.told.at(-1).length,1);T.fire();
 assert.deepEqual([T.told.at(-1),T.said,T.kept],[[],[],[]]);
 T.p.feed(drawn(m,'0000bbbb',300,20,'ＨＰ').line);T.tick();assert.equal(T.told.length,2,'not asked about twice');
 T.p.feed(drawn(m,MSG,16,200,'あいうえ、おはなす。').line);T.fire();assert.deepEqual(T.said,['あいうえ、おはなす。'],'the routine still draws messages');
});
test('System 3.x: a window learned in the last start hides the first sentence of this one',t=>{
 const S=screen(t),MSG='0000aaaa',from='v=1 windows=16:400:160:34:16:'+MSG+' mixed=0000bbbb';
 S.p.recall(from);assert.deepEqual(S.told,[['#alice window x=16 y=400 w=160 h=34 site='+MSG]]);
 assert.deepEqual(A.recalledLines(from),S.told[0]);assert.deepEqual(A.recalledLines('v=1 windows=1:2'),[]);
 S.p.feed(drawn({id:1},MSG,16,400,'ねこ',1).line);S.fire();
 assert.deepEqual(S.said,['ねこ'],'a sentence the script composes, the first of this start');
 assert.deepEqual(S.kept,[],'nothing new to keep');
});
/* Rance 1's title page: the version stands further in than the title. It was kept off the screen with the rest of the window and shown by nobody */
test('System 3.x: a block set further in, hidden with the window, is shown by the reader',t=>{
 const S=screen(t),n={id:1},MSG='0000aaaa';S.p.recall('v=1 windows=16:400:160:52:16:'+MSG);
 S.p.feed(drawn(n,MSG,16,400,'ねこ',1).line);S.p.feed(drawn(n,MSG,80,436,'いぬ',1).line);S.fire();
 assert.deepEqual(S.said,['ねこ','いぬ']);
 const T=screen(t);T.p.recall('v=1 windows=16:400:160:52:16:'+MSG);T.p.feed(drawn({id:1},MSG,80,436,'いぬ').line);T.fire();
 assert.deepEqual(T.said,[],'what the game shows itself stays its own');
});
/* Rance 1 writes names in yellow, green and magenta: the reader had them all white */
test('System 3.x: the colours the game draws its characters in reach the reader',t=>{
 const S=screen(t),n={id:1},MSG='0000aaaa',ink=(d,c)=>d.line.replace(' text=',' c='+c+' text=');
 S.p.feed(ink(drawn(n,MSG,16,400,'あいうえ、'),'ffffff'));S.p.feed(ink(drawn(n,MSG,16,418,'おは'),'ffff00'));S.p.feed(ink(drawn(n,MSG,48,418,'なす。'),'ffffff'));S.fire();
 assert.equal(S.out.at(-1).color,'#ffffff');
 assert.deepEqual(S.spans.at(-1),[{start:6,end:8,color:'#ffff00'}]);
 assert.deepEqual(S.out.at(-1).inks,[{start:5,end:7,color:'#ffff00'}],'counted like the boxes, for the row that is painted before its sentence is read');
 S.p.feed(ink(drawn(n,MSG,16,300,'あいうえ、おはなす。'),'00ff00'));S.fire();
 assert.equal(S.out.at(-1).color,'#00ff00');assert.deepEqual(S.spans.at(-1),[]);
});
/* Rance 1's start: the speed test is typed and cleared at once. The reader kept it over the maker's logo for ten seconds */
test('a page the game cleared while it was being typed leaves the reader at once',()=>{
 const {OverlayPlacement}=require('../core/overlay-placement.cjs'),{formatChars}=require('../core/text-paths.cjs'),sent=[],p=new OverlayPlacement({send:m=>sent.push(m)}),profile=Profiles.profileFor({engine:'System 3.x (AliceSoft)',exe:'D:/g/SYSTEM35.EXE',title:'zz-no-seed'});
 p.setProfile?.(profile);p.profile=profile;p.on=true;p.client=[640,400];
 const rec=x=>p.hook({...parseChars(formatChars({engine:'alicesoft',line:1,sw:640,sh:400,hidden:true,rects:[[0,20,17,16],[16,20,17,16]],text:'ねこ',...x})),at:1});
 rec({typing:true});assert.ok(sent.some(m=>JSON.stringify(m).includes('ねこ')),'painted as it is typed');
 sent.length=0;rec({hidden:false,rects:[],text:''});
 assert.ok(sent.some(m=>m.gone===true),'and gone with the game\'s own');
 assert.equal(p.rowPage?.length||0,0);
});
test('System 3.x without a scenario that can be read gives up, and the text streams take over',()=>{
 let none=0;const p=new A.AlicePage({emit(){throw Error('nothing');},script:()=>null,none:()=>none++});
 p.feed(drawn({id:1},'0000aaaa',16,400,'あい').line);p.feed(drawn({id:3},'0000aaaa',16,400,'あい').line);assert.equal(none,1);
});


/* 2026-12-23 ランス03（兰斯03）, the second line of the prologue, 1024×768: the reader stood 29 px above the game's rows, over the name
   plate, and its characters 27 px apart against the game's 25: only the first character's place was the game's, and a two-row line in
   a low message box was pushed up to leave room under it. The boxes below are the engine's own records of that line. */
/* the reading layer's own page, bound to nothing */
async function readerPage(browser){
 const root=path.join(__dirname,'..');
 const page=await browser.newPage({viewport:{width:1024,height:768}});
 await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
 await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
  switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
 await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
 return page;
}
test('a two-row line stands on the game\'s own characters, in System4 and System 3.x alike',{timeout:90000},async t=>{
 let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{return t.skip('playwright-core unavailable');}
 const {OverlayPlacement}=require('../core/overlay-placement.cjs');
 const ROWS=['「……リア様。駄目です、','城内はもう、ヘルマン兵で……」'],LINE=ROWS.join('');
 const rects=[...ROWS[0]].map((c,i)=>[27+i*25,630,26,36]).concat([...ROWS[1]].map((c,i)=>[52+i*25,671,26,36]));
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 t.after(()=>browser.close());
 for(const engine of ['system4','system3']){
  const profile=Profiles.profileFor({engine}),sent=[];
  const placement=new OverlayPlacement({send:m=>sent.push(m)});
  placement.profile=profile;placement.configure({},{bound:true,clientWidth:1024,clientHeight:768});
  placement.hook({type:'hookCharRects',engine:'alicesoft',line:2,hidden:true,sw:1024,sh:768,viewport:[0,0,0,0],rects,text:ROWS.join('\n')});
  const page=await readerPage(browser);
  const {boxes,zh}=await page.evaluate(async({LINE,profile,sent})=>{const b=window.__megulitChinese,send=window.readerEvent;
   b.localTokenize=async text=>[...text].map(c=>({surface:c,reading:'',pos:'名詞',source:'SudachiDict Full'}));
   window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
   b.galLayout({clientX:0,clientY:0,clientWidth:1024,clientHeight:768,readerX:20,readerY:570,readerWidth:980,readerHeight:180});
   b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
   b.applyGalPreferences({furigana:true,japaneseSize:27,typewriterSpeed:0},{persist:false});
   b.textPlaceMode({on:true,game:'1'});
   send({hookActive:true,hookSource:LINE,hookSequence:2,hookSourceOrigin:'web',hookSourceEngine:'alicesoft',hookSourceLine:2});
   await new Promise(r=>setTimeout(r,300));
   for(const m of sent)send(m);
   b.deliverBackfill(LINE,'“……莉娅大人。不行，城里已经被赫尔曼士兵……”','better',{source:'machine',target:'zh'});
   await new Promise(r=>setTimeout(r,1200));
   const range=document.createRange();range.selectNodeContents(document.querySelector('.megulit-hook-reader .megulit-cn-output'));const zh=range.getBoundingClientRect();
   return {zh:[zh.left,zh.top,zh.right,zh.bottom],
    boxes:[...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token')].map(n=>{const r=n.getBoundingClientRect();return [n.textContent,r.left+r.width/2,r.top+r.height/2];})};
  },{LINE,profile,sent:sent.filter(m=>/^textPlace/.test(m.type))});
  await page.close();
  assert.equal(boxes.map(b=>b[0]).join(''),LINE,engine);
  boxes.forEach(([c,x,y],i)=>{const [l,top,w,h]=rects[i];
   assert.ok(Math.abs(x-(l+w/2))<=2&&Math.abs(y-(top+h/2))<=2,engine+' '+i+' '+c+' at '+x.toFixed(1)+','+y.toFixed(1)+', the game drew it at '+(l+w/2)+','+(top+h/2));});
  /* the message window reaches the window's edge: the row under the line is the translation's, not the picture right of the box */
  assert.ok(zh[0]<60&&zh[2]<660&&zh[1]>=700&&zh[3]<=768,engine+': the translation stands at '+zh.map(Math.round));
 }
});
/* cloud sample S49: the translation of a three-row line lay over BACK, and MeguLit took the press. The places are the game's own */
test('the translation keeps off the buttons the game has beside its message',{timeout:90000},async t=>{
 let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{return t.skip('playwright-core unavailable');}
 const {OverlayPlacement}=require('../core/overlay-placement.cjs');
 const ROWS=['そこまで緊張する式でもないはずなのに、','集まっている人達の真剣な表情、そして軽く、','しかし厳かに流れている音楽がさらに緊張を強くさせる。'],LINE=ROWS.join('');
 const BUTTONS=[[630,582,44,18],[692,582,40,18],[750,582,42,18]],profile=Profiles.profileFor({engine:'system4'}),sent=[];
 const placement=new OverlayPlacement({send:m=>sent.push(m)});
 placement.profile=profile;placement.configure({},{bound:true,clientWidth:800,clientHeight:600});
 const reader=new A.AliceLive({view:()=>[800,600],emit(){},buttons:m=>placement.hook({type:'hookButtons',...m})});
 BUTTONS.forEach((r,i)=>reader.feed('ToMe_DRAWRUN engine=alicesoft ev=btn i='+i+' n=3 at='+r.join(':')));
 placement.hook({type:'hookCharRects',engine:'alicesoft',line:7,hidden:true,sw:800,sh:600,viewport:[0,0,0,0],rects:ROWS.flatMap((row,y)=>[...row].map((c,i)=>[215+i*22,492+y*28,24,24])),text:ROWS.join('\n')});
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 t.after(()=>browser.close());
 const page=await readerPage(browser);
 const got=await page.evaluate(async({LINE,profile,sent})=>{const b=window.__megulitChinese,send=window.readerEvent;
  b.localTokenize=async text=>[...text].map(c=>({surface:c,reading:'',pos:'名詞',source:'SudachiDict Full'}));
  window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
  b.galLayout({clientX:0,clientY:0,clientWidth:800,clientHeight:600,readerX:20,readerY:470,readerWidth:760,readerHeight:120});
  b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
  b.applyGalPreferences({furigana:true,japaneseSize:24,typewriterSpeed:0},{persist:false});
  send({hookActive:true,hookSource:LINE,hookSequence:7,hookSourceOrigin:'web',hookSourceEngine:'alicesoft',hookSourceLine:7});
  await new Promise(r=>setTimeout(r,300));
  for(const m of sent)send(m);
  b.deliverBackfill(LINE,'明明不是那么令人紧张的仪式，但聚集在一起的人们严肃的表情和轻快而庄严的音乐却让气氛变得更加紧张。','better',{source:'machine',target:'zh'});
  await new Promise(r=>setTimeout(r,1200));
  const row=document.querySelector('.megulit-hook-reader .megulit-cn-row'),box=[row,...row.querySelectorAll('*')].map(n=>n.getBoundingClientRect()).filter(r=>r.width&&r.height);
  const at=(x,y)=>document.elementsFromPoint(x,y).some(n=>n.closest('.megulit-cn-row'));
  return {row:row.getBoundingClientRect().toJSON(),hit:[[652,591],[634,585],[712,591],[771,591]].map(p=>at(...p)),scroll:row.scrollHeight>row.clientHeight,boxes:box.length};
 },{LINE,profile,sent});
 assert.deepEqual(got.hit,[false,false,false,false],'a press on BACK, SKIP or AUTO is the game\'s: '+JSON.stringify(got));
 assert.ok(got.row.height>=12&&got.row.bottom<=602&&got.row.top>=560,'a whole row of the translation stays under the line: '+JSON.stringify(got));
});
/* 戦国ランス（战国兰斯）: Ctrl held through the opening, let go in the first battle: 上午5：00 of the first line stood over it */
test('lines the game skips over do not bring back the one before them',{timeout:90000},async t=>{
 let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{return t.skip('playwright-core unavailable');}
 const {OverlayPlacement}=require('../core/overlay-placement.cjs');
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 t.after(()=>browser.close());
 const profile=Profiles.profileFor({engine:'system4'}),steps=[];
 const placement=new OverlayPlacement({send:m=>{if(/^textPlace/.test(m.type))steps.at(-1).push(m);}});
 steps.push([]);placement.profile=profile;placement.configure({},{bound:true,clientWidth:1024,clientHeight:768});
 const line=(n,text)=>{steps.push([]);placement.hook({type:'hookCharRects',engine:'alicesoft',line:n,hidden:!!text,sw:1024,sh:768,viewport:[0,0,0,0],rects:[...text].map((c,i)=>[300+i*25,600,24,24]),text});};
 line(1,'午前５時');line(1,'');line(2,'負けた時はどうしようかねぇ。');line(2,'');line(3,'もう、兄上！');line(3,'');
 const page=await readerPage(browser);
 const seen=await page.evaluate(async({profile,steps})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
  b.localTokenize=async text=>[...text].map(c=>({surface:c,reading:'',pos:'名詞',source:'SudachiDict Full'}));
  window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
  b.galLayout({clientX:0,clientY:0,clientWidth:1024,clientHeight:768,readerX:20,readerY:570,readerWidth:980,readerHeight:180});
  b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});b.textPlaceMode({on:true,game:'1'});
  const shown=()=>{const n=document.querySelector('.megulit-hook-reader .megulit-cn-output');if(!n||!n.textContent.trim())return '';for(let e=n;e;e=e.parentElement){const s=getComputedStyle(e);if(s.visibility==='hidden'||s.display==='none'||Number(s.opacity)<.05)return '';}return n.textContent.trim();};
  const out=[];
  for(const [i,step] of steps.entries()){for(const m of step)send(m);
   if(i===1){send({hookActive:true,hookSource:'午前５時',hookSequence:1,hookSourceOrigin:'web',hookSourceEngine:'alicesoft',hookSourceLine:1});await wait(300);b.deliverBackfill('午前５時','上午5：00','better',{source:'machine',target:'zh'});await wait(700);}
   else await wait(120);
   out.push(shown());}
  return out;
 },{profile,steps});
 await page.close();
 assert.equal(seen[1],'上午5：00');
 assert.equal(seen[2],'','its line is cleared');
 assert.equal(seen[4],'','a line that came and went without its text');
 assert.equal(seen[6],'','and another');
});
/* cloud sample S49, two sentences as its log has them (ms from the first record; a batch is what the game had added since the one before):
   the hidden window stayed empty until the game had typed the whole sentence, up to 1.4 s after a click. Every batch now stands in the
   reader when it comes, and the sentence is still told once, whole. */
const S49=[{at:0,m:157,rows:['「|郷に|入|れ|ば郷|に|従|えっ|て|、俺|の|故郷|の|こと|わ|ざ|にも','あ|るし|な|…|…い|や|、ホ|ン|ト|あり|が|と|う」'],
  ms:[31,61,92,124,154,185,216,246,276,307,368,399,429,461,491,522,553,615,646,676,707,738,768,798,830,860,893,924,956,987],gone:2122},
 {at:2244,m:160,rows:['「い|えい|え|♪','そ|れ|よ|り、|あ|な|たの|故|郷っ|て|？|」'],ms:[2305,2337,2367,2398,2428,2459,2490,2520,2551,2581,2612,2644,2675,2706,2737,2767],gone:8301}];
function typedRecords(){
 const out=[];
 for(const {at,m,rows,ms,gone} of S49){
  rows.forEach((r,y)=>out.push([at,'msg m='+(m+y)+' win=0 text='+(y?'　':'')+r.replaceAll('|','')]));
  let id=2000,k=0;
  rows.forEach((r,y)=>{let i=0;for(const batch of r.split('|')){out.push([ms[k++],'g m='+(m+y)+' hid=1 g='+[...batch].map(()=>[id++,i,1,215+22*(y+i++),492+28*y,24,24].join(':')).join(',')+' text='+batch]);}});
  out.push([gone,'gone ids='+Array.from({length:id-2000},(_,i)=>2000+i).join(',')]);
 }
 return out;
}
/* records [ms, line] played on their own clock through a reader and the placement of a game nobody calibrated: what the reading layer is
   told and when, with the number of characters the game has in its window by then */
function replay(Reader,records,{engine='system4',size=[800,600],typed=()=>true,...more}={}){
 const {OverlayPlacement}=require('../core/overlay-placement.cjs'),profile=Profiles.profileFor({engine});
 let now=0,timers=[],count=0;const steps=[],whole=[],told=[],step=()=>steps.at(-1)?.at===now?steps.at(-1):(steps.push({at:now,send:[],typed:count,said:''}),steps.at(-1));
 const placement=new OverlayPlacement({send:m=>{if(/^textPlace/.test(m.type))step().send.push(JSON.parse(JSON.stringify(m)));}});
 placement.profile=profile;placement.configure({hookProfile:'read',hookHide:true}/* as the cloud machine had it: the observer is the text's source, no stream is written back */,{bound:true,clientWidth:size[0],clientHeight:size[1]});steps.length=0;
 const reader=new Reader({view:size,typed,emit:r=>{const rec=parseChars(r);assert.ok(rec,r);told.push(rec);if(!rec.typing&&rec.text)whole.push(rec.text);placement.hook(rec);},say:text=>step().said=text,
  timers:{set(f,ms){const x={f,at:now+ms};timers.push(x);return x;},clear(x){timers=timers.filter(y=>y!==x);}},...more});
 const until=at=>{for(let due;(due=timers.filter(x=>x.at<at).sort((a,b)=>a.at-b.at)[0]);){timers=timers.filter(x=>x!==due);now=due.at;due.f();}now=at;};
 for(const [at,line] of records){
  until(at);reader.feed(R+line);
  if(/^[gc] /.test(line))count+=[...line.split(' text=')[1]].length;else if(line.startsWith('gone'))count=0;
  step().typed=count;
 }
 until(now+1000);
 return {profile,size,steps,whole,told,said:steps.map(s=>s.said).filter(Boolean)};
}
/* the same in the real reading layer: after every step the characters on the screen; for a sentence also the fewest in any frame after it, and
   how it stands in the end: each character's place, size and colour, and its translation */
async function onScreen(browser,{profile,size,steps},patience=300){
 const page=await readerPage(browser);
 const seen=await page.evaluate(async({profile,size,steps,patience})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
  b.localTokenize=async text=>[...text].map(c=>({surface:c,reading:'',pos:'名詞',source:'SudachiDict Full'}));
  window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
  b.galLayout({clientX:0,clientY:0,clientWidth:size[0],clientHeight:size[1],readerX:20,readerY:size[1]*.78,readerWidth:size[0]-40,readerHeight:size[1]*.2});
  b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});b.textPlaceMode({on:true,game:'1'});
  b.applyGalPreferences({furigana:true,japaneseSize:24,typewriter:true,typewriterSpeed:35},{persist:false});
  const box=n=>{const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(v=>Math.round(v*10)/10);};
  const look=()=>[...document.querySelectorAll('.sentence-window .char-token,#megulit-place-extras .megulit-place-line span')].filter(n=>n.textContent.trim()&&!n.classList.contains('megulit-typewriter-pending')&&n.getBoundingClientRect().width>0&&n.checkVisibility({visibilityProperty:true}));
  const count=()=>look().length,out=[];let sequence=0;
  /* the reader is still coming in (interface-mode-host.js) */
  await wait(300);while(/megulit-mode-/.test(document.documentElement.className))await wait(20);
  for(const s of steps){
   for(const m of s.send)send(m);
   if(s.said){send({hookActive:true,hookSource:s.said,hookSequence:++sequence,hookSourceOrigin:'live',hookSourceEngine:'alicesoft',hookSourceLine:sequence});}
   let least=Infinity;
   /* a busy PC paints rarely: wait for what is drawn, not for a time; after the sentence itself no frame may lose a character */
   if(s.said)for(let i=0;i<70;i++){await wait(20);if(i===30)b.deliverBackfill(s.said,'第'+sequence+'句的译文，长短和一行差不多。','better',{source:'machine',target:'zh'});least=Math.min(least,count());}
   else for(let i=0;i<patience&&count()!==s.typed;i++)await wait(10);
   const cn=document.querySelector('.megulit-hook-reader .megulit-cn-output');
   out.push({at:s.at,typed:s.typed,shown:count(),...(s.said?{least,end:{letters:look().map(n=>[n.textContent,...box(n),getComputedStyle(n).fontSize,getComputedStyle(n).color]),cn:cn&&[cn.textContent,...box(cn),getComputedStyle(cn).color]}}:{})});
  }
  return out;
 },{profile,size,steps,patience});
 await page.close();return seen;
}
const grows=seen=>{for(const s of seen){assert.equal(s.shown,s.typed,'at '+s.at+' ms the game has typed '+s.typed+' characters: '+JSON.stringify(seen.map(x=>[x.at,x.typed,x.shown])));if(s.end)assert.equal(s.least,s.typed,'the sentence comes without a gap');}};
async function edge(t){
 let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{t.skip('playwright-core unavailable');return null;}
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});t.after(()=>browser.close());return browser;
}
/* ランス03（兰斯03）'s second line, its boxes as the engine told them, in a colour of its own; then a line of one row */
const RANCE=[[0,'msg m=1 win=1 text=「……リア様。駄目です、'],[0,'msg m=2 win=1 text=　城内はもう、ヘルマン兵で……」'],
 ...[...'「……リア様。駄目です、'].map((c,i)=>[30*(i+1),'g m=1 hid=1 g='+(i+1)+':'+i+':1:'+(27+i*25)+':630:26:36 c=402010 text='+c]),
 ...[...'城内はもう、ヘルマン兵で……」'].map((c,i)=>[400+30*i,'g m=2 hid=1 g='+(i+20)+':'+i+':1:'+(52+i*25)+':671:26:36 c=402010 text='+c]),
 [2000,'gone ids='+[...Array(12)].map((_,i)=>i+1).concat([...Array(15)].map((_,i)=>i+20)).join(',')],
 [2050,'msg m=3 win=1 text=もう、兄上！'],...[...'もう、兄上！'].map((c,i)=>[2100+30*i,'g m=3 hid=1 g='+(i+1)+':'+i+':1:'+(27+i*25)+':630:26:36 c=402010 text='+c])];
test('S49: every character the game types stands in the reader when the game has typed it, the sentence is read once, whole',{timeout:120000},async t=>{
 const now=replay(A.AliceLive,typedRecords()),texts=S49.map(s=>s.rows.map(r=>r.replaceAll('|','')));
 assert.deepEqual(now.whole,texts.map(r=>r.join('\n')),'half a sentence is never a line');
 assert.deepEqual(now.said,texts.map(r=>r.join('')),'nor read');
 const browser=await edge(t);if(browser)grows(await onScreen(browser,now));
});
/* System 3.x has no word of how long the line will be: it is a line once its window has been still for 150 ms. Two sentences, a character
   every 30 ms, each with its shadow one pixel off; the window is known from the first */
function system3(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-alice3-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));scenario(dir,PAGE);
 const out=[],texts=[['あいうえ、おはなす。'],['そして、ねこがねている。','いぬもいる。'],['おわり。']];let id=1,at=0;
 texts.forEach((rows,n)=>{const ids=[];
  rows.forEach((row,y)=>[...row].forEach((c,i)=>{at+=30;for(const d of [1,0]){ids.push(id);out.push([at,'c hid='+(n?1:0)+' s=0000aaaa sw=640 sh=480 g='+id++ +':'+(16+20*i+d)+':'+(400+26*y+d)+':20:20 text='+c]);}}));
  at+=1000;out.push([at,'gone ids='+ids.join(',')]);});
 return {out,texts,script:()=>A.scriptOf(dir)};
}
test('System 3.x: from its second sentence on every character stands in the reader when the game has typed it',{timeout:120000},async t=>{
 const {out,texts,script}=system3(t),now=replay(A.AlicePage,out,{engine:'system3',size:[640,480],script});
 assert.deepEqual(now.whole,texts.map(r=>r.join('\n')),'half a sentence is never a line');assert.deepEqual(now.said,texts.map(r=>r.join('\n')),'nor read');
 const growing=now.told.filter(r=>r.typing);
 assert.deepEqual(growing.map(r=>r.text.replace('\n','')).slice(0,18),[...texts[1].join('')].map((_,i,all)=>all.slice(0,i+1).join('')),'a shadow and its character are one');
 assert.equal(new Set(growing.slice(0,18).map(r=>r.line)).size,1,'the same line from the first character on');
 assert.equal(growing[0].line,now.told.find(r=>!r.typing&&r.text===texts[1].join('\n')).line);
 for(const s of now.steps)s.typed/=2;
 const browser=await edge(t);if(!browser)return;
 grows((await onScreen(browser,{...now,steps:now.steps.filter(s=>s.at>1300&&s.typed)})));
});
/* the ランス series must not move: with the typing told and without it, the sentence ends up the same */
test('a sentence drawn while it was typed ends where, and as, it stood before: characters, sizes, colours, translation',{timeout:240000},async t=>{
 const three=system3(t),cases=[['S49',A.AliceLive,typedRecords(),{}],['ランス03',A.AliceLive,RANCE,{size:[1024,768]}],['System 3.x',A.AlicePage,three.out,{engine:'system3',size:[640,480],script:three.script}]];
 const browser=await edge(t);
 for(const [name,Reader,records,options] of cases){
  const [was,now]=[()=>false,()=>true].map(typed=>replay(Reader,records,{...options,typed}));
  assert.ok(now.told.some(r=>r.typing)&&!was.told.some(r=>r.typing),name);
  assert.deepEqual(now.told.filter(r=>!r.typing),was.told,name+': every record of a whole line is the same');assert.deepEqual(now.said,was.said,name);
  if(!browser)continue;
  const [a,b]=[await onScreen(browser,was,2),await onScreen(browser,now,2)].map(seen=>seen.filter(s=>s.end).map(s=>s.end));
  assert.ok(a.length===was.said.length&&a.every(s=>s.cn?.[0])&&a.at(-1).letters.length,name+' '+JSON.stringify(a.map(s=>s.cn)));
  assert.deepEqual(b,a,name);
 }
});
/* cloud sample S49 on the build that told the typing: nothing was drawn before the sentence was whole. No stream is written back there, so the
   route is `read`, and the placement dropped what is being typed. The bridge's records through the real hook, its profile and preferences */
test('what the game types reaches the reader on the route such a game runs with',async t=>{
 const {OverlayPlacement}=require('../core/overlay-placement.cjs');
 const {h,events,send,settle,prefs,state}=hooked(t,'system4',{'Game.ain':AIN(),'AliceStart.ini':'CodeName = "Game.ain"\r\n'},'Game.exe');
 assert.equal(prefs.hookProfile,'read');
 const sent=[],placement=new OverlayPlacement({send:m=>sent.push(JSON.parse(JSON.stringify(m)))});placement.profile=h.profile;placement.configure(prefs,state);
 await settle();draw(h,send,ON);draw(h,send,R+'msg m=1 win=0 text=あい');draw(h,send,R+'g m=1 hid=1 g=10:0:1:100:300:24:24 text=あ');await settle();
 for(const m of events)if(m.type==='hookCharRects')placement.hook(m);
 assert.deepEqual(sent.filter(m=>m.type==='textPlacePage').map(m=>m.lines.map(l=>[l.text,l.rects])),[[['あ',[[100,300,24,24]]]]]);
 /* a character the game shows itself is not drawn over */
 sent.length=0;placement.hook({type:'hookCharRects',engine:'alicesoft',line:9,hidden:false,typing:true,sw:640,sh:480,viewport:[0,0,0,0],rects:[[100,300,24,24]],text:'う'});
 assert.deepEqual(sent,[]);
});
/* the page of a game that does not grow its rows is told as it was */
test('only the page of a game nobody calibrated grows with the typing',async t=>{
 const {h,events,send,settle}=hooked(t,'system4',{'Game.ain':AIN(),'AliceStart.ini':'CodeName = "Game.ain"\r\n'},'Game.exe');
 await settle();draw(h,send,ON);
 const types=async m=>{draw(h,send,R+'msg m='+m+' win=0 text=あい');draw(h,send,R+'g m='+m+' hid=1 g='+m+'0:0:1:100:300:24:24 text=あ');await settle();return events.filter(e=>e.type==='hookCharRects'&&e.typing).map(e=>e.text);};
 assert.deepEqual(await types(1),['あ']);
 assert.equal(events.some(e=>e.hookSource==='あ'),false,'painted, not read');
 events.length=0;h.setProfile({...h.profile,page:{...h.profile.page,rowsAsTyped:false}});
 assert.deepEqual(await types(2),[]);
});
/* 2026-12-25 ランス03（兰斯03）, frame by frame: at a click the sentence just read came up again as its first six characters. The observer had told
   its 29 characters as gone in two records, and what stood between the two was taken for a sentence being typed */
test('a long sentence that leaves in two records does not come back as a short one',()=>{
 const text='誰も気づかなかった、ヘルマン兵達による侵略を受けていた。',n=[...text].length,ids=[...Array(n)].map((_,i)=>i+1);
 const now=replay(A.AliceLive,[[0,'msg m=1 win=1 text='+text],...[...text].map((c,i)=>[30*(i+1),'g m=1 hid=1 g='+(i+1)+':'+i+':1:'+(27+i*25)+':630:26:36 text='+c]),
  [2000,'gone ids='+ids.slice(6).reverse().join(',')],[2001,'gone ids='+ids.slice(0,6).reverse().join(',')]]);
 const whole=now.told.findIndex(r=>!r.typing&&r.text===text);assert.ok(whole>0);
 assert.deepEqual(now.told.slice(whole+1).map(r=>r.text),[''],'after the sentence only its end is told');
});
/* the same run: the first sentence after a change of scene had been typed for a second and a half, and its box stayed empty */
test('the reader the scene probe put away is back with the first character the game types, once a sentence',async t=>{
 const {h,events,send,settle}=hooked(t,'system4',{'Game.ain':AIN(),'AliceStart.ini':'CodeName = "Game.ain"\r\n'},'Game.exe');
 const back=()=>events.filter(e=>e.type==='dialogScene').map(e=>e.visible);
 await settle();draw(h,send,ON);
 const types=(m,i,c)=>draw(h,send,R+'g m='+m+' hid=1 g='+(m*10+i)+':'+i+':1:'+(100+24*i)+':300:24:24 text='+c);
 draw(h,send,R+'msg m=1 win=0 text=あいう');types(1,0,'あ');await settle();
 assert.deepEqual(back(),[],'it is there already');
 h.sceneAway=true;types(1,1,'い');types(1,2,'う');await settle();
 assert.deepEqual(back(),[true]);
});
/* the start pressed a second time in one run: the first sentence was compared with the title it had replaced, and went for a second */
test('a sentence that began after the click is no page over the line, one that stood before it has the page over it',async t=>{
 const {GalNative}=require('../core/gal-native.cjs');
 const {h,send,settle}=hooked(t,'system4',{'Game.ain':AIN(),'AliceStart.ini':'CodeName = "Game.ain"\r\n'},'Game.exe');
 await settle();draw(h,send,ON);
 const before=Date.now()-1;draw(h,send,R+'msg m=1 win=0 text=あい');draw(h,send,R+'g m=1 hid=1 g=10:0:1:100:300:24:24 text=あ');await settle();
 const gal=Object.assign(Object.create(GalNative.prototype),{hooks:h,placement:{lineOnPage:()=>true}}),ask=inputAt=>gal.scenePage({inputAt});
 /* the probe that puts the reader away without asking: the scene fades in under the sentence (one pale frame in the middle of the typing) */
 const away=inputAt=>gal.staleScene({type:'dialogScene',visible:false,page:false,box:false,inputAt});
 assert.equal(away(before),true);assert.equal(away(Date.now()+1),false);
 assert.deepEqual(ask(before),{type:'dialogSceneLine'});
 const after=Date.now();draw(h,send,R+'g m=1 hid=1 g=11:1:1:124:300:24:24 text=い');await settle();
 assert.deepEqual(ask(after),{type:'scenePage',inputAt:after},'the same sentence, still being typed: it began before');
});
/* ランス03（兰斯03）, Ctrl held through the prologue: the sentence that had stood there came back over the dungeon map when the key was let go */
test('the key let go, a sentence the game has cleared does not come back, one that still stands does',()=>{
 const {OverlayPlacement}=require('../core/overlay-placement.cjs'),{Immersion}=require('../core/immersion.cjs'),{formatChars}=require('../core/text-paths.cjs');
 for(const cleared of [true,false]){
  let now=0;const im=new Immersion(()=>{},()=>now),placement=new OverlayPlacement({send(){}});im.configure({immersion:true,dialogDetection:'marker'});
  placement.profile=Profiles.profileFor({engine:'system4'});placement.configure({hookProfile:'read',hookHide:true},{bound:true,clientWidth:640,clientHeight:480});im.enginePage=()=>placement.enginePage();
  const tell=(line,text)=>placement.hook(parseChars(formatChars({engine:'alicesoft',line,sw:640,sh:480,hidden:!!text,rects:[...text].map((_,i)=>[100+24*i,300,24,24]),text})));
  const until=ms=>{while(now<ms){now+=100;im.tick();}};
  tell(1,'あ');tell(1,'');tell(2,'いう');im.source('いう','alicesoft','live');until(1000);
  im.skip(true);if(cleared)tell(2,'');until(3000);assert.equal(im.visible,false);
  im.skip(false);until(6000);assert.equal(im.visible,!cleared);
 }
});
