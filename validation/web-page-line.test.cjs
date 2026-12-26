// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 (塩味の夢の中（在咸味的梦中）, TyranoScript on NW.js, a game nobody calibrated): with the web path attached the dialogue was
   hidden in the game, but the generic hook found no stream in the NW.js process, its heartbeat said hookActive:false every two seconds,
   and the reader stayed empty; the only lines it ever got were the typewriter's prefixes, sent one by one by the placement fallback.
   Without the owner's switch the web path was not even prepared, and the game fell back to reading the picture.
   source.textPath (core/profiles/engines/tyrano.cjs and rpgmaker.cjs `uncalibrated`): the page is the line. Checked here as the
   player sees it, through the real WebTextPath, text-paths-launch attach, HookNative, a HookBridge that only beats, and the reader's
   hook-reader.js. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-web-line-'));
process.env.MEGULIT_WORK=process.env.MEGULIT_ROOT=root;
process.env.MEGULIT_RELAY_BASE='off';
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));
const {HookNative}=require('../core/hook-native.cjs'),Profiles=require('../core/profiles/index.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
const W=require('../core/text-paths-web.cjs'),L=require('../core/text-paths-launch.cjs'),{RpgmSource}=require('../core/rpgm-source.cjs');
const {seededInput:seeded}=require('./helpers/kirikiri-seeded.cjs');
let chromium;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}

const {parseChars}=require('../core/text-paths.cjs');
const LINE='「ふふ、僕だよ」';
function rig(t,profile=Profiles.profileFor({engine:'tyrano'}),owned=false){
 const dir=fs.mkdtempSync(path.join(root,'bridge-'));
 for(const file of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(dir,file),'');
 const events=[],children=[],page={galStatus(){}};
 const document={documentElement:{},body:{classList:{toggle(){}}},head:{append(){}},createElement:()=>({}),querySelectorAll:()=>[],querySelector:()=>null};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../web/reader/modules/hook-reader.js'),'utf8'),
  {window:{__megulitChinese:page},document,Date,MutationObserver:class{observe(){}},setTimeout,clearTimeout,requestAnimationFrame(){}});
 const spawn=()=>{const c=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stdin:new PassThrough(),exitCode:null,say(m){c.stdout.write(JSON.stringify(m)+'\n');}});
  c.stdin.on('data',()=>{});c.stdin.on('finish',()=>{if(c.exitCode===null){c.exitCode=0;c.emit('exit',0);c.emit('close',0);}});children.push(c);return c;};
 /* the placement as gal-native wires it: placed extras out to the reader, their option boxes back to the choice list */
 const sent=[],placement=new OverlayPlacement({send:m=>{sent.push(m);if(m.type==='placeChoiceBoxes'&&m.items.length)h.choiceBoxes(m);}});
 placement.on=true;placement.client=[1280,720];
 const h=new HookNative({native:dir,hook:dir,logs:dir},m=>{events.push(m);page.galStatus(m);if(m.type==='hookGlyphExtra')placement.extras(h.state.hookGlyphExtras);},spawn);
 clearInterval(h.timer);h.trace=()=>{};t.after(()=>h.stop());
 h.configure({hookAutoStart:true,bindEnabled:true,hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:123,gameStarted:'639000000000000001',gameHwnd:'789',processName:'shioyume'});
 h.setProfile(profile,{engine:profile.engine});
 const web=new W.WebTextPath({port:1}),connection={rpgmSource:new RpgmSource('rpgm'),webSource:new RpgmSource('web')};
 L.attach({path:'web',session:web,...(owned&&{owner:h.target})},h);
 const flush=()=>new Promise(r=>setImmediate(r));
 return {h,web,page,events,sent,
  report:o=>web.report(JSON.stringify(o),connection),
  /* the generic hook found nothing in the NW.js process: its heartbeat */
  beat:async()=>{children.at(-1).say({type:'hookHeartbeat',processAttached:true,streamSelected:false,receivedText:false,hookActive:false});await flush();},
  say:async m=>{children.at(-1).say(m);await flush();},
  shown:()=>events.filter(m=>m.hookSource).map(m=>m.hookSource)};
}
const box=n=>Array.from({length:n},(_,i)=>[255+i*27,587,27,34]);
const typed=(text,done)=>({line:1,hidden:true,sw:1280,sh:720,rects:box([...text].length),text,color:'ff859d',done});

