// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 the in-place display of KiriKiri and NScripter games nobody calibrated (TRUE REMEMBRANCE live) brought behaviour that every
   other game would have taken too. Each piece now has a profile key that only the engine files' `uncalibrated` layer turns on
   (core/profiles/defaults.cjs): off, the game runs as on main; on, it gets the new behaviour. One test per key, off and on. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const Profiles=require('../core/profiles/index.cjs'),{seededFor}=require('./helpers/kirikiri-seeded.cjs');
const {OverlayPlacement}=require('../core/overlay-placement.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const on=(...keys)=>{const o={};for(const k of keys){const [a,b]=k.split('.');(o[a]||(o[a]={}))[b]=true;}return o;};
const profileWith=(...keys)=>Profiles.apply(Profiles.profileFor({}),on(...keys),'test');

const LAYOUT=['siglus','bgi','majiro','mages'];/* the engine's own text layout hides the dialogue and says where it goes */
test('the keys are on for a game of these engines nobody calibrated, off for a seeded one and every other engine',()=>{
 const kiri=['page.rowContinues','page.engineRowsFit','page.pageVerdict','source.labelRecheck','source.joinWraps','hide.awayWithoutLine','hide.engineResync','draw.placedRubyFit','draw.krkrAnyPackage','draw.krkrStdcall','draw.krkrStrings','draw.krkrNameLayers','draw.ownFill','page.scriptWindow','hide.engineOpenLine'];
 const nscr=['page.rowContinues','source.labelRecheck','source.joinWraps','hide.awayWithoutLine','draw.placedRubyFit'];
 for(const k of kiri){assert.equal(Profiles.get(Profiles.profileFor({engine:'kirikiri'}),k,null),true,k);assert.equal(Profiles.get(seededFor('kirikiri'),k,null),false,k);}
 for(const k of nscr){assert.equal(Profiles.get(Profiles.profileFor({engine:'nscripter'}),k,null),true,k);assert.equal(Profiles.get(seededFor('nscripter'),k,null),false,k);}
 for(const e of LAYOUT)for(const k of ['page.engineRows','page.reportClear','page.rowContinues','page.engineRowsFit','page.pageVerdict','source.labelRecheck','source.joinWraps','hide.awayWithoutLine','draw.placedRubyFit','draw.engineBody'])
  {assert.equal(Profiles.get(Profiles.profileFor({engine:e}),k,null),true,e+' '+k);assert.notEqual(Profiles.get(seededFor(e),k,null),true,e+' '+k);}
 const renpy=['page.engineRowsFit','page.pageVerdict','source.labelRecheck','source.joinWraps','source.engineLines','hide.awayWithoutLine','hide.engineResync','hide.engineOnly','draw.placedRubyFit','draw.inkIsText'];
 for(const k of renpy){assert.equal(Profiles.get(Profiles.profileFor({engine:'renpy'}),k,null),true,k);assert.equal(Profiles.get(seededFor('renpy'),k,null),false,k);}
 const unity=['page.engineRowsFit','page.pageVerdict','source.labelRecheck','source.joinWraps','source.engineLines','hide.awayWithoutLine','hide.engineResync','draw.unityLines','draw.placedRubyFit','draw.inkIsText'];
 for(const e of ['unity','utage','naninovel'])for(const k of unity){assert.equal(Profiles.get(Profiles.profileFor({engine:e}),k,null),true,e+' '+k);assert.equal(Profiles.get(seededFor(e),k,null),false,e+' '+k);}
 for(const k of ['page.engineRowsFit','page.pageVerdict','source.labelRecheck','source.joinWraps','source.engineLines','hide.awayWithoutLine','hide.engineResync','hide.engineOnly','draw.rgssLines','draw.placedRubyFit','draw.inkIsText']){assert.equal(Profiles.get(Profiles.profileFor({engine:'rgss'}),k,null),true,k);assert.equal(Profiles.get(seededFor('rgss'),k,null),false,k);}
 for(const k of ['source.labelRecheck','placement.engineBody','draw.artemisLayerHide','draw.placedRubyFit']){assert.equal(Profiles.get(Profiles.profileFor({engine:'artemis'}),k,null),true,k);assert.equal(Profiles.get(seededFor('artemis'),k,null),false,k);}
});

/* draw.inkIsText: black text on light paper, the reader's own text setting is light */
test('draw.inkIsText off takes near black for an outline (main); on, the engine\'s own text colour is painted; the player\'s colour stays first',t=>{
 const S=require('../web/reader/modules/game-style.js'),paint=(ink,settings={},color='#000000')=>{globalThis.MeguLitProfile={get:(k,d)=>k==='draw.inkIsText'?ink:d};
  const s={...S.defaults,...settings};return [S.linePaint(s,'俺は人間だ。',color)?.color??null,S.paintFor(s,false,color).color];};
 t.after(()=>delete globalThis.MeguLitProfile);
 assert.equal(paint(false)[0],null);assert.notEqual(paint(false)[1],'#000000');
 assert.deepEqual(paint(true),['#000000','#000000']);
 assert.equal(paint(true,{colorSource:'user'})[0],null);
 for(const ink of [false,true])assert.deepEqual(paint(ink,{},'#3c4a6a'),['#3c4a6a','#3c4a6a']);
});

/* Light.vn 2026-12-24: the engine side reads the colour of the text box itself; black text on a pale box came out white with an outline */
test('Light.vn without a calibration: the black text of the game stays black',t=>{
 const S=require('../web/reader/modules/game-style.js'),p={draw:{...require('../core/profiles/engines/lightvn.cjs').uncalibrated.draw}};
 globalThis.MeguLitProfile={get:(k,d)=>Profiles.get(p,k,d)};t.after(()=>delete globalThis.MeguLitProfile);
 assert.equal(S.linePaint({...S.defaults},'ん？　どしたの？','#000000')?.color,'#000000');
});

/* page.rowContinues (KAG [l]: a click wait inside a row, the next line goes on in the same row, right of it) */
function rowsRig(profile){
 const pages=[],P=Object.create(OverlayPlacement.prototype);
 Object.assign(P,{profile,client:[1280,720],why(){},page(m){pages.push(m.lines.map(l=>l.id));},rowsUnpage(){}});
 return {P,pages};
}
const glyphs=(x,y,n)=>Array.from({length:n},(_,i)=>[x+i*28,y,28,28]);
test('page.rowContinues off: a line that goes on in the last row of the page starts a new page (main)',()=>{
 const {P,pages}=rowsRig(profileWith('page.engineRows'));
 P.rows({id:'krkr:1',text:'いつも三時。',rects:glyphs(100,500,6)});P.rows({id:'krkr:2',text:'街には',rects:glyphs(100+6*28,500,3)});
 assert.deepEqual(pages.at(-1),['krkr:2'],'the page holds only the new line: the first line is no longer drawn');
});
test('page.rowContinues on: the line that goes on in the same row stays on the page with the one before it',()=>{
 const {P,pages}=rowsRig(profileWith('page.engineRows','page.rowContinues'));
 P.rows({id:'krkr:1',text:'いつも三時。',rects:glyphs(100,500,6)});P.rows({id:'krkr:2',text:'街には',rects:glyphs(100+6*28,500,3)});
 assert.deepEqual(pages.at(-1),['krkr:1','krkr:2']);
 P.rows({id:'krkr:3',text:'朝。',rects:glyphs(100,500,2)});
 assert.deepEqual(pages.at(-1),['krkr:3'],'a line back at the start of the row is a new page either way');
});

/* hide.engineResync, source.labelRecheck, draw.krkrAnyPackage, draw.krkrStdcall reach the bridge only when on */
test('the bridge is told the new switches only when the profile turns them on',t=>{
 const hook=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},()=>{},()=>{},()=>0);hook.trace=()=>{};t.after(()=>hook.stop());
 const keys={'hide.engineResync':'engineResync','source.labelRecheck':'labelRecheck','draw.krkrAnyPackage':'krkrAnyPackage','draw.krkrStdcall':'krkrStdcall','page.scriptWindow':'scriptWindow','hide.engineOpenLine':'engineOpenLine'};
 for(const profile of [Profiles.profileFor({}),seededFor('kirikiri'),seededFor('renpy'),seededFor('unity')]){
  hook.profile=profile;const sent=hook.bridgeProfile();for(const f of Object.values(keys))assert.ok(!(f in sent),profile.engine+' '+f);
 }
 hook.profile=Profiles.profileFor({engine:'kirikiri'});const sent=hook.bridgeProfile();for(const f of Object.values(keys))assert.equal(sent[f],true,f);
});

