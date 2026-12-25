// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 读过的句子推进时闪一下（Dark Blue 实录：打字时绿，整句的文字一到变白，位置到了又变绿）：游戏在打字时就说了这一行的颜色，
   从第一个字到整句落定只许是这个颜色。两种引擎的记录走真的核心和真的阅读层页面（无界面 Edge），逐帧看屏幕上的字 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs'),B=require('../core/engine-body.cjs'),{formatChars}=require('../core/text-paths.cjs'),{live}=require('./helpers/engine-body-live.cjs');
const root=path.join(__dirname,'..');let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const NEW='「お兄ちゃん、朝だよ。」',READ='めくれた布団を被り直す。',FALL='降って湧いた話だ。',WHITE='ffffff',GREEN='a0f0d0';
const run=(kind,m,text,color,at=0)=>`ToMe_DRAWRUN engine=keptglyphs ${kind}=${m} at=${at} canvas=800,600 size=24 color=ff${color} pen=${[...text].map((_,i)=>`${81+(at+i)*24},470,24`).join(';')} text=${text}`;
const alice=(line,text,color,extra)=>formatChars({engine:'alicesoft',line,sw:800,sh:600,hidden:true,rects:[...text].map((_,i)=>[81+i*24,470,24,24]),text,color,...extra});
const engines={
 keptglyphs:{exe:'D:/g/old.exe',begin(h){h.learnEngine('keptglyphs');B.ready(h,'keptglyphs',true);},typed:(h,n,text,c,i)=>B.receive(h,run('typing',n,text[i],c,i)),whole:(h,n,text,c)=>B.receive(h,run('body',n,text.join(''),c)),clear:(h,n)=>B.receive(h,'ToMe_DRAWRUN engine=keptglyphs cleared='+n)},
 alicesoft:{engine:'alicesoft',exe:'D:/g/alice.exe',begin(){},typed:(h,n,text,c,i)=>h.charRects(alice(n,text.slice(0,i+1).join(''),c,{typing:true})),whole:(h,n,text,c)=>h.charRects(alice(n,text.join(''),c)),clear:(h,n)=>h.charRects(formatChars({engine:'alicesoft',line:n,sw:800,sh:600,hidden:false,rects:[],text:''}))},
};
/* Rance 1（兰斯1）：一句里人名和引号白、台词黄或绿。上一句的颜色不许回来，字也不许先全黄再变白 */
const MIXED=[[1,'キース「この仕事を頼みたい。」','ffff00'],[2,'ランス「さっさと話をしてくれ。」','00ff00'],[3,'そう言うと写真を出した。',WHITE]];
const quoted=text=>text.includes('「')?[{start:0,end:4,color:WHITE},{start:text.length-1,end:text.length,color:WHITE}]:[];
const LINES=[[1,NEW,WHITE],[2,READ,GREEN],[3,FALL,WHITE]];
async function played(t,e,mixed){
 const input={exe:e.exe,...(e.engine?{engine:e.engine}:{})},g=live(t,Profiles.profileFor(input),{client:[800,600]}),h=g.hook,id=h.constructor.runOf(424243,'1'),steps=[];
 h.setProfile(Profiles.profileFor(input),input,id);h.identity=id;h.enabled=true;e.begin(h);g.place.profile=h.profile;h.hidingWanted=true;
 let now=[];g.place.send=m=>now.push(m);
 const step=(name,f,ms)=>{now=[];f();steps.push({name,ms,messages:now.filter(m=>/^textPlace/.test(m.type||'')||m.hookSource!==undefined)});};
 const say=(text,n)=>{const m={hookActive:true,hookSource:text,hookSequence:n,hookSourceOrigin:'live',hookSourceRead:false,hookSourceReadOrigin:'megulit-history'};now.push(m);h.emit(m);};
 for(const [n,text,color] of mixed?MIXED:LINES){const chars=[...text];
  if(n>1)step(n+' clear',()=>e.clear(h,n-1),30);
  if(mixed){const spans=quoted(text),so=k=>({typing:k<chars.length,inks:spans.filter(s=>s.start<k).map(s=>({...s,end:Math.min(s.end,k)}))}),row=k=>h.charRects(alice(n,text.slice(0,k),color,so(k)));
   for(let k=5;k<chars.length;k++)step(n+' typed '+k,()=>row(k),30);
   step(n+' whole',()=>row(chars.length),120);
   step(n+' said',()=>{const m={hookActive:true,hookSource:text,hookSequence:n,hookSourceOrigin:'live',hookSourceColors:spans.map(s=>({...s,color:'#'+s.color}))};now.push(m);h.emit(m);},500);continue;}
  chars.forEach((_,i)=>step(n+' typed '+i,()=>e.typed(h,n,chars,color,i),30));
  step(n+' said',()=>say(text,n),180);step(n+' whole',()=>e.whole(h,n,chars,color),700);}
 return {profile:h.profile,steps};
}
for(const [name,e,mixed] of [...Object.entries(engines),['System 3.x',{...engines.alicesoft,engine:'System 3.x (AliceSoft)',exe:'D:/g/SYSTEM35.EXE'},true]])test(`${mixed?'一句里几种颜色，每个字':'一句'}的颜色从第一个字到落定不变，不闪（${name}）`,{skip:!chromium&&'playwright-core unavailable',timeout:60000},async t=>{
 const {profile,steps}=await played(t,e,mixed);
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:800,height:600}});
  await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
  await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
   switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
  await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
  const frames=await page.evaluate(async({profile,steps})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
   window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
   b.galLayout({clientX:0,clientY:0,clientWidth:800,clientHeight:600,readerX:40,readerY:430,readerWidth:720,readerHeight:150});
   b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
   /* 降 alone is こう, in 降って it is ふ */
   const word=(surface,reading)=>({surface,reading,pos:'動詞',source:'SudachiDict Full'});
   b.localTokenize=async text=>text.startsWith('降って')?[word('降って','フッテ'),...[...text.slice(3)].map(c=>word(c,''))]:[...text].map(c=>word(c,c==='降'?'コウ':''));
   b.applyGalPreferences({furigana:true,typewriter:false,autoGameStyle:true},{persist:false});b.textPlaceMode({on:true,game:'1'});await wait(400);
   const out=[];let on=true,step='';
   const look=()=>{const seen=[...document.querySelectorAll('.sentence-window .char-token,#megulit-place-extras span,#megulit-page-ahead span')].filter(n=>!n.children.length&&n.textContent.trim()&&n.getBoundingClientRect().width&&n.checkVisibility({opacityProperty:true,visibilityProperty:true}));
    out.push({step,ruby:[...document.querySelectorAll('.sentence-window .megulit-ruby-base')].map(n=>n.__megulitReading||n.dataset.megulitReading).join(),text:seen.map(n=>n.textContent).join(''),each:seen.map(n=>getComputedStyle(n).webkitTextFillColor),colors:[...new Set(seen.map(n=>getComputedStyle(n).webkitTextFillColor))]});};
   /* 这一帧的回调都跑完、真要画的样子 */
   const ch=new MessageChannel();ch.port1.onmessage=look;const frame=()=>{if(!on)return;ch.port2.postMessage(0);requestAnimationFrame(frame);};requestAnimationFrame(frame);
   /* 机器忙时画得少：上一条至少被看到三帧才发下一条 */
   for(const s of steps){step=s.name;const seen=out.length;for(const m of s.messages)send(m);await wait(s.ms);while(out.length<seen+3)await wait(5);}on=false;return out;},{profile,steps});
  const rgb=c=>`rgb(${[0,2,4].map(i=>parseInt(c.slice(i,i+2),16)).join(', ')})`;
  if(mixed){for(const [n,text,color] of MIXED){
    const own=frames.filter(f=>f.step.startsWith(n+' ')&&f.text&&text.startsWith(f.text)),spans=quoted(text);assert.ok(own.filter(f=>f.step.includes('typed')).length>3);assert.equal(own.at(-1).text,text);
    const want=[...text].map((_,i)=>rgb(spans.find(s=>i>=s.start&&i<s.end)?.color||color));
    assert.deepEqual(own.filter(f=>f.each.some((c,i)=>c!==want[i])).map(f=>f.step+' '+f.text+' '+[...new Set(f.each)]),[],'第 '+n+' 句');}return;}
  for(const [n,text,color] of [[1,NEW,WHITE],[2,READ,GREEN],[3,FALL,WHITE]]){
   const own=frames.filter(f=>f.step.startsWith(n+' ')&&f.text&&text.startsWith(f.text)),typed=own.filter(f=>f.step.includes('typed'));
   assert.ok(typed.length>3,'第 '+n+' 句打字时就在屏幕上');assert.equal(own.at(-1).text,text);
   const wrong=own.filter(f=>f.colors.some(c=>c!==rgb(color)));
   assert.deepEqual(wrong.map(f=>f.step+' '+f.text+' '+f.colors),[],'第 '+n+' 句应该一直是 '+rgb(color));
   /* ランス03（兰斯03）：打字时只有「降」一个字，注成了 こう，整句到了才变成 ふ */
   if(text===FALL)assert.deepEqual([...new Set(own.map(f=>f.ruby).filter(Boolean))],['ふ'],'注音只有这个词的');
  }
 }finally{await browser.close();}
});