test('a TyranoScript line nobody calibrated: the reader shows the page\'s typed-out sentence once and keeps it through the idle heartbeat',async t=>{
 const r=rig(t);
 for(const n of [1,3,6])r.report(typed([...LINE].slice(0,n).join(''),false));
 assert.deepEqual(r.shown(),[],'nothing is read while the line is still typing');
 r.report(typed(LINE,true));
 assert.deepEqual(r.shown(),[LINE],'the sentence is the reader\'s line, once, without the typewriter\'s prefixes');
 assert.equal(r.page.hookReaderStatus().chars,[...LINE].length);
 await r.beat();await r.beat();
 const status=r.page.hookReaderStatus();
 assert.equal(status.active,true,'the generic hook\'s idle heartbeat does not retire the page\'s line');
 assert.equal(status.chars,[...LINE].length);
 /* a font name the generic V8 hook picked up in the same process is not the line */
 await r.say({type:'hookSource',text:'ＭＳ Ｐゴシック 明朝',origin:'live',sourceName:'V8',hookActive:true});
 assert.equal(r.h.state.hookSource,LINE);
 /* the game clears its message layer: the reader clears too */
 r.report({line:1,hidden:false,sw:1280,sh:720,rects:[],text:''});
 assert.equal(r.h.state.hookSource,'');
 assert.equal(r.page.hookReaderStatus().chars,0);
 r.report(typed('「まあ……先輩は」',true));
 assert.equal(r.h.state.hookSource,'「まあ……先輩は」');
});

/* 2026-12-22 the game's light choice button showed MeguLit's option in near-white, and nothing under it: the page's hidden options were
   never the choice list the reader's overlay annotates */
test('a TyranoScript choice nobody calibrated: the option is drawn in the game\'s colour and is the choice overlay\'s option',async t=>{
 const r=rig(t);
 r.report(typed(LINE,true));
 const opt='汐見くん……？',chosen={ui:true,line:1,hidden:true,sw:1280,sh:720,role:'choice',id:'Dchoice:0',box:[540,340,210,50],
  rects:Array.from({length:[...opt].length},(_,i)=>[552+i*26,349,26,38]),text:opt,color:'5a3c2e'};
 r.report({line:1,hidden:false,sw:1280,sh:720,rects:[],text:''});
 r.report(chosen);
 const drawn=r.sent.filter(m=>m.type==='textPlaceExtra').at(-1)?.items.find(i=>i.kind==='o');
 assert.equal(drawn?.text,opt);
 assert.equal(drawn.accent,'#5a3c2e','the option keeps the colour the game gives it');
 assert.deepEqual(r.h.state.hookChoices?.items?.map(i=>[i.text,i.x0,i.y0]),[[opt,552,349]],'readings and translation go under the option, on its box');
 r.report({ui:true,line:2,hidden:false,sw:1280,sh:720,role:'choice',id:'Dchoice:',box:[0,0,0,0],rects:[],text:''});
 assert.equal(r.h.state.hookChoices,null,'the overlay goes with the options');
 r.report(typed('「まあ……先輩は」',true));
 assert.equal(r.h.state.hookSource,'「まあ……先輩は」');
});

/* 2026-12-22 every click showed the game's own sentence: the reader lowers its window when the page clears the line (the empty box
   between two lines), and the page gave the game its text back, so the next sentence typed in the game's letters until the reader
   rose for it. Only that lowering keeps the text hidden: the bridge says it (layerRaise between, native/GalWindowBridge.cs
   LoweredBetweenLines). The player taking the reader away (cover switch, a minimised reader, the game over it) gives the game its
   own text back at once: with no reader on show, a hidden line would leave nothing on the screen to read. */
test('between two lines the reader only lowers its window: a page that owns the line keeps the game\'s text hidden; a seeded game gets it back',async t=>{
 for(const [profile,kept] of [[undefined,true],[seeded({engine:'tyrano'}),false]]){
  const r=rig(t,profile,true),hides=[];
  r.web.pages.set('game',{});r.web.evaluate=(c,e)=>{hides.push(/__megulitText\.hide\(true\)/.test(e));return Promise.resolve();};
  await r.web.hide(true);
  const owner=r.h.target,reader={active:()=>true,gal:{hooks:r.h},visualIdentity:owner.pid+'|'+owner.started,logVisibility(){},emit(){},
   runtime:{config:()=>({}),services:()=>({gameEvent:async()=>{}})},immersion:{bind(){}}};
  const raise=(ready,between=false)=>require('../services/reader.cjs').Reader.prototype.event.call(reader,{type:'layerRaise',pid:owner.pid,started:owner.started,above:ready,ready,between});
  raise(true);
  assert.equal(hides.at(-1),true,'hidden under the reader');
  r.report(typed(LINE,true));
  r.report({line:1,hidden:true,sw:1280,sh:720,rects:[],text:''});
  raise(false,true);
  assert.equal(hides.at(-1),kept,kept?'the next sentence is typed hidden':'a page that does not own the line gives the game its text back');
  raise(true);
  assert.equal(hides.at(-1),true);
  /* the player puts the reader away while a sentence is on show (or after a lowering between two lines): the game's text is back */
  raise(false);
  assert.equal(hides.at(-1),false,'no reader on show: the game shows its own text');
  raise(true);raise(false,true);raise(false);
  assert.equal(hides.at(-1),false,'put away after a lowering between two lines: the game shows its own text');
 }
});

