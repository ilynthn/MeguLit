// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25, the maintainer's phone video of a game whose page keeps its earlier sentences: every advance blinked. The rows MeguLit had
   drawn, their readings and the translation all left the screen for about 70 ms and came back with the next sentence; "very many games
   do this". The reader window is painted only inside its shape (a Windows region) and a new shape arrives a frame or two after the page
   asked for it, so what counts is not what the page contains but what lies inside the shape the window has at that moment.
   The shipped reader page runs in headless Edge with a window whose shape follows LATE ms behind. Every frame notes each character
   that is painted and inside the shape. */
const test=require('node:test'),assert=require('node:assert/strict');
const {openReader}=require('./helpers/study-reader.cjs'),Profiles=require('../core/profiles/index.cjs');
const LATE=33;
const ONE='時間は止まっていた。',TWO='おそらくは一秒すらなかった光景。',THREE='されど。',FOUR='その姿ならば、たとえ地獄に落ちようと。';
const at=(text,y,size=26)=>[...text].map((_,i)=>[200+i*size,y,size,size]);
const row=(id,text,y)=>({id,text,rects:at(text,y),emBox:1});
const page=(...lines)=>({type:'textPlacePage',awake:true,armed:true,engineRows:true,ownRows:true,client:[1088,640],lines});
const line=(id,text,y)=>({type:'textPlace',id,engine:'gpu',text,rects:at(text,y),emBox:1,client:[1088,640]});
const source=(text,n)=>({hookActive:true,hookSource:text,hookSequence:n,hookSourceOrigin:'live'});

/* steps: [[ms, message], ...] after the first page has settled -> frames of {t, sent, chars: {'x,y,char'}, tr, ruby}; sent: how many of the steps the page
   had been given when it drew the frame (a timer is a few ms late, so the ms of a step does not say it) */
