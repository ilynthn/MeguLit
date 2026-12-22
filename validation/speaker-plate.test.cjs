// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
/* Only explicit replacement and combined-message paths can request a reader plate.
   Replays: KiriKiri (死に逝く君、館に芽吹く憎悪 integration run, names on side streams, fixtures/games/shiniyuku) and NeXAS
   (アイキス3 sexy: the script names the speaker of a hooked line). The plate itself: the real reader page in headless Edge.
   Set MEGULIT_SPEAKER_PLATE_SHOTS=<folder> for screenshots. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),os=require('node:os'),path=require('node:path');
const {setTimeout:sleep}=require('node:timers/promises');
const {HookNative}=require('../core/hook-native.cjs'),Profiles=require('../core/profiles/index.cjs');
const FIX=path.join(__dirname,'fixtures','games','shiniyuku','integration-20261126.hook-events.txt');

/* the KiriKiri run's dialogue lines and side-stream names on the log's own clock (same reading as aux-speaker-replay.test.cjs) */
function kirikiriEvents(){const rows=fs.readFileSync(FIX,'utf8').split(/\r?\n/).filter(Boolean).map(l=>({t:Date.parse(l.slice(0,24)),l:l.slice(25)}));const out=[];
 for(let i=0;i<rows.length;i++){const {t,l}=rows[i];const m=/^choice aux (\S+) role=\S* added=.* text=(".*")$/.exec(l);
  if(m){out.push({t,aux:{sourceName:m[1],role:0,text:JSON.parse(m[2])}});continue;}
  if(!/^source chars=/.test(l))continue;
  const before=/^script noise line kept (".*")$/.exec(rows[i-1]?.l||'');let text=before&&JSON.parse(before[1]);
  if(!text)for(let j=i+1;j<rows.length&&!text;j++){const r=/^translation guard retry chain (".*")$/.exec(rows[j].l);if(r)text=JSON.parse(r[1]);}
  out.push({t,line:text});}
 return out;}

function rig(engine,hiding,settings){let clock=0;const out=[];const h=Object.create(HookNative.prototype);
 Object.assign(h,{state:{hookSequence:0},now:()=>clock,trace(){},clearChoices(){},emit(){},palFlush(){},artCandidate(){},textEffectsFrame(){},recoverPageAside(){return false;},requestChoices(){},
  notify(p){h.state={...h.state,...p};out.push(p);}});
 /* KiriKiri: a game with a seed of its own (the engine file's advice for a game nobody calibrated is not part of the kernel rule) */
 const base=engine==='kirikiri'?require('./helpers/kirikiri-seeded.cjs').seeded():Profiles.profileFor({engine});h.profile=settings?{...base,hide:{...base.hide,...settings.hide}}:base;h.enabled=hiding;
 const settle=t=>{if(h.nameLateTimer&&t-h.lateArmedAt>=60){clearTimeout(h.nameLateTimer);h.nameLateTimer=null;h.resolveLateName();}};
 const step=e=>{settle(e.t);clock=e.t;const armed=!!h.nameLateTimer;if(e.aux)h.auxText(e.aux);else h.emitSource(e.line,'live');if(!armed&&h.nameLateTimer)h.lateArmedAt=e.t;};
 /* what the reader ends up with per line: its speaker and whether it draws the plate (on the line, or with the late name) */
 const lines=()=>{const L=[];for(const p of out){if(typeof p.hookSource==='string')L.push({text:p.hookSource,speaker:p.hookSpeaker||'',plate:p.hookSpeakerPlate===true,sequence:p.hookSequence});
  else if(p.hookSpeakerLate){const x=L.find(l=>l.sequence===p.hookSpeakerLate);if(x&&!x.speaker){x.speaker=p.hookSpeaker;x.plate=p.hookSpeakerPlate===true;}}}return L;};
 return {h,step,finish:()=>settle(Infinity),lines};}

const layers=fs.readdirSync(path.join(__dirname,'../core/profiles/engines')).filter(f=>f.endsWith('.cjs')).map(f=>path.basename(f,'.cjs'));
for(const engine of ['unknown',...layers])test(engine+' default: the game owns the plate and only the dialogue reaches the reader',()=>{
 const r=rig(engine,true),h=r.h;
 r.step({line:'【葵】「おはよう」',t:5000});r.finish();
 const p=h.engineDrawProfile(),cfg=require('../core/engine-draw.cjs').settings(p);
 assert.equal(cfg.names,undefined);
 assert.equal((cfg.sourceHide||0)&2,0);
 assert.ok(!cfg.hideNames&&!cfg.unityNameHide&&!cfg.renpyNameHide&&!cfg.embedAll);
 assert.deepEqual(r.lines().map(l=>[l.text,l.speaker,l.plate]),[['「おはよう」','葵',false]]);
});

