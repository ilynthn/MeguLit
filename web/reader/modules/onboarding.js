/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 2026-11-27 新手引导 in the game, spotlight style (user: 「背景变暗 然后需要点击的地方高亮 然后一步步引导」): the whole screen
   is dimmed except one hole over the part of MeguLit being explained. The hole follows the target's rounded corners, has a
   soft glow that breathes, and glides to the next target (no motion under prefers-reduced-motion). A card beside it has a
   picture, two sentences, 上一步 / 下一步 and progress dots; 跳过教程 sits in the corner.
   Steps with an act wait for the real thing (2026-12-05, owner: 「每个关键操作单独一步并让用户亲手点一下」): the capsule clicked, the
   menu hotkey pressed, a page tab or sub-tab clicked, 校准当前句 and 拖动文本框 clicked, a slider moved, a switch flipped, a word
   clicked, a sentence dragged across. Only the hole of such a step lets the pointer through, and only to MeguLit's own
   element under it; everywhere else a click lands on the tour's blockers, never in the game (the whole window is part of
   the overlay region while the tour is open, interaction.js). Steps without an act move on with 下一步. What a step turned
   on to show it (the drag frame, a switch, the lookup card) is put back when the step is left.
   Steps, words, pictures and the launch count: web/onboarding-steps.js. Shown at the first five game launches (a launch =
   the identity in the 'profile' status, game-style-sync-ui.js); 跳过教程 or walking it to the end (开始玩) stops it for good; 教程 in the Alt+T header and in
   the main window's top bar bring it back. During a calibration capture (body.megulit-style-probing: the screen is read) the tour is not
   drawn and comes back after it; it does not start during one. */
