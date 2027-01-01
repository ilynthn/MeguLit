// SPDX-License-Identifier: GPL-3.0-or-later
/* 首页首屏「今日之牌」（2026-12-17 店主：精选推荐很好但太 Steam 了，结合以前的卡牌和翻卡，预览图和简介都留着；挑了这个方案，翻开的那张改成横版）。
   一手扇形展开的竖版作品牌从牌堆发出来；点哪张，它升到中间，翻面的同时展成截图牌（大截图和一排小截图），落定后右边的信息栏
   （home-card-info.js）像抽屉一样从牌的右沿后面拉出来（2026-12-17 店主），其余的牌分到两边；换一张时，抽屉先收回去，
   牌再翻回竖牌回到扇形里，新的那张翻开落定后再拉开抽屉。首屏背景是翻开那张的清楚截图，
   左右和下沿渐隐到用户背景里，不糊。
   发牌和收牌的路线是这里的 cardPath（像实体卡牌在桌面上滑）；倾斜和边缘感应是 holo-card.js；翻面是详情页的 detail-flip.js；
   牌背是原来首页的牌背（home-tv.css 的 .tv-back，首页把它调柔和了）；满屏文字的截图不用，带对话框的排在后面（textbox-detect.js）。
   游戏、影视、漫画、小说混在同一手牌里（2027-01-01 店主）：翻开后左边按这部有什么放什么（首页的 media 给）：
   shots 大图和一排小图（游戏截图、影视剧照）；page 封面和正在读的那一页；vols 封面和后几卷；cover 只有封面，牌左边收窄到封面那么宽。右边四种类型同一套。
   没翻开的牌左下角写着具体类型（番剧、日剧、小说…）。
   换分区时 gather() 把牌收回牌堆：翻开的那张先收抽屉、翻回竖牌，其余的沿发牌的路线倒着飞回去，路上翻到背面；首页再拿新分区的牌重新发。
   动效只在发牌、翻面时跑，没有常驻循环；减少动态效果时全部换成淡入淡出。 */
import {cardify} from './holo-card.js';
import {turnOver} from './detail-flip.js';
import {imageTextLevel} from './textbox-detect.js';
import {fitCard} from './home-card-info.js';

const LOGO=new URL('./assets/megulit-logo.svg',import.meta.url).href;
const BACK=`<span class="tv-back hc-backart"><img src="${LOGO}" alt=""><i></i><i></i><i></i><i></i></span>`;
const WORDS={
 zh:{shot:n=>`第 ${n} 张截图`,prev:'上一部',next:'下一部'},
 en:{shot:n=>`Screenshot ${n}`,prev:'Previous',next:'Next'},
 ja:{shot:n=>`スクリーンショット ${n}`,prev:'前へ',next:'次へ'}};
/* 简介开头常有一行「◆故事简介」「【あらすじ】」这样的小标题，牌上放不下，去掉 */
export const plot=text=>String(text).trim().replace(/^[\s◆◇■□●○★☆【\[]*(故事)?(简介|簡介|剧情|劇情|あらすじ|ストーリー|story|synopsis)[】\]：:]*\s*/i,'').trim();
const calm=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
/* 牌在桌上挪位置：收尾只带一点点余量，不弹 */
const EASE='cubic-bezier(.22,1.06,.36,1)';
/* 竖牌翻面的同时展成截图牌；落定后停一下，抽屉拉开：起步快、收尾带一点阻尼和很轻的回弹。收抽屉快、先慢后快。
   换一张：收抽屉 → 翻回（新牌在中途开始翻）→ 落定 → 拉开，一共约 1.3 秒 */
const FLIP_MS=600,CLOSE_MS=460,GROW='cubic-bezier(.5,0,.2,1)';
const PAUSE_MS=100,DRAWER_MS=300,DRAWER='cubic-bezier(.16,1.1,.3,1)',SHUT_MS=180,SHUT='cubic-bezier(.55,0,.75,.25)';
const CARD={w:336,h:448},DEAL_MS=400,DEAL_GAP=20,GATHER_MS=360,GATHER_GAP=16;
/* 发牌、收牌的路线（2026-12-18 店主：动画生硬，要像实体卡牌的手感）。发牌：牌从牌堆滑出去，起步快、像在桌面上摩擦着慢慢停下，不回弹；
   路上微微离开桌面（稍大一点、略往上拱），角度比位置晚一点摆正；离开牌堆后才开始翻，落位之前已经翻好。
   收牌反过来：先轻轻拿起，越滑越快，进牌堆前收住；先翻回背面再滑走。返回 [{x,y,r,s,ry}]，q 从 0 到 1 */