test('the reader lowered on the title: the first sentence of a known engine is typed hidden too; an unknown page or a seeded game shows it',async t=>{
 for(const [profile,name,kept] of [[undefined,'tyrano',true],[undefined,'',false],[seeded({engine:'tyrano'}),'tyrano',false]]){
  const r=rig(t,profile,true),hides=[];
  r.web.pages.set('game',{});r.web.evaluate=(c,e)=>{hides.push(/__megulitText\.hide\(true\)/.test(e));return Promise.resolve();};
  await r.web.hide(true);if(name)r.report({engineName:name});
  const owner={pid:r.h.target.pid,started:r.h.target.started};
  r.web.setSurface(owner);assert.equal(hides.at(-1),true);
  r.web.setSurface(null,true);assert.equal(hides.at(-1),kept);
  r.web.setSurface(owner);r.web.setSurface(null);assert.equal(hides.at(-1),false,'the reader put away: the game shows its own text');
 }
});

/* 2026-12-24 MAMIYA: learning mode switched off and on again while the game runs: the page's connection had ended with the reader, so every
   sentence after that stood in the game's own text alone */
test('learning mode off and on again: the sentence on screen is read at once, and the next ones as before',async t=>{
 const {Runtime}=require('../services/runtime.cjs');
 const a=rig(t,undefined,true),web=a.web,commands=[];let standing='',line=1;
 const c={rpgmSource:new RpgmSource('rpgm'),webSource:new RpgmSource('web'),closed:new Promise(()=>{}),close(){},
  send:async(method,p)=>{const e=p?.expression||'';commands.push(e);
   if(e.includes('__megulitText.again()')&&standing)setImmediate(()=>web.report(JSON.stringify({...typed(standing,true),line}),c));return {result:{value:true}};}};
 web.pages.set('game',c);(web.connections=new Set()).add(c);
 const say=text=>{standing=text;web.report(JSON.stringify({...typed(text,true),line:++line}),c);};
 web.report(JSON.stringify({engineName:'tyrano'}),c);say(LINE);assert.deepEqual(a.shown(),[LINE]);
 let off=false;const runtime=Object.assign(Object.create(Runtime.prototype),{libraryOnly:()=>off,stopped:false,reader:{stop:()=>a.h.stop()}});
 const prepared={path:'web',session:web,owner:a.h.target};runtime.trackTextPath(prepared);
 off=true;await runtime.stopReading();
 assert.match(commands.at(-1),/__megulitText\.hide\(false\)/,'the game shows its own text while it is off');
 say('「切っている間の台詞」');assert.deepEqual(a.shown(),[LINE],'nothing is read while it is off');
 off=false;const b=rig(t,undefined,true);b.h.profileReady=()=>true;runtime.reader={gal:{hooks:b.h},stop:()=>b.h.stop()};runtime.resumeTextPaths();
 await new Promise(r=>setTimeout(r,500));
 assert.deepEqual(b.shown(),['「切っている間の台詞」'],'the sentence on screen');
 say('「まあ……先輩は」');assert.deepEqual(b.shown().slice(1),['「まあ……先輩は」'],'and the next one');
 /* MeguLit ends: the connection ends too */
 runtime.stopped=true;await runtime.stopReading();
 assert.equal(web.stopped,true);assert.equal(runtime.textPaths.size,0);
});

/* 2026-12-24 MAMIYA: back from the log, the settings or a save page, the sentence the page still shows stayed the game's own text */
test('back from the game\'s menu: the same sentence is read again although the script does not hold it as one row',t=>{
 const r=rig(t),{ScriptLineSync}=require('../core/script-line-sync.cjs');
 r.h.scriptSync=new ScriptLineSync([{id:'s',records:[{id:'1',index:0,kind:'dialogue',text:'別の台詞。',langs:{}}]}]);
 r.report({...typed('「まあ……先輩は」',true),line:1});
 r.report({line:1,hidden:false,sw:1280,sh:720,rects:[],text:''});assert.equal(r.h.state.hookSource,'');
 r.report({...typed('「まあ……先輩は」',true),line:2});
 assert.equal(r.h.state.hookSource,'「まあ……先輩は」');
});

