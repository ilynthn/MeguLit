// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
/* 2026-12-01 制服カノジョ3（制服女友3）, owner's 1130k run: the reader's Japanese took each speaker's colour from the game's character
   table (芹香 purple, 古賀 orange; core sends it as one inline span over the line, hookUseSpeakerColors), but the furigana and the
   translation stayed white, and Alt+T → 文字 → 颜色 → 分角色 kept saying 「还没认出说话的角色」. The speaker and the colour are already
   known for the line: the reader now paints the whole sentence (glyphs, furigana, translation) with that colour, the same way it
   paints a line the engine drew in one colour, and learns it for the work's 分角色 list. The real reader page in headless Edge.
   Set MEGULIT_UTAGE_COLOR_SHOTS=<folder> for screenshots. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),os=require('node:os'),path=require('node:path');
const {setTimeout:sleep}=require('node:timers/promises');
const {startEdge}=require('./library-views-perf.cjs');
const web=path.join(__dirname,'..','web');
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2'};
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(f=>f&&fs.existsSync(f));
const KEY='e'.repeat(64),menu='.megulit-cn-dialog[open]',box=`${menu} [data-text-speaker-colors] .mg-speakers`;
function stub(){return `<script>(${function(){
 localStorage.clear();window.__sent=[];window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{
  if(cmd!=='service')return null;const {action,message}=args.request;
  if(action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
  if(action==='ui_state')return {};
  if(action==='reader_bootstrap')return {engines:[],native:{}};
  if(action==='reader_message'){window.__sent.push(message);return {replies:[]};}
  return {};}};
}.toString()})();</script>`;}
async function waitFor(cdp,condition,timeout=8000){const end=performance.now()+timeout;do{if(await cdp.evaluate(condition).catch(()=>false))return;await sleep(50);}while(performance.now()<end);assert.fail(condition+' did not become true');}
const rgb=hex=>'rgb('+[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)).join(', ')+')';

/* lines of the game's opening (0001_intro), as core sends them for the Utage engine */
const LINES=[
 {name:'芹香',color:'#9f42e2',text:'「校内撮影久々過ぎるな。別に緊張してなんかないし！」',ruby:[['校内','こうない']],zh:'「好久没在校内拍摄了。我才没有紧张呢！」'},
 {name:'古賀',color:'#f05000',text:'「お疲れさまです。撮影機材の準備が整うまで、\n　みなさんは待機しててくださいね」',ruby:[['機材','きざい']],zh:'「辛苦了。在摄影器材准备好之前，请大家先待命。」'},
];