for(const order of ['source first','cells first'])test('KAG: compensate only a confirmed hidden inline name, '+order,()=>{
 const {formatChars}=require('../core/text-paths.cjs');
 const r=rig('kirikiri',true),h=r.h,events=[];
 Object.assign(h,{target:{pid:42},ensureEngineDraw(){},drawLog(){},emit(m){if(m.type==='hookCharRects')events.push(m);}});
 const line='【葵】「明日」',cells=(text,hidden,id=5,ruby)=>h.charRects(formatChars({
  engine:'krkr',line:id,hidden,sw:1280,sh:720,text,ruby,rects:[...text.replace(/\n/g,'')].map((_,i)=>[60+24*i,540,24,24])
 }));
 const say=()=>r.step({line,t:5000});
 if(order==='source first'){say();assert.equal(h.state.hookSpeakerPlate,false,'a hook prefix alone cannot prove the name was hidden');}
 cells('【葵】\n「明日」',true,5,[[1,1,'あおい'],[4,2,'あした']]);
 if(order==='cells first')say();
 assert.deepEqual([h.state.hookSource,h.state.hookSpeaker,h.state.hookSpeakerPlate],['「明日」','葵',true]);
 assert.deepEqual([events[0].text,events[0].rects[0],events[0].ruby],['「明日」',[132,540,24,24],[[1,2,'あした']]]);
 cells('',false,4);assert.equal(h.state.hookSpeakerPlate,true,'an older clear does not release this run');
 cells(line,false);assert.equal(h.state.hookSpeakerPlate,false,'the game drew the row again');
 cells(line,true);assert.equal(h.state.hookSpeakerPlate,true);
 cells('',false);assert.equal(h.state.hookSpeakerPlate,false,'the row was cleared');
 cells('【葵】「昨日」',true,6);assert.equal(h.state.hookSpeakerPlate,false,'same actor in a different row');
 cells('「明日」',true,7);assert.equal(h.state.hookSpeakerPlate,false,'separate name plate');
});

for(const [engine,sourceName,text] of [
 ['catsystem2','EmbedToMeCS2_DrawPreserve','「おはよう」'],
 ['yuris','EmbedYURISMessage','（これでいい）'],
 ['yuris','EmbedYURIS6','「おはよう」']
])test(sourceName+' splits the name from the actual dialogue at the source',()=>{
 const r=rig(engine,true),h=r.h,raw='葵'+text;
 h.sourceRuby=new Map([[raw,[[text[1],text[1]]]]]);
 h.emitSource(raw,'live','',0,{type:'hookSource',sourceName});
 assert.deepEqual(r.lines().map(l=>[l.text,l.speaker,l.plate]),[[text,'葵',false]]);
 assert.deepEqual(h.state.hookSourceRuby,[[text[1],text[1]]]);
});

test('OCR keeps a marked actor out of the line without treating an unmarked quotation as a name',()=>{
 for(const [raw,text,actor] of [['【葵】「大丈夫？」','「大丈夫？」','葵'],['本の題は「海」','本の題は「海」','']]){
  const r=rig('unknown',true);
  r.h.emitSource(raw,'ocr','',0,{type:'hookSource',origin:'ocr'});
  assert.deepEqual(r.lines().map(l=>[l.text,l.speaker,l.plate]),[[text,actor,false]]);
 }
});

test('switching replacement while a line is on screen changes just the plate and the font name request',async()=>{
 const {h,step}=rig('kirikiri',true),sent=[];
 h.send=m=>sent.push(m);h.stop=h.capGiveWay=h.drawSync=()=>{};
 h.setGlyphExtras({names:true});
 step({line:'【葵】「おはよう」',t:5000});
 for(const hookHideNames of [true,false]){
  h.configure({hookHideNames,bindEnabled:false,hookProfile:'off'},{});
  await Promise.resolve();
  assert.deepEqual([h.state.hookSource,h.state.hookSpeaker,h.state.hookSpeakerPlate],['「おはよう」','葵',hookHideNames]);
  assert.deepEqual(sent.at(-1),{type:'glyphExtras',names:hookHideNames});
 }
});