(function(){
 'use strict';
 if(window.__megulitTour)return;
 const O=window.MeguLitOnboarding;if(!O||!document.body)return;
 let store;try{store=window.localStorage;}catch{const m=new Map();store={getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>{m.set(k,String(v));}};}
 const bridge=()=>window.__megulitChinese||{};
 const lang=()=>{const l=window.__megulitI18n?.get?.()||'zh';return O.TEXT[l]?l:'zh';};
 const w=k=>O.words(lang())[k];
 const read=()=>O.clean(store.getItem(O.KEY));
 /* bootstrap mirrors megulit- keys to ui-state.json on change; ask for it now too, the mirror is only installed once loading ends */
 const write=s=>{try{store.setItem(O.KEY,JSON.stringify(s));}catch{}try{window.__megulitTranslateRequest?.(JSON.stringify({type:'uiState'}));}catch{}paintDot();};
 const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const reduce=window.matchMedia?.('(prefers-reduced-motion: reduce)');
 const IMG=name=>new URL('../assets/onboarding/'+O.image(name,lang()),document.baseURI).href;
 const css=document.createElement('style');css.id='mg-tour-style';css.textContent=`
.mg-tour{position:fixed;inset:0;z-index:2147482600;pointer-events:none;font-family:var(--mgc-ui,"Microsoft YaHei UI",sans-serif);color:var(--mgc-ink,#f0e5da)}
.mg-tour-block{position:absolute;pointer-events:auto;background:transparent}
.mg-tour-hole{position:absolute;box-sizing:border-box;pointer-events:none;border-radius:12px;
 box-shadow:0 0 0 200vmax rgba(8,4,6,var(--mg-tour-dim,.6)),0 0 0 1.5px rgba(255,196,178,.9),0 0 18px 3px rgba(200,50,60,.55);
 transition:left .32s var(--mgc-ease,cubic-bezier(.19,1,.22,1)),top .32s var(--mgc-ease,cubic-bezier(.19,1,.22,1)),width .32s var(--mgc-ease,cubic-bezier(.19,1,.22,1)),height .32s var(--mgc-ease,cubic-bezier(.19,1,.22,1)),border-radius .32s ease}
.mg-tour-hole::after{content:"";position:absolute;inset:-1px;border-radius:inherit;box-shadow:0 0 0 2px rgba(220,70,80,.55),0 0 24px 6px rgba(200,50,60,.35);animation:mg-tour-breathe 2.2s ease-in-out infinite}
.mg-tour-hole[data-act]::after{animation-duration:1.4s}
.mg-tour-hole[hidden]{display:none}
@keyframes mg-tour-breathe{0%,100%{opacity:.35;transform:scale(1)}50%{opacity:1;transform:scale(1.015)}}
.mg-tour-card{position:absolute;pointer-events:auto;box-sizing:border-box;width:min(380px,calc(100vw - 32px));padding:16px 18px 14px;border-radius:var(--mgc-dlg-r,18px);
 background:var(--mgc-dlg-glow,none) 0 0/100% 140px no-repeat,linear-gradient(160deg,rgba(46,28,30,.95),rgba(22,14,16,.96));border:1px solid rgba(255,225,205,.13);
 box-shadow:0 24px 60px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,235,220,.06);backdrop-filter:blur(18px) saturate(1.15);
 transition:left .32s var(--mgc-ease,ease),top .32s var(--mgc-ease,ease)}
.mg-tour-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px}
.mg-tour-kicker{display:block;font-size:12px;letter-spacing:.12em;color:var(--mgc-gold,#d6a434);white-space:nowrap}
/* 跳过教程 (maintainer 2026-12-03: bigger, centred, never out of sight): place() centres it on the game's monitor and sizes it from that monitor (--mg-tour-skip) */
.mg-tour-skip{position:absolute;left:0;top:0;pointer-events:auto;appearance:none;box-sizing:border-box;border:1px solid rgba(240,229,218,.34);background:rgba(20,12,14,.86);color:var(--mgc-ink,#f0e5da);
 font:inherit;font-size:var(--mg-tour-skip,16px);font-weight:500;letter-spacing:.04em;white-space:nowrap;height:calc(var(--mg-tour-skip,16px) * 2.6);min-width:calc(var(--mg-tour-skip,16px) * 9);padding:0 calc(var(--mg-tour-skip,16px) * 1.5);border-radius:999px;cursor:pointer;
 box-shadow:0 10px 30px rgba(0,0,0,.45);backdrop-filter:blur(10px);transition:left .32s var(--mgc-ease,ease),top .32s var(--mgc-ease,ease),color .16s ease,border-color .16s ease,background-color .16s ease}
.mg-tour-skip:hover{border-color:rgba(220,70,80,.75);background:rgba(60,20,26,.9)}
.mg-tour-skip:active{transform:scale(.97)}
.mg-tour-shot{margin:0 0 12px;border-radius:10px;overflow:hidden;aspect-ratio:16/9;background:#140d0f;outline:1px solid rgba(255,225,205,.1);outline-offset:-1px}
.mg-tour-shot img{display:block;width:100%;height:100%;object-fit:cover}
.mg-tour-card[data-fit=compact] .mg-tour-shot{display:none}
.mg-tour-title{margin:0 0 6px;font:600 18px/1.35 var(--mgc-serif,serif);letter-spacing:.02em;color:var(--mgc-ink,#f0e5da)}
.mg-tour-body{margin:0;font-size:13.5px;line-height:1.7;color:var(--mgc-ink-2,#cbb9ad)}
.mg-tour-body kbd,.mg-tour-wait kbd{font:600 12px/1 var(--mgc-ui,sans-serif);padding:2px 6px;border-radius:5px;border:1px solid rgba(255,225,205,.22);background:rgba(255,255,255,.06);color:var(--mgc-ink,#f0e5da)}
.mg-tour-note{margin:8px 0 0;font-size:12px;color:var(--mgc-ink-3,#8f8178)}
.mg-tour-card footer{display:flex;align-items:center;justify-content:flex-end;gap:12px;margin-top:14px;min-height:32px}
.mg-tour-dots{display:flex;gap:4px;align-items:center}
.mg-tour-dots i{display:block;width:5px;height:5px;border-radius:3px;background:rgba(240,229,218,.22);transition:width .3s var(--mgc-ease,ease),background-color .3s ease}
.mg-tour-dots i[data-past]{background:rgba(214,164,52,.6)}
.mg-tour-dots i[data-on]{width:16px;background:var(--mgc-red,#c8323c)}
/* the act was done: a quiet gold line above the buttons */
.mg-tour-ok{margin:10px 0 0;font-size:12.5px;color:var(--mgc-gold,#d6a434);display:flex;align-items:center;gap:6px}
.mg-tour-ok::before{content:"✓";font-weight:700}
.mg-tour-ok[hidden]{display:none}
.mg-tour-nav{display:flex;gap:8px;align-items:center}
.mg-tour-nav button{appearance:none;font:inherit;font-size:13px;height:32px;padding:0 14px;border-radius:999px;cursor:pointer;transition:border-color .16s ease,background-color .16s ease,box-shadow .16s ease,transform .12s ease}
.mg-tour-nav button:active{transform:scale(.97)}
.mg-tour-nav [hidden]{display:none}
.mg-tour-prev{border:1px solid rgba(240,229,218,.16);background:transparent;color:var(--mgc-ink-2,#b8a69a)}
.mg-tour-prev:hover{background:rgba(255,255,255,.05);color:var(--mgc-ink,#f0e5da)}
/* 下一步 is the frosted glass pill every MeguLit primary uses (2026-12-06, tokens in controls-b-tokens.css), warming to red on hover */
.mg-tour-next{border:1px solid var(--mgc-glass-line);color:var(--mgc-ink,#f0e5da);font-weight:600;padding:0 18px;background:var(--mgc-glass);box-shadow:var(--mgc-glass-shadow);-webkit-backdrop-filter:blur(18px) saturate(1.5);backdrop-filter:blur(18px) saturate(1.5)}
.mg-tour-next:hover{border-color:var(--mgc-glass-line-hot);background:var(--mgc-glass-hot);box-shadow:var(--mgc-glass-shadow-hot)}
.mg-tour-wait{font-size:12.5px;color:#f3b9b4;display:flex;align-items:center;gap:7px}
.mg-tour-wait::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--mgc-red,#c8323c);box-shadow:0 0 0 0 rgba(200,50,60,.6);animation:mg-tour-ping 1.4s ease-out infinite}
@keyframes mg-tour-ping{0%{box-shadow:0 0 0 0 rgba(200,50,60,.6)}100%{box-shadow:0 0 0 8px rgba(200,50,60,0)}}
.mg-tour :focus-visible{outline:var(--mgc-focus,2px solid #d6a434);outline-offset:2px}
@media (prefers-reduced-motion: reduce){.mg-tour-hole,.mg-tour-card,.mg-tour-skip,.mg-tour-dots i{transition:none!important}.mg-tour-hole::after,.mg-tour-wait::before{animation:none}}
/* 教程 in the Alt+T header: quiet, centred on the same line as the × and at least 16px clear of it (the dot included); a dot until the tour has been seen once */
#mg-menu-tour{appearance:none;position:absolute;top:21px;right:76px;z-index:1;display:inline-flex;align-items:center;gap:5px;height:24px!important;min-height:0!important;max-height:24px!important;box-sizing:border-box!important;padding:0 8px!important;margin:0;
 border:1px solid transparent!important;border-radius:6px!important;background:transparent!important;box-shadow:none!important;color:var(--mgc-ink-3,#8f8178)!important;
 font:500 12px/1 var(--mgc-ui,sans-serif)!important;letter-spacing:.04em;cursor:pointer;transition:color .16s ease,border-color .16s ease,background-color .16s ease!important}

#mg-menu-tour:hover{color:var(--mgc-ink,#f0e5da)!important}
#mg-menu-tour span{position:relative}
#mg-menu-tour[data-new] span::after{content:"";position:absolute;top:-3px;right:-9px;width:7px;height:7px;border-radius:50%;background:var(--mgc-gold,#d6a434);box-shadow:0 0 0 2px color-mix(in srgb,var(--mgc-gold,#d6a434) 22%,transparent),0 0 9px color-mix(in srgb,var(--mgc-gold,#d6a434) 75%,transparent);animation:mg-tour-dot 2.4s ease-in-out infinite}
@keyframes mg-tour-dot{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.22);opacity:.78}}
@media (prefers-reduced-motion:reduce){#mg-menu-tour[data-new] span::after{animation:none}}`;
 document.head.append(css);
 const PAD=6;
 let cur=null;
 const dialog=()=>document.querySelector('.megulit-cn-dialog[open]');
 /* where the menu stands once it has opened. Over a game it opens folded (menu-layout.js: scale 1 .03 until the bridge confirms
    the window region, 700 ms at most) and then unfolds; its drawn box was a 17 px strip, so the card and 跳过教程 were placed
    beside the strip and jumped once the menu unfolded over them, and a click aimed at 跳过教程 landed on the menu (CI
    2026-12-13, 1080p at 175%). offsetLeft/Top of a fixed element are viewport coordinates and ignore the scale, as in interaction.js. */
 const menuBox=()=>{const d=dialog();if(!d)return null;
  if(d.offsetParent===null&&getComputedStyle(d).position==='fixed'){const left=d.offsetLeft,top=d.offsetTop,width=d.offsetWidth,height=d.offsetHeight;return {left,top,width,height,right:left+width,bottom:top+height};}
  return d.getBoundingClientRect();};
 const menuTab=()=>dialog()?.querySelector('.megulit-menu-tabs [aria-selected="true"]')?.dataset.menuKey||'';
 const visible=el=>{if(!el||el.closest('[hidden]'))return null;
  /* the capsule is laid out at its open size and clipped: light the shape that is drawn */
  if(el.id==='mg-cap'){const c=window.__megulitCapsule?.rect?.();if(!c||c.w<4||c.h<4)return null;return {left:c.x,top:c.y,width:c.w,height:c.h,right:c.x+c.w,bottom:c.y+c.h,radius:c.h/2};}
  const r=el.getBoundingClientRect();if(r.width<4||r.height<4)return null;
  const cs=getComputedStyle(el);if(cs.visibility==='hidden'||cs.display==='none'||Number(cs.opacity)===0)return null;
  return {left:r.left,top:r.top,width:r.width,height:r.height,right:r.right,bottom:r.bottom,radius:Math.min(parseFloat(cs.borderTopLeftRadius)||0,r.height/2)};};
 const findTarget=groups=>{for(const group of groups||[])for(const sel of group)for(const el of document.querySelectorAll(sel)){const r=visible(el);if(r)return {sel,el,r};}return null;};
 function setMenu(s){
  const open=!!dialog();
  if(s.menu==='open'&&!open){bridge().toggleGalMenu?.();cur.opened=true;}
  else if(s.menu==='close'&&open&&cur.opened){bridge().toggleGalMenu?.();cur.opened=false;}
 }
 /* the page and sub-tab a step shows, and its lit control scrolled into the menu's view: asked for again while the menu opens and the page is built */
 const subButton=sub=>sub&&dialog()?.querySelector('.mg-subtabs[data-ac-id="'+sub[0]+'"] [data-ac-key="'+sub[1]+'"]');
 function settle(s){
  if(!dialog())return;
  if(s.tab&&menuTab()!==s.tab){dialog().querySelector('.megulit-menu-tabs [data-menu-key="'+s.tab+'"]')?.click();return;}
  const b=subButton(s.sub);if(b&&b.getAttribute('aria-selected')!=='true'){b.click();return;}
  const t=findTarget(lit(s)),box=t?.el.closest('.megulit-menu-content');if(!box)return;
  const r=t.el.getBoundingClientRect(),v=box.getBoundingClientRect();
  if(r.top<v.top+4||r.bottom>v.bottom-4)t.el.scrollIntoView({block:r.height>v.height-16?'start':'center'});
 }
 const lit=s=>cur.done&&s.after?s.after:s.target;
 /* what the step turned on is put back: the drag frame is confirmed (拖动文本框 → 确定位置 keeps the position), a switch goes back to what it was, the lookup card closes */
 function leave(){
  const s=cur&&O.STEPS[cur.index];if(!s||!s.leave)return;
  if(s.leave==='drag'){if(document.body.classList.contains('megulit-box-dragging'))document.querySelector('.megulit-cn-dialog [data-gal-drag]')?.click();}
  else if(s.leave==='restore'){const i=findTarget(s.target)?.el.querySelector('input[type=checkbox]');if(i&&typeof cur.was==='boolean'&&i.checked!==cur.was)i.click();}
  else if(s.leave==='lookup'){if(document.querySelector('.megulit-selection-card'))bridge().closeLocalSelection?.();}
 }
 function build(){
  const root=document.createElement('div');root.className='mg-tour';root.dataset.noI18n='';
  root.innerHTML='<div class="mg-tour-block" data-side="t"></div><div class="mg-tour-block" data-side="b"></div><div class="mg-tour-block" data-side="l"></div><div class="mg-tour-block" data-side="r"></div><div class="mg-tour-block" data-side="hole"></div>'+
   '<div class="mg-tour-hole"></div><button type="button" class="mg-tour-skip"></button>'+
   '<section class="mg-tour-card" role="dialog" aria-live="polite"><div class="mg-tour-head"><span class="mg-tour-kicker"></span><div class="mg-tour-dots" aria-hidden="true">'+O.STEPS.map(()=>'<i></i>').join('')+'</div></div>'+
   '<figure class="mg-tour-shot"><img alt="" decoding="async"></figure><h4 class="mg-tour-title"></h4><p class="mg-tour-body"></p><p class="mg-tour-note" hidden></p><p class="mg-tour-ok" role="status" hidden></p>'+
   '<footer><div class="mg-tour-nav"><span class="mg-tour-wait" role="status" hidden></span><button type="button" class="mg-tour-prev"></button><button type="button" class="mg-tour-next"></button></div></footer></section>';
  root.querySelector('.mg-tour-skip').onclick=()=>{if(cur?.index===O.STEPS.length-1&&!cur.auto)end();else{write(O.stop(read()));end();}};
  root.querySelector('.mg-tour-prev').onclick=()=>go(cur.index-1);
  /* 开始玩 on the last step: a tour walked to the end, like a skipped one, does not come back by itself (user 11-27: once is enough) */
  root.querySelector('.mg-tour-next').onclick=()=>{if(!ready())return;if(cur.index<O.STEPS.length-1){go(cur.index+1);return;}write(O.stop(read()));end();};
  root.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();end();}});
  /* a click on the dim never reaches anything */
  for(const b of root.querySelectorAll('.mg-tour-block'))for(const type of ['pointerdown','mousedown','click','contextmenu','dblclick'])b.addEventListener(type,e=>{e.preventDefault();e.stopPropagation();},true);
  document.body.append(root);return root;
 }
 const ready=()=>!O.STEPS[cur.index].act||cur.done;
 function paint(){
  if(!cur)return;const s=O.step(lang(),cur.index,cur.done),root=cur.root,card=root.querySelector('.mg-tour-card'),last=cur.index===O.STEPS.length-1;
  card.dataset.step=s.id;card.dataset.act=s.act&&!cur.done?s.act:'';card.setAttribute('aria-label',s.title);
  root.querySelector('.mg-tour-kicker').textContent='✦ '+w('kicker');
  /* on the last step the corner button is 不再显示 for a tour that came by itself, and 关闭 for one the user opened */
  root.querySelector('.mg-tour-skip').textContent=last?(cur.auto?w('never'):w('close')):w('skip');
  const img=root.querySelector('.mg-tour-shot img');if(img.getAttribute('src')!==IMG(s.image))img.setAttribute('src',IMG(s.image));
  root.querySelector('.mg-tour-title').textContent=s.title;
  const keys=['menu','cover'].map(k=>O.hotkey(k)).filter(Boolean),kb=h=>keys.reduce((x,k)=>x.split(esc(k)).join('<kbd>'+esc(k)+'</kbd>'),h);
  root.querySelector('.mg-tour-body').innerHTML=kb(esc(s.body));
  const note=root.querySelector('.mg-tour-note');note.hidden=!(cur.auto&&cur.index===0);note.textContent=O.fill(w('count'),{limit:O.LIMIT});
  root.querySelectorAll('.mg-tour-dots i').forEach((d,i)=>{if(i===cur.index)d.dataset.on='';else delete d.dataset.on;if(i<cur.index)d.dataset.past='';else delete d.dataset.past;});
  /* the user just did what the step asked and the result stays on screen to look at */
  const ok=root.querySelector('.mg-tour-ok');ok.hidden=!(cur.did&&cur.done&&['click','change','lookup','select'].includes(s.act));ok.textContent=w('ok');
  const prev=root.querySelector('.mg-tour-prev');prev.textContent=w('prev');prev.hidden=cur.index===0;
  const next=root.querySelector('.mg-tour-next'),wait=root.querySelector('.mg-tour-wait');
  next.textContent=last?w('done'):w('next');next.hidden=!ready();wait.hidden=ready();if(!ready())wait.innerHTML=kb(esc(O.fill(w('act')[s.act])));
  place();
 }
 function place(){
  if(!cur)return;const s=O.STEPS[cur.index],root=cur.root,W=innerWidth,H=innerHeight;
  const t=findTarget(lit(s)),hole=root.querySelector('.mg-tour-hole');
  let r=t?{x:t.r.left-PAD,y:t.r.top-PAD,w:t.r.width+PAD*2,h:t.r.height+PAD*2,k:Math.max(8,(t.r.radius||0)+PAD)}:null;
  /* a control inside the menu's scrolling page is lit only where the page shows it */
  const page=t?.el.closest('.megulit-menu-content')?.getBoundingClientRect();
  if(r&&page){const x=Math.max(r.x,page.left),y=Math.max(r.y,page.top),x2=Math.min(r.x+r.w,page.right),y2=Math.min(r.y+r.h,page.bottom);r=x2-x>8&&y2-y>8?{...r,x,y,w:x2-x,h:y2-y}:null;}
  hole.hidden=!r;if(r){hole.dataset.target=t.sel;if(s.act&&!cur.done)hole.dataset.act='';else delete hole.dataset.act;
   Object.assign(hole.style,{left:r.x+'px',top:r.y+'px',width:r.w+'px',height:r.h+'px',borderRadius:Math.min(r.k,r.h/2)+'px'});}
  /* blockers around the hole; the hole itself is open only while a step waits for the pointer there, and afterwards on the place a step names (pass: the drag frame) */
  const open=!!r&&(cur.done?s.pass===t.sel:!!s.act&&s.act!=='hotkey'),box=r||{x:W/2,y:H/2,w:0,h:0};
  const set=(side,x,y,wd,ht)=>Object.assign(root.querySelector('.mg-tour-block[data-side="'+side+'"]').style,{left:x+'px',top:y+'px',width:Math.max(0,wd)+'px',height:Math.max(0,ht)+'px'});
  set('t',0,0,W,box.y);set('b',0,box.y+box.h,W,H-box.y-box.h);set('l',0,box.y,box.x,box.h);set('r',box.x+box.w,box.y,W-box.x-box.w,box.h);
  set('hole',box.x,box.y,open?0:box.w,open?0:box.h);
  /* the card goes beside the lit place: beside the menu when it is open, else below, above, left, right; centred when nothing is lit.
     #1649: the layer spans the whole desktop, which can hold areas no monitor shows, so the card and 跳过教程 stay on the work area
     of the game's monitor (gal.js gameScreen), not merely inside the layer */
  const S=bridge().gameScreen?.()||{left:0,top:0,width:W,height:H},SR=S.left+S.width,SB=S.top+S.height;
  /* 2026-12-11 (QQ, 新手引导卡在第一步, a 1080p screen at 175%: 1097x617 CSS px): no place beside the capsule held the whole card, so it
     was centred on the screen, over the capsule the step asks to click. The card never covers the lit place: when it fits nowhere
     beside it, its picture goes (data-fit=compact); when it still does not, it takes the roomiest side and scrolls inside (max-height). */
  const card=root.querySelector('.mg-tour-card'),G=18,M=16;
  delete card.dataset.fit;card.style.maxHeight='';card.style.overflowY='';
  let cw=card.offsetWidth,ch=card.offsetHeight;
  const clampX=x=>Math.max(S.left+M,Math.min(x,SR-cw-M)),clampY=y=>Math.max(S.top+M,Math.min(y,SB-ch-M));
  let x=S.left+(S.width-cw)/2,y=S.top+(S.height-ch)/2;
  if(r){const cx=r.x+r.w/2,cy=r.y+r.h/2,d=menuBox();
   const options=()=>{const o=[[clampX(cx-cw/2),r.y+r.h+G,SB-r.y-r.h-G>=ch+M],[clampX(cx-cw/2),r.y-G-ch,r.y-G-ch>=S.top+M],[r.x-G-cw,clampY(cy-ch/2),r.x-G-cw>=S.left+M],[r.x+r.w+G,clampY(cy-ch/2),SR-r.x-r.w-G-cw>=M]];
    if(d&&d.width)o.unshift([d.left-G-cw,clampY(cy-ch/2),d.left-G-cw>=S.left+M],[d.right+G,clampY(cy-ch/2),SR-d.right-G-cw>=M]);return o;};
   /* never over the lit place: beside the menu the card is centred on the lit place's height and used to cover the capsule */
   const off=o=>o[0]+cw<=r.x||o[0]>=r.x+r.w||o[1]+ch<=r.y||o[1]>=r.y+r.h;
   let fit=options().find(o=>o[2]&&off(o));
   if(!fit){card.dataset.fit='compact';cw=card.offsetWidth;ch=card.offsetHeight;fit=options().find(o=>o[2]&&off(o));}
   if(!fit){const sides=[[clampX(cx-cw/2),()=>r.y+r.h+G,SB-M-(r.y+r.h+G)],[clampX(cx-cw/2),()=>S.top+M,r.y-G-(S.top+M)]];
    if(r.x-G-cw>=S.left+M)sides.push([r.x-G-cw,()=>clampY(cy-ch/2),S.height-2*M]);if(SR-r.x-r.w-G-cw>=M)sides.push([r.x+r.w+G,()=>clampY(cy-ch/2),S.height-2*M]);
    const best=sides.sort((a,b)=>b[2]-a[2])[0],room=Math.max(0,Math.floor(best[2]));
    card.style.maxHeight=room+'px';card.style.overflowY='auto';ch=Math.min(ch,room);fit=[best[0],best[1]()];}
   x=fit[0];y=fit[1];}
  x=clampX(x);y=clampY(y);
  card.style.left=Math.round(x)+'px';card.style.top=Math.round(y)+'px';
  /* 跳过教程 is on screen and uncovered at every step: centred across the game's monitor near its bottom, else near its top; when the lit
     place, the card or the menu sits in the middle of that row, in the free stretch of the row nearest the middle. Its size follows the
     monitor (CSS px, so the DPI scale is already in). */
  const skip=root.querySelector('.mg-tour-skip'),u=Math.max(15,Math.min(22,S.width/110,S.height/60));skip.style.setProperty('--mg-tour-skip',u.toFixed(1)+'px');
  const sw=skip.offsetWidth,sh=skip.offsetHeight,gap=Math.round(u*1.6),mid=S.left+S.width/2,menu=menuBox(),P=8;
  const avoid=[r&&{left:r.x,top:r.y,right:r.x+r.w,bottom:r.y+r.h},{left:x,top:y,right:x+cw,bottom:y+ch},menu&&menu.width&&menu].filter(Boolean);
  const spot=sy=>{let free=[[S.left+M,SR-M]];
   for(const a of avoid)if(sy<a.bottom+P&&sy+sh>a.top-P)free=free.flatMap(([l,h])=>[[l,Math.min(h,a.left-P)],[Math.max(l,a.right+P),h]]).filter(([l,h])=>h-l>=sw);
   const at=([l,h])=>Math.max(l,Math.min(h-sw,mid-sw/2)),best=free.map(at).sort((a,b)=>Math.abs(a+sw/2-mid)-Math.abs(b+sw/2-mid))[0];
   return best===undefined?null:[best,sy];};
  const [sx,sy]=spot(SB-sh-gap)||spot(S.top+gap)||[mid-sw/2,SB-sh-gap];
  skip.style.left=Math.round(sx)+'px';skip.style.top=Math.round(sy)+'px';
 }
 function saveProgress(){
  if(!cur.auto)return;
  const state=read(),step=O.STEPS[cur.index].id,done=[...cur.doneSteps];
  if(cur.index||done.length||state.progress)write({...state,progress:{step,done}});
 }
 /* has the user done what this step asks? */
 function check(){
  if(!cur)return;const s=O.STEPS[cur.index];if(!s.act||cur.done)return;
  const open=!!dialog();let done=false;
  if(s.act==='open')done=open;
  else if(s.act==='hotkey'){if(!open)cur.closed=true;done=cur.closed&&open&&cur.byKey>=2;}
  else if(s.act==='tab')done=menuTab()===s.actTab;
  else if(s.act==='sub')done=shown(s.actPane);
  else if(s.act==='click'||s.act==='change')done=cur.did;
  else if(s.act==='lookup')done=!!document.querySelector('.megulit-selection-card');
  else if(s.act==='select')done=cur.dragged&&!!document.querySelector('.megulit-selection-card');
  /* a lit control that is not there or cannot be used (校准当前句 while a save runs) asks for nothing: 下一步 goes on.
     So does a line with no text to click or drag (the tour can start on the title screen, before any dialogue). */
  if(!done&&['click','change','sub','tab','lookup','select'].includes(s.act)){const t=findTarget(s.target),
   usable=t&&!t.el.matches(':disabled')&&!t.el.querySelector('input:disabled')&&(!['lookup','select'].includes(s.act)||!!t.el.textContent.trim());
   cur.missing=usable?0:(cur.missing||0)+1;if(cur.missing>12){cur.done=true;paint();return;}}
  if(!done)return;
  cur.done=true;cur.doneSteps.add(s.id);saveProgress();if(s.act==='open')cur.opened=true;cur.settle=0;
  if(s.after||!['open','hotkey','tab','sub'].includes(s.act)){paint();return;}
  setTimeout(()=>{if(cur&&O.STEPS[cur.index]===s)go(cur.index+1);},reduce?.matches?0:260);
 }
 const shown=sel=>{const e=sel&&document.querySelector(sel);return !!e&&!e.classList.contains('megulit-ac-off')&&!!visible(e);};
 function go(i){
  if(!cur||i<0||i>=O.STEPS.length)return;leave();const s=O.STEPS[i];cur.index=i;cur.done=false;cur.closed=false;cur.byKey=0;cur.did=false;cur.dragged=false;cur.missing=0;cur.settle=0;cur.was=null;
  setMenu(s);window.__megulitCapsule?.hold?.(s.capsule||'');
  /* a step already done (back to it) waits for 下一步 instead of asking again */
  if(cur.doneSteps.has(s.id)||s.act==='open'&&dialog()||s.act==='tab'&&menuTab()===s.actTab||s.act==='sub'&&menuTab()===s.tab&&shown(s.actPane))cur.done=true;
  saveProgress();paint();
  clearInterval(cur.follow);let n=0;cur.follow=setInterval(()=>{place();if(++n>12)clearInterval(cur.follow);},60);
 }
 /* the lit control was used: a click on the lit button, a slider moved or a switch flipped in the lit row, a drag across the lit line */
 const inLit=node=>{const s=cur&&O.STEPS[cur.index];if(!s||cur.done||cur.hidden)return null;const t=findTarget(s.target);return t&&t.el.contains(node)?s:null;};
 for(const type of ['click','input','change'])addEventListener(type,e=>{const s=inLit(e.target);if(!s)return;
  if(s.act==='click'&&type==='click'||s.act==='change'&&type!=='click')setTimeout(()=>{if(cur&&O.STEPS[cur.index]===s)cur.did=true;},0);},true);
 let downAt=null;
 addEventListener('pointerdown',e=>{downAt=inLit(e.target)?.act==='select'?[e.clientX,e.clientY]:null;},true);
 addEventListener('pointerup',e=>{if(downAt&&cur&&Math.hypot(e.clientX-downAt[0],e.clientY-downAt[1])>=16)cur.dragged=true;downAt=null;},true);
 /* the menu hotkey: the native bridge sends 'hotkey' (bootstrap.js calls this), or the page sees the key itself when the bridge does not hold it */
 window.__megulitTourHotkey=()=>{if(cur)cur.byKey++;};
 addEventListener('keydown',e=>{if(!cur||e.repeat)return;const want=O.hotkey('menu').toLowerCase().split('+'),key=want.pop(),mods={alt:e.altKey,ctrl:e.ctrlKey,shift:e.shiftKey};
  if(want.every(m=>mods[m])&&String(e.code).toLowerCase()==='key'+key)cur.byKey++;},true);
 function start({auto=false,progress}={}){
  if(document.body.classList.contains('megulit-style-probing'))return false;
  if(cur)end({keepMenu:true});
  cur={index:0,auto,opened:false,done:false,byKey:0,settle:0,was:null,doneSteps:new Set(progress?.done),root:build(),tick:setInterval(()=>{
   /* a calibration capture reads the screen: the tour is not drawn while it runs */
   const probing=document.body.classList.contains('megulit-style-probing');if(probing!==!!cur.hidden){cur.hidden=probing;cur.root.style.display=probing?'none':'';window.__megulitHitRegionsRefresh?.(true);}
   if(probing)return;
   const s=O.STEPS[cur.index];if(cur.settle<16){cur.settle++;settle(s);}
   if(s.leave==='restore'&&cur.was===null){const i=findTarget(s.target)?.el.querySelector('input[type=checkbox]');if(i)cur.was=i.checked;}
   check();place();},120)};
  if(!reduce?.matches){cur.root.animate?.([{opacity:0},{opacity:1}],{duration:220,easing:'ease-out'});}
  if(!read().seen)write(O.seen(read()));
  go(progress?O.STEPS.findIndex(s=>s.id===progress.step):0);window.__megulitHitRegionsRefresh?.(true);return true;
 }
 function end({keepMenu=false}={}){
  if(!cur)return;leave();const c=cur;cur=null;clearInterval(c.tick);clearInterval(c.follow);c.root.remove();window.__megulitCapsule?.hold?.('');
  if(!keepMenu&&c.opened&&dialog())bridge().toggleGalMenu?.();
  window.__megulitHitRegionsRefresh?.(true);
 }
 /* the per-work first-run tip (game-style-sync-ui.js) speaks first; the tour waits until it is gone */
 function whenClear(fn,tries=0){if(document.querySelector('.megulit-first-run')&&tries<80){setTimeout(()=>whenClear(fn,tries+1),500);return;}fn();}
 let live=false;
 window.addEventListener('megulit-game-launch',e=>{
  live=true;const r=O.launch(read(),e.detail?.identity);if(r.state.last!==read().last||r.show)write(r.state);
  if(r.show)setTimeout(()=>whenClear(()=>{
   const state=read(),auto=r.counted!==false;
   if(state.last!==r.state.last||auto&&(state.stopped||cur))return;
   start({auto,progress:auto?state.progress:r.from?{step:r.from,done:[]}:null});
  }),900);
 });
 /* 再带我走一遍 from the main window (services/bridge.cjs onboarding_replay): now when a game is on, else at the next launch */
 /* 2026-12-12 from a topic of the tutorial: start at that topic's step (an id of O.STEPS) */
 bridge().onboardingReplay=step=>{const from=O.STEPS.some(s=>s.id===step)?step:'';if(live&&start({progress:from?{step:from,done:[]}:null}))return;write(O.replay(read(),from));};
 /* 教程 in the Alt+T header */
 function paintDot(){const b=document.getElementById('mg-menu-tour');if(!b)return;if(read().seen)delete b.dataset.new;else b.dataset.new='';}
 function headerButton(){const head=document.querySelector('.megulit-cn-dialog .megulit-menu-header');if(!head||head.querySelector('#mg-menu-tour'))return;
  const b=document.createElement('button');b.type='button';b.id='mg-menu-tour';b.className='megulit-menu-tour';b.dataset.noI18n='';
  b.innerHTML='<span></span>';b.querySelector('span').textContent=w('again');b.title=w('againTip');b.setAttribute('aria-label',w('againTip'));
  b.onclick=e=>{e.preventDefault();e.stopPropagation();start();};head.insertBefore(b,head.querySelector('.megulit-menu-close'));paintDot();
  /* 2026-12-15 the header's title stops before this button: its width changes with the language (教程 / Tutorial / チュートリアル),
     so the room it takes from the header's right edge is handed to the header as --megulit-head-end (controls-b.js). offsetWidth
     ignores the menu's open animation scale. */
  const fit=()=>{
   if(!b.isConnected||b.closest('[data-surface-pending]'))return;
   const right=parseFloat(getComputedStyle(b).right);
   if(b.offsetWidth&&right>=0)head.style.setProperty('--megulit-head-end',Math.ceil(right+b.offsetWidth+12)+'px');else head.style.removeProperty('--megulit-head-end');
  };
  if(window.ResizeObserver)new ResizeObserver(fit).observe(b);fit();}
 new MutationObserver(headerButton).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});headerButton();
 window.addEventListener('megulit-language-change',()=>{const b=document.getElementById('mg-menu-tour');if(b){b.querySelector('span').textContent=w('again');b.title=w('againTip');b.setAttribute('aria-label',w('againTip'));}if(cur)paint();});
 window.addEventListener('megulit-hotkeys-changed',()=>{if(cur)paint();});
 window.addEventListener('resize',()=>place());
 /* show: a step as it looks once its act is done or before (tools/onboarding-shots.cjs) */
 window.__megulitTour={start,end,show:(i,done)=>{if(!cur)return;go(i);if(done){cur.done=true;cur.doneSteps.add(O.STEPS[i].id);cur.settle=0;paint();}},state:()=>cur?{index:cur.index,step:O.STEPS[cur.index].id,auto:cur.auto,done:cur.done}:null};
})();
