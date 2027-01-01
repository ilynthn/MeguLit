// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-01, 魔法使いの夜（魔法使之夜）(HuneX, not calibrated), on a real screen: most advances blinked. While the engine lays a new sentence out its hide is
   off for one frame, and the page is said three times within 12 ms (hook-events.log 04:13:31.313 - .332): cleared, drawn by the game itself, left out
   again. The reader let its page go at the second and stood empty for 0.1 to 0.15 s; or the Japanese was gone and its translation was set anew by itself.
   The engine's records go through the real HookNative and OverlayPlacement into the shipped reader page, and every frame is looked at. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),B=require('../core/engine-body.cjs');
const {live}=require('./helpers/engine-body-live.cjs'),{openReader}=require('./helpers/study-reader.cjs');
const PROFILE=Profiles.profileFor({engine:'hunex',exe:'game.exe'}),CLIENT=[1498,843];
const ONE='　玄関を出て、白い息をはきながら庭を横ぎって、年代物のセダンのドアを開ける。',TWO='　いつも通りにキーを差し込んでぐるりと回して、',THREE='　ぶるるるる、とエンジンを振動させる。';
const wait=ms=>new Promise(r=>setTimeout(r,ms)),{TEMP,TMP}=process.env;
/* one record a 16 characters, as native/megulithook/EngineBodyRows.h writes them */
function say(kind,serial,text,top,from=0,to=[...text].length){
 const out=[],all=[...text];for(let a=from;a<to;a+=16){const part=all.slice(a,Math.min(to,a+16));
  out.push(`ToMe_DRAWRUN engine=hunex ${kind}=${serial} at=${a} canvas=1498,843 size=44 color=ffffffff pen=${part.map((_,i)=>`${215+(a+i)%26*39},${top+Math.floor((a+i)/26)*63},39`).join(';')} text=${part.join('')}`);}
 return out;
}
const cleared=n=>[`ToMe_DRAWRUN engine=hunex cleared=${n}`];
/* steps: [[ms, run], ...] in time -> what the reader is told, with the ms it was told at */
async function told(t,steps){
 const g=live(t,PROFILE,{client:CLIENT}),out=[];let on=false,t0=0;g.hook.enabled=true;
 const keep=m=>{if(on&&(/^(textPlace|choice)/.test(m?.type||'')||m.hookSource))out.push([performance.now()-t0,m]);};
 const push=g.sent.push.bind(g.sent),note=g.events.push.bind(g.events);g.sent.push=m=>{keep(m);return push(m);};g.events.push=m=>{keep(m);return note(m);};
 on=true;t0=performance.now();
 for(const [ms,run] of steps){const left=ms-(performance.now()-t0);if(left>0)await wait(left);run({g,feed:(...l)=>{for(const x of l.flat())B.receive(g.hook,x);},read:text=>g.hook.deliverSource(text,'live'),press:()=>keep({type:'textPlacePressed'})});}
 await wait(150);Object.assign(process.env,{TEMP,TMP});/* the browser's own folder is not the hook's */return {out,g};
}
const READ={玄関:'げんかん',出:'で',白:'しろ',息:'いき',庭:'にわ',横:'よこ',年代物:'ねんだいもの',開:'あ',通:'どお',差:'さ',込:'こ',回:'まわ',振動:'しんどう'};
/* `messages` played in the reader page; frames from `from` ms on: {t, chars, ruby, tr: [text, left, top]} */
async function frames(t,messages,from,run){
 const reader=await openReader(t,m=>Number.isSafeInteger(m.id)&&typeof m.text==='string'?new Promise(r=>setTimeout(()=>r({replies:[{method:'deliver',args:[m.id,'译文'+m.text.length,false,'',{target:'zh',source:'mt'}]}]}),60)):{replies:[]});
 if(!reader)return null;
 const out=await reader.page.evaluate(async({profile,messages,from,run,READ})=>{
  const b=window.__megulitChinese,send=window.playLine,wait=ms=>new Promise(r=>setTimeout(r,ms));
  b.localTokenize=async text=>{await wait(20);const o=[];for(let i=0;i<text.length;){const w=Object.keys(READ).find(k=>text.startsWith(k,i))||text[i];o.push({surface:w,reading:READ[w]||w,pos:'名詞',source:'SudachiDict Full'});i+=w.length;}return o;};
  const forward=window.__megulitTranslateRequest;let shape=[];
  window.__megulitTranslateRequest=p=>{try{const m=JSON.parse(p);if(m.type==='galHitRegions')setTimeout(()=>{shape=m.regions;if(m.seq)send({type:'regionShown',seq:m.seq});},33);}catch{}return forward(p);};
  send({gameProfile:profile});send({bound:true,regionAck:true,hookActive:true,interfaceMode:'translation'});b.textPlaceMode({on:true,game:'1'});
  b.applyGalPreferences({furigana:true,rubyScale:.5,rubyFade:240,typewriter:true,autoScale:false},{persist:false});await wait(300);
  const scale=devicePixelRatio||1,inside=r=>{const x=(r.left+r.width/2)*scale,y=(r.top+r.height/2)*scale;return shape.some(s=>x>=s.x&&x<s.x+s.width&&y>=s.y&&y<s.y+s.height);};
  const painted=n=>{const r=n.getBoundingClientRect();return r.width>0&&r.height>0&&n.checkVisibility({opacityProperty:true,visibilityProperty:true})&&inside(r);};
  const frames=[],t0=performance.now();let on=true;
  const look=()=>{const t=performance.now()-t0;if(t>=from){
   const chars=[...document.querySelectorAll('.sentence-window .sentence-text .char-token')].filter(c=>c.textContent.trim()&&painted(c)).map(c=>{const r=c.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),c.textContent].join();});
   const ruby=[...document.querySelectorAll('.sentence-window .megulit-ruby-base[data-megulit-reading]')].filter(x=>x.firstElementChild&&painted(x.firstElementChild)).flatMap(x=>{const s=getComputedStyle(x,'::before');if(s.content==='none'||s.visibility==='hidden'||Number(s.opacity)<.98)return [];const r=x.getBoundingClientRect();return [[Math.round(r.left),Math.round(r.top),x.dataset.megulitReading].join()];});
   const tr=[...document.querySelectorAll('.sentence-window .megulit-cn-output')].filter(n=>n.textContent.trim()&&painted(n)).map(n=>{const r=n.getBoundingClientRect();return [n.textContent.trim(),Math.round(r.left),Math.round(r.top)].join();}).join('|');
   frames.push({t:Math.round(t),chars:[...new Set(chars)],ruby:[...new Set(ruby)],tr});}
   if(on)requestAnimationFrame(look);};requestAnimationFrame(look);
  for(const [ms,m] of messages)setTimeout(()=>send(m.type==='textPlacePressed'?{type:'readerInput',complete:true}:m),ms);
  await wait(run);on=false;return frames;
 },{profile:PROFILE,messages,from,run,READ});
 assert.deepEqual(reader.errors,[]);return out;
}
const summary=f=>f.map(x=>`${x.t}:${x.chars.length}/${x.ruby.length}/${x.tr}`).filter((s,i,a)=>!i||s.replace(/^\d+/,'')!==a[i-1].replace(/^\d+/,'')).join('  ');
const typed=(at,serial,text,top)=>[...text].map((_,i)=>[at+i*30,({feed})=>feed(say('typing',serial,text,top,i,i+1))]);
const page=(at,serial,rows)=>[at,({feed,read})=>{rows.forEach(([text,top],i)=>feed(say('body',serial+i,text,top)));rows.forEach(r=>read(r[0]));}];
/* the page said three times, with the ms between them as recorded */
const again=(at,was,serial,rows,gap=5)=>[[at,({feed})=>feed(cleared(was))],...rows.map(([text,top],i)=>[at+2+i*2,({feed})=>feed(say('shown',serial+i,text,top))]),
 ...rows.map(([text,top],i)=>[at+12+i*gap,({feed})=>feed(say('body',serial+rows.length+i,text,top))])];