test('制服カノジョ3: furigana and translation take the speaker\'s colour of the Japanese, and 分角色 lists the speakers',{skip:!hasEdge&&'Edge is not installed',timeout:90000},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-utage-color-'));let cdp;
 const server=http.createServer((req,res)=>{const rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=path.join(web,rel);
  if(!file.startsWith(web+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
  const content=fs.readFileSync(file);res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'});res.end(rel==='/reader/index.html'?String(content).replace('<head>','<head>'+stub()):content);});
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));cdp=await startEdge(path.join(temp,'edge'));
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await openAppPage(cdp,'reader',`http://127.0.0.1:${server.address().port}/reader/index.html`);
  await waitFor(cdp,'!!window.__megulitTextPosition&&!!window.__megulitChinese?.speakerColorsReceived',20000);
  await cdp.evaluate(`(()=>{const f=document.createElement('div');f.style.cssText='position:fixed;inset:0;z-index:-2147483647;pointer-events:none;background:linear-gradient(160deg,#3b2a35,#14161d)';document.body.prepend(f);
   const b=window.__megulitChinese;window.__megulitMode.set('translation');
   b.galLayout({readerX:300,readerY:470,readerWidth:900,readerHeight:200,clientX:100,clientY:40,clientWidth:1080,clientHeight:660});
   b.galStatus({bound:true,hookActive:true,dialogVisible:true});document.body.classList.add('megulit-gal-bound');
   b.gameStyleStatus({type:'gameStyleStatus',gameStyleState:'speakers',gameStyleKey:'${KEY}',gameStyleSpeakers:{seen:{},user:{}}});})()`);
  const shot=async name=>{const dir=process.env.MEGULIT_UTAGE_COLOR_SHOTS;if(!dir)return;fs.mkdirSync(dir,{recursive:true});const s=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,name+'.png'),Buffer.from(s.data,'base64'));};
  const live='.sentence-window.megulit-hook-reader';
  const inks=[];let seq=20;
  for(const l of LINES){seq++;
   await cdp.evaluate(`window.__megulitChinese.galStatus(${JSON.stringify({hookSourceOrigin:'live',hookSequence:seq,hookSource:l.text,hookSpeaker:l.name,hookSpeakerPlate:true,
    hookUseSpeakerColors:true,hookSourceColors:[{start:0,end:l.text.length,color:l.color}],hookSourceRuby:l.ruby})})`);
   await waitFor(cdp,`[...document.querySelectorAll('${live} .sentence-text:not(.megulit-old-line) .char-token')].map(g=>g.textContent).join('').replace(/\\s/g,'')===${JSON.stringify(l.text.replace(/\s/g,''))}`);
   /* the translation row of the line (the translation module fills it from the service; here its text is given) */
   await cdp.evaluate(`(()=>{const w=document.querySelector('${live}');let o=w.querySelector('.megulit-cn-output');if(!o){const r=document.createElement('div');r.className='megulit-cn-row';o=document.createElement('span');o.className='megulit-cn-output';r.append(o);w.append(r);}o.dataset.state='ready';o.textContent=${JSON.stringify(l.zh)};})()`);
   await waitFor(cdp,`document.querySelector('${live} .sentence-text:not(.megulit-old-line)')?.dataset.megulitTyping!=='true'`);await sleep(150);
   await sleep(300);
   /* furigana as the reader marks it up (a ruby base carrying its reading, painted by ::before) over the line's first kanji; the
      reader may rebuild the sentence later, so it is measured at once */
   inks.push(await cdp.evaluate(`(()=>{const w=document.querySelector('${live}'),s=w.querySelector('.sentence-text:not(.megulit-old-line)'),g=s.querySelector('.char-token'),o=w.querySelector('.megulit-cn-output');
    let base=s.querySelector('.megulit-ruby-base[data-megulit-reading]');if(!base){const t=[...s.querySelectorAll('.char-token')].slice(1,3);base=document.createElement('span');base.className='megulit-ruby-base';base.dataset.megulitReading=${JSON.stringify(l.ruby[0][1])};t[0].before(base);base.append(...t);}
    return {glyph:getComputedStyle(g).webkitTextFillColor,ruby:getComputedStyle(base,'::before').webkitTextFillColor,translation:getComputedStyle(o).color};})()`));
   await shot('utage-'+l.name);
  }
  assert.deepEqual(inks,LINES.map(l=>({glyph:rgb(l.color),ruby:rgb(l.color),translation:rgb(l.color)})),'Japanese, furigana and translation in the speaker\'s colour');

  /* Alt+T → 文字 → 颜色 → 分角色 */
  const key={code:'KeyT',key:'t',modifiers:1,windowsVirtualKeyCode:84};
  await cdp.send('Input.dispatchKeyEvent',{type:'rawKeyDown',...key});await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',...key});
  await waitFor(cdp,`!!document.querySelector('${menu} [data-menu-key=text]')`);
  await cdp.evaluate(`document.querySelector('${menu} [data-menu-key=text]').click()`);
  await waitFor(cdp,`[...document.querySelectorAll('${menu} [data-menu-category=text] .mg-subtabs > button')].some(b=>b.textContent.trim()==='颜色')`);
  await cdp.evaluate(`[...document.querySelectorAll('${menu} [data-menu-category=text] .mg-subtabs > button')].find(b=>b.textContent.trim()==='颜色').click()`);
  await waitFor(cdp,`!!document.querySelector('${box}')&&document.querySelector('${box}').getBoundingClientRect().height>0`);
  const panel=await cdp.evaluate(`(()=>{const b=document.querySelector('${box}'),say=b.querySelector('.mg-speakers-say');return {state:b.dataset.state,say:say.hidden?'':say.textContent,rows:[...b.querySelectorAll('.mg-speaker')].map(r=>[r.dataset.name,r.querySelector('input').value])};})()`);
  await cdp.evaluate(`document.querySelector('${box}')?.scrollIntoView({block:'center'})`);await sleep(200);await shot('utage-speakers');
  assert.deepEqual(panel,{state:'list',say:'',rows:LINES.map(l=>[l.name,l.color])},'分角色 lists the recognised speakers in the game\'s colours');
  await waitFor(cdp,`window.__sent.some(m=>m.type==='speakerColorsSave'&&m.key==='${KEY}'&&m.table?.seen?.['芹香']==='#9f42e2'&&m.table?.seen?.['古賀']==='#f05000')`,4000);
 }finally{await cdp?.stop().catch(()=>{});server.closeAllConnections?.();await new Promise(r=>server.close(r));try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:150});}catch{}}});