/* the bridge and the engine DLL keep main's way unless asked (native/HookBridge.cs, native/krkrtext/KrkrText.cpp; their own self-tests
   run the switches: --self-test ProfileSelfTest, native/krkrtext/selftest/run.cmd --stdcall-off / --stdcall-handover) */
test('the native side: every new path stands behind its switch',()=>{
 const hb=read('native/HookBridge.cs'),dll=read('native/krkrtext/KrkrText.cpp');
 assert.match(hb,/!String\.IsNullOrWhiteSpace\(s\)&&!\(ProfileLabelRecheck&&UnshownLabel\(s\)\)/,'stream history: labels only with source.labelRecheck');
 assert.match(hb,/if\(ProfileLabelRecheck&&!wasSelected&&\(!chosenHere\|\|WithoutJapanese\(text\)\)&&/,'a stream chosen on its own text: only with source.labelRecheck');
 assert.match(hb,/if\(!ProfileEngineResync\)try\{if\(want\)hide\.Set\(\);else hide\.Reset\(\);\}catch\{\}/,'main: the event follows the wanted state when it changes');
 assert.match(hb,/if\(ProfileEngineResync\)EngineHideKeep\(hide,want\);/,'hide.engineResync: at every sample');
 assert.match(hb,/if\(exe==""\|\|!KrkrPackage\(exe\)\)\{Diagnostic\("krkr positions skipped: no KiriKiri package at /,'draw.krkrAnyPackage: any package');
 assert.match(hb,/if\(!ProfileKrkrAnyPackage&&Directory\.GetFiles\(Path\.GetDirectoryName\(exe\),"\*\.xp3"\)\.Length==0\)/,'main: .xp3 next to the program');
 assert.match(hb,/static void KrkrStdEvent\(string bit\)\{if\(!ProfileKrkrStdcall\|\|bit!="32"/,'draw.krkrStdcall: the event exists only when asked');
 assert.match(dll,/if \(!exporter && why == OtherInterface && HandOverWanted\(\) && HandOver\(\)\) return 0;/);
 assert.match(dll,/L"Local\\\\MeguLitKrkrStd-%lu"/);
 assert.match(dll,/"stdcall engine interface \(KiriKiri 2 before 2\.25\) is not supported"/,'main\'s status when nobody asks');
 assert.match(read('native/krkrtext/selftest/run.cmd'),/--stdcall-off/);
});

/* the reader page in headless Edge (kept off the screen) */
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const launch=()=>chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});

/* page.engineRowsFit and page.pageVerdict: a KiriKiri page of four sentences filling the box down to the strip of the game's buttons
   (client 804x604 at 236,235: its bottom is 839 on the screen) */
async function fullPage(browser,keys){
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 await page.setContent('<body class="megulit-gal-bound megulit-ui-translation"><div class="sentence-window"></div></body>');
 await page.evaluate(keys=>{window.MeguLitProfile={get:(k,d)=>k==='page.engineRows'||keys.includes(k)?true:d};
  window.__megulitChinese={galStatus(){},galPreferences:()=>({translationAutoPlace:true}),galLayoutInfo:()=>({clientX:236,clientY:235,clientWidth:804,clientHeight:604,workBottom:900})};},keys);
 for(const f of ['island-page.js','hook-reader.js','text-place.js'])await page.addScriptTag({path:path.join(root,'web','reader','modules',f)});
 const out=await page.evaluate(()=>{const b=window.__megulitChinese;
  const rows=['いつも三時。街には誰もいない。白い息が空へのぼっていく。','駅から数えて九つ目の角を曲がると、その先は急な坂道になっていた。','マニュアルの通りに自己紹介をしたあとで、少女の名前を尋ねる。','それが、ぼくの最初の仕事だった。'];
  const current=rows[3];
  b.textPlaceMode({on:true,game:'1'});b.galStatus({hookActive:true,hookSource:current,hookSourceEngine:'krkr',hookSourceLine:9,hookSequence:5});
  const row=document.createElement('div');row.className='megulit-cn-row';row.textContent='那就是我的第一份工作。翻译要长一点才能看出来位置的变化，所以多写几个字。';document.querySelector('.megulit-hook-reader').append(row);
  /* the line model had judged the last line a broken copy of the game's (Alt+H off, a line, Alt+H on) */
  document.body.classList.add('megulit-place-garbled');
  const line=(id,text,y)=>({id,text,rects:[...text].map((_,i)=>[60+(i%30)*22,y+Math.floor(i/30)*30,22,24])});
  b.textPlacePage({awake:true,armed:true,engineRows:true,client:[804,604],lines:rows.map((t,i)=>line('krkr:'+i,t,430+i*36))});
  return new Promise(r=>setTimeout(()=>{const cn=row.getBoundingClientRect(),jp=[...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token')].map(e=>e.getBoundingClientRect());
   r({cnLeft:cn.left,jpEnd:Math.max(...jp.map(r=>r.right)),cnTop:cn.top,cnBottom:cn.bottom,jpTop:Math.min(...jp.map(r=>r.top)),jpBottom:Math.max(...jp.map(r=>r.bottom)),garbled:document.body.classList.contains('megulit-place-garbled'),
    old:[...document.querySelectorAll('.megulit-old-line')].map(o=>{const t=[...o.querySelectorAll('.char-token')].map(e=>e.getBoundingClientRect());return [Math.min(...t.map(r=>r.top)),Math.max(...t.map(r=>r.bottom))];})});},800));});
 await page.close();return out;
}
test('page.engineRowsFit and page.pageVerdict on a full KiriKiri page, off (main) and on',{skip:!chromium,timeout:60000},async()=>{
 const browser=await launch();
 try{
  const off=await fullPage(browser,[]),seen=JSON.stringify(off);
  /* 2026-12-23: on main it went above its line, over an earlier sentence of the page; now it takes the rest of the line's own row */
  const beside=m=>m.cnLeft>=m.jpEnd&&(m.cnTop+m.cnBottom)/2>m.jpTop&&(m.cnTop+m.cnBottom)/2<m.jpBottom&&m.cnBottom<=839+1;
  assert.ok(beside(off),'off: right of its line, never above it '+seen);
  assert.equal(off.garbled,true,'off: the broken-copy verdict stays '+seen);
  const fit=await fullPage(browser,['page.engineRowsFit']),fseen=JSON.stringify(fit);
  assert.ok(beside(fit),'on: the same place, clear of every earlier sentence '+fseen);
  assert.equal(fit.garbled,true,'page.pageVerdict is a key of its own '+fseen);
  const verdict=await fullPage(browser,['page.pageVerdict']);
  assert.equal(verdict.garbled,false,'page.pageVerdict on: a page with places of its own ends the verdict');
 }finally{await browser.close();}
});

/* draw.placedRubyFit: 20 px text on 28 px rows, the readings of the second row and the row above it */
async function rubyOn(browser,fit,[cw,ch,em,step]=[20,20,20,28],{prev='いつも三時の鐘が鳴る街。',cur='少女の名前を尋ねる。',name=null,ownRows=false}={}){
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
 await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
  switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
 await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
 const out=await page.evaluate(async([fit,cw,ch,em,step,prev,cur,name,ownRows])=>{const b=window.__megulitChinese,send=window.readerEvent;
  const ruby=[['少女','しょうじょ'],['名前','なまえ'],['尋','たず']],kata=s=>s.replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+0x60));
  b.localTokenize=async text=>{const out=[];for(let i=0;i<text.length;){const hit=ruby.find(([w])=>text.startsWith(w,i));if(hit){out.push({surface:hit[0],reading:kata(hit[1]),pos:'名詞',source:'SudachiDict Full'});i+=hit[0].length;continue;}const c=text[i++];out.push({surface:c,reading:/[ぁ-ヿ]/.test(c)?kata(c):'',pos:'助詞',source:'SudachiDict Full'});}return out;};
  window.__megulitMode.set('translation');send({bound:true});
  send({gameProfile:{engine:'kirikiri',gameKey:'x',page:{engineRows:true},draw:{placedRubyFit:fit}}});
  b.galLayout({clientX:0,clientY:0,clientWidth:1280,clientHeight:720,readerX:282,readerY:536,readerWidth:998,readerHeight:194});
  b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
  b.applyGalPreferences({furigana:true,japaneseSize:em,rubyScale:em===20?.5:.55,typewriterSpeed:0},{persist:false});
  b.textPlaceMode({on:true,game:'1'});
  send({hookActive:true,hookSource:cur,hookSequence:2,hookSourceOrigin:'live',hookSourceEngine:'krkr',hookSourceLine:2});
  const line=(id,text,y)=>({id,text,rects:[...text].map((_,i)=>[100+i*cw,y,cw,ch]),...(ch>em&&{emBox:em/ch})});
  await new Promise(r=>setTimeout(r,300));
  b.textPlacePage({awake:true,armed:true,engineRows:true,ownRows,client:[1280,720],lines:[...(prev?[line('krkr:1',prev,500)]:[]),line('krkr:2',cur,500+step)]});
  if(name)b.textPlaceExtra({client:[1280,720],items:[{id:'910001',kind:'n',text:'鈴',game:true,rects:[name]}]});
  await new Promise(r=>setTimeout(r,1200));
  const s=document.querySelector('.megulit-hook-reader .sentence-text:not(.megulit-old-line)');
  return {placed:document.body.classList.contains('megulit-placed'),bases:[...s.querySelectorAll('.megulit-ruby-base')].map(n=>({w:n.textContent,size:parseFloat(getComputedStyle(n,'::before').fontSize),high:parseFloat(getComputedStyle(n,'::before').fontSize)*(new DOMMatrix(getComputedStyle(n,'::before').transform)).d,top:n.getBoundingClientRect().top+parseFloat(getComputedStyle(n,'::before').top)}))};},[fit,cw,ch,em,step,prev,cur,name,ownRows]);
 await page.close();return out;
}
test('readings fit between the rows; without draw.placedRubyFit only one that would stand in the row above gives way',{skip:!chromium,timeout:60000},async()=>{
 const browser=await launch();
 try{
  const off=await rubyOn(browser,false),on=await rubyOn(browser,true);
  assert.ok(off.placed&&on.placed,JSON.stringify({off,on}));assert.equal(off.bases.length,3);assert.equal(on.bases.length,3);
  /* the row above ends at 520, the line's glyphs start at 528 */
  for(const r of off.bases)assert.ok(r.top>=519&&r.size>=8,'off: not printed over the row above '+JSON.stringify(r));
  const roomy=await rubyOn(browser,false,[20,20,20,60]);assert.equal(roomy.bases.length,3);for(const r of roomy.bases)assert.ok(r.size===10&&r.high===10,'off: with room the player\'s size '+JSON.stringify(r));
  for(const r of on.bases){assert.ok(r.high<10&&r.high>=5&&r.size>=8,'on: less high, not small '+JSON.stringify(r));assert.ok(r.top>=519,'on: between the rows '+JSON.stringify(r));}
  /* a page whose rows the GPU layer tells (hide.gpuPageAdds) does so in any game */
  const told=await rubyOn(browser,false,undefined,{ownRows:true});assert.equal(told.bases.length,3);
  /* its letters stand in the middle of their boxes, a pixel higher in this font: so much less room over them */
  for(const [i,r] of told.bases.entries()){assert.equal(r.size,on.bases[i].size);assert.ok(r.high>=7&&r.high<10&&r.top>=519&&Math.abs(r.top-on.bases[i].top)<=1.5,'told: between the rows as well '+JSON.stringify(r));}
  /* 22 px text in boxes of 35 px, one under the other: the row above ends at 528.5, the line's characters start at 541.5 */
  const close=await rubyOn(browser,true,[22,35,22,35]);assert.equal(close.bases.length,3);
  for(const r of close.bases){const above=r.top-r.high-528.5,below=541.5-r.top;assert.ok(above>=1.5&&above>below&&below>=-1.5,'free under the row above, beside its own characters '+JSON.stringify(r));}
 }finally{await browser.close();}
});

/* 2026-12-25 (cloud runs, Artemis, Softpal and Majiro): the engine side told the line and nothing about the speaker's name, which the game draws
   right over the line, half a character above it; the readings of the first row were printed across the name */
test('the readings of a spoken line keep off the name the game draws above it; narration has them where they were',{skip:!chromium,timeout:90000},async()=>{
 const browser=await launch(),at=r=>r.bases.map(b=>Math.round((528-(b.top-b.high))*10)/10),box=[20,20,20,28];
 try{
  const told=await rubyOn(browser,true,box,{prev:null}),said=await rubyOn(browser,true,box,{prev:null,cur:'「少女の名前を尋ねる」'});
  for(const r of [told,said])assert.equal(r.bases.length,3,JSON.stringify(r));
  for(const up of at(told))assert.ok(up>12,'narration: the rest over its characters '+at(told));
  for(const [i,up] of at(said).entries())assert.ok(up<=10.5&&said.bases[i].size===10&&said.bases[i].high>=8,'a spoken line: within half a character '+JSON.stringify(said));
  /* a name whose place is known, lower than that */
  const known=await rubyOn(browser,true,box,{prev:null,cur:'「少女の名前を尋ねる」',name:[100,500,20,21]});
  for(const up of at(known))assert.ok(up<=7.5,'under the name that ends at 521 '+at(known));
  const high=await rubyOn(browser,true,box,{prev:null,cur:'「少女の名前を尋ねる」',name:[100,470,20,20]});
  assert.deepEqual(at(high),at(told),'a name well above leaves the readings their room');
 }finally{await browser.close();}
});
