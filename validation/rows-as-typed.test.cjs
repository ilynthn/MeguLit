// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23, レイジングループ（人狼村之谜）, frame by frame from a recording: every sentence began on the game's place, shrank to about 83 %
   with the rows closer together half a second into its typing, went away for a frame when it was typed out and came back at its size
   with fewer characters than before; the translation stood over the name plate first and then on the game's buttons.
   The KEMCO component tells the whole sentence while the game still types it, a TyranoScript page tells it only once it is typed out.
   Both are played here at the game's pace, engine records through the kernel's placement with the engine's own uncalibrated profile
   into the real reader page (headless Edge, off screen), and every frame is looked at. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const Profiles=require('../core/profiles/index.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs'),{parseChars,formatChars}=require('../core/text-paths.cjs');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}

/* the KEMCO layer goes by the game's own files; its keys are the engine module's */
function profileOf(engine){
 if(engine!=='kemco')return Profiles.profileFor({engine});
 const p=structuredClone(Profiles.profileFor({engine:'unity'})),own=require('../core/profiles/engines/kemco.cjs').uncalibrated;
 for(const [area,keys] of Object.entries(own))p[area]={...p[area],...keys};
 return p;
}
const LINES=[['「ようこそ。','　ノベルアドベンチャーゲームの世界へ」'],['「わたくしは……単なる。取るに足らない','　いんたーふぇいす的きゃらくたーです。','　そうですね。りかことでもお呼び下さい」']];
/* one record per 100 ms, three characters each, as the component is read; the sentence's source before its row is typed or after it */
function script(engine){
 const pieces=engine==='unity'/* source.engineLines: the row is the sentence, so it arrives as far as it was typed when the engine paused */,kemco=engine==='kemco'||pieces,profile=profileOf(engine),steps=[],placement=new OverlayPlacement({send:m=>now.push(m)});let now=[],sequence=1;
 const [sw,sh,w,h,pitch,x,y]=kemco?[1600,900,54,75.4,75.4,256,607.5]:[1280,720,27,34,39,255,587];
 placement.profile=profile;placement.configure({},{bound:true,clientWidth:sw,clientHeight:sh});
 const hook=wire=>{const record=parseChars(wire);assert.ok(record,wire);placement.hook({...record,type:'hookCharRects'});};
 LINES.forEach((rows,i)=>{
  const id=(kemco?1000001:1)+i,cells=rows.flatMap((row,r)=>[...row].map((c,k)=>({c,box:[x+k*w,+(y+r*pitch).toFixed(1),w,h]}))).filter(cell=>!kemco||cell.c!=='　');
  const wire=n=>formatChars({engine:kemco?'unity':'web',line:id,hidden:n>0,sw,sh,viewport:[0,0,sw,sh],rects:cells.slice(0,n).map(cell=>cell.box),text:cells.slice(0,n).map(cell=>cell.c).join(''),...(kemco?{}:{em:27})});
  const source={hookActive:true,hookSource:rows.join('\n'),hookSequence:pieces?0:2+i,hookSourceOrigin:kemco?'unity-kemco':'web',hookSourceEngine:kemco?'unity':'web',hookSourceLine:id};
  const step=(after,run,line=i)=>{now=[];run();steps.push({after,line,messages:now.filter(m=>/^textPlace/.test(m.type)||m.hookSource)});};
  if(i)step(1500,()=>hook(wire(0).replace(/line=\d+/,'line='+(id-1))),-1);
  for(let n=1;;n=Math.min(cells.length,n+3)){
   step(n===1?16:100,()=>{hook(wire(n));if(kemco&&!pieces?n===1:!kemco&&n===cells.length)now.push(source);});
   /* the piece comes a moment after its row */
   if(pieces&&[1,rows[0].length+3,cells.length].includes(n))step(20,()=>now.push({...source,hookSource:cells.slice(0,n).map(c=>c.c).join(''),hookSequence:++sequence,hookSourceContinues:n>1?n-3:0}));
   if(n===cells.length)break;
  }
  steps.at(-1).cells=cells.filter(cell=>cell.c!=='　');
 });
 steps.push({after:1500,line:-1,messages:[]});
 return {profile,steps,client:[sw,sh]};
}

