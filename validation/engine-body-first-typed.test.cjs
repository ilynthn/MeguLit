// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 引擎没人认得的游戏刚学会的那一刻（3days（三天）云端实录：第一句已经不让游戏画了，阅读层等整句的文字，空了两秒多）：
   从藏住的第一个字起阅读层就跟着画；上一句是游戏自己画的，不许在哪里闪出来。画面在真的阅读层页面里逐步看（无界面 Edge） */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs'),B=require('../core/engine-body.cjs'),{live}=require('./helpers/engine-body-live.cjs');
const root=path.join(__dirname,'..');let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const WAS='「お兄ちゃん、朝だよ。」',NEXT='めくれた布団を被り直す。';
const record=(kind,m,text,at=0)=>`ToMe_DRAWRUN engine=gdi ${kind}=${m} at=${at} canvas=800,600 size=24 color=ffffffff pen=${[...text].map((_,i)=>`${81+(at+i)*24},470,24`).join(';')} text=${text}`;
/* what reaches the reader after each step, in order */
async function played(t,was){
 const g=live(t,Profiles.profileFor({exe:'D:/g/old.exe'}),{client:[800,600]}),h=g.hook,run=h.constructor.runOf(424243,'1'),steps=[];h.setProfile(Profiles.profileFor({exe:'D:/g/old.exe'}),{exe:'D:/g/old.exe'},run);h.identity=run;
 let now=[];g.place.send=m=>{now.push(m);};const emit=h.emit.bind(h);h.emit=m=>{now.push(m);emit(m);};
 const step=async(name,f)=>{now=[];f();await new Promise(r=>setTimeout(r,70));steps.push({name,messages:now.map(m=>({...m,later:m.hookGameDraws===false&&name==='typed 1'})).filter(m=>/^textPlace/.test(m.type||'')||m.hookSource!==undefined||m.hookGameDraws!==undefined)});};
 const say=(text,n)=>{h.notify({hookActive:true,hookSource:text,hookSequence:n,hookSourceOrigin:'live'});h.layoutLine(text);};
 h.enabled=true;h.learnEngine('gdi');B.ready(h,'gdi',true);g.place.profile=h.profile;h.hidingWanted=true;
 await step('was',()=>{if(was)say(WAS,1);else h.notify({hookActive:false,hookSource:'',hookSequence:0});});
 for(const [i,c] of [...NEXT].entries())await step('typed '+(i+1),()=>B.receive(h,record('typing',1,c,i)));
 await step('whole',()=>{B.receive(h,record('body',1,NEXT));say(NEXT,2);});
 return {profile:h.profile,steps,state:()=>h.state};
}
for(const [name,was] of [['刚学会：藏住的第一句从第一个字起就跟着画，上一句一帧都不出现',true],['学会以后重新启动：还没有任何文字流，第一句也从第一个字起就画',false]])
test(name,{skip:!chromium&&'playwright-core unavailable',timeout:60000},async t=>{
 const {profile,steps}=await played(t,was),browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:800,height:600}});
  await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
  await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
   switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
  await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
  const seen=await page.evaluate(async({profile,steps,was})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
   window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
   b.galLayout({clientX:0,clientY:0,clientWidth:800,clientHeight:600,readerX:40,readerY:430,readerWidth:720,readerHeight:150});
   b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:was});
   b.applyGalPreferences({typewriter:true,typewriterSpeed:60},{persist:false});b.textPlaceMode({on:true,game:'1'});await wait(400);
   const look=()=>[...document.querySelectorAll('.sentence-window .char-token,#megulit-place-extras span')].filter(e=>!e.children.length&&e.textContent.trim()&&e.getBoundingClientRect().width&&e.checkVisibility({opacityProperty:true,visibilityProperty:true})).map(e=>e.textContent).join('');
   const out=[];for(const s of steps){const frames=new Set();let on=true;const f=()=>{frames.add(look());if(on)requestAnimationFrame(f);};requestAnimationFrame(f);
    for(const m of s.messages){if(m.later)await wait(50);send(m);}await wait(s.name==='was'||s.name==='whole'?900:250);on=false;out.push({name:s.name,end:look(),frames:[...frames]});}
   return out;},{profile,steps,was});
  const by=Object.fromEntries(seen.map(s=>[s.name,s]));
  assert.equal(by.was.end,'','游戏自己画的那一句，阅读层不叠');
  [...NEXT].forEach((_,i)=>assert.equal(by['typed '+(i+1)].end,[...NEXT].slice(0,i+1).join(''),'第 '+(i+1)+' 个字'));
  assert.equal(by.whole.end,NEXT);
  for(const s of seen)for(const f of s.frames)assert.ok(!/[お兄朝]/.test(f),s.name+' 闪出上一句：'+f);
 }finally{await browser.close();}
});
/* 3days（三天）首次启动：VNDB 说它是整屏文字，台词按整页那条路送出去，谁也没问这一句归谁画，碎字和碎片的译文叠在游戏自己的字上 */
test('没学会之前只留游戏的原文，VNDB 说是整屏文字的也一样；藏住第一句才接手',async t=>{
 const seed=Profiles.profileFor({exe:'D:/g/old.exe'}),g=live(t,seed,{client:[800,600]}),h=g.hook,run=h.constructor.runOf(424243,'1');
 h.setProfile({...seed,vndbLayout:'nvl'},{exe:'D:/g/old.exe'},run);h.identity=run;h.windowState={bound:true,clientWidth:800,clientHeight:600};
 const wait=()=>new Promise(r=>setTimeout(r,700)),mine=()=>h.state.hookGameDraws!==true,nvl=()=>h.profile={...h.profile,vndbLayout:'nvl'};
 assert.equal(h.flowPage,true);
 h.deliverSource('こんなところで！！','live');assert.equal(mine(),false,'还在学');await wait();
 h.learnEngine('gdi');B.ready(h,'gdi',true);nvl();g.place.profile=h.profile;h.hidingWanted=true;h.enabled=true;assert.equal(h.flowPage,true);
 B.receive(h,record('shown',1,'リョウ、どこにいるの。'));h.deliverSource('リョウ、どこにいるの。','live');assert.equal(mine(),false,'刚认出来，这一句还是游戏画的');await wait();
 [...NEXT].forEach((c,i)=>B.receive(h,record('typing',2,c,i)));B.receive(h,record('body',2,NEXT));h.deliverSource(NEXT,'live');assert.equal(mine(),true,'藏住的第一句');await wait();
 h.deliverSource('もう朝だった。','live');assert.equal(mine(),true,'以后照常');
});
