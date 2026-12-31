// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-18 cover mode (owner: when the game goes into a CG, or the player hides its dialogue box, does our frame stay on the
   picture? 像游戏原框 shows a picture of the empty box taken earlier, so it would draw a box the game no longer shows).
   Replayed on Fate/stay night (KiriKiri, not adapted, a page game) in a hidden test desktop: its right-click menu over the page,
   the page going for a CG with no text window, and its menu over a CG line. The bridge's scene probe watches a fixed strip at the
   bottom of the picture and the reader drops what it says on a page game and, for a CG, with the immersion switch off, so the frame
   and its line stayed. What a player sees now:
    - the line's text under the frame gone from the game's picture (a CG, the game's menu, its text window hidden) takes the frame
      and the line away, with the immersion switch on or off, in every dialogue detection mode, on a page game too;
    - the same text back brings them back, and so does a new line;
    - a line typed out character by character, a flash, dimmed or blinking text, a shaking screen and a scene changing behind a
      see-through box hide nothing;
    - while MeguLit's menu is open the inference is refused, and an engine that reports its own text window decides instead;
    - each of the three looks goes with the line and comes back with it.
   The bridge's check (native/TextPresence.cs CoverTextWatch, ported from GameSentenceMiner's presence check) is compiled with a small
   driver (helpers/CoverTextReplay.cs) on synthetic pictures with a stand-in detector; MEGULIT_COVER_FRAMES=<folder> replays the real
   Fate/stay night pictures (client px) with the text detection model too. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {Immersion}=require('../core/immersion.cjs');
const {Reader}=require('../services/reader.cjs');
const ROOT=path.join(__dirname,'..');

const JP='それは、稲妻のような切っ先だった。',NEXT='「──問おう。貴方が、私のマスターか」';
/* the reader service as it runs in the app: bridge messages go through Reader.event, the 100 ms tick runs the immersion */
function host(config){
 let now=100000;const shown=[];
 const immersion=new Immersion(m=>{if(typeof m.dialogVisible==='boolean')shown.push({at:now,visible:m.dialogVisible,reason:m.reason||''});},()=>now);
 immersion.configure(config);immersion.bind('game|1|1');
 const gal={preferences:{},state:{bound:true,coverEnabled:true},hooks:{advance(){},flowPage:config.page===true},send(){}};
 immersion.flowGame=()=>gal.hooks.flowPage===true;
 const reader=Object.assign(Object.create(Reader.prototype),{immersion,gal,root:path.join(__dirname,'no-such-root'),runtime:{config:()=>config,libraryOnly:()=>false,services:()=>({gameEvent:async()=>{}}),emit(){}}});
 const h={immersion,shown,
  advance(ms){const end=now+ms;while(now<end){now=Math.min(end,now+100);immersion.tick();}},
  bridge:m=>reader.event(m),message:m=>reader.message(m),
  line(text){immersion.source(text,config.page?'nvl':'krkr');h.advance(800);},
  get visible(){return immersion.visible;}};
 return h;
}
const gone={type:'dialogCover',visible:false,reason:'dialogue text gone: 0%, 9 other rows',ms:3.4,detectMs:138};
const back={type:'dialogCover',visible:true,reason:'dialogue text back: 100%',ms:3.9,detectMs:0};

for(const [name,config] of [['immersion off',{immersion:false}],['immersion on, hook',{immersion:true,dialogDetection:'hook'}],
 ['immersion on, wait marker',{immersion:true,dialogDetection:'marker'}],['immersion on, visual',{immersion:true,dialogDetection:'visual'}],
 ['a page game (Fate/stay night)',{immersion:true,dialogDetection:'marker',page:true}]])
 test('cover mode, '+name+': the box gone takes the line and frame away, the box back or a new line brings them back',()=>{
  const h=host(config);
  h.line(JP);assert.equal(h.visible,true,'the line is up');
  h.bridge(gone);h.advance(200);
  assert.equal(h.visible,false,'the game\'s box went (CG, its menu): the reader and its frame go too');
  assert.match(h.shown.at(-1).reason,/^cover /,'and the reader log says why');
  h.bridge(back);h.advance(200);
  assert.equal(h.visible,true,'the box back as it was: the line is back');
  h.bridge(gone);h.advance(200);assert.equal(h.visible,false);
  h.line(NEXT);
  assert.equal(h.visible,true,'a new line shows again');
 });

