// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* サクラノ詩 -櫻の森の上を舞う-（樱之诗）：一句之后约半秒，引擎自己在同一页的下一行接上后半句。以前阅读层在这一刻把前半句的字拿掉重放，
   注音清空等整句的读音，前半句断 0.1–0.3 秒。这里用引擎的真实记录走 HookNative → OverlayPlacement → 阅读器整页（无头 Edge），
   从后半句到达的那一刻起每一帧都看：前半句的字、注音留在原处，译文一直有字，后半句接着出来。 */
const test=require('node:test'),assert=require('node:assert/strict');
const {openReader}=require('./helpers/study-reader.cjs'),{live}=require('./helpers/engine-body-live.cjs');
const Profiles=require('../core/profiles/index.cjs'),B=require('../core/engine-body.cjs');
const A='　桜の花が静かに散る中で、',HALF='木箱を見つめていた。',FIRST='静かな木箱の中に、桜がある。';
const READ={桜:'さくら',花:'はな',静:'しず',散:'ち',中:'なか',木箱:'きばこ',見:'み'};

for(const [name,settle] of [['前半句已经全部显示',1800],['前半句还在逐字出现',250]])test('同一页接上后半句：'+name+'时，前半句的字、注音、译文不断',async t=>{
 const calls=[],reader=await openReader(t,m=>{calls.push(m);
  return Number.isSafeInteger(m.id)&&typeof m.text==='string'?new Promise(r=>setTimeout(()=>r({replies:[{method:'deliver',args:[m.id,'译文'+m.text.replace(/\s/g,'').length,false,'',{target:'zh',source:'mt'}]}]}),150)):{replies:[]};});
 if(!reader)return;
 const {page,send,errors}=reader,profile=Profiles.profileFor({engine:'bgi',exe:'BGI.exe'}),g=live(t,profile,{client:[1088,640]});
 /* 剧本里有的句子不带行首空格，接出来的整句剧本里没有 */
 const script=g.hook.originalTextFor.bind(g.hook);g.hook.originalTextFor=(text,...rest)=>text===A?A.trimStart():script(text,...rest);
 g.hook.enabled=true;g.hook.pid=424243;g.hook.layoutNotNeeded('bgi');
 await page.evaluate(({gameProfile,READ})=>{
  const b=window.__megulitChinese;window.playLine({gameProfile});b.textPlaceMode({on:true});
  b.applyGalPreferences({furigana:true,typewriter:true,autoScale:false},{persist:false});
  b.localTokenize=async text=>{await new Promise(r=>setTimeout(r,200));const out=[];for(let i=0;i<text.length;){const w=Object.keys(READ).find(k=>text.startsWith(k,i))||text[i];out.push({surface:w,reading:READ[w]||w,pos:'名詞',source:'SudachiDict Full'});i+=w.length;}return out;};
 },{gameProfile:profile,READ});
 let sent=0,said=0,n=0;const flush=async()=>{for(;sent<g.sent.length;sent++)await send(g.sent[sent]);for(;said<g.events.length;said++)await send(g.events[said]);};
 const body=(text,x,y)=>B.receive(g.hook,`ToMe_DRAWRUN engine=bgi body=${++n} at=0 canvas=1280,720 size=30 color=ff000000 pen=${[...text].map((_,i)=>`${x+i*28},${y},28`).join(';')} text=${text}`);
 const source=text=>g.hook.source({type:'hookSource',text,sourceCode:'HS-1C@43B350:BGI.exe',sourceName:'EmbedBGI'},'EmbedBGI'),wait=ms=>page.waitForTimeout(ms);
 await send({bound:true,hookActive:true,interfaceMode:'translation'});
 body(FIRST,118,586);await flush();source(FIRST);await flush();await wait(1500);
 B.receive(g.hook,'ToMe_DRAWRUN engine=bgi cleared='+n);await flush();await wait(200);
 body(A,90,586);await flush();await wait(25);source(A);await flush();await wait(settle);
 await page.evaluate(()=>{
  const seen=n=>{for(let e=n;e&&e.nodeType===1;e=e.parentElement){const s=getComputedStyle(e);if(s.display==='none'||s.visibility==='hidden'||e===n&&Number(s.opacity)<.05)return false;}const r=n.getBoundingClientRect();return r.width>0&&r.height>0;};
  const look=()=>{
   const s=document.querySelector('.megulit-hook-reader .sentence-text:not(.megulit-old-line)');if(!s)return {chars:{},ruby:{},tr:''};
   const chars={},ruby={};
   for(const c of s.querySelectorAll('.char-token'))if(c.textContent.trim()&&seen(c)){const r=c.getBoundingClientRect();chars[c.dataset.index]=[Math.round(r.left),Math.round(r.top)];}
   for(const b of s.querySelectorAll('.megulit-ruby-base'))if(b.dataset.megulitReading&&seen(b))ruby[b.firstElementChild.dataset.index]=b.dataset.megulitReading+(b.classList.contains('megulit-ruby-late')&&b.getAnimations({subtree:true}).some(a=>a.playState==='running')?'（重新淡入）':'');
   const o=document.querySelector('.megulit-hook-reader .megulit-cn-output');return {chars,ruby,tr:o&&seen(o)?o.textContent.trim():''};
  };
  const before=look(),late=[];const w=window.__watch={before,late,frames:0,last:null};
  const check=when=>{const now=look();w.frames++;w.last=now;
   for(const k of Object.keys(before.chars)){const p=now.chars[k];if(!p||Math.abs(p[0]-before.chars[k][0])>1||Math.abs(p[1]-before.chars[k][1])>1)late.push(when+' 字'+k+(p?' 挪到 '+p:' 没了'));}
   for(const k of Object.keys(before.ruby))if(now.ruby[k]!==before.ruby[k])late.push(when+' 注音'+k+' '+(now.ruby[k]||'没了'));
   if(before.tr&&!now.tr)late.push(when+' 译文空了');};
  const play=window.playLine;window.playLine=m=>{play(m);if(typeof m.hookSource==='string')check('到达');};
  const t0=performance.now();(function frame(){requestAnimationFrame(()=>{check(Math.round(performance.now()-t0)+'ms');if(performance.now()-t0<2500)frame();});})();
 });
 /* 引擎隔半秒接上；页面上等得久一点，好让前半句的注音和译文先到 */
 const at=g.hook.lastSourceAt+500;g.hook.now=()=>at;
 body(HALF,118,628);await flush();await wait(45);source('\x05'+HALF);await flush();await wait(2700);
 const w=await page.evaluate(()=>window.__watch),half=[...A].length;/* 去掉行首空格，加一个换行 */
 assert.deepEqual(errors,[]);
 assert.ok(Object.keys(w.before.chars).length>=(settle>1000?12:1),'前半句在屏上：'+JSON.stringify(w.before));
 if(settle>1000)assert.deepEqual([Object.keys(w.before.ruby).length,!!w.before.tr],[5,true]);
 assert.deepEqual([...new Set(w.late)].slice(0,12),[],'前半句断了（'+w.frames+' 帧）');
 for(let i=0;i<[...HALF].length;i++)assert.ok(w.last.chars[half+i],'后半句第 '+i+' 个字');
 assert.equal(w.last.chars[half][1]>w.before.chars[0][1]+20,true,'后半句在下一行');
 assert.equal(w.last.ruby[half],'きばこ');assert.notEqual(w.last.tr,w.before.tr,'整句的译文换上');
});