async function record(t,{profile,typewriter,before,steps,run=900,late=LATE}){
 const reader=await openReader(t,m=>Number.isSafeInteger(m.id)&&typeof m.text==='string'?new Promise(r=>setTimeout(()=>r({replies:[{method:'deliver',args:[m.id,'译文'+m.text.length,false,'',{target:'zh',source:'mt'}]}]}),120)):{replies:[]});
 if(!reader)return null;
 const {page:tab,errors}=reader;
 const out=await tab.evaluate(async({profile,typewriter,before,steps,run,LATE})=>{
  const b=window.__megulitChinese,send=window.playLine,wait=ms=>new Promise(r=>setTimeout(r,ms));
  const read={時間:'じかん',止:'と',一秒:'いちびょう',光景:'こうけい',姿:'すがた',地獄:'じごく',落:'お'};
  b.localTokenize=async text=>{await wait(20);const o=[];for(let i=0;i<text.length;){const w=Object.keys(read).find(k=>text.startsWith(k,i))||text[i];o.push({surface:w,reading:read[w]||w,pos:'名詞',source:'SudachiDict Full'});i+=w.length;}return o;};
  /* the shape itself, whatever boxes it is made of: Windows is asked again only when it differs (GalWindowBridge.ApplyRegion) */
  const grid=document.createElement('canvas');grid.width=innerWidth;grid.height=innerHeight;const ink=grid.getContext('2d',{willReadFrequently:true});
  const outline=boxes=>{ink.clearRect(0,0,grid.width,grid.height);ink.fillStyle='#000';for(const r of boxes)ink.fillRect(r.x,r.y,r.width,r.height);const d=new Uint32Array(ink.getImageData(0,0,grid.width,grid.height).data.buffer);let h=0;for(let i=0;i<d.length;i++)if(d[i])h=(h*31+i)|0;return h;};
  let shape=[];const forward=window.__megulitTranslateRequest;window.__shapes=[];
  window.__megulitTranslateRequest=payload=>{try{const m=JSON.parse(payload);if(m.type==='galHitRegions')setTimeout(()=>{shape=m.regions;const u=outline(shape);if(u!==window.__outline){window.__outline=u;window.__shapes.push(Math.round(performance.now()-window.__t0));}if(m.seq)send({type:'regionShown',seq:m.seq});},LATE);}catch{}return forward(payload);};
  send({gameProfile:profile});send({bound:true,regionAck:true,hookActive:true,interfaceMode:'translation'});b.textPlaceMode({on:true,game:'1'});
  b.applyGalPreferences({furigana:true,rubyScale:.5,typewriter,autoScale:false},{persist:false});window.__t0=performance.now();
  for(const [ms,m] of before){await wait(ms);send(m);}await wait(1500);
  const scale=devicePixelRatio||1,inside=r=>{for(const [x,y] of [[.5,.5],[.15,.5],[.85,.5],[.5,.2],[.5,.8]])if(!shape.some(s=>{const px=(r.left+r.width*x)*scale,py=(r.top+r.height*y)*scale;return px>=s.x&&px<s.x+s.width&&py>=s.y&&py<s.y+s.height;}))return false;return true;};
  const painted=n=>n.checkVisibility({opacityProperty:true,visibilityProperty:true})&&(()=>{const r=n.getBoundingClientRect();return r.width>0&&r.height>0&&inside(r);})();
  const look=()=>{const chars=[],ruby=[],cut=[];/* shown by the page, outside the window's shape: half of it is missing */
   for(const c of document.querySelectorAll('.sentence-window .sentence-text:not(.megulit-old-line) .char-token'))if(c.textContent.trim()&&c.checkVisibility({opacityProperty:true,visibilityProperty:true})&&!painted(c))cut.push(c.textContent);
   for(const c of document.querySelectorAll('.sentence-window .sentence-text .char-token'))if(c.textContent.trim()&&painted(c)){const r=c.getBoundingClientRect();chars.push([Math.round(r.left),Math.round(r.top),c.textContent].join());}
   for(const c of document.querySelectorAll('.sentence-window .megulit-ruby-base[data-megulit-reading]'))if([...c.querySelectorAll('.char-token')].every(painted)){const r=c.getBoundingClientRect();ruby.push([Math.round(r.left),Math.round(r.top),c.dataset.megulitReading].join());}
   const tr=[...document.querySelectorAll('.sentence-window .megulit-cn-output')].filter(painted).map(n=>n.textContent.trim()).join('');return {chars:[...new Set(chars)],ruby:[...new Set(ruby)],cut:cut.join(''),tr};};
  let sent=0;const frames=[{t:-1,sent,...look()}],t0=window.__t0=performance.now();window.__shapes=[];let on=true;
  (function frame(){requestAnimationFrame(()=>{frames.push({t:Math.round(performance.now()-t0),sent,...look()});if(on)frame();});})();
  for(const [ms,m] of steps)setTimeout(()=>{sent++;send(m);},ms);
  await wait(run);on=false;return {frames,shapes:window.__shapes};
 },{profile,typewriter,before,steps,run,LATE:late});
 assert.deepEqual(errors,[]);return out;
}
/* what changed from one frame to the next: ms:characters/readings/translation */
const summary=f=>f.map(x=>`${x.t}:${x.chars.length}/${x.ruby.length}/${x.tr}`).filter((s,i,a)=>!i||s.replace(/^-?\d+/,'')!==a[i-1].replace(/^-?\d+/,'')).join('  ');
const profiles={kirikiri:()=>Profiles.profileFor({engine:'kirikiri',exe:'game.exe'}),bgi:()=>Profiles.profileFor({engine:'bgi',exe:'BGI.exe'}),gpu:()=>Profiles.profileFor({engine:'未知引擎',exe:'game.exe',layoutReady:true})};
/* every one of these is the player going on */
const PRESS=[10,{type:'readerInput',complete:true}];
const START=[[0,line('g:1',ONE,200)],[0,page(row('g:1',ONE,200))],[5,source(ONE,1)],[900,line('g:2',TWO,250)],[0,page(row('g:1',ONE,200),row('g:2',TWO,250))],[5,source(TWO,2)]];
const cases={
 /* the page goes on: the glyph layer's report without a place, then the page with the new row (as recorded) */
 '同一页接下一句':[[30,{type:'textPlace',id:'glyph:3',engine:'glyph',fallback:true,text:THREE,client:[1088,640]}],[32,source(THREE,3)],[70,line('g:3',THREE,300)],[71,page(row('g:1',ONE,200),row('g:2',TWO,250),row('g:3',THREE,300))]],
 /* the game empties its page and draws every row again */
 '清空后整页重报':[[20,page()],[75,page(row('g:4',ONE,200),row('g:5',TWO,250),row('g:6',THREE,300))],[80,source(THREE,3)]],
 '换页':[[20,page()],[60,source(FOUR,3)],[75,line('g:7',FOUR,200)],[76,page(row('g:7',FOUR,200))]],
 '换页，位置先到':[[20,page()],[60,page(row('g:7',FOUR,200))],[90,source(FOUR,3)]],
};
const LINE=[[0,line('g:1',ONE,200)],[5,source(ONE,1)],[900,{type:'textPlace',clear:true}],[5,source(TWO,2)],[5,line('g:2',TWO,200)]];
const lineCases={
 '一句换一句，先清空':[[20,{type:'textPlace',clear:true}],[60,source(FOUR,3)],[75,line('g:3',FOUR,200)]],
 '一句换一句，报没了':[[20,{type:'textPlace',gone:true,text:TWO}],[60,source(FOUR,3)],[75,line('g:3',FOUR,200)]],
 '一句换一句，位置先到':[[20,{type:'textPlace',clear:true}],[60,line('g:3',FOUR,200)],[90,source(FOUR,3)]],
 '一句换一句，直接换':[[60,source(FOUR,3)],[75,line('g:3',FOUR,200)]],
};

/* the sentences that stay lose nothing in any frame; a sentence that leaves is followed by the next one within a frame or two, and what has
   come does not go again; the window is not given a new shape more than once (a page that grows past every place it had) */
