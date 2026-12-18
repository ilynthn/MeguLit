// SPDX-License-Identifier: GPL-3.0-or-later
import {imageHasTextBox} from './textbox-detect.js';
/* 2026-11-12 (user: the detail page's card turns over on a click, with a fine card-flip animation; the back shows a
   random CG this computer has already unlocked). The unlock state comes from the game's own saves (services/game-cg);
   a game whose saves cannot be read yet shows the card's own back: a crest with the title's first character.
   It also draws from the good-looking scenes MeguLit kept while the game was read (adult scenes included).
   With the R18 filter on (setting safe_cg) the list holds only CGs already rated safe; while others are still being
   rated in the background (pending) the list is asked for again at each turn; the unrated scene shots are left out.
   The flip: the card lifts toward the viewer, turns on a slight diagonal, a light runs across the face at the edge-on
   moment, it overshoots and settles. It keeps turning the same way (0 -> 180 -> 360), so it reads as one card.
   A long press or a drag only plays with the card (the tilt); it never flips. */
const reduce=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const words={zh:{cg:'CG',shot:'场景',back:'卡背',flip:'点击翻面'},ja:{cg:'CG',shot:'場面',back:'カードの裏',flip:'クリックで裏返す'},en:{cg:'CG',shot:'Scene',back:'Card back',flip:'Click to turn over'}};
/* the crest's character: the title's first kanji/kana, else its first letter (shared with the card maker's card back) */
export function crestGlyph(title){return [...String(title||'')].find(c=>/[一-鿿぀-ヿ]/.test(c))||String(title||' ').trim().charAt(0).toUpperCase()||'M';}
/* the turn itself, shared with the home page's cards (home-cards.js): flip goes from angle `from` to `to` (degrees, +180 per turn) with the
   lift, diagonal, light across the face and overshoot described above; with reduced motion it fades out, turns and fades back in */
export async function turnOver(card,flip,from,to,{duration=980}={}){
 if(reduce()){const fade=[{opacity:1},{opacity:0}];await flip.animate(fade,{duration:120,easing:'ease-in'}).finished.catch(()=>{});
  flip.style.transform=`rotateY(${to%360}deg)`;await flip.animate([...fade].reverse(),{duration:160,easing:'ease-out'}).finished.catch(()=>{});return;}
 card.classList.add('is-flipping');sweep(card);
 const r=(a,z,s,tilt)=>`translateZ(${z}px) rotateY(${a}deg) rotateZ(${tilt}deg) scale(${s})`;
 const anim=flip.animate([
  {transform:r(from,0,1,0),easing:'cubic-bezier(.35,0,.6,.2)'},
  {transform:r(from+55,70,1.07,-2.2),offset:.3,easing:'cubic-bezier(.2,0,.4,1)'},
  {transform:r(from+150,90,1.08,1.6),offset:.58,easing:'cubic-bezier(.2,.7,.3,1)'},
  {transform:r(to+9,12,1.01,-.4),offset:.8,easing:'cubic-bezier(.4,0,.4,1)'},
  {transform:r(to-2.5,0,1,0),offset:.91,easing:'ease-in-out'},
  {transform:r(to,0,1,0)}],{duration,fill:'forwards'});
 await anim.finished.catch(()=>{});
 flip.style.transform=`rotateY(${to%360}deg)`;anim.cancel();card.classList.remove('is-flipping');
}
function sweep(card){if(reduce())return;for(const side of card.querySelectorAll('.dtv-side')){let s=side.querySelector('.dtv-sweep');if(!s){s=document.createElement('i');s.className='dtv-sweep';side.append(s);}
 s.animate([{opacity:0,backgroundPosition:'140% 0'},{opacity:.95,offset:.45},{opacity:0,backgroundPosition:'-40% 0'}],{duration:620,delay:150,easing:'cubic-bezier(.3,.1,.3,1)'});}}
/* 2026-12-19 (owner: 卡牌太锐; the slow ends of the pan step frame by frame) the CG on the card back.
   - A 1920px CG drawn into a ~220px card is a 5-9x downscale, and while it moves Chromium samples it with its fast filter,
     which aliases every line. It is resampled once with the high-quality filter to the card's device pixels (cover fit) and
     drawn 1:1.
   - The pan used to animate object-position, which paints at whole pixels: at the slow ends of ease-in-out it moved less
     than a pixel a frame and jumped a pixel every few frames. It moves with a transform on its own layer, in sub-pixel steps. */