const ROWS=[[ONE,124],[TWO,251]],AT=1700;

for(const pressed of [true,false])for(const [rows,gap] of [[ROWS.slice(0,1),5],[ROWS,5],[ROWS,40]])test(`排下一句时引擎把 ${rows.length} 行的页又报一遍（${pressed?'玩家点了':'自动播放'}${gap>5?'，两行隔 '+gap+' 毫秒':''}）：每一帧字、注音、译文都在`,{timeout:60000},async t=>{
 const n=rows.length,low=251+(n-1)*63,{out}=await told(t,[page(0,1,rows),...pressed?[[AT-40,({press})=>press()]]:[],...again(AT,n,n+1,rows,gap),...typed(AT+14+(n-1)*gap,3*n+1,THREE,low)]);
 const f=await frames(t,out,AT-150,AT+900);if(!f)return;
 const say=summary(f),[first]=f;assert.ok(first.chars.length===[...rows.map(r=>r[0]).join('').replace(/\s/g,'')].length&&first.ruby.length>=6&&first.tr,'重画之前整页都在 '+say);
 for(const x of f){assert.deepEqual(first.chars.filter(c=>!x.chars.includes(c)),[],x.t-AT+' 毫秒少了字 '+say);assert.deepEqual(first.ruby.filter(c=>!x.ruby.includes(c)),[],x.t-AT+' 毫秒注音没了或又淡入一次 '+say);}
 assert.equal(f.at(-1).chars.length,first.chars.length+[...THREE].length-1,'新句接着打完 '+say);
});

test('真的清页：旧字照样马上收，不多留',{timeout:60000},async t=>{
 const {out}=await told(t,[page(0,1,ROWS),[AT,({feed})=>feed(cleared(2))]]);
 const f=await frames(t,out,AT-150,AT+500);if(!f)return;
 const last=f.findLast(x=>x.chars.length||x.tr);assert.ok(f[0].chars.length>50,summary(f));assert.ok(last.t-AT<=130,'留到 '+(last.t-AT)+' 毫秒 '+summary(f));
});

