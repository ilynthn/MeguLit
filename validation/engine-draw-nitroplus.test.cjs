// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-15 沙耶の唄（沙耶之歌）, Nitroplus system.dll: with 隐藏游戏原文 on, the game still drew its own dialogue under the reader's
   line, with the Chinese patch and with the Japanese script restored alike. The engine layer now leaves the dialogue undrawn at the
   runtime's glyph routine (native/megulithook/NitroDraw.h, docs/engine-nitroplus-draw.md). This test pins:
   - only the calibrated PAK release requests hiding. Other Nitroplus builds leave the game in charge.
   - the hide follows the user's switch: while MeguLit does not hide the game's text (read mode, Alt+H, calibration) the mask is 0;
   - the native side: checkengine arms NitroDraw, both hook builds copy it, CI runs its self-test (synthetic signature and
     call sites, the hide gate, the control line). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const Profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs'),{HookNative}=require('../core/hook-native.cjs');
const {seededFor}=require('./helpers/kirikiri-seeded.cjs');
const SAYA='d3c47ed8b085fbfb51390d37a0a3f5a476364d13de7a852c20aee0ec4b81c8a1';/* The Seed/nitropak/saya-no-uta-jp/versions */

test('沙耶の唄 asks its engine layer to leave the dialogue undrawn; the kernel default stays off',()=>{
 assert.equal(require('../core/profiles/defaults.cjs').draw.sourceHide,0);
 const saya=Profiles.profileFor({exeSha256:SAYA,exe:'saya.exe'});
 assert.equal(saya.engine,'nitroplus');
 assert.equal(saya.draw.sourceHide,1);
 assert.match(ED.krkrControlText(ED.settings(saya)).split(/\r?\n/)[0],/ srcHide=1(\s|$)/);
 for(const input of [{exe:'saya.exe',exeSha256:'a'.repeat(64)},{engine:'nitroplus'},{engine:'nitropak'}]){
  const p=Profiles.profileFor(input);
  assert.equal(p.draw.sourceHide,0);
  assert.doesNotMatch(ED.krkrControlText(ED.settings(p)),/ srcHide=1\b/);
 }
 for(const engine of ['siglus','reallive','kirikiri','nscripter'])assert.equal(seededFor(engine).draw.sourceHide,0,engine);
});

test('the mask reaches the game only while MeguLit hides the game text',()=>{
 const saya=Profiles.profileFor({exeSha256:SAYA,exe:'saya.exe'}),want=s=>HookNative.prototype.sourceHideWanted.call(s,saya);
 const active={enabled:true,hidingWanted:true,scriptCodepage:936,originalText:{kind:'original',drawComplete:true,drawLine(){}}};
 assert.equal(want(active),1);
 assert.equal(want({...active,originalText:null}),0);
 assert.equal(want({...active,hidingWanted:false}),0);
 assert.equal(want({...active,scriptCodepage:undefined}),0);
 assert.equal(want({...active,preflight:true}),0);
 assert.equal(want({...active,scriptCodepage:932}),0);
 assert.equal(want({...active,scriptCodepage:932,originalText:{kind:'patch',drawComplete:true,drawLine(){}}}),1);
 assert.equal(want({enabled:false}),0);
 assert.equal(want({enabled:false,preflight:true}),0);
});

/* 2026-12-19 (owner, test pack 12-18, 沙耶の唄 with 文字显示 = 阅读窗口): no reader line at all and 「这个游戏暂时不能隐藏原文」 every
   2 s. Saya has no dialogue stream that can be written back, so the hook stays on its discovery plan ('read'). The engine-table
   hide was only asked for when MeguLit drew in the game picture (文字显示 = 画进游戏画面); with the reader window the switch never
   reached the game, the Nitroplus runs were dropped and the reader had no line to show. Both renderers draw the line the engine
   leaves undrawn, so the hide follows the user's 隐藏游戏原文 switch alone. */