test('a sentence that comes while the script is still being read, and is gone before it is ready, is not shown afterwards',t=>{
 const r=rig(t);r.h.semanticPending=true;
 r.report({...typed(LINE,true),line:1});assert.deepEqual(r.shown(),[]);
 r.report({line:1,hidden:false,sw:1280,sh:720,rects:[],text:''});
 assert.equal(r.h.semanticHeld,null);
 r.report({...typed('次',true),line:2});const held=r.h.semanticHeld;r.h.semanticPending=false;r.h.semanticHeld=null;r.h.emitSource(...held);
 assert.equal(r.h.state.hookSource,'次');
 r.report({line:2,hidden:false,sw:1280,sh:720,rects:[],text:''});assert.equal(r.h.state.hookSource,'','a line that waited is cleared like any other');
});

test('a TyranoScript game with a seed of its own keeps the kernel: the page does not take the line',t=>{
 const r=rig(t,seeded({engine:'tyrano'}));
 r.report(typed(LINE,true));
 assert.deepEqual(r.shown(),[]);
});

test('the launch: an NW.js TyranoScript game nobody calibrated gets the loopback debugging switches without the owner switch; a seeded one does not',async t=>{
 const dir=fs.mkdtempSync(path.join(root,'game-')),exe=path.join(dir,'shioyume.exe');
 for(const file of ['shioyume.exe','icudtl.dat','nw.dll','package.nw'])fs.writeFileSync(path.join(dir,file),'');
 const app=fs.mkdtempSync(path.join(root,'app-'));
 const prepared=await L.prepare({root:app,exe,profile:{engine:'TyranoScript'},title:'塩味の夢の中',enabled:false});
 t.after(()=>prepared?.session.stop());
 assert.equal(prepared?.path,'web');
 assert.ok(prepared.args.every(a=>/^--remote-(?:debugging-port=\d+|debugging-address=127\.0\.0\.1|allow-origins=http:\/\/127\.0\.0\.1:\d+)$/.test(a)),'only Chromium\'s loopback debugging switches');
 const tyrano=Profiles.loadEngine('tyrano'),advice=tyrano.uncalibrated;delete tyrano.uncalibrated;
 try{assert.equal(await L.prepare({root:app,exe,profile:{engine:'TyranoScript'},title:'塩味の夢の中',enabled:false}),null);}
 finally{tyrano.uncalibrated=advice;}
});

test('the page script says when TyranoScript has typed the sentence out',{skip:!chromium&&'playwright-core unavailable'},async t=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 await page.setContent(`<!doctype html><style>body{margin:0}.message_inner{position:absolute;left:250px;top:580px;width:900px;font:27px/1.3 monospace;color:#ff859d}</style><div class="tyrano_base"><div class="message_inner" id="m"></div></div>`);
 await page.evaluate(()=>{window.reports=[];window.__megulitReport=s=>reports.push(s);
  window.TYRANO={kag:{stat:{is_adding_text:false},getMessageInnerLayer(){return [document.querySelector('#m')];},chara:{getCharaNameArea(){return [];}}}};});
 await page.addScriptTag({content:W.PAGE_SCRIPT});
 await page.evaluate(()=>__megulitText.hide(true));
 const r=rig(t);
 const conn={rpgmSource:new RpgmSource('rpgm'),webSource:new RpgmSource('web')},feed=async()=>{await page.evaluate(()=>new Promise(res=>setTimeout(res,450)));for(const s of await page.evaluate(()=>reports.splice(0)))r.web.report(s,conn);};
 /* the engine types one character at a time, the last one with nothing after it */
 await page.evaluate(()=>{TYRANO.kag.stat.is_adding_text=true;});
 for(const c of [...LINE]){await page.evaluate(ch=>{document.querySelector('#m').textContent+=ch;},c);await feed();}
 assert.deepEqual(r.shown(),[],'not read while typing');
 await page.evaluate(()=>{TYRANO.kag.stat.is_adding_text=false;});await feed();
 assert.deepEqual(r.shown(),[LINE]);
 assert.equal(r.page.hookReaderStatus().chars,[...LINE].length);
 assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('#m')).webkitTextFillColor),'rgba(0, 0, 0, 0)','the game\'s own text stays hidden');
});