export async function fitCG(img,box){
 const dpr=devicePixelRatio||1,bw=box.clientWidth,bh=box.clientHeight,nw=img.naturalWidth,nh=img.naturalHeight;
 if(!bw||!bh||!nw||!nh){img.classList.add('dtv-cg');return {el:img,dx:0,dy:0};}
 const k=Math.max(bw/nw,bh/nh),w=Math.max(1,Math.round(nw*k*dpr)),h=Math.max(1,Math.round(nh*k*dpr));
 const c=document.createElement('canvas');c.width=w;c.height=h;c.className='dtv-cg';c.style.width=w/dpr+'px';c.style.height=h/dpr+'px';
 const g=c.getContext('2d');
 try{const bmp=await createImageBitmap(img,{resizeWidth:w,resizeHeight:h,resizeQuality:'high'});g.drawImage(bmp,0,0);bmp.close();}
 catch{g.imageSmoothingQuality='high';g.drawImage(img,0,0,w,h);}
 return {el:c,dx:Math.max(0,w/dpr-bw),dy:Math.max(0,h/dpr-bh)};}
/* left edge to right edge and back over 16 s, vertically centred (what object-position 0% 50% -> 100% 50% did) */
export function panCG({el,dx,dy}){const at=x=>`translate3d(${-x}px,${-dy/2}px,0)`;el.style.transform=at(0);
 if(dx>.5&&!reduce())return el.animate([{transform:at(0)},{transform:at(dx)}],{duration:16000,iterations:Infinity,direction:'alternate',easing:'ease-in-out'});return null;}
export function flipCard(card,{api,id,esc,game,locale='zh'}){
 const flip=card.querySelector('.dtv-flip'),art=card.querySelector('.dtv-back-art');if(!flip||!art)return;
 const w=words[locale]||words.zh;card.setAttribute('aria-label',w.flip);
 const glyph=crestGlyph(game?.title);
 let angle=0,busy=null,list=null,last='',pressAt=0,pressXY=[0,0];
 const crest=()=>{art.className='dtv-back-art is-crest';art.innerHTML=`<i class="dtv-ring"></i><i class="dtv-ring is-inner"></i><b>${esc(glyph)}</b><span>MeguLit</span><small>${esc(game?.title||'')}</small>`;};
 crest();
 /* 2026-11-12 (user) the pool: CGs the game's saves record as seen, and the scenes MeguLit kept while you read
    (services/scene-shots.cjs); with the R18 filter on only rated-safe CGs (the shots are not rated) */
 let pending=0;
 async function cgs(){if(list&&!pending)return list;const [a,b]=await Promise.all([api('game_cgs',{id}).catch(()=>null),api('game_shots',{id}).catch(()=>null)]);
  pending=Number(a?.pending)||0;const shots=a?.safe?[]:(Array.isArray(b?.items)?b.items.map(it=>({kind:'shot',name:it.file})):[]);
  list=[...(Array.isArray(a?.items)?a.items.map(name=>({kind:'cg',name})):[]),...shots];return list;}
 /* a new random unlocked CG for this turn (never the same one twice in a row); decoded before the card turns */
 async function prepareBack(){
  const items=await cgs();if(!items.length){crest();return;}
  const pool=items.length>1?items.filter(n=>n.name!==last):items,pick=pool[Math.floor(Math.random()*pool.length)];
  try{const r=pick.kind==='cg'?await api('game_cg',{id,name:pick.name}):await api('game_shot',{id,file:pick.name});if(!r?.data)throw 0;const img=new Image();img.src='data:'+r.mime+';base64,'+r.data;await img.decode().catch(()=>{});
   /* 2026-11-13 (user) a scene shot that still shows a dialogue box is never a card: drop it and draw again */
   if(pick.kind==='shot'&&imageHasTextBox(img)){list=list.filter(n=>n!==pick);return prepareBack();}
   last=pick.name;art.className='dtv-back-art is-cg';const pic=await fitCG(img,art);art.replaceChildren(pic.el);const same=items.filter(n=>n.kind===pick.kind),tag=document.createElement('span');tag.className='dtv-cg-tag';tag.textContent=`${pick.kind==='cg'?w.cg:w.shot} · ${same.indexOf(pick)+1} / ${same.length}`;art.append(tag);
   panCG(pic);
  }catch{crest();}
 }
 async function turn(){
  if(busy)return;const toBack=angle%360===0;busy=toBack?prepareBack():Promise.resolve();await busy;
  const from=angle,to=angle+180;angle=to;card.setAttribute('aria-pressed',String(toBack));
  card.querySelector('.dtv-back')?.setAttribute('aria-hidden',String(!toBack));card.querySelector('.dtv-front')?.setAttribute('aria-hidden',String(toBack));
  if(reduce()){flip.style.transform=`rotateY(${to%360}deg)`;angle=to%360;busy=null;return;}
  await turnOver(card,flip,from,to);
  angle=to%360;busy=null;
 }
 card.addEventListener('pointerdown',e=>{pressAt=performance.now();pressXY=[e.clientX,e.clientY];});
 card.addEventListener('click',e=>{if(e.detail&&(performance.now()-pressAt>350||Math.hypot(e.clientX-pressXY[0],e.clientY-pressXY[1])>6))return;turn();});
 card.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();turn();}});
 cgs();
}