test('沙耶の唄 hides its dialogue and hands the line to the reader with either 文字显示 choice',t=>{
 const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'saya-renderer-'));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const h=new HookNative(tmp,()=>{});clearInterval(h.timer);t.after(()=>{h.disposed=true;});
 const sent=[];
 h.profile=Profiles.profileFor({exeSha256:SAYA,exe:'saya.exe'});
 Object.assign(h,{pid:42,started:'',drawPid:42,process:{},send(m){sent.push(m);},trace(){},drawSync(){},scriptCodepage:932,
  originalText:{kind:'patch',drawComplete:true,drawLine:text=>text},ownTextFn:()=>h.preferences.textRenderer==='compositor'});
 const state={gameProcessId:42,gameHwnd:'1',bound:true};
 const run=(prefs={},extra={})=>{h.configure({textRenderer:'overlay',hookProfile:'read',hookHide:true,bindEnabled:true,hookAutoStart:true,...prefs},{...state,...extra});return h.sourceHideWanted();};
 assert.equal(run({textRenderer:'compositor'}),1,'drawn in the game picture');
 assert.equal(run(),1,'reader window');
 assert.equal(h.enabled,true);
 assert.equal(h.nitroplusOwnsText,true,'the Nitroplus runs are the line; the font-probe streams are not');
 const said=require('../core/hook-control.cjs').HookControl.prototype.hiddenWithoutEmbed.call({host:{hooks:h}});
 assert.match(said,/原文已隐藏/,'no 「这个游戏暂时不能隐藏原文」 while the engine hides it');
 for(const [prefs,extra,why] of [[{hookHide:false},{},'隐藏游戏原文 off'],[{},{coverEnabled:false},'Alt+H'],[{},{bound:false},'not bound']])
  assert.equal(run(prefs,extra),0,why);
 h.calibrating=true;h.preflight=true;
 assert.equal(run(),0,'a calibration measures the original');
 h.calibrating=false;h.preflight=false;
 assert.equal(run(),1);
 h.streamProbe={id:1,until:Infinity};
 assert.equal(run(),0,'a stream probe looks at the game text');
});