async function play(engine){
 const {profile,steps,client}=script(engine),browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:client[0],height:client[1]}});
  await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
  await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
   const request=args?.request;
   switch(request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};
    case 'reader_message':{const m=request.message;if(m?.type||!m?.text)return {replies:[]};
     await new Promise(r=>setTimeout(r,500));return {replies:[{method:'deliver',args:[m.id,'这是一句译文，长度和一行差不多。',null]}]};}
    default:return {};}}};});
  await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
  return {steps,...await page.evaluate(async({profile,steps,client})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
   const ruby=[['世界','せかい'],['単','たん'],['取','と'],['足','た'],['的','てき'],['呼','よ'],['下','くだ']],kata=s=>s.replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+0x60));
   b.localTokenize=async text=>{const out=[];for(let i=0;i<text.length;){const hit=ruby.find(([w])=>text.startsWith(w,i));if(hit){out.push({surface:hit[0],reading:kata(hit[1]),pos:'名詞',source:'SudachiDict Full'});i+=hit[0].length;continue;}const c=text[i++];out.push({surface:c,reading:/[ぁ-ヿ]/.test(c)?kata(c):'',pos:'助詞',source:'SudachiDict Full'});}return out;};
   window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
   b.galLayout({clientX:0,clientY:0,clientWidth:client[0],clientHeight:client[1],readerX:client[0]*.04,readerY:client[1]*.7,readerWidth:client[0]*.92,readerHeight:client[1]*.27});
   b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
   b.applyGalPreferences({furigana:true,japaneseSize:34,translationSize:24,rubyScale:.55,typewriter:true,typewriterSpeed:35},{persist:false});
   b.textPlaceMode({on:true,game:'1'});await wait(300);
   /* the first line can come while the reader is still coming in (interface-mode-host.js): its window must not move then */
   const html=document.documentElement;while(/megulit-mode-/.test(html.className))await wait(20);html.classList.add('megulit-mode-in-translation');
   const frames=[];let line=-1,going=true;
   const visible=n=>{for(let e=n;e&&e!==document.body;e=e.parentElement){const s=getComputedStyle(e);if(s.display==='none'||s.visibility==='hidden'||e===n&&Number(s.opacity)===0)return false;}return true;};
   const look=()=>{if(!going)return;
    const chars=[...document.querySelectorAll('.sentence-window .char-token')].filter(visible).map(t=>{const r=t.getBoundingClientRect();return {c:t.textContent,x:r.left+r.width/2,y:r.top+r.height/2,size:parseFloat(getComputedStyle(t).fontSize)};}).filter(t=>t.c.trim());
    const out=document.querySelector('.megulit-hook-reader .megulit-cn-output'),r=out&&out.textContent.trim()&&visible(out)?out.getBoundingClientRect():null;
    frames.push({line,chars,cn:r&&r.width?[r.left,r.top,out.textContent]:null});requestAnimationFrame(()=>setTimeout(look));};
   requestAnimationFrame(()=>setTimeout(look));
   /* a busy machine paints seldom: no record goes before the last one was seen in three frames */
   for(const step of steps){const seen=frames.length;await wait(step.after);while(frames.length<seen+3)await wait(5);if(step.line!==line)line=-1;for(const m of step.messages)send(m);if(step.line!==line){await new Promise(r=>requestAnimationFrame(()=>setTimeout(r,4)));line=step.line;}}
   going=false;
   /* options up with the line, then again after the game's log, before a line is back */
   const option=async text=>{send({type:'textPlaceExtra',client,items:[{id:9,kind:'o',text,rects:[...text].map((_,i)=>[300+i*48,90,48,67])}]});await new Promise(r=>requestAnimationFrame(()=>setTimeout(r,50)));
    const s=getComputedStyle(document.querySelector('.megulit-place-choice span'));return [s.fontFamily,s.color,s.textShadow].join('|');};
   const withLine=await option('はい');document.querySelectorAll('.sentence-window .char-token').forEach(n=>n.remove());
   return {frames,looks:[withLine,await option('いいえ')]};},{profile,steps,client})};
 }finally{await browser.close();}
}

for(const [engine,name] of [['kemco','KEMCO (Unity): the sentence is known before its row is typed'],['unity','Unity: the sentence arrives in pieces while its rows are typed'],['tyrano','TyranoScript: the sentence is known once its row is typed']])
 test(name+': each character stands on the game\'s place at one size from its first frame, none goes away, the translation comes once and stays',{skip:!chromium&&'playwright-core unavailable',timeout:90000},async()=>{
  const {steps,frames,looks}=await play(engine);
  assert.match(looks[0],/Noto Sans JP/);assert.equal(looks[1],looks[0],'an option without a line on screen keeps the line\'s look');
  LINES.forEach((_,i)=>{
   const cells=steps.find(s=>s.line===i&&s.cells).cells,all=frames.filter(f=>f.line===i),start=all.findIndex(f=>f.chars.length),own=all.slice(start);let count=0;const size=new Set();
   assert.ok(start>=0&&start<=2,'the first character is there at once, not after '+start+' frames');
   assert.ok(own.length>20,'frames seen: '+own.length);
   own.forEach((f,k)=>{const at='line '+i+' frame '+k+' of '+own.length+': ';
    assert.ok(f.chars.length>=Math.max(1,count),at+f.chars.length+' characters after '+count);count=f.chars.length;
    assert.equal(f.chars.map(t=>t.c).join(''),cells.slice(0,count).map(c=>c.c).join(''),at+'the characters the game typed');
    f.chars.forEach((t,j)=>{const [x,y,w,h]=cells[j].box;size.add(t.size);assert.ok(Math.abs(t.x-x-w/2)<=1&&Math.abs(t.y-y-h/2)<=1,at+t.c+' at '+[t.x,t.y]+', the game\'s '+[x+w/2,y+h/2]);});});
   assert.equal(count,cells.length,'typed out');assert.equal(size.size,1,'one size: '+[...size]);
   const cn=own.filter(f=>f.cn);assert.ok(cn.length>5,'the translation is shown');
   assert.equal(new Set(cn.map(f=>f.cn.slice(0,2).map(Math.round).join())).size,1,'in one place: '+JSON.stringify([...new Set(cn.map(f=>f.cn.join()))]));
   const first=own.indexOf(cn[0]);assert.ok(own.slice(first).every(f=>f.cn),'and does not go away again');
  });
 });