const DEAL_STEPS=30,clamp01=q=>Math.max(0,Math.min(1,q)),bell=q=>Math.sin(Math.PI*clamp01(q)),lerp=(a,b,k)=>a+(b-a)*k;
const smooth=q=>{q=clamp01(q);return q*q*(3-2*q);};
export function cardPath(A,B,gather=false){const dist=Math.hypot(B.x-A.x,B.y-A.y);
 return Array.from({length:DEAL_STEPS+1},(_,i)=>{const q=i/DEAL_STEPS;
  const p=gather?(q<.5?4*q*q*q:1-Math.pow(2-2*q,3)/2):1-Math.pow(1-q,3),turn=gather?1-Math.pow(1-q,1.6):1-Math.pow(1-q,2.2);
  const flip=gather?smooth(q/.55):1-smooth((q-.08)/.54);
  return {x:lerp(A.x,B.x,p),y:lerp(A.y,B.y,p)-Math.min(28,dist*.05)*bell(p),r:lerp(A.r,B.r,turn),s:lerp(A.s,B.s,p)*(1+.05*bell(gather?q:p)),ry:180*flip};});}
const pathFrames=path=>path.map(p=>({transform:`translate3d(${(p.x-CARD.w/2).toFixed(1)}px,${(p.y-CARD.h/2).toFixed(1)}px,0) rotate(${p.r.toFixed(2)}deg) scale(${p.s.toFixed(4)})`}));
/* 一手牌：内容栏 1200 宽时牌高约 152（缩到 0.34），栏更宽时按比例放大（0.3～0.5）；在横牌下面隔 32（中间是一排小圆点），两头的牌往下沉一点、转一点，HAND_ROOM 留出这部分的高度。
   最多发 HAND_MAX 张（含翻开的那张），按栏宽放得下几张就摆几张，其余的不露出来 */
const HAND_TOP=32,HAND_ROOM=24,HAND_MAX=17;

/* 截图排序：没有字的在前，说不准和取不到的其次，同一档里按界面语言。字在大图上认（textbox-detect.js），结果记住 */
const levels=new Map(),written=new Set(),CHECK_MS=4000;
const language=tag=>String(tag||'').toLowerCase().split(/[-_]/)[0];
function shotRank(shot,locale){
 const lang=language(shot.lang);
 return !lang?2:lang===language(locale)?0:lang==='ja'?1:3;
}
export const localizedShots=(shots,locale)=>[...shots].sort((a,b)=>shotRank(a,locale)-shotRank(b,locale));
function levelOf(shot,fetchImage){
 const url=shot.url||shot.thumb;
 if(!levels.has(url)){const p=fetchImage(url).then(async src=>{if(!src)return null;const img=new Image();img.src=src;try{await img.decode();return imageTextLevel(img);}catch{return null;}},()=>null);
  levels.set(url,p);p.then(level=>{if(level===null)levels.delete(url);else if(level)written.add(url);});}
 return Promise.race([levels.get(url),new Promise(done=>setTimeout(done,CHECK_MS,null))]).then(level=>level??1);
}
/* 能当门面的官方截图：满屏文字的一张也不要；有别的可用时，带对话框的也不放（2027-01-01 店主）；全都不合适就是空的，用封面。
   want 是 1 时找到一张没有字的就停，不把六张大图都取下来。kept 是玩的时候留下的画面，记录着没有台词，不用再认，排最前 */
