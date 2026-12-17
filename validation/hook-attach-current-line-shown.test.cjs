// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-18 (QQ group, 魔法少女ノ魔女裁判 after a security-software block; hidden-desktop rerun of PR #2536): the hook attached in the
   middle of the game. Its first line 「あるときは教科書を破り捨てられた。」 came while the bridge was still reading only, so the game
   drew it; 0.1 s later the hide came on "from the next line" (`render mode switched in place read -> embed`) and the reader drew the
   same line in place over the game's: two Japanese lines on top of each other until the next line. Naninovel (Unity TextMeshPro)
   replaces by write-back and reports no per-character draws, so nothing told the reader that this line is the game's own.
   The real HookNative (with this work's layered profile), HookControl, GalNative.hookEvent and OverlayPlacement make the messages here;
   the real reader page (headless Edge) shows them. Only the bridge process is not started. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {HookNative}=require('../core/hook-native.cjs'),{GalNative}=require('../core/gal-native.cjs'),{HookControl}=require('../core/hook-control.cjs');
const {OverlayPlacement}=require('../core/overlay-placement.cjs'),Profiles=require('../core/profiles/index.cjs');
const {openAppPage}=require('./helpers/edge-page-ready.cjs'),{startEdge}=require('./library-views-perf.cjs');
const MANOSABA={exeSha256:'8bccd5415151accc86f2f6e093b45fac29da2a7bfdf06df953e62edf5b17c5be'};
const FIRST='あるときは教科書を破り捨てられた。',NEXT='あるときは上履きに虫を詰められた。';

/* core as it runs in MeguLit: the hook reads only when it attaches, the first line comes, HookControl switches the hide on */
function core(t,{plan='read',switchOn=true}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-attach-line-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 let now=1000;const toReader=[],placed=[];
 const placement=new OverlayPlacement({send:m=>placed.push(m)});
 const gal=Object.assign(Object.create(GalNative.prototype),{stopped:false,preferences:null,placement,send(){},notify(){},onEvent:m=>toReader.push(m),
  state:{bound:true,gameProcessId:4242,gameStarted:'1',gameHwnd:'456',coverEnabled:true},
  styleSync:{readLine:()=>null,inlineColors:c=>c,profileKey:'',latest:null,evidence(){},observe(){},lineStyle(){},status(){},request(){},begin(){}}});
 const hooks=new HookNative({native:dir,hook:dir,logs:path.join(dir,'logs')},m=>GalNative.prototype.hookEvent.call(gal,m),()=>{},()=>now);
 clearInterval(hooks.timer);hooks.trace=()=>{};hooks.send=()=>{};gal.hooks=hooks;t.after(()=>clearInterval(hooks.timer));
 const configure=p=>{gal.preferences=p;hooks.configure(p,gal.state);placement.configure({textRenderer:'compositor',...p},gal.state);};
 gal.save=configure;gal.controller=new HookControl(gal,()=>now);
 hooks.profile=Profiles.profileFor(MANOSABA);
 Object.assign(hooks,{ownTextFn:()=>false,compositedFn:()=>false,process:{stdin:{writable:false}},pid:4242,started:'1'});
 configure({hookProfile:plan,hookHide:true,hookAutoStart:true,bindEnabled:true,hookFast:true,autoGameStyle:false});
 hooks.state={...hooks.state,hookActive:true,receivedText:true,hookThreads:[{id:'s1',name:'TMP',code:'EXHMXF2@Unity.TextMeshPro',embeddable:true,selected:true}]};hooks.selectedId='s1';
 gal.controller.running=true;gal.controller.plan=plan;
 const line=text=>{now+=1600;const from=placed.length;hooks.emitSource(text,'live');return from;};
 return {hooks,placed,toReader,line,on:()=>{if(switchOn)gal.controller.start('embed',true);}};
}
const notes=(placed,from=0)=>placed.slice(from).filter(m=>m.type==='textPlace'&&m.visible===true);

test('core: the line caught before the hide came on is said to be the game\'s own, also after the switch; the next line is not',t=>{
 const c=core(t);
 const first=c.line(FIRST);c.on();
 assert.equal(c.hooks.enabled,true,'the hide is on after the first line');
 const said=notes(c.placed,first);
 assert.ok(said.length,'the reader is told the game draws '+FIRST+': '+JSON.stringify(c.placed));
 assert.ok(said.every(m=>m.text===FIRST),JSON.stringify(said));
 assert.equal(said.at(-1).hiding,true,'last word for the line is with the hide on (it takes effect from the next line): '+JSON.stringify(said));
 const next=c.line(NEXT);
 assert.deepEqual(notes(c.placed,next),[],'the next line is hidden in the game: the reader draws it');
 assert.deepEqual(c.placed.slice(next).filter(m=>m.type==='textPlace'&&m.visible===false),[{type:'textPlace',visible:false,text:FIRST}],
  'the note for the attach line is retired when the hidden line comes: '+JSON.stringify(c.placed.slice(next)));
 assert.deepEqual(c.toReader.filter(m=>m.hookSource).map(m=>[m.hookSource,m.hookSourceShownByGame]),[[FIRST,true],[NEXT,false]]);
});

test('core: a game whose hide is on from the first line (remembered or seed stream) gets no such note',t=>{
 const c=core(t,{plan:'embed',switchOn:false});
 assert.equal(c.hooks.enabled,true);
 const first=c.line(FIRST);
 assert.deepEqual(notes(c.placed,first),[]);
});

/* the reader page */
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));
const WEB=path.join(__dirname,'..','web'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const nextFrame=cdp=>cdp.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
const STUB=`<script>window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};if(r.action==='reader_message')return {replies:[]};return {};}return null;}};</script>`;
const TYPES={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'};
function serve(){const server=http.createServer((req,res)=>{const rel=decodeURIComponent(new URL(req.url,'http://x').pathname),file=path.join(WEB,rel);
 if(!file.startsWith(WEB)||!fs.existsSync(file)||!fs.statSync(file).isFile()){if(/^\/reader\/modules\/[a-z0-9-]+\.js$/.test(rel)){res.writeHead(200,{'content-type':'text/javascript'});return res.end('');}res.writeHead(404);return res.end();}
 let data=fs.readFileSync(file);if(rel==='/reader/index.html')data=Buffer.from(String(data).replace('<head>','<head>'+STUB));
 res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});res.end(data);});
 return new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server)));}
