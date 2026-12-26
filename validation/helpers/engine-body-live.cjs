// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* a bound, hiding HookNative of this profile and the reader's placement host behind it: what goes in is what HookBridge
   forwards, what comes out is the page the reader draws (used by engine-body-*.test.cjs) */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {OverlayPlacement}=require('../../core/overlay-placement.cjs');
const HOME={TEMP:process.env.TEMP,TMP:process.env.TMP};
function restore(){for(const k of ['TEMP','TMP'])if(HOME[k]===undefined)delete process.env[k];else process.env[k]=HOME[k];}
function live(t,profile,{hiding=true,client=[1280,720]}={}){
 restore();const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-engine-body-'));
 process.env.TEMP=process.env.TMP=dir;
 const sent=[],events=[],place=new OverlayPlacement({send:m=>sent.push(m),dim:()=>require('../../core/glyph-look.cjs').earlier(hook)});
 const {HookNative}=require('../../core/hook-native.cjs'),hook=new HookNative({native:dir,hook:dir,logs:dir},m=>{events.push(m);place.hook(m);},()=>{throw Error('native helper forbidden in replay');});
 t.after(()=>{try{hook.engineDraw?.stop();}catch{}restore();fs.rmSync(dir,{recursive:true,force:true});});
 hook.earlierRow=()=>place.earlierRow();hook.trace=()=>{};hook.target={pid:424243,started:'1'};hook.profile=profile;hook.profileInput={folder:null};hook.hidingWanted=hiding;
 place.profile=profile;place.on=true;place.hiding=true;place.client=client;
 return {hook,place,sent,events,page:()=>sent.filter(m=>m.type==='textPlacePage').at(-1)};
}
/* the same through the bridge's own output line, for the message dispatch: the text of every line the reader was told to draw */
async function throughBridge(t,profile,lines){
 const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream'),{HookNative}=require('../../core/hook-native.cjs');
 const g=live(t,profile),dir=g.hook.folder,child=new EventEmitter();child.stdout=new PassThrough();child.stdin=new PassThrough();
 for(const f of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(dir,f),'test');
 t.mock.method(HookNative,'syncShippedHook',()=>{});t.mock.method(HookNative,'fetchRuntimeDump',()=>{});
 g.hook.spawn=()=>child;g.hook.wanted=true;g.hook.windowState={bound:true};
 const game={pid:424243,hwnd:'123',name:'game.exe',started:'1797256526000'};g.hook.target=game;g.hook.setProfile(profile,{engine:profile.engine,exe:'game.exe'});
 g.hook.start(game);g.hook.hidingWanted=true;
 for(const line of lines)child.stdout.write(JSON.stringify({type:'hookEngineDraw',engine:profile.engine,line})+'\n');
 await new Promise(r=>setTimeout(r,50));
 const texts=g.page()?.lines.map(l=>l.text)||[];
 child.stdout.end();g.hook.process=null;await g.hook.stop();
 return texts;
}
/* the same page in the real reader (headless Edge), one step after another. steps = [{lines, read}]; feed(g,...lines) hands the records in.
   -> {out:[{all,shown,least,text,fonts}],sizes}: the characters on the screen after each step and the font sizes they have */
async function readerPage(t,profile,feed,steps){
 let chromium;try{({chromium}=require('./playwright.cjs'));}catch{t.skip('playwright-core unavailable');return null;}
 const root=path.join(__dirname,'../..'),g=live(t,profile,{client:[1920,1080]}),sent=[];g.hook.enabled=true;
 for(const s of steps){const n=[g.events.length,g.sent.length];feed(g,...s.lines);if(s.read)g.hook.deliverSource(s.read,'live');await new Promise(r=>setTimeout(r,1000));
  sent.push([...g.sent.slice(n[1]).filter(m=>/^textPlace/.test(m.type)),...g.events.slice(n[0]).filter(m=>m.hookSource)]);}
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:1920,height:1080}});
  await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
  await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
   switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
  await require('./edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
  return await page.evaluate(async({profile,sent})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
   window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
   b.galLayout({clientX:0,clientY:0,clientWidth:1920,clientHeight:1080,readerX:180,readerY:840,readerWidth:1560,readerHeight:206});
   b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
   b.applyGalPreferences({typewriter:true,typewriterSpeed:60},{persist:false});b.textPlaceMode({on:true,game:'1'});
   const look=()=>[...document.querySelectorAll('.sentence-window .sentence-text:not(.megulit-old-line) .char-token')].filter(e=>e.textContent.trim()&&e.getBoundingClientRect().width&&e.checkVisibility({opacityProperty:true,visibilityProperty:true}));
   const out=[];let least=Infinity,sizes=new Set(),run=true;
   const frame=()=>{const now=look();least=Math.min(least,now.length);for(const e of now)sizes.add(parseFloat(getComputedStyle(e).fontSize));if(run)requestAnimationFrame(frame);};
   for(const s of sent){const all=[...(s.filter(m=>m.hookSource).at(-1)?.hookSource||'')].length;if(out.length){least=look().length;if(out.length===1)frame();}
    for(const m of s)send(m);for(let n=0;n<300&&look().length<all;n++)await wait(20);await wait(300);out.push({all,shown:look().length,least,text:look().map(e=>e.textContent).join(''),fonts:[...new Set(look().map(e=>parseFloat(getComputedStyle(e).fontSize)))]});}
   run=false;return {out,sizes:[...sizes]};
  },{profile,sent});
 }finally{await browser.close();}
}
module.exports={live,throughBridge,readerPage};
