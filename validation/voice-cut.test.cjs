// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31 the line's voice can be cut by hand on the lookup card before + Anki. Service: the recording is offered whole with the range
   MeguLit would take, and the piece that comes back is what the card gets. Page (headless Edge, the real reader page, the service
   stubbed): edges by mouse and keyboard, back to the automatic range, nothing sent while it stands, nothing shown without a voice. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {trimWav,parse,wav}=require('../core/voice-trim.cjs'),{Reader}=require('../services/reader.cjs'),{Anki}=require('../core/anki.cjs');
const store=require('../services/store.cjs'),media=require('../core/anki-media-cache.cjs'),gv=require('../services/game-voice.cjs');
const RATE=22050,LINE='また会えたね';
/* 0.45 s of the scene, 1.2 s of voice, then music under the open line */
function recording(){
 const samples=new Int16Array(Math.round(RATE*4));
 for(let i=0;i<samples.length;i++){const s=i/RATE,voice=s>=.45&&s<1.65;samples[i]=Math.round((voice?9000*Math.sin(2*Math.PI*900*s)*(.6+.4*Math.sin(2*Math.PI*6*s)):0)+60*Math.sin(2*Math.PI*110*s));}
 return wav(samples,RATE);
}
const seconds=data=>{const w=parse(Buffer.from(data,'base64'));return w.samples.length/w.rate;};