/* 2026-12-22 (塩味の夢の中（在咸味的梦中）: 「……ああ、この空ですか？　別に夜になったわけじゃないですよ。[r]このあたりはいつもこうなんです」) TyranoScript's
   [r] rewrites the message (current_span.html(html+'<br />')): the page took the new text nodes for a new sentence, the drawing in place
   went and came back at the break, and the typewriter's halves went on as lines of their own */
test('TyranoScript\'s [r] rewrites the message mid-sentence: the sentence stays one, drawn in place throughout, and read once',{skip:!chromium&&'playwright-core unavailable'},async t=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 await page.setContent(`<!doctype html><style>body{margin:0}.message_inner{position:absolute;left:250px;top:580px;width:900px;font:27px/1.3 monospace;color:#ff859d}</style><div class="tyrano_base"><div class="message_inner"><p><span class="current_span" id="m"></span></p></div></div>`);
 await page.evaluate(()=>{window.reports=[];window.__megulitReport=s=>reports.push(s);
  window.TYRANO={kag:{stat:{is_adding_text:false},getMessageInnerLayer(){return [document.querySelector('.message_inner')];},chara:{getCharaNameArea(){return [];}}}};});
 await page.addScriptTag({content:W.PAGE_SCRIPT});
 const r=rig(t),conn={rpgmSource:new RpgmSource('rpgm'),webSource:new RpgmSource('web')},sent=[];
 assert.equal(r.web.drawCfg?.line,true,'the page is told it is the line');
 await page.evaluate(c=>{__megulitText.config(c);__megulitText.hide(true);},r.web.drawCfg);
 const feed=async()=>{await page.evaluate(()=>new Promise(res=>setTimeout(res,450)));for(const s of await page.evaluate(()=>reports.splice(0))){sent.push(JSON.parse(s));r.web.report(s,conn);}};
 const A='「ああ、この空ですか？',B='このあたりはいつもこうです」';
 const type=async text=>{for(const c of [...text]){await page.evaluate(ch=>{document.querySelector('#m').append(ch);},c);await feed();}};
 await page.evaluate(()=>{TYRANO.kag.stat.is_adding_text=true;});
 await type(A);
 await page.evaluate(()=>{const m=document.querySelector('#m');m.innerHTML=m.innerHTML+'<br>';});await feed();
 await type(B);
 await page.evaluate(()=>{TYRANO.kag.stat.is_adding_text=false;});await feed();
 const body=sent.filter(o=>!o.ui&&!o.role&&!o.status&&!o.engineName);
 assert.deepEqual(body.filter(o=>!o.text).length,0,'the drawing in place never went at the break');
 assert.deepEqual([...new Set(body.map(o=>o.line))].length,1,'one sentence');
 assert.deepEqual(r.shown().map(s=>s.replace(/\n/g,'')),[A+B],'read once, whole');
});

/* the same game: while the page waits for the typewriter, the placement fallback took its halves for lines no source carried */
test('while the page owns the line, the typewriter\'s halves drawn hidden are not delivered from the placement',async t=>{
 const r=rig(t),calls=[];
 r.report(typed(LINE,true));
 r.h.deliverSource=(...a)=>calls.push(a);r.h.onHiddenChoices=items=>calls.push(items);
 r.h.placedHidden('「このあたり',{rects:box(6)});r.h.placedHidden('「このあたりは',{rects:box(7)});
 await new Promise(res=>setTimeout(res,800));
 assert.deepEqual(calls,[]);
});

/* 2026-12-22 (塩味の夢の中（在咸味的梦中）) 「え、僕？　[l] ……僕は先輩について行くから大丈夫だよ」: [l] waits for a click and keeps the
   message, so the game shows the whole sentence in one window, while the game's script model holds the halves as two rows. The
   reader got the first half, then the script knew no row for the whole message and dropped it: the reader stayed on 「え、僕？ with the
   rest hidden in the game. */