export async function cleanFirst(w,fetchImage,locale,want=6,kept=[]){
 const candidates=localizedShots(w.shots||[],locale).slice(0,6),seen=kept.map(shot=>({shot,level:0})),step=want===1?2:6;
 for(let i=0;i<candidates.length;i+=step){
  seen.push(...await Promise.all(candidates.slice(i,i+step).map(async shot=>({shot,level:await levelOf(shot,fetchImage)}))));
  if(want===1&&seen.some(x=>!x.level))break;
 }
 const usable=seen.filter(x=>x.level<3).sort((a,b)=>a.level-b.level),plain=usable.filter(x=>x.level<2);
 return (plain.length?plain:usable).map(x=>x.shot);
}

export function mountHomeCards(stage,o){
 const {locale,esc,fetchImage}=o,w8=WORDS[locale]||WORDS.zh,key=w=>w.key;
 const seen=new Set(),works=o.works.filter(w=>(w.cover||w.big)&&!seen.has(key(w))&&seen.add(key(w))).slice(0,HAND_MAX);
 if(!works.length)return null;
 const byId=new Map(works.map(w=>[key(w),w])),cleanups=[];let stopped=false,leaving=false;
 const alive=()=>!stopped&&stage.isConnected;

 /* 一张牌：正面封面，背面平时是牌背，翻开时换成横版信息牌 */
 const shotsHTML=n=>`<div class="hc-shots"><img class="hc-shot" alt=""></div>${n>1?`<div class="hc-thumbs" style="--n:${Math.min(4,n)}">${Array.from({length:Math.min(4,n)},(_,k)=>`<button type="button" class="hc-thumb" data-hc-shot="${k}" aria-label="${esc(w8.shot(k+1))}"><img alt=""></button>`).join('')}</div>`:''}`;
 const mediaHTML=m=>m.mode==='shots'?shotsHTML(m.shots.length):`<div class="hc-shots"><img class="hc-shot" alt=""></div>${m.mode==='vols'?`<div class="hc-vols" data-n="${m.covers.length}">${m.covers.map(()=>'<img alt="">').join('')}</div>`
  :m.mode==='page'?`<div class="hc-page${m.vertical?' is-vertical':''}" lang="${esc(m.lang)}"><div>${m.paragraphs.map(x=>`<p>${esc(x)}</p>`).join('')}</div></div>`:''}`;
 const label=w=>o.label?.(w)||'';
 const cardHTML=w=>`<div class="hc-card tv-card tv-holo dtv-flipcard" role="button" tabindex="0" aria-pressed="false" data-hc="${esc(key(w))}" aria-label="${esc([w.title,label(w)].filter(Boolean).join('，'))}">
  <div class="tv-face dtv-tilt"><div class="dtv-flip"><div class="dtv-side dtv-front"><img class="hc-cover" alt="">${label(w)?`<span class="hc-tag${[...label(w)].reduce((n,c)=>n+(c<'\u0100'?.55:1),0)>6?' is-long':''}">${esc(label(w))}</span>`:''}<i class="tv-foil"></i><i class="tv-glare"></i></div>
  <div class="dtv-side dtv-back" aria-hidden="true">${BACK}<div class="hc-clip"><div class="hc-info"></div></div><i class="tv-glare"></i></div></div></div></div>`;

 stage.innerHTML=`<div class="hc-bg" aria-hidden="true"><img alt=""><img alt=""></div><div class="hc-table${works.length<2?' is-single':''}">${works.map(cardHTML).join('')}<div class="hc-deck" aria-hidden="true">${BACK.repeat(4)}</div>
  <button type="button" class="hc-nav is-prev" data-hc-step="-1" aria-label="${esc(w8.prev)}"><svg viewBox="0 0 20 32" aria-hidden="true"><path d="M14 4 4 16l10 12"/></svg></button><button type="button" class="hc-nav is-next" data-hc-step="1" aria-label="${esc(w8.next)}"><svg viewBox="0 0 20 32" aria-hidden="true"><path d="m6 4 10 12L6 28"/></svg></button>
  <div class="hc-dots">${works.map(w=>`<button type="button" class="hc-dot" data-hc-dot="${esc(key(w))}" aria-label="${esc(w.title)}" aria-current="false"></button>`).join('')}</div></div>`;
 /* 左边放什么：首页的 media 说了算，提前备好；翻牌时最多等 MEDIA_WAIT，没等到就先用手头有的，不让牌干等 */
 const ready=new Map(),settled=new Map();
 function prepare(w){if(!w)return;if(!ready.has(key(w)))ready.set(key(w),Promise.resolve(o.media(w)).catch(()=>null).then(m=>{const got=m||{mode:'cover'};settled.set(key(w),got);return got;}));return ready.get(key(w));}
 function prewarm(w){o.prepare?.(w);prepare(w)?.then(m=>{if(!alive())return;if(m.mode==='shots'&&m.shots[0])fetchImage(m.shots[0].url,true);else fetchImage(w.big||w.cover);});}
 prewarm(works[0]);
 const table=stage.querySelector('.hc-table'),cards=[...table.querySelectorAll('.hc-card')],deck=table.querySelector('.hc-deck');
 cards.forEach(card=>{const w=byId.get(card.dataset.hc);fetchImage(w.big||w.cover).then(src=>{if(!alive())return;const img=card.querySelector('.hc-cover');if(src)o.paint(img,src);else o.blank(img,w);});});

 /* 横牌占满首页的内容栏（.hd-in），左右边线和上面的分区切换、搜索，下面的各区块对齐（2026-12-18 店主：牌只占中间一小块，两边空着、和列表错开）。
    左边 60% 是 16:9 大图加一排四张小图，高度由它算出来（留白见 home-discover.css 的 .hc-media）；四种类型一样高，只有封面的那张左边收窄到封面那么宽，剩下的给右栏。
    按钮在任何宽度下都在右栏底部、和标题左对齐、和小图条底边齐。
    其余的牌是横牌下面的一手牌：整张露出来、点了翻开它，不再分两半扇在横牌两边当填充。台面高度 = 横牌 + 一手牌 */
 let wide={w:1200,h:532,hand:.34};
 function measure(){const W=table.clientWidth||1200,ww=Math.round(W),inner=ww*.6-16,wh=Math.round(Math.max(400,16+inner*9/16+8+(inner-24)/4*9/16+16)),hand=Math.max(.3,Math.min(.5,.34*ww/1200));
  wide={w:ww,h:wh,hand};table.style.setProperty('--hc-ww',ww+'px');table.style.setProperty('--hc-wh',wh+'px');table.style.height=(16+wh+HAND_TOP+Math.round(CARD.h*hand)+HAND_ROOM)+'px';
  for(const c of cards)if(c.dataset.mode)setMedia(c);}
 /* 这张牌左边多宽：封面是 3:4；封面旁边的两卷竖着摆时窄一点，四卷和正文占到 60% */
 function mediaWidth(card){const full=Math.round(wide.w*.6),cover=Math.round((wide.h-32)*3/4)+16,n=Number(card.dataset.n)||0;
  return card.dataset.mode==='cover'?cover:card.dataset.mode==='vols'&&n<4?cover+8+Math.round((wide.h-40)/2*3/4):full;}
 function setMedia(card){card.style.setProperty('--hc-mw',mediaWidth(card)+'px');}
 measure();
 /* 右栏放得下几句、各块之间隔多少，由 home-card-info.js 的 fitCard 量；改了窗口、资料晚到都重量一次 */
 const texts=new WeakMap();
 const refit=box=>{const t=box.querySelector('.hc-text'),s=texts.get(box);if(t&&s)fitCard(t,s.text,{waiting:s.waiting});};
 const sized=new ResizeObserver(list=>{for(const e of list)refit(e.target.closest('.hc-info'));});
 cleanups.push(()=>sized.disconnect());

 /* 信息牌：先把背面换成这部的信息（这时朝外的是正面，看不到换）；再翻回已经填过的这张时，背景和大图回到它上次选的那张。
    没有截图的，首屏背景用这部的大封面，和游戏同一层、同样的半透明渐隐和交替淡入（2026-12-18 店主：三个分区一样）。
    资料（评分、长度、简介…）先填手头有的，晚到的在原位换上，简介的位置先留着，上面的字不挪 */
 const MEDIA_WAIT=450;
 async function fillInfo(card,w){const box=card.querySelector('.hc-info'),k=key(w);
  if(box.dataset.for===k&&box.dataset.full){if(box._shots)pick(box,box._k||0);else backdrop(w.big||w.cover);return;}
  if(!settled.has(k))await Promise.race([prepare(w),new Promise(r=>setTimeout(r,MEDIA_WAIT))]);if(!alive())return;
  const m=settled.get(k),now=m||(w.shots?.length?{mode:'shots',shots:w.shots}:{mode:'cover'});
  box.dataset.for=k;if(m)box.dataset.full='1';box._picked=false;box.innerHTML='<div class="hc-media"></div><div class="hc-text"></div>';putMedia(card,w,now);
  /* 晚到的那份：他自己点的那张、没有字的那张留着，先露出来的认出有字就换成最好的一张；张数变了或改用封面时，左边重摆 */
  if(!m)prepare(w).then(late=>{if(!alive()||box.dataset.for!==k||!box._shots)return;box.dataset.full='1';
   if(late.mode!=='shots')return putMedia(card,w,late);
   const shown=box._shots[box._k||0],at=!box._picked&&written.has(shown?.url)?0:Math.max(0,late.shots.findIndex(s=>s.url===shown?.url));
   if(Math.min(4,late.shots.length)===Math.min(4,now.shots.length))showShots(box,late.shots,at);else putMedia(card,w,late,at);});
  paintText(box,w);}
 function putMedia(card,w,now,at=0){const box=card.querySelector('.hc-info'),k=box.dataset.for,media=box.querySelector('.hc-media');
  box._shots=null;box._k=0;card.dataset.mode=now.mode;card.dataset.n=now.covers?.length||now.shots?.length||0;setMedia(card);
  media.className=`hc-media is-${now.mode}${now.mode==='shots'&&now.shots.length<2?' is-solo':''}`;media.innerHTML=mediaHTML(now);
  if(now.mode==='shots')showShots(box,now.shots,at);
  else{const img=box.querySelector('.hc-shot');fetchImage(w.cover).then(src=>{if(box.dataset.for!==k||img.getAttribute('src'))return;if(src)o.paint(img,src);else o.blank(img,w);});
   if(w.big&&w.big!==w.cover)fetchImage(w.big,true).then(src=>{if(src&&box.dataset.for===k)o.paint(img,src);});
   if(now.mode==='vols')box.querySelectorAll('.hc-vols img').forEach((v,n)=>fetchImage(now.covers[n]).then(src=>{if(box.dataset.for!==k)return;if(src)v.src=src;else o.blank(v,w);}));
   if(card===cards[current])backdrop(w.big||w.cover);}}
 function showShots(box,shots,k=0){box._shots=shots;pick(box,k);
  box.querySelectorAll('.hc-thumb').forEach((b,n)=>{const s=shots[n];b.hidden=!s;if(s)fetchImage(s.thumb).then(src=>{if(src&&box._shots===shots)b.firstElementChild.src=src;});});}
 /* info(w) 给现在知道的右栏，more(w) 一步步给晚到的；重画后按钮的焦点放回去 */
 function paintText(box,w){const t=box.querySelector('.hc-text'),k=key(w);
  const draw=()=>{if(!alive()||box.dataset.for!==k)return;const held=t.contains(document.activeElement)?[...t.querySelectorAll('button')].indexOf(document.activeElement):-1,got=o.info(w);
   if(got.html!==t._html){t._html=got.html;t.innerHTML=got.html;o.paintStates();}texts.set(box,{text:got.synopsis,waiting:got.waiting});refit(box);if(held>=0)t.querySelectorAll('button')[held]?.focus({preventScroll:true});};
  sized.observe(t);draw();o.more(w,draw);}
 const faces=(card,open)=>{card.setAttribute('aria-pressed',String(open));card.querySelector('.dtv-back').setAttribute('aria-hidden',String(!open));card.querySelector('.dtv-front').setAttribute('aria-hidden',String(open));};
 /* 点小图换大图；背景跟着换（只跟翻开的那张：别的牌的截图晚到时不动背景） */
 function pick(box,k){const s=box._shots?.[k];box._k=k;if(!s)return;
  const img=box.querySelector('.hc-shot');img.dataset.url=s.url;let complete=false;
   const paint=src=>{if(src&&alive()&&img.dataset.url===s.url)o.paint(img,src);};
   fetchImage(s.thumb,true).then(src=>{if(!complete)paint(src);});
   fetchImage(s.url,true).then(async src=>{if(src){complete=true;return paint(src);}
    /* 截图整张都取不到：用封面，封面也没有就写作品名 */
    if(await fetchImage(s.thumb)||!alive()||img.dataset.url!==s.url)return;const w=byId.get(box.dataset.for),cover=await fetchImage(w.big||w.cover);if(!alive()||img.dataset.url!==s.url)return;if(cover)o.paint(img,cover);else o.blank(img,w);});
  box.querySelectorAll('.hc-thumb').forEach((b,j)=>b.setAttribute('aria-current',String(j===k)));if(box.closest('.hc-card')===cards[current])backdrop(s.url);}
 /* 首页换分区会在同一个 stage 上重新发牌：监听挂在 stage 上，停的时候摘掉，不然一次点击会被每一手牌各处理一遍（Codex #2531 P2） */
 /* 主角牌两边的翻页箭头和下面一排小圆点（2026-12-18 店主：照 Steam 商店的精选推荐）：前后翻一部、点哪个点翻哪部，翻牌还是 choose 那一套 */
 const onStage=e=>{const b=e.target.closest?.('button');if(!b||!stage.contains(b))return;
  if(b.dataset.hcStep){e.stopPropagation();choose(((busy&&want>=0?want:current)+Number(b.dataset.hcStep)+cards.length)%cards.length);return;}
  if(b.dataset.hcDot){e.stopPropagation();choose(cards.findIndex(c=>c.dataset.hc===b.dataset.hcDot));return;}
  if(b.dataset.hcShot){e.stopPropagation();b.closest('.hc-info')._picked=true;pick(b.closest('.hc-info'),Number(b.dataset.hcShot));}};
 stage.addEventListener('click',onStage);cleanups.push(()=>stage.removeEventListener('click',onStage));

 /* 背景大图两层交替淡入 */
 let bgUrl='',bgTurn=0;
 function backdrop(url){const box=stage.querySelector('.hc-bg');if(url===bgUrl)return;bgUrl=url;
  fetchImage(url).then(src=>{if(!src||!alive()||bgUrl!==url)return;const imgs=box.querySelectorAll('img'),next=imgs[bgTurn=1-bgTurn];
   next.src=src;next.decode().catch(()=>{}).then(()=>{if(bgUrl!==url)return;imgs.forEach(i=>i.classList.toggle('on',i===next));});});}

 /* 位置（台面像素，牌中心）：横牌在上面占满内容栏；其余的牌在它下面排成一手，铺满这条栏：两头的牌外沿（算上转的角度）贴栏的左右边，中间的等距排开、相邻的压一点（2026-12-18 店主：挤在中间、两边空着）。
    栏宽放得下几张就摆几张（相邻至少 0.85 张宽），放不下的收在牌堆那儿不露出来。没翻开时整手都在这一排 */
 function poses(openIdx){const W=table.clientWidth,s=wide.hand,cw=CARD.w*s,ch=CARD.h*s,top=16+wide.h+HAND_TOP,out=[];
  const deg=Math.PI/180,ext=r=>(cw*Math.cos(r*deg)+ch*Math.sin(Math.abs(r)*deg))/2;
  const hand=list=>{const cap=Math.max(1,Math.floor((W-cw)/(cw*.85))+1),shown=list.slice(0,cap),n=shown.length,half=Math.max(1,(n-1)/2),tilt=j=>(j-(n-1)/2)*.9/half;
   const x0=ext(tilt(0)),x1=W-ext(tilt(n-1));
   shown.forEach((i,j)=>{const off=j-(n-1)/2;out[i]={x:n>1?x0+(x1-x0)*j/(n-1):W/2,y:top+ch/2+off*off*3.6/(half*half),r:tilt(j),s,z:10+j,size:CARD};});
   list.slice(cap).forEach(i=>{out[i]={x:W-cw,y:top+ch/2,r:0,s,z:1,size:CARD,spare:true};});};
  if(openIdx<0){hand(cards.map((_,i)=>i));return out;}
  hand(cards.map((_,i)=>i).filter(i=>i!==openIdx));
  out[openIdx]={x:W/2,y:16+wide.h/2,r:0,s:1,z:100,size:wide};return out;}
 /* 抽屉没拉开时：只有左边截图（封面）那么宽（.hc-media 是 mw，左边留 16px，右边也留 16px），左沿和横牌的左沿对齐 */
 function shut(card){const w=mediaWidth(card)+16;return {x:table.clientWidth/2-wide.w/2+w/2,y:16+wide.h/2,r:0,s:1,z:100,size:{w,h:wide.h}};}
 const tf=p=>`translate3d(${(p.x-p.size.w/2).toFixed(1)}px,${(p.y-p.size.h/2).toFixed(1)}px,0) rotate(${p.r.toFixed(2)}deg) scale(${p.s})`;
 /* 从现在画着的位置和大小动到新的（中途打断也接得上）；尺寸和位置一起插值，牌心走直线 */
 function move(c,p,ms=520,easing=EASE,id=''){const cs=getComputedStyle(c),from={transform:cs.transform,width:cs.width,height:cs.height};
  c.getAnimations().forEach(a=>a.cancel());const to={transform:tf(p),width:p.size.w+'px',height:p.size.h+'px'};
  Object.assign(c.style,to);c.style.zIndex=String(p.z);c.classList.toggle('is-fan',p.s<1);c.classList.toggle('is-spare',!!p.spare);
  /* 2026-12-19 (owner: the slow ends of a card's move step frame by frame) position and size are two animations: one animation that
     also changes width and height runs on the main thread, where a card at rest angle and scale (a pure translation) is drawn at
     whole pixels, so under a pixel a frame it jumps a pixel every few frames. On its own the transform runs on the compositor in
     sub-pixel steps. */
  if(ms&&!calm()&&from.transform!=='none'){c.animate([{transform:from.transform},{transform:to.transform}],{duration:ms,easing,id:id&&id+'-move'});
   if(from.width!==to.width||from.height!==to.height)c.animate([{width:from.width,height:from.height},{width:to.width,height:to.height}],{duration:ms,easing,id});}}
 const place=(list,ms)=>cards.forEach((c,i)=>move(c,list[i],ms));
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const flipOf=c=>c.querySelector('.dtv-flip');

 /* 翻开：飞到中间、翻面、展成截图牌，落定后停一下再拉开抽屉（信息栏的字随抽屉淡入、稍微错开）；
    合上：抽屉收回（字先淡出），原地翻回竖牌缩小，再回扇形 */
 const text=card=>card.querySelector('.hc-text');
 async function open(card,p){card.classList.add('is-info');faces(card,true);const t=text(card);t?.getAnimations().forEach(a=>a.cancel());
  move(card,shut(card),FLIP_MS,GROW);await turnOver(card,flipOf(card),0,180,{duration:FLIP_MS});if(!alive())return;await wait(PAUSE_MS);if(!alive())return;
  move(card,p,DRAWER_MS,DRAWER,'hc-drawer');
  text(card)?.animate([{opacity:0,transform:'translateX(-24px)'},{opacity:1,transform:'none'}],{duration:DRAWER_MS,delay:30,easing:'cubic-bezier(.2,.8,.2,1)',fill:'backwards',id:'hc-drawer-text'});
  await wait(DRAWER_MS+30);}
 async function close(card,home){faces(card,false);const p=shut(card);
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
  table.querySelectorAll('.hc-dot').forEach((d,k)=>d.setAttribute('aria-current',String(k===i)));
  const w=byId.get(cards[i].dataset.hc),ps=poses(i),filled=fillInfo(cards[i],w);
  if(calm()){await filled;if(alive())await swapCalm(prev,i,ps);}
  else{const jobs=[];cards.forEach((c,k)=>{if(k!==i&&k!==prev)move(c,ps[k]);});
   if(prev>=0){jobs.push(close(cards[prev],ps[prev]));await wait(SHUT_MS+140);}
   await filled;if(alive())jobs.push(open(cards[i],ps[i]));await Promise.all(jobs);}
  for(const d of [1,2,works.length-1])prewarm(works[(i+d)%works.length]);
  busy=false;refit(cards[i].querySelector('.hc-info'));if(resized&&alive()){resized=false;measure();place(poses(current),0);}if(want>=0){const k=want;want=-1;choose(k);}}
 table.addEventListener('click',e=>{if(e.target.closest('button'))return;const c=e.target.closest('.hc-card');if(c)choose(cards.indexOf(c));});
 table.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.classList?.contains('hc-card')){e.preventDefault();choose(cards.indexOf(e.target));}});
 /* 牌随鼠标倾斜的角度是别处的 0.35（2026-12-18 店主：主角卡倾角减弱 65%） */
 cards.forEach(c=>cleanups.push(cardify(c,{tilt:.3,plunge:.3})));

 /* 发牌：从右下的牌堆沿 cardPath 滑到位置，路上从背面翻到正面 */
 function dealIn(el,from,to,delay){
  if(calm()){el.animate([{opacity:0},{opacity:1}],{duration:200,delay:delay*.3,fill:'backwards'});return;}
  const path=cardPath(from,to);
  el.animate(pathFrames(path),{duration:DEAL_MS,delay,easing:'linear',fill:'backwards',id:'hc-deal'});
  flipOf(el).animate(path.map(p=>({transform:`rotateY(${p.ry.toFixed(1)}deg)`})),{duration:DEAL_MS,delay,easing:'linear',fill:'backwards'});}
 const W=table.clientWidth,H=table.clientHeight,start=poses(-1),from={x:W-CARD.w*.3,y:H-CARD.h*.28,r:-10,s:.42};
 place(start,0);cards.forEach((c,i)=>dealIn(c,from,start[i],i*DEAL_GAP));
 const dealt=calm()?240:(cards.length-1)*DEAL_GAP+DEAL_MS+60;
 deck.animate([{opacity:1},{opacity:1,offset:.85},{opacity:0}],{duration:dealt,fill:'forwards'});
 const timer=setTimeout(()=>{if(current<0)choose(0);},dealt);cleanups.push(()=>clearTimeout(timer));
 /* 收牌：首屏背景淡掉；等手上这次翻牌做完；翻开的那张收抽屉、翻回竖牌，再和其余的一起沿发牌的路线倒着飞回牌堆，路上翻到背面（右边的先走） */
 async function gather(){
  if(leaving||!alive())return;leaving=true;want=-1;clearTimeout(timer);bgUrl='';stage.querySelectorAll('.hc-bg img').forEach(i=>i.classList.remove('on'));while(busy&&alive())await wait(40);if(!alive())return;
  if(calm()){await table.animate([{opacity:1},{opacity:0}],{duration:160,easing:'ease-in',fill:'forwards'}).finished.catch(()=>{});return;}
  const W=table.clientWidth,H=table.clientHeight,to={x:W-CARD.w*.3,y:H-CARD.h*.28,r:-10,s:.42},ps=poses(current);
  const fly=(c,p,delay)=>{const path=cardPath(p,to,true);c.getAnimations().forEach(a=>a.cancel());
   flipOf(c).animate(path.map(q=>({transform:`rotateY(${q.ry.toFixed(1)}deg)`})),{duration:GATHER_MS,delay,easing:'linear',fill:'forwards'});
   return c.animate(pathFrames(path),{duration:GATHER_MS,delay,easing:'linear',fill:'forwards',id:'hc-gather'}).finished.catch(()=>{});};
  deck.getAnimations().forEach(a=>a.cancel());deck.animate([{opacity:0},{opacity:1}],{duration:200,fill:'forwards'});
  const rest=cards.map((_,i)=>i).filter(i=>i!==current).sort((a,b)=>ps[b].x-ps[a].x),jobs=rest.map((i,j)=>fly(cards[i],ps[i],j*GATHER_GAP));
  if(current>=0){const c=cards[current];await close(c,null);const p=shut(c);jobs.push(fly(c,{x:p.x,y:p.y,r:0,s:.75},0));}
  await Promise.all(jobs);}
 const resize=()=>{if(busy){resized=true;return;}measure();place(poses(current),0);};addEventListener('resize',resize);cleanups.push(()=>removeEventListener('resize',resize));

 return {gather,stop:()=>{stopped=true;cleanups.forEach(f=>{try{f();}catch{}});}};
}
