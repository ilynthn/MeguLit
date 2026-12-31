// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-14 owner (anki复习这边选择的抽屉应该做二级抽屉或者分类 告诉用户哪个才是我们玩游戏的时候加的卡):
   the Anki review deck picker. Anki's A::B::C decks are a tree of drawers: each row shows only its own name with its
   due / new counts, and folds its subdecks. The word book MeguLit mines into (settings ankiDeck) comes first, chosen by
   default, with the app's own logo before its name and no wording. A search box filters when there are many decks. One glass popup serves the picker and the
   review page's 「更多」 menu (popMenu), so both look and behave the same. */
const WORDS={
 zh:{search:'搜索牌组',none:'没有这个牌组',due:'待复习',fresh:'新卡',open:'展开',close:'收起',mine:'MeguLit 制卡用的牌组'},
 en:{search:'Search decks',none:'No deck by that name',due:'Due',fresh:'New',open:'Expand',close:'Collapse',mine:'The deck MeguLit adds its cards to'},
 ja:{search:'デッキを検索',none:'そのデッキはありません',due:'復習',fresh:'新規',open:'開く',close:'閉じる',mine:'MeguLit がカードを追加するデッキ'}};
import {languageName} from './learning-language.js';
const SEARCH_FROM=8,LOGO=new URL('./assets/megulit-logo.svg',import.meta.url).href;
let openPop=null;
export function closeDeckPopups(){openPop?.close(false);}
/* the deck tree from Anki's full names, in the order the service sent them (newest group first) */
export function deckTree(names){
 const roots=[],byPath=new Map();
 for(const full of names||[]){const parts=String(full).split('::');let parent=null,path='';
  parts.forEach((seg,i)=>{path=i?path+'::'+seg:seg;let node=byPath.get(path);
   if(!node){node={name:seg,path,depth:i,children:[],parent};byPath.set(path,node);(parent?parent.children:roots).push(node);}parent=node;});}
 return {roots,byPath};
}
const sum=c=>c?(Number(c.due)||0)+(Number(c.new)||0):0;
function place(pop,anchor,width){
 const r=anchor.getBoundingClientRect(),vh=innerHeight,vw=innerWidth,below=vh-r.bottom-16,above=r.top-16,up=below<240&&above>below;
 const w=Math.min(Math.max(width||r.width,r.width),vw-32);pop.style.width=w+'px';pop.style.left=Math.max(16,Math.min(r.left,vw-w-16))+'px';
 pop.style.maxHeight=Math.max(160,Math.min(440,up?above:below))+'px';
 if(up){pop.style.top='';pop.style.bottom=(vh-r.top+8)+'px';}else{pop.style.bottom='';pop.style.top=(r.bottom+8)+'px';}
}
/* one open popup at a time; it closes on Escape, a click outside, the page scrolling away or the anchor leaving the page */
function openPopup(anchor,pop,{width,onClose}={}){
 closeDeckPopups();(document.querySelector('dialog[open]')||document.body).append(pop);place(pop,anchor,width);anchor.setAttribute('aria-expanded','true');
 const outside=event=>{if(!pop.contains(event.target)&&!anchor.contains(event.target))close(false);};
 const moved=event=>{if(pop.contains(event.target))return;if(!anchor.isConnected||!anchor.getClientRects().length)close(false);else place(pop,anchor,width);};
 const keys=event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close(true);}};
 function close(focus){if(openPop!==handle)return;openPop=null;pop.remove();anchor.setAttribute('aria-expanded','false');
  document.removeEventListener('pointerdown',outside,true);removeEventListener('scroll',moved,true);removeEventListener('resize',moved);pop.removeEventListener('keydown',keys);
  if(focus&&anchor.isConnected)anchor.focus();onClose?.();}
 const handle={close,pop};openPop=handle;
 document.addEventListener('pointerdown',outside,true);addEventListener('scroll',moved,true);addEventListener('resize',moved);pop.addEventListener('keydown',keys);
 return handle;
}
/* the 「更多」 menu: items are [label, action] */
export function popMenu(anchor,items){
 if(openPop&&anchor.getAttribute('aria-expanded')==='true'){closeDeckPopups();return;}
 const pop=document.createElement('div');pop.className='adp-pop adp-menu';pop.setAttribute('role','menu');
 for(const [label,run,hidden] of items){if(hidden)continue;const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');b.textContent=label;
  b.onclick=()=>{handle.close(true);run(anchor);};pop.append(b);}
 pop.addEventListener('keydown',event=>{const all=[...pop.querySelectorAll('button')],i=all.indexOf(document.activeElement);
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();all[(i+(event.key==='ArrowDown'?1:-1)+all.length)%all.length]?.focus();}});
 const handle=openPopup(anchor,pop,{width:220});pop.querySelector('button')?.focus();
}
/* mounts the picker into host: a hidden [data-deck] input keeps the chosen full deck name for 开始复习 and the settings */
export function mountDeckPicker(host,{decks,counts,mining,languages={},selected,locale,esc,label,onChange}){
 const W=WORDS[locale]||WORDS.zh,tree=deckTree(decks),known=counts&&Object.keys(counts).length>0;
 const mine=mining&&tree.byPath.has(mining)&&decks.includes(mining)?mining:'';
 let value=decks.includes(selected)?selected:mine||decks[0]||'';
 /* MeguLit's own decks, one language each: they come first, open on their sources, and say their language once there are several */
 const own=[...(mine?[mine]:[]),...Object.keys(languages).filter(deck=>deck!==mine&&tree.byPath.has(deck))],several=new Set(own.map(deck=>languages[deck])).size>1;
 const spoken=path=>several&&languages[path]?'<small class="adp-lang">'+esc(languageName(languages[path],locale))+'</small>':'';
 const open=new Set(own);const reveal=path=>{let n=tree.byPath.get(path)?.parent;while(n){open.add(n.path);n=n.parent;}};reveal(value);
 host.classList.add('adp');
 host.innerHTML='<input type="hidden" data-deck><button type="button" class="adp-trigger" aria-haspopup="tree" aria-expanded="false" aria-label="'+esc(label)+'"><span class="adp-value"></span><i class="adp-chev" aria-hidden="true"></i></button>';
 const input=host.querySelector('[data-deck]'),trigger=host.querySelector('.adp-trigger'),shown=host.querySelector('.adp-value');
 const mark=()=>'<img class="adp-mark" data-mining src="'+LOGO+'" alt="'+esc(W.mine)+'" title="'+esc(W.mine)+'" width="33" height="14" draggable="false">';
 function paint(){input.value=value;input.setAttribute('value',value);const node=tree.byPath.get(value),trail=node?value.split('::').slice(0,-1):[];
  shown.innerHTML=(trail.length?'<span class="adp-trail">'+trail.map(esc).join(' › ')+' › </span>':'')+(value===mine?mark():'')+'<b>'+esc(node?node.name:value)+'</b>'+spoken(value);
  trigger.title=value;}
 paint();
 function choose(path){if(!tree.byPath.has(path)||!decks.includes(path))return;value=path;paint();openPop?.close(true);onChange?.(value);}
 function row(node,depth,query){
  const kids=node.children.filter(c=>c.path!==mine||node.path===mine),filtered=query?kids.filter(c=>visible(c,query)):kids;
  const expanded=query?filtered.length>0:open.has(node.path),c=counts?.[node.path];
  const el=document.createElement('div');el.className='adp-row';el.setAttribute('role','treeitem');el.dataset.path=node.path;el.tabIndex=-1;
  el.setAttribute('aria-level',String(depth+1));el.setAttribute('aria-selected',String(node.path===value));el.style.setProperty('--d',depth);
  if(filtered.length)el.setAttribute('aria-expanded',String(expanded));
  el.innerHTML=(filtered.length?'<button type="button" class="adp-twist" tabindex="-1" aria-label="'+esc(expanded?W.close:W.open)+'"></button>':'<span class="adp-twist" aria-hidden="true"></span>')+
   '<span class="adp-name">'+(node.path===mine?mark():'')+esc(node.name)+spoken(node.path)+'</span>'+(known?'<span class="adp-n adp-due'+(c?.due?'':' zero')+'">'+(c?Number(c.due)||0:'')+'</span><span class="adp-n adp-new'+(c?.new?'':' zero')+'">'+(c?Number(c.new)||0:'')+'</span>':'');
  const box=document.createDocumentFragment();box.append(el);
  if(expanded){const group=document.createElement('div');group.setAttribute('role','group');for(const k of filtered)group.append(row(k,depth+1,query));box.append(group);}
  return box;
 }
 const visible=(node,q)=>node.path.toLowerCase().includes(q)||node.children.some(c=>visible(c,q));
 function list(pop,query){
  const q=query.trim().toLowerCase(),body=pop.querySelector('.adp-list');body.replaceChildren();
  const pin=document.createElement('div');pin.className='adp-pin';pin.setAttribute('role','group');
  for(const path of own){const m=tree.byPath.get(path);if(!q||visible(m,q))pin.append(row(m,0,q));}
  if(pin.childElementCount)body.append(pin);
  for(const r of tree.roots){if(own.includes(r.path)||(q&&!visible(r,q)))continue;body.append(row(r,0,q));}
  if(!body.querySelector('.adp-row')){const none=document.createElement('p');none.className='adp-none';none.textContent=W.none;body.append(none);}
 }
 trigger.onclick=()=>{
  if(openPop&&trigger.getAttribute('aria-expanded')==='true'){closeDeckPopups();return;}
  const pop=document.createElement('div');pop.className='adp-pop adp-decks';
  pop.innerHTML=(decks.length>SEARCH_FROM?'<input type="search" class="adp-search" placeholder="'+esc(W.search)+'" aria-label="'+esc(W.search)+'" spellcheck="false">':'')+
   (known?'<div class="adp-head" aria-hidden="true"><span></span><span>'+esc(W.due)+'</span><span>'+esc(W.fresh)+'</span></div>':'')+'<div class="adp-list" role="tree" aria-label="'+esc(label)+'"></div>';
  const search=pop.querySelector('.adp-search'),body=pop.querySelector('.adp-list');list(pop,'');
  openPopup(trigger,pop,{width:400});
  const rows=()=>[...body.querySelectorAll('.adp-row')];
  const focusRow=el=>{if(!el)return;rows().forEach(r=>r.tabIndex=-1);el.tabIndex=0;el.focus();el.scrollIntoView({block:'nearest'});};
  const toggle=(path,on)=>{if(on)open.add(path);else open.delete(path);list(pop,search?.value||'');focusRow(body.querySelector('.adp-row[data-path="'+CSS.escape(path)+'"]'));};
  body.addEventListener('click',event=>{const r=event.target.closest('.adp-row');if(!r)return;
   if(event.target.closest('button.adp-twist')){event.stopPropagation();toggle(r.dataset.path,r.getAttribute('aria-expanded')!=='true');return;}choose(r.dataset.path);});
  body.addEventListener('keydown',event=>{const r=event.target.closest('.adp-row');if(!r)return;const all=rows(),i=all.indexOf(r),k=event.key;
   if(k==='ArrowDown'||k==='ArrowUp'){event.preventDefault();if(k==='ArrowUp'&&i===0&&search){search.focus();return;}focusRow(all[Math.max(0,Math.min(all.length-1,i+(k==='ArrowDown'?1:-1)))]);}
   else if(k==='ArrowRight'&&r.hasAttribute('aria-expanded')){event.preventDefault();if(r.getAttribute('aria-expanded')==='true')focusRow(all[i+1]);else toggle(r.dataset.path,true);}
   else if(k==='ArrowLeft'){event.preventDefault();if(r.getAttribute('aria-expanded')==='true')toggle(r.dataset.path,false);else{const up=tree.byPath.get(r.dataset.path)?.parent;if(up)focusRow(body.querySelector('.adp-row[data-path="'+CSS.escape(up.path)+'"]'));}}
   else if(k==='Enter'||k===' '){event.preventDefault();choose(r.dataset.path);}
   else if(k==='Home'||k==='End'){event.preventDefault();focusRow(k==='Home'?all[0]:all.at(-1));}});
  if(search){search.addEventListener('input',()=>list(pop,search.value));
   search.addEventListener('keydown',event=>{if(event.key==='ArrowDown'){event.preventDefault();focusRow(rows()[0]);}else if(event.key==='Enter'){event.preventDefault();const first=rows().find(r=>decks.includes(r.dataset.path)&&r.dataset.path.toLowerCase().includes(search.value.trim().toLowerCase()));if(first)choose(first.dataset.path);}});
   search.focus();}
  else focusRow(body.querySelector('.adp-row[aria-selected="true"]')||rows()[0]);
  body.querySelector('.adp-row[aria-selected="true"]')?.scrollIntoView({block:'nearest'});
 };
 return {get value(){return value;},count:()=>sum(counts?.[value]),known};
}