test('a message kept over a click wait is read whole: the reader moves from the first half to all of the message',async t=>{
 const {ScriptLineSync}=require('../core/script-line-sync.cjs');
 const r=rig(t),A='「え、僕？　',B='……僕は先輩について行くから大丈夫だよ」';
 r.h.scriptSync=new ScriptLineSync([{records:[
  {id:'honpen01.ks#655:70/speaker',kind:'speaker-name',text:'shiomi',index:0},
  {id:'honpen01.ks#655:70',index:1,kind:'dialogue',speaker:'shiomi',text:A,controls:[{at:6,type:'wait'}]},
  {id:'honpen01.ks#658:71/speaker',kind:'speaker-name',text:'shiomi',index:2},
  {id:'honpen01.ks#658:71',index:3,kind:'dialogue',speaker:'shiomi',text:B,controls:[{at:20,type:'wait'}]},
  {id:'honpen01.ks#661:72',index:4,kind:'dialogue',speaker:'shiomi',text:'「次の駅だよ」'}]}]);
 /* the page leaves out the full-width space it draws no glyph for */
 const first='「え、僕？',all='「え、僕？……僕は先輩について行くから大丈夫だよ」';
 r.report(typed(first,false));r.report(typed(first,true));
 assert.equal(r.h.state.hookSource,A);
 r.report(typed(all.slice(0,9),false));r.report(typed(all,true));
 assert.equal(r.h.state.hookSource,all,'the reader shows all of the message the game shows');
 assert.equal(r.page.hookReaderStatus().chars,[...all].length);
 /* the cursor is on the second row: the next message is read as the script's next line */
 r.report({line:1,hidden:false,sw:1280,sh:720,rects:[],text:''});
 r.report({...typed('「次の駅だよ」',true),line:2});
 assert.equal(r.h.state.hookSource,'「次の駅だよ」');
});

test('an RPG Maker MV game nobody calibrated: the message window\'s sentence is the reader\'s line and stays through the idle heartbeat; a seeded one keeps the kernel',async t=>{
 const said='ここはどこだろう……',rpgm={engine:'rpgm',line:1,hidden:true,sw:816,sh:624,rects:box([...said].length),text:said};
 const r=rig(t,Profiles.profileFor({engine:'RPG Maker MV'}));
 assert.equal(r.web.drawCfg?.roles,true,'the message reader is granted to the page');
 assert.equal(r.web.drawCfg?.uiOnly,undefined);
 r.report(rpgm);
 assert.deepEqual(r.shown(),[said]);
 await r.beat();
 assert.equal(r.page.hookReaderStatus().active,true);
 assert.equal(r.page.hookReaderStatus().chars,[...said].length);
 r.report({...rpgm,hidden:false,rects:[],text:''});
 assert.equal(r.h.state.hookSource,'');
 const s=rig(t,seeded({engine:'RPG Maker MV'}));
 s.report(rpgm);
 assert.deepEqual(s.shown(),[]);
 const dir=fs.mkdtempSync(path.join(root,'rpgm-')),exe=path.join(dir,'Game.exe');
 for(const file of ['Game.exe','icudtl.dat','nw.dll'])fs.writeFileSync(path.join(dir,file),'');
 const prepared=await L.prepare({root:fs.mkdtempSync(path.join(root,'app-')),exe,profile:{engine:'RPG Maker MV'},title:'Tokyo Pandora Gate',enabled:false});
 t.after(()=>prepared?.session.stop());
 assert.equal(prepared?.path,'web');
});

/* 2026-12-22 review of #2684: the launch decided "nobody calibrated this game" from the library's engine name alone, while the run
   decides it with the exe's hash and the diffs this PC holds for it (core/profiles/index.cjs: a seed version, a relay diff, a
   calibration verified here). A TyranoScript game calibrated by its exe was started with Chromium's debugging switches and the page
   script anyway. The launch now takes the game's profile from the one place the run takes it (services/self-check-live.cjs). */
test('the launch: a TyranoScript game whose exe has a calibration starts as before, without the debugging switches',async t=>{
 const crypto=require('node:crypto'),GameDiff=require('../core/game-diff.cjs'),feed=require('../services/auto-profile-feed.cjs'),auto=require('../core/auto-profile.cjs');
 const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');
 feed._trust([{id:'t',alg:'ed25519',publicKey:publicKey.export({format:'der',type:'spki'}).toString('base64')}]);t.after(()=>feed._trust(null));
 const dir=fs.mkdtempSync(path.join(root,'game-')),exe=path.join(dir,'shioyume.exe'),app=fs.mkdtempSync(path.join(root,'app-'));
 fs.writeFileSync(exe,'a calibrated build of this game');
 for(const file of ['icudtl.dat','nw.dll','package.nw'])fs.writeFileSync(path.join(dir,file),'');
 const key=await auto.exeKey(app,exe);assert.match(key,/^[0-9a-f]{64}$/);
 /* the maintainer's diff for this exe, as the relay hands it and this PC keeps it */
 const d=GameDiff.build({source:'official',mode:'hide',issuedAt:'2026-12-22T00:00:00Z',rev:1,key,settings:{page:{holdMs:5}}});
 const doc={...d,signature:{alg:'ed25519',keyId:'t',value:crypto.sign(null,Buffer.from(GameDiff.canonical(GameDiff.unsigned(d))),privateKey).toString('base64')}};
 fs.mkdirSync(path.join(app,'data','The Seed'),{recursive:true});
 fs.writeFileSync(path.join(app,'data','The Seed',key+'.json'),JSON.stringify({schema:'megulit.game-diff-feed',version:1,key,diff:doc}));
 const prepared=await L.prepare({root:app,exe,profile:{engine:'TyranoScript'},title:'塩味の夢の中',enabled:false});
 t.after(()=>prepared?.session.stop());
 assert.equal(prepared,null,'no web path, no debugging switches: the start is the one before this layer');
});