function steady(r,stays){
 const say=summary(r.frames)+'\n shapes '+r.shapes.join(' '),[first,...rest]=r.frames,has=new Set(first.chars),read=new Set(first.ruby);
 assert.ok(has.size>=16,'前一句在屏幕上 '+say);assert.ok(r.shapes.length<=1,'窗口形状换了 '+r.shapes.length+' 次 '+say);
 if(stays){for(const f of rest){assert.deepEqual([...has].filter(c=>!f.chars.includes(c)),[],f.t+' 毫秒少了字 '+say);assert.deepEqual([...read].filter(c=>!f.ruby.includes(c)),[],f.t+' 毫秒少了注音 '+say);}
  assert.equal(rest.at(-1).chars.length,has.size+[...THREE].length,say);return;}
 let empty=null,most=0,left=false;
 for(const f of rest){
  const old=f.chars.filter(c=>has.has(c)).length;
  if(!left&&old===has.size)continue;/* it stands there whole, on its place */
  left=true;
  if(!f.chars.length)empty??=f.t;else if(empty!==null){assert.ok(f.t-empty<=75,'空了 '+(f.t-empty)+' 毫秒 '+say);empty=null;}
  assert.ok(f.chars.length>=most,f.t+' 毫秒又少了 '+say);most=f.chars.length;
 }
 assert.equal(most,[...FOUR].length,say);
}
const runs=[['gpu',true,Object.keys(cases)],['bgi',true,['清空后整页重报','换页，位置先到']],['kirikiri',true,['清空后整页重报','换页，位置先到']],['kirikiri',false,['换页']]];
for(const [engine,typewriter,names] of runs)for(const name of names)test(`推进一句不闪：${name}（${engine}，打字机${typewriter?'开':'关'}）`,{timeout:60000},async t=>{
 const r=await record(t,{profile:profiles[engine](),typewriter,before:START,steps:[PRESS,...cases[name]]});if(r)steady(r,!name.startsWith('换页'));
});
for(const typewriter of [true,false])for(const [name,steps] of Object.entries(lineCases))if(typewriter||name!=='一句换一句，报没了')test(`推进一句不闪：${name}（打字机${typewriter?'开':'关'}）`,{timeout:60000},async t=>{
 const r=await record(t,{profile:Profiles.profileFor({}),typewriter,before:LINE,steps:[PRESS,...steps]});if(r)steady(r,false);
});

/* 2026-12-25, KiriKiri and TyranoScript as recorded: the game empties its page and says nothing for about 0.2 s, then the next sentence comes.
   Where a next sentence is sure to come (the player pressed, or the game goes on by itself) the last one waits for it, 300 ms at most, and every
   sign that none comes takes it away at once. */
const gone=(id,text)=>({type:'textPlace',id,gone:true,text});
const NEXT=[[200,source(FOUR,9)],[214,line('g:7',FOUR,200)],[215,page(row('g:7',FOUR,200))]];
const CLEAR=[[20,gone('g:2',TWO)],[21,page()]];
/* the last page came without a press: autoplay */
const AUTO=[[0,line('g:1',ONE,200)],[0,page(row('g:1',ONE,200))],[5,source(ONE,1)],[1300,gone('g:1',ONE)],[0,page()],[60,line('g:2',TWO,200)],[0,page(row('g:2',TWO,200))],[5,source(TWO,2)]];
const ALONE=[[0,line('g:2',TWO,200)],[0,page(row('g:2',TWO,200))],[5,source(TWO,2)]];
const slow=(name,before,steps,check)=>{for(const engine of ['kirikiri','gpu'])test(`${name}（${engine}）`,{timeout:60000},async t=>{
 const r=await record(t,{profile:profiles[engine](),typewriter:false,before,steps,run:1100});if(!r)return;
 const say=summary(r.frames),[first,...rest]=r.frames,old=new Set(first.chars);assert.ok(old.size>=14&&first.tr,'前一句和译文在屏幕上 '+say);
 const lines=rest.map(f=>({t:f.t,old:f.chars.filter(c=>old.has(c)).length,fresh:f.chars.filter(c=>!old.has(c)).length,tr:f.tr}));
 for(const f of lines){assert.ok(!f.old||!f.fresh,f.t+' 毫秒两句叠在一起 '+say);assert.ok(f.old||f.tr!==first.tr,f.t+' 毫秒旧译文还在，日文已经走了 '+say);}
 check(lines,say,old.size);
});};
const follows=(lines,say)=>{const last=lines.findLast(f=>f.old).t,next=lines.find(f=>f.fresh)?.t;assert.ok(next>last&&next-last<=75,'空了 '+(next-last)+' 毫秒 '+say);};
const leaves=(from,to)=>(lines,say,size)=>{const last=lines.findLast(f=>f.old===size)?.t??0;assert.ok(last>=from&&last<=to,'旧句到 '+last+' 毫秒 '+say);assert.ok(lines.filter(f=>f.t>to+40).every(f=>!f.old&&!f.fresh),'之后是空的 '+say);};
slow('玩家点了，200 毫秒才来新句：不空',ALONE,[PRESS,...CLEAR,...NEXT],follows);
slow('自动播放，200 毫秒才来新句：不空',AUTO,[...CLEAR,...NEXT],follows);
slow('点了，300 毫秒没有新句：收走',ALONE,[PRESS,...CLEAR],leaves(270,400));
slow('没人点也不是自动播放：当帧就收',ALONE,CLEAR,leaves(0,110));
slow('清掉的一瞬间才报来点击：照样留到新句',ALONE,[...CLEAR,[21,PRESS[1]],...NEXT],follows);
for(const [what,m] of Object.entries({'对话框收起':{type:'dialogScene',dialogVisible:false},'引擎说这一页撤了':{hookSource:'',hookSpeaker:'',hookSourceOrigin:'page-retired',hookSourceRuby:[],receivedText:false,hookSequence:3},'游戏自己又画出原文':{type:'textPlace',visible:true,text:TWO},'回想或菜单打开':{type:'artText',menuOpen:true},
 '选项出现':{type:'textPlaceExtra',client:[1088,640],items:[{id:1,kind:'o',text:'はい',rects:at('はい',420)}]}}))
 slow('点了，'+what+'：当帧就收',ALONE,[PRESS,...CLEAR,[90,m]],(lines,say,size)=>{const last=lines.findLast(f=>f.old===size)?.t??0;assert.ok(last>=60&&last<=90+70,'旧句到 '+last+' 毫秒 '+say);});

