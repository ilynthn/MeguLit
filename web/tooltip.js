/* SPDX-License-Identifier: GPL-3.0-or-later
   Shared hover hint for the main window. 2026-12-05 (user: 鼠标放上去之后这个悬浮窗也美化一下) the native title tooltip is a white
   system box that clashes with the dark wine-and-gold window. Every title="" in the page is moved to data-tooltip as soon as it
   appears (so the system box never shows) and is drawn here instead, in the same dark glass with a gold hairline as the 单击/双击
   hint under the home cover. The text stays readable to screen readers through aria-label (icon-only controls) or
   aria-description. Keyboard focus shows it too. The hint never takes the pointer, so clicks, double-clicks and drags are unchanged. */

const SKIP=new Set(['LINK','STYLE','META','IFRAME','OPTION','HTML','HEAD','BODY']);
const SHOW_DELAY=380,SWITCH_GRACE=320,GAP=10,EDGE=8,FADE_MS=160;

function accessibleText(el){return (el.getAttribute('aria-label')||el.textContent||'').replace(/\s+/g,' ').trim();}

/* A caller clears a hint with el.title='' (the empty title is adopted and drops the hint and its aria text). removeAttribute('title')
   cannot: the attribute is already gone once adopted, so nothing would change. */
function adopt(el){
 if(!(el instanceof HTMLElement)||SKIP.has(el.tagName)||!el.hasAttribute('title'))return;
 const text=el.getAttribute('title')||'';el.removeAttribute('title');
 const owned=el.dataset.tooltipAria;
 if(!text.trim()){delete el.dataset.tooltip;if(owned==='label')el.removeAttribute('aria-label');if(owned==='desc')el.removeAttribute('aria-description');delete el.dataset.tooltipAria;refresh(el);return;}
 el.dataset.tooltip=text;const flat=text.replace(/\s*\n\s*/g,' · ');
 const iconOnly=!el.hasAttribute('aria-labelledby')&&!(el.labels&&el.labels.length)&&!el.textContent.trim()&&!el.querySelector('img[alt]:not([alt=""])');
 if(owned==='label'||(!owned&&!el.hasAttribute('aria-label')&&iconOnly)){el.setAttribute('aria-label',flat);el.dataset.tooltipAria='label';}
 else if(owned==='desc'||accessibleText(el)!==flat.trim()){el.setAttribute('aria-description',flat);el.dataset.tooltipAria='desc';}
 refresh(el);
}

/* Pages and other modules read el.title back (sentence-voice saves and restores a button's hint, the home picker builds aria-label
   from it). Once adopted the attribute is gone, so el.title keeps answering with the hint it became; writing it still goes through
   the attribute and is adopted again. getAttribute('title') is untouched. */
const TITLE=Object.getOwnPropertyDescriptor(HTMLElement.prototype,'title');
Object.defineProperty(HTMLElement.prototype,'title',{configurable:true,enumerable:TITLE.enumerable,
 get(){return this.hasAttribute('title')?TITLE.get.call(this):(this.dataset.tooltip||'');},set(value){TITLE.set.call(this,value);}});

function adoptTree(node){if(!(node instanceof Element))return;if(node.hasAttribute('title'))adopt(node);for(const el of node.querySelectorAll('[title]'))adopt(el);}

let tip=null,current=null,showTimer=0,hideTimer=0,lastHidden=0,pointerX=null,suppressed=null;

function ensureTip(){
 if(tip)return tip;
 tip=document.createElement('div');tip.className='megu-tip';tip.setAttribute('role','tooltip');tip.setAttribute('aria-hidden','true');tip.popover='manual';
 document.body.appendChild(tip);return tip;
}

/* first line of a multi-line hint is a serif heading; " · " separators get a gold dot like the cover hint */
function fill(text){
 const lines=String(text).split('\n').map(s=>s.trim()).filter(Boolean);tip.replaceChildren();tip.classList.toggle('megu-tip-multi',lines.length>1);
 lines.forEach((line,i)=>{const row=document.createElement('span');row.className=i===0&&lines.length>1?'megu-tip-h':'megu-tip-l';
  line.split(' · ').forEach((part,k)=>{if(k){const dot=document.createElement('i');dot.textContent='·';row.append(dot);}row.append(document.createTextNode(part));});
  if(i===0&&lines.length>1)row.lang=document.documentElement.lang||'';tip.append(row);});
}

