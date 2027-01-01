// SPDX-License-Identifier: GPL-3.0-or-later
(function installSelection(){
 'use strict';if(!document.documentElement||!window.__megulitChinese?.localLookup){document.addEventListener('DOMContentLoaded',installSelection,{once:true});return;
  }
 const b=window.__megulitChinese;if(b.selectionInstalled)return;b.selectionInstalled=true;
 let gameCard=false,gameTicket=0,handledPress=false;
 const send=m=>window.__megulitTranslateRequest(JSON.stringify(m));let pointSerial=0;let card,current,anchor,serial=0,hold,down;const pending=new Map(),
  modelPanels=new Set();b.lookupConfigured=error=>{for(const item of modelPanels){if(!item.details.isConnected){modelPanels.delete(item);continue;}item.state.textContent=error||'已保存；仅手动点击解释或归纳时调用 API';
  if(!error)for(const f of Object.values(item.fields)){if(f.key.value)f.key.placeholder='本次运行已配置';f.key.value='';}}};
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};const button=(text,fn)=>{
  const n=el('button','',text);n.type='button';n.onclick=fn;return n;};
 b.lookupDeliver=(id,result,error)=>{const p=pending.get(id);if(!p)return;clearTimeout(p.timer);pending.delete(id);error?p.reject(Error(error)):p.resolve(result);
  };
 const explain=(args,mode)=>new Promise((resolve,reject)=>{const id=++serial,timer=setTimeout(()=>{pending.delete(id);reject(Error('学习 API 等待超时，请稍后重试'));},45000);
  pending.set(id,{resolve,reject,timer});send({type:'lookupExplain',id,args,mode,options:b.options()});});
 /* 2026-11-26 (QQ #1139) a dragged or long-pressed phrase is translated by the line translation chain (reader.cjs lookupTranslate) */
 // The desktop broker allows reader_message 240 seconds, including sequential provider attempts.
 // Leave time for its reply to reach the card even when the first provider uses its full timeout.
 const translateSelection=args=>new Promise((resolve,reject)=>{const id=++serial,timer=setTimeout(()=>{pending.delete(id);reject(Error('选区翻译超时，请稍后重试'));},241_000);
  pending.set(id,{resolve,reject,timer});send({type:'lookupTranslate',id,args:{text:args.text,start:args.start,end:args.end}});});
 function close(keepSurface=false){
  if(!keepSurface)cancelPress();
  gameCard=false;gameTicket=0;
  stopDrag?.();if(card&&!keepSurface)try{b.lookupClosed?.();}catch{}if(!keepSurface)try{getSelection()?.removeAllRanges();}catch{}b.refreshTranslationOrigin=null;pointSerial++;serial++;card?.remove();card=null;current=null;b.selectionActive=false;
  for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('选区已关闭'));}pending.clear();document.body.classList.remove('megulit-selection-open');try{send({
  type:'lookupCancel'});if(!keepSurface)send({type:'galLookup',open:false});}catch{}}
 function textBlock(word){const root=anchor?.closest?.('.sentence-text,.megulit-log-src');if(!root)return word;const own=root.getBoundingClientRect(),parent=root.parentElement?.getBoundingClientRect?.();
  return parent&&parent.height<innerHeight*.6&&parent.width<=innerWidth?parent:own;}
 let anchorPoint=null,dragSerial=0,stopDrag=null,lookupDrag=null;
 function hitRects(){const a=anchor;let list=[];try{if(a&&typeof a.getClientRects==='function')list=[...a.getClientRects()];}catch{}
  if(!list.length&&a?.getBoundingClientRect)list=[a.getBoundingClientRect()];if(!list.length&&a&&Number.isFinite(a.top))list=[a];return list.filter(r=>r.width||r.height);
   }
 /* 2026-11-15 (user: 优化点读卡尺寸，滚动条隐藏，字太大): the card is about 400 px wide at 1920 px (scaled with the screen,
    360-440), never taller than half the game window, and placed above or below the whole sentence, not just the word,
    so it never covers the line being read. Inside it scrolls without a scrollbar; a fade at the bottom shows there is more. */
 /* 2026-12-04 (v1.4.29, comics: the word card and the 选区翻译 card sat on the speech bubble being read, and 正在播放 at the bottom of
    the card was cut off): a page of another host says which text has to stay readable (keep: the whole bubble, this window's px).
    The game's rule above holds for it too, with two more things a bubble needs: a column of vertical text is tall, so when the card
    fits neither above nor below it goes beside the bubble; and there is no game picture to keep clear, so the card may be as tall
    as the page area, not half the window. */
 const keepOf=list=>{const r=(Array.isArray(list)?list:[]).filter(x=>x&&(x.width||x.height));return r.length?{left:Math.min(...r.map(x=>x.left)),right:Math.max(...r.map(x=>x.right)),top:Math.min(...r.map(x=>x.top)),bottom:Math.max(...r.map(x=>x.bottom))}:null;};
 /* where a card of w x h goes around the block u inside V: above, below, right or left when it fits whole there (in that order),
    else whichever of above / below has more room. Pure, used by place() and by the tests. */
 const sideFor=(u,V,w,h,gap,margin,held)=>{const room={above:u.top-gap-margin-V.top,below:V.bottom-u.bottom-gap-margin,right:V.right-u.right-gap-margin,left:u.left-gap-margin-V.left},tall=V.bottom-V.top-2*margin,
  fits=s=>s==='above'||s==='below'?room[s]>=h:room[s]>=w&&tall>=Math.min(h,tall);if(held&&fits(held))return held;return ['above','below','right','left'].find(fits)||(room.above>=room.below?'above':'below');};
 b.lookupCardSide=sideFor;
 /* a host may draw the card larger with CSS scale (the film player on a big screen): rectangles are measured as drawn, lengths are
    written before the scale, and the card grows away from the edge it hangs on */
 const drawn=()=>parseFloat(getComputedStyle(card).scale)||1,cardMax=px=>card.style.setProperty('max-height',Math.round(px/drawn())+'px','important');
 const cardWidth=()=>Math.round(Math.min(innerWidth-24,Math.max(360,Math.min(440,.21*Math.max(screen.width||0,innerWidth)))));
 const cardCap=()=>{const area=b.gameArea?.();return Math.max(160,Math.round((area?area.height:innerHeight)/2));};
 const sentenceRect=()=>{const node=anchor&&typeof anchor.closest==='function'?anchor:(anchor?.startContainer?.nodeType===1?anchor.startContainer:anchor?.startContainer?.parentElement);return blockRect(node?.closest?.('.sentence-text,.megulit-page-lines>div,.megulit-cn-output,.sentence-window'));};
 const blockRect=block=>{
  if(!block)return null;
  /* 2026-11-16 (user: 我点读窗口呢？, The Song of Saya): in overlay placement the sentence block is a full-window box (0,0,1920,1079) with the
     glyphs placed inside it, so the "whole sentence" swallowed the window and the card went above the top edge. The sentence is the
     union of its glyphs; the block's own box counts only when it is not page-sized. */
  let list=[...block.querySelectorAll('.char-token')].flatMap(t=>[...t.getClientRects()]).filter(r=>r.width&&r.height);
  if(!list.length)list=[...block.getClientRects()].filter(r=>r.width&&r.height&&r.height<innerHeight*.6);
  if(!list.length)return null;
  let top=Math.min(...list.map(r=>r.top)),bottom=Math.max(...list.map(r=>r.bottom));
  // The reading is an absolutely positioned ::before, outside both the range and the glyph boxes.
  for(const base of block.querySelectorAll('.megulit-ruby-base[data-megulit-reading]')){
   const rect=base.getBoundingClientRect();
   if(!rect.height||!base.offsetHeight)continue;
   const style=getComputedStyle(base,'::before');
   if(style.content==='none'||style.display==='none'||style.visibility==='hidden')continue;
   const scale=rect.height/base.offsetHeight;
   const y=rect.top+(parseFloat(style.top)||0)*scale;
   top=Math.min(top,y-(parseFloat(style.lineHeight)||parseFloat(style.fontSize)||0)*scale);
   bottom=Math.max(bottom,y);
  }
  return {top,bottom};};
 /* the part of the reader window on the monitor's work area (window coordinates): the reader window can be larger than the monitor
    or hang over its edge (game window partly off screen, overlay spanning monitors, taskbar), and a card clamped to the window alone
    then lands off screen. Falls back to the window when the screen numbers are missing or nonsense. */
 function view(){const w={left:0,top:0,right:innerWidth,bottom:innerHeight};/* another host (books, comics, the daily paper) says which part of its window the card may use: below its title bar */{const own=window.__megulitReaderHost?.view?.();if(own)return {left:Math.max(0,Number(own.left)||0),top:Math.max(0,Number(own.top)||0),right:Math.min(innerWidth,Number(own.right)||innerWidth),bottom:Math.min(innerHeight,Number(own.bottom)||innerHeight)};}try{const sx=Number(window.screenX)||0,sy=Number(window.screenY)||0,al=Number(screen.availLeft),at=Number(screen.availTop),
  aw=Number(screen.availWidth),ah=Number(screen.availHeight);if(![al,at,aw,ah].every(Number.isFinite)||aw<200||ah<200)return w;const v={left:Math.max(0,al-sx),top:Math.max(0,at-sy),
  right:Math.min(innerWidth,al+aw-sx),bottom:Math.min(innerHeight,at+ah-sy)};return v.right-v.left>=240&&v.bottom-v.top>=160?v:w;}catch{return w;}}
 /* 2026-12-24 (an 800x600 game in a 1920x1080 reader window: the card of a short line at the left hung out over the desktop): the reader
    window covers the monitor, the game only a part of it, so the card goes by the part of view() the game is shown in. A window mostly
    off the monitor leaves nothing to place a card in: view() then. */
 function gameView(){const v=view(),a=window.__megulitReaderHost?.view?null:b.gameArea?.();if(!a)return v;
  const g={left:Math.max(v.left,a.left),top:Math.max(v.top,a.top),right:Math.min(v.right,a.left+a.width),bottom:Math.min(v.bottom,a.top+a.height)};
  return g.right-g.left>=240&&g.bottom-g.top>=160?g:v;}
 /* last word on placement: whatever the rules above chose, the whole card stays inside the visible area */
 function keepInside(V,margin){if(!card)return;const r=card.getBoundingClientRect();const room=V.bottom-V.top-2*margin;if(r.height>room)cardMax(Math.max(120,room));
  const s=card.getBoundingClientRect();if(s.top<V.top+margin||s.bottom>V.bottom-margin){card.style.bottom='';card.style.transformOrigin='0 0';card.style.top=Math.round(Math.max(V.top+margin,Math.min(V.bottom-margin-s.height,s.top)))+'px';}
  if(s.left<V.left+margin||s.right>V.right-margin)card.style.left=Math.round(Math.max(V.left+margin,Math.min(V.right-margin-s.width,s.left)))+'px';}
 function more(){if(!card)return;const left=card.scrollHeight-card.clientHeight-card.scrollTop;card.toggleAttribute('data-more',left>4);}
 function place(){if(!card||stopDrag)return;
  const node=anchor?.startContainer||anchor;
  const panel=(node?.nodeType===1?node:node?.parentElement)?.closest?.('.megulit-backlog[data-open]')?.getBoundingClientRect();
  // The log and a card the player dragged may both lie outside the game: they keep to the monitor.
  const V=panel||card.__megulitMoved?view():gameView();
  // A log lookup shares the log's native visible area, including when its contents reflow.
  if(panel&&panel.width>48&&panel.height>48){
   V.left=Math.max(V.left,panel.left);V.right=Math.min(V.right,panel.right);
   V.top=Math.max(V.top,panel.top);V.bottom=Math.min(V.bottom,panel.bottom);
  }
  const width=Math.min(cardWidth(),Math.max(1,(V.right-V.left-24)/drawn()));card.style.width=width+'px';card.classList.toggle('megulit-card-compact',width<400);for(const x of card.querySelectorAll('.mg-ai-btn,.megulit-save-sentence-button'))if(!x.title)x.title=x.textContent.replace(/^\s*☆\s*/,'').trim();
  if(!card.__megulitMore){card.__megulitMore=true;card.addEventListener('scroll',more,{passive:true});new ResizeObserver(more).observe(card);let queued=0;new MutationObserver(()=>{if(!queued)queued=requestAnimationFrame(()=>{queued=0;more();});}).observe(card,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['open','hidden']});}
  if(card.__megulitMoved){keepInside(V,12);window.__megulitHitRegionsRefresh?.();return;}
  const rects=hitRects(),u=rects.length?{left:Math.min(...rects.map(r=>r.left)),right:Math.max(...rects.map(r=>r.right)),top:Math.min(...rects.map(r=>r.top)),bottom:Math.max(...rects.map(r=>r.bottom))}:{
   left:innerWidth/2,right:innerWidth/2,top:innerHeight/2,bottom:innerHeight/2};
  // A page of text can leave no room for a card over or under it: then only the word itself is kept clear.
  // Subtitles hand over every line on screen (lookupBlock): the card keeps clear of all of them when there is room, else of the clicked one.
  for(const line of [sentenceRect(),b.lookupBlock?.().map(blockRect).filter(Boolean).reduce((all,r)=>all?{top:Math.min(all.top,r.top),bottom:Math.max(all.bottom,r.bottom)}:r,null)])if(line&&line.top<=u.bottom&&line.bottom>=u.top&&Math.max(line.top-V.top,V.bottom-line.bottom)>=120+22){u.top=Math.min(u.top,line.top);u.bottom=Math.max(u.bottom,line.bottom);}
  const keep=anchor?.__megulitKeep||null;if(keep){u.left=Math.min(u.left,keep.left);u.right=Math.max(u.right,keep.right);u.top=Math.min(u.top,keep.top);u.bottom=Math.max(u.bottom,keep.bottom);}
  card.style.removeProperty('max-height');const cap=keep?Math.max(160,Math.round(V.bottom-V.top-24)):cardCap();
  const point=anchorPoint,size=card.getBoundingClientRect(),gap=10,margin=12;
  if(keep){const side=card.__megulitSide=sideFor(u,V,size.width,Math.min(size.height,cap),gap,margin,card.__megulitSide);card.__megulitAbove=side==='above';
   if(side==='left'||side==='right'){const tall=Math.min(size.height,cap);card.style.bottom='';card.style.transformOrigin='0 0';card.style.left=Math.round(side==='right'?u.right+gap:u.left-gap-size.width)+'px';
    card.style.top=Math.round(Math.max(V.top+margin,Math.min(V.bottom-margin-tall,u.top)))+'px';cardMax(cap);keepInside(V,margin);more();window.__megulitHitRegionsRefresh?.();return;}}
  // Centred on the click when it lies on (or right next to) the hit text, else on the hit text; kept on screen.
  const cx=point&&point.x>=u.left-40&&point.x<=u.right+40?point.x:(u.left+u.right)/2;
  card.style.left=Math.round(Math.max(V.left+margin,Math.min(V.right-size.width-margin,cx-size.width/2)))+'px';
  // Just above the hit text; just below it when the card does not fit above; otherwise the roomier side, capped.
  const above=u.top-gap-margin-V.top,below=V.bottom-u.bottom-gap-margin,h=Math.min(size.height,cap);
  // Outside a game (a book, a web page beside its captions) a card that grew after it opened leaves the cramped side for one it fits.
  if(card.__megulitAbove&&!b.isGalBound?.()&&above<h&&below>=h)card.__megulitAbove=false;
  const up=card.__megulitAbove??(above>=h||(below<h&&above>=below));
  card.__megulitAbove=up;
  if(up){card.style.top='';card.style.transformOrigin='0 100%';card.style.bottom=Math.round(innerHeight-u.top+gap)+'px';cardMax(Math.max(120,Math.min(cap,above)));
   }
  else{card.style.bottom='';card.style.transformOrigin='0 0';card.style.top=Math.round(u.bottom+gap)+'px';cardMax(Math.max(120,Math.min(cap,below)));}
  keepInside(V,margin);more();window.__megulitHitRegionsRefresh?.();}
 const GRIP_CONTROLS='button,a,input,select,textarea,summary,[role=button]';
 b.lookupGrip=()=>{const head=card?.querySelector('[data-lookup-grip]');return head&&{head,controls:head.querySelectorAll(GRIP_CONTROLS)};};
 function beginDrag(head,x,y,pointerId){
   stopDrag?.();
   const panel=head.parentElement,start=panel.getBoundingClientRect();
   const controller=new AbortController(),{signal}=controller,surface=el('div','megulit-lookup-drag-surface');
   let frame=0,left=start.left,top=start.top,moved=false;
   // Hand off from an anchored or still-opening card without ever leaving top/bottom unset.
   panel.style.left=start.left+'px';
   panel.style.top=start.top+'px';
   panel.style.bottom='auto';panel.style.transformOrigin='0 0';
   panel.__megulitEntrance?.cancel();
   panel.dataset.lookupDrag=String(++dragSerial);
   surface.setAttribute('aria-hidden','true');document.body.append(surface);
   const position=(px,py)=>{
    const dx=px-x,dy=py-y;
    if(!moved&&Math.hypot(dx,dy)<=3)return;
    moved=true;
    left=Math.max(4,Math.min(innerWidth-start.width-4,start.left+dx));
    top=Math.max(4,Math.min(innerHeight-start.height-4,start.top+dy));
   };
   const finish=()=>{
    cancelAnimationFrame(frame);
    if(moved){panel.style.left=left+'px';panel.style.top=top+'px';panel.__megulitMoved=true;}
    panel.style.removeProperty('translate');
    controller.abort();stopDrag=null;lookupDrag=null;surface.remove();delete panel.dataset.lookupDrag;
    if(pointerId!==undefined&&panel.hasPointerCapture(pointerId))panel.releasePointerCapture(pointerId);
    window.__megulitHitRegionsRefresh?.();
   };
   stopDrag=finish;
   const move=(px,py)=>{
    position(px,py);
    if(moved&&!frame)frame=requestAnimationFrame(()=>{
     frame=0;panel.style.translate=`${left-start.left}px ${top-start.top}px`;
    });
   };
   const end=(px,py)=>{position(px,py);finish();};
   if(pointerId===undefined){lookupDrag={move,end};return;}
   addEventListener('blur',finish,{signal});
   addEventListener('pointermove',ev=>{if(ev.pointerId===pointerId&&(ev.buttons&1))move(ev.clientX,ev.clientY);},{capture:true,signal});
   addEventListener('pointerup',ev=>{if(ev.pointerId===pointerId)end(ev.clientX,ev.clientY);},{capture:true,signal});
   addEventListener('pointercancel',ev=>{if(ev.pointerId===pointerId)finish();},{capture:true,signal});
   try{panel.setPointerCapture(pointerId);}catch{}
 }
 window.__megulitLookupDrag=(phase,x,y)=>{
  if(phase==='start'){
   const target=document.elementFromPoint(x,y),head=target?.closest('[data-lookup-grip]');
   if(head&&head.parentElement===card&&!target.closest(GRIP_CONTROLS))beginDrag(head,x,y);
  }else if(phase==='cancel'){if(lookupDrag)stopDrag?.();}
  else if(phase==='move')lookupDrag?.move(x,y);
  else if(phase==='end')lookupDrag?.end(x,y);
 };
 function dragCard(head){
  head.dataset.lookupGrip='';head.style.cursor='grab';head.style.touchAction='none';
  head.addEventListener('pointerdown',e=>{
   if(e.button!==0||e.target.closest(GRIP_CONTROLS)||lookupDrag)return;
   e.preventDefault();e.stopPropagation();beginDrag(head,e.clientX,e.clientY,e.pointerId);
  });
 }
 function paragraphText(at){const line=at?.closest?.('.megulit-page-lines>div');if(line){const chars=[...line.querySelectorAll('.megulit-page-char')];return {root:line,chars,text:chars.map(n=>n.textContent).join('')};}const root=at?.closest?.('.sentence-text,.megulit-log-src')||document.querySelector('.sentence-text'),chars=root?[...root.querySelectorAll('.char-token')].filter(t=>!t.closest('.megulit-page-lines')):[];
  return {root,chars,text:chars.map(n=>n.textContent).join('')};}
 function selected(){const selection=getSelection();if(!selection||selection.isCollapsed||!selection.rangeCount)return null;const range=selection.getRangeAt(0),
  {root,chars,text}=paragraphText(range.startContainer.nodeType===3?range.startContainer.parentElement:range.startContainer);if(!root||!root.contains(range.startContainer)||!root.contains(range.endContainer))return null;
  const boundary=(node,offset)=>{let count=0;for(const char of chars){const part=document.createRange();part.selectNodeContents(char);const relation=part.comparePoint(node,
   offset);if(relation>0){count+=[...char.textContent].length;continue;}if(relation<0)return count;part.setEnd(node,offset);return count+[...part.toString()].length;
   }return count;};const start=boundary(range.startContainer,range.startOffset),end=boundary(range.endContainer,range.endOffset);if(end<=start)return null;return {
   args:{text,start,end},anchor:range.cloneRange()};
 }
 function groups(entry){if(entry.definition_groups)return entry.definition_groups;return (entry.definitions||[]).map(s=>({title:String(s).split(/[；;]/)[0],text:String(s)}));
  }
 function senses(entry,parent){const list=groups(entry),box=el('div','megulit-senses');const add=(g,i,host)=>{const row=el('div','megulit-sense');/* no 01/02/03 prefixes (owner rule, 2026-11-14) */row.append(
  el('div','',g.text));host.append(row);};list.slice(0,3).forEach((g,i)=>add(g,i,box));if(list.length>3){const details=el('details'),
  summary=el('summary','',`展开其余 ${list.length-3} 个义项`);details.append(summary);list.slice(3).forEach((g,i)=>add(g,i+3,details));box.append(details);}if(!list.length)box.append(el('p',
  'megulit-muted','本地辞书没有收录这个写法'));parent.append(box);}
 /* Word card class, JLPT level and MOJi lookup count come from MOJi 辞書 (user 2026-11-13); local classes stay when MOJi has no entry. */
 const factsCache=new Map();
 function mojiFacts(word,reading){const key=word+'|'+reading,request=b.v4Request;if(!word||!request)return Promise.resolve(null);if(factsCache.has(key))return factsCache.get(key);
  const p=request('mojiFacts',{word,reading},9000).catch(()=>null);factsCache.set(key,p);p.then(v=>{if(!v)factsCache.delete(key);});
  while(factsCache.size>80)factsCache.delete(factsCache.keys().next().value);return p;}
 const views=n=>n>=10000?(n/10000).toFixed(n>=100000?0:1).replace(/\.0$/,'')+'万':String(n);
 function paintFacts(cell,f){const pos=[(f.partOfSpeech||[]).join('·'),f.verbType].filter(Boolean).join('·');if(pos){cell.textContent=pos;cell.title='MOJi 辞書词性'+(f.verbGroup?'（'+f.verbGroup+'动词）':'');}
  const tags=el('span','megulit-word-facts');if(f.jlpt){const n=el('span','megulit-word-jlpt',f.jlpt);n.title='JLPT '+f.jlpt+'（MOJi 标签：'+(f.jlptAll||[f.jlpt]).join(' · ')+'）';tags.append(n);}
  if(Number.isFinite(f.views)){const n=el('span','megulit-word-freq','被查 '+views(f.views)+' 次');n.title='在 MOJi 辞書被查过 '+f.views.toLocaleString('zh-CN')+' 次，越多说明越常碰到';tags.append(n);}
  if(tags.childElementCount){cell.querySelector('.megulit-word-facts')?.remove();cell.classList.add('has-facts');cell.append(tags);}}
 /* #1111 (user 2026-11-24: よみがえる had no 异表记 list, ひきちぎる had one): the other spellings of this one dictionary entry
    (蘇る・甦る・蘇える・甦える), never other words that only read alike; picking one shows it as the headword */
 function spellings(result,entry,parent){const list=[...new Set(entry?.spellings||[])];if(list.length<2)return;const m=result.morphology||{},written=[m.base,result.surface].find(s=>list.includes(s))||list[0];
  /* RRFZ #1192: its own class, so '.megulit-alternative select' (the 其他同形词条 list, #1154) never picks this one */const label=el('label','megulit-spellings','异表记 '),select=el('select');for(const s of list){const o=el('option','',s);o.value=s;o.selected=s===written;select.append(o);}
  select.onchange=()=>{const head=parent.querySelector('.megulit-word-heading strong');if(head&&select.value)head.textContent=select.value;};label.append(select);parent.append(label);}
 /* The analyzer gives every reading in hiragana. A part the text writes in katakana keeps it: ラグビー部 is ラグビーぶ, not らぐびーぶ. */
 function readingAsWritten(surface,reading){let out='',rest=reading;for(const kata of String(surface||'').match(/[ァ-ヶー]+/g)||[]){
  const at=rest.indexOf(kata.replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96)));if(at<0)continue;out+=rest.slice(0,at)+kata;rest=rest.slice(at+kata.length);}
  return out+rest;}
 function wordHeader(result,entry,parent){const m=result.morphology||{},inLine=readingAsWritten(m.surface,m.reading||''),line=el('div','megulit-word-heading'),word=el('strong','',m.base||entry?.spellings?.[0]||result.surface);
  line.append(word);if(m.forms?.length){const shape=el('span','megulit-word-form');shape.append(el('b','',m.surface+' · '+m.forms.join(' · ')),el('small','',m.rules.join('；')));
  shape.title=m.source||'本地活用规则';line.append(shape);}else line.append(el('span'));const posCell=el('span','megulit-word-pos',m.wordClass||entry?.pos?.join('、')||'');line.append(posCell);
  parent.append(line);if(!result.studyLanguage)mojiFacts(word.textContent,entry?.readings?.[0]||m.reading||'').then(f=>{if(f&&line.isConnected)paintFacts(posCell,f);});const reading=el('div','megulit-word-reading',entry?.readings?.[0]||m.reading||'');if(inLine&&entry?.readings?.[0]&&inLine!==entry.readings[0])reading.append(el('small',
  '',`句中：${inLine}`));parent.append(reading);if(m.ambiguity)parent.append(el('small','megulit-muted',m.ambiguity));if(result.colloquial)parent.append(colloquialLine(result.colloquial));if(result.match_note)parent.append(el('small',
  'megulit-muted megulit-match-note',result.match_note));}
 /* QQ group (舐めんなし, ええやん): a word read colloquially (core/colloquial.cjs). A cut dialect ending is tagged 「方言语尾」; when only a
    prefix was found, the found part is bold and the rest is shown as not looked up. */
 const say=(zh,en,ja)=>({zh,en,ja})[window.__megulitI18n?.get?.()]||zh;
 function colloquialLine(c){const line=el('div','megulit-colloquial');
  if(c.prefix){line.append(el('b','megulit-colloquial-found',c.matched),el('span','megulit-muted megulit-colloquial-rest',c.rest),el('small','megulit-muted',' '+say('只查到前面部分','first part only','先頭部分のみ')));}
  if(c.dialect){const tag=el('span','megulit-dialect-tag',say('方言语尾','Dialect ending','方言の語尾')+'「'+c.dialect.ending+'」');tag.style.cssText='display:inline-block;margin:4px 6px 0 0;padding:0 6px;border:1px solid currentColor;border-radius:8px;font-size:11px;opacity:.85';tag.title=c.dialect.note?.[window.__megulitI18n?.get?.()]||c.dialect.note?.zh||'';line.append(tag);}
  return line;}
 function renderLocal(result,host){host.replaceChildren();const analysis=result.selection_analysis;if(analysis&&!analysis.exact&&analysis.parts?.length>1){host.append(el('h3',
  'megulit-selected-phrase',analysis.surface),el('div','megulit-muted','按句子结构分段 · 点一个词展开完整释义'));
   // Group the words into phrases (文節: content words plus the particles/auxiliaries attached to them) and label
   // each phrase with its role in the sentence, so the structure is visible at a glance.
   const posOf=part=>part.morphology?.wordClass||part.entries?.[0]?.pos?.join('、')||'',isFunc=pos=>/助詞|助動詞|接尾辞|補助記号|記号/.test(pos),isNounish=pos=>/名詞|代名詞|接頭辞|形状詞|数詞/.test(pos)&&!/动词|動詞/.test(pos);
   const chunks=[];for(const part of analysis.parts){const pos=posOf(part),last=chunks.at(-1);
    const joins=last&&(isFunc(pos)||last.prefix||(!last.hasFunc&&isNounish(pos)&&isNounish(last.lastPos)));
    if(joins){last.parts.push(part);if(isFunc(pos)&&!/記号/.test(pos))last.hasFunc=true;last.lastPos=pos;last.prefix=/接頭辞/.test(pos);}
    else chunks.push({parts:[part],hasFunc:false,lastPos:pos,prefix:/接頭辞/.test(pos)});}
   const roleOf=(chunk,index)=>{const fn=[...chunk.parts].reverse().find(p=>{const pos=posOf(p);return isFunc(pos)&&!/記号/.test(pos);}),particle=fn&&/助詞/.test(posOf(fn))?fn.surface:'';
    const map={'は':'主题','が':'主语','を':'宾语','に':'对象 / 时间','へ':'方向','で':'场所 / 手段','と':'同伴 / 引用','から':'起点 / 原因','まで':'终点','も':'也','の':'修饰','や':'列举','より':'比较','って':'引用 / 主题',
     'には':'对象（强调）','では':'范围','とは':'定义'};
    if(map[particle])return map[particle];const content=chunk.parts.find(p=>!isFunc(posOf(p))),pos=content?posOf(content):'';
    if(/动词|動詞|形容|助動詞/.test(pos)||chunk.parts.some(p=>/助動詞/.test(posOf(p)))){if(index<chunks.length-1&&content?.morphology?.linking)return /形容/.test(pos)?'修饰':'接续';
     return index===chunks.length-1||chunks.slice(index+1).every(c=>c.parts.every(p=>/記号/.test(posOf(p))))?'谓语':'修饰';}
    if(/副詞/.test(pos))return '修饰';if(/接続詞/.test(pos))return '接续';if(/感動詞/.test(pos))return '感叹';return '';};
   const row=part=>{const entry=part.entries?.[0],m=part.morphology||{},pos=posOf(part),minor=isFunc(pos),node=el('details','megulit-word-row'+(minor?' megulit-word-minor':'')),
    summary=el('summary');
    const first=String(entry?.definition_groups?.[0]?.text||entry?.definitions?.[0]||(entry?'':'未收录的表记')).split('\n')[0];
    const head=m.base||entry?.spellings?.[0]||part.surface,read=entry?.readings?.[0]||m.reading||'';summary.append(el('strong','',head),el('span','megulit-row-reading',
     read===head?'':read),el('span','megulit-row-pos',pos.replace(/詞$/,'')),el('span','megulit-row-meaning',first));
    if(m.forms?.length)summary.append(el('span','megulit-row-form',m.surface+' · '+m.forms.join(' · ')));
    node.append(summary);const detail=el('div','megulit-row-detail');node.append(detail);
    node.addEventListener('toggle',()=>{if(node.open&&!detail.childElementCount){wordHeader(part,entry,detail);if(entry)senses(entry,detail);}place();});return node;
     };
   const list=el('div','megulit-chunks');chunks.forEach((chunk,index)=>{if(chunk.parts.every(p=>/記号/.test(posOf(p))))return;const block=el('section','megulit-chunk'),
    title=el('div','megulit-chunk-title'),role=roleOf(chunk,index);
    title.append(el('span','megulit-chunk-text',chunk.parts.map(p=>p.surface).join('')));if(role)title.append(el('span','megulit-chunk-role',role));block.append(title);
    // Particles and auxiliaries are summarised by the role label; their rows appear when the phrase title is clicked.
    if(chunk.parts.some(p=>isFunc(posOf(p))&&!/記号/.test(posOf(p)))){title.classList.add('megulit-chunk-toggle');title.title='显示 / 隐藏助词与助动词';title.onclick=()=>{block.classList.toggle('megulit-chunk-open');
     place();};}
    const words=el('div','megulit-word-rows');for(const part of chunk.parts)if(!/記号/.test(posOf(part)))words.append(row(part));block.append(words);list.append(block);
     });
   host.append(list);}
  else{const entry=result.entries?.[0],sub=el('div','megulit-local-entry');wordHeader(result,entry,sub);if(entry){senses(entry,sub);spellings(result,entry,sub);}else sub.append(el('div','megulit-muted',
   '未找到完整词条；可调整选区或查看上下文解释'));host.append(sub);if((result.entries?.length||0)>1){const label=el('label','megulit-alternative',result.entries.some(e=>e.match==='reading')?'其他词条 ':'其他同形词条 '),select=el('select');
   /* #1111: other entries of the same spelling, and apart from them the words that only read the same (match 'reading', core/learning-native.cjs entries) */
   const groups=[['同形词条',result.entries.map((e,i)=>[e,i]).filter(([e])=>e.match!=='reading')],['同音词（只是读音相同）',result.entries.map((e,i)=>[e,i]).filter(([e])=>e.match==='reading')]];
   for(const [name,list] of groups){if(!list.length)continue;const group=groups[1][1].length?el('optgroup'):select;if(group!==select){group.label=name;select.append(group);}
    for(const [e,i] of list){const option=el('option','',`${e.spellings?.[0]||e.readings?.[0]} · ${e.readings?.[0]||''}`);option.value=String(i);group.append(option);}}select.onchange=()=>{
   const replacement={...result,entries:[result.entries[Number(select.value)]]};sub.replaceChildren();wordHeader(replacement,replacement.entries[0],sub);senses(replacement.entries[0],
   sub);spellings(replacement,replacement.entries[0],sub);b.decorateWordActions?.(host.closest('.megulit-selection-card'),current,replacement);place();};label.append(select);host.append(label);}}
 }
 /* #1099 the player's own dictionaries (Settings › 辞典与解释): their entries for this word under the local entry, each labelled with its dictionary */
 function userDict(result,args,host,mine){if(result?.studyLanguage)return;const request=b.v4Request;if(!request)return;const selection=[...String(args.text||'')].slice(args.start,args.end).join('').trim(),m=result?.morphology||{},
  words=[...new Set([m.base,result?.entries?.[0]?.spellings?.[0],selection].filter(Boolean))].slice(0,4);if(!words.length)return;
  request('userDict',{words},6000).then(hits=>{if(current!==mine||!card||!host.isConnected||!Array.isArray(hits)||!hits.length)return;const box=el('div','megulit-user-dict');
   for(const h of hits){const item=el('div','megulit-user-dict-entry'),head=el('div','megulit-user-dict-head');head.append(el('strong','',h.term),el('span','megulit-user-dict-reading',h.reading||''),
    el('span','megulit-user-dict-source',h.dictionary?.name||'我的辞典'));item.append(head);for(const d of (h.definitions||[]).slice(0,4))item.append(el('div','megulit-user-dict-def',d));box.append(item);}
   host.append(box);place();}).catch(()=>{});}
 async function show(args,at,result,game,line=b.studyLine){const container=at?.startContainer;
  /* no episode at the time of the press is also a result: a recycled node may have one by now */
  const mark='sentenceMark' in args?args.sentenceMark:b.cardinalPair?.selection?.(container?.nodeType===1?container:container?.parentElement,args.text);
  args={...args,sentenceMark:mark,...(line&&{studyLanguage:line.displayLanguage??line.languages[0],hookSequence:line.hookSequence,
    studyLine:{text:line.text,original:line.original,hookSequence:line.hookSequence}})};
  if(gameCard===!!game&&(!game||mark?.episode)&&current?.sentenceMark?.episode===mark?.episode&&current&&card&&current.studyLanguage===args.studyLanguage&&current.hookSequence===args.hookSequence&&current.text===args.text&&current.start===args.start&&current.end===args.end){
   anchor=at;place();return;
  }
  close(true);gameCard=!!game;
  current=args;anchor=at;anchorPoint=at?.__megulitPoint||null;b.selectionActive=true;const mine=current;card=el('section','megulit-selection-card word-image-preview-portal');{const shot=game?game.shot:b.precaptureReader?.();
  if(shot)card.__megulitShot=shot;/* game-only picture: the card is never hidden for it */}card.setAttribute('role','dialog');card.setAttribute('aria-label',
  '本地查词与选区解释');const top=el('header');dragCard(top);if(typeof ResizeObserver==='function'){const watched=card;new ResizeObserver(()=>{if(card===watched&&watched.isConnected)place();
  }).observe(watched);}top.append(el('span',''),button('×',()=>close()));const body=el('div','megulit-selection-body'),status=el('div','megulit-muted','本地查询中…'),actions=el('footer'),
  ai=el('div','megulit-ai-result');ai.hidden=true;const translated=el('div','megulit-ai-result megulit-selection-translation');translated.hidden=true;
  const weblioBox=b.studyToolLanguage?.()==null?el('div','megulit-ai-result megulit-weblio'):null;
  let looked=null;actions.append(button('上下文解释',()=>askAI('explain')),button('AI 归纳义项',()=>askAI('summary')));
  if(weblioBox){weblioBox.hidden=true;actions.append(button('Weblio',askWeblio));}
  body.append(status);
  const anchorNode=at?.startContainer,anchorEl=anchorNode?.nodeType===1?anchorNode:anchorNode?.parentElement;/* a range from setStartBefore(char) starts on the line element itself, not inside it */const pair=anchorEl?.closest?.(".megulit-island-pair");
  const origin=el('small','megulit-muted megulit-translation-origin');/* a card opened on a 对话记录 row: that row's own translation and where it came from (backlog.js keeps it with the row) */const logLine=anchorEl?.closest?.('.megulit-log-src');
  b.refreshTranslationOrigin=()=>{const data=pair?.querySelector('.megulit-cn-output')?.dataset,r=b.returnedTranslation,hit=pair?{source:data?.translationOrigin,cached:data?.translationSource==='cache',provider:data?.translationProvider}:logLine?{source:logLine.dataset.translationOrigin,cached:logLine.dataset.translationCached==='1',provider:logLine.dataset.translationProvider}:r&&r.id===b.serial&&r.target===b.translationTarget?.()&&r.line===args.text?r:null;
   const names={script:'剧本',official:'官方译文',api:'API',unknown:'未知',patch:'补丁',machine:'机器翻译',mt:'机器翻译',local:'本地模型',filled:'补译'};
   origin.textContent='本句译文来源 · '+(hit?.cached?'缓存 · ':'')+(names[hit?.source]||'未知')+(hit?.provider?' · '+hit.provider:'');};
  b.refreshTranslationOrigin();card.append(top,actions,ai,translated,body,origin);if(weblioBox)translated.after(weblioBox);document.body.append(card);document.body.classList.add('megulit-selection-open');send({type:'galLookup',open:true});place();
  // The native grip and the visible header share the same box throughout the entrance.
  if(!['glass','both'].includes(document.documentElement.dataset.megulitCardSurface)&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
   try{for(const part of card.children)part.animate([{opacity:0},{opacity:1}],{duration:110,easing:'ease-out'});}catch{}}
  /* Context explanations have their own source (user, 2026-11-09): always the user's own AI API, never the word-lookup
     source; without a key the card says so and how to add one (DeepSeek recommended). */
  const keyHint=()=>{ai.hidden=false;ai.replaceChildren(el('strong','','上下文解释需要你自己的 AI API Key'),keyGuide(),button('打开设置',()=>{b.openSettings();document.querySelector('[data-menu-key=learn]')?.click();
   setTimeout(()=>{const d=document.querySelector('.megulit-learning-models');if(d){d.open=true;d.scrollIntoView({block:'start'});}},120);}));place();};
  /* This language's dictionary was never downloaded: say so in place of 未找到完整词条, with the button and the progress. The
     same card shows the word as soon as the dictionary is there. */
  function offerDictionary(found){
   const offer=window.__megulitStudyDictionary;if(!offer||!b.v4Request)return;
   const none=body.querySelector('.megulit-local-entry>.megulit-muted'),alive=()=>current===mine&&card&&body.isConnected;
   offer.mount(none?.parentElement||body,{language:String(found.studyLanguage).split('-')[0],locale:window.__megulitI18n?.get?.()||'zh',
    request:(op,language)=>b.v4Request('studyDict',{op,studyLanguage:language},15000),
    onState:d=>{none?.style.setProperty('display',d.state==='unavailable'?'block':'none','important');if(alive())place();},
    onReady:async()=>{if(!alive())return;try{const next=await b.localLookup('lookup_exact',args);if(!alive())return;looked=next;renderLocal(next,body);b.decorateWordActions?.(card,args,next,{drag});userDict(next,args,body,mine);place();}catch(error){if(alive()){status.textContent=error.message;body.append(status);place();}}}});
  }
  async function askAI(mode){if(!card||current!==mine)return;ai.hidden=false;ai.textContent=mode==='summary'?'AI 正在归纳词典义项…':mode==='gloss'?say('AI 正在给出释义…','Asking the AI…','AI に問い合わせ中…'):'AI 正在结合台词解释…';place();try{const value=await explain(mine,
   mode);if(current!==mine||!card)return;card.__megulitAi=(value.kind==='summary'||value.kind==='explain'||value.kind==='context')&&value.text?{kind:value.kind,
   text:String(value.text).slice(0,2000)}:card.__megulitAi;ai.replaceChildren(el('strong','',value.kind==='moji'?'MOJi 辞書':value.kind==='translation'?'选区翻译':value.kind==='summary'?'AI 归纳（可对照上方词典原义项）':value.kind==='gloss'?say('AI 释义','AI gloss','AI による語釈'):'AI 上下文解释'),
   el('div','',value.text));}catch(e){if(current===mine&&card){if(e.message==='CONTEXT_KEY_REQUIRED'||e.message==='LOOKUP_MODEL_REQUIRED'){keyHint();return;}ai.textContent=e.message;
   }}place();}
  /* #1110 Weblio 国語辞典 / 日中中日辞典 for the word (its dictionary form when the local lookup found one), fetched on demand by the
     Weblio button, or right away when Weblio is the chosen lookup source (Settings › 辞典与解释 › 点读解释来源) */
  async function askWeblio(){if(!weblioBox||b.studyToolLanguage?.()!=null||!card||current!==mine||!b.v4Request)return;const selection=[...String(mine.text||'')].slice(mine.start,mine.end).join('').trim(),
   word=looked?.morphology?.base||looked?.entries?.[0]?.spellings?.[0]||selection;if(!word)return;weblioBox.hidden=false;weblioBox.replaceChildren(el('strong','','Weblio 辞書'),el('div','megulit-muted','正在查询 Weblio…'));place();
   let value;try{value=await b.v4Request('weblio',{word},20000);}catch(e){value={rows:[],error:e.message||'Weblio 查询失败'};}if(current!==mine||!card)return;
   const rows=Array.isArray(value?.rows)?value.rows.slice(0,5):[];weblioBox.replaceChildren(el('strong','','Weblio 辞書 · '+word));
   if(!rows.length)weblioBox.append(el('div','megulit-muted',value?.error||'Weblio 里没有找到「'+word+'」'));
   for(const r of rows){const item=el('div','megulit-user-dict-entry'),head=el('div','megulit-user-dict-head');head.append(el('strong','',r.spelling),el('span','megulit-user-dict-reading',r.reading||''),
    el('span','megulit-user-dict-source',r.dictionary||'Weblio'));item.append(head,el('div','megulit-user-dict-def',String(r.definition||'').slice(0,700)));weblioBox.append(item);}place();}
  /* drag: a drag selection (no point-lookup result handed in) */const drag=!result;
  if(drag&&[...String(args.text||'')].slice(args.start,args.end).join('').trim()){const label='选区翻译';/* RRFZ #1175: marked as laid out, so polish.js never splits a phrase like 「注意：…」 into AI explanation rows */const line=(cls,text)=>{const n=el('div',cls,text);n.dataset.mgLines='1';return n;};translated.hidden=false;translated.replaceChildren(el('strong','',label),line('megulit-muted','翻译中…'));
   translateSelection(mine).then(value=>{if(current!==mine||!card)return;const text=String(value?.text||'').trim();
    if(text){
     const header=el('strong','',value.provider?label+' · '+value.provider:label);
     translated.replaceChildren(header,line('',text));
     if(value.fallback){
      const from=value.fallback.from, auth=value.fallback.reason==='auth';
      translated.append(line('megulit-muted',auth
       ?say(from+' 认证失败，已回退到 '+value.provider,from+' authentication failed. Fell back to '+value.provider,from+' の認証に失敗したため '+value.provider+' を使用')
       :say(from+' 未能提供译文，已回退到 '+value.provider,from+' unavailable. Fell back to '+value.provider,from+' を利用できないため '+value.provider+' を使用')));
     }
    }else translated.hidden=true;place();},
    e=>{if(current!==mine||!card)return;translated.replaceChildren(el('strong','',label),line('megulit-muted',e.message||'选区翻译失败'));place();});}
  try{result=result||await b.localLookup('lookup_exact',args);if(current!==mine||!card)return;
   looked=result;renderLocal(result,body);/* nothing found even colloquially: an AI gloss on request (the player's own AI key, the context-explanation source) */
   if(result?.dictionaryMissing)offerDictionary(result);
   if(!result?.entries?.length&&!drag)body.append(button(say('AI 释义','AI gloss','AI による語釈'),()=>askAI('gloss')));b.decorateWordActions?.(card,args,result,{drag});userDict(result,args,body,mine);if(b.options?.()?.lookupProvider==='weblio')askWeblio();place();}catch(e){if(current===mine&&card){status.textContent=e.message;
    /* the built-in reading parts can fail (offline, Sudachi download): the player's own dictionaries and Weblio still answer for the selection */
    userDict(null,args,body,mine);if(b.options?.()?.lookupProvider==='weblio')askWeblio();place();}}
 }
 /* ② capture compositor: MeguLit draws the line itself and reports a click on one of its glyphs (screen px, char index
    in the drawn line); the same word card opens there, anchored on the click. */
 b.compositorLookup=m=>{const text=String(m?.text||''),position=Number(m?.index);if(!text||!Number.isInteger(position)||position<0)return;
  const dpr=devicePixelRatio||1,x=Number(m.x)/dpr-screenX,y=Number(m.y)/dpr-screenY;
  const rect={left:x-10,right:x+10,top:y-14,bottom:y+14,width:20,height:28,__megulitPoint:{x,y}};
  const sentenceMark=b.cardinalPair?.currentSelection?.(text);
  return lookupPoint({text,position,sentenceMark,rect,game:gameLookup(text,sentenceMark),study:b.studyLine});};
 /* 2026-12-04 (owner: 「文库和漫画还有日报的点读…功能和外观和 alt+t 的点读框完全一样」) a word of a text another page draws (a book,
    a comic page, the daily paper; web/lookup-host.js): the same lookup and the same card, anchored on the rectangles that page
    gives (this window's px). Resolves to the looked-up range so the page can mark the word; null when a later lookup took over. */
 b.lookupAt=async({text,position,rects,point,keep})=>{text=String(text||'');if(!text||!Number.isInteger(position)||position<0)return null;const ticket=++pointSerial,
  result=await b.localLookup('lookup_at_position',{text,position});if(!result||ticket!==pointSerial)return null;/* rects may wait for the range that was found */const list=(typeof rects==='function'?rects(result.start,result.end):rects||[]).filter(r=>r&&(r.width||r.height)),
  at={getClientRects:()=>list,getBoundingClientRect:()=>list[0]};if(point)at.__megulitPoint=point;at.__megulitKeep=keepOf(keep);show({text,start:result.start,end:result.end},at,result);return {start:result.start,end:result.end};};
 /* a dragged phrase of such a text: the card with 选区翻译 and the phrase analysis, as after a drag on a game line */
 b.lookupRange=({text,start,end,rects,point,keep})=>{text=String(text||'');if(!text||!(end>start))return;pointSerial++;const list=(rects||[]).filter(r=>r&&(r.width||r.height)),
  at={getClientRects:()=>list,getBoundingClientRect:()=>list[0]};if(point)at.__megulitPoint=point;at.__megulitKeep=keepOf(keep);show({text,start,end},at);};
 // The media request snapshots the game's current line only. A different bound
 // episode (even with identical text) cannot use that handle.
 function gameLookup(text,mark){
  if(!b.isGalBound?.())return null;
  const active=b.cardinalPair?.currentSelection?.(text);
  if(mark?.episode!==active?.episode)return {shot:null};
  return {shot:b.precaptureReader?.()};
 }
 function pointAt(token){
  const {chars,text}=paragraphText(token),index=chars.indexOf(token);
  if(index<0)return null;
  const position=chars.slice(0,index).reduce((n,t)=>n+[...t.textContent].length,0);
  const sentenceMark=b.cardinalPair?.selection?.(token,text);
  return {token,text,position,sentenceMark,rect:token.getBoundingClientRect(),game:gameLookup(text,sentenceMark),study:b.studyLine};
 }
 function pointAnchor({token,text,sentenceMark,rect,game},result){
  if(!token)return rect;
  const live=token.isConnected&&paragraphText(token);
  if(!live||live.text!==text||!live.chars.includes(token)||
     b.cardinalPair?.selection?.(token,text)?.episode!==sentenceMark?.episode)return game?rect:null;
  const range=document.createRange();let n=0,first=null,last=null;
  for(const c of live.chars){const len=[...c.textContent].length;
   if(n+len>result.start&&n<result.end){first=first||c;last=c;}n+=len;}
  if(first){range.setStartBefore(first);range.setEndAfter(last);}else range.selectNode(token);
  return range;
 }
 async function lookupPoint(point){
  if(!point)return;
  const {text,position,sentenceMark,game,study}=point,ticket=++pointSerial;
  gameTicket=game?ticket:0;
  try{
   const result=await b.localLookup('lookup_at_position',{text,position});
   if(!result||ticket!==pointSerial)return;
   const at=pointAnchor(point,result);
   if(at)show({text,sentenceMark,start:result.start,end:result.end},at,result,game,study);
  }catch(e){if(ticket===pointSerial)b.learningStatus?.({learningMessage:e.message||'本地点词失败'});}
  finally{if(gameTicket===ticket)gameTicket=0;}
 }
 const showPoint=token=>lookupPoint(pointAt(token));
 for(const type of ['mouseover','mousemove'])document.addEventListener(type,e=>{if(card&&e.target.closest?.('.sentence-text'))e.stopImmediatePropagation();},true);
 /* E427 The styled dropdown list (.mg-select-pop) sits on <body>, outside the card: picking another homograph there must not count as a click outside, which closed the card before the switch ran. */
 /* 2026-12-05 the 新手引导 dims the screen with its own blockers (.mg-tour): the word under a blocker was still found by geometry and looked up, so a click on the dimmed line opened the card behind the tour. */
 const inOwn=node=>node?.closest?.('.megulit-selection-card,.megulit-cn-dialog,.megulit-learning-panel,.mg-select-pop,.mg-tour');
 // E213: resolve the clicked character from geometry, not the event target. Ruby, padding or a drawing layer above the
 // line made the target the first token ("(" at the line start). Line breaks are covered by per-line client rects.
 const LOOKUP_TEXT='.sentence-text,.megulit-log-src',SURFACES='.megulit-backlog';
 function tokenAt(e){const x=e.clientX,y=e.clientY;/* an earlier line of the page is its own block of characters */{const line=e.target?.closest?.('.megulit-page-lines>div');if(line){let best=null,dist=Infinity;for(const t of line.querySelectorAll('.megulit-page-char'))for(const r of t.getClientRects()){if(!r.width||!r.height)continue;const dx=x<r.left?r.left-x:x>r.right?x-r.right:0,dy=y<r.top?r.top-y:y>r.bottom?y-r.bottom:0,d=dx*dx+dy*dy*4;if(d<dist){dist=d;best=t;}}if(best&&dist<=576)return best;}}/* 12-19 店主：对话记录里点选拖选都失效，点到的是记录下面那句台词。记录的字不在 .sentence-text 里，这里只认 .sentence-text，于是往下层找到了底下的台词（底下没有就什么都不查）。指针在记录面板上时只查记录自己的字，绝不穿到下面的层 */let root=e.target?.closest?.(LOOKUP_TEXT);if(!root&&e.target?.closest?.(SURFACES))return null;if(!root)for(const n of document.elementsFromPoint(x,y)){if(n.closest?.(SURFACES))return null;root=n.closest?.('.sentence-text');
  if(root)break;}if(!root)for(const n of document.querySelectorAll('.sentence-text')){const r=n.getBoundingClientRect();if(r.width&&r.height&&x>=r.left-4&&x<=r.right+4&&y>=r.top-4&&y<=r.bottom+4){
  root=n;break;}}if(!root)return null;
  let best=null,dist=Infinity;for(const t of root.querySelectorAll('.char-token:not(.megulit-typewriter-pending)')){for(const r of t.getClientRects()){if(!r.width||!r.height)continue;
   const dx=x<r.left?r.left-x:x>r.right?x-r.right:0,dy=y<r.top?r.top-y:y>r.bottom?y-r.bottom:0,d=dx*dx+dy*dy*4;if(d<dist){dist=d;best=t;}}if(dist===0)break;}
  return dist<=576?best:null;}
 function pointerTrace(kind,e,token){try{const chars=token?paragraphText(token).chars:[],t=e.target;window.__megulitTranslateRequest?.(JSON.stringify({type:'pointerDiagnostic',
  kind,clientX:Math.round(e.clientX),clientY:Math.round(e.clientY),screenX:e.screenX,screenY:e.screenY,dpr:devicePixelRatio,detail:e.detail,target:String(t?.className?.baseVal??t?.className??t?.tagName??''),
  targetText:String(t?.textContent||'').slice(0,6),direct:String(t?.closest?.('.char-token')?.textContent||''),token:token?.textContent||'',index:token?chars.indexOf(token):-1,
  focused:document.hasFocus(),win:[window.screenX,window.screenY,innerWidth,innerHeight],sentences:[...document.querySelectorAll('.sentence-text')].slice(0,3).map(n=>{
  const r=n.getBoundingClientRect(),c=getComputedStyle(n);return [Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height),c.visibility,c.opacity,
  c.display,String(n.textContent||'').slice(0,8)];}),under:document.elementsFromPoint(e.clientX,e.clientY).slice(0,4).map(n=>String(n.className?.baseVal??n.className??n.tagName).slice(0,
  40))}));}catch{}}
 /* a line that is really a choice, with 点选项的字 on (interaction.js pickedLine): the press goes to the game and Windows delivers it here
    as well (native/ReaderPointerGate.cs), so its words look nothing up */
 const picked=n=>{const c=document.body.classList;return !c.contains('megulit-choice-look')&&!!n?.closest?.(c.contains('megulit-line-choice')?'.sentence-window,.megulit-art-item[data-choice]':'.megulit-art-item[data-choice]');};
 function lookupTarget(e){
  if(picked(e.target))return null;
  if(inOwn(e.target)||e.target?.closest?.('button,a,input,select,textarea,.megulit-art-item:not([data-choice]),.megulit-choice,.megulit-place-name,.megulit-place-choice,.megulit-place-backlog'))return null;/* a drawn name looks itself up (text-place.js extraLookup) */
  const token=tokenAt(e);
  return !token||picked(token)/* between two options the page itself is under the pointer, and the nearest word is an option's */||token.closest('.megulit-art-row')?null:token;
 }
 document.addEventListener('pointerdown',e=>{
  if(inOwn(e.target))return;
  if(e.button===0){cancelPress();handledPress=false;}
  const token=lookupTarget(e);if(card&&!token)close();pointerTrace('down',e,token);
  if(!token||e.button!==0)return;
  const point=b.isGalBound?.()?pointAt(token):null;
  if(point&&gameTicket){pointSerial++;gameTicket=0;}
  down={x:e.clientX,y:e.clientY,token,point,id:e.pointerId};clearTimeout(hold);
  if(e.pointerType==='touch')hold=setTimeout(()=>{
   handledPress=true;down=null;
   const selection=selected();selection?show(selection.args,selection.anchor):lookupPoint(point||pointAt(token));
  },480);
 },true);
 /* E422 (user, WoH, screen recording: dragging over the text, the red highlight jumped to 「魔法」, 「見たコト」, 「とは違」 in
    other lines and off the page, now and then). The browser's own drag selection ran alongside this one: on a page every
    sentence is its own positioned box, and once the pointer left the sentence the drag began in, the native selection
    kept growing in DOM order through the other boxes. The native selection never starts on a line; this drag owns it. */
 /* 12-19 对话记录同理：原生选区和这里的拖选一起跑，移动第二下就变成原生拖放（dragstart → pointercancel），拖选整个失效 */
 document.addEventListener('selectstart',e=>{if(e.target?.closest?.(LOOKUP_TEXT)||e.target?.parentElement?.closest?.(LOOKUP_TEXT))e.preventDefault();},
  true);
 /* 这次按下归这里的拖选管：指针扫过自己刚设的选区时浏览器会当成拖动选中的文字，开始原生拖放并取消指针，拖选停在第一下 */
 document.addEventListener('dragstart',e=>{if(down)e.preventDefault();},true);
 document.addEventListener('pointermove',e=>{
  if(!down||!(e.buttons&1)||Math.hypot(e.clientX-down.x,e.clientY-down.y)<=6)return;
  clearTimeout(hold);
  if(!down.token.isConnected)return;
  const end=e.target.closest?.('.char-token:not(.megulit-typewriter-pending)')||tokenAt(e);
  const {root,chars,text}=paragraphText(down.token);
  if(down.point&&(text!==down.point.text||b.cardinalPair?.selection?.(down.token,text)?.episode!==down.point.sentenceMark?.episode))return;
  /* E422: outside the sentence the drag began in, keep the last range (never a range through other lines) */
  if(!root||!end||!root.contains(end)){if(down.drag?.anchor){const s=getSelection();if(s&&(s.rangeCount!==1||s.getRangeAt(0).toString()!==down.drag.anchor.toString())){
   s.removeAllRanges();s.addRange(down.drag.anchor);}}return;}
  if(down.drag?.end===end)return;
  const a=chars.indexOf(down.token),to=chars.indexOf(end);
  if(a<0||to<0)return;
  const first=Math.min(a,to),last=Math.max(a,to),range=document.createRange();
  range.setStartBefore(chars[first]);range.setEndAfter(chars[last]);
  const start=chars.slice(0,first).reduce((n,t)=>n+[...t.textContent].length,0);
  down.drag={end,args:{text,start,end:start+[...range.toString()].length},anchor:range};
  const selection=getSelection();selection?.removeAllRanges();selection?.addRange(range);
 },true);
 // A release is followed by compatibility mouseup/click. Consume only this gesture,
 // even when the selected line has vanished and the browser will not send a click.
 const finish=e=>{
  if(e.button!==0||handledPress||(down&&e.type==='pointerup'&&down.id!==e.pointerId))return;
  clearTimeout(hold);
  const press=down;down=null;
  if(press?.drag){
   e.stopImmediatePropagation();handledPress=true;
   const {args,anchor}=press.drag;
   if(press.point)args.sentenceMark=press.point.sentenceMark;
   show(args,anchor,null,press.point?.game);return;
  }
  if(press?.point){
   handledPress=true;
   if(Math.hypot(e.clientX-press.x,e.clientY-press.y)<=6){
    pointerTrace('click',e,press.token);lookupPoint(press.point);
   }
   return;
  }
  if(inOwn(e.target))return;
  if(e.detail>=2&&e.target?.closest?.('.sentence-text')){
   const token=tokenAt(e);try{getSelection()?.removeAllRanges();}catch{}
   if(token){e.stopImmediatePropagation();handledPress=true;pointerTrace('double',e,token);showPoint(token);}
   return;
  }
  const selection=selected();
  if(selection){e.stopImmediatePropagation();handledPress=true;show(selection.args,selection.anchor);}
 };
 document.addEventListener('pointerup',finish,true);document.addEventListener('mouseup',finish,true);
 function cancelPress(){
  if(!down)return;
  clearTimeout(hold);if(down.drag)getSelection()?.removeAllRanges();down=null;handledPress=true;
 }
 document.addEventListener('pointercancel',e=>{if(down?.id===e.pointerId)cancelPress();},true);
 addEventListener('blur',cancelPress);
 document.addEventListener('click',e=>{
  if(handledPress&&e.button===0&&!inOwn(e.target)&&e.detail>0){handledPress=false;e.preventDefault();e.stopImmediatePropagation();return;}
  const token=lookupTarget(e);if(!token)return;e.preventDefault();e.stopImmediatePropagation();
  pointerTrace('click',e,token);showPoint(token);
 },true);
 document.addEventListener('contextmenu',e=>{if(!e.target.closest?.('.sentence-text'))return;e.preventDefault();e.stopImmediatePropagation();const selection=selected(),
  token=tokenAt(e);if(selection)show(selection.args,selection.anchor);else if(token)showPoint(token);},true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&(card||gameTicket||down)){e.stopPropagation();close();}},true);
 addEventListener('resize',place);
 const source=b.onSourceText,status=b.galStatus;
 let owner;
 /* 2027-01-01 (うたわれるもの 散りゆく者への子守唄（传颂之物 致逝者的摇篮曲）): Enter went on with the card open, and the card stood over the next sentence.
    The player's own press (gamePress) and a new sentence after it close the card. A sentence that comes by itself (auto mode) leaves it, for it is being
    read; so does a card at work: an Anki card on its way, a list or a field of it in use */
 let heard=null,wentOn=false;
 const atWork=()=>!!card&&(!!card.querySelector('.megulit-anki-button[data-state=busy]')||card.contains(document.activeElement)&&document.activeElement.matches('input,select,textarea')||!!document.querySelector('.mg-select-pop'));
 function newSentence(m){
  const text=m.hookSource.replace(/\s+/g,''),sequence=m.hookSequence,was=heard;if(!text)return;heard={text,sequence};
  if(!was||was.text===text&&was.sequence===sequence)return;
  /* the same sentence, longer or told again whole */
  if(was.text!==text&&(text.startsWith(was.text)||was.text.startsWith(text)))return;
  if(wentOn&&gameCard&&card&&!atWork())close();wentOn=false;
 }
 b.onSourceText=text=>{if(current&&!gameCard&&!gameTicket&&text.trim()!==current.text.trim())close();source?.(text);};
 b.galStatus=m=>{
  if(m.type==='gamePress')wentOn=!!card;else if(typeof m.hookSource==='string')newSentence(m);
  const next=m.type==='bound'&&m.gameProcessId?[m.gameProcessId,m.gameStarted,m.gameHwnd].join(':'):null;
  const reset=m.bound===false||m.type==='gameClosed'||m.gameAttached===false||m.hookActive===false||
   m.hookRecovering===true||(next&&owner&&next!==owner);
  if(reset){
   if(gameCard||gameTicket)close();else cancelPress();
   owner=null;
  }else if(m.dialogVisible===false&&!gameCard&&!gameTicket&&!down?.point)close();
  if(next)owner=next;
  status?.(m);
 };
 b.openLocalSelection=(args,at)=>show(args,at||{left:innerWidth/2,top:innerHeight/2,bottom:innerHeight/2});b.closeLocalSelection=close;

 // How to get a key, shown in the card and in the settings panel (user, 2026-11-09): why an AI is needed, that any cost
 // goes to the AI company and not to MeguLit, a free route, and the DeepSeek steps.
 function keyGuide(){const box=el('div','megulit-key-guide');
  const p=(text,cls='')=>el('p',cls,text);
  box.append(p('上下文解释要让 AI 读懂整句台词再解释这个词在这里的意思，不用 AI 做不到，所以需要你自己的 AI 服务 API Key。'),
   p('如果产生费用，钱是付给 AI 服务商的，MeguLit 本身完全免费，不收任何钱。','megulit-key-free'),
   p('免费方案：智谱开放平台（open.bigmodel.cn）注册后有免费的 Flash 模型，在「上下文解释来源」选「GLM / 智谱」，模型填免费的 Flash 型号，再粘贴 Key。'),
   p('推荐 DeepSeek（性价比很高，充几块钱能用很久），获取方法：'));
  const ol=el('ol');for(const step of ['打开 platform.deepseek.com，用手机号注册并登录','在「充值」里充一点钱（几块钱就够用很久）','左侧「API Keys」→「创建 API Key」，复制生成的 sk- 开头的那串字','Alt+T → 学习 →「上下文解释与义项归纳」，来源选 DeepSeek，把 Key 粘贴进去，点「保存学习模型」'])ol.append(el('li',
   '',step));
  box.append(ol);return box;}
 let modelFormSerial=0;
 function modelPanel(panel){if(panel.querySelector('.megulit-learning-models'))return;const details=el('details','megulit-learning-models'),summary=el('summary','',
  '上下文解释与义项归纳（自备 AI 的 API Key）'),choose=el('select'),label=el('label','','上下文解释来源');for(const [value,text]of [["deepseek","DeepSeek（推荐，性价比很高）"],["follow","跟随台词翻译引擎"],
  ["gemini","Gemini"],["gpt","OpenAI / 兼容接口"],["qwen","Qwen / 通义千问"],["kimi","Kimi / 月之暗面"],["glm","GLM / 智谱"]]){const o=el('option','',text);o.value=value;choose.append(o);
  }label.append(choose);details.append(summary,label);const options=b.options(),profiles=JSON.parse(JSON.stringify(options.lookupProfiles||{})),fields={};choose.value=options.contextProvider||'deepseek';
  // Each provider has its own key. Sharing the translation form makes Chromium
  // retain the whole dialog in a multiple-password-form console diagnostic.
  const dialog=panel.closest?.('.megulit-cn-dialog'),owners=dialog&&el('div');
  if(owners){owners.hidden=true;dialog.append(owners);}
  for(const [name,title,base,model]of [["deepseek","DeepSeek","https://api.deepseek.com","deepseek-flash"],["gemini","Gemini","https://generativelanguage.googleapis.com/v1beta/openai",
   ""],["gpt","OpenAI / 兼容接口","https://api.openai.com/v1","gpt-4.1-mini"],["qwen","Qwen / 通义千问","https://dashscope.aliyuncs.com/compatible-mode/v1","qwen-plus"],
   ["kimi","Kimi / 月之暗面","https://api.moonshot.ai/v1","kimi-k2.6"],["glm","GLM / 智谱","https://open.bigmodel.cn/api/paas/v4","glm-4.7"]]){const group=el('section',
   'megulit-lookup-profile'),header=el('strong','',title);group.dataset.provider=name;group.append(header);const baseInput=el('input');baseInput.value=profiles[name]?.baseUrl||base;
   baseInput.type='url';baseInput.readOnly=['deepseek','gemini'].includes(name);const modelInput=el('input');modelInput.value=profiles[name]?.model??model;modelInput.placeholder='模型名（按服务商提供的名称填写）';
   const key=el('input');key.type='password';key.autocomplete='off';key.spellcheck=false;key.placeholder='API Key，由 Windows 加密保存';
   if(owners){
    const owner=el('form');owner.id='megulit-lookup-key-'+(++modelFormSerial);owner.autocomplete='off';
    owner.addEventListener('submit',e=>e.preventDefault());
    owners.append(owner);key.setAttribute('form',owner.id);
   }
   for(const [caption,input]of [['接口地址',
   baseInput],['模型',modelInput],['API Key',key]]){const l=el('label','',caption);l.append(input);group.append(l);}fields[name]={baseInput,modelInput,key};details.append(group);
   }
  const switchProvider=()=>{for(const group of details.querySelectorAll('.megulit-lookup-profile')){group.hidden=group.dataset.provider!==choose.value;group.style.display=group.hidden?'none':'';
   }window.__megulitHitRegionsRefresh?.(true);};choose.addEventListener('change',switchProvider);switchProvider();
  const state=el('div','megulit-muted'),model={details,state,fields};
  modelPanels.add(model);
  dialog?.addEventListener('close',()=>modelPanels.delete(model),{once:true});
  details.append(button('保存学习模型',()=>{const lookupProfiles={},keys={};for(const [name,
   f]of Object.entries(fields)){lookupProfiles[name]={baseUrl:f.baseInput.value,model:f.modelInput.value};if(f.key.value.trim())keys[name]=f.key.value.trim();}const lookupProvider=b.options().lookupProvider;
   b.updateLearningSettings({contextProvider:choose.value,lookupProfiles});state.textContent='正在保存…';send({type:'lookupConfigure',settings:{lookupProvider,contextProvider:choose.value,contextProviderPicked:true,
   lookupProfiles},keys});}),state,keyGuide(),el('small','megulit-muted','点词释义（点读解释来源）是另一个设置，不受这里影响；本地查词、读音和变形分析始终离线可用，API 只在你点击「上下文解释」「归纳义项」时调用。'));details.addEventListener('change',
   e=>e.stopPropagation());panel.append(details);
 }
 const style=el('style');style.textContent=`
 .megulit-selection-card{opacity:1!important;transform:none!important;animation:none!important;position:fixed!important;z-index:26000!important;pointer-events:auto!important;box-sizing:border-box!important;max-width:calc(100vw - 24px)!important;max-height:calc(100vh - 24px)!important;overflow:auto!important;padding:0!important;border:1px solid var(--theme-border,#444)!important;border-radius:14px!important;background:var(--theme-surface,#202024)!important;color:var(--theme-text,#eee)!important;box-shadow:0 12px 40px #0005!important;font:14px/1.7 'Microsoft YaHei',Meiryo,sans-serif!important;letter-spacing:normal!important;text-shadow:none!important;-webkit-text-stroke:0!important;-webkit-app-region:no-drag}
 .megulit-lookup-drag-surface{position:fixed;inset:0;z-index:25999;background:rgba(0,0,0,.004);pointer-events:auto;cursor:grabbing}
 @layer megulit-lookup-drag{.megulit-selection-card[data-lookup-drag],.megulit-selection-card[data-lookup-drag] *{cursor:grabbing!important}}
 .megulit-selection-card *{box-sizing:border-box;font-family:'Microsoft YaHei',Meiryo,sans-serif;letter-spacing:normal;text-shadow:none;-webkit-text-stroke:0}.megulit-selection-card header{display:flex;justify-content:space-between;align-items:center;padding:10px 18px;border-bottom:1px solid var(--theme-border,#444);font-size:11px;color:var(--theme-textSecondary,#aaa)}.megulit-selection-card button{font:inherit;font-size:12px;color:var(--theme-text,#eee);background:transparent;border:1px solid var(--theme-border,#444);border-radius:7px;padding:5px 10px;cursor:pointer}.megulit-selection-card header button{border:0;font-size:20px;padding:0 3px;line-height:1.2}
 .megulit-selection-body{padding:16px 18px}.megulit-word-heading{display:grid;grid-template-columns:minmax(50px,auto) minmax(0,1fr) auto;align-items:start;gap:12px}.megulit-word-heading strong{font-size:22px;line-height:1.4;color:var(--megulit-picture-accent,var(--theme-primary,#e0495a))}.megulit-word-form{font-size:11px;color:var(--megulit-picture-muted,var(--theme-textSecondary,#aaa))}.megulit-word-form b{font-weight:500;display:block}.megulit-word-form small{display:block;line-height:1.6;font-size:11px}.megulit-word-pos{max-width:130px;font-size:11px;line-height:1.6;color:var(--theme-textSecondary,#aaa)}.megulit-word-pos.has-facts{display:grid;justify-items:end;gap:5px;text-align:right}.megulit-word-facts{display:flex;gap:4px;justify-content:flex-end}.megulit-word-facts>span{font-size:10.5px;line-height:1;padding:3px 6px;border:1px solid color-mix(in srgb,currentColor 35%,transparent);border-radius:4px;white-space:nowrap;font-variant-numeric:tabular-nums}.megulit-word-jlpt{color:var(--megulit-picture-accent,var(--theme-primary,#e0495a));font-weight:700}.megulit-word-reading{font-size:15px;color:var(--theme-textSecondary,#aaa);margin:5px 0 12px}.megulit-word-reading small{display:inline-block;font-size:11px;margin-left:12px}
 .megulit-sense{display:grid;grid-template-columns:20px minmax(0,1fr);gap:8px;padding:6px 0;line-height:1.8}.megulit-sense-number{font-size:10px;color:var(--megulit-picture-accent,var(--theme-primary,#e0495a));padding-top:3px}.megulit-senses details{margin-top:6px}.megulit-senses summary{font-size:12px;color:var(--theme-textSecondary,#aaa);cursor:pointer;padding:5px 0}.megulit-muted{font-size:12px;color:var(--theme-textSecondary,#aaa);line-height:1.7}.megulit-word-part{border-top:1px solid var(--theme-border,#444);padding-top:14px;margin-top:14px}.megulit-word-part .megulit-word-heading strong{font-size:18px}.megulit-selected-phrase{font-size:16px;line-height:1.55;margin:0 0 2px;font-weight:600}.megulit-selection-card footer{display:flex;gap:8px;flex-wrap:wrap;padding:12px 18px;border-top:1px solid var(--theme-border,#444)}/* 2026-12-06 (owner: 选中一句话的时候也是 太长了): one boxed card per phrase made a six-phrase line about 600 px tall. Each phrase is now one
    table row: phrase and role in a fixed left column, its words one line each on the right, a hairline between phrases. */
 .megulit-chunks{display:flex;flex-direction:column;gap:0;margin-top:8px;border-top:1px solid color-mix(in srgb,var(--theme-border,#444) 55%,transparent)}.megulit-chunk:not(.megulit-chunk-open) .megulit-word-minor{display:none}.megulit-chunk-toggle{cursor:pointer}.megulit-chunk-toggle .megulit-chunk-text::after{content:' ＋';font-size:10px;font-weight:400;color:var(--theme-textSecondary,#aaa)}.megulit-chunk-open .megulit-chunk-toggle .megulit-chunk-text::after{content:' −'}.megulit-chunk{display:grid;grid-template-columns:6.4em minmax(0,1fr);column-gap:8px;align-items:start;padding:4px 0;border-bottom:1px solid color-mix(in srgb,var(--theme-border,#444) 55%,transparent)}.megulit-chunk-title{display:flex;flex-direction:column;align-items:flex-start;min-width:0;padding:3px 0 2px}.megulit-chunk-text{font-size:14px;font-weight:700;line-height:1.35;overflow-wrap:anywhere}.megulit-chunk-role{font-size:11px;font-weight:600;white-space:nowrap;line-height:1.4;color:var(--megulit-picture-accent,var(--theme-primary,#e0495a))}.megulit-word-rows{display:flex;flex-direction:column}.megulit-chunk .megulit-word-row:last-child{border-bottom:0}.megulit-selection-card>footer{border-top:0!important;border-bottom:1px solid var(--theme-border,#444)}.megulit-selection-card>footer+.megulit-ai-result{margin-top:12px}.megulit-word-row{border-bottom:0}.megulit-word-row>summary{list-style:none;display:grid;grid-template-columns:auto auto auto minmax(0,1fr);align-items:baseline;column-gap:6px;padding:3px 4px;border-radius:6px;cursor:pointer}.megulit-word-row>summary::-webkit-details-marker{display:none}.megulit-word-row>summary:hover{background:color-mix(in srgb,var(--theme-text,#eee) 4%,transparent)}.megulit-word-row>summary strong{font-size:14px;color:var(--megulit-picture-accent,var(--theme-primary,#e0495a))}.megulit-row-reading{font-size:12px;color:var(--theme-textSecondary,#aaa)}.megulit-row-pos{font-size:10.5px;padding:0 6px;border-radius:5px;background:color-mix(in srgb,var(--theme-text,#eee) 8%,transparent);color:var(--megulit-picture-muted,var(--theme-textSecondary,#aaa));white-space:nowrap}.megulit-row-meaning{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.megulit-row-form{grid-column:2/-1;font-size:11px;color:var(--theme-textSecondary,#aaa)}.megulit-word-minor>summary strong{font-size:13px;color:var(--theme-textSecondary,#aaa)}.megulit-word-minor .megulit-row-meaning{color:var(--theme-textSecondary,#aaa);font-size:12px}.megulit-word-row[open]>summary .megulit-row-meaning{white-space:normal}.megulit-row-detail{padding:2px 4px 8px}.megulit-row-detail .megulit-word-heading strong{font-size:16px}.megulit-ai-result{margin:0 18px 16px;border-left:2px solid var(--theme-primary,#e0495a);padding-left:12px;font-size:13px;white-space:pre-wrap}.megulit-ai-result strong{display:block;font-size:11px;color:var(--megulit-picture-accent,var(--theme-primary,#e0495a));margin-bottom:6px}.megulit-selection-open .lookup-tooltip{display:none!important}.megulit-alternative,.megulit-spellings{display:block;font-size:11px;color:var(--theme-textSecondary,#aaa);margin-top:12px}.megulit-alternative select,.megulit-spellings select{font:inherit;max-width:100%;background:var(--theme-background,#111);color:var(--theme-text,#eee);border:1px solid var(--theme-border,#444);border-radius:6px;padding:4px}
 .megulit-user-dict{border-top:1px solid var(--theme-border,#444);margin-top:12px;padding-top:10px;display:grid;gap:10px}.megulit-user-dict-head{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}.megulit-user-dict-head strong{font-size:16px;color:var(--megulit-picture-accent,var(--theme-primary,#e0495a))}.megulit-user-dict-reading{font-size:12px;color:var(--theme-textSecondary,#aaa)}.megulit-user-dict-source{margin-left:auto;font-size:10.5px;line-height:1.5;padding:1px 7px;border:1px solid var(--theme-border,#444);border-radius:999px;color:var(--theme-textSecondary,#aaa)}.megulit-user-dict-def{font-size:13px;line-height:1.75;white-space:pre-line}.megulit-weblio .megulit-user-dict-entry{margin-top:8px}
 .megulit-key-guide{margin:8px 0 10px;font-size:12px;line-height:1.7;color:var(--theme-textSecondary,#bbb)}.megulit-key-guide p{margin:0 0 6px}.megulit-key-guide .megulit-key-free{color:var(--theme-text,#eee);font-weight:600}.megulit-key-guide ol{margin:4px 0 0;padding-left:20px}.megulit-key-guide li{margin:2px 0}
 .megulit-learning-models{border-top:1px solid var(--theme-border,#444);padding-top:16px;margin-top:18px}.megulit-learning-models summary{cursor:pointer}.megulit-learning-models>details{padding:10px 0;border-bottom:1px solid var(--theme-border,#444)}.megulit-learning-models input,.megulit-learning-models select{display:block;width:100%;box-sizing:border-box;background:var(--theme-background,#111);color:var(--theme-text,#eee);border:1px solid var(--theme-border,#444);border-radius:7px;padding:8px;margin-top:5px;font:inherit}.megulit-learning-models input[readonly]{opacity:.7}
 `;(document.head||document.documentElement).append(style);const mount=()=>{for(const panel of document.querySelectorAll('.megulit-learning-panel'))modelPanel(panel);
  };new MutationObserver(mount).observe(document.documentElement,{childList:true,subtree:true});mount();
})();