/* 2026-12-25, about 0.2 s a sentence up to a choice: the text of a sentence the game has already taken away came after the options, and its
   translation stood under them. A translation goes with its Japanese: one that is off the page is for the log only. */
const FAST='もう一度だけ振り返った。';
const OPTIONS=[{type:'textPlaceExtra',client:[1088,640],items:['はい','いいえ'].map((text,i)=>({id:i+1,kind:'o',text,rects:at(text,380+i*50)}))},{hookChoices:{items:['はい','いいえ'].map((text,i)=>({text,x0:200,y0:380+i*50,x1:300,y1:410+i*50})),sw:1088,sh:640}}];
const passing=(id,text,from,paged)=>[[from,line(id,text,200)],...(paged?[[from+1,page(row(id,text,200))]]:[]),[from+90,gone(id,text)],...(paged?[[from+91,page()]]:[])];
for(const paged of [true,false])for(const [what,late] of Object.entries({'最后一句':FAST,'再前一句':THREE}))test(`快速点到选项，${what}的文字晚到：只进记录，译文不留在选项下面（${paged?'整页':'单句'}）`,{timeout:60000},async t=>{
 const before=paged?ALONE:[[0,line('g:2',TWO,200)],[5,source(TWO,2)]];
 const steps=[PRESS,[20,gone('g:2',TWO)],...(paged?[[21,page()]]:[]),...passing('g:3',THREE,60,paged),...passing('g:4',FAST,200,paged),[330,OPTIONS[0]],[331,OPTIONS[1]],[430,source(late,5)]];
 const r=await record(t,{profile:profiles.kirikiri(),typewriter:false,before,steps,run:1900});if(!r)return;
 const say=summary(r.frames);
 assert.ok(r.frames[0].tr,'前一句的译文在 '+say);
 assert.deepEqual(r.frames.filter(f=>f.t>400&&f.tr).map(f=>f.t+':'+f.tr),[],'选项下面有译文 '+say);
});
test('同样的话又说一遍：这次画在页上，照样有译文',{timeout:60000},async t=>{
 const r=await record(t,{profile:profiles.kirikiri(),typewriter:false,before:ALONE,steps:[PRESS,[20,gone('g:2',TWO)],[21,page()],[60,source(TWO,3)],[120,line('g:3',TWO,200)],[121,page(row('g:3',TWO,200))]],run:1500});if(!r)return;
 const say=summary(r.frames);assert.ok(r.frames.at(-1).tr&&r.frames.at(-1).chars.length>=14,say);
});

/* 2026-12-25 徒花異譚（徒花异谭）, "skip to the next choice" runs into the opening: 36 sentences came and went in two seconds, the game took its text window
   away, and only then came their texts, one after the other, and with them the word that the window is up again. The film played to its end with a
   translation of one of them on it, its Japanese long gone. */
for(const [last,order] of Object.entries({'最后一句':a=>a,'很早的一句':a=>a.reverse()}))test(`跳到下一个选项进了片头：掠过的句子晚到，译文不留在动画上（${last}最后到）`,{timeout:60000},async t=>{
 const said=Array.from({length:36},(_,i)=>[...'一二三四五六七八九十'][i%10]+[...'春夏秋冬'][i%4]+'の夜は長く、旅路はもっと長い。'),steps=[PRESS,[20,gone('g:2',TWO)],[21,page()]];
 said.forEach((text,i)=>{const at=40+i*30;steps.push([at,line('s:'+i,text,200)],[at,page(row('s:'+i,text,200))],[at+12,gone('s:'+i,text)],[at+13,page()]);});
 const away=40+36*30;steps.push([away,{dialogVisible:false,reason:'engine'}],[away+15,source(said.at(-1),9)]);
 order(said.slice(0,-1)).forEach((text,i)=>steps.push([away+500+i*15,source(text,10+i)]));
 steps.push([away+1800,{dialogVisible:true}]);
 const r=await record(t,{profile:profiles.gpu(),typewriter:false,before:ALONE,steps,run:away+3600});if(!r)return;
 const say=summary(r.frames);assert.ok(r.frames[0].tr,'前一句的译文在 '+say);
 assert.deepEqual(r.frames.filter(f=>f.t>away+100&&(f.tr||f.chars.length)).map(f=>f.t+':'+f.chars.length+'/'+f.tr),[],'动画上还有字 '+say);
});

