// SPDX-License-Identifier: GPL-3.0-or-later
/* 首页首屏「今日之牌」（2026-12-17 店主：精选推荐很好但太 Steam 了，结合以前的卡牌和翻卡，预览图和简介都留着；挑了这个方案，翻开的那张改成横版）。
   一手扇形展开的竖版作品牌从牌堆发出来；点哪张，它升到中间，翻面的同时展成截图牌（大截图和一排小截图），落定后右边的信息栏
   （作品名、简介、类型、评分、按钮）像抽屉一样从牌的右沿后面拉出来（2026-12-17 店主），其余的牌分到两边；换一张时，抽屉先收回去，
   牌再翻回竖牌回到扇形里，新的那张翻开落定后再拉开抽屉。首屏背景是翻开那张的清楚截图，
   左右和下沿渐隐到用户背景里，不糊。
   复用原来的东西，不另写：发牌的路线是 home-hand.js 的飞行；倾斜和边缘感应是 holo-card.js；翻面是详情页的 detail-flip.js；
   牌背是原来首页的牌背（home-tv.css 的 .tv-back）；截图里带对话框的排在后面（textbox-detect.js）。
   小说和漫画分区（book）是同一套牌：翻开后左边是封面大图（牌只有封面那么宽），右边抽屉里的字和按钮由首页给（text、fill）；没有截图，也不换背景。
   换分区时 gather() 把牌收回牌堆：翻开的那张先收抽屉、翻回竖牌，其余的沿发牌的路线倒着飞回去，路上翻到背面；首页再拿新分区的牌重新发。
   动效只在发牌、翻面时跑，没有常驻循环；减少动态效果时全部换成淡入淡出。 */
import {flightFrames} from './home-hand.js';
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
export const plot=text=>String(text).trim().replace(/^[\s◆◇■□●○★☆【\[]*(故事)?(简介|簡介|剧情|劇情|あらすじ|ストーリー|story|synopsis)[】\]：:]*\s*/i,'').trim();
const calm=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE='cubic-bezier(.22,1.22,.36,1)';
/* 竖牌翻面的同时展成截图牌；落定后停一下，抽屉拉开：起步快、收尾带一点阻尼和很轻的回弹。收抽屉快、先慢后快。
   换一张：收抽屉 → 翻回（新牌在中途开始翻）→ 落定 → 拉开，一共约 1.3 秒 */
const FLIP_MS=600,CLOSE_MS=460,GROW='cubic-bezier(.5,0,.2,1)';
const PAUSE_MS=100,DRAWER_MS=300,DRAWER='cubic-bezier(.16,1.1,.3,1)',SHUT_MS=180,SHUT='cubic-bezier(.55,0,.75,.25)';
const CARD={w:336,h:448},GATHER_MS=460;

/* 截图排序：没检测到对话框的在前（检测只用缩略图，结果记住） */
const boxed=new Map();
export async function cleanFirst(w,fetchImage){
 const list=await Promise.all(w.shots.slice(0,6).map(async s=>{
  if(!boxed.has(s.thumb)){let hit=false;const src=await fetchImage(s.thumb);
   if(src){const img=new Image();img.src=src;try{await img.decode();hit=imageHasTextBox(img);}catch{}}boxed.set(s.thumb,hit);}
  return [s,boxed.get(s.thumb)];}));
 return [...list.filter(x=>!x[1]),...list.filter(x=>x[1])].map(x=>x[0]);
}