test('a title quoted in narration stays clickable in full, even with a speaker on the message',()=>{
 const bridge={galStatus(){}},document={documentElement:{},head:{append(){}},createElement:()=>({})};
 require('node:vm').runInNewContext(fs.readFileSync(path.join(__dirname,'../web/reader/modules/hook-reader.js'),'utf8'),
  {document,window:{__megulitChinese:bridge},MutationObserver:class {observe(){}}});
 const line='本の題は「海」';
 for(const hookSpeaker of ['','葵']){
  const shown=bridge.splitDialogue(line,{hookSpeaker});
  assert.deepEqual([shown.text,shown.name],[line,hookSpeaker]);
 }
});

for(const replace of [false,true])test('KiriKiri side streams keep early and late speakers separate, replacement='+replace,()=>{
 const r=rig('kirikiri',true);r.h.preferences={hookHideNames:replace};for(const e of kirikiriEvents())r.step(e);r.finish();const L=r.lines();
 const named=L.filter(l=>l.speaker);assert.ok(named.length>=5,'the run names its speakers: '+named.length);
 for(const l of named){assert.ok(!l.text.startsWith(l.speaker),l.text);assert.equal(l.plate,replace,'plate for '+JSON.stringify(l));}
 assert.ok(named.some(l=>/^「ここは/.test(l.text)&&l.speaker==='美亜'),'a name drawn after its line (late) remains in the metadata');
 for(const l of L.filter(l=>!l.speaker))assert.equal(l.plate,false,'no plate without a speaker: '+l.text);});

test('KiriKiri replay: read mode (the game keeps its text), embed (the game draws the translation) and an engine that declares its name channel get no plate',()=>{
 const read=rig('kirikiri',false);for(const e of kirikiriEvents())read.step(e);read.finish();
 assert.ok(read.lines().some(l=>l.speaker),'speakers are still known');
 assert.ok(read.lines().every(l=>!l.plate),'read mode: the game shows the name');
 const kept=rig('kirikiri',true,{hide:{nameChannel:'inline',nameBrackets:'【】'}});for(const e of kirikiriEvents())kept.step(e);kept.finish();
 assert.ok(kept.lines().some(l=>l.speaker)&&kept.lines().every(l=>!l.plate),'inline with its brackets: the hide keeps the game\'s plate, no second name');
 for(const hide of [{nameChannel:'stream'},{nameChannel:'script'},{nameChannel:'font'},{nameChannel:'inline'}]){const r=rig('kirikiri',true,{hide});for(const e of kirikiriEvents())r.step(e);r.finish();
  assert.ok(r.lines().filter(l=>l.speaker).every(l=>!l.plate),JSON.stringify(hide)+': an undeclared hide never implies replacement');}
 const embed=rig('kirikiri',true);embed.h.route='embed';for(const e of kirikiriEvents())embed.step(e);embed.finish();
 assert.ok(embed.lines().every(l=>!l.plate),'embed: the game draws the translation and its own name');});

/* the NeXAS bridge of speaker-colors.test.cjs: a real HookNative fed hookSource messages, the script naming the speaker */
function bridge(t,hiding){const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'speaker-plate-hook-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const events=[],child=new EventEmitter();let clock=100000;
 for(const name of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(root,name),'synthetic component, never executed');
 child.stdout=new PassThrough();child.stdin=new PassThrough();child.pid=undefined;
 const h=new HookNative({native:root,hook:root,logs:root},m=>events.push(m),()=>child,()=>clock);
 h.trace=()=>{};h.drawSync=()=>{};
 t.mock.method(HookNative,'syncShippedHook',()=>{});t.mock.method(HookNative,'fetchRuntimeDump',()=>{});
 h.profile=Profiles.profileFor({engine:'nexas'});h.preferences={hookProfile:'read'};h.wanted=true;
 h.start({pid:123,hwnd:'123',name:'Aikiss3.exe',started:'1795280000000'});h.enabled=hiding;
 t.after(async()=>{child.stdout.end();h.process=null;await h.stop();});
 const lines=[];return {h,lines,send:async m=>{clock+=1500;h.enabled=hiding;child.stdout.write(JSON.stringify(m)+'\n');await new Promise(r=>setImmediate(r));
  lines.push([h.state.hookSource,h.state.hookSpeaker||'',h.state.hookSpeakerPlate===true]);}};}