/* 2026-12-22 review of #2684: while the page gave the line, the generic hook's idle heartbeat was rewritten to say it had a stream and
   text (streamSelected, receivedText), and the diagnostics read 「文本流：已选中」 with no stream at all. The line stays alive; the
   generic hook's own state is told as it is. */
test('while the page gives the line, the diagnostics say the generic hook has no stream, and the line stays',async t=>{
 const r=rig(t);
 r.report(typed(LINE,true));
 await r.beat();
 assert.equal(r.page.hookReaderStatus().active,true,'the line stays');
 assert.equal(r.h.state.receivedText,true,'a line was received (from the page)');
 assert.equal(r.h.state.streamSelected,false,'the generic hook selected no stream');
 assert.doesNotMatch(String(r.h.state.hookMessage||''),/；原文/,'no claim built from a stream the generic hook does not have');
});

/* 2026-12-22 review of #2684: with the choice grant every option record from the page rebuilt the choice list and dropped what the
   game's script had matched for it (choice group, jump target), so a game with script reading lost its choices' script data */
test('options the game\'s script already matched keep the script\'s data when the page reports them',async t=>{
 const r=rig(t);
 r.report(typed(LINE,true));
 const opts=['汐見くん……？','先輩……？'],items=opts.map((text,i)=>({text,choiceGroup:'honpen01.ks#700',target:'*c'+i}));
 r.h.choiceOptions=opts.slice();r.h.choiceDisplayOptions=opts.slice();r.h.choiceScriptItems=items.map(i=>({...i}));r.h.choice=r.h.newChoiceCapture();
 r.h.notify({hookChoices:{items:items.map(i=>({...i})),geometryPending:true,scriptGroup:true,at:0}});
 r.report({line:1,hidden:false,sw:1280,sh:720,rects:[],text:''});
 opts.forEach((opt,j)=>r.report({ui:true,line:1,hidden:true,sw:1280,sh:720,role:'choice',id:'Dchoice:'+j,box:[540,340+j*100,210,50],
  rects:Array.from({length:[...opt].length},(_,i)=>[552+i*26,349+j*100,26,38]),text:opt,color:'5a3c2e'}));
 assert.deepEqual(r.h.state.hookChoices?.items?.map(i=>[i.text,i.target,i.choiceGroup,i.y0]),[[opts[0],'*c0','honpen01.ks#700',349],[opts[1],'*c1','honpen01.ks#700',449]],
  'the options on their boxes, with the script\'s group and targets');
 assert.equal(r.h.state.hookChoices.scriptGroup,true);
});

/* 2026-12-22 review of #2684: the player shows the original (Alt+H) while a sentence stays on screen: the page dropped its line and
   read the same sentence again under a new number, the reader took it for a new line (typed again, a second entry) */