function rig(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-voice-cut-')),db=store.openStore(root),stored=[];
 t.after(()=>{db.close();gv._reset();fs.rmSync(root,{recursive:true,force:true,maxRetries:5});});
 t.mock.method(Anki.prototype,'prepareModel',async()=>({available:['Word','Meaning','Sentence','SentenceAudio'],owned:true}));
 t.mock.method(Anki.prototype,'findScopedNotes',async()=>[]);
 t.mock.method(Anki.prototype,'call',async function(c,action,params){if(action==='storeMediaFile'){stored.push(params);media.write(this.mediaDir,params.filename,params.data);return params.filename;}return {addNote:14,findNotes:[],createDeck:1}[action];});
 const whole=recording(),auto=trimWav(whole,LINE),config={ankiGameMedia:true,ankiAudio:false,ankiVoiceIsolate:false,ankiDeck:'test',ankiModel:'test'};
 const state={hookActive:true,hookSequence:8,hookSource:LINE};
 const reader=Object.assign(Object.create(Reader.prototype),{root,gameId:null,runtime:{config:()=>config,emit(){},learning:()=>({word:async()=>({sentence:LINE,base:'会う',surface:'会え',reading:'あう',meaning:'meet',pitch:[]})})},
  gal:{hooks:{state},gameFrame:async()=>'',gameMedia:async()=>({matched:true,audio:{data:auto.data.toString('base64'),whole:{data:whole.toString('base64'),from:auto.from,to:auto.to}}})},
  sentenceTranslation:()=>({translation:'',translationSource:''}),prepareMiningModel:async()=>{},invoke:async()=>({entries:[]})});
 return {root,reader,config,whole,auto,state,mine:args=>reader.v4('anki',{text:LINE,start:2,end:4,...args}),clips:()=>stored.filter(m=>m.filename.startsWith('megulit_g_')),dir:media.dirFor(root)};
}
test('the automatic range is named within the whole recording',()=>{
 const t=trimWav(recording(),LINE);
 assert.ok(Math.abs(t.to-t.from-t.seconds)<.001);assert.ok(t.from>=.2&&t.from<=.45&&t.to>=1.65&&t.to<2.1,JSON.stringify([t.from,t.to]));
});
test('the bridge clip keeps the whole recording beside the part it was cut to',async()=>{
 const {GalNative}=require('../core/gal-native.cjs'),whole=recording().toString('base64'),gal=Object.create(GalNative.prototype);
 Object.assign(gal,{lines:[{text:LINE,at:Date.now()-3000}],send(message){setImmediate(()=>gal.mediaPending.get(message.id)({voiced:true,wav:whole}));}});
 const {audio}=await gal.gameMedia(LINE,Date.now(),false);
 assert.equal(audio.whole.data,whole);assert.ok(Math.abs(seconds(audio.data)-(audio.whole.to-audio.whole.from))<.001);assert.ok(seconds(audio.data)<seconds(whole)-1);
});
test('the piece cut by hand is the card\'s voice, and the review does not replace it',async t=>{
 const {reader,whole,auto,mine,clips,dir}=rig(t);
 assert.deepEqual(await reader.v4('ankiVoice',{text:LINE,peek:true}),{voiced:true});
 const voice=await reader.v4('ankiVoice',{text:LINE});
 assert.equal(voice.data,whole.toString('base64'));assert.equal(voice.mime,'audio/wav');assert.deepEqual([voice.from,voice.to],[auto.from,auto.to]);
 const piece=wav(parse(whole).samples.slice(Math.round(RATE*.4),Math.round(RATE*1.1)),RATE).toString('base64');
 await mine({voiceCut:{id:voice.id,data:piece}});
 assert.deepEqual(clips().map(c=>c.data),[piece]);assert.ok(media.isScript(dir,clips()[0].filename));
});
test('left alone, a card is made as before; a piece needs the held voice of this very line',async t=>{
 const {reader,auto,mine,clips,state}=rig(t),voice=await reader.v4('ankiVoice',{text:LINE});
 await mine();assert.deepEqual(clips().map(c=>c.data),[auto.data.toString('base64')]);
 const piece=wav(new Int16Array(RATE),RATE).toString('base64');
 await assert.rejects(mine({voiceCut:{id:'someone else',data:piece}}),/VOICE_CUT_EXPIRED/);
 await assert.rejects(mine({voiceCut:{id:voice.id,data:'bm90IGEgd2F2'}}),/VOICE_CUT_EXPIRED/);
 state.hookSource='別の台詞です';state.hookSequence=9;
 await assert.rejects(reader.v4('anki',{text:state.hookSource,start:0,end:1,voiceCut:{id:voice.id,data:piece}}),/VOICE_CUT_EXPIRED/);
 assert.equal(clips().length,1);
});
test('no voice is offered with the game sound turned off, for a dictionary word, or for a silent line',async t=>{
 const {reader,config}=rig(t);
 assert.deepEqual(await reader.v4('ankiVoice',{text:LINE,dictionary:true}),{});
 reader.gal.gameMedia=async()=>null;assert.deepEqual(await reader.v4('ankiVoice',{text:LINE}),{});
 config.ankiGameMedia=false;assert.deepEqual(await reader.v4('ankiVoice',{text:LINE}),{});
});
/* the recording goes through the bridge's pipe and is cut on the service's own thread, which also answers the lookups */
test('five words looked up in one line fetch its voice once; the next line drops it',async t=>{
 const {reader,mine,clips,state,auto}=rig(t),media=reader.gal.gameMedia;let asked=0;
 reader.gal.gameMedia=async()=>{asked++;await new Promise(r=>setTimeout(r,20));return {...await media(),settled:true};};
 const looks=[];for(let i=0;i<5;i++)looks.push(reader.v4('ankiVoice',{text:LINE,start:i,end:i+1,peek:true}));
 assert.deepEqual(await Promise.all(looks),Array(5).fill({voiced:true}));
 for(let i=0;i<5;i++)await reader.v4('ankiVoice',{text:LINE,start:i,end:i+1,peek:true});
 assert.ok((await reader.v4('ankiVoice',{text:LINE})).data);await reader.v4('ankiVoice',{text:LINE});await mine();
 assert.equal(asked,1);assert.deepEqual(clips().map(c=>c.data),[auto.data.toString('base64')]);
 assert.equal(reader.cardVoices.size,1,'one recording is held');
 require('../services/line-voice.cjs').next(reader,9);assert.equal(reader.lineTake,null);
 state.hookSequence=9;await reader.v4('ankiVoice',{text:LINE,peek:true});assert.equal(asked,2,'the same words said again are another line');
});
test('a line still being spoken is asked again for the whole voice; a finished silent line never again',async t=>{
 const {reader}=rig(t),media=reader.gal.gameMedia;let asked=0,settled=false,voiced=true;
 reader.gal.gameMedia=async()=>{asked++;return voiced?{...await media(),settled}:{matched:true,audio:null,settled};};
 await reader.v4('ankiVoice',{text:LINE,peek:true});await reader.v4('ankiVoice',{text:LINE,peek:true});assert.equal(asked,1);
 settled=true;await reader.v4('ankiVoice',{text:LINE});await reader.v4('ankiVoice',{text:LINE});assert.equal(asked,2);
 voiced=false;settled=false;reader.lineTake=null;asked=0;
 for(let i=0;i<5;i++)assert.deepEqual(await reader.v4('ankiVoice',{text:LINE,peek:true}),{});assert.equal(asked,1);
 settled=true;reader.lineTake.at-=5000;for(let i=0;i<3;i++){await reader.v4('ankiVoice',{text:LINE,peek:true});reader.lineTake.at-=60000;}
 assert.equal(asked,2,'silent and over: remembered');
});
test('the bridge tells when a line is over: its voice ended, it stayed silent, or the next one is on',async()=>{
 const {GalNative}=require('../core/gal-native.cjs');
 const ask=async(age,wav,later)=>{const gal=Object.create(GalNative.prototype);Object.assign(gal,{lines:[{text:LINE,at:Date.now()-age},...(later?[{text:'次',at:Date.now()-10}]:[])],send(m){setImmediate(()=>gal.mediaPending.get(m.id)({voiced:!!wav,wav}));}});return (await gal.gameMedia(LINE,Date.now(),false)).settled;};
 const samples=parse(recording()).samples,part=s=>wav(samples.slice(0,Math.round(RATE*s)),RATE).toString('base64');
 assert.equal(await ask(1500,part(1.95)),false,'still speaking');assert.equal(await ask(1500,part(1.95),true),true);
 const long=new Int16Array(RATE*6);long.set(samples.slice(0,RATE*2));assert.equal(await ask(5500,wav(long,RATE).toString('base64')),true);
 assert.equal(await ask(1000,''),false);assert.equal(await ask(4500,''),true);
});
test('the longest piece the page sends fits into a request to the service',()=>{
 const server=fs.readFileSync(path.join(__dirname,'../services/server.cjs'),'utf8'),page=fs.readFileSync(path.join(__dirname,'../web/reader/modules/voice-cut.js'),'utf8');
 const lineLimit=new Function('MAX_IMAGES','IMAGES_BYTES',server.slice(server.indexOf('const LINE='),server.indexOf('/* a line too long'))+'return lineLimit;')(6,1e6);
 const bytes=44+Number(/BYTES=(\d+)/.exec(page)[1]),request={action:'reader_message',message:{type:'v4',action:'anki',args:{text:LINE,aiNote:{text:'x'.repeat(2000)},voiceCut:{id:'x'.repeat(36),data:'A'.repeat(Math.ceil(bytes/3)*4)}}}};
 assert.ok(JSON.stringify({id:1,request}).length<lineLimit(request));
 assert.equal(lineLimit({action:'reader_message',message:{type:'v4',action:'word',args:{}}}),512*1024,'other messages keep their limit');
});

