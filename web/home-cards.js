// SPDX-License-Identifier: GPL-3.0-or-later
/* 首页首屏的卡牌（2026-12-17 店主：精选推荐很好但太 Steam 了，结合以前的卡牌和翻卡，预览图和简介都留着）。两个方案先都做出来给店主挑：
   A「今日之牌」：一手扇形展开的竖版作品牌，从牌堆发出来；点哪张，它升到中间立体翻面，背面是信息牌（截图、作品名、简介、类型、评分、按钮），
     其余的牌分到两边；首屏背景是这张的清楚截图，左右和下沿渐隐到用户背景里，不糊。
   B「场牌 + 手牌」：左边一张翻开的大场牌（信息牌），右边一块桌垫放它的大截图，右下一排手牌；点哪张就用原来首页的出牌动画打到场上，
     原来的场牌收回手牌。
   复用原来的东西，不另写：出牌、收牌和发牌的路线是 home-hand.js 的十种飞行；倾斜和边缘感应是 holo-card.js；翻面是详情页的 detail-flip.js；
   牌背是原来首页的牌背（home-tv.css 的 .tv-back）；截图里带对话框的排在后面（textbox-detect.js）。
   动效只在发牌、出牌、翻面时跑，没有常驻循环；减少动态效果时全部换成淡入淡出。 */
import {flightFrames,createHand} from './home-hand.js';
import {cardify} from './holo-card.js';
import {turnOver} from './detail-flip.js';
import {imageHasTextBox} from './textbox-detect.js';

const LOGO=new URL('./assets/megulit-logo.svg',import.meta.url).href;
const BACK=`<span class="tv-back hc-backart"><img src="${LOGO}" alt=""><i></i><i></i><i></i><i></i></span>`;
const WORDS={
 zh:{detail:'详情',vndb:'VNDB 页面',shot:n=>`第 ${n} 张截图`},
 en:{detail:'Details',vndb:'VNDB page',shot:n=>`Screenshot ${n}`},
 ja:{detail:'詳細',vndb:'VNDB のページ',shot:n=>`スクリーンショット ${n}`}};
/* 简介开头常有一行「◆故事简介」「【あらすじ】」这样的小标题，牌上放不下，去掉 */
const plot=text=>String(text).trim().replace(/^[\s◆◇■□●○★☆【\[]*(故事)?(简介|簡介|剧情|劇情|あらすじ|ストーリー|story|synopsis)[】\]：:]*\s*/i,'').trim();
const calm=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE='cubic-bezier(.22,1.22,.36,1)';

/* 截图排序：没检测到对话框的在前（检测只用缩略图，结果记住） */
const boxed=new Map();
async function cleanFirst(w,fetchImage){
 const list=await Promise.all(w.shots.slice(0,6).map(async s=>{
  if(!boxed.has(s.thumb)){let hit=false;const src=await fetchImage(s.thumb);
   if(src){const img=new Image();img.src=src;try{await img.decode();hit=imageHasTextBox(img);}catch{}}boxed.set(s.thumb,hit);}
  return [s,boxed.get(s.thumb)];}));
 return [...list.filter(x=>!x[1]),...list.filter(x=>x[1])].map(x=>x[0]);
}