/* 2026-12-25, an old Majiro game: its page is empty for 0.2 to 0.8 s between two sentences, then the places come, and the text 50 ms after them. The
   screen stood empty for those 50 ms and what the reader needs on top, after the game had its sentence. */
for(const typewriter of [true,false])test(`页面空了一阵才来新句，文字比位置晚 50 毫秒：位置一到就开始出字，不等文字（打字机${typewriter?'开':'关'}）`,{timeout:60000},async t=>{
 const own=(...lines)=>({...page(...lines),ownRows:false});
 const r=await record(t,{profile:Profiles.profileFor({engine:'majiro',exe:'game.exe'}),typewriter,before:ALONE,steps:[PRESS,[20,gone('g:2',TWO)],[21,own()],[800,line('g:7',FOUR,200)],[801,own(row('g:7',FOUR,200))],[850,source(FOUR,9)]],run:1700});if(!r)return;
 const say=summary(r.frames),after=r.frames.filter(f=>f.t>=800),first=after.find(f=>f.chars.length);
 assert.ok(r.frames.some(f=>f.t>400&&f.t<800&&!f.chars.length),'中间是空的 '+say);
 assert.ok(first&&first.t<=850,'出字 '+first?.t+' 毫秒 '+say);
 let most=0;for(const f of after){assert.ok(f.chars.length>=most,f.t+' 毫秒少了字 '+say);most=f.chars.length;}
 if(typewriter)assert.ok(first.chars.length<=3,'一个一个出，不是整句跳出来 '+say);
 assert.equal(most,[...FOUR].length,say);assert.equal(after.at(-1).ruby.length,3,'注音都在 '+say);
});

/* 2026-12-25, page turns in the cloud runs (cmvs, Artemis: 70 to 90 ms): the game clears its page and has written the next sentence at once, its text comes 40 ms
   later. The old sentence waits for it, but the new one took the page over with all its characters still invisible, for a step of the typewriter and a frame */
for(const typewriter of [true,false])test(`换到下一句的那一帧就有新句的字（打字机${typewriter?'开':'关'}）`,{timeout:60000},async t=>{
 const own=(...lines)=>({...page(...lines),ownRows:false});
 const r=await record(t,{profile:Profiles.profileFor({engine:'majiro',exe:'game.exe'}),typewriter,before:ALONE,steps:[PRESS,[50,gone('g:2',TWO)],[51,own()],[54,line('g:7',FOUR,200)],[55,own(row('g:7',FOUR,200))],[99,source(FOUR,9)]],run:900});if(!r)return;
 const say=summary(r.frames),after=r.frames.filter(f=>f.t>=0);
 assert.deepEqual(after.filter(f=>!f.chars.length).map(f=>f.t),[],'有一帧是空的 '+say);
 assert.equal(after.at(-1).chars.length,[...FOUR].length,say);
 if(typewriter)assert.ok(after.some(f=>f.chars.length===1),'还是一个一个出 '+say);
});
/* 2026-12-25 云端实测（Majiro 的「……………………」）：位置在清页后 46 毫秒就到，文字晚了 0.6 秒。旧句收走以后屏上空了 0.4 秒 */
for(const typewriter of [true,false])test(`文字比位置晚半秒多：旧句一走新句就开始出字，中间不空（打字机${typewriter?'开':'关'}）`,{timeout:60000},async t=>{
 const own=(...lines)=>({...page(...lines),ownRows:false}),DOTS='「……………………」';
 const r=await record(t,{profile:Profiles.profileFor({engine:'majiro',exe:'game.exe'}),typewriter,before:ALONE,steps:[PRESS,[54,gone('g:2',TWO)],[55,own()],[100,line('g:7',DOTS,200)],[101,own(row('g:7',DOTS,200))],[737,source(DOTS,9)]],run:1500});if(!r)return;
 const say=summary(r.frames);assert.deepEqual(r.frames.filter(f=>!f.chars.length).map(f=>f.t),[],'有几帧是空的 '+say);
 assert.equal(r.frames.at(-1).chars.length,[...DOTS].length,say);
 if(typewriter)assert.ok(r.frames.some(f=>f.chars.length===1),'还是一个一个出 '+say);
});
/* 2026-12-25 (Siglus, Majiro and Artemis in the cloud runs: 90 to 143 ms): the bridge polls the press, and told it only after the page it cleared; the
   old sentence went as if the box had been closed. The mouse hook tells the same press at once, and the bridge's key watch a key and the wheel
   (the messages as the bridge writes them, through the reader service). The poll comes 366 ms after the press */