test('NeXAS: the script names a live line without adding a speaker to the dialogue or painting a second name',async t=>{
 const said={'「わたしはアヤメちゃん」':'アヤメ','「誰だ？」':'蓮'};
 for(const hiding of [true,false]){const {h,send,lines}=bridge(t,hiding);
  h.originalText={kind:'original',resolve:text=>said[text]?{status:'exact',indices:[0],speaker:said[text]}:null};
  for(const text of ['「わたしはアヤメちゃん」','窓の外は雨だ。','「誰だ？」'])await send({type:'hookSource',sourceName:'NeXAS4',sourceCode:'HSX0@1FA4F0',text,hookActive:true});
  assert.deepEqual(lines,[['「わたしはアヤメちゃん」','アヤメ',false],['窓の外は雨だ。','',false],['「誰だ？」','蓮',false]],'hiding='+hiding);}});

test('profile: hide.nameChannel is null by default and Ciel declares its bracketed names',()=>{
 assert.equal(Profiles.profileFor({}).hide.nameChannel,null);
 for(const e of ['kirikiri','nexas','artemis','catsystem2','cmvs','yuris']){const h=Profiles.profileFor({engine:e}).hide;assert.equal(h.nameChannel,null,e+': not declared yet, unchanged');assert.equal(h.nameBrackets,null);}
 assert.equal(Profiles.engineId('Ciel'),'ciel');const c=Profiles.profileFor({engine:'ciel'}).hide;assert.equal(c.nameChannel,'inline');assert.equal(c.nameBrackets,'【】');});

test('Ciel: the selected Ciel hook stream gives an unknown game the Ciel profile, the bridge gets the name brackets, no reader plate',()=>{
 const sent=[];const h=Object.create(HookNative.prototype);
 Object.assign(h,{process:{},state:{hookThreads:[]},trace(){},notify(v){h.state={...h.state,...v};},send:m=>sent.push(m),drawSync(){},syncEmbedMode(){},syncGlyphMode(){},leaveCheck(){},foreignPick:()=>true,unselectedChinese(){}});
 h.profile=Profiles.profileFor({exe:'C:/games/x/Taikimi.exe'});assert.equal(h.profile.engine,'unknown');
 assert.equal(h.bridgeProfile().nameBrackets,undefined,'an unknown engine: nothing for the GDI hide');
 h.learnEngine('Ciel');
 assert.equal(h.profile.engine,'ciel');assert.equal(h.bridgeProfile().nameBrackets,'【】','the GDI hide leaves the bracketed name to the plate');
 h.enabled=true;h.route='custom';assert.equal(h.speakerPlate('美咲'),false,'the game keeps its name plate: no second one from the reader');
 const k=Object.create(HookNative.prototype);k.profile=Profiles.profileFor({engine:'kirikiri'});k.enabled=true;k.route='custom';
 assert.equal(k.bridgeProfile().nameBrackets,undefined,'another engine: unchanged');assert.equal(k.speakerPlate('美咲'),false);
 k.preferences=h.preferences={hookHideNames:true};assert.equal(k.speakerPlate('美咲'),true);assert.equal(h.speakerPlate('美咲'),false);});

/* ---- the plate in the real reader page ---- */
const {startEdge}=require('./library-views-perf.cjs');
const web=path.join(__dirname,'..','web');
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2'};
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(f=>f&&fs.existsSync(f));
function stub(){return `<script>(${function(){
 localStorage.clear();window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{
  if(cmd!=='service')return null;const {action}=args.request;
  if(action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
  if(action==='reader_bootstrap')return {engines:[],native:{}};
  return action==='reader_message'?{replies:[]}:{};}};
}.toString()})();</script>`;}
async function waitFor(cdp,condition,timeout=8000){const end=performance.now()+timeout;do{if(await cdp.evaluate(condition).catch(()=>false))return;await sleep(50);}while(performance.now()<end);assert.fail(condition+' did not become true');}