export function mountHomeCards(stage,o){
 const {variant='a',api,locale,esc,fetchImage}=o,w8=WORDS[locale]||WORDS.zh;
 const seen=new Set(),works=o.works.filter(w=>w.cover&&w.shots.length&&!seen.has(w.vndb)&&seen.add(w.vndb)).slice(0,7);
 if(works.length<3)return null;
 const byId=new Map(works.map(w=>[w.vndb,w])),cleanups=[];let stopped=false;
 const alive=()=>!stopped&&stage.isConnected;

 /* 一张牌：正面封面，背面平时是牌背，翻开时换成信息牌 */
 const info=w=>{const kinds=o.kinds(w,3),score=w.rating>0&&w.votes>=50?w.rating.toFixed(1):'';
  return `<div class="hc-shots"><img class="hc-shot" alt=""><div class="hc-pips">${w.shots.slice(0,4).map((_,k)=>`<button type="button" class="hc-pip" data-hc-shot="${k}" aria-label="${esc(w8.shot(k+1))}"></button>`).join('')}</div></div>
   <div class="hc-text"><h3 class="hc-title" lang="ja">${esc(w.title)}</h3>${o.sub(w)?`<p class="hc-sub">${esc(o.sub(w))}</p>`:''}<p class="hc-by">${esc([w.dev,o.date(w)].filter(Boolean).join(' · '))}</p><p class="hc-syn"></p>
    <p class="hc-meta">${score?`<span class="hd-score" title="${esc(o.scoreLine(w))}">${score}</span>`:''}${kinds.map(k=>`<span class="hc-kind">${esc(k)}</span>`).join('')}${o.ok(w)}</p>
    <div class="hc-acts">${o.primary(w,'hd-mid')}<button type="button" class="dh-secondary hc-more" ${w.gameId?`data-detail="${esc(w.gameId)}"`:`data-hc-vndb="${esc(w.vndb)}"`}>${esc(w.gameId?w8.detail:w8.vndb)}</button></div>
    <p class="hd-state" data-state-for="${esc(w.vndb)}" hidden></p></div>`;};
 const cardHTML=(w,cls='')=>`<div class="hc-card tv-card tv-holo dtv-flipcard ${cls}" role="button" tabindex="0" aria-pressed="false" data-hc="${esc(w.vndb)}" aria-label="${esc(w.title)}">
  <div class="tv-face dtv-tilt"><div class="dtv-flip"><div class="dtv-side dtv-front"><img class="hc-cover" alt=""><i class="tv-foil"></i><i class="tv-glare"></i></div>
  <div class="dtv-side dtv-back" aria-hidden="true">${BACK}<div class="hc-info"></div></div></div></div></div>`;
 const coverOf=card=>{const w=byId.get(card.dataset.hc);fetchImage(w.cover).then(src=>{if(src&&alive())card.querySelector('.hc-cover').src=src;});};

 /* 翻成信息牌：先把背面换成这部的信息（这时朝外的是正面，看不到换），再翻 */
 async function openInfo(card,w){
  const box=card.querySelector('.hc-info');if(box.dataset.for!==w.vndb){box.dataset.for=w.vndb;box.innerHTML=info(w);o.paintStates();
   cleanFirst(w,fetchImage).then(shots=>{if(!alive()||box.dataset.for!==w.vndb)return;box._shots=shots;pick(box,0);});
   api('home_synopsis',{vndb:w.vndb,title:w.title,latin:w.latin,locale}).then(s=>{const p=box.querySelector('.hc-syn');if(p&&box.dataset.for===w.vndb&&s?.text){p.textContent=plot(s.text);p.lang=s.lang||'';}}).catch(()=>{});}
  card.classList.add('is-info');card.setAttribute('aria-pressed','true');card.querySelector('.dtv-back').setAttribute('aria-hidden','false');card.querySelector('.dtv-front').setAttribute('aria-hidden','true');
  await turnOver(card,card.querySelector('.dtv-flip'),0,180);
 }
 async function closeInfo(card,{quick=false}={}){
  if(!card.classList.contains('is-info'))return;card.setAttribute('aria-pressed','false');card.querySelector('.dtv-back').setAttribute('aria-hidden','true');card.querySelector('.dtv-front').setAttribute('aria-hidden','false');
  await turnOver(card,card.querySelector('.dtv-flip'),180,360,{duration:quick?560:980});card.classList.remove('is-info');
 }
 /* 信息牌上点小圆点换截图；背景（A）或桌垫（B）跟着换 */
 function pick(box,k){const shots=box._shots||byId.get(box.dataset.for)?.shots||[],s=shots[k];if(!s)return;
  const img=box.querySelector('.hc-shot');img.dataset.url=s.url;fetchImage(s.url).then(src=>{if(src&&img.dataset.url===s.url){img.src=src;img.classList.add('in');}});
  box.querySelectorAll('.hc-pip').forEach((b,j)=>b.setAttribute('aria-current',String(j===k)));backdrop(s.url);}
 stage.addEventListener('click',e=>{const b=e.target.closest?.('button');if(!b||!stage.contains(b))return;
  if(b.dataset.hcShot){e.stopPropagation();pick(b.closest('.hc-info'),Number(b.dataset.hcShot));}
  else if(b.dataset.hcVndb){e.stopPropagation();api('charts_open',{url:'https://vndb.org/'+b.dataset.hcVndb}).catch(()=>{});}});

 /* 大图两层交替淡入（A 是首屏背景，B 是桌垫） */
 let bgUrl='',bgTurn=0;
 function backdrop(url){const box=stage.querySelector('.hc-bg');if(!box||url===bgUrl)return;bgUrl=url;
  fetchImage(url).then(src=>{if(!src||!alive()||bgUrl!==url)return;const imgs=box.querySelectorAll('img'),next=imgs[bgTurn=1-bgTurn];
   next.src=src;next.decode().catch(()=>{}).then(()=>{if(bgUrl!==url)return;imgs.forEach(i=>i.classList.toggle('on',i===next));});});}

 /* 发牌：从牌堆沿 home-hand 的飞行路线飞到位置，路上从背面翻到正面 */
 function dealIn(el,turnEl,from,to,size,delay,kind='toss'){
  if(calm()){el.animate([{opacity:0},{opacity:1}],{duration:200,delay:delay*.3,fill:'backwards'});return;}
  const frames=flightFrames(kind,from,to,24),n=frames.length-1,turn=i=>`rotateY(${(180*(1-Math.min(1,i/n/.85))).toFixed(1)}deg)`,same=turnEl===el;
  el.animate(frames.map((p,i)=>({transform:`translate3d(${(p.x-size.w/2).toFixed(1)}px,${(p.y-size.h/2).toFixed(1)}px,0) rotate(${p.r.toFixed(2)}deg)${same?' '+turn(i):''} scale(${p.s.toFixed(4)})`})),{duration:700,delay,easing:'linear',fill:'backwards'});
  if(!same)turnEl.animate(frames.map((_,i)=>({transform:turn(i)})),{duration:700,delay,easing:'cubic-bezier(.4,0,.2,1)',fill:'backwards'});
 }

 const stop=variant==='b'?fieldAndHand():todayCards();
 return {stop:()=>{stopped=true;stop?.();cleanups.forEach(f=>{try{f();}catch{}});}};

 /* ---------- A：今日之牌 ---------- */
 function todayCards(){
  stage.innerHTML=`<div class="hc-bg" aria-hidden="true"><img alt=""><img alt=""></div><div class="hc-table hc-a">${works.map(w=>cardHTML(w)).join('')}<div class="hc-deck" aria-hidden="true">${BACK.repeat(4)}</div></div>`;
  const table=stage.querySelector('.hc-table'),cards=[...table.querySelectorAll('.hc-card')],deck=table.querySelector('.hc-deck');
  cards.forEach(coverOf);
  let open=-1,busy=false,want=-1;
  const size=()=>{const w=cards[0].offsetWidth;return {w,h:w*4/3};};
  /* 位置（台面像素，牌中心）：没翻开时一整手扇形；翻开一张时它在正中，其余的分两半在两边 */
  function poses(openIdx){const W=table.clientWidth,H=table.clientHeight,{w,h}=size(),s=.5,cw=w*s,ch=h*s,out=[];
   const fan=(list,cx,spread)=>{const n=list.length,step=Math.min(cw*.7,spread/Math.max(1,n-1));list.forEach((i,j)=>{const off=j-(n-1)/2;
    out[i]={x:cx+off*step,y:H-ch/2-8+off*off*6,r:off*5,s,z:10+j};});};
   if(openIdx<0){fan(cards.map((_,i)=>i),W/2,Math.min(W*.6,cw*5));return out;}
   const rest=cards.map((_,i)=>i).filter(i=>i!==openIdx),half=Math.ceil(rest.length/2),side=(W-w)/2-24;
   fan(rest.slice(0,half),side/2,side-cw);fan(rest.slice(half),W-side/2,side-cw);
   out[openIdx]={x:W/2,y:h/2+8,r:0,s:1,z:100};return out;}
  const tf=(p,{w,h})=>`translate3d(${(p.x-w/2).toFixed(1)}px,${(p.y-h/2).toFixed(1)}px,0) rotate(${p.r.toFixed(2)}deg) scale(${p.s})`;
  /* 从现在画着的位置动到新位置（中途打断也接得上） */
  function place(list,ms=520){const sz=size(),from=cards.map(c=>c.style.transform&&!calm()?getComputedStyle(c).transform:null);
   cards.forEach((c,i)=>{const p=list[i],to=tf(p,sz);c.style.zIndex=String(p.z);c.classList.toggle('is-fan',p.s<1);c.getAnimations().forEach(a=>a.cancel());
    const a=from[i];c.style.transform=to;if(a&&a!=='none'&&a!==getComputedStyle(c).transform)c.animate([{transform:a},{transform:to}],{duration:ms,easing:EASE});});}
  /* 翻牌途中点的牌记下来，翻完接着翻它（不丢点击） */
  async function choose(i){if(!alive())return;if(busy){want=i;return;}if(i===open)return;busy=true;const prev=open;open=i;
   const w=byId.get(cards[i].dataset.hc);
   if(prev>=0)closeInfo(cards[prev]);
   place(poses(i));await new Promise(r=>setTimeout(r,calm()?0:180));if(!alive())return;
   await openInfo(cards[i],w);busy=false;if(want>=0){const k=want;want=-1;choose(k);}}
  table.addEventListener('click',e=>{if(e.target.closest('button'))return;const c=e.target.closest('.hc-card');if(c){const i=cards.indexOf(c);if(i!==open)choose(i);}});
  table.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.classList?.contains('hc-card')){e.preventDefault();choose(cards.indexOf(e.target));}});
  cards.forEach(c=>cleanups.push(cardify(c)));
  /* 进页面：牌从右下的牌堆依次发出来，扇形排好，再把第一张翻开 */
  const W=table.clientWidth,H=table.clientHeight,sz=size(),start=poses(-1),from={x:W-sz.w*.3,y:H-sz.h*.28,r:-10,s:.42};
  place(start,0);cards.forEach((c,i)=>{c.style.transform=tf(start[i],sz);dealIn(c,c.querySelector('.dtv-flip'),from,start[i],sz,i*80);});
  const dealt=calm()?240:cards.length*80+760;
  deck.animate([{opacity:1},{opacity:1,offset:.85},{opacity:0}],{duration:dealt,fill:'forwards'});
  const timer=setTimeout(()=>choose(0),dealt);cleanups.push(()=>clearTimeout(timer));
  const resize=()=>{if(open>=0||!busy)place(poses(open),0);};addEventListener('resize',resize);cleanups.push(()=>removeEventListener('resize',resize));
  return null;
 }

 /* ---------- B：场牌 + 手牌 ---------- */
 function fieldAndHand(){
  stage.innerHTML=`<div class="hc-table hc-b"><div class="hc-mat hc-bg" aria-hidden="true"><img alt=""><img alt=""></div>${cardHTML(works[0],'hc-field')}
   <div class="hc-hand"></div><div class="hc-fly" aria-hidden="true"></div><div class="hc-deck" aria-hidden="true">${BACK.repeat(4)}</div></div>`;
  const table=stage.querySelector('.hc-table'),field=table.querySelector('.hc-field'),handBox=table.querySelector('.hc-hand'),deck=table.querySelector('.hc-deck');
  let current=null,busy=false,want='';const art=w=>w.src?`url("${w.src}") center/cover`:'#1d1216';
  const games=works.map(w=>({id:w.vndb,title:w.title,src:''}));
  field.style.visibility='hidden';cleanups.push(cardify(field));
  /* 桌垫先放第一部的截图，不空着等出牌 */
  cleanFirst(works[0],fetchImage).then(shots=>{if(alive()&&!bgUrl&&shots[0])backdrop(shots[0].url);});
  const hand=createHand({root:table,box:handBox,layer:table.querySelector('.hc-fly'),cover:field,art,back:`<img src="${LOGO}" alt="">`,reduced:calm(),fieldTilt:0,backHTML:BACK,
   cardWidth:()=>Math.max(88,Math.min(124,handBox.clientWidth/6.4)),field:()=>null,
   onPlay:()=>{field.style.visibility='hidden';},
   onLand:async g=>{if(!alive())return;const w=byId.get(g.id);current=g.id;field.dataset.hc=g.id;field.setAttribute('aria-label',w.title);
    field.querySelector('.hc-cover').src=g.src;field.querySelector('.dtv-flip').style.transform='rotateY(0deg)';field.classList.remove('is-info');field.style.visibility='';
    await openInfo(field,w);busy=false;if(want){const id=want;want='';playCard(id);}}});
  cleanups.push(()=>hand.stop());
  /* 场牌翻着信息面时，先把它翻回封面再出牌，收回手牌的那张是封面朝上 */
  async function playCard(id){if(!alive())return;if(busy){want=id;return;}if(id===current)return;busy=true;if(field.classList.contains('is-info'))await closeInfo(field,{quick:true});if(alive())hand.play(id);}
  handBox.addEventListener('click',e=>{const c=e.target.closest('.tv-hc');if(!c)return;e.stopPropagation();playCard(c.dataset.id);},true);
  /* 封面先取好（出牌的飞行牌用它做正面），再发牌 */
  Promise.all(games.map(g=>Promise.race([fetchImage(byId.get(g.id).cover),new Promise(r=>setTimeout(()=>r(''),4000))]).then(src=>{g.src=src||'';}))).then(()=>{
   if(!alive())return;hand.render(games,null);
   const {pos,m}=hand.state.lastLayout||{};if(!pos)return;const sz={w:m.cw,h:m.ch},from={x:-m.cw*.4,y:m.H-m.ch*.3,r:-12,s:1};
   [...handBox.querySelectorAll('.tv-hc')].forEach((el,i)=>{const p=pos[i];if(p)dealIn(el,el,from,{x:p.x,y:p.y,r:p.a,s:p.s},sz,i*80,'toss');});
   const dealt=calm()?240:games.length*80+760;deck.animate([{opacity:1},{opacity:1,offset:.85},{opacity:0}],{duration:dealt,fill:'forwards'});
   const timer=setTimeout(()=>{if(alive()){busy=true;hand.play(games[0].id);}},dealt);cleanups.push(()=>clearTimeout(timer));});
  return null;
 }
}