const told=m=>{const sent=[];Object.assign(Object.create(require('../services/reader.cjs').Reader.prototype),{root:require('node:path').join(__dirname,'no-such-root'),active:()=>true,gal:{hooks:{}},emit:(_,e)=>sent.push(e)}).event(m);return sent;};
const PRESSES={'鼠标':{type:'hostFrame',pointer:'down',button:0,isolated:false,dismissLookup:false},'键盘':{type:'gamePress'}};
for(const [by,press] of Object.entries(PRESSES))for(const [what,[clear,placed,said]] of Object.entries({'文字晚 130 毫秒':[165,169,300],'文字晚 80 毫秒':[40,60,120]}))for(const typewriter of [true,false])test(`轮询晚到，旧句也留到新句来（${by}，${what}，打字机${typewriter?'开':'关'}）`,{timeout:60000},async t=>{
 const own=(...lines)=>({...page(...lines),ownRows:false}),half=FOUR.slice(0,9);
 const r=await record(t,{profile:Profiles.profileFor({engine:'siglus',exe:'game.exe'}),typewriter,before:ALONE,steps:[...told(press).map(m=>[25,m]),[clear,gone('g:2',TWO)],[clear,own()],
  [placed,line('g:7',half,200)],[placed,own(row('g:7',half,200))],[placed+3,line('g:7',FOUR,200)],[placed+3,own(row('g:7',FOUR,200))],[said,source(FOUR,9)],[391,{type:'readerInput',complete:true}]],run:1300});if(!r)return;
 const say=summary(r.frames);assert.deepEqual(r.frames.filter(f=>!f.chars.length).map(f=>f.t),[],'有几帧是空的 '+say);
 assert.equal(r.frames.at(-1).chars.length,[...FOUR].length,say);
});
/* the same runs: some games let 0.55 to 1.1 s go by between the press and the empty page, and the new sentence is there 30 to 60 ms after that */
test('按下以后过 1.1 秒游戏才清页：旧句也留到新句来；没有按过的，照样马上收走',{timeout:60000},async t=>{
 const own=(...lines)=>({...page(...lines),ownRows:false}),run=(press,next=true)=>record(t,{profile:Profiles.profileFor({engine:'siglus',exe:'game.exe'}),typewriter:true,before:ALONE,steps:[...press,[1140,gone('g:2',TWO)],[1140,own()],
  ...next?[[1180,line('g:7',FOUR,200)],[1180,own(row('g:7',FOUR,200))],[1210,source(FOUR,9)]]:[]],run:2400});
 const r=await run([[25,{type:'gamePress'}]]);if(!r)return;
 assert.deepEqual(r.frames.filter(f=>!f.chars.length).map(f=>f.t),[],'有几帧是空的 '+summary(r.frames));
 const idle=await run([],false);assert.ok(idle.frames.filter(f=>f.t>1140+110).every(f=>!f.chars.length),'框收起时旧句不该留着 '+summary(idle.frames));
});
/* ランス03（兰斯03）：按下以后切场景，框和字一起收，上一句还在背景上留了 0.2 秒 */
test('按下以后游戏连框一起收：上一句跟着走，不在背景上多留',{timeout:60000},async t=>{
 const own=(...lines)=>({...page(...lines),ownRows:false});
 const r=await record(t,{profile:Profiles.profileFor({engine:'system4',exe:'game.exe'}),typewriter:true,before:ALONE,steps:[PRESS,[40,gone('g:2',TWO)],[40,own()],[45,{type:'textPlaceOver'}]],run:500});if(!r)return;
 assert.ok(r.frames[0].chars.length,summary(r.frames));
 const last=r.frames.findLast(f=>f.chars.length).t;assert.ok(last<=45+50,'字留到 '+last+' 毫秒 '+summary(r.frames));
});
/* 2026-12-25 云端实测（NeXAS）：没有人按，游戏自己清页，43 毫秒后又画出同一句，阅读层的字没了 96 毫秒。别的引擎隔到 130 毫秒 */
for(const typewriter of [true,false])test(`游戏自己清掉又画出同一句：字、注音、译文一帧不断（打字机${typewriter?'开':'关'}）`,{timeout:60000},async t=>{
 const own=(...lines)=>page(...lines),half=[...FOUR].slice(0,16).join(''),before=[[0,line('g:7',FOUR,200)],[0,own(row('g:7',FOUR,200))],[5,source(FOUR,2)]];
 const again=(at,after,id)=>[[at,gone('g:'+(id-1),FOUR)],[at,own()],[at+after,line('g:'+id,half,200)],[at+after,own(row('g:'+id,half,200))],[at+after+6,line('g:'+id,FOUR,200)],[at+after+6,own(row('g:'+id,FOUR,200))]];
 const r=await record(t,{profile:Profiles.profileFor({engine:'nexas',exe:'game.exe',layoutReady:'nexas'}),typewriter,before,steps:[...again(20,43,8),...again(700,120,9)],run:1500});if(!r)return;
 const say=summary(r.frames),[first,...rest]=r.frames;assert.ok(first.chars.length===[...FOUR].length&&first.ruby.length&&first.tr,say);
 for(const f of rest){assert.deepEqual(f.chars,first.chars,f.t+' 毫秒字变了 '+say);assert.deepEqual(f.ruby,first.ruby,f.t+' 毫秒注音变了 '+say);assert.equal(f.tr,first.tr,f.t+' 毫秒译文变了 '+say);}
});
/* 2026-12-25 云端实测（QLIE）：同样的事，三个字的短句，隔 70 毫秒 */
test('游戏第一次自己清掉又画出一个短句，隔 70 毫秒：字也不断',{timeout:60000},async t=>{
 const r=await record(t,{profile:Profiles.profileFor({engine:'qlie',exe:'game.exe',layoutReady:'qlie'}),typewriter:false,before:[[0,line('g:7',THREE,200)],[0,page(row('g:7',THREE,200))],[5,source(THREE,2)]],
  steps:[[20,gone('g:7',THREE)],[20,page()],[90,line('g:8',THREE,200)],[90,page(row('g:8',THREE,200))]],run:500});if(!r)return;
 assert.deepEqual(r.frames.filter(f=>f.chars.length!==[...THREE].length).map(f=>f.t),[],'有几帧缺字 '+summary(r.frames));
});
/* 2026-12-25 云端实测（YU-RIS）：点了以后换场景，文字框收起半秒，回来时引擎还没报新句，读完的上一句又整句露了 0.4 秒 */
/* the box goes and comes as the reader service tells it (services/reader.cjs tellVisibility): two messages, and the second is the one that hides the
   sentence. With the first alone the last sentence stood there all the time the box was away */