test('reader: the plate shows the speaker just above the line in the line\'s colour, never moves the line, and goes with read mode or a closed game',{skip:!hasEdge&&'Edge is not installed',timeout:90000},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-speaker-plate-'));let cdp;
 const server=http.createServer((req,res)=>{const rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=path.join(web,rel);
  if(!file.startsWith(web+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
  const content=fs.readFileSync(file);res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'});res.end(rel==='/reader/index.html'?String(content).replace('<head>','<head>'+stub()):content);});
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));cdp=await startEdge(path.join(temp,'edge'));
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await openAppPage(cdp, 'reader', `http://127.0.0.1:${server.address().port}/reader/index.html`);
  await waitFor(cdp,'!!window.__megulitTextPosition',20000);
  await cdp.evaluate(`(()=>{const f=document.createElement('div');f.style.cssText='position:fixed;inset:0;z-index:-2147483647;pointer-events:none;background:linear-gradient(160deg,#3b2a35,#14161d)';document.body.prepend(f);
   const b=window.__megulitChinese;window.__megulitMode.set('translation');
   b.galLayout({readerX:400,readerY:560,readerWidth:787,readerHeight:140,clientX:100,clientY:40,clientWidth:1080,clientHeight:660});
   b.galStatus({bound:true,hookActive:true,dialogVisible:true});document.body.classList.add('megulit-gal-bound');})()`);
  /* the line's window (the hook reader) and the plate in it */
  const plate=()=>cdp.evaluate(`(()=>{const w=document.querySelector('.sentence-window.megulit-hook-reader'),t=w?.querySelector('.sentence-text');if(!w||!t)return {name:'',win:null};
   const wr=w.getBoundingClientRect(),tr=t.getBoundingClientRect(),win=[Math.round(wr.left),Math.round(wr.top),Math.round(wr.width),Math.round(wr.height)],text=[Math.round(tr.left),Math.round(tr.top)];
   const first=(t.querySelector('.char-token')||t).getBoundingClientRect();
   const p=document.querySelector('.mg-speaker-plate');if(!p)return {name:'',win,text};const r=p.getBoundingClientRect(),s=getComputedStyle(p);
   return {name:p.textContent,win,text,shown:r.width>10&&r.height>10&&r.top>=0&&s.visibility!=='hidden'&&s.display!=='none',above:r.bottom<=first.top+1&&r.bottom>=first.top-60,left:Math.round(r.left-first.left),color:s.color,position:s.position,size:parseFloat(s.fontSize)};})()`);
  const say=m=>cdp.evaluate(`window.__megulitChinese.galStatus(${JSON.stringify({hookSourceOrigin:'live',...m})})`);
  await say({hookSource:'「そうそう、美咲ちゃんの言うとおりだよ」',hookSpeaker:'千尋',hookSpeakerPlate:false,hookSequence:1});
  await waitFor(cdp,`!!document.querySelector('.megulit-hook-reader .sentence-text')?.textContent.includes('美咲ちゃん')`);await sleep(300);
  const before=await plate();assert.ok(before.win,'the line is on screen');assert.equal(before.name,'','no plate unless the core asks (the game shows its name)');
  const line2='「美咲も鷹也も、もう帰ろうよ」';
  await say({hookSource:line2,hookSpeaker:'千尋',hookSpeakerPlate:true,hookSequence:2});
  await waitFor(cdp,`!!document.querySelector('.mg-speaker-plate')`);await sleep(400);
  const withPlate=await plate();
  assert.equal(withPlate.name,'千尋');assert.ok(withPlate.shown,'drawn with a real size: '+JSON.stringify(withPlate));assert.equal(withPlate.position,'fixed');
  assert.ok(withPlate.above,'just above the line: '+JSON.stringify(withPlate));assert.equal(withPlate.left,0,'flush with the line\'s first character');
  assert.ok(withPlate.size>=14,'readable next to the line: '+withPlate.size);
  const shot=async name=>{const dir=process.env.MEGULIT_SPEAKER_PLATE_SHOTS;if(!dir)return;fs.mkdirSync(dir,{recursive:true});const s=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,name+'.png'),Buffer.from(s.data,'base64'));};
  await shot('speaker-plate-on');
  await say({hookSource:line2,hookSpeaker:'千尋',hookSpeakerPlate:false,hookSequence:3});await sleep(400);
  const without=await plate();assert.equal(without.name,'');
  assert.deepEqual([without.win,without.text],[withPlate.win,withPlate.text],'the line\'s window and text do not move or resize for the plate');
  await shot('speaker-plate-off');
  await say({hookSource:line2,hookSpeaker:'千尋',hookSpeakerPlate:true,hookSequence:4});await sleep(200);
  await cdp.evaluate(`document.documentElement.style.setProperty('--megulit-gal-line-color','#ff5ea8')`);
  assert.equal((await plate()).color,'rgb(255, 94, 168)','the line\'s (speaker\'s) colour');
  await cdp.evaluate(`window.__megulitChinese.galStatus({hookSpeakerPlate:false})`);await sleep(200);
  assert.equal((await plate()).name,'','read mode switched on with the line still up: the plate goes');
  await say({hookSource:'窓の外は雨だ。',hookSpeaker:'',hookSpeakerPlate:false,hookSequence:5});await sleep(200);
  assert.equal((await plate()).name,'','narration: no plate');
  await say({hookSource:'「誰だ？」',hookSpeaker:'',hookSequence:6});await say({hookSpeaker:'蓮',hookSpeakerLate:6,hookSpeakerPlate:true});await sleep(200);
  assert.equal((await plate()).name,'蓮','a speaker named late brings the plate');
  const vis=()=>cdp.evaluate(`getComputedStyle(document.querySelector('.mg-speaker-plate')).visibility`);
  await cdp.evaluate(`document.querySelector('.sentence-window.megulit-hook-reader').style.visibility='hidden'`);await sleep(400);
  assert.equal(await vis(),'hidden','the reader line hidden (placed text gone, asleep): no plate floating on its own');
  await cdp.evaluate(`document.querySelector('.sentence-window.megulit-hook-reader').style.visibility=''`);await sleep(400);
  assert.equal(await vis(),'visible','the line back: the plate back');
  await cdp.evaluate(`window.__megulitChinese.galStatus({hookSpeakerPlate:false})`);await sleep(200);
  assert.equal((await plate()).name,'','read mode: off');
  await cdp.evaluate(`window.__megulitChinese.galStatus({hookSpeakerPlate:true})`);await sleep(300);
  assert.equal((await plate()).name,'蓮','hide mode again with the line still up: the plate comes back');
  // Retail Utage intro: the game assigns one character-table RGB to both TMP components.
  const inks=[];
  for(const [seq,name,line,color] of [
   [7,'夢羽','「んしょっ……ばり重か～。ライト、ここでよかかな？」','#e44989'],
   [8,'古賀','「はい！　お二人とも、ありがとうございます」','#f05000'],
  ]){
   await say({hookSequence:seq,hookSource:line,hookSpeaker:name,hookSpeakerPlate:true,hookUseSpeakerColors:true,
    hookSourceColors:[{start:0,end:line.length,color}]});
   const glyphs='.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token';
   await waitFor(cdp,`[...document.querySelectorAll('${glyphs}')].map(g=>g.textContent).join('')===${JSON.stringify(line)}`);
   await waitFor(cdp,`getComputedStyle(document.querySelector('.mg-speaker-plate')).color===getComputedStyle(document.querySelector('${glyphs}')).webkitTextFillColor`);
   inks.push(await cdp.evaluate(`(()=>{const p=document.querySelector('.mg-speaker-plate');return [p.textContent,getComputedStyle(p).color,[...new Set([...document.querySelectorAll('${glyphs}')].map(n=>getComputedStyle(n).webkitTextFillColor))]]})()`));
   await shot('utage-'+seq);
  }
  assert.deepEqual(inks,[['夢羽','rgb(228, 73, 137)',['rgb(228, 73, 137)']],['古賀','rgb(240, 80, 0)',['rgb(240, 80, 0)']]]);
  // A synthetic game plate under the actual reader. The default response
  // comes from HookNative, including the flag under test.
  const r=rig('kirikiri',true),line='「明日もここで会おう」';
  r.step({t:5000,line:'【葵】'+line});
  await cdp.evaluate("(()=>{const n=document.createElement('div');n.textContent='葵';n.style.cssText='position:fixed;left:255px;top:444px;font:26px serif;color:white;background:#573749;border:1px solid #e6abb5;padding:4px 36px;border-radius:5px;pointer-events:none';document.body.prepend(n)})()");
  await say({...r.h.state,hookSequence:9,hookUseSpeakerColors:false,hookSourceColors:[]});
  await waitFor(cdp,"[...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token')].map(g=>g.textContent).join('')==="+JSON.stringify(line));
  await sleep(300);
  await shot('default-name');
  assert.equal((await plate()).name,'','no duplicate plate above the clickable body');
  await cdp.evaluate(`window.__megulitChinese.galStatus({type:'gameClosed',hookSource:null})`);await sleep(200);
  assert.equal(await cdp.evaluate(`document.querySelectorAll('.mg-speaker-plate').length`),0,'a closed game removes it');
 }finally{await cdp?.stop().catch(()=>{});await new Promise(r=>server.close(r));fs.rmSync(temp,{recursive:true,force:true});}});