test('showing the original while a sentence stays does not make it a new line',{skip:!chromium&&'playwright-core unavailable'},async t=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 await page.setContent(`<!doctype html><style>body{margin:0}.message_inner{position:absolute;left:250px;top:580px;width:900px;font:27px/1.3 monospace;color:#ff859d}</style><div class="tyrano_base"><div class="message_inner" id="m"></div></div>`);
 await page.evaluate(()=>{window.reports=[];window.__megulitReport=s=>reports.push(s);
  window.TYRANO={kag:{stat:{is_adding_text:false},getMessageInnerLayer(){return [document.querySelector('#m')];},chara:{getCharaNameArea(){return [];}}}};});
 await page.addScriptTag({content:W.PAGE_SCRIPT});
 const r=rig(t),conn={rpgmSource:new RpgmSource('rpgm'),webSource:new RpgmSource('web')},sent=[];
 await page.evaluate(c=>{__megulitText.config(c);__megulitText.hide(true);},r.web.drawCfg);
 const feed=async()=>{await page.evaluate(()=>new Promise(res=>setTimeout(res,450)));for(const s of await page.evaluate(()=>reports.splice(0))){sent.push(JSON.parse(s));r.web.report(s,conn);}};
 await page.evaluate(t=>{document.querySelector('#m').textContent=t;},LINE);await feed();
 assert.deepEqual(r.shown(),[LINE]);
 const sequence=r.h.state.hookSequence;
 await page.evaluate(()=>__megulitText.hide(false));await feed();
 await page.evaluate(()=>__megulitText.hide(true));await feed();
 const body=sent.filter(o=>!o.ui&&!o.role&&!o.status&&!o.engineName);
 assert.deepEqual([...new Set(body.map(o=>o.line))],[body[0].line],'one sentence, one line number');
 assert.equal(body.filter(o=>!o.text).length,0,'the line was never cleared');
 assert.deepEqual(r.shown(),[LINE],'read once');
 assert.equal(r.h.state.hookSequence,sequence,'the reader\'s line is the same line');
 assert.equal(body.at(-2).hidden,false,'the game showed its own text while the original was shown');
});

/* 2026-12-24 MAMIYA: the name stands centred right above the message, and the reading of a word under it was drawn on the name */
test('a name right above the message: the line says where the name ends; one that stands beside it changes nothing',{skip:!chromium&&'playwright-core unavailable'},async t=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 await page.setContent(`<!doctype html><style>body{margin:0}.message_inner{position:absolute;left:250px;top:580px;width:900px;font:27px/1.3 monospace}#n{margin:0;position:absolute;left:400px;top:555px;font:20px/1 monospace}</style><div class="tyrano_base"><div class="message_inner" id="m">「それだったら、お花だけでも」</div><p class="chara_name_area" id="n">老婆</p></div>`);
 await page.evaluate(()=>{window.reports=[];window.__megulitReport=s=>reports.push(s);window.TYRANO={kag:{stat:{is_adding_text:false},getMessageInnerLayer(){return [document.querySelector('#m')];},chara:{getCharaNameArea(){return [];}}}};});
 await page.addScriptTag({content:W.PAGE_SCRIPT});const r=rig(t);
 const last=async()=>{await page.evaluate(()=>new Promise(res=>setTimeout(res,450)));return (await page.evaluate(()=>reports.splice(0))).map(s=>JSON.parse(s)).filter(o=>o.text&&!o.role).at(-1);};
 await page.evaluate(c=>{__megulitText.config(c);__megulitText.hide(true);},r.web.drawCfg);
 const o=await last();assert.ok(Math.abs(o.over-575)<=4,'the lower edge of the name: '+o.over);
 assert.equal(parseChars(r.web.wire(o)).over,Math.round(o.over*100)/100,'and it goes on to the reader');
 await page.evaluate(()=>{document.querySelector('#n').style.left='100px';});
 assert.equal((await last()).over,undefined);
});

/* 2026-12-22 review of #2684: a choice that only changes its colour on hover (塩味の夢の中（在咸味的梦中）'s buttons) was never reported
   again, so the option drawn in place kept the old colour */
test('a choice that changes only its colour is reported again with the new colour',{skip:!chromium&&'playwright-core unavailable'},async t=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 await page.setContent(`<!doctype html><style>body{margin:0}.glink_button{position:absolute;left:540px;top:340px;width:210px;height:50px;font:26px/50px monospace;color:#5a3c2e}</style><div class="tyrano_base"><div class="message_inner" id="m"></div><div class="glink_button" id="g">汐見くん</div></div>`);
 await page.evaluate(()=>{window.reports=[];window.__megulitReport=s=>reports.push(s);
  window.TYRANO={kag:{stat:{is_adding_text:false},getMessageInnerLayer(){return [document.querySelector('#m')];},chara:{getCharaNameArea(){return [];}}}};});
 await page.addScriptTag({content:W.PAGE_SCRIPT});
 const r=rig(t);
 await page.evaluate(c=>{__megulitText.config(c);__megulitText.hide(true);},r.web.drawCfg);
 const choices=async()=>{await page.evaluate(()=>new Promise(res=>setTimeout(res,700)));return (await page.evaluate(()=>reports.splice(0))).map(s=>JSON.parse(s)).filter(o=>o.role==='choice'&&o.text);};
 assert.deepEqual((await choices()).map(o=>o.color),['5a3c2e']);
 await page.evaluate(()=>{document.querySelector('#g').style.color='#ff859d';});
 assert.deepEqual((await choices()).map(o=>o.color),['ff859d'],'the hover colour goes to the reader');
});