const box=(at,visible)=>[[at,{type:'dialogVisibility',visible}],[at,{dialogVisible:visible,...!visible&&{reason:'engine'}}]];
for(const [what,adapted,closed] of [['换场景以后文字框回来：点过的上一句不再露出来，新句一到就出',false,false],['在文字框收起时点回来的：上一句马上回来',false,true],['已适配的游戏：文字框回来就显示，和原来一样',true,false]])test(what,{timeout:60000},async t=>{
 const nobody=Profiles.profileFor({engine:'yuris',exe:'game.exe'}),profile=adapted?{...nobody,page:{...nobody.page,rowsAsTyped:false}}:nobody;
 const r=await record(t,{profile,typewriter:false,before:[[0,line('g:7',THREE,200)],[0,page(row('g:7',THREE,200))],[5,source(THREE,2)]],run:1500,
  steps:[[20,{type:'gamePress'}],...box(300,false),...closed?[[600,{type:'gamePress'}]]:[],...box(700,true),...closed||adapted?[]:[[820,source(FOUR,3)],[840,line('g:8',FOUR,200)],[840,page(row('g:8',FOUR,200))]]]});if(!r)return;
 const say=summary(r.frames),after=(a,z)=>r.frames.filter(f=>f.t>a&&f.t<z);
 /* it fades out in 0.12 s (v4.js); from the first frame without it the box is empty until it is told to come back */
 const gone=r.frames.findIndex(f=>!f.chars.length&&!f.tr),back=closed?4:3,away=r.frames.slice(gone).filter(f=>f.sent<=back);
 assert.ok(gone>0&&r.frames[gone].t<600&&r.frames[gone].sent>=3&&away.every(f=>!f.chars.length&&!f.tr),'文字框收着，上一句还在 '+say);
 if(closed||adapted)return assert.ok(after(780,1500).every(f=>f.chars.length===[...THREE].length),'上一句马上回来 '+say);
 /* from there to the end, whatever the timers do: not one frame of the last sentence or its translation */
 const old=new Set(r.frames[0].chars);assert.ok(old.size&&r.frames[0].tr,say);
 assert.deepEqual(r.frames.slice(gone).filter(f=>(f.chars.some(c=>old.has(c))||f.tr===r.frames[0].tr)).map(f=>f.t),[],'读完的上一句又露了出来 '+say);
 assert.ok(r.frames.slice(gone).filter(f=>f.t<840).every(f=>!f.chars.length&&!f.tr),'新句的位置还没来就有字 '+say);
 assert.ok(after(920,1500).every(f=>f.chars.length===[...FOUR].length),'新句到了就出 '+say);
});
/* 2027-01-01 Fate/stay night REMASTERED（命运之夜 重制版）的日志：点了以后 0.38 秒文本框收起，再过 0.49 秒新页的文字、位置、文本框依次在 40 毫秒里
   到齐，可是窗口在新页那里还没开。等它开的这 0.15 秒，淡出的旧页整页又亮了回来。没有新页的时候（打开菜单又关上）旧页照常回来 */
