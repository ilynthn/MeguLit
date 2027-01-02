// SPDX-License-Identifier: GPL-3.0-or-later
// Reports which parts of the translation overlay must receive clicks (and paint): the Windows region of the overlay
// window is built from these rectangles. Menus use their untransformed box so open/close/drag animations are never
// clipped; while a menu is dragged or resized, or while a mode transition plays, the whole surface is reported.
(function installInteractionRegions(){
 'use strict';if(!document.documentElement){document.addEventListener('DOMContentLoaded',installInteractionRegions,{once:true});return;}if(window.__megulitHitRegions)return;window.__megulitHitRegions=true;
 // Wait for native size acknowledgement AND the matching WebView viewport before painting a panel.
 window.__megulitWaitForSurface=(node,ready,maxWait=700)=>{
  if(!document.body.classList.contains('megulit-ui-translation')){requestAnimationFrame(ready);return;}
  let ack=null,finished=false,frame=0;
  const valid=()=>node.isConnected&&!node.hasAttribute('data-leaving');
  const cleanup=()=>{finished=true;clearInterval(timer);cancelAnimationFrame(frame);removeEventListener('megulit-region-applied',receive);};
  const check=()=>{if(finished)return;if(!valid()){cleanup();return;}
   if(!ack||frame)return;const scale=devicePixelRatio||1;if(Math.abs(innerWidth*scale-ack.surfaceWidth)>2||Math.abs(innerHeight*scale-ack.surfaceHeight)>2)return;
   const w=innerWidth,h=innerHeight;frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(()=>{frame=0;if(!finished&&valid()&&w===innerWidth&&h===innerHeight){cleanup();ready();}});});
  };
  const receive=e=>{ack=e.detail;check();};addEventListener('megulit-region-applied',receive);
  // Never wait forever: if the size acknowledgement does not arrive or never matches (DPI rounding, bridge restart),
  // the panel is shown after 700 ms anyway, as the former fixed fallback did.
  const started=Date.now(),timer=setInterval(()=>{check();if(finished)return;if(Date.now()-started>=maxWait){cleanup();if(valid())ready();return;}window.__megulitHitRegionsRefresh?.(true);},Math.min(150,Math.max(30,Math.floor(maxWait/2))));
  window.__megulitHitRegionsRefresh?.(true);
 };
 let queued=false,last='';const watched=new WeakSet(),resize=new ResizeObserver(schedule);
 const NODES='.sentence-text:not(.megulit-art-row) .char-token,.megulit-place-backlog span,.megulit-page-lines>div,.megulit-inline-wait,.megulit-cn-output,.megulit-translation-char,.megulit-learning-notice,.megulit-hook-notice,.megulit-shared-notice,.megulit-chinese-notice,.megulit-first-run,.lookup-tooltip,.megulit-selection-card,.megulit-cn-dialog[open],.megulit-cn-dialog[data-leaving],.megulit-backlog[data-open],.megulit-backlog[data-leaving],.megulit-box-deco,.megulit-subtitle-drag-guide,.sentence-placeholder,.mg-select-pop,.megulit-qq-pop,.megulit-color-panel,.mg-cap-hit,.megulit-hook-permission-notice,.mg-tip,.megulit-bind-hint,.mg-tour,body.megulit-ui-translation:not(.megulit-gal-bound) .sentence-window';/* 2026-12-19 the Alt+M hint (gal.js bindHotkeyResult) paints only inside the window region too: without it here the hint was cut to the sliver another region happened to cover */ /* 2026-11-13 the choice overlay (E407.2) paints only inside the window region: without its boxes here it was drawn but never seen */
 // The lookup card and its dropdowns need the native pointer gate even when the game polls mouse buttons.
 const MENUS='.megulit-cn-dialog,.megulit-backlog,.mg-select-pop,.megulit-qq-pop,.megulit-color-panel,.megulit-subtitle-drag-guide,.megulit-selection-card';
 /* 2026-12-06 (owner: a translation that does not fit scrolls under its Japanese, every engine): whatever translation box scrolls
    right now (the reader's own box, an anchored row, a page row) owns the wheel over its whole painted box, gaps between the
    characters included (they let pointer events through), so the wheel never reaches the game */
 /* 2026-12-23: a translation set in columns (.megulit-vertical-row) scrolls sideways; it owns the wheel in the same way */
 const sideways=(n,s=getComputedStyle(n))=>n.matches('.megulit-vertical-row')&&(s.overflowX==='auto'||s.overflowX==='scroll')&&n.scrollWidth>n.clientWidth+1;
 const scrolling=n=>{const s=getComputedStyle(n);return ((s.overflowY==='auto'||s.overflowY==='scroll')&&n.scrollHeight>n.clientHeight+1||sideways(n,s))&&s.visibility==='visible';};
 /* 2026-12-15 (#2349 review): an OCR notice page scrolls as a whole window (game-fit.js fitNotice) and owns the wheel the same way */
 const scrollingTranslations=()=>[...document.querySelectorAll('.sentence-window .megulit-cn-output,.sentence-window .megulit-cn-row,.sentence-window.megulit-ocr-notice,.megulit-art-cn[data-scroll]')].filter(scrolling);
 function movedTranslationScroll(x,y) {
  for(const n of scrollingTranslations()){const r=n.getBoundingClientRect();if(x>=r.left&&x<r.right&&y>=r.top&&y<r.bottom)return n;}
  return null;
 }
 /* the scrolling translation box a text node sits in (its hit regions are cut to what shows) */
 function scrollContainerOf(node){
  const n=node?.closest('.megulit-cn-output,.megulit-cn-row,.megulit-ocr-notice');
  for(let box=n;box;box=box.parentElement?.closest('.megulit-cn-row,.megulit-ocr-notice'))if(scrolling(box))return box;
  return null;
 }
 // The bottom edge of a notice moves through two paragraphs with different pitches.
 function scrollNotice(box,steps){
  const top=box.scrollTop,max=box.scrollHeight-box.clientHeight,bottom=box.getBoundingClientRect().bottom;
  const stops=[0];
  for(const n of box.querySelectorAll('.sentence-text,.megulit-cn-output:not([hidden])')){
   const r=n.getBoundingClientRect(),pitch=parseFloat(getComputedStyle(n).lineHeight);
   if(!(pitch>0))continue;
   const start=r.top+top-bottom,count=Math.round(r.height/pitch);
   for(let i=1;i<=count;i++){
    const y=start+i*pitch;
    if(y>stops.at(-1)+1&&y<max-pitch/2)stops.push(y);
   }
  }
  stops.push(max);
  const index=stops.findIndex(y=>y>=top-1);
  box.scrollTop=stops[Math.max(0,Math.min(stops.length-1,index+steps))];
 }
 // Only an additional upward notch at the top belongs to the log.
 document.addEventListener('wheel',e=>{
  if(e.ctrlKey||!e.deltaY||document.querySelector('.megulit-backlog[data-open]'))return;
  const columns=e.target?.closest?.('.megulit-vertical-row[data-vscroll]');
  if(columns){const pitch=parseFloat(getComputedStyle(columns.querySelector('.megulit-cn-output')||columns).lineHeight),at=Math.round(-columns.scrollLeft/pitch);
   if(!(pitch>0)||!scrolling(columns)||e.deltaY<0&&at<=0)return;
   const count=e.deltaMode===2?Math.floor(columns.clientWidth/pitch):Math.round(Math.abs(e.deltaY)/(e.deltaMode===1?3:120));
   e.preventDefault();e.stopImmediatePropagation();columns.scrollLeft=-(at+Math.sign(e.deltaY)*Math.max(1,count))*pitch;return;}
  const box=e.target?.closest?.('[data-scroll]');
  if(!box?.matches('.megulit-cn-output,.megulit-cn-row,.megulit-ocr-notice,.megulit-art-cn')||!scrolling(box)||e.deltaY<0&&box.scrollTop<=0)return;
  const output=box.querySelector('.megulit-cn-output')||box;
  const pitch=parseFloat(getComputedStyle(output).lineHeight);
  if(!(pitch>0))return;
  e.preventDefault();e.stopImmediatePropagation();
  const count=e.deltaMode===2?Math.floor(box.clientHeight/pitch):Math.round(Math.abs(e.deltaY)/(e.deltaMode===1?3:120));
  const steps=Math.sign(e.deltaY)*Math.max(1,count);
  if(box.matches('.megulit-ocr-notice'))scrollNotice(box,steps);
  else box.scrollTop=(Math.round(box.scrollTop/pitch)+steps)*pitch;
 },{capture:true,passive:false});
 /* 2026-11-26 (QQ #1130, p0: the wheel over the lookup popup advanced the game; wheel up over the line no longer opened the log):
    every lookup popup (the card and the word tooltip) owns the wheel over its box; over the line the log decides (backlog.js) */
 /* 2026-12-04 (owner: 「log、Alt+T 菜单、点读框这些地方，鼠标放上去了就不要影响游戏了」): the capsule is a MeguLit panel as well */
 const CAPSULE='.mg-cap,.mg-cap-hit';
 // Some visible reader surfaces deliberately let DOM pointer events through. Their painted box still owns the wheel.
 const WHEEL_BOXES='.megulit-selection-card,.lookup-tooltip,.mg-tip,.megulit-learning-notice,.megulit-hook-notice,.megulit-chinese-notice,.megulit-shared-notice,.megulit-hook-permission-notice';
 function wheelOwner(x,y) {
  const at=document.elementFromPoint(x,y);
  if(at?.closest(MENUS+','+CAPSULE+',.megulit-first-run,.mg-tour'))return {panel:true,panelUp:false};
  for(const node of document.querySelectorAll(WHEEL_BOXES)){
   const box=node.getBoundingClientRect();
   if(x<box.left||x>=box.right||y<box.top||y>=box.bottom)continue;
   const style=getComputedStyle(node);
   if(style.visibility==='visible'&&style.display!=='none'&&style.opacity!=='0')return {panel:true,panelUp:false};
  }
  /* cover mode: the wheel over the frame (the box, or its lines on a page of full-screen text) stays MeguLit's, as over the line */
  if((window.__megulitChinese?.coverFrameShapes?.()?.wheel||[]).some(r=>x>=r.left&&x<r.right&&y>=r.top&&y<r.bottom))return {panel:true,panelUp:false};
  const scroll=movedTranslationScroll(x,y),log=window.__megulitChinese?.backlogWheelTarget?.(at)||'';
  const panel=!!scroll||log==='all';
  return {panel,panelUp:!panel&&log==='up'};
 }
 window.__megulitResolveWheel=(id,x,y)=>{const owner=wheelOwner(x,y);window.__megulitTranslateRequest(JSON.stringify({type:'galWheelDecision',id,panel:owner.panel,panelUp:owner.panelUp}));};
 /* 2026-12-04 (QQ, v1.4.29, ひぐらしのなく頃に奉: scrolling a long Weblio entry in the lookup card also advanced the game). The
    bridge swallows the real wheel and asks above whose it was, but Unity reads the wheel from Raw Input, which Windows still gives
    the foreground game after the mouse hook swallowed it. So the answer is told ahead of the wheel, for the place the pointer rests
    on (1: every wheel is MeguLit's, 2: only an upward one, 0: the game's), and the game side drops it there
    (services/reader.cjs galWheelHold, native/unitytext/WheelHold.cs). */
 let pointerAt=null,wheelHeld=0;
 function wheelHoldMode(at) {
  const owner=at?wheelOwner(at.x,at.y):null;
  return owner?.panel?1:owner?.panelUp?2:0;
 }
 function wheelHold(){const mode=wheelHoldMode(pointerAt);if(mode===wheelHeld)return;wheelHeld=mode;try{window.__megulitTranslateRequest(JSON.stringify({type:'galWheelHold',mode}));}catch{}}
 for(const type of ['pointermove','pointerdown','pointerup'])document.addEventListener(type,e=>{pointerAt={x:e.clientX,y:e.clientY};wheelHold();},true);
 /* the pointer left the reader window (onto the game, or off it) */
 document.addEventListener('pointerout',e=>{if(!e.relatedTarget){pointerAt=null;wheelHold();}},true);
 /* 2026-11-26 (オルフレール, Ctrl fast-forward: one hooked line of 3996 characters, 8000 char tokens on the page; Cardinal r1/r2: the
    reader stopped answering for good after 89 s). Every mutation ran a report in a microtask and a report reads every token's style and
    boxes (110 ms for 8000 tokens): a typing line mutates every frame, so the page did nothing else. A report that took long holds the
    next one back by three times its cost (at most a quarter of the time goes to regions, whatever the page holds); a page of normal size
    (a report under 12 ms) reports at once as before. */
 let nextReport=0,reportTimer=0,reportFrame=0;const clock=()=>typeof performance==='object'&&performance?performance.now():Date.now();
 function cancelScheduled(){if(reportTimer)clearTimeout(reportTimer);if(reportFrame)cancelAnimationFrame(reportFrame);reportTimer=reportFrame=0;}
 let reportedBound=document.body?.classList.contains('megulit-gal-bound'),bindingLayout=null;
 function finishBindingLayout(){
  if(!bindingLayout)return;
  bindingLayout.disconnect();bindingLayout=null;
  runReport();
 }
 function runReport(){
  cancelScheduled();if(!queued)return;
  const bound=document.body?.classList.contains('megulit-gal-bound'),firstBind=bound&&!reportedBound;
  reportedBound=bound;
  // Binding installs the game fonts and makes several surfaces visible together.
  // Read the finished layout before its first paint. A throttled WebView may not deliver a frame.
  if(firstBind&&!document.hidden){
   bindingLayout=new ResizeObserver(finishBindingLayout);
   bindingLayout.observe(document.documentElement);
   reportTimer=setTimeout(finishBindingLayout,32);
   return;
  }
  const t=clock();report();/* a panel that opened or closed under a resting pointer */wheelHold();
  const now=clock(),cost=now-t;nextReport=cost>12?now+cost*3:0;
 }
 function schedule(){
  if(reportFrame){cancelScheduled();queued=false;}
  if(queued)return;queued=true;
  const wait=nextReport-clock();
  if(wait>0)reportTimer=setTimeout(runReport,wait);
  else queueMicrotask(runReport);
 }
 /* 2026-12-14 (owner: dragging an Alt+T slider was very slow): one step of a slider changes the page several times (its fill, the
    bubble, the panel variables on <html>, the preview cards), each in its own task, and every one ran a whole report at once. While a
    slider in a MeguLit panel is held the pointer stays on that panel, so its changes share the next frame like the form's own; the
    release reports at once */
 let sliderHeld=false;
 document.addEventListener('pointerdown',e=>{if(e.target?.type==='range'&&e.target.closest(MENUS))sliderHeld=true;},true);
 for(const type of ['pointerup','pointercancel'])document.addEventListener(type,()=>{if(!sliderHeld)return;sliderHeld=false;schedule();},true);
 /* 2027-01-02 (cloud traces, 4 of 10 sentences: the page was busy from the line's arrival to its first letter, and each of the four or five messages
    of one frame was followed by a whole report): the characters of a line, and the colours and sizes it sets on <html>, change several times before
    they are painted. The first change of a frame is reported at once as before, the others of that frame together, just before it is painted.
    Not while a mouse button is down: what is dragged reaches the native pointer gate at every step */
 let lineReported=false,held=false;
 document.addEventListener('pointerdown',()=>{held=true;},true);
 for(const type of ['pointerup','pointercancel'])document.addEventListener(type,()=>{held=false;},true);
 const ofLine=({target})=>target===document.documentElement||!!(target.nodeType===3?target.parentElement:target)?.closest?.('.sentence-window');
 function onMutations(records){
  // Only changes inside the open form can share its next frame. Window, drag
  // and overlay changes need to reach the native pointer gate immediately.
  const menuOnly=sliderHeld&&!document.hidden||records?.length&&!document.hidden&&records.every(({target})=>
   (target.nodeType===3?target.parentElement:target)?.closest?.('.megulit-cn-dialog[open] > form'));
  if(!menuOnly){
   if(held||document.hidden||!records?.length||!records.every(ofLine)){schedule();return;}
   if(!lineReported){
    lineReported=true;const next=()=>{clearTimeout(late);lineReported=false;},late=setTimeout(next,32);requestAnimationFrame(next);
    schedule();return;
   }
  }
  if(queued)return;
  if(nextReport>clock()){schedule();return;}
  queued=true;reportFrame=requestAnimationFrame(runReport);
  reportTimer=setTimeout(runReport,32); // a WebView can stop producing frames
 }
 /* 2026-11-19 (1.4.17 candidate, user: 「打字机效果…像运行了两遍…像被啃了一块走又恢复」, every game): a character the typewriter has
    just let in starts its 70 ms fade at opacity 0. Counted as invisible, it and its neighbour dropped out of the window region
    for one report; the bridge applies regions a few frames late, so the hole showed on letters already painted and swept
    along behind the typing. A glyph in a typing line or in a running fade is painted: it keeps its region. */
 function fadingIn(node){if(node.closest('[data-megulit-typing="true"]'))return true;try{return node.getAnimations().some(a=>a.playState==='running');}catch{return false;}}
 // WebView2 only redraws damaged parts of its surface; a part that was outside the old region can still hold stale
 // (black) pixels when the region grows, which showed as black blocks for the first frame of a menu or the backlog.
 // Damage the whole viewport for two frames before the native side applies the new region.
 let damage=null,damageFrames=0;
 function repaint(){if(!document.body)return;if(!damage){damage=document.createElement('div');damage.setAttribute('aria-hidden','true');damage.setAttribute('data-megulit-repaint','');damage.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:2147483647;background:rgba(0,0,0,.004);contain:strict';}
  if(!damage.isConnected)document.body.append(damage);const serial=++damageFrames;damage.style.opacity=damage.style.opacity==='1'?'.99':'1';
  requestAnimationFrame(()=>requestAnimationFrame(()=>{if(serial===damageFrames)damage.remove();}));}
 /* A reply belongs to the report that the window actually applied. The mode cover can hide a
    target for several reports after binding. Only continuously covering reports can be coalesced:
    a gap invalidates even an in-flight reply for the earlier position. */
 let regionSeq=0;
 const regionWaiters=new Set();
 // On a display-mode switch a settled engine page is not typed again. WebView2 may
 // have painted it through the previous window clip. Damage it once after the new
 // text region takes effect, ignoring replies for intermediate positions.
 const resizedPage={first:0,done:repaint};
 addEventListener('resize',()=>{
  if(window.__megulitRegion.supported()&&window.__megulitChinese?.textPlaceEngineRowsActive?.()){
   resizedPage.first=0;
   regionWaiters.add(resizedPage);
  }else regionWaiters.delete(resizedPage);
 });
 function coveredBy(regions,rect,scale){
  const x=Math.max(0,rect.x),y=Math.max(0,rect.y);
  const right=Math.min(innerWidth,rect.x+(rect.width??rect.w)),bottom=Math.min(innerHeight,rect.y+(rect.height??rect.h));
  return right>x&&bottom>y&&regions.some(r=>r.x<=x*scale&&r.y<=y*scale&&r.x+r.width>=right*scale&&r.y+r.height>=bottom*scale);
 }
 function sendRegions(message){
  trackTextRegions(message.regions);
  // Number only reports that will be sent, after geometry deduplication. All waiters covered
  // by this report share one native reply, even if other surfaces are still hidden.
  for(const wait of regionWaiters){
   if(wait===resizedPage){wait.first=0;if(!textRegions.size)continue;}
   if(wait.rect&&!coveredBy(message.regions,wait.rect,message.dpr)){wait.first=0;continue;}
   if(!message.seq){regionSeq=regionSeq?regionSeq+1:Date.now()*100;message.seq=regionSeq;}
   if(!wait.first)wait.first=message.seq;
  }
  sentRegions=message;
  try{window.__megulitTranslateRequest(JSON.stringify(message));}catch{}
 }
 /* 2026-12-18 (performance session: one lost regionShown held a typing line at opacity 0 for good; a visibilitychange and a resize
    to the same size did not help). A report is the only way a waiter gets its reply, and a report of the same geometry is never sent
    again: a reply lost on the way, or a report that never reached the bridge, left the waiter with nothing to wait for. Every report
    the page makes while a waiter has no reply yet asks again, under a new number (the bridge answers each number it applies, and
    the same number again too); a report the service call failed for is asked again at once. The text still shows only on a reply. */
 let sentRegions=null,retryFrames=1,retryFrame=0;
 const unconfirmed=()=>{for(const wait of regionWaiters)if(wait.first)return true;return false;};
 // A waiter keeps the first number that covered it: the reply to any report since then covers it too (#2549 review: renumbering
 // it on every report of a page that changes faster than the bridge answers turned every reply into an old one). sendRegions
 // drops that number only when a report no longer covers the waiter, and the failure below when that very report failed.
 function askAgain(){
  if(!sentRegions)return;const message={...sentRegions};delete message.seq;
  sendRegions(message);
 }
 // bootstrap.js: the service call for a report failed. Its waiters wait again; the next frame sends the regions again, then every
 // 2nd, 4th ... 64th frame while calls keep failing (a reply is the proof it got through), so a stopped service is not hammered.
 // Only that frame sends: the failure writes the reader status, and a report in the same turn would fail and write it again.
 addEventListener('megulit-request-failed',e=>{
  const failed=e.detail?.message;if(failed?.type!=='galHitRegions')return;
  for(const wait of regionWaiters)if(wait.first&&failed.seq&&wait.first===failed.seq)wait.first=0;
  if(retryFrame)return;
  let frames=retryFrames;retryFrames=Math.min(64,retryFrames*2);
  const step=()=>{if(--frames>0){retryFrame=requestAnimationFrame(step);return;}retryFrame=0;window.__megulitHitRegionsRefresh(true);};
  retryFrame=requestAnimationFrame(step);
 });
 addEventListener('megulit-region-shown',e=>{
  const seq=e.detail?.seq;
  if(!Number.isSafeInteger(seq)||seq>regionSeq)return;
  retryFrames=1;
  for(const wait of regionWaiters)if(wait.first&&wait.first<=seq){regionWaiters.delete(wait);wait.done();}
 });
 window.__megulitRegion={
  paintable,
  /* room for a sentence that is about to be drawn in rect (viewport CSS pixels): true when the window is open there; otherwise it is asked for, and
     done is called once it is */
  open(rect,done){
   if(!window.__megulitRegion.supported()||!roomsKept||!document.body?.classList.contains('megulit-gal-bound'))return true;
   const scale=Number(devicePixelRatio)||1,has=()=>[...textRegions.values()].some(p=>p.shown?coveredBy([p],rect,scale):p.had?.length&&coveredBy(p.had,rect,scale));
   if(rect.x+rect.w<=0||rect.y+rect.h<=0||rect.x>=innerWidth||rect.y>=innerHeight||has())return true;if(!done)return false;/* asked already */
   coming={x:Math.floor(Math.max(0,rect.x)*scale),y:Math.floor(Math.max(0,rect.y)*scale),right:Math.ceil(Math.min(innerWidth,rect.x+rect.w)*scale),bottom:Math.ceil(Math.min(innerHeight,rect.y+rect.h)*scale)};
   window.__megulitRegion.after(()=>{for(const p of textRegions.values())if(!p.shown&&coveredBy([p],rect,scale))p.shown=true;done();},rect);
   return false;
  },
  /* the game shows its own text again (Alt+H, a menu, the placement off): no room is kept over it */
  keepRooms:on=>{if(on===roomsKept)return;roomsKept=on;if(!on)stood=[];window.__megulitHitRegionsRefresh?.(true);},
  supported:()=>window.__megulitChinese?.regionAck===true,
  // rect is a viewport CSS rectangle (DOMRect or {x,y,w,h}). Without one, wait for the next report.
  after(done,rect){
   const wait={done,rect,first:0};regionWaiters.add(wait);
   window.__megulitHitRegionsRefresh(true);
   return ()=>regionWaiters.delete(wait);
  }
 };
 // force: send even if nothing changed (the native side dropped its regions, e.g. after binding a game).
 window.__megulitHitRegionsRefresh=force=>{
  if(force===true){last='';nextReport=0;if(!bindingLayout&&(reportTimer||reportFrame)){cancelScheduled();queued=false;}}
  schedule();
 };
 function menuBox(node){
  // offsetLeft/Top of a fixed element are viewport coordinates and ignore CSS transforms.
  if(node.offsetParent===null&&getComputedStyle(node).position==='fixed')return {left:node.offsetLeft,top:node.offsetTop,right:node.offsetLeft+node.offsetWidth,bottom:node.offsetTop+node.offsetHeight,width:node.offsetWidth,height:node.offsetHeight};
  return node.getBoundingClientRect();
 }
 // Range rectangles preserve every wrapped fragment of old page lines and plain error/status text.
 // Pending typewriter spans keep their layout but contribute no painted region until they become visible.
 function textBoxes(node,contents){
  if(!contents)return node.getClientRects();
  const range=document.createRange();range.selectNodeContents(node);return range.getClientRects();
 }
 function compact(rects){while(rects.length>256){let best=-1,cost=Infinity;for(let i=0;i<rects.length-1;i++){const a=rects[i],b=rects[i+1];if(a.menu||b.menu||!a.pass!==!b.pass)continue;const c=Math.max(a.x+a.width,b.x+b.width)-Math.min(a.x,b.x)+Math.max(a.y+a.height,b.y+b.height)-Math.min(a.y,b.y);if(c<cost){cost=c;best=i;}}if(best<0)break;const a=rects[best],b=rects[best+1],x=Math.min(a.x,b.x),y=Math.min(a.y,b.y);rects.splice(best,2,{x,y,width:Math.max(a.x+a.width,b.x+b.width)-x,height:Math.max(a.y+a.height,b.y+b.height)-y,menu:false,...(a.pass?{pass:true,toGame:true,line:true}:{})});}return rects;}
 function lookupGripBox(scale){
  const grip=window.__megulitChinese?.lookupGrip?.();
  if(!grip||getComputedStyle(grip.head).visibility!=='visible')return null;
  if(!watched.has(grip.head)){resize.observe(grip.head);watched.add(grip.head);}
  const card=grip.head.parentElement.getBoundingClientRect();
  const clipped=node=>{
   const r=node.getBoundingClientRect(),left=Math.max(0,card.left,r.left),top=Math.max(0,card.top,r.top);
   const right=Math.min(innerWidth,card.right,r.right),bottom=Math.min(innerHeight,card.bottom,r.bottom);
   if(right<=left||bottom<=top)return null;
   const x=Math.floor(left*scale),y=Math.floor(top*scale);
   return {x,y,width:Math.ceil(right*scale)-x,height:Math.ceil(bottom*scale)-y};
  };
  const area=clipped(grip.head);
  return area&&{area,controls:[...grip.controls].map(clipped).filter(Boolean)};
 }
 // While the menu is dragged it moves by transform every frame; recomputing the window region per frame queues
 // SetWindowRgn calls the native side cannot keep up with (the panel is clipped mid-drag and keeps "moving" after
 // release). Hold one whole-layer region for the drag; release recomputes it from the real content.
 // The same holds for an edge/corner resize (2026-11-15, user video: blank areas, clipped footer, flicker, jumps).
 /* 2026-11-21 (owner, STEINS;GATE: earlier lines of the page let clicks through): at most every 2 s, when the regions change, how many visible Japanese characters on the page lie outside them and in which elements (reader-host.log layoutDiagnostic kind=hitRegions) */
 let missSent=0;function missDiag(regions){const now=Date.now();if(now-missSent<2000)return;missSent=now;const scale=Number(devicePixelRatio)||1,inside=(x,y)=>regions.some(r=>x*scale>=r.x&&x*scale<r.x+r.width&&y*scale>=r.y&&y*scale<r.y+r.height);let chars=0,missed=0;const where={},rows=new Set();for(const t of document.querySelectorAll('.sentence-window .char-token,.sentence-window .megulit-page-char,.megulit-page-lines>div')){if(t.matches('.megulit-page-lines>div')&&t.querySelector('.megulit-page-char'))continue;const st=getComputedStyle(t);if(st.display==='none'||st.visibility==='hidden'||Number(st.opacity)===0)continue;for(const r of t.getClientRects()){if(!r.width||!r.height||!/[\u3040-\u30ff\u4e00-\u9fff]/.test(t.textContent||''))continue;chars++;rows.add(Math.round(r.top/8));if(!inside(r.left+r.width/2,r.top+r.height/2)){missed++;const k=(t.parentElement?.className||t.className||'?').toString().slice(0,40);where[k]=(where[k]||0)+1;}}}if(!chars)return;try{window.__megulitTranslateRequest(JSON.stringify({type:'layoutDiagnostic',kind:'hitRegions',regions:regions.length,japaneseChars:chars,japaneseRows:rows.size,outside:missed,outsideIn:Object.entries(where).map(([k,v])=>k+':'+v).join(' ').slice(0,200)}));}catch{}}
 // The Windows region clips painting as well as clicks: include the furigana (a ::before above each token, outside its box) and the text outline.
 /* 2026-12-24 (an AliceSoft game: a click right over a row without readings did nothing). Only a word that has a reading owns the place of
    the reading; over any other character that place is empty room (room), kept so that a reading which comes later is painted whole. */
 function paintedBox(node,style,r,isMenu){
  const pad=isMenu?0:6,box=(left,top,right,bottom)=>({x:Math.max(0,left),y:Math.max(0,top),right:Math.min(innerWidth,right),bottom:Math.min(innerHeight,bottom)});
  const own=box(r.left-pad,r.top-pad,r.right+pad,r.bottom+pad),sentence=node.closest('.sentence-text');
  if(!sentence?.classList.contains('megulit-furigana'))return own;
  const font=parseFloat(style.fontSize)||16,scale=parseFloat(getComputedStyle(sentence).getPropertyValue('--megulit-ruby-scale'))||.55;
  const base=node.closest('.megulit-ruby-base'),read=base?base.hasAttribute('data-megulit-reading'):!node.matches('.char-token')&&!!node.querySelector('[data-megulit-reading]');
  /* columns (text-place.js megulit-vertical): the readings stand right of the words, not above them */
  if(sentence.classList.contains('megulit-vertical')){const all=box(r.left-pad,r.top-pad,r.right+Math.max(pad,font*scale*1.3+4),r.bottom+pad);return read?all:{...own,room:all};}
  const root=getComputedStyle(document.documentElement),offY=parseFloat(root.getPropertyValue('--megulit-ruby-offset-y'))||0,offX=parseFloat(root.getPropertyValue('--megulit-ruby-offset-x'))||0;
  let side=Math.max(6,Math.abs(offX)+font*.6);
  if(read&&base){
   // A reading wider than its word reaches over the characters beside it.
   const value=name=>parseFloat(base.style.getPropertyValue(name)),wide=base.getBoundingClientRect().width,zoom=wide/(base.offsetWidth||wide)||1,size=value('--megulit-ruby-actual-size')||font*scale,fit=value('--megulit-cell-ruby-scale');
   const chars=[...base.getAttribute('data-megulit-reading')].length,width=chars*size*(1+Math.max(0,value('--megulit-ruby-letter-spacing')||0))*(fit>=0?fit:1)*zoom;
   side=Math.max(6,(width-r.width)/2+4+Math.abs(offX)+Math.abs(value('--megulit-ruby-row-x')||0));
  }
  const all=box(r.left-side,r.top-font*(scale*1.3+.2)-Math.max(0,-offY)-4,r.right+side,r.bottom+6+Math.max(0,offY));
  return read?all:{...own,room:all};
 }
 // WebView2 can keep a clipped glyph even after the Windows region grows. Share the
 // capsule's regionShown reply, once per merged text rectangle, across all its glyphs.
 // Replacing a rectangle also cancels its wait, so a late reply cannot unlock a new line.
 let textRegions=new Map();
 function trackTextRegions(regions){
  const previous=textRegions;textRegions=new Map();
  if(window.__megulitRegion.supported()){
   /* room (empty) the window already has: text that comes to it is painted whole at once. A larger one keeps what the smaller had */
   const had=[...previous.values()].filter(p=>p.empty).flatMap(p=>p.shown?[p]:p.had||[]);
   for(const r of regions)if((!r.pass||r.empty||r.line)&&!r.menu){
    const key=(r.empty?'room:':'')+[r.x,r.y,r.width,r.height].join(','),p=previous.get(key)||{...r};
    if(r.empty&&!p.shown&&!p.had)p.had=had.filter(h=>h.x>=r.x&&h.y>=r.y&&h.x+h.width<=r.x+r.width&&h.y+h.height<=r.y+r.height);
    textRegions.set(key,p);
   }
  }
  for(const [key,p] of previous)if(p.cancel&&!textRegions.has(key))p.cancel();
 }
 function paintable(node){
  if(!window.__megulitRegion.supported()||!node?.isConnected||!document.body?.classList.contains('megulit-gal-bound'))return true;
  const scale=Number(devicePixelRatio)||1,style=getComputedStyle(node),clip=scrollContainerOf(node)?.getBoundingClientRect();
  for(const r of node.getClientRects()){
   if(!r.width||!r.height)continue;
   let {x,y,right,bottom}=paintedBox(node,style,r,false);
   if(clip){x=Math.max(x,clip.left);y=Math.max(y,clip.top);right=Math.min(right,clip.right);bottom=Math.min(bottom,clip.bottom);}
   if(right<=x||bottom<=y)continue;
   const rect={x,y,width:right-x,height:bottom-y};
   const find=()=>{let first;for(const p of textRegions.values())if(coveredBy([p],rect,scale)){if(p.shown||p.had?.length&&coveredBy(p.had,rect,scale))return {shown:true};first??=p;}return first;};
   let region=find();
   // Layout may have changed since the last report. Hidden and offscreen text
   // deliberately excluded by report() must never block the rest of the line.
   if(!region){queued=true;runReport();region=find();if(!region){if(bindingLayout)return false;continue;}}
   if(region.shown)continue;
   // Arm all rows in the same turn, so even an instant page needs a single
   // round trip. Query inside the outer pixels to avoid DPR round-off at edges.
   if(!region.cancel)for(const p of textRegions.values())if(!p.cancel&&!p.shown){
    const bounds={x:(p.x+.25)/scale,y:(p.y+.25)/scale,w:(p.width-.5)/scale,h:(p.height-.5)/scale};
    p.cancel=window.__megulitRegion.after(()=>{p.shown=true;p.cancel=null;},bounds);
   }
   return false;
  }
  return true;
 }
 // The boxes of the characters of a row, as one box.
 function inRows(boxes){
  const rows=[];
  for(const r of boxes.sort((a,b)=>a.y-b.y||a.x-b.x)){const p=rows.at(-1);if(p&&Math.abs(p.y-r.y)<=2&&Math.abs(p.height-r.height)<=2&&r.x<=p.x+p.width+2&&r.x+r.width>=p.x-2){const left=Math.min(p.x,r.x),top=Math.min(p.y,r.y);p.width=Math.max(p.x+p.width,r.x+r.width)-left;p.height=Math.max(p.y+p.height,r.y+r.height)-top;p.x=left;p.y=top;}else rows.push({...r});}
  return rows;
 }
 // A region less the game's buttons: what is left of it, and in onKeys the parts that lie on one.
 function besideKeys(region,keys,onKeys){
  let left=[region];
  for(const k of keys)left=left.flatMap(r=>{
   const right=r.x+r.width,bottom=r.y+r.height,x=Math.max(r.x,k.x),y=Math.max(r.y,k.y),x2=Math.min(right,k.right),y2=Math.min(bottom,k.bottom);
   if(x2<=x||y2<=y)return [r];
   onKeys.push({x,y,width:x2-x,height:y2-y,menu:false,pass:true,toGame:true});
   return [[r.x,r.y,right,y],[r.x,y,x,y2],[x2,y,right,y2],[r.x,y2,right,bottom]].filter(([l,t,r,b])=>r>l&&b>t).map(([l,t,r,b])=>({x:l,y:t,width:r-l,height:b-t,menu:false}));
  });
  return left;
 }
 /* 2026-12-25 (the maintainer's video: "every advance blinks, in very many games"). The window is painted only inside its shape, and a new
    shape reaches it a frame or two after the page asked. Every advance asked for one or more: smaller while the old sentence left,
    larger again for the new one, and the text that was there already went with it. A place the reader's sentences stood on stays in the
    shape, empty (the press on it is the game's, native/ReaderPointerGate.cs Opening), so an advance on it changes no shape at all.
    One box per place the game writes on, the last three; they go with the text (STOOD_MS after it) and the size of the screen. The box also
    has the room a longer sentence takes: as far from the other side of the screen as from its own, and two rows more. */
 const STOOD_MS=4000;let coming=null,stood=[],stoodOf='',stoodAt=0,stoodTimer=0,roomsKept=true;
 function stoodRooms(texts,of,line){
  if(!roomsKept)return [];
  if(coming){texts=[...texts,coming];coming=null;}
  const now=performance.now();
  if(of!==stoodOf||texts.length===0&&now-stoodAt>=STOOD_MS){stood=[];stoodOf=of;}
  if(texts.length){
   stoodAt=now;
   for(const t of texts){
    const near=stood.find(s=>t.x<=s.right+line&&t.right>=s.x-line&&t.y<=s.bottom+line&&t.bottom>=s.y-line);
    if(near){near.x=Math.min(near.x,t.x);near.y=Math.min(near.y,t.y);near.right=Math.max(near.right,t.right);near.bottom=Math.max(near.bottom,t.bottom);}
    else{stood.push({...t});if(stood.length>3)stood.shift();}
   }
  }else if(stood.length&&!stoodTimer)stoodTimer=setTimeout(()=>{stoodTimer=0;schedule();},STOOD_MS+50);
  const scale=line/24,W=Math.ceil(innerWidth*scale),H=Math.ceil(innerHeight*scale);
  const tall=texts.length?Math.max(...texts.map(t=>t.bottom-t.y)):0;
  for(const s of stood)if(tall&&!s.wide){s.wide=true;s.down=Math.min(H,s.bottom+tall*2);}
  return stood.map(s=>{const right=s.wide&&s.x<W/2?Math.max(s.right,W-s.x):s.right,bottom=Math.max(s.bottom,s.down||0);return {x:s.x,y:s.y,width:right-s.x,height:bottom-s.y};});
 }
 function report(){queued=false;if(document.querySelector('.megulit-menu-dragging,.megulit-menu-resizing,.megulit-subtitle-drag-guide[data-dragging],.megulit-cover-frame[data-dragging]')){const scale=Number(devicePixelRatio)||1,regions=[{x:0,y:0,width:Math.ceil(innerWidth*scale),height:Math.ceil(innerHeight*scale),menu:true}],key=JSON.stringify({regions,menuOpen:true,scale});if(key!==last){last=key;sendRegions({type:'galHitRegions',regions,menuOpen:true,dpr:scale});}return;}const regions=[],rooms=[],texts=[],scale=Number(devicePixelRatio)||1,bound=document.body?.classList.contains('megulit-gal-bound')||document.body?.classList.contains('megulit-ui-translation');
  const menuOpen=!!document.querySelector('.megulit-cn-dialog[open],.megulit-cn-dialog[data-leaving],.megulit-backlog[data-open],.megulit-backlog[data-leaving]');
  const lookupDrag=Number(document.querySelector('.megulit-selection-card[data-lookup-drag]')?.dataset.lookupDrag)||0;
  const dragKey=lookupDrag?`lookup:${lookupDrag}:${menuOpen}:${innerWidth}:${innerHeight}:${scale}`:'';
  if(dragKey&&last===dragKey)return;
  /* no line on show, the window still up for the next one (services/reader.cjs syncDialogSurface): the sentence windows in #reader-host are not painted
     (host-surface.css), so a press where it stood is the game's */
  const away=document.body?.classList.contains('megulit-dialog-hidden')&&!menuOpen;
  const clipRects=new Map();
  /* 2026-12-26 (maintainer): what a click on an option's text does is one switch for every engine (choiceTextToGame). On: the option is the
     game's to pick. Off: its words are looked up like a line's, everything else of it is still the game's. An option the engine types as
     a line of its message window (智代アフター（智代后日谈）: hookLineChoices, core/hook-native.cjs), or whose hidden text is drawn from the
     engine's own report (art-text.js: Ren'Py), is no different */
  const looks=document.body?.classList.contains('megulit-choice-look'),pickedLine=!looks&&document.body?.classList.contains('megulit-line-choice');
  /* the game's own buttons under a translation that found no place clear of them (text-place.js clipAt): painted there, the press is the game's */
  const keys=bound?(window.__megulitChinese?.gameButtonBoxes?.()||[]).map(([x,y,w,h])=>({x:Math.floor(x*scale),y:Math.floor(y*scale),right:Math.ceil((x+w)*scale),bottom:Math.ceil((y+h)*scale)})):[],onKeys=[],edges=[];
  if(bound)for(const node of document.querySelectorAll(NODES)){if(node.closest('body.megulit-choice-covers-line .sentence-window:not(.megulit-island-page),body.megulit-choice-only .sentence-window:not(.megulit-island-page)')||away&&node.closest('#reader-host .sentence-window'))continue;if(!watched.has(node)){resize.observe(node);watched.add(node);}
   const contents=node.matches('.megulit-page-lines>div,.megulit-cn-output');
   if(node.closest('[hidden]')||contents&&!node.firstChild||node.matches('.megulit-cn-output')&&node.querySelector('.megulit-translation-char'))continue;
   const style=getComputedStyle(node),isMenu=node.matches(MENUS);
   if(style.display==='none'||style.visibility==='hidden'||!isMenu&&Number(style.opacity)===0&&!node.classList.contains('megulit-typewriter-pending')&&!fadingIn(node))continue;
   const followsPaintedBox=node.matches('.megulit-selection-card,.megulit-menu-resizing,.megulit-dragging,.megulit-qq-pop');
   const boxes=isMenu?[followsPaintedBox?node.getBoundingClientRect():menuBox(node)]:textBoxes(node,contents);
   if(!boxes.length||contents&&!node.getClientRects().length)continue;
   // Text Ranges include fragments scrolled out of sight. Those pixels must stay clickable in the game.
   const container=scrollContainerOf(node);
   if(container&&!clipRects.has(container))clipRects.set(container,container.getBoundingClientRect());const clip=clipRects.get(container);
   for(const r of boxes){if(!r.width||!r.height)continue;
   let {x,y,right,bottom,room}=paintedBox(node,style,r,isMenu);
   if(room){const left=Math.floor(Math.max(room.x,clip?.left??0)*scale),top=Math.floor(Math.max(room.y,clip?.top??0)*scale),width=Math.ceil(Math.min(room.right,clip?.right??Infinity)*scale)-left,height=Math.ceil(Math.min(room.bottom,clip?.bottom??Infinity)*scale)-top;if(width>0&&height>0)rooms.push({x:left,y:top,width,height});}
   if(clip){x=Math.max(x,clip.left);y=Math.max(y,clip.top);right=Math.min(right,clip.right);bottom=Math.min(bottom,clip.bottom);}
   const lookup=node.matches('.megulit-selection-card')||node.matches('.mg-select-pop')&&document.body.classList.contains('megulit-selection-open');
   /* #1136: the 对话记录 sits over the game like the word card; a native press there is a press a polling game sees (relay: the bridge keeps it from the game and relays it) */
   const relay=!lookup&&node.matches('.megulit-backlog');
   if(right>x&&bottom>y){const leftPx=Math.floor(x*scale),topPx=Math.floor(y*scale);
    if(!isMenu&&node.closest('.sentence-window'))texts.push({x:Math.floor(Math.min(x,room?.x??x)*scale),y:Math.floor(Math.min(y,room?.y??y)*scale),right:Math.ceil(Math.max(right,room?.right??right)*scale),bottom:Math.ceil(Math.max(bottom,room?.bottom??bottom)*scale)});
    const words=bound&&!isMenu&&!!node.closest('.megulit-cn-output'),picks=words||!isMenu&&(pickedLine&&node.closest('.sentence-window')||!looks&&node.closest('.megulit-art-item[data-choice]'))?{pass:true,toGame:true,line:true}:{};
    /* 2026-12-27 (maintainer): a translation is there to be read. It is painted and keeps the wheel where it scrolls; every press on it, on its
       words as on the edge round them, is the game's */
    if(words){
     const edge={x:leftPx,y:topPx,width:Math.ceil(right*scale)-leftPx,height:Math.ceil(bottom*scale)-topPx};edges.push(edge);
     const wx=Math.floor(Math.max(x,r.left)*scale),wy=Math.floor(Math.max(y,r.top)*scale),width=Math.ceil(Math.min(right,r.right)*scale)-wx,height=Math.ceil(Math.min(bottom,r.bottom)*scale)-wy;
     if(width>0&&height>0)regions.push(...besideKeys({x:wx,y:wy,width,height,menu:false},keys,onKeys).map(r=>({...r,...picks})));continue;}
    regions.push({x:leftPx,y:topPx,width:Math.ceil(right*scale)-leftPx,height:Math.ceil(bottom*scale)-topPx,menu:isMenu,...picks,...(lookup?{lookup:true}:{}),...(relay?{relay:true}:{})});}}}
  regions.sort((a,b)=>Number(a.menu)-Number(b.menu)||a.y-b.y||a.x-b.x);
  const merged=[];for(const r of regions){const p=merged.at(-1);if(p&&!p.menu&&!r.menu&&!p.pass===!r.pass&&Math.abs(p.y-r.y)<=2&&Math.abs(p.height-r.height)<=2&&r.x<=p.x+p.width+2&&r.x+r.width>=p.x-2){/* Union on both sides: a region sorted first only by a 1px higher top (the moved wait marker) used to keep its left edge and drop the whole Japanese line left of it. */const top=Math.min(p.y,r.y),bottom=Math.max(p.y+p.height,r.y+r.height),left=Math.min(p.x,r.x);p.width=Math.max(p.x+p.width,r.x+r.width)-left;p.x=left;p.y=top;p.height=bottom-top;}else merged.push({...r});}regions.splice(0,regions.length,...compact(merged));
  /* 2026-12-24 (an AliceSoft game: three rows of Japanese, the translation scrolls over the game's own BACK / SKIP / AUTO; a click beside
     its words did nothing). The whole box of a scrolling translation is painted (its fading edge, its arrow, the rows that scroll in) and
     keeps the wheel (wheelOwner), but only its words, regions of their own above, take a click: the rest of the box is the game's.
     First in the list: the native side stops at 256. */
  regions.unshift(...onKeys,...inRows(edges).map(r=>({...r,menu:false,pass:true,toGame:true})));
  if(bound)for(const n of scrollingTranslations()){const r=n.getBoundingClientRect(),x=Math.floor(Math.max(0,r.left)*scale),y=Math.floor(Math.max(0,r.top)*scale),right=Math.ceil(Math.min(innerWidth,r.right)*scale),bottom=Math.ceil(Math.min(innerHeight,r.bottom)*scale);
   if(right>x&&bottom>y)regions.unshift({x,y,width:right-x,height:bottom-y,menu:false,pass:true,toGame:true});}
  /* #1136: the relayed 对话记录 keeps a native press where a drag is native-only (its scrollbar, sliders, drop-downs) */if(bound)for(const log of document.querySelectorAll('.megulit-backlog[data-open]')){const spots=[],list=log.querySelector('.megulit-log-list');if(list&&list.scrollHeight>list.clientHeight){const r=list.getBoundingClientRect(),cs=getComputedStyle(list),br=parseFloat(cs.borderRightWidth)||0,w=Math.max(12,list.offsetWidth-list.clientWidth-(parseFloat(cs.borderLeftWidth)||0)-br)/* an overlay scrollbar takes no layout width but is still dragged at the edge */;if(w>0)spots.push({left:r.right-br-w,top:r.top,right:r.right-br,bottom:r.bottom});}for(const c of log.querySelectorAll('input[type=range],select'))spots.push(c.getBoundingClientRect());for(const r of spots){const x=Math.floor(Math.max(0,r.left)*scale),y=Math.floor(Math.max(0,r.top)*scale),right=Math.ceil(Math.min(innerWidth,r.right)*scale),bottom=Math.ceil(Math.min(innerHeight,r.bottom)*scale);if(right>x&&bottom>y)regions.push({x,y,width:right-x,height:bottom-y,menu:true,nativeSpot:true});}}/* E533: art-text translations are painted (window region) but pass the pointer to the game (pass): a title card or button under them stays clickable *//* 2026-11-15 choices (ruby + translation over the game's options; 2026-12-05 only what is painted: the invisible copy over the game's caption is no region, or a click on the caption never reached the game) and the placed name plate / options (text-place.js) are painted the same way: the click reaches the game's own button *//* 2026-12-22 input.choicesToGame (a layer that hides the game's options and draws them in place: core/profiles/engines/tyrano.cjs, rpgmaker.cjs uncalibrated): a choice's regions are handed to the game (toGame), so the pointer gate gives a press only there, and its release, to the game's window (native/ReaderPointerGate.cs PassedOn); off, no choice's region is, and a press there goes as before. 2026-12-23 live test (沙耶の唄 (沙耶之歌)): the room kept for a page's coming characters (#megulit-page-ahead, nothing drawn in it) and the 悬浮框's blank part are always the game's: Windows gives a press there to the overlay, and the game did not move on */if(bound){const handOn=window.MeguLitProfile?.get?.('input.choicesToGame',true)!==false;
   if(looks)for(const node of document.querySelectorAll('.megulit-choice:not(.megulit-choice-original) .megulit-choice-jp,.megulit-choice-original .megulit-choice-source,.megulit-choice-jp rt,#megulit-place-extras .megulit-place-choice span'))for(const r of node.getClientRects()){
    const x=Math.floor(Math.max(0,r.left)*scale),y=Math.floor(Math.max(0,r.top)*scale),right=Math.ceil(Math.min(innerWidth,r.right)*scale),bottom=Math.ceil(Math.min(innerHeight,r.bottom)*scale);
    if(right>x&&bottom>y&&regions.length<250)regions.push({x,y,width:right-x,height:bottom-y,menu:false});}
   for(const node of document.querySelectorAll('.megulit-art-item .megulit-art-cn,.megulit-form-label span,.megulit-art-reading,.megulit-art-column-reading,.megulit-choice rt,.megulit-choice-cn,.megulit-choice-original .megulit-choice-jp,.megulit-choice-buttons rt,#megulit-place-extras span,#megulit-page-ahead>i,.megulit-xp-note')){const r=node.getBoundingClientRect();if(!r.width||!r.height||regions.length>=250)continue;const x=Math.max(0,r.left-8),y=Math.max(0,r.top-6),right=Math.min(innerWidth,r.right+8),bottom=Math.min(innerHeight,r.bottom+6);if(node.closest('#megulit-page-ahead')&&right>x&&bottom>y)texts.push({x:Math.floor(x*scale),y:Math.floor(y*scale),right:Math.ceil(right*scale),bottom:Math.ceil(bottom*scale)});if(right>x&&bottom>y)regions.push({x:Math.floor(x*scale),y:Math.floor(y*scale),width:Math.ceil((right-x)*scale),height:Math.ceil((bottom-y)*scale),menu:false,toGame:handOn&&!!node.closest('.megulit-choice-layer,.megulit-place-choice,.megulit-art-item[data-choice]')||!!node.closest('#megulit-page-ahead'),.../* room for a text that is not there yet: nothing of MeguLit's to click, the press is the game's */(node.closest('#megulit-page-ahead')?{empty:true}:{}),pass:true});}}/* 2026-12-18 cover mode (#2545 review): the frame is painted (it must be inside the window region) but takes no click, so a click
   on its blank part, or between its lines, reaches the game as it would without the frame; the reader's words and lines above are
   regions of their own. A page of full-screen text reports the frame's lines, not the page */if(bound){const shapes=window.__megulitChinese?.coverFrameShapes?.();for(const r of shapes?.paint||[]){const x=Math.max(0,r.left),y=Math.max(0,r.top),right=Math.min(innerWidth,r.right),bottom=Math.min(innerHeight,r.bottom);if(right>x&&bottom>y&&regions.length<250)regions.push({x:Math.floor(x*scale),y:Math.floor(y*scale),width:Math.ceil(right*scale)-Math.floor(x*scale),height:Math.ceil(bottom*scale)-Math.floor(y*scale),menu:false,pass:shapes.grab!==true,toGame:shapes.grab!==true});}}
  /* the place of a reading over characters that have none: painted when one arrives, the game's until then */
  for(const r of inRows(rooms)){if(regions.length>=250)break;regions.push({...r,menu:false,pass:true,toGame:true,empty:true});}
  if(bound)for(const r of stoodRooms(texts,[innerWidth,innerHeight,scale].join(),24*scale)){if(regions.length>=250)break;regions.push({...r,menu:false,pass:true,toGame:true,empty:true});}
  const lookupGrip=lookupGripBox(scale),message={type:'galHitRegions',regions,menuOpen,lookupDrag,lookupGrip,dpr:scale};
  const key=dragKey||JSON.stringify(message);if(key!==last){last=key;repaint();sendRegions(message);try{missDiag(regions.filter(r=>!r.pass||r.line));}catch{}}else if(unconfirmed())askAgain();
 }
 new MutationObserver(onMutations).observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['style','class','hidden','open','data-open','data-leaving','data-lookup-drag']});addEventListener('resize',schedule);document.addEventListener('visibilitychange',schedule);document.addEventListener('scroll',schedule,true);document.addEventListener('transitionend',schedule,true);document.addEventListener('animationend',schedule,true);schedule();
})();