const lines=(g,n=0)=>g.sent.slice(n).filter(m=>m.type==='textPlacePage'&&m.lines).map(m=>m.lines.map(l=>l.id));
test('隐藏真的放开（游戏自己接着画这一页）：阅读层稍后让开，只留游戏的字',async t=>{
 const {g}=await told(t,[page(0,1,ROWS),[50,({feed})=>feed(cleared(2),say('shown',3,ONE,124),say('shown',4,TWO,251))]]);
 assert.ok(g.sent.some(m=>m.type==='textPlace'&&m.visible===true&&m.text.replace(/\s/g,'')===TWO.trim()),'告诉阅读层这一句是游戏画的');
});
test('跳过时游戏自己画的是另一句：马上说，不等',async t=>{
 const g=live(t,PROFILE,{client:CLIENT});for(const l of say('body',1,ONE,124).concat(cleared(1),say('shown',2,THREE,124)))B.receive(g.hook,l);
 assert.ok(g.sent.some(m=>m.type==='textPlace'&&m.visible===true&&m.text.includes('ぶるるるる')));
});
test('重画的行还是原来那几行；换了一页就是新的行',async t=>{
 const {g}=await told(t,[page(0,1,ROWS),...again(30,2,3,ROWS),[80,({feed})=>feed(cleared(6),say('body',7,THREE,124))]]),all=lines(g),whole=all.filter(l=>l.length===2);
 assert.equal(new Set(whole.map(String)).size,1,JSON.stringify(all));assert.ok(!whole[0].includes(all.at(-1)[0]),JSON.stringify(all));
});

/* the same run, 03:57:31 - 03:58:04: the save page over the sentence, its confirmation found on the picture as two options, then the sentence again. There is no new
   line until the player goes on, and all that time 「你想省钱吗？」, 「无数据」 and a reading stood on the sentence */
const SAVE=['セーブしますか？','データ無し'],boxes={type:'hookChoiceBoxes',status:'found',sw:1498,sh:843,missed:[],items:[{text:SAVE[1],x0:322,y0:606,x1:460,y1:637},{text:SAVE[0],x0:626,y0:307,x1:872,y1:342}]};
const choices=g=>g.hook.state.hookChoices?.items?.map(i=>i.text)||null;
const found=({g})=>{g.hook.locateChoices=()=>{};g.hook.choice=g.hook.newChoiceCapture();g.hook.choiceOptions=g.hook.choiceDisplayOptions=SAVE;g.hook.choiceBoxes(boxes);};
for(const back of [ONE,ONE+TWO])test(`存档页上认成选项的字：${back===ONE?'原来那句':'连着下一句'}回到屏上时一起收，不等下一句`,async t=>{
 let over=null;const {g}=await told(t,[page(0,1,[[ONE,124]]),[30,({feed})=>feed(cleared(1))],[60,x=>{found(x);over=choices(x.g);}],[90,({feed})=>feed(say('body',2,back,124))]]);
 assert.deepEqual(over,SAVE);assert.equal(choices(g),null,'存档页的译文还在正文上');
});
test('页上本来就有的选项：右键藏起来又回来，照样留着；清页后才出来的真选项也不受影响',async t=>{
 const {g}=await told(t,[page(0,1,[[ONE,124]]),[30,found],[60,({feed})=>feed(cleared(1))],[90,({feed})=>feed(say('body',2,ONE,124))]]);
 assert.deepEqual(choices(g),SAVE);
 const other=await told(t,[page(0,1,[[ONE,124]]),[30,({feed})=>feed(cleared(1))],[60,found]]);assert.deepEqual(choices(other.g),SAVE);
});

/* the same game, 04:35:52.83 - 54.18: the background changed while the sentence of that click was still typed, and the picture was taken for a menu over the line: the
   whole page went for 0.35 s */
test('新句还在打字时换背景：不当成菜单盖住正文；打字停了以后点开的菜单照样收',t=>{
 const {GalNative}=require('../core/gal-native.cjs'),g=live(t,PROFILE,{client:CLIENT});let now=1000;g.hook.now=()=>now;
 const gal=Object.assign(Object.create(GalNative.prototype),{hooks:g.hook,placement:g.place}),feed=(...l)=>l.flat().forEach(x=>B.receive(g.hook,x));
 feed(say('body',1,ONE,124));now=5000;feed(say('typing',2,TWO,251,0,9));now=5060;
 assert.deepEqual(gal.scenePage({inputAt:4990}),{type:'dialogSceneLine'});
 now=5600;assert.deepEqual(gal.scenePage({inputAt:5300}),{type:'scenePage',inputAt:5300},'打到一半点开的菜单');
 feed(say('body',2,TWO,251));now=9000;assert.deepEqual(gal.scenePage({inputAt:8000}),{type:'scenePage',inputAt:8000});
});