export function mountHomeCards(stage,o){
 const {api,locale,esc,fetchImage}=o,w8=WORDS[locale]||WORDS.zh,book=!!o.book,key=w=>w.vndb||w.key;
 const seen=new Set(),works=o.works.filter(w=>w.cover&&(book||w.shots.length)&&!seen.has(key(w))&&seen.add(key(w))).slice(0,7);
 if(works.length<3)return null;
 const byId=new Map(works.map(w=>[key(w),w])),cleanups=[];let stopped=false,leaving=false;
 const alive=()=>!stopped&&stage.isConnected;

 /* 一张牌：正面封面，背面平时是牌背，翻开时换成横版信息牌 */
 const info=w=>book?`<div class="hc-media"><div class="hc-shots"><img class="hc-shot" alt=""></div></div><div class="hc-text">${o.text(w)}</div>`:gameInfo(w);
 const gameInfo=w=>{const kinds=o.kinds(w,3),score=w.rating>0&&w.votes>=50?w.rating.toFixed(1):'',shots=w.shots.slice(0,4);
  return `<div class="hc-media"><div class="hc-shots"><img class="hc-shot" alt=""></div>
   <div class="hc-thumbs">${shots.map((_,k)=>`<button type="button" class="hc-thumb" data-hc-shot="${k}" aria-label="${esc(w8.shot(k+1))}"><img alt=""></button>`).join('')}</div></div>
   <div class="hc-text"><h3 class="hc-title" lang="ja">${esc(w.title)}</h3>${o.sub(w)?`<p class="hc-sub">${esc(o.sub(w))}</p>`:''}<p class="hc-by">${esc([w.dev,o.date(w)].filter(Boolean).join(' · '))}</p><p class="hc-syn"></p>
    <p class="hc-meta">${score?`<span class="hd-score" title="${esc(o.scoreLine(w))}">${score}</span>`:''}${kinds.map(k=>`<span class="hc-kind">${esc(k)}</span>`).join('')}${o.ok(w)}</p>
    <div class="hc-acts">${o.primary(w,'hd-mid')}<button type="button" class="dh-secondary hc-more" ${w.gameId?`data-detail="${esc(w.gameId)}"`:`data-hc-vndb="${esc(w.vndb)}"`}>${esc(w.gameId?w8.detail:w8.vndb)}</button></div>
    <p class="hd-state" data-state-for="${esc(w.vndb)}" hidden></p></div>`;};
 const cardHTML=w=>`<div class="hc-card tv-card tv-holo dtv-flipcard" role="button" tabindex="0" aria-pressed="false" data-hc="${esc(key(w))}" aria-label="${esc(w.title)}">
  <div class="tv-face dtv-tilt"><div class="dtv-flip"><div class="dtv-side dtv-front"><img class="hc-cover" alt=""><i class="tv-foil"></i><i class="tv-glare"></i></div>
  <div class="dtv-side dtv-back" aria-hidden="true">${BACK}<div class="hc-clip"><div class="hc-info"></div></div><i class="tv-glare"></i></div></div></div></div>`;

 stage.innerHTML=`<div class="hc-bg" aria-hidden="true"><img alt=""><img alt=""></div><div class="hc-table${book?' is-book':''}">${works.map(cardHTML).join('')}<div class="hc-deck" aria-hidden="true">${BACK.repeat(4)}</div></div>`;
 const table=stage.querySelector('.hc-table'),cards=[...table.querySelectorAll('.hc-card')],deck=table.querySelector('.hc-deck');
 cards.forEach(card=>{const w=byId.get(card.dataset.hc);fetchImage(w.big||w.cover).then(src=>{if(src&&alive())card.querySelector('.hc-cover').src=src;});});

 /* 横牌的大小跟着首屏宽度：约占 76%（最宽 1040），左边 60% 是 16:9 大图加一排四张小图，高度由它算出来（留白见 home-discover.css 的 .hc-media）；
    小说和漫画左边是一张 3:4 的封面，只占封面那么宽（mw），剩下的给抽屉。台面比横牌高出放扇形的地方（扇形牌露出横牌下沿 48px，2026-12-18 收紧，原来 80px 下面空一大块） */
 let wide={w:912,h:400,mw:547};
 function measure(){const W=table.clientWidth||1200,ww=Math.round(Math.max(640,Math.min(1040,W*.76))),inner=ww*.6-16,
   wh=Math.round(Math.max(400,16+inner*9/16+8+(inner-24)/4*9/16+16)),mw=book?Math.round((wh-32)*3/4)+16:Math.round(ww*.6);
  wide={w:ww,h:wh,mw};table.style.setProperty('--hc-ww',ww+'px');table.style.setProperty('--hc-wh',wh+'px');table.style.setProperty('--hc-mw',mw+'px');table.style.height=Math.max(424,wh+64)+'px';}
 measure();
 /* 信息栏的简介能放几行（home-discover.css 的 .hc-syn，行高 28）：信息栏的高度减去标题、副标题、分数标签、按钮这些占掉的，剩下的放简介。
    不按简介自己的高度算：行数定了简介的高度，再拿它算行数会卡在第一次量到的那个数（牌还没翻开时只有一行）。
    信息栏和里面每一项变高变矮（翻开、改窗口、作者和标签晚到）都重算 */
 const px=v=>parseFloat(v)||0;
 function fitText(text){const syn=text.querySelector('.hc-syn');if(!syn)return;const cs=getComputedStyle(text);let room=text.clientHeight-px(cs.paddingTop)-px(cs.paddingBottom)-px(getComputedStyle(syn).marginTop);
  for(const c of text.children){if(c===syn)continue;const s=getComputedStyle(c);if(s.display!=='none')room-=c.offsetHeight+px(s.marginTop)+px(s.marginBottom);}
  const n=String(Math.max(1,Math.floor((room+2)/28)));if(syn.style.getPropertyValue('--hc-lines')!==n)syn.style.setProperty('--hc-lines',n);}
 const lines=new ResizeObserver(list=>{const done=new Set();for(const e of list){const t=e.target.closest('.hc-text');if(t&&!done.has(t)){done.add(t);fitText(t);}}});
 const watch=(box,on)=>{const t=box.querySelector('.hc-text');if(!t)return;for(const n of [t,...t.children])on?lines.observe(n):lines.unobserve(n);};
 cleanups.push(()=>lines.disconnect());

 /* 信息牌：先把背面换成这部的信息（这时朝外的是正面，看不到换）；再翻回已经填过的这张时，背景和大图回到它上次选的那张截图 */
 function fillInfo(card,w){const box=card.querySelector('.hc-info');if(box.dataset.for===key(w)){if(box._shots)pick(box,box._k||0);return;}
  box.dataset.for=key(w);watch(box,false);box.innerHTML=info(w);watch(box,true);
  if(book){const img=box.querySelector('.hc-shot');fetchImage(w.big||w.cover).then(src=>{if(src&&box.dataset.for===key(w)){img.src=src;img.classList.add('in');}});o.fill?.(w,box);return;}
  o.paintStates();
  cleanFirst(w,fetchImage).then(shots=>{if(!alive()||box.dataset.for!==w.vndb)return;box._shots=shots;
   box.querySelectorAll('.hc-thumb img').forEach((img,k)=>{const s=shots[k];if(s)fetchImage(s.thumb).then(src=>{if(src&&box._shots===shots)img.src=src;});});pick(box,0);});
  api('home_synopsis',{vndb:w.vndb,title:w.title,latin:w.latin,locale}).then(s=>{const p=box.querySelector('.hc-syn');if(p&&box.dataset.for===w.vndb&&s?.text){p.textContent=plot(s.text);p.lang=s.lang||'';}}).catch(()=>{});}
 const faces=(card,open)=>{card.setAttribute('aria-pressed',String(open));card.querySelector('.dtv-back').setAttribute('aria-hidden',String(!open));card.querySelector('.dtv-front').setAttribute('aria-hidden',String(open));};
 /* 点小图换大图；背景跟着换（只跟翻开的那张：别的牌的截图晚到时不动背景） */
 function pick(box,k){const shots=box._shots||byId.get(box.dataset.for)?.shots||[],s=shots[k];if(!s)return;box._k=k;
  const img=box.querySelector('.hc-shot');img.dataset.url=s.url;fetchImage(s.url).then(src=>{if(src&&img.dataset.url===s.url){img.src=src;img.classList.add('in');}});
  box.querySelectorAll('.hc-thumb').forEach((b,j)=>b.setAttribute('aria-current',String(j===k)));if(box.closest('.hc-card')===cards[current])backdrop(s.url);}
 /* 首页换分区会在同一个 stage 上重新发牌：监听挂在 stage 上，停的时候摘掉，不然一次点击会被每一手牌各处理一遍（Codex #2531 P2） */
 const onStage=e=>{const b=e.target.closest?.('button');if(!b||!stage.contains(b))return;
  if(b.dataset.hcShot){e.stopPropagation();pick(b.closest('.hc-info'),Number(b.dataset.hcShot));}
  else if(b.dataset.hcVndb){e.stopPropagation();api('charts_open',{url:'https://vndb.org/'+b.dataset.hcVndb}).catch(()=>{});}};
 stage.addEventListener('click',onStage);cleanups.push(()=>stage.removeEventListener('click',onStage));

 /* 背景大图两层交替淡入 */
 let bgUrl='',bgTurn=0;
 function backdrop(url){const box=stage.querySelector('.hc-bg');if(url===bgUrl)return;bgUrl=url;
  fetchImage(url).then(src=>{if(!src||!alive()||bgUrl!==url)return;const imgs=box.querySelectorAll('img'),next=imgs[bgTurn=1-bgTurn];
   next.src=src;next.decode().catch(()=>{}).then(()=>{if(bgUrl!==url)return;imgs.forEach(i=>i.classList.toggle('on',i===next));});});}

 /* 位置（台面像素，牌中心）：没翻开时一整手扇形；翻开一张时它是中间靠上的横牌，其余的分两半扇在两边下方，窄了就收到横牌后面 */
 function poses(openIdx){const W=table.clientWidth,H=table.clientHeight,s=.5,cw=CARD.w*s,ch=CARD.h*s,out=[];
  /* edge：两侧的半扇不出首屏内容区太多（最多 16px），放不下的部分压到横牌后面 */
  const fan=(list,cx,spread,edge=0)=>{const n=list.length,step=Math.min(cw*.7,Math.max(cw*.3,spread/Math.max(1,n-1))),reach=(n-1)/2*step+cw/2-16;
   if(edge<0)cx=Math.max(cx,reach);if(edge>0)cx=Math.min(cx,W-reach);list.forEach((i,j)=>{const off=j-(n-1)/2;
   out[i]={x:cx+off*step,y:H-ch/2-8+off*off*6,r:off*5,s,z:10+j,size:CARD};});};
  if(openIdx<0){fan(cards.map((_,i)=>i),W/2,Math.min(W*.6,cw*5));return out;}
  const rest=cards.map((_,i)=>i).filter(i=>i!==openIdx),half=Math.ceil(rest.length/2),side=Math.max(cw,(W-wide.w)/2);
  fan(rest.slice(0,half),side/2-8,side-cw,-1);fan(rest.slice(half),W-side/2+8,side-cw,1);
  out[openIdx]={x:W/2,y:16+wide.h/2,r:0,s:1,z:100,size:wide};return out;}
 /* 抽屉没拉开时：只有左边截图（封面）那么宽（.hc-media 是 mw，左边留 16px，右边也留 16px），左沿和横牌的左沿对齐 */
 function shut(){const w=wide.mw+16;return {x:table.clientWidth/2-wide.w/2+w/2,y:16+wide.h/2,r:0,s:1,z:100,size:{w,h:wide.h}};}
 const tf=p=>`translate3d(${(p.x-p.size.w/2).toFixed(1)}px,${(p.y-p.size.h/2).toFixed(1)}px,0) rotate(${p.r.toFixed(2)}deg) scale(${p.s})`;
 /* 从现在画着的位置和大小动到新的（中途打断也接得上）；尺寸和位置一起插值，牌心走直线 */
 function move(c,p,ms=520,easing=EASE,id=''){const cs=getComputedStyle(c),from={transform:cs.transform,width:cs.width,height:cs.height};
  c.getAnimations().forEach(a=>a.cancel());const to={transform:tf(p),width:p.size.w+'px',height:p.size.h+'px'};
  Object.assign(c.style,to);c.style.zIndex=String(p.z);c.classList.toggle('is-fan',p.s<1);
  if(ms&&!calm()&&from.transform!=='none')c.animate([from,to],{duration:ms,easing,id});}
 const place=(list,ms)=>cards.forEach((c,i)=>move(c,list[i],ms));
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const flipOf=c=>c.querySelector('.dtv-flip');

 /* 翻开：飞到中间、翻面、展成截图牌，落定后停一下再拉开抽屉（信息栏的字随抽屉淡入、稍微错开）；
    合上：抽屉收回（字先淡出），原地翻回竖牌缩小，再回扇形 */
 const text=card=>card.querySelector('.hc-text');
 async function open(card,p){card.classList.add('is-info');faces(card,true);const t=text(card);t?.getAnimations().forEach(a=>a.cancel());
  move(card,shut(),FLIP_MS,GROW);await turnOver(card,flipOf(card),0,180,{duration:FLIP_MS});if(!alive())return;await wait(PAUSE_MS);if(!alive())return;
  move(card,p,DRAWER_MS,DRAWER,'hc-drawer');
  text(card)?.animate([{opacity:0,transform:'translateX(-24px)'},{opacity:1,transform:'none'}],{duration:DRAWER_MS,delay:30,easing:'cubic-bezier(.2,.8,.2,1)',fill:'backwards',id:'hc-drawer-text'});
  await wait(DRAWER_MS+30);}
 async function close(card,home){faces(card,false);const p=shut();
  text(card)?.animate([{opacity:1},{opacity:0}],{duration:SHUT_MS*.6,easing:'ease-in',fill:'forwards'});move(card,p,SHUT_MS,SHUT);await wait(SHUT_MS);
  move(card,{...p,s:.75,z:99,size:CARD},CLOSE_MS,GROW);await turnOver(card,flipOf(card),180,360,{duration:CLOSE_MS});
  card.classList.remove('is-info');text(card)?.getAnimations().forEach(a=>a.cancel());if(alive()&&home)move(card,home);}
 /* 减少动态效果：没有抽屉，整张淡出，换好位置、大小和朝向，再淡入 */
 async function swapCalm(prev,i,ps){const both=[cards[prev],cards[i]].filter(Boolean),fade=[{opacity:1},{opacity:0}];
  await Promise.all(both.map(c=>c.animate(fade,{duration:120,easing:'ease-in'}).finished.catch(()=>{})));
  if(cards[prev]){cards[prev].classList.remove('is-info');faces(cards[prev],false);flipOf(cards[prev]).style.transform='rotateY(0deg)';}
  cards[i].classList.add('is-info');faces(cards[i],true);flipOf(cards[i]).style.transform='rotateY(180deg)';place(ps,0);
  await Promise.all(both.map(c=>c.animate([...fade].reverse(),{duration:160,easing:'ease-out'}).finished.catch(()=>{})));}

 /* 翻牌途中点的牌记下来，翻完接着翻它（不丢点击）；途中改了窗口大小，翻完补排一次 */
 let current=-1,busy=false,want=-1,resized=false;
 async function choose(i){if(!alive()||leaving)return;if(busy){want=i;return;}if(i===current)return;busy=true;const prev=current;current=i;
  const w=byId.get(cards[i].dataset.hc),ps=poses(i);fillInfo(cards[i],w);
  if(calm())await swapCalm(prev,i,ps);
  else{const jobs=[];cards.forEach((c,k)=>{if(k!==i&&k!==prev)move(c,ps[k]);});
   if(prev>=0){jobs.push(close(cards[prev],ps[prev]));await wait(SHUT_MS+140);}
   if(alive())jobs.push(open(cards[i],ps[i]));await Promise.all(jobs);}
  busy=false;if(resized&&alive()){resized=false;measure();place(poses(current),0);}if(want>=0){const k=want;want=-1;choose(k);}}
 table.addEventListener('click',e=>{if(e.target.closest('button'))return;const c=e.target.closest('.hc-card');if(c)choose(cards.indexOf(c));});
 table.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.classList?.contains('hc-card')){e.preventDefault();choose(cards.indexOf(e.target));}});
 cards.forEach(c=>cleanups.push(cardify(c)));

 /* 发牌：从右下的牌堆沿 home-hand 的飞行路线飞到位置，路上从背面翻到正面 */
 function dealIn(el,from,to,delay){
  if(calm()){el.animate([{opacity:0},{opacity:1}],{duration:200,delay:delay*.3,fill:'backwards'});return;}
  const frames=flightFrames('toss',from,to,24),n=frames.length-1,turn=i=>`rotateY(${(180*(1-Math.min(1,i/n/.85))).toFixed(1)}deg)`;
  el.animate(frames.map(p=>({transform:`translate3d(${(p.x-CARD.w/2).toFixed(1)}px,${(p.y-CARD.h/2).toFixed(1)}px,0) rotate(${p.r.toFixed(2)}deg) scale(${p.s.toFixed(4)})`})),{duration:700,delay,easing:'linear',fill:'backwards'});
  flipOf(el).animate(frames.map((_,i)=>({transform:turn(i)})),{duration:700,delay,easing:'cubic-bezier(.4,0,.2,1)',fill:'backwards'});}
 const W=table.clientWidth,H=table.clientHeight,start=poses(-1),from={x:W-CARD.w*.3,y:H-CARD.h*.28,r:-10,s:.42};
 place(start,0);cards.forEach((c,i)=>dealIn(c,from,start[i],i*80));
 const dealt=calm()?240:cards.length*80+760;
 deck.animate([{opacity:1},{opacity:1,offset:.85},{opacity:0}],{duration:dealt,fill:'forwards'});
 const timer=setTimeout(()=>choose(0),dealt);cleanups.push(()=>clearTimeout(timer));
 /* 收牌：首屏背景淡掉；等手上这次翻牌做完；翻开的那张收抽屉、翻回竖牌，再和其余的一起沿发牌的路线倒着飞回牌堆，路上翻到背面（右边的先走） */
 async function gather(){
  if(leaving||!alive())return;leaving=true;want=-1;clearTimeout(timer);bgUrl='';stage.querySelectorAll('.hc-bg img').forEach(i=>i.classList.remove('on'));while(busy&&alive())await wait(40);if(!alive())return;
  if(calm()){await table.animate([{opacity:1},{opacity:0}],{duration:160,easing:'ease-in',fill:'forwards'}).finished.catch(()=>{});return;}
  const W=table.clientWidth,H=table.clientHeight,to={x:W-CARD.w*.3,y:H-CARD.h*.28,r:-10,s:.42},ps=poses(current);
  const fly=(c,p,delay)=>{const frames=flightFrames('toss',p,to,24);c.getAnimations().forEach(a=>a.cancel());
   flipOf(c).animate([{transform:'rotateY(0deg)'},{transform:'rotateY(180deg)'}],{duration:GATHER_MS,delay,easing:'cubic-bezier(.4,0,.2,1)',fill:'forwards'});
   return c.animate(frames.map(q=>({transform:`translate3d(${(q.x-CARD.w/2).toFixed(1)}px,${(q.y-CARD.h/2).toFixed(1)}px,0) rotate(${q.r.toFixed(2)}deg) scale(${q.s.toFixed(4)})`})),
    {duration:GATHER_MS,delay,easing:'cubic-bezier(.45,0,.55,1)',fill:'forwards'}).finished.catch(()=>{});};
  deck.getAnimations().forEach(a=>a.cancel());deck.animate([{opacity:0},{opacity:1}],{duration:200,fill:'forwards'});
  const rest=cards.map((_,i)=>i).filter(i=>i!==current).sort((a,b)=>ps[b].x-ps[a].x),jobs=rest.map((i,j)=>fly(cards[i],ps[i],j*40));
  if(current>=0){const c=cards[current];await close(c,null);const p=shut();jobs.push(fly(c,{x:p.x,y:p.y,r:0,s:.75},0));}
  await Promise.all(jobs);}
 const resize=()=>{if(busy){resized=true;return;}measure();place(poses(current),0);};addEventListener('resize',resize);cleanups.push(()=>removeEventListener('resize',resize));

 return {gather,stop:()=>{stopped=true;cleanups.forEach(f=>{try{f();}catch{}});}};
}