for(const typewriter of [true,false])for(const late of [LATE,120])test(`翻页时文本框回来了，新页的窗口还没开：旧页不再亮回来（窗口晚 ${late} 毫秒，打字机${typewriter?'开':'关'}）`,{timeout:60000},async t=>{
 const r=await record(t,{profile:profiles.gpu(),typewriter,late,before:START,steps:[PRESS,...box(393,false),[886,source(FOUR,3)],[903,line('g:7',FOUR,100)],[904,page(row('g:7',FOUR,100))],...box(924,true)],run:1700});if(!r)return;
 const say=summary(r.frames),[first]=r.frames,old=new Set(first.chars),gone=r.frames.find(f=>f.t>393&&!f.chars.length);
 assert.ok(old.size>=16&&first.tr,say);assert.ok(gone&&gone.t<886,'文本框收起时旧页走了 '+say);
 assert.deepEqual(r.frames.filter(f=>f.t>gone.t&&(f.chars.some(c=>old.has(c))||f.tr===first.tr)).map(f=>f.t),[],'旧页又亮回来 '+say);
 assert.ok(r.frames.at(-1).chars.length===[...FOUR].length&&r.frames.at(-1).tr,'新页画出来了 '+say);
});
test('打开菜单又关上，没有新页：原来的一页照常回来',{timeout:60000},async t=>{
 const r=await record(t,{profile:profiles.gpu(),typewriter:false,before:START,steps:[...box(30,false),...box(400,true)],run:1000});if(!r)return;
 const say=summary(r.frames);assert.ok(r.frames.some(f=>f.t<400&&!f.chars.length),say);assert.deepEqual(r.frames.at(-1).chars,r.frames[0].chars,say);
});
test('文字框收起又回来，没有新句：上一句稍后照样回来',{timeout:60000},async t=>{
 const r=await record(t,{profile:Profiles.profileFor({engine:'yuris',exe:'game.exe'}),typewriter:false,before:[[0,line('g:7',THREE,200)],[0,page(row('g:7',THREE,200))],[5,source(THREE,2)]],run:1500,
  steps:[[20,{type:'gamePress'}],...box(300,false),...box(700,true)]});if(!r)return;
 assert.ok(r.frames.filter(f=>f.t>1100).every(f=>f.chars.length===[...THREE].length),summary(r.frames));
});
/* 2026-12-26 云端实测（旧版 Majiro）：一句分两次画成两行，游戏清页时只报最后画的那一行；日文收走了，译文跳到旁边又留了 0.8 秒 */
test('分两次画成的一句被游戏清掉：译文和日文一起走，不留在空框里',{timeout:60000},async t=>{
 const r=await record(t,{profile:Profiles.profileFor({engine:'majiro',exe:'game.exe'}),typewriter:false,
  before:[[0,line('g:7',ONE,200)],[0,page(row('g:7',ONE,200))],[5,source(ONE,2)],[600,line('g:8',THREE,250)],[0,page(row('g:7',ONE,200),row('g:8',THREE,250))],[5,source(ONE+THREE,3)]],
  steps:[PRESS,[20,gone('g:8',THREE)],[20,page()],[1100,line('g:9',FOUR,200)],[1100,page(row('g:9',FOUR,200))],[1150,source(FOUR,4)]],run:1900});if(!r)return;
 const say=summary(r.frames);assert.ok(r.frames[0].chars.length===[...ONE+THREE].length&&r.frames[0].tr,say);
 assert.deepEqual(r.frames.filter(f=>!f.chars.length&&f.tr).map(f=>f.t),[],'日文已经不在，译文还在 '+say);
 assert.ok(r.frames.at(-1).chars.length===[...FOUR].length&&r.frames.at(-1).tr,'下一句照样有译文 '+say);
});
test('已适配的游戏：没人点就清掉的那一页，还是下一帧就收走',{timeout:60000},async t=>{
 const nobody=Profiles.profileFor({engine:'nexas',exe:'game.exe',layoutReady:'nexas'}),profile={...nobody,page:{...nobody.page,rowsAsTyped:false}};
 const r=await record(t,{profile,typewriter:false,before:[[0,line('g:7',FOUR,200)],[0,page(row('g:7',FOUR,200))],[5,source(FOUR,2)]],steps:[[20,gone('g:7',FOUR)],[20,page()]],run:300});if(!r)return;
 const last=r.frames.findLast(f=>f.chars.length).t;assert.ok(last<=20+40,'字留到 '+last+' 毫秒 '+summary(r.frames));
});
/* 2026-12-25 (RealLive, cloud run: 「いってらっしゃい」 stands after its speaker's name, the next sentence has none and begins two characters further
   left): the first character was painted where the window was not open yet, and only its right edge showed for 0.1 s */
for(const [what,late] of [['文字先到',[[60,source(FOUR,3)],[75,1]]],['位置先到',[[60,1],[90,source(FOUR,3)]]]])for(const typewriter of [true,false])for(const paged of [true,false])for(const slow of [LATE,100])test(`新句比上一句更靠左：第一个字不会只露半边（${what}，${paged?'整页':'单句'}，打字机${typewriter?'开':'关'}${slow>LATE?'，窗口晚 '+slow+' 毫秒才开':''}）`,{timeout:60000},async t=>{
 const from=(x,text,y)=>at(text,y).map(q=>[q[0]+x,...q.slice(1)]),place=(id,text,x)=>paged?{...page({...row(id,text,200),rects:from(x,text,200)})}:{...line(id,text,200),rects:from(x,text,200)};
 const r=await record(t,{late:slow,profile:profiles.gpu(),typewriter,before:[[0,place('g:1',TWO,60)],[5,source(TWO,1)]],
  steps:[PRESS,[20,paged?page():{type:'textPlace',clear:true}],...late.map(([ms,m])=>[ms,m===1?place('g:2',FOUR,0):m])]});if(!r)return;
 const cut=r.frames.filter(f=>f.cut);assert.deepEqual(cut.map(f=>f.t+':'+f.cut),[],summary(r.frames));
 assert.ok(r.frames.at(-1).chars.some(c=>c.startsWith('200,')),'新句画出来了 '+summary(r.frames));
});