const STATE=`(()=>{const w=document.querySelector('.sentence-window.megulit-hook-reader'),s=w.querySelector('.sentence-text'),cn=w.querySelector('.megulit-cn-row');
 return {japanese:getComputedStyle(s).visibility!=='hidden'&&getComputedStyle(w).visibility!=='hidden',text:s.textContent,translation:getComputedStyle(cn).visibility!=='hidden'&&getComputedStyle(w).visibility!=='hidden'};})()`;
const show=(text,cn)=>`(()=>{const text=${JSON.stringify(text)};let win=document.querySelector('.sentence-window.megulit-hook-reader');if(!win){win=document.createElement('div');win.className='sentence-window megulit-hook-reader';document.body.append(win);}
 win.innerHTML='<div class="sentence-text">'+[...text].map((c,i)=>'<span class="char-token" data-index="'+i+'">'+c+'</span>').join('')+'</div><div class="megulit-cn-row"><span class="megulit-cn-output" data-state="ready">'+${JSON.stringify(cn)}+'</span></div>';
 /* Naninovel reports no per-character draw: the reader's line sits on the game's text box through the game style (galLayout), not through textPlace rects */})()`;

test('reader: the game\'s line and MeguLit\'s Japanese are never on screen together when the hook attaches mid-game',{skip:!hasEdge&&'Edge not installed',timeout:60000},async t=>{
 const c=core(t);
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-attach-line-edge-'));
 const server=await serve(),cdp=await startEdge(path.join(temp,'edge'));
 t.after(async()=>{await cdp?.stop();server?.close();await sleep(400);try{fs.rmSync(temp,{recursive:true,force:true});}catch{}});
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
 await openAppPage(cdp,'reader',`http://127.0.0.1:${server.address().port}/reader/index.html`);
 await cdp.evaluate(`(()=>{const b=__megulitChinese;__megulitMode.set('translation');b.galStatus({bound:true,interfaceMode:'translation',coverEnabled:true});
  b.galLayout({clientX:80,clientY:80,clientWidth:800,clientHeight:600,readerX:120,readerY:500,readerWidth:700,readerHeight:140,surfaceWidth:1280,surfaceHeight:800});
  b.restoreGalSettings({display:'bilingual',translationBlur:false,furigana:false});})()`);
 const relay=async(from)=>{for(const m of c.placed.slice(from))if(m.type==='textPlaceMode'||m.type==='textPlace')await cdp.evaluate(`__megulitChinese.${m.type}(${JSON.stringify(m)})`);};
 await relay(0);
 /* the first line: the game draws it (the hook only reads), the reader places MeguLit's line where the game's text is */
 const first=c.line(FIRST);await cdp.evaluate(show(FIRST,'有时课本被撕毁丢弃。'));await relay(first);
 /* HookControl switches the hide on; the game keeps the line it drew until the next one */
 const switched=c.placed.length;c.on();await relay(switched);
 await sleep(300);await nextFrame(cdp);
 const both=await cdp.evaluate(STATE);
 assert.equal(both.japanese,false,'the game still shows '+FIRST+': MeguLit does not draw it again on top: '+JSON.stringify(both));
 assert.equal(both.translation,true,'its translation stays: '+JSON.stringify(both));
 /* the next line is hidden in the game: MeguLit draws it in place */
 const next=c.line(NEXT);await cdp.evaluate(show(NEXT,'有时室内鞋里被塞满了虫。'));await relay(next);
 await sleep(300);await nextFrame(cdp);
 const after=await cdp.evaluate(STATE);
 assert.equal(after.japanese,true,'the next line is MeguLit\'s: '+JSON.stringify(after));
 assert.equal(after.translation,true,JSON.stringify(after));
 /* PR #2542 review: the attach line comes again later, now hidden in the game (a recurring line, or a backlog jump to it): the game
    no longer draws it, so MeguLit does. The note for the attach line is retired as soon as a hidden line comes. */
 const again=c.line(FIRST);await cdp.evaluate(show(FIRST,'有时课本被撕毁丢弃。'));await relay(again);
 await sleep(300);await nextFrame(cdp);
 const recurred=await cdp.evaluate(STATE);
 assert.equal(recurred.japanese,true,FIRST+' again, hidden in the game this time: MeguLit draws it: '+JSON.stringify(recurred));
});