test('the hook arms the Nitroplus glyph routine and CI runs its self-test',()=>{
 assert.match(read('native/megulithook/enginecontrol.cpp'),/#include "NitroDraw\.h"[\s\S]*NitroDraw::Arm\(\);/);
 for(const f of ['build-x86.cmd','build-x64.cmd'])assert.match(read('native/megulithook/'+f),/NitroDraw\.h NitroDrawSig\.h|NitroDraw\.h.*NitroDrawSig\.h/,f);
 const font=JSON.parse(read('native/native-builds.json')).find(b=>b.name==='fontprobe');
 assert.ok(font.ci&&font.selftests.includes('native/megulithook/selftest/run-nitrodraw.cmd'));
 const sig=read('native/megulithook/NitroDrawSig.h');
 assert.match(sig,/srcHide/);assert.match(read('native/megulithook/NitroDraw.h'),/a\[NitroDrawSig::ArgChar\] = \(DWORD\)\(uintptr_t\)Space/);
});

test('the Nitroplus self-test can be built without a machine-specific toolchain path',()=>{
 const script=read('native/megulithook/selftest/run-nitrodraw.cmd');
 assert.equal(/[a-z]:[\\/]/i.test(script),false,'use MEGULIT_VS instead of an absolute path');
 assert.match(script,/%MEGULIT_VS%/);
});

test('the Nitroplus fixture is valid UTF-8',()=>{
 const fixture=fs.readFileSync(path.join(root,'native/megulithook/selftest/nitrodraw-snippets.h'));
 new TextDecoder('utf-8',{fatal:true}).decode(fixture);
});

/* 2026-12-21 retest, 沙耶の唄 (Saya no Uta): the hook reads two bytes at every pen position. After a half-width character the
   second byte is the lead byte of the next glyph, so a line with a Latin letter or half-width kana decoded to other
   characters, no longer matched its script line and the reader showed nothing for it. The last glyph's box was also measured
   from a fixed cell width, which a proportional font does not use. */
test('one glyph per pen position even when the second byte is a peek into the next glyph',()=>{
 const {receive}=require('../core/nitroplus-draw.cjs');
 for(const [scriptCodepage,acp,raw,want] of [[932,932,'4182b18282a0','Aｱあ'],[936,936,'41d6d6d0','A中'],[932,932,'410082a0','Aあ']]){
  const shown=[],events=[];
  const h={sourceHideWanted:()=>1,gamePid:()=>1,scriptCodepage,now:()=>1,
   profile:{engine:'nitroplus',draw:{engineTable:{engine:'nitroplus',canvas:[800,600],surface:[722,488],textBox:[60,56,672,480,24,36,0,12]}}},
   originalText:{kind:'patch',drawLine:text=>text===want?text:null},resolveSource(){},originalTextFor(){},
   emitSource:text=>shown.push(text),charRects(){},emit:m=>events.push(m)};
  receive(h,'ToMe_DRAWRUN engine=nitroplus run=1 site=345cf role=line win=1 n='+raw.length/4+' x0=0 y0=12 x1=21 y1=12 hid=1 acp='+acp+' raw='+raw);
  assert.deepEqual(shown,[want]);
  assert.equal(events.at(-1).x1,81,'the last glyph starts where the pen last stood');
 }
});

/* The same retest: with the game's backlog hidden by its engine rule, the history page showed nothing whenever the in-place
   placement was off (a paged engine such as Nitroplus draws its dialogue in island-page.js): the backlog rows were dropped
   together with the placement's own rows. */
test('hidden native history stays readable and clears in the separate reader',()=>{
 const {OverlayPlacement}=require('../core/overlay-placement.cjs'),events=[];
 const p=new OverlayPlacement({send:m=>events.push(m)});
 p.configure({textRenderer:'overlay'},{bound:true,clientWidth:800,clientHeight:600});
 const row={id:1,text:'文字',kind:'b',canvas:[800,600],rects:[[37,56,24,24],[61,56,24,24]]};
 p.extras({1:row,2:{...row,id:2,kind:'n'}});
 assert.deepEqual((events.at(-1)?.items||[]).map(i=>i.text),['文字'],'only the history row; a name plate stays with the placement');
 p.extras({});
 assert.deepEqual(events.at(-1)?.items,[],'closing the history clears it');
});

/* Review of the fix above: with the history page open, switching 文字显示 away from the game's own place cleared the history
   rows together with the placement's own, and the engine sends them again only when the page is redrawn: the page stayed
   blank until the player scrolled it. */
test('hidden native history stays on screen when the placement is switched off while it is open',()=>{
 const {OverlayPlacement}=require('../core/overlay-placement.cjs'),events=[];
 const p=new OverlayPlacement({send:m=>events.push(m)});
 const state={bound:true,clientWidth:800,clientHeight:600,gameProcessId:7,gameStarted:1};
 p.configure({},state);
 const row={id:1,text:'文字',kind:'b',canvas:[800,600],rects:[[37,56,24,24],[61,56,24,24]]};
 p.extras({1:row,2:{...row,id:2,kind:'n'}});
 assert.equal(events.filter(m=>m.type==='textPlaceExtra').at(-1).items.length,2,'placed: the history row and the name plate');
 p.configure({textRenderer:'overlay'},state);
 const extras=()=>events.filter(m=>m.type==='textPlaceExtra').at(-1);
 assert.deepEqual(extras().items.map(i=>i.text+':'+i.kind),['文字:b'],'the history row is given again; the name plate went with the placement');
 assert.ok(events.indexOf(extras())>events.findLastIndex(m=>m.type==='textPlaceMode'),'after the reader was told the placement is off');
 p.configure({textRenderer:'overlay'},{...state,gameProcessId:8,gameStarted:2});
 assert.deepEqual(extras().items,[],'another game starts with none of the last game\'s rows');
 // placed again, then the window is lost: there is no page left to draw the rows on
 p.configure({},state);
 p.extras({1:row});
 assert.deepEqual(extras().items.map(i=>i.text),['文字']);
 p.configure({},{...state,bound:false});
 assert.deepEqual(extras().items,[],'nothing is given again without a bound window');
});

/* 2026-12-23, review of the fix above: system.dll steps with _ismbblead, so the code page of the game process decides whether
   two half-width kana are one pen position (936, a Chinese Windows without a Japanese locale) or two (932). Dropping every
   second byte lost a character in 27 of the 130 lines recorded in 936, and those lines never reached the reader. Both
   recordings are of the same scene; the first line of the game holds ｾｾ.
   One 932 line also ends in a hanging 』 whose pen stands at 680 in a box 672 wide: it was refused as outside the box. */
const recorded=JSON.parse(read('validation/fixtures/nitroplus-code-pages.json'));
const replay=(line,want)=>{
 const {receive}=require('../core/nitroplus-draw.cjs'),shown=[],placed=[];
 receive({sourceHideWanted:()=>1,gamePid:()=>1,scriptCodepage:932,now:()=>1,trace(){},
  profile:Profiles.profileFor({exeSha256:SAYA,exe:'saya.exe'}),
  originalText:{kind:'patch',drawLine:text=>text.trim()===want?want:null,drawHistory:text=>text.trim()===want?want:null},
  resolveSource(){},originalTextFor(){},emit(){},notify(){},charRects(){},
  emitSource:text=>shown.push(text),glyphExtra:m=>{if(m.state==='placed'){shown.push(m.text);placed.push(m);}}},line);
 return {shown,placed};
};
for(const [name,acp,report] of [['936',936,true],['936, recorded before the hook reported the code page',936,false],['932',932,true]])
 test('every recorded line reaches the reader with its half-width characters: '+name,()=>{
  const rows=recorded[acp].filter(r=>r.text);
  assert.equal(rows.length,acp===936?130:13);
  const lost=rows.filter(r=>replay(report?r.line.replace(' raw=',` acp=${acp} raw=`):r.line,r.text).shown[0]!==r.text);
  assert.deepEqual(lost.map(r=>r.text),[],lost.length+' of '+rows.length+' lines lost');
 });

test('a line that ends in two half-width kana on one position keeps the cell width of the game',()=>{
 // あｾｾ in 936 on the backlog page: two positions 24 px apart, the last one covers both kana
 const {placed}=replay('ToMe_DRAWRUN engine=nitroplus run=1 site=347c0 role=log win=1 n=2 x0=0 y0=12 x1=24 y1=12 hid=1 acp=936 raw=82a0bebe','あｾｾ');
 assert.deepEqual(placed[0].rects.map(r=>[r[0],r[2]]),[[37,24],[61,12],[73,12]]);
});

/* 2026-12-23, live on 沙耶の唄（沙耶之歌）: 文字显示 switched to the other way and back left the reader blank for good while the
   game's own text stayed hidden. The next line met the places of the line before it, was judged a broken copy of the game's, and
   no page after it took that back. */
test('the reader shows its line again after 文字显示 is switched away and back',{timeout:60000},async t=>{
 let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
 if(!chromium)return t.skip('no playwright-core');
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 await page.setContent('<body class="megulit-gal-bound"><div class="sentence-window"></div></body>');
 await page.evaluate(profile=>{
  window.MeguLitProfile={get:(k,d)=>k.split('.').reduce((o,p)=>o?.[p],profile)??d};
  window.__megulitChinese={galStatus(){},galLayoutInfo:()=>({clientX:236,clientY:135,clientWidth:800,clientHeight:600,workBottom:900})};
 },JSON.parse(JSON.stringify(Profiles.profileFor({exeSha256:SAYA,exe:'saya.exe'}))));
 for(const f of ['island-page.js','hook-reader.js','text-place.js'])await page.addScriptTag({path:path.join(root,'web','reader','modules',f)});
 const seen=await page.evaluate(async()=>{
  const b=window.__megulitChinese,wait=()=>new Promise(r=>setTimeout(r,300)),out={};
  const boxes=(text,y)=>[...text].map((_,i)=>[68+i*24,y,24,24]);
  const read=(text,seq)=>b.galStatus({hookActive:true,hookSource:text,hookSourceEngine:'nitroplus',hookSourceLine:seq,hookSequence:seq});
  const show=lines=>b.textPlacePage({awake:true,armed:true,client:[800,600],lines:lines.map((text,i)=>({id:'nitro:'+text,text,rects:boxes(text,60+i*32)}))});
  const visible=()=>{const w=document.querySelector('.megulit-hook-reader');return !!w&&getComputedStyle(w).visibility==='visible'&&w.querySelectorAll('.sentence-text:not(.megulit-old-line) .char-token').length>0;};
  const first='窓の外は雨だった。',second='誰かが廊下を歩いてくる。',third='足音は扉の前で止まった。';
  b.textPlaceMode({on:true,game:'1'});read(first,1);show([first]);await wait();out.before=visible();
  b.textPlaceMode({on:false,game:'1'});b.textPlacePage(null);await wait();
  read(second,2);b.textPlaceMode({on:true,game:'1'});b.textPlace({text:first,client:[800,600],rects:boxes(first,60)});await wait();
  out.judged=document.body.classList.contains('megulit-place-garbled');
  show([first,second]);await wait();out.after=visible();
  read(third,3);show([first,second,third]);await wait();out.next=visible();
  return out;
 });
 assert.deepEqual(seen,{before:true,judged:true,after:true,next:true});
});