/* ---- the page ---- */
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
const WEB=path.join(__dirname,'..','web'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const WORD={surface:'会え',start:2,end:4,morphology:{base:'会う',reading:'あう',wordClass:'動詞'},entries:[{id:9,spellings:['会う'],readings:['あう'],pos:['動詞'],definitions:['见面；遇见']}]};
const stub=voice=>`<script>window.sent=[];window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};if(r.action==='reader_bootstrap')return {engines:[],native:{}};
  if(r.action==='reader_message'){const m=r.message||{};
   if(m.type==='learningRequest')return {replies:[{method:'learningDeliver',args:[m.id,${JSON.stringify(WORD)}]}]};
   if(m.type==='v4'){if(m.action==='anki'||m.action==='ankiVoice')sent.push(m);
    const value=m.action==='ankiVoice'?(m.args.peek?{voiced:window.voiced!==false}:${JSON.stringify(voice)}):m.action==='anki'?(window.ankiAnswer||{id:7}):m.action==='word'?{surface:'会え',reading:'あう',pitch:[],pitchSource:'dict'}:{};
    return {replies:[{method:'v4Deliver',args:[m.id,value,'']}]};}
   return {replies:[]};}
  return {};}return null;}};</script>`;
const TYPES={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'};
test('the wave on the lookup card: drag, keys, back to automatic, and what + Anki sends',{skip:!hasEdge&&'Edge not installed',timeout:120000},async t=>{
 const {openReaderHost}=require('./helpers/novel-reader-test.cjs'),{startEdge}=require('./library-views-perf.cjs');
 const whole=recording(),auto=trimWav(whole,LINE),voice={id:'held',data:whole.toString('base64'),mime:'audio/wav',from:auto.from,to:auto.to};
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-voice-cut-page-'));
 const server=http.createServer((req,res)=>{const rel=decodeURIComponent(new URL(req.url,'http://x').pathname),file=path.join(WEB,rel);if(!file.startsWith(WEB)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
  let data=fs.readFileSync(file);if(rel==='/reader/index.html')data=Buffer.from(String(data).replace('<head>','<head>'+stub(voice)));res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});res.end(data);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const cdp=await startEdge(path.join(temp,'edge'));
 t.after(async()=>{try{await cdp.stop();}finally{server.close();await sleep(300);fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:150});}});
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await openReaderHost(cdp,`http://127.0.0.1:${server.address().port}/reader/index.html`);
 const ev=text=>cdp.evaluate(text),until=async(text,label)=>{for(let i=0;i<200;i++){if(await ev(text))return;await sleep(50);}throw Error('timed out: '+label);};
 await ev(`window.__megulitMode.set('translation');document.body.classList.add('megulit-gal-bound');window.__megulitChinese.galStatus({bound:true});1`);await sleep(500);
 /* the same place of the same line again would close the card, so every opening is another line */
 let opened=0;const open=async()=>{const text=LINE+'よ'.repeat(opened++);await ev(`window.__megulitChinese.closeSelection?.();document.querySelectorAll('.megulit-selection-card').forEach(c=>c.remove());window.__megulitChinese.lookupAt({text:'${text}',position:2,rects:[{left:700,top:800,right:900,bottom:840,width:200,height:40}]});1`);await until("!!document.querySelector('.megulit-selection-card .megulit-anki-button')",'the card');};
 const range=()=>ev("[...document.querySelectorAll('.megulit-voice-cut-edge')].map(e=>Number(e.getAttribute('aria-valuenow')))");
 const press=async(key,modifiers=0)=>{for(const type of ['keyDown','keyUp'])await cdp.send('Input.dispatchKeyEvent',{type,key,code:key,modifiers,windowsVirtualKeyCode:{ArrowLeft:37,ArrowRight:39}[key]});};
 const made=async()=>{await ev("document.querySelector('.megulit-anki-button').click(),1");await until("sent.some(m=>m.action==='anki')",'+ Anki');return ev("sent.filter(m=>m.action==='anki').at(-1).args.voiceCut||null");};

 await ev('window.voiced=false,1');await open();await sleep(600);
 assert.equal(await ev("document.querySelectorAll('.megulit-voice-cut-button,.megulit-voice-cut').length"),0,'a line without a voice shows nothing');
 await ev('window.voiced=true,1');await open();await until("!!document.querySelector('.megulit-voice-cut-button')",'the button');
 assert.equal(await ev("!!document.querySelector('.megulit-voice-cut')"),false,'closed until it is asked for');
 const bar=await ev("(()=>{const r=s=>document.querySelector('.megulit-selection-card '+s).getBoundingClientRect(),c=r('header'),a=r('.megulit-anki-button'),v=r('.megulit-voice-cut-button');return {whole:[...document.querySelectorAll('.megulit-selection-card .megulit-card-bar span')].every(s=>s.scrollWidth<=s.clientWidth||!s.offsetWidth),inside:a.right<=c.right&&v.left>=c.left,apart:v.right<=a.left,round:Math.round(v.width)+'x'+Math.round(v.height)};})()");
 assert.deepEqual(bar,{whole:true,inside:true,apart:true,round:'28x28'});
 await ev("document.querySelector('.megulit-voice-cut-button').click(),1");await until("document.querySelectorAll('.megulit-voice-cut-edge').length===2",'the wave');await sleep(200);
 const start=await range();assert.ok(Math.abs(start[0]-auto.from)<.02&&Math.abs(start[1]-auto.to)<.02,JSON.stringify(start));
 assert.ok(await ev("(()=>{const c=document.querySelector('.megulit-voice-cut canvas');return c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(v=>v)})()"),'the wave is drawn');
 if(process.env.MEGULIT_SHOT)fs.writeFileSync(process.env.MEGULIT_SHOT,Buffer.from((await cdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'));

 const at=await ev("(()=>{const r=document.querySelector('[data-edge=to]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()");
 await cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',...at,button:'left',clickCount:1});
 for(const by of [15,30,45])await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:at.x+by,y:at.y+60,button:'left',buttons:1});
 await cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:at.x+45,y:at.y+60,button:'left',clickCount:1});
 const dragged=await range();assert.equal(dragged[0],start[0]);assert.ok(dragged[1]>start[1]+.05,JSON.stringify(dragged));
 assert.ok(await ev("!!document.querySelector('.megulit-selection-card')"),'letting go outside the wave does not close the card');
 await ev("document.querySelector('[data-edge=from]').focus(),1");await press('ArrowRight');await press('ArrowRight',8);
 const keyed=await range();assert.ok(Math.abs(keyed[0]-start[0]-.12)<.011,JSON.stringify(keyed));
 await ev("document.querySelector('[data-edge=from]').dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true})),1");
 const crossed=await range();assert.ok(crossed[0]<crossed[1],'the edges do not cross');
 await ev("document.querySelector('.megulit-voice-cut-reset').click(),1");assert.deepEqual(await range(),start);
 assert.equal(await made(),null,'the automatic range goes the way it always went');

 await ev('sent.length=0;1');
 await open();await until("!!document.querySelector('.megulit-voice-cut-button')",'the button again');await ev("document.querySelector('.megulit-voice-cut-button').click(),1");await until("document.querySelectorAll('.megulit-voice-cut-edge').length===2",'the wave again');
 await ev("document.querySelector('[data-edge=to]').focus(),1");await press('ArrowLeft',8);await press('ArrowLeft',8);
 await ev("window.ankiAnswer={queued:'1',waiting:1},1");
 const [from,to]=await range(),sentVoice=await made();
 assert.equal(sentVoice.id,'held');assert.ok(Math.abs(seconds(sentVoice.data)-(to-from))<.02);
 const loud=parse(Buffer.from(sentVoice.data,'base64')).samples;assert.ok(Math.max(...loud.slice(0,40000).map(Math.abs))>5000,'the piece holds the voice');
 await until("/先替你存着/.test(document.querySelector('.megulit-v4-status').textContent)",'the card says it is kept');
 assert.equal(await ev("document.querySelectorAll('.megulit-voice-cut,.megulit-voice-cut-button').length"),0,'done once the card is made');
});