test('cover mode: the inference is refused while MeguLit\'s menu is open, and an engine that reports its text window decides',async()=>{
 const h=host({immersion:true,dialogDetection:'marker'});
 h.line(JP);
 await h.message({type:'galMenu',open:true});
 h.bridge(gone);h.advance(200);
 assert.equal(h.visible,true,'opening Alt+T changes the picture the bridge reads: no hide from it');
 await h.message({type:'galMenu',open:false});h.bridge({type:'readerContext',active:true});h.advance(2000);
 assert.equal(h.visible,true,'and none after it closes');
 h.bridge(gone);h.advance(200);assert.equal(h.visible,false);
 await h.message({type:'galMenu',open:true});h.bridge(back);h.advance(200);
 await h.message({type:'galMenu',open:false});h.bridge({type:'readerContext',active:true});h.advance(2000);
 assert.equal(h.visible,true,'a box back while the menu was open is kept for when it closes');

 const e=host({immersion:true,dialogDetection:'hook'});
 e.line(JP);e.immersion.engine(true,'artemis');
 e.bridge(gone);e.advance(200);
 assert.equal(e.visible,true,'the engine says its text window is up: it wins');
});

const csc=path.join(process.env.SystemRoot||'','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
function replay(t){
 const work=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'cover-text-'));
 t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
 const fw=path.dirname(csc),meta=path.join(process.env.SystemRoot,'System32','WinMetadata');
 const refs=['System.dll','System.Core.dll','System.Drawing.dll',
  ...['System.Runtime.dll','System.Runtime.WindowsRuntime.dll','System.Runtime.InteropServices.WindowsRuntime.dll'].map(f=>path.join(fw,f)).filter(fs.existsSync),
  ...fs.readdirSync(meta).filter(f=>f.endsWith('.winmd')).map(f=>path.join(meta,f))];
 const exe=path.join(work,'replay.exe');
 execFileSync(csc,['/nologo','/optimize+','/langversion:5','/codepage:65001','/platform:x64','/out:'+exe,...refs.map(f=>'/reference:'+f),
  ...['native/TextPresence.cs','native/TextDetect.cs','native/CaptureSchedule.cs','validation/helpers/CoverTextReplay.cs'].map(f=>path.join(ROOT,f))],{windowsHide:true,timeout:240000});
 return exe;
}
const decisions=out=>Object.fromEntries(out.trim().split(/\r?\n/).filter(l=>/^[a-z0-9-]+ /.test(l)&&!l.startsWith('TIMING')).map(l=>{const i=l.indexOf(' ');return [l.slice(0,i),l.slice(i+1)];}));
test('the bridge: the line\'s text under the frame followed on the game\'s picture, hidden once it is gone, back when it is back',
 {skip:!fs.existsSync(csc)&&'requires the Windows .NET Framework compiler',timeout:300000},t=>{
  for(const f of ['native/Build-GalWindowBridge.ps1','native/native-builds.json','tools/build-reader-bridge.ps1'])assert.match(fs.readFileSync(path.join(ROOT,f),'utf8'),/TextPresence\.cs/,f+' builds the text check into the bridge');
  const bridge=fs.readFileSync(path.join(ROOT,'native','GalWindowBridge.cs'),'utf8');
  assert.match(bridge,/CoverText\.Step\([^;]*\);\s*if\(shown\.HasValue\)Emit\(new\{type="dialogCover"/,'the bridge tells the reader what the check decided');
  const out=decisions(execFileSync(replay(t),[],{windowsHide:true,encoding:'utf8',timeout:60000}));
  /* a decision per check (250 ms apart, the first 600 ms after the line): - none, hide, show, . not checked */
  assert.equal(out['hide-window'],'- - - hide - show -','the text window hidden: two misses and no text there, hidden; back with the text');
  assert.equal(out.cg,'- - - hide - - - -','into a CG without a dialogue box: hidden; the next line starts over');
  assert.equal(out.menu,'- - hide - show','the game\'s menu over the page (its items elsewhere): hidden, back when it closes');
  /* 2026-12-23: with a line in a wide box any page of text has a row in its place, and the frame stayed over the save page */
  for(const at of 'abcde')assert.equal(out['save-page-'+at],'- - - hide - show','the game\'s save page over the box ('+at+'): the frame goes, and is back when the page closes');
  /* #2702 review: rows the text check has to take for the line's own, and rows it must not */
  for(const [name,own] of [['up-16',true],['up-19',true],['down-19-aside',true],['column-first-character',true],['dash-first',true],['typed-on',true],['another-row',false],['a-page-row',false]])
   assert.equal(out['row-'+name],own?'same':'other',name);
  assert.equal(out['shake-far'],'- - - - - - - -','the screen shaking by more than half a row: nothing hides');
  assert.equal(out['box-emptied'],'- - - hide -','the box left without its text: hidden');
  assert.equal(out.off,'- - hide show','cover mode off while away: the line comes back');
  assert.equal(out['next-line'],'- - hide - - -','a new line while away: the watch starts over');
  assert.equal(out['no-detector'],'- - - - -','a detector that cannot answer decides nothing');
  assert.equal(out['no-text'],'- - - . . .','nothing to follow: given up after three tries');
  assert.equal(out['seen-rows'],'- - - hide','the rows the cover read found are followed');
  assert.equal(out['part-capture'],'- - - - - hide - show','the scene probe\'s whole pictures and the bridge\'s captures of the frame\'s part compare alike');
  /* no false hides */
  assert.equal(out.typewriter,'- - - - - - - - - - -','a line typed out character by character, then a second row');
  assert.equal(out.flash,'- - - - -','one white flash between checks');
  assert.equal(out.dimmed,'- - - - - -','text dimmed or blinking in place');
  assert.equal(out.shake,'- - - - - - - -','the screen shaking a few pixels');
  assert.equal(out.scenery,'- - - - - - -','the scene changing behind a see-through box that keeps its text');
  /* 2026-12-18 live test (euphoria, right click hide): in place the frame is a picture of the line's box; it stayed on the empty
     scene about 0.4 s as a black bar. In place one miss asks the detector, every 120 ms */
  assert.equal(out['quick-hide-window'],'- - hide - show -','in place: hidden on the first check without the box, back with it');
  assert.equal(out['quick-typewriter'],'- - - - - - - - - - - -','in place too, a line typed out hides nothing');
  /* a white flash over the whole picture takes the game's box too: in place the frame (a picture of that box) goes with it and comes
     back on the next check, where out of place the flash between two checks is not seen */
  assert.equal(out['quick-flash'],'- - hide show -','in place, a white flash over the box: the frame goes with the box and is back the next check');
  /* the same live test: the scene probe saw the box hidden and paused the captures (mode 3), the text check with them, so the
     line and its frame came back only with the next line */
  const paused=decisions(execFileSync(replay(t),['--paused'],{windowsHide:true,encoding:'utf8',timeout:60000}));
  assert.deepEqual(paused,{running:'True True','box-hidden':'True False',paused:'True False',skip:'False False'},
   'the text check runs while the box is hidden (it is what sees the text come back), never while skipping');
 });

test('cover mode: the player hides the box (right click), the scene probe says so too, and the same text back brings the line back',()=>{
 for(const config of [{immersion:false},{immersion:true,dialogDetection:'marker'}]){
  const h=host(config);
  h.line(JP);
  h.bridge(gone);h.advance(200);
  /* the scene probe's strip sees the box go a moment later (live: 0.44 s after the text check) */
  h.bridge({type:'dialogScene',visible:false,box:true,reason:'text window hidden'});h.advance(200);
  assert.equal(h.visible,false);
  /* no capture runs while the box is hidden, so the probe never reports it back: the text check's word is the one */
  h.bridge(back);h.advance(200);
  assert.equal(h.visible,true,JSON.stringify(config)+': the line and its frame come back with the box, not with the next line');
 }
 /* and the bridge's captures the scene probe's hide paused run again (core/gal-native.cjs visualEvent -> CaptureSchedule.Activity) */
 const {GalNative}=require('../core/gal-native.cjs');
 const sent=[],gal={hooks:{},send:m=>sent.push(m),artScan(){}},bridge=m=>GalNative.prototype.visualEvent.call(gal,m);
 bridge({type:'dialogScene',visible:false,box:true,reason:'text window hidden'});
 assert.deepEqual(sent.filter(m=>m.type==='visualActivity').at(-1),{type:'visualActivity',paused:true,skip:false,hiddenBox:true});
 bridge(back);
 assert.deepEqual(sent.filter(m=>m.type==='visualActivity').at(-1),{type:'visualActivity',paused:false,skip:false},'the text back ends the pause');
});

const frames=process.env.MEGULIT_COVER_FRAMES,model=process.env.MEGULIT_TEXT_DETECT_MODEL||path.join(ROOT,'native','text-detect','ch_PP-OCRv4_det_infer.onnx');
test('the bridge on real Fate/stay night pictures with the text detection model (local recording)',
 {skip:!(frames&&fs.existsSync(frames)&&fs.existsSync(csc))?'set MEGULIT_COVER_FRAMES to the recorded client pictures':!fs.existsSync(model)&&'no model at '+model,timeout:300000},t=>{
 const exe=replay(t),run=(...files)=>execFileSync(exe,['--files','27,52,748,487',model,...files.map(f=>f.startsWith('@')?f:path.join(frames,f))],{windowsHide:true,encoding:'utf8',timeout:120000})
  .split(/\r?\n/).filter(l=>l.startsWith('{')).map(l=>JSON.parse(l)).map(r=>(t.diagnostic(JSON.stringify(r)),r.decision)).join(' ');
 assert.equal(run('fsn-1-text.png','fsn-1-text.png','fsn-2-rclick.png','fsn-2-rclick.png','fsn-2-rclick.png','fsn-3-back.png'),'- - - hide - show','its menu over the page');
 assert.equal(run('adv-8-b.png','adv-8-b.png','adv-9-b.png','adv-10.png','adv-10.png','adv-10.png','@line','adv-11.png','adv-11.png'),'- - - hide - - - -','the page goes for a CG');
 assert.equal(run('fsn-4-cgtext.png','fsn-4-cgtext.png','fsn-5-cgmenu.png','fsn-5-cgmenu.png','fsn-5-cgmenu.png','fsn-6-cgback.png'),'- - - hide - show','its menu over a CG line');
 assert.equal(run('adv-4.png','adv-4.png','adv-4-b.png','@line','adv-5.png','adv-5-b.png','adv-5-b.png'),'- - - - - -','lines added to the page');
 assert.equal(run('adv-2-b.png','adv-2-b.png','@line','adv-3.png','adv-3-b.png','@line','adv-4.png','adv-4.png'),'- - - - - -','the next page');
});

/* the reader page: the frame of each look goes with the line and comes back with it */
const {offered}=require('./helpers/floating-box.cjs');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {launch,findBrowser}=require('../services/cardinal/cdp.cjs');
const {startWeb}=require('./library-views-perf.cjs');
test('cover mode: every look of the frame goes with the line when the box is gone and comes back with it',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const web=await startWeb({call(){}});t.after(()=>new Promise(resolve=>web.close(resolve)));
 const browser=await launch({viewport:{width:1280,height:720}});t.after(()=>browser.close());
 const {page}=browser;
 await offered(page);
 await page.addInitScript(()=>{const calls=[];window.__TAURI_INTERNALS__={transformCallback:f=>calls.push(f),invoke:async(cmd,args)=>{const r=args?.request||{};
  if(cmd==='plugin:event|listen'&&args?.event==='reader-event')window.__readerEvent=m=>calls[args.handler-1]({payload:m});
  if(cmd==='service'&&r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
  if(cmd==='service'&&r.action==='reader_bootstrap')return {engines:[],native:{}};return {replies:[]};}};});
 await openAppPage(page,'reader','http://127.0.0.1:'+web.address().port+'/reader/index.html');
 await page.waitForFunction(()=>typeof window.__readerEvent==='function');
 await page.evaluate(jp=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');window.__megulitReaderIntervals.setBound(true);
  const send=window.__megulitTranslateRequest;window.__asks=[];window.__megulitTranslateRequest=m=>{try{const o=JSON.parse(m);if(o.type==='galCoverPlate')window.__asks.push(o);}catch{}return send?.(m);};
  b.galLayout({readerX:51,readerY:504,readerWidth:1178,readerHeight:194,clientX:0,clientY:0,clientWidth:1280,clientHeight:720});
  b.galStatus({bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation'});
  b.applyGalPreferences({japaneseSize:30,translationSize:22,sizeSource:'user',autoScale:false,furigana:false,typewriter:false,display:'bilingual',x:4,y:70,width:92,height:27,coverFrame:true},{persist:false});
  const data={gameKey:'test',placement:{coverFrameArea:{client:[1280,720],x:228,y:540,w:796,h:130}}};
  window.MeguLitProfile=Object.freeze({data,get:(key,fallback)=>{let v=data;for(const k of String(key).split('.')){if(v==null||typeof v!=='object')return fallback;v=v[k];}return v===undefined||v===null?fallback:v;}});
  dispatchEvent(new CustomEvent('megulit-profile',{detail:data}));
  b.galStatus({hookActive:true,dialogVisible:true,hookSequence:5,hookSourceOrigin:'live',hookSource:jp});},JP);
 await page.waitForFunction(()=>document.querySelector('.megulit-hook-reader .char-token'));
 const settle=()=>page.evaluate(()=>new Promise(r=>setTimeout(()=>requestAnimationFrame(()=>requestAnimationFrame(r)),500)));
 const seen=()=>page.evaluate(()=>{const f=document.querySelector('.megulit-cover-frame'),cs=getComputedStyle(f),line=document.querySelector('.megulit-hook-reader .char-token');
  return {frame:!f.hidden&&cs.display!=='none'&&Number(cs.opacity)>.9,look:f.dataset.look,line:!!line&&line.checkVisibility({visibilityProperty:true,opacityProperty:true}),gone:document.body.classList.contains('megulit-dialog-hidden')};});
 /* the frame fades (cover-frame.js HIDE_MS) on a page that may be slow under load: the state is waited for, then asserted */
 const until=async(want,pick)=>{let v;for(const end=Date.now()+10000;Date.now()<end;await settle()){v=await seen();if(JSON.stringify(pick(v))===JSON.stringify(want))break;}return v;};
 for(const look of ['blend','blur','panel']){
  await page.evaluate(look=>window.__megulitChinese.applyGalPreferences({coverFrameLook:look},{persist:false}),look);await settle();
  /* 原位换字: the bridge's patch of the line's own rows, erased (GameTextMask.InPlace), sent when it is asked for */
  const patch=()=>page.evaluate(jp=>{const c=document.createElement('canvas');c.width=700;c.height=90;const g=c.getContext('2d');g.fillStyle='#2b2340';g.fillRect(0,0,700,90);
   window.__megulitChinese.coverPlate({type:'coverPlate',source:jp,inplace:{x:260,y:556,width:700,height:90,png:c.toDataURL('image/png').split(',')[1],rows:[{x:270,y:566,width:660,height:32}],size:30,pitch:32,color:[240,240,240],refine:'none',stage:1}});},JP).then(settle);
  if(look==='blend'){const ask=await page.evaluate(()=>window.__asks.at(-1));assert.deepEqual([ask.on,ask.inplace],[true,true],'the line\'s rows are asked for');await patch();}
  const shown=look==='blend'?'inplace':look,up=v=>[v.frame,v.look,v.line];
  let v=await until([true,shown,true],up);assert.deepEqual(up(v),[true,shown,true],look+': the frame and the line are up');
  await page.evaluate(()=>window.__readerEvent({type:'dialogVisibility',visible:false}));await settle();
  /* the line goes with the reader's surface (services/reader.cjs syncDialogSurface hides the overlay); the frame is the page's own */
  v=await until([false,true],v=>[v.frame,v.gone]);assert.deepEqual([v.frame,v.gone],[false,true],look+': the box gone, no frame on the picture');
  await page.evaluate(()=>window.__readerEvent({type:'dialogVisibility',visible:true}));await settle();
  /* back: 原位换字 kept its reads on while the text was gone (the text check follows it back) and the same line's patch lies again */
  if(look==='blend'){const ask=await page.evaluate(()=>window.__asks.at(-1));assert.deepEqual([ask.on,ask.inplace],[true,true],'the bridge\'s reads were not turned off');}
  v=await until([true,shown,true],up);assert.deepEqual(up(v),[true,shown,true],look+': back with the box');
 }
});