function place(el){
 const r=el.getBoundingClientRect(),vw=document.documentElement.clientWidth,vh=document.documentElement.clientHeight,w=tip.offsetWidth,h=tip.offsetHeight;
 const anchor=r.width>240&&pointerX!=null&&pointerX>=r.left&&pointerX<=r.right?pointerX:r.left+r.width/2;
 const left=Math.max(EDGE,Math.min(anchor-w/2,vw-EDGE-w));
 /* a player's control bar: its hints stand above the whole bar, not on the progress line */
 const over=el.closest('[data-tip-over]')?.firstElementChild.getBoundingClientRect().top;
 let top=r.bottom+GAP,above=false;if(over!==undefined){top=over-GAP-h;above=true;}else if(top+h>vh-EDGE&&r.top-GAP-h>=EDGE){top=r.top-GAP-h;above=true;}
 top=Math.max(EDGE,Math.min(top,vh-EDGE-h));
 tip.style.left=Math.round(left)+'px';tip.style.top=Math.round(top)+'px';tip.classList.toggle('megu-tip-above',above);
}

/* Repeating a visible label adds nothing. Keep icon labels, extra context and the full
   name of a clipped control. Evaluate at hover because clipping changes with layout. */
const tidy=text=>String(text||'').replace(/\s+/g,' ').trim();
function hint(el){
 const text=el?.dataset.tooltip;
 if(!text)return false;
 const visible=tidy(el.innerText);
 if(!visible||visible!==tidy(text))return true;
 return [el,...el.querySelectorAll('*')].some(node=>{
  const {overflowX,overflowY}=getComputedStyle(node);
  return (overflowX!=='visible'&&node.scrollWidth>node.clientWidth+1)||
         (overflowY!=='visible'&&node.scrollHeight>node.clientHeight+1);
 });
}

function show(el){
 if(!el.isConnected||!hint(el))return;
 clearTimeout(hideTimer);ensureTip();current=el;fill(el.dataset.tooltip);
 /* re-opening moves the hint to the top of the top layer, above any modal dialog opened since */
 if(tip.matches(':popover-open'))tip.hidePopover();tip.classList.remove('on');tip.showPopover();place(el);
 requestAnimationFrame(()=>{if(current===el)tip.classList.add('on');});
}

function hide(now){
 clearTimeout(showTimer);if(!current)return;current=null;lastHidden=performance.now();if(!tip)return;
 tip.classList.remove('on');clearTimeout(hideTimer);
 hideTimer=setTimeout(()=>{if(!current&&tip.matches(':popover-open'))tip.hidePopover();},now?0:FADE_MS);
}

function refresh(el){if(el!==current)return;if(el.isConnected&&hint(el)){fill(el.dataset.tooltip);place(el);}else hide(true);}

function want(el){
 clearTimeout(showTimer);
 if(!hint(el)){hide();return;}
 if(el===current)return;
 const quick=current||performance.now()-lastHidden<SWITCH_GRACE;
 if(quick){show(el);return;}
 showTimer=setTimeout(()=>show(el),SHOW_DELAY);
}

const target=node=>node instanceof Element?node.closest('[data-tooltip]'):null;

function start(){
 adoptTree(document.documentElement);
 new MutationObserver(records=>{for(const rec of records){if(rec.type==='attributes')adopt(rec.target);else for(const n of rec.addedNodes)adoptTree(n);}
  if(current&&!current.isConnected)hide(true);})
  .observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['title']});
 document.addEventListener('pointerover',e=>{if(e.pointerType==='touch')return;pointerX=e.clientX;const el=target(e.target);if(el&&el===suppressed)return;suppressed=null;want(el);},true);
 document.addEventListener('pointermove',e=>{pointerX=e.clientX;},{capture:true,passive:true});
 document.addEventListener('pointerout',e=>{if(!e.relatedTarget||!target(e.relatedTarget)){suppressed=null;want(null);}},true);
 document.documentElement.addEventListener('pointerleave',()=>{suppressed=null;want(null);});
 /* like the system tooltip: pressing dismisses it until the pointer leaves the element */
 document.addEventListener('pointerdown',e=>{suppressed=target(e.target);hide(true);},true);
 document.addEventListener('dragstart',()=>hide(true),true);
 document.addEventListener('wheel',()=>hide(true),{capture:true,passive:true});
 document.addEventListener('scroll',()=>{if(current)hide(true);},{capture:true,passive:true});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'||!current||current!==document.activeElement)hide(true);},true);
 document.addEventListener('focusin',e=>{const el=target(e.target);if(el&&el===e.target&&el.matches(':focus-visible')){pointerX=null;clearTimeout(showTimer);show(el);}},true);
 document.addEventListener('focusout',e=>{if(current&&current===e.target)hide();},true);
 addEventListener('blur',()=>hide(true));
}

if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
