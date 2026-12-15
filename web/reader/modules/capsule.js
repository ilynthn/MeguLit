/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 2026-11-26 (issue #1138, user: 「alt+t菜单优先屏幕上面居中的灵动设计 并且三个风格可以自选 三个全部继续深度优化」): a resident
   capsule over the game that opens and closes the Alt+T menu and its quick area. Three styles, chosen in Alt+T 外观, default A:
   A  顶部灵动岛  top centre; the brand pill grows sideways into the quick bar under the pointer and shrinks back; drag along the top
   B  侧边竖条    a rail on the left or right edge with the quick keys; it widens to show labels; drag up/down, drop on the other half to switch side
   C  角落圆点    a faint dot in a corner; click unfolds a card of shortcuts and the 常驻 switch; drops snap to the nearest corner
   One mechanism for all three: the surface is laid out at its open size once and a clip-path morphs between the open shape, the
   resting shape and the idle shape (transform/opacity/clip only, never layout). The painted and clickable area (the overlay window
   region, interaction.js) follows the state: it grows before an opening animation and shrinks after a closing one, so nothing is clipped.
   Positions avoid the reading layer and the game's dialogue (no overlap with Japanese/Chinese lines, choices, the lookup card or the
   menu) and only move back to the chosen spot after it has stayed free for a while, so the capsule does not jump line by line.
   Preferences live in localStorage 'megulit-capsule' and its per-work keys: personal, never part of a seed or a shared diff.
   Mouse-hiding games (#1144): the capsule is a normal hit region, so the pointer gate relays its clicks and does not let them
   advance the game; opening the menu from it frees the clipped cursor like Alt+T does.
   2026-11-28 (owner, beta test on ISLAND: 「胶囊要能拖出去，放在游戏窗口外面」): dropping the capsule with its handle outside the
   game's client area floats it there (prefs.out, overlay px). It uses the mechanism the Alt+T menu already uses to sit beyond the
   game: the overlay spans the desktop while bound and only its region follows what is painted, so no extra window, no focus
   change. A floating capsule keeps its desktop spot when the game moves, hides and comes back with the overlay (game minimised,
   another app in front), and docks again when dragged back onto the game or via Alt+T → 外观 → 收回游戏窗口. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api.core;else try{api.install(root);}catch(error){console.error('capsule',error);}})(typeof window==='object'?window:this,function(){
 'use strict';
 const KEY='megulit-capsule',STYLES=['a','b','c'],CORNERS=['tl','tr','br','bl'];
 const TOP=10,EDGE=10,PAD=10,STEP=8;
 const SCALE=[75,150],OPACITY=[20,100];
 const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
 const num=(v,d,lo,hi)=>v===null||v===''||v===undefined||!Number.isFinite(Number(v))?d:clamp(Number(v),lo,hi);
 function clean(value){
  const o=value&&typeof value==='object'?value:{};
  return {on:o.on!==false,style:STYLES.includes(o.style)?o.style:'a',a:{x:num(o.a?.x,.5,0,1)},b:{side:o.b?.side==='left'?'left':'right',y:num(o.b?.y,.42,0,1)},c:{corner:CORNERS.includes(o.c?.corner)?o.c.corner:'tl'},
   out:{on:o.out?.on===true,x:num(o.out?.x,0,0,1e5),y:num(o.out?.y,0,0,1e5)}};
 }
 function appearance(value={},layout={}){
  const percent=(v,k,lo,hi)=>Math.round(num(v,num(layout[k],100,lo,hi),lo,hi));
  return {scale:percent(value.scale,'capsuleScale',...SCALE),opacity:percent(value.opacity,'capsuleOpacity',...OPACITY),
   expand:(['click','hover'].includes(value.expand)?value.expand:layout.capsuleExpand)==='click'?'click':'hover'};
 }
 /* the handle counts as outside the game once its centre leaves the game's client area */
 const outside=(r,game)=>{const cx=r.x+r.w/2,cy=r.y+r.h/2;return cx<game.x||cy<game.y||cx>game.x+game.w||cy>game.y+game.h;};
 /* floating: the wanted top-left of the handle, kept on the overlay (the desktop); the open shape {w,h,ax,ay} stays on it too */
 function placeOut(want,size,screen,open){
  const fit=(v,lo,hi)=>clamp(v,lo,Math.max(lo,hi));
  let x=fit(want.x,EDGE,screen.w-EDGE-size.w),y=fit(want.y,EDGE,screen.h-EDGE-size.h);
  if(open){x=fit(x-open.ax,EDGE,screen.w-EDGE-open.w)+open.ax;y=fit(y-open.ay,EDGE,screen.h-EDGE-open.h)+open.ay;}
  return {x,y,fits:true,out:true};
 }
 const overlaps=(r,obs)=>obs.some(o=>r.x<o.x+o.w&&r.x+r.w>o.x&&r.y<o.y+o.h&&r.y+r.h>o.y);
 /* floating on a page that has its own controls (books, comics, the daily paper; 2026-12-04: the pill sat on 全屏阅读 / 返回书籍 in the
    comic menu and on a row of 今日热词): the free spot nearest to the wanted one, searched outward in STEP px over the whole area.
    The wanted spot itself is returned while it is free, and also when nothing is free.
    open {w,h,ax,ay} is the open shape around the handle, as in placeOut: the search stays where that whole shape is on the area
    too, so the quick bar of a pill that moved aside is not cut off by the window edge when it opens. */
 function placeClear(want,size,screen,obs,open){
  const span=(total,own,full,at)=>{const lo=EDGE+(full?Math.max(0,at):0),hi=Math.min(total-EDGE-own,full?Math.max(EDGE,total-EDGE-full)+at:Infinity);return [lo,Math.max(lo,hi)];};
  const [lx,hx]=span(screen.w,size.w,open?.w,open?.ax||0),[ly,hy]=span(screen.h,size.h,open?.h,open?.ay||0),free=(x,y)=>!overlaps({x,y,w:size.w,h:size.h},obs);
  if(!obs.length||free(want.x,want.y))return want;
  let best=null,dist=Infinity;
  const xs=new Set([lx,hx]),ys=new Set([ly,hy]);
  for(let x=want.x;x>=lx;x-=STEP)xs.add(x);for(let x=want.x;x<=hx;x+=STEP)if(x>=lx)xs.add(x);
  for(let y=want.y;y>=ly;y-=STEP)ys.add(y);for(let y=want.y;y<=hy;y+=STEP)if(y>=ly)ys.add(y);
  for(const x of [...xs])if(x>hx)xs.delete(x);for(const y of [...ys])if(y>hy)ys.delete(y);
  for(const y of ys){const dy=(y-want.y)*(y-want.y);if(dy>=dist)continue;for(const x of xs){const d=dy+(x-want.x)*(x-want.x);if(d<dist&&free(x,y)){dist=d;best={x,y};}}}
  return best||want;
 }
 /* nearest free spot along one axis, scanning outward from the wanted one in STEP px */
 function scan(want,lo,hi,rectAt,obs){
  if(hi<lo)return null;const start=clamp(want,lo,hi);
  for(let d=0;d<=hi-lo+STEP;d+=STEP)for(const c of d?[start-d,start+d]:[start]){if(c<lo-.5||c>hi+.5)continue;const v=clamp(c,lo,hi);if(!overlaps(rectAt(v),obs))return v;}
  return null;
 }
 /* A: x = wanted centre of the resting pill; returns the pill's top-left */
 function placeA(want,size,view,obs){
  const lo=EDGE+size.w/2,hi=view.w-EDGE-size.w/2,rect=c=>({x:c-size.w/2,y:size.y,w:size.w,h:size.h});
  const c=scan(want,lo,hi,rect,obs);const x=(c===null?clamp(want,lo,Math.max(lo,hi)):c)-size.w/2;
  return {x,y:size.y,fits:c!==null};
 }
 /* B: the rail sits EDGE px from its side; y = wanted centre; tries the other side before giving up */
 function placeB(side,want,size,view,obs){
  for(const s of [side,side==='left'?'right':'left']){
   const x=s==='left'?EDGE:view.w-EDGE-size.w,lo=EDGE+size.h/2,hi=view.h-EDGE-size.h/2;
   const c=scan(want,lo,hi,v=>({x,y:v-size.h/2,w:size.w,h:size.h}),obs);
   if(c!==null)return {side:s,x,y:c-size.h/2,fits:true};
  }
  return {side,x:side==='left'?EDGE:view.w-EDGE-size.w,y:clamp(want,EDGE+size.h/2,Math.max(EDGE+size.h/2,view.h-EDGE-size.h/2))-size.h/2,fits:false};
 }
 const cornerXY=(corner,size,view)=>({x:corner[1]==='l'?EDGE:view.w-EDGE-size.w,y:corner[0]==='t'?EDGE:view.h-EDGE-size.h});
 /* C: the chosen corner, then the corners next to it, the opposite one last */
 function placeC(corner,size,view,obs){
  const i=CORNERS.indexOf(corner),order=[corner,CORNERS[(i+1)%4],CORNERS[(i+3)%4],CORNERS[(i+2)%4]];
  for(const c of order){const p=cornerXY(c,size,view);if(!overlaps({...p,...size},obs))return {corner:c,...p,fits:true};}
  return {corner,...cornerXY(corner,size,view),fits:false};
 }
 const snapCorner=(cx,cy,view)=>(cy<view.h/2?'t':'b')+(cx<view.w/2?'l':'r');
 const sideOf=(cx,view)=>cx<view.w/2?'left':'right';
 const clip=(g,r)=>`inset(${r.y}px ${g.w-r.x-r.w}px ${g.h-r.y-r.h}px ${r.x}px round ${r.r}px)`;
 /* where a drag ends: back into the game (style rules apply) or floating at the dropped spot */
 function dropAt(r,game,screen){
  if(!outside(r,game))return {out:false};
  const p=placeOut({x:r.x,y:r.y},{w:r.w,h:r.h},screen);return {out:true,x:Math.round(p.x),y:Math.round(p.y)};
 }
 /* 2026-11-28 (owner, P0: 「隐藏了alt+t胶囊所有功能就全部隐藏了」, 「常驻显示开关也无法打开」): the capsule's own button used to
    toggle the whole overlay cover (Alt+H), which also took the hook out of the translation route, and 常驻 could not bring it back
    while the cover was off. Now prefs.on is the one state behind 常驻 and the tuck button: tucking only folds the capsule into a
    faint handle, the whole-layer hide stays on Alt+H (and the labelled row in the corner card), and turning the capsule on
    also brings a hidden cover back so it is really seen. */
 function press(prefs,act,ctx={}){
  if(act==='fold')return {prefs:{...prefs,on:false},send:null};
  if(act==='unfold')return {prefs:{...prefs,on:true},send:ctx.coverHidden?{type:'galToggleCover'}:null};
  if(act==='cover')return {prefs,send:{type:'galToggleCover'}};
  return {prefs,send:null};
 }
 const shownAs=(prefs,ctx={})=>prefs.on||ctx.menu||ctx.held?'capsule':'handle';
 const core={KEY,STYLES,CORNERS,TOP,EDGE,PAD,clean,appearance,press,shownAs,overlaps,placeA,placeB,placeC,placeOut,placeClear,outside,dropAt,snapCorner,sideOf,clip};

 function install(window){
  const document=window.document;
  if(!document.documentElement||!document.body){document.addEventListener('DOMContentLoaded',()=>install(window),{once:true});return;}
  if(window.__megulitCapsule)return;
  let localStorage;try{localStorage=window.localStorage;}catch{const m=new Map();localStorage={getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>{m.set(k,String(v));}};}
  const bridge=()=>window.__megulitChinese||{};
  const IDLE_MS=2600,FIRST_IDLE_MS=4200,INTENT_MS=110,GRACE_MS=380,CARD_GRACE_MS=1400,DRAG_PX=5,TICK_MS=500,SETTLE_TICKS=3;
  const MOTION={open:{duration:.42,ease:'expo.out'},close:{duration:.28,ease:'power3.out'},idle:{duration:.5,ease:'power2.out'},
   show:{duration:.22,ease:'power2.out',stagger:.026},hide:{duration:.1,ease:'power1.in'},snap:{duration:.4,ease:'expo.out'},slip:{duration:.14,ease:'power1.out'}};
  const IDLE_ALPHA={a:.62,b:.55,c:.5};
  const T={
   zh:{brand:'MeguLit',menuTip:'打开 / 收起 Alt+T 菜单\n按住拖动换位置，拖到游戏窗口外即外置',menuTipOut:'打开 / 收起 Alt+T 菜单\n已外置；拖回游戏画面即收回',translate:'翻译',text:'文字',calibrate:'校准',log:'记录',look:'外观',hide:'收起',learn:'学习',voice:'语音',menuTipHost:'打开 / 收起点读设置\n按住拖动换位置',setHintHost:'阅读页上的 MeguLit 入口：点它打开点读设置（翻译、词典、语音），按住拖动换位置',rowLearn:'词典与学习',rowTranslate:'翻译设置',
    logTip:'对话记录（L）',hideTip:'收起胶囊，只留一个半透明小把手；原文、注音、译文和点读照常工作。隐藏全部覆盖用 Alt+H',lookTip:'外观与胶囊设置',
    cardTitle:'快捷键',rowMenu:'打开设置菜单',rowHide:'显示 / 隐藏全部覆盖',rowLog:'对话记录',rowText:'文字设置',rowCal:'校准位置',pin:'常驻显示',
    pinOff:'已收起成小把手：指上去变清楚，点一下展开',handleTip:'MeguLit 胶囊已收起：点一下展开',
    setTitle:'快捷胶囊',setHint:'按住胶囊可拖动，也能拖到游戏窗口外。展开后点 MeguLit 开关 Alt+T 菜单',setOut:'已外置到游戏窗口外',setOutHint:'位置会记住；游戏最小化时一起隐藏，恢复时回来',dock:'收回游戏窗口',setOn:'常驻显示',setOnHint:'关闭后只留一个可点击的小把手，文字和点读照常使用',
    scale:'胶囊大小',opacity:'平时不透明度',align:'顶部位置',left:'靠左',centre:'居中',right:'靠右',expand:'展开方式',hover:'悬停',click:'点击',
    clickHint:'点击展开快捷区，再点 MeguLit 打开菜单',setStyle:'样式',styleA:'顶部灵动岛',styleB:'侧边竖条',styleC:'角落圆点',
    descA:'平时缩成一条细线，可沿顶部左右拖动',descB:'沿侧边上下拖动，拖过画面中线可换边',
    descC:'角落半透明小圆点，几乎不挡画面；点开看快捷键和常驻开关，拖到四个角之一',reset:'位置复原'},
   en:{brand:'MeguLit',menuTip:'Open / close the Alt+T menu\nDrag to move; drop it outside the game window to float it there',menuTipOut:'Open / close the Alt+T menu\nFloating; drag it back onto the game to dock it',translate:'Translate',text:'Text',calibrate:'Calibrate',log:'Log',look:'Look',hide:'Tuck',learn:'Study',voice:'Voice',menuTipHost:'Open / close the lookup settings\nDrag to move',setHintHost:'MeguLit’s handle on the reading page: click it for the lookup settings (translation, dictionaries, voice), drag it to move',rowLearn:'Dictionaries & study',rowTranslate:'Translation settings',
    logTip:'Dialogue log (L)',hideTip:'Tuck the capsule into a faint handle; text, readings, translation and lookup keep working. Alt+H hides every overlay',lookTip:'Appearance and capsule settings',
    cardTitle:'Shortcuts',rowMenu:'Open the settings menu',rowHide:'Show / hide all overlays',rowLog:'Dialogue log',rowText:'Text settings',rowCal:'Calibrate position',pin:'Always show',
    pinOff:'Tucked into a small handle: point at it to see it, click to open',handleTip:'MeguLit capsule tucked away: click to open',
    setTitle:'Quick capsule',setHint:'Drag the capsule to move it, even outside the game. Click MeguLit on the expanded bar to toggle the Alt+T menu',setOut:'Floating outside the game window',setOutHint:'The spot is remembered. It hides while the game is minimised and comes back with it',dock:'Dock in the game',setOn:'Always show',setOnHint:'When off, a small clickable handle remains. Text and lookup stay available',
    scale:'Capsule size',opacity:'Resting opacity',align:'Top position',left:'Left',centre:'Center',right:'Right',expand:'Expand on',hover:'Hover',click:'Click',
    clickHint:'Click to expand, then click MeguLit to open the menu',setStyle:'Style',styleA:'Top island',styleB:'Side rail',styleC:'Corner dot',
    descA:'Shrinks to a line when idle. Drag along the top edge',descB:'Drag along the edge or across the middle to switch sides',
    descC:'A faint dot in a corner; click for the shortcuts and the always-show switch. Drops into any of the four corners',reset:'Reset position'},
   ja:{brand:'MeguLit',menuTip:'Alt+T メニューを開く / 閉じる\nドラッグで移動。ゲーム画面の外に置くと独立表示',menuTipOut:'Alt+T メニューを開く / 閉じる\n独立表示中。ゲーム画面へ戻すと格納',translate:'翻訳',text:'文字',calibrate:'校正',log:'履歴',look:'外観',hide:'しまう',learn:'学習',voice:'音声',menuTipHost:'タップ辞書の設定を開く / 閉じる\nドラッグで移動',setHintHost:'読書画面上の MeguLit の入口。クリックでタップ辞書の設定（翻訳・辞書・音声）、ドラッグで移動',rowLearn:'辞書と学習',rowTranslate:'翻訳の設定',
    logTip:'バックログ（L）',hideTip:'カプセルを半透明の小さなつまみにしまいます。原文・ルビ・訳文・タップ辞書はそのまま使えます。全体を隠すのは Alt+H',lookTip:'外観とカプセルの設定',
    cardTitle:'ショートカット',rowMenu:'設定メニューを開く',rowHide:'表示 / 非表示を切り替え',rowLog:'バックログ',rowText:'文字の設定',rowCal:'位置の校正',pin:'常に表示',
    pinOff:'小さなつまみにしまいました。ポインタを合わせると表示、クリックで展開',handleTip:'MeguLit カプセル（しまい中）：クリックで展開',
    setTitle:'クイックカプセル',setHint:'ドラッグでゲーム画面の外にも移動できます。展開後に MeguLit を押すと Alt+T メニューを開閉できます',setOut:'ゲームウィンドウの外に表示中',setOutHint:'位置は記憶されます。ゲームを最小化すると一緒に隠れ、戻すと再表示',dock:'ゲーム画面に戻す',setOn:'常に表示',setOnHint:'オフにすると小さなつまみだけが残ります。文字とタップ辞書はそのまま使えます',
    scale:'カプセルの大きさ',opacity:'通常時の不透明度',align:'上部の位置',left:'左寄せ',centre:'中央',right:'右寄せ',expand:'展開方法',hover:'ホバー',click:'クリック',
    clickHint:'クリックで展開し、MeguLit を押すとメニューが開きます',setStyle:'スタイル',styleA:'トップアイランド',styleB:'サイドレール',styleC:'コーナードット',
    descA:'普段は細い線になります。画面上部を左右にドラッグできます',descB:'画面の端を上下にドラッグできます。中央を越えると反対側に移動します',
    descC:'隅の半透明の小さな点。クリックでショートカットと常駐スイッチ。四隅のどこかへ吸着',reset:'位置を戻す'}};
  /* 2026-11-27 the words name the default keys (Alt+T, Alt+H, L for the log); shown with the keys chosen in 热键 (web/hotkeys.js) */
  const t=k=>{const v=(T[window.__megulitI18n?.get?.()]||T.zh)[k]??T.zh[k];return typeof v==='string'&&window.MeguHotkeys?window.MeguHotkeys.localize(v.replace(/（L）|\(L\)/,m=>m.replace('L','Alt+L'))):v;};
  /* the key of an action as the capsule writes it: 'Alt T'; '' when the action has no key */
  const keyOf=(action,fallback)=>{const H=window.MeguHotkeys;if(!H)return fallback;return H.get(action)?H.display(action).replace(/\+/g,' '):'';};
  const GLYPH={zh:{translate:'译',text:'字',calibrate:'校',log:'记',hide:'收',learn:'学',voice:'声',look:'观'},ja:{translate:'訳',text:'字',calibrate:'校',log:'履',hide:'収',learn:'学',voice:'声',look:'観'},en:{translate:'Tr',text:'Aa',calibrate:'Ca',log:'Lg',hide:'Tk',learn:'St',voice:'Vo',look:'Lk'}};
  const glyph=k=>(GLYPH[window.__megulitI18n?.get?.()]||GLYPH.zh)[k];
  let gsap=window.gsap||null;const reduce=window.matchMedia('(prefers-reduced-motion: reduce)');
  const loadGsap=()=>{if(gsap||loadGsap.p)return;loadGsap.p=1;const s=document.createElement('script');s.src=new URL('../vendor/gsap.min.js',document.baseURI).href;s.async=true;
   s.onload=()=>{gsap=window.gsap||null;};s.onerror=()=>{loadGsap.p=0;};document.head.append(s);};
  const animated=()=>!!gsap&&!reduce.matches;

  /* 2026-12-04 (owner: 「给文库还有漫画都加个同款灵动岛小胶囊，放在右下角或者别的不会误触的位置」): the same capsule on another host
     (web/reader/library-bootstrap.js sets window.__megulitReaderHost). The host has its own place for it, so its position is kept
     under the host's key and never moves the capsule over the game: host.home is where it sits until dragged (bottom right),
     host.visible() says when a book is open, host.area() is the part of the window it may use. It is always free-floating there
     (prefs.out): there is no game window to dock in. Buttons that need a game (校准, 记录, Alt+H) are left out. */
  const host=window.__megulitReaderHost?.capsule||null,STORE=host?.key||KEY,home=()=>clean(host?.home||{});
  // The original key remains the starting point for works without personal settings. Like the
  // library key, each work key is local to this reader and never exported as an engine/game diff.
  const defaults=()=>window.MeguLitProfile?.data?.layout??window.__megulitReaderLayout;
  const normalize=value=>host?clean(value):{...clean(value),...appearance(value,defaults())};
  let work=host?'':bridge().gameProfileKey?.()||'';
  const storeKey=()=>work?STORE+':'+work:STORE;
  function readPrefs(){
   let saved;
   try{saved=JSON.parse(localStorage.getItem(storeKey())||(work&&localStorage.getItem(STORE))||'null');}catch{}
   const p=normalize(saved||home());if(host)p.out.on=true;return p;
  }
  let prefs=readPrefs(),committed=prefs;
  function writePrefs(value){
   try{localStorage.setItem(storeKey(),JSON.stringify(value));committed=value;}catch{}
  }
  const drafting=()=>!host&&!!bridge().gameProfileKey&&!!openDialog();
  function save(){if(!drafting())writePrefs(prefs);else window.__megulitStyleSyncPaint?.();}
  const settings=host?null:{
   dirty:()=>prefs!==committed&&JSON.stringify(prefs)!==JSON.stringify(committed),
   load(key){work=key;committed=readPrefs();if(this.dirty())setPrefs(committed,{restore:true,relayout:true});},
   cancel(){if(this.dirty())setPrefs(committed,{restore:true,relayout:true});},
   draft(){return this.dirty()?{work,prefs}:null;},
   commit(draft){if(draft&&draft.work===work)writePrefs(draft.prefs);}
  };

  const DIAMOND='<svg class="mg-cap-sigil" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 .8 11.2 6 6 11.2.8 6Z"/></svg>';
  const css=String.raw`
#mg-cap{--ink:#f0e5da;--ink2:#b8a69a;--ink3:#8f8178;--plate:rgba(22,16,18,.93);--tint:rgba(240,229,218,.09);--tint2:rgba(240,229,218,.16);--red:#c8323c;--red-ink:#ff8a90;--gold:#d6a434;--cap-fast:.15s;--cap-mid:.22s;--cap-ease-out:cubic-bezier(.19,1,.22,1);
 position:fixed;left:0;top:0;width:0;height:0;z-index:2147481500;font:500 12.5px/1 "Microsoft YaHei UI","Yu Gothic UI","Segoe UI",sans-serif;color:var(--ink);
 -webkit-font-smoothing:antialiased;letter-spacing:.04em;font-variant-numeric:tabular-nums;user-select:none;-webkit-user-select:none;-webkit-app-region:no-drag}
#mg-cap[hidden]{display:none!important}
#mg-cap .mg-cap-hit{position:fixed;left:0;top:0;width:0;height:0;background:transparent;pointer-events:auto}
#mg-cap .mg-cap-b{position:fixed;left:0;top:0;pointer-events:none;filter:drop-shadow(0 0 .6px rgba(240,229,218,.34)) drop-shadow(0 3px 7px rgba(0,0,0,.46))}
#mg-cap .mg-cap-s{position:relative;pointer-events:auto;transform-origin:0 0;scale:var(--cap-scale,none);background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,0) 58%),var(--plate);touch-action:none}
#mg-cap :is(button,label){font:inherit;color:inherit;letter-spacing:inherit}
#mg-cap button{appearance:none;border:0;margin:0;background:transparent;cursor:var(--mg-cursor-pointer,pointer);position:relative;display:inline-flex;align-items:center;gap:7px;white-space:nowrap;
 transition-property:background-color,color,transform;transition-duration:var(--cap-fast);transition-timing-function:ease-out}
#mg-cap button:not(.mg-cap-brand):hover{background:var(--tint)}
#mg-cap button:active{transform:scale(.96)}
#mg-cap button:focus-visible,#mg-cap input:focus-visible{outline:1px solid rgba(214,164,52,.55);outline-offset:1px}
#mg-cap.mg-cap-dragging button:active{transform:none}
#mg-cap.mg-cap-dragging,#mg-cap.mg-cap-dragging *{cursor:var(--mg-cursor-grabbing,grabbing)!important}
#mg-cap[data-folded] .mg-cap-b{transition:opacity .18s ease-out}
#mg-cap[data-folded]:hover .mg-cap-b{opacity:1!important}
#mg-cap[data-folded] .mg-cap-hit{cursor:var(--mg-cursor-pointer,pointer)}
#mg-cap.mg-cap-outside .mg-cap-s{box-shadow:inset 0 0 0 1px rgba(214,164,52,.55)}
#mg-cap .mg-cap-sigil{width:9px;height:9px;flex:none;fill:var(--red)}
#mg-cap kbd{font:600 10.5px/1 "Cascadia Mono",Consolas,"Microsoft YaHei UI",monospace;letter-spacing:0;padding:3px 5px 2px;border-radius:5px;background:var(--tint);color:var(--ink2);box-shadow:inset 0 -1px 0 rgba(0,0,0,.35)}
#mg-cap [data-active]{color:var(--red-ink)}
#mg-cap :is(.mg-cap-g,[data-style=b] .mg-cap-s)>[data-active]::before{content:'';position:absolute;left:50%;bottom:3px;width:4px;height:4px;margin-left:-2px;background:var(--red);transform:rotate(45deg)}
#mg-cap:not([data-state=open]) [data-show=open]{pointer-events:none}
#mg-cap[data-state=idle] [data-show]:not([data-show~=idle]){pointer-events:none}
/* A: brand centred between two equal groups, so the pill stays put while the island grows to both sides */
#mg-cap[data-style=a] .mg-cap-s{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;height:44px;padding:0 6px;box-sizing:border-box}
#mg-cap[data-style=a] .mg-cap-g{display:flex;gap:2px}
#mg-cap[data-style=a] .mg-cap-g:first-child{justify-content:flex-end;padding-right:4px}
#mg-cap[data-style=a] .mg-cap-g:last-child{justify-content:flex-start;padding-left:4px}
#mg-cap[data-style=a] .mg-cap-g button{height:32px;padding:0 11px;border-radius:16px;color:var(--ink2)}
#mg-cap[data-style=a] .mg-cap-g button:hover{color:var(--ink)}
#mg-cap[data-style=a] :is(.mg-cap-g button,.mg-cap-brand)::after{content:'';position:absolute;inset:-6px 0}
#mg-cap[data-style=a] .mg-cap-brand{height:32px;padding:0 6px 0 13px;border-radius:16px;gap:8px;font-weight:600;letter-spacing:.06em;cursor:var(--mg-cursor-grab,grab)}
#mg-cap[data-style=a] .mg-cap-brand[data-active] kbd{background:rgba(200,50,60,.28);color:var(--ink)}
#mg-cap[data-style=a] .mg-cap-sep{width:1px;height:14px;align-self:center;background:var(--tint2);margin:0 4px}
/* B: one column of 40 px keys; labels sit on the inner side and only show while it is open */
#mg-cap[data-style=b] .mg-cap-s{display:flex;flex-direction:column;gap:2px;padding:4px;border-radius:24px;box-sizing:border-box}
#mg-cap[data-style=b] .mg-cap-s button{height:40px;padding:0;border-radius:20px;display:grid;grid-template-columns:40px auto;align-items:center;justify-items:start;gap:0;color:var(--ink2)}
#mg-cap[data-style=b][data-side=right] .mg-cap-s button{grid-template-columns:auto 40px;justify-items:end}
#mg-cap[data-style=b] .mg-cap-s button:hover{color:var(--ink)}
#mg-cap[data-style=b] .mg-cap-k{width:40px;height:40px;display:grid;place-items:center;font-size:14px;font-weight:600;letter-spacing:0}
#mg-cap[data-style=b] .mg-cap-l{padding:0 14px 0 2px;font-size:12.5px}
#mg-cap[data-style=b][data-side=right] .mg-cap-l{order:-1;padding:0 2px 0 14px}
#mg-cap[data-style=b] .mg-cap-l kbd{margin-left:6px}
#mg-cap[data-style=b] .mg-cap-brand{cursor:var(--mg-cursor-grab,grab)}
#mg-cap[data-style=b] .mg-cap-brand .mg-cap-sigil{width:12px;height:12px}
#mg-cap[data-style=b] [data-active]::before{left:auto;right:6px;bottom:auto;top:50%;margin:-2px 0 0}
#mg-cap[data-style=b][data-side=right] [data-active]::before{right:auto;left:6px}
#mg-cap[data-style=b] .mg-cap-sep{height:1px;margin:2px 10px;background:var(--tint2)}
/* C: a 32 px dot that unfolds into a card from its own corner */
#mg-cap[data-style=c] .mg-cap-s{width:264px;border-radius:16px;box-sizing:border-box;padding:6px}
#mg-cap[data-style=c] .mg-cap-dot{position:absolute;width:32px;height:32px;display:grid;place-items:center;z-index:2;border-radius:16px;cursor:var(--mg-cursor-grab,grab)}
#mg-cap[data-style=c] .mg-cap-dot .mg-cap-sigil{width:11px;height:11px}
#mg-cap[data-style=c][data-v=t] .mg-cap-dot{top:0}#mg-cap[data-style=c][data-v=b] .mg-cap-dot{bottom:0}
#mg-cap[data-style=c][data-h=l] .mg-cap-dot{left:0}#mg-cap[data-style=c][data-h=r] .mg-cap-dot{right:0}
#mg-cap[data-style=c] .mg-cap-card{display:flex;flex-direction:column;gap:1px}
#mg-cap[data-style=c][data-v=b] .mg-cap-card{flex-direction:column-reverse}
#mg-cap[data-style=c] .mg-cap-head{height:32px;margin:-6px 0 0;display:flex;align-items:center;gap:8px;font-weight:600;letter-spacing:.06em;padding:0 8px}
#mg-cap[data-style=c][data-v=b] .mg-cap-head{margin:0 0 -6px}
#mg-cap[data-style=c][data-h=l] .mg-cap-head{padding-left:32px}#mg-cap[data-style=c][data-h=r] .mg-cap-head{padding-right:32px;flex-direction:row-reverse}
#mg-cap[data-style=c] .mg-cap-head small{font:inherit;font-weight:400;color:var(--ink3);letter-spacing:.04em}
#mg-cap[data-style=c] .mg-cap-card button{height:38px;width:100%;padding:0 10px;border-radius:10px;justify-content:flex-start;gap:10px;color:var(--ink)}
#mg-cap[data-style=c] .mg-cap-card button :is(kbd,.mg-cap-go){width:48px;flex:none;text-align:center;box-sizing:border-box}
#mg-cap[data-style=c] .mg-cap-card button .mg-cap-go{color:var(--ink3);font-size:15px;line-height:1}
#mg-cap[data-style=c] .mg-cap-pin{height:38px;display:flex;align-items:center;justify-content:space-between;padding:0 10px;margin-top:3px;border-top:1px solid var(--tint);color:var(--ink2);cursor:var(--mg-cursor-pointer,pointer)}
#mg-cap[data-style=c][data-v=b] .mg-cap-pin{margin:0 0 3px;border-top:0;border-bottom:1px solid var(--tint)}
#mg-cap[data-style=c] .mg-cap-note{padding:2px 10px 6px;color:var(--red-ink);font-size:11.5px;line-height:1.5;text-wrap:pretty}
#mg-cap[data-style=c] .mg-cap-note:empty{display:none}
#mg-cap .mg-cap-switch,.mg-cap-set .mg-cap-switch{appearance:none;-webkit-appearance:none;flex:none;width:34px;height:20px;margin:0;border-radius:10px;background:rgba(240,229,218,.18);position:relative;
 cursor:var(--mg-cursor-pointer,pointer);transition:background-color var(--cap-mid,.22s) ease-out}
:is(#mg-cap,.mg-cap-set) .mg-cap-switch::after{content:'';position:absolute;left:3px;top:3px;width:14px;height:14px;border-radius:7px;background:#f0e5da;transition:transform var(--cap-mid,.22s) var(--cap-ease-out,ease-out)}
:is(#mg-cap,.mg-cap-set) .mg-cap-switch:checked{background:#c8323c}
:is(#mg-cap,.mg-cap-set) .mg-cap-switch:checked::after{transform:translateX(14px)}
.mg-cap-set{--cap-mid:.22s;--cap-ease-out:cubic-bezier(.19,1,.22,1);padding:18px 0 14px;margin:0;border-top:1px solid color-mix(in srgb,var(--theme-text,#eee) 9%,transparent)}
.megulit-cn-dialog .mg-cap-set h4,.mg-cap-set h4{margin:0 0 6px;font-size:15px;text-wrap:balance}
.mg-cap-set>small{display:block;margin:0 0 10px;color:var(--megulit-picture-muted,#b5b9c9);line-height:1.6;text-wrap:pretty}
.mg-cap-set .mg-cap-row{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:40px}
.mg-cap-set .mg-cap-row>span{display:flex;flex-direction:column;gap:3px}
.megulit-cn-dialog .mg-cap-set .mg-cap-row>span>b{font-size:14px;font-weight:500}
.mg-cap-set .mg-cap-row>span>small{color:var(--megulit-picture-muted,#b5b9c9);font-size:12px}
.mg-cap-set>.mg-subtabs{--mg-seg-cols:3}
.mg-cap-set>.mg-subtabs>button{display:flex!important;flex-direction:column;align-items:center;gap:6px;padding:9px 4px 8px!important}
.mg-cap-set .mg-subtabs>button svg{width:42px;height:26px;flex:none}
.mg-cap-set .mg-subtabs>button svg .scr{fill:none;stroke:currentColor;stroke-opacity:.45}
.mg-cap-set .mg-subtabs>button svg .cap{fill:currentColor}
.mg-cap-set .mg-subtabs>button svg .txt{fill:currentColor;opacity:.25}
.mg-cap-set .mg-subtabs>button[aria-selected=true] svg .cap{fill:var(--menu-accent,#e0495a)}
.mg-cap-set .mg-cap-desc{display:block;min-height:3.2em;margin:2px 0 6px;color:var(--megulit-picture-muted,#b5b9c9);line-height:1.6;text-wrap:pretty}
.mg-cap-set .mg-cap-reset{margin:0!important;padding:5px 12px!important;height:30px;border-radius:6px;cursor:pointer}
@media (prefers-reduced-motion:reduce){#mg-cap button,:is(#mg-cap,.mg-cap-set) .mg-cap-switch,:is(#mg-cap,.mg-cap-set) .mg-cap-switch::after{transition:none}#mg-cap button:active{transform:none}}
`;
  const style=document.createElement('style');style.id='megulit-capsule-style';style.textContent=css;document.head.append(style);
  /* geometry lives in a rule of its own: moving the capsule edits the CSSOM, not an attribute, so the page's mutation observers
     (hit regions, reader refresh) are not woken on every frame of a drag */
  const dyn=document.createElement('style');dyn.id='megulit-capsule-geometry';dyn.textContent='#mg-cap .mg-cap-b{}#mg-cap .mg-cap-hit{}';document.head.append(dyn);
  const [bodyRule,hitRule]=dyn.sheet.cssRules;
  const setBox=(rule,r)=>{rule.style.setProperty('left',Math.round(r.x)+'px');rule.style.setProperty('top',Math.round(r.y)+'px');if('w' in r){rule.style.setProperty('width',Math.round(r.w)+'px');rule.style.setProperty('height',Math.round(r.h)+'px');}};

  const rootEl=document.createElement('div');rootEl.id='mg-cap';rootEl.className='mg-cap';rootEl.hidden=true;rootEl.dataset.noI18n='';rootEl.setAttribute('role','toolbar');
  const hit=document.createElement('div');hit.className='mg-cap-hit';hit.setAttribute('aria-hidden','true');
  const wrap=document.createElement('div');wrap.className='mg-cap-b';
  const surface=document.createElement('div');surface.className='mg-cap-s';wrap.append(surface);rootEl.append(hit,wrap);document.body.append(rootEl);

  const cur={state:'',style:'',g:null,pos:null,place:null,want:null,settle:0,visible:false,hovered:false,tucked:false};
  let tl=null,timers={},drag=null,suppressClick=false,note='';
  const timer=(k,ms,fn)=>{clearTimeout(timers[k]);timers[k]=ms===null?0:setTimeout(()=>{timers[k]=0;fn();},ms);};
  /* the game's client area inside the overlay (the overlay covers the whole screen, a windowed game does not); the whole overlay when the host has not said yet */
  function view(){
   const W=window.innerWidth,H=window.innerHeight,i=bridge().galLayoutInfo?.(),dpr=window.devicePixelRatio||1,w=(Number(i?.clientWidth)||0)/dpr,h=(Number(i?.clientHeight)||0)/dpr;
   if(!(w>=320&&h>=240))return {x:0,y:0,w:W,h:H};
   const x=clamp((Number(i.clientX)||0)/dpr,0,W-1),y=clamp((Number(i.clientY)||0)/dpr,0,H-1);return {x,y,w:Math.min(w,W-x),h:Math.min(h,H-y)};
  }
  const openDialog=()=>document.querySelector('.megulit-cn-dialog[open]:not([data-leaving])');
  const send=m=>{try{window.__megulitTranslateRequest(JSON.stringify(m));}catch{}};

  const button=(act,html,title)=>{const b=document.createElement('button');b.type='button';b.dataset.act=act;b.innerHTML=html;if(title)b.dataset.mgTip=title;return b;};
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
  function build(){
   const s=prefs.style;cur.style=s;rootEl.dataset.style=s;surface.replaceChildren();
   rootEl.dataset.side=prefs.b.side;rootEl.dataset.v=prefs.c.corner[0];rootEl.dataset.h=prefs.c.corner[1];
   if(s==='a'){
    const left=document.createElement('div');left.className='mg-cap-g';left.dataset.show='open';
    const right=left.cloneNode();
    if(host){left.append(button('tab:translate',esc(t('translate'))),button('tab:learn',esc(t('learn'))),button('tab:voice',esc(t('voice'))));
     right.append(button('tab:misc',esc(t('look')),t('lookTip')),Object.assign(document.createElement('i'),{className:'mg-cap-sep'}),button('fold',esc(t('hide')),t('hideTip')));}
    else{left.append(button('tab:translate',esc(t('translate'))),button('tab:text',esc(t('text'))),button('tab:calibrate',esc(t('calibrate'))));
    right.append(button('log',esc(t('log')),t('logTip')),button('tab:misc',esc(t('look')),t('lookTip')),Object.assign(document.createElement('i'),{className:'mg-cap-sep'}),button('fold',esc(t('hide')),t('hideTip')));}
    const brand=button('menu',DIAMOND+'<span>'+esc(t('brand'))+'</span>'+(!host&&keyOf('menu','Alt T')?'<kbd>'+esc(keyOf('menu','Alt T'))+'</kbd>':''),t('menuTip'));brand.classList.add('mg-cap-brand');brand.dataset.show=host?'idle rest open':'rest open';
    surface.append(left,brand,right);
   }else if(s==='b'){
    const key=(act,glyph,label,k,title,show)=>{const b=button(act,'<span class="mg-cap-k">'+glyph+'</span><span class="mg-cap-l" data-show="open">'+esc(label)+(k?'<kbd>'+esc(k)+'</kbd>':'')+'</span>',title);b.dataset.show='rest open';return b;};
    const brand=key('menu',DIAMOND,t('brand'),host?'':keyOf('menu','Alt T'),t('menuTip'));brand.classList.add('mg-cap-brand');
    const sep=()=>{const i=document.createElement('i');i.className='mg-cap-sep';i.dataset.show='rest open';return i;};
    if(host)surface.append(brand,sep(),key('tab:translate',esc(glyph('translate')),t('translate')),key('tab:learn',esc(glyph('learn')),t('learn')),key('tab:voice',esc(glyph('voice')),t('voice')),sep(),
     key('tab:misc',esc(glyph('look')),t('look'),'',t('lookTip')),key('fold',esc(glyph('hide')),t('hide'),'',t('hideTip')));
    else surface.append(brand,sep(),key('tab:translate',esc(glyph('translate')),t('translate')),key('tab:text',esc(glyph('text')),t('text')),key('tab:calibrate',esc(glyph('calibrate')),t('calibrate')),sep(),
     key('log',esc(glyph('log')),t('log'),keyOf('log','L'),t('logTip')),key('fold',esc(glyph('hide')),t('hide'),'',t('hideTip')));
   }else{
    const dot=button('card',DIAMOND,t('menuTip'));dot.className='mg-cap-dot';dot.dataset.show='idle rest open';dot.setAttribute('aria-expanded','false');
    const card=document.createElement('div');card.className='mg-cap-card';card.dataset.show='open';
    const head=document.createElement('div');head.className='mg-cap-head';head.innerHTML='<span>'+esc(t('brand'))+'</span><small>'+esc(t('cardTitle'))+'</small>';
    const row=(act,key,label,go)=>{/* the default key is the marker: menu / cover / log show the key the user set (web/hotkeys.js) */if(key&&(act==='menu'||act==='cover'||act==='log'))key=keyOf(act,key).replace(/ /g,'+');return button(act,(go?'<span class="mg-cap-go">›</span>':key?'<kbd>'+esc(key)+'</kbd>':'')+'<span>'+esc(label)+'</span>');};
    const pin=document.createElement('label');pin.className='mg-cap-pin';pin.innerHTML='<span>'+esc(t('pin'))+'</span>';
    const sw=document.createElement('input');sw.type='checkbox';sw.className='mg-cap-switch';sw.setAttribute('role','switch');sw.checked=prefs.on;sw.dataset.capPin='';pin.append(sw);
    const msg=document.createElement('div');msg.className='mg-cap-note';msg.setAttribute('role','status');msg.textContent=note;
    if(host)card.append(head,row('menu','',t('rowMenu')),row('tab:translate','',t('rowTranslate'),true),row('tab:learn','',t('rowLearn'),true),pin,msg);
    else card.append(head,row('menu','Alt+T',t('rowMenu')),row('cover','Alt+H',t('rowHide')),row('log','L',t('rowLog')),row('tab:text','',t('rowText'),true),row('tab:calibrate','',t('rowCal'),true),pin,msg);
    surface.append(dot,card);
   }
   cur.g=null;cur.state='';paintTips();
  }
  /* the handle's tip says how to float or dock it; tips open toward the game, away from the edge the capsule sits on */
  function paintTips(){
   const tip=t(host?'menuTipHost':clickToOpen()&&cur.state!=='open'?'clickHint':prefs.out.on?'menuTipOut':'menuTip');for(const b of surface.querySelectorAll('[data-act=menu].mg-cap-brand,[data-act=card]'))b.dataset.mgTip=tip;
   const s=cur.style,side=s==='a'?'bottom':s==='b'?(rootEl.dataset.side==='right'?'left':'right'):(rootEl.dataset.h==='r'?'left':'right');
   rootEl.dataset.mgTipSide=host?(cur.pos&&cur.pos.y<window.innerHeight/2?'bottom':'top'):side;rootEl.toggleAttribute('data-out',prefs.out.on);
  }
  /* the open shape is the surface itself; rest and idle are rectangles inside it */
  function measure(){
   // Measure in unscaled CSS pixels, then keep layout, drag and hit regions in viewport pixels.
   // Clipping alone runs in the local coordinates of the scaled element.
   const box=surface.getBoundingClientRect(),s=cur.style,prior=cur.scale||1;
   const w=Math.ceil(box.width/prior-.0001),h=Math.ceil(box.height/prior-.0001);if(!w||!h)return null;
   const bounds=prefs.out.on?screen():view(),fit=Math.min((bounds.w-2*EDGE)/w,(bounds.h-2*EDGE)/h);
   const scale=host?1:Math.min(prefs.scale/100,Math.max(.1,fit));
   const g={w:w*scale,h:h*scale,scale,bounds,full:{x:0,y:0,w,h,r:s==='a'?22:s==='b'?24:16}};
   if(s==='a'){const b=surface.querySelector('.mg-cap-brand');g.rest={x:b.offsetLeft,y:b.offsetTop,w:b.offsetWidth,h:b.offsetHeight,r:b.offsetHeight/2};
    /* on a host the island sits at the bottom of a page of text, where a thin line would not be found: idle keeps the pill and only fades it */
    g.idle=host?g.rest:{x:Math.round((w-40)/2),y:2,w:40,h:5,r:2.5};g.anchor=g.rest;g.hitIdle=g.rest;}
   else if(s==='b'){const right=rootEl.dataset.side==='right',rw=48;g.rest={x:right?w-rw:0,y:0,w:rw,h,r:24};
    g.idle={x:right?w-6:1,y:Math.round((h-56)/2),w:5,h:56,r:2.5};g.anchor=g.rest;g.hitIdle={x:right?w-16:0,y:g.idle.y-4,w:16,h:64};}
   else{const right=rootEl.dataset.h==='r',bottom=rootEl.dataset.v==='b';g.rest={x:right?w-32:0,y:bottom?h-32:0,w:32,h:32,r:16};
    g.idle={x:g.rest.x+6,y:g.rest.y+6,w:20,h:20,r:10};g.anchor=g.rest;g.hitIdle=g.rest;}
   if(scale!==1)for(const r of new Set([g.full,g.rest,g.idle,g.hitIdle]))for(const key of Object.keys(r))r[key]*=scale;
   return g;
  }
  const geom=()=>cur.g||(cur.g=measure());
  const shape=(g,state)=>state==='open'?g.full:state==='idle'?g.idle:g.rest;
  const vp=(r)=>({x:cur.pos.x+r.x,y:cur.pos.y+r.y,w:r.w,h:r.h});
  const grow=(r,p=PAD)=>({x:r.x-p,y:r.y-p,w:r.w+2*p,h:r.h+2*p});
  const union=(a,b)=>{const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y);return {x,y,w:Math.max(a.x+a.w,b.x+b.w)-x,h:Math.max(a.y+a.h,b.y+b.h)-y};};
  /* The Windows region clips drawing too. Only the intersection with the last acknowledged
     rectangle is safe while a smaller or moved region is in flight. Older bridges and reader
     hosts without a clipped window keep painting immediately. */
  let curHit=null,shownHit=null,pending=null;
  const inside=(a,b)=>!!a&&!!b&&a.x>=b.x-.5&&a.y>=b.y-.5&&a.x+a.w<=b.x+b.w+.5&&a.y+a.h<=b.y+b.h+.5;
  const meet=(a,b)=>{if(!a||!b)return null;const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y),w=Math.min(a.x+a.w,b.x+b.w)-x,h=Math.min(a.y+a.h,b.y+b.h)-y;return w>0&&h>0?{x,y,w,h}:null;};
  const regionWaits=()=>window.__megulitRegion?.supported?.()===true;
  function setHit(r){
   curHit=r;shownHit=inside(r,shownHit)?r:meet(r,shownHit);
   setBox(hitRule,r);window.dispatchEvent(new Event('megulit-capsule-geometry'));window.__megulitHitRegionsRefresh?.();
  }
  /* run paint once the region holding r is on the window: at once when it already is; a newer wait inside the pending one only
     takes over its paint, so asking early (warm) and opening share one round trip */
  function whenShown(r,paint){
   if(!regionWaits()||inside(r,shownHit)){dropWait();paint();return;}
   if(pending&&inside(r,pending.r)&&inside(pending.r,curHit)){pending.paint=paint;return;}
   dropWait();
   const p={r,paint};pending=p;
   p.cancel=window.__megulitRegion.after(()=>{
    if(pending!==p)return;
    pending=null;shownHit=inside(curHit,p.r)?curHit:meet(curHit,p.r);
    p.paint();
   },r);
  }
  function dropWait(){if(pending){pending.cancel();pending=null;}}
  const hitFor=(g,state)=>grow(vp(state==='idle'?g.hitIdle:shape(g,state)));

  const OBST='.sentence-window .sentence-text,.megulit-cn-output,.megulit-page-lines>div,.megulit-dialogue-band,.megulit-selection-card,.megulit-backlog[data-open],.megulit-choice,.megulit-choice-cn,#megulit-place-extras span,.megulit-box-deco,.megulit-learning-notice,.megulit-first-run';
  function obstacles(){
   const out=[],range=document.createRange();
   for(const n of document.querySelectorAll(OBST)){
    if(rootEl.contains(n))continue;const st=window.getComputedStyle(n);if(st.display==='none'||st.visibility==='hidden'||Number(st.opacity)===0||n.closest('[hidden]'))continue;
    let r;if(n.matches('.sentence-text,.megulit-cn-output,.megulit-page-lines>div')){if(!n.textContent.trim())continue;range.selectNodeContents(n);r=range.getBoundingClientRect();}else r=n.getBoundingClientRect();
    if(r.width>2&&r.height>2)out.push({x:r.left-8,y:r.top-8,w:r.width+16,h:r.height+16});
   }
   const d=openDialog();if(d)out.push({x:d.offsetLeft-8,y:d.offsetTop-8,w:d.offsetWidth+16,h:d.offsetHeight+16});
   return out;
  }
  /* where the resting shape goes now; moves back to the chosen spot only after it stayed free for SETTLE_TICKS checks */
  const screen=()=>{const a=host?.area?.();return {x:0,y:0,w:Math.min(window.innerWidth,Number(a?.w)||window.innerWidth),h:Math.min(window.innerHeight,Number(a?.h)||window.innerHeight)};};
  function target(g){
   if(prefs.out.on){
    const sc=screen(),r=g.anchor,p=placeOut({x:prefs.out.x,y:prefs.out.y},{w:r.w,h:r.h},sc,{w:g.w,h:g.h,ax:r.x,ay:r.y});
    /* a host's page has controls of its own under this layer: the host lists them, the pill keeps off them and off the lookup card */
    const obs=host?.obstacles?[...host.obstacles(),...obstacles()]:[];if(obs.length)Object.assign(p,placeClear(p,{w:r.w,h:r.h},sc,obs,{w:g.w,h:g.h,ax:r.x,ay:r.y}));
    const cx=p.x+r.w/2,cy=p.y+r.h/2;
    return {...p,side:sideOf(cx,sc),corner:snapCorner(cx,cy,sc),obs};
   }
   const f=view(),v={w:f.w,h:f.h},obs=obstacles(),local=obs.map(o=>({...o,x:o.x-f.x,y:o.y-f.y})),r=g.anchor;
   const p=cur.style==='a'?placeA(prefs.a.x*v.w,{w:r.w,h:r.h,y:TOP+r.y},v,local):cur.style==='b'?placeB(prefs.b.side,prefs.b.y*v.h,{w:r.w,h:r.h},v,local):placeC(prefs.c.corner,{w:r.w,h:r.h},v,local);
   let px=p.x+f.x;
   /* A grows sideways into the quick bar: the open shape, not only the resting pill, has to stay inside the game's area */
   if(cur.style==='a'&&g.w<=f.w-2*EDGE)px=clamp(px-g.anchor.x,f.x+EDGE,f.x+f.w-EDGE-g.w)+g.anchor.x;
   return {...p,x:px,y:p.y+f.y,obs};
  }
  function applyOrientation(p){
   let changed=false;
   if(cur.style==='b'&&rootEl.dataset.side!==p.side){rootEl.dataset.side=p.side;changed=true;}
   if(cur.style==='c'){const v=p.corner[0],h=p.corner[1];if(rootEl.dataset.v!==v||rootEl.dataset.h!==h){rootEl.dataset.v=v;rootEl.dataset.h=h;changed=true;}}
   if(changed){cur.g=null;paintTips();}return changed;
  }
  function layout(force){
   if(!cur.visible||drag)return;
   const bounds=prefs.out.on?screen():view();
   if(cur.g&&(cur.g.bounds.w!==bounds.w||cur.g.bounds.h!==bounds.h))cur.g=null;
   let g=geom();if(!g)return;
   let p=target(g);if(applyOrientation(p)){g=geom();p=target(g);}
   const pos={x:p.x-g.anchor.x,y:p.y-g.anchor.y},here=cur.pos;
   cur.tucked=!p.fits;
   // Resizing the game need not resize the desktop overlay or move a left-aligned bar.
   // Leave the old surface in place until the region for the new scale has been confirmed.
   if(g.scale!==(cur.scale||1)){
    cur.settle=0;cur.place=p;cur.pos=pos;
    if(cur.state)go(cur.state,{force:true,instant:true});
    return;
   }
   const moved=!here||Math.abs(here.x-pos.x)>.5||Math.abs(here.y-pos.y)>.5;
   if(!moved){cur.settle=0;return;}
   if(here&&!force&&!p.out){const now=vp(g.anchor);if(!overlaps(now,p.obs)&&!(cur.place&&cur.place.fits===false)){if(++cur.settle<SETTLE_TICKS)return;}}
   cur.settle=0;cur.place=p;move(pos,!!here&&!force);
  }
  function move(pos,slip){
   const apply=()=>{
    cur.pos=pos;setBox(bodyRule,pos);
    if(!cur.g||!cur.state)return;
    const r=hitFor(cur.g,cur.state);
    if(regionWaits()&&!inside(r,shownHit)){
     /* A move can overtake an opening. Commit the intended shape at the new spot, never a stale clip. */
     wrap.style.opacity='0';go(cur.state,{force:true,instant:true});
    }else setHit(r);
   };
   if(!slip||!animated()||cur.state==='idle'){apply();if(cur.tucked&&cur.state&&cur.state!=='idle'&&!cur.hovered&&!menuOpen())go('idle');return;}
   gsap.to(wrap,{opacity:0,duration:MOTION.slip.duration,ease:MOTION.slip.ease,onComplete:()=>{
    apply();if(!pending)gsap.to(wrap,{opacity:alpha(cur.state),duration:MOTION.slip.duration*1.6,ease:MOTION.slip.ease});
   }});
  }
  const alpha=state=>state==='open'?1:(prefs.opacity??100)/100*(state==='idle'?IDLE_ALPHA[cur.style]*(folded()?.6:1):1);
  const shown=(el,state)=>(el.dataset.show||'').split(' ').includes(state);
  /* the clip is tweened through plain numbers: a computed clip-path folds equal sides together, which string tweening cannot follow */
  const clipNow={t:0,r:0,b:0,l:0,rad:0};
  const clipTo=(g,r)=>({t:r.y/g.scale,r:(g.w-r.x-r.w)/g.scale,b:(g.h-r.y-r.h)/g.scale,l:r.x/g.scale,rad:r.r/g.scale});
  const paintClip=()=>{surface.style.clipPath='inset('+clipNow.t+'px '+clipNow.r+'px '+clipNow.b+'px '+clipNow.l+'px round '+clipNow.rad+'px)';};

  function go(next,opt={}){
   const g=geom();if(!g||!cur.pos)return;
   if(next===cur.state&&!opt.force)return;
   const prev=cur.state;cur.state=next;rootEl.dataset.state=next;if(clickToOpen())paintTips();
   const before=prev?hitFor(g,prev):null,after=hitFor(g,next),target=before?union(before,after):after;
   const resizing=prev&&shownHit&&g.scale!==(cur.scale||1),need=resizing?union(shownHit,target):target;
   setHit(need);
   const items=[...surface.querySelectorAll('[data-show]')],on=items.filter(n=>shown(n,next)),off=items.filter(n=>!shown(n,next));
   const dot=surface.querySelector('.mg-cap-dot');if(dot)dot.setAttribute('aria-expanded',String(next==='open'));
   if(tl){tl.kill();tl=null;}
   /* nothing of the new shape is painted before its region is on the window: the old shape stays (a first showing stays hidden) */
   if(!resizing&&(!prev||opt.instant)&&regionWaits()&&!inside(need,shownHit))wrap.style.opacity='0';
   whenShown(need,()=>{if(cur.state===next)paint(g,prev,next,after,items,on,off,opt);});
  }
  function paint(g,prev,next,after,items,on,off,opt){
   if(g.scale!==(cur.scale||1)){
    cur.scale=g.scale;bodyRule.style.setProperty('--cap-scale',g.scale===1?'none':String(g.scale));setBox(bodyRule,cur.pos);
   }
   const finish=()=>{tl=null;if(cur.state===next){wrap.style.opacity=String(alpha(next));setHit(after);}};
   if(!animated()||opt.instant||!prev){
    Object.assign(clipNow,clipTo(g,shape(g,next)));paintClip();for(const n of on)n.style.opacity='1';for(const n of off)n.style.opacity='0';
    if(gsap)gsap.set([surface,wrap,...items],{clearProps:'transform'});finish();return;
   }
   const m=next==='open'?MOTION.open:next==='idle'?MOTION.idle:MOTION.close;
   const fresh=on.filter(n=>!prev||!shown(n,prev)),axis=cur.style==='b'?'x':'y',from=cur.style==='b'?(rootEl.dataset.side==='right'?6:-6):cur.style==='c'?(rootEl.dataset.v==='b'?4:-4):-3;
   tl=gsap.timeline({onComplete:()=>{finish();}});
   tl.to(clipNow,{...clipTo(g,shape(g,next)),duration:m.duration,ease:m.ease,onUpdate:paintClip},0)
    .to(wrap,{opacity:alpha(next),duration:m.duration*.7,ease:'power1.out'},0)
    .to(off,{opacity:0,[axis]:-from/2,duration:MOTION.hide.duration,ease:MOTION.hide.ease},0);
   if(fresh.length)tl.fromTo(fresh,{opacity:0,[axis]:from},{opacity:1,[axis]:0,duration:MOTION.show.duration,ease:MOTION.show.ease,stagger:next==='open'?MOTION.show.stagger:0,clearProps:'transform'},next==='open'?.07:.1);
   const stay=on.filter(n=>!fresh.includes(n));if(stay.length)tl.to(stay,{opacity:1,duration:MOTION.show.duration},0);
  }
  /* what the capsule should show when nobody is pointing at it */
  const menuOpen=()=>!!openDialog();
  const clickToOpen=()=>prefs.expand==='click'&&cur.style!=='c';
  const editing=()=>!host&&openDialog()?.dataset.menuTab==='misc'&&!!document.querySelector('.megulit-cn-dialog[open] .mg-cap-set')?.getClientRects().length;
  const folded=()=>shownAs(prefs,{menu:menuOpen(),held:!!cur.held||!!note})==='handle';
  function paintFold(){const on=folded();if(rootEl.hasAttribute('data-folded')!==on){rootEl.toggleAttribute('data-folded',on);if(on)hit.dataset.mgTip=t('handleTip');else delete hit.dataset.mgTip;}}
  function unfold(){setPrefs({on:true});if(cur.visible){timer('idle',null);go('rest');settle();}}
  function settle(){
   if(!cur.visible||drag)return;
   paintFold();if(folded()){timer('idle',null);timer('intent',null);go('idle');return;}
   /* pointed at while it comes back from the handle (常驻 switched on, menu opened over it): show it, do not stay a line */
   if(cur.hovered){if(cur.state==='idle'||cur.state==='')go(cur.style==='c'||clickToOpen()?'rest':'open');if(cur.style==='c'&&cur.state==='open')timer('leave',null);return;}
   /* 2026-11-27 the 新手引导 holds the capsule open while it explains it (onboarding.js), so it does not fade to idle under the light */
   if(cur.held){go(cur.held);timer('idle',null);return;}
   if(menuOpen()&&cur.style!=='c'){go(!editing()&&fitsOpen()?'open':'rest');timer('idle',null);return;}
   if(cur.state==='open'||cur.state===''){go('rest');}
   if(cur.tucked){go('idle');return;}
   if(cur.state!=='idle')timer('idle',cur.firstShow?FIRST_IDLE_MS:IDLE_MS,()=>{cur.firstShow=false;if(!cur.hovered&&!drag&&!(menuOpen()&&cur.style!=='c'))go('idle');});
  }
  function fitsOpen(){const g=geom();if(!g||!cur.pos)return false;const d=openDialog();if(!d)return true;
   const box={x:d.offsetLeft,y:d.offsetTop,w:d.offsetWidth,h:d.offsetHeight};return !overlaps(vp(g.full),[box]);}

  function syncActive(){
   const d=openDialog(),tab=d?.dataset.menuTab||'',log=!!document.querySelector('.megulit-backlog[data-open]');
   for(const b of surface.querySelectorAll('[data-act]')){const a=b.dataset.act,on=a==='menu'?!!d:a==='log'?log:a.startsWith('tab:')?!!d&&tab===a.slice(4):false;
    if(on!==b.hasAttribute('data-active')){b.toggleAttribute('data-active',on);if(a!=='card')b.setAttribute('aria-pressed',String(on));}}
  }
  function toggleMenu(){const b=bridge();if(b.toggleGalMenu)b.toggleGalMenu();else if(b.openSettings)b.openSettings();}
  function act(name){
   const b=bridge();
   if(name==='menu'){toggleMenu();return;}
   if(name==='log'){b.toggleBacklog?.();return;}
   if(name==='fold'||name==='cover'){const r=press(prefs,name);if(r.send)send(r.send);if(name==='fold')setPrefs({on:false});return;}
   if(name==='card'){if(cur.state==='open'){go('rest');settle();}else{timer('idle',null);go('open');}return;}
   if(name.startsWith('tab:')){const key=name.slice(4),d=openDialog();
    if(d){if(d.dataset.menuTab===key){toggleMenu();return;}const tab=d.querySelector('.megulit-menu-tabs [data-menu-key="'+key+'"]');if(tab){tab.click();return;}}
    try{localStorage.setItem(window.__megulitReaderHost?.menu?.key||'megulit-menu-tab',key);}catch{}toggleMenu();}
  }
  surface.addEventListener('click',e=>{
   if(suppressClick){suppressClick=false;e.preventDefault();e.stopPropagation();return;}
   if(folded()){e.stopPropagation();unfold();return;}
   if(clickToOpen()&&cur.state!=='open'){e.stopPropagation();go('open');return;}
   const btn=e.target.closest('[data-act]');
   if(!btn){if(e.target.closest('.mg-cap-pin,.mg-cap-head'))return;if(cur.style==='a')act('menu');return;}
   e.stopPropagation();act(btn.dataset.act);
   if(cur.style==='c'&&btn.dataset.act!=='card'){go('rest');settle();}
   requestAnimationFrame(syncActive);
  });
  hit.addEventListener('click',()=>{if(suppressClick){suppressClick=false;return;}if(folded()){unfold();return;}if(clickToOpen()&&cur.state!=='open')go('open');else if(cur.style==='a')act('menu');else if(cur.style==='b')go('open');else act('card');requestAnimationFrame(syncActive);});
  surface.addEventListener('change',e=>{if(e.target.matches('[data-cap-pin]'))setPrefs({on:e.target.checked},{from:'card'});});

  /* the pointer arrived: the region for the open shape is asked for during the intent delay, so the island usually opens without
     waiting for it; the pointer left before it opened: back to the region of what is shown */
  let warmHit=null;
  function warm(){
   const g=geom();if(!g||!cur.pos||!cur.state||pending||tl||!regionWaits())return;
   const r=union(hitFor(g,cur.state),hitFor(g,'open'));if(inside(r,shownHit))return;
   setHit(r);warmHit=r;whenShown(r,()=>{});}
  /* only the early ask is taken back: a shape that go() is showing or closing keeps its region */
  function cool(){if(!warmHit||curHit!==warmHit){warmHit=null;return;}warmHit=null;dropWait();const g=geom();if(g&&cur.pos&&cur.state)setHit(hitFor(g,cur.state));}
  /* hover: A and B open after a short intent delay; C only brightens and opens on click */
  rootEl.addEventListener('pointerover',e=>{if(rootEl.contains(e.relatedTarget)||drag)return;cur.hovered=true;cur.firstShow=false;timer('idle',null);timer('leave',null);
   if(folded())return;
   if(cur.style==='c'||clickToOpen()){if(cur.state==='idle')go('rest');return;}
   if(cur.state!=='open'){warm();timer('intent',cur.state==='idle'?INTENT_MS+60:INTENT_MS,()=>{if(cur.hovered&&!drag)go('open');});}});
  rootEl.addEventListener('pointerout',e=>{if(rootEl.contains(e.relatedTarget)||drag)return;cur.hovered=false;timer('intent',null);cool();if(folded())return;
   timer('leave',cur.style==='c'&&cur.state==='open'?CARD_GRACE_MS:GRACE_MS,()=>{if(!cur.hovered)settle();});});

  /* drag: A along the top, B anywhere then onto the nearer edge, C anywhere then into the nearest corner */
  surface.addEventListener('pointerdown',e=>{
   if(e.button!==0||!cur.pos||e.target.closest('input,.mg-cap-pin'))return;
   if(cur.style==='c'&&!e.target.closest('.mg-cap-dot'))return;
   drag={x0:e.clientX,y0:e.clientY,pos:{...cur.pos},moved:false,id:e.pointerId,ready:false};
   window.addEventListener('pointermove',dragMove,true);window.addEventListener('pointerup',dragEnd,true);window.addEventListener('pointercancel',dragEnd,true);
  });
  let dragFrame=0,dragLast=null;
  function dragMove(e){
   if(!drag)return;const dx=e.clientX-drag.x0,dy=e.clientY-drag.y0;
   if(!drag.moved){if(Math.hypot(dx,dy)<DRAG_PX)return;drag.moved=true;startDrag();}
   dragLast={dx,dy};if(!dragFrame)dragFrame=requestAnimationFrame(paintDrag);
  }
  function startDrag(){
   timer('intent',null);timer('idle',null);timer('leave',null);
   if(tl){tl.kill();tl=null;}
   if(cur.style!=='a'&&cur.state!=='rest')go('rest',{instant:true});
   rootEl.classList.add('mg-cap-dragging');window.__megulitTip?.hide?.();
   /* it follows the pointer once the whole-layer region is on the window, never cut on its way out of the old one */
   const d=drag;setHit({x:0,y:0,w:window.innerWidth,h:window.innerHeight});
   whenShown(curHit,()=>{
    if(drag!==d)return;
    d.ready=true;
    if(dragLast&&!dragFrame)dragFrame=requestAnimationFrame(paintDrag);
   });
  }
  function paintDrag(){
   dragFrame=0;if(!drag||!dragLast||!drag.ready)return;const g=geom(),v=view(),a=g.anchor;
   const sc=screen(),W=sc.w,H=sc.h;
   let x=clamp(drag.pos.x+dragLast.dx,EDGE-a.x,W-EDGE-a.x-a.w),y=clamp(drag.pos.y+dragLast.dy,EDGE-a.y,H-EDGE-a.y-a.h);
   const out=!!host||outside({x:x+a.x,y:y+a.y,w:a.w,h:a.h},v);
   if(!out&&cur.style==='a'){y=v.y+TOP;if(g.w<=v.w-2*EDGE)x=clamp(x,v.x+EDGE,v.x+v.w-EDGE-g.w);}
   rootEl.classList.toggle('mg-cap-outside',out&&!host);
   cur.pos={x,y};setBox(bodyRule,cur.pos);
  }
  function dragEnd(){
   window.removeEventListener('pointermove',dragMove,true);window.removeEventListener('pointerup',dragEnd,true);window.removeEventListener('pointercancel',dragEnd,true);
   const d=drag;if(!d||!d.moved){drag=null;return;}
   const canSnap=d.ready;cancelAnimationFrame(dragFrame);dragFrame=0;d.ready=true;paintDrag();drag=null;
   suppressClick=true;setTimeout(()=>{suppressClick=false;},0);
   rootEl.classList.remove('mg-cap-dragging','mg-cap-outside');
   const g=geom(),v=view(),r=vp(g.anchor),cx=r.x+r.w/2-v.x,cy=r.y+r.h/2-v.y,drop=host?{out:true,x:Math.round(r.x),y:Math.round(r.y)}:dropAt(r,v,screen());
   if(drop.out)prefs={...prefs,out:{on:true,x:drop.x,y:drop.y}};
   else{if(prefs.out.on)prefs={...prefs,out:{...prefs.out,on:false}};
   if(cur.style==='a')prefs={...prefs,a:{x:clamp(cx/v.w,0,1)}};
   else if(cur.style==='b')prefs={...prefs,b:{side:sideOf(cx,v),y:clamp(cy/v.h,0,1)}};
   else prefs={...prefs,c:{corner:snapCorner(cx,cy,v)}};}
   save();paintTips();paintSettings();
   const fromAnchor=r;
   cur.pos=null;cur.place=null;layout(true);if(cur.state)go(cur.state,{force:true,instant:true});
   if(canSnap&&animated()&&cur.pos){const g2=geom(),to=vp(g2.anchor);gsap.fromTo(wrap,{x:fromAnchor.x-to.x,y:fromAnchor.y-to.y},{x:0,y:0,duration:MOTION.snap.duration,ease:MOTION.snap.ease,clearProps:'transform',onComplete:()=>setHit(hitFor(geom(),cur.state))});}
   if(cur.g&&cur.state)setHit(canSnap&&animated()&&cur.pos?union(hitFor(cur.g,cur.state),grow(fromAnchor)):hitFor(cur.g,cur.state));
   if(cur.style!=='a'||!cur.hovered)settle();
  }

  /* visibility: bound to a game; the capsule, or the handle it is tucked into (never nothing, so it can always be found again) */
  function wanted(){if(host)return host.visible?.()===true;const body=document.body;return body.classList.contains('megulit-ui-translation')&&body.classList.contains('megulit-gal-bound');}
  let tick=0;
  function refresh(){
   const want=wanted();
   if(want!==cur.visible){
    cur.visible=want;rootEl.hidden=!want;
    if(want){loadGsap();if(cur.style!==prefs.style)build();cur.g=null;cur.pos=null;cur.state='';cur.firstShow=true;layout(true);go('rest',{instant:true});settle();if(!tick)tick=setInterval(()=>{layout(false);syncActive();},TICK_MS);}
    else{clearInterval(tick);tick=0;for(const k of Object.keys(timers))timer(k,null);if(tl){tl.kill();tl=null;}dropWait();curHit=shownHit=null;cur.state='';cur.pos=null;window.__megulitHitRegionsRefresh?.();}
   }
   if(!cur.visible)return;
   syncActive();layout(false);settle();
  }
  /* back into the game at the style's own spot; the floating spot stays remembered for the next time it is dragged out */
  function dock(){if(host)return;if(prefs.out.on)setPrefs({out:{...prefs.out,on:false}});}
  function setPrefs(patch,opt={}){
   const was=prefs;prefs=normalize({...prefs,...patch});if(!opt.restore&&Object.keys(patch).length)save();
   if(was.scale!==prefs.scale||was.out.on!==prefs.out.on){cur.g=null;opt={...opt,relayout:true};}
   if(!opt.restore&&!was.on&&prefs.on){const r=press(was,'unfold',{coverHidden:document.body.classList.contains('megulit-cover-hidden')});if(r.send)send(r.send);}
   if(was.out.on!==prefs.out.on||was.out.x!==prefs.out.x||was.out.y!==prefs.out.y){paintTips();if(!opt.rebuild&&prefs.style===cur.style)opt={...opt,relayout:true};}
   if(opt.from==='card'&&was.on&&!prefs.on){note=t('pinOff');const msg=surface.querySelector('.mg-cap-note');if(msg)msg.textContent=note;timer('note',2200,()=>{note='';const m=surface.querySelector('.mg-cap-note');if(m)m.textContent='';refresh();});}
   if(prefs.style!==cur.style||opt.rebuild){if(tl){tl.kill();tl=null;}build();cur.pos=null;cur.place=null;if(cur.visible){layout(true);go('rest',{instant:true});cur.firstShow=true;settle();}}
   else if(opt.relayout){cur.pos=null;cur.place=null;layout(true);if(cur.state)go(cur.state,{force:true,instant:true});}
   if(was.opacity!==prefs.opacity&&cur.state&&!tl&&!pending)wrap.style.opacity=String(alpha(cur.state));
   if(was.expand!==prefs.expand){timer('intent',null);paintTips();}
   const pin=surface.querySelector('[data-cap-pin]');if(pin)pin.checked=prefs.on;
   refresh();paintSettings();
  }

  /* Alt+T → 外观: the switch, the three styles with a small picture each, and a reset of the current style's position */
  const PIC={a:'<svg viewBox="0 0 42 26" aria-hidden="true"><rect class="scr" x=".5" y=".5" width="41" height="25" rx="3"/><rect class="txt" x="6" y="17" width="30" height="5" rx="1"/><rect class="cap" x="15" y="3" width="12" height="3.4" rx="1.7"/></svg>',
   b:'<svg viewBox="0 0 42 26" aria-hidden="true"><rect class="scr" x=".5" y=".5" width="41" height="25" rx="3"/><rect class="txt" x="6" y="17" width="26" height="5" rx="1"/><rect class="cap" x="35" y="5" width="3.6" height="12" rx="1.8"/></svg>',
   c:'<svg viewBox="0 0 42 26" aria-hidden="true"><rect class="scr" x=".5" y=".5" width="41" height="25" rx="3"/><rect class="txt" x="6" y="17" width="30" height="5" rx="1"/><circle class="cap" cx="5.5" cy="5.5" r="2.4"/></svg>'};
  // Share the Appearance page's labelled sliders, number fields and segmented buttons.
  function appearanceControls(box){
   const group=document.createElement('div');group.className='megulit-look mg-cap-controls';
   const row=(key,control)=>'<div data-cap-field="'+key+'"><div class="setting-row megulit-look-row">'+
    '<span class="megulit-look-label" data-cap-copy="'+key+'"></span>'+control+'</div></div>';
   const slider=(key,min,max)=>{
    const attrs=' min="'+min+'" max="'+max+'" step="1" data-cap-label="'+key+'"';
    return row(key,'<div class="megulit-bg-range"><input type="range" data-cap-range="'+key+'"'+attrs+'>'+
     '<label class="megulit-look-num"><input type="number" inputmode="numeric" data-cap-num="'+key+'"'+attrs+'><span>%</span></label></div>');
   };
   const choices=(key,list)=>row(key,'<div class="mg-subtabs megulit-look-chips" role="tablist" data-cap-label="'+key+'" style="--mg-seg-cols:'+list.length+'">'+
    list.map(([id,label])=>'<button type="button" role="tab" data-cap-'+key+'="'+id+'" data-cap-copy="'+label+'"></button>').join('')+'</div>');
   group.innerHTML=slider('scale',...SCALE)+slider('opacity',...OPACITY)+
    choices('align',[[0,'left'],[.5,'centre'],[1,'right']])+choices('expand',[['hover','hover'],['click','click']]);
   for(const input of group.querySelectorAll('input')){
    const key=input.dataset.capLabel;
    const set=()=>{if(Number.isFinite(input.valueAsNumber))setPrefs({[key]:input.valueAsNumber});input.value=prefs[key];};
    if(input.type==='range')input.oninput=set;
    else{input.onchange=set;input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();set();input.select();}};}
   }
   for(const b of group.querySelectorAll('[data-cap-expand]'))b.onclick=()=>setPrefs({expand:b.dataset.capExpand});
   for(const b of group.querySelectorAll('[data-cap-align]'))b.onclick=()=>setPrefs({a:{x:Number(b.dataset.capAlign)}},{relayout:true});
   box.append(group);
  }
  function paintControls(box){
   for(const n of box.querySelectorAll('[data-cap-label]')){
    const k=n.dataset.capLabel;n.setAttribute('aria-label',t(k));
    if(n.tagName==='INPUT'&&(n.type==='range'||document.activeElement!==n)&&n.value!==String(prefs[k]))n.value=prefs[k];
   }
   for(const b of box.querySelectorAll('[data-cap-align]'))b.setAttribute('aria-selected',String(Number(b.dataset.capAlign)===prefs.a.x));
   for(const b of box.querySelectorAll('[data-cap-expand]'))b.setAttribute('aria-selected',String(b.dataset.capExpand===prefs.expand));
   box.querySelector('[data-cap-field=align]').hidden=prefs.style!=='a'||prefs.out.on;
   box.querySelector('[data-cap-field=expand]').hidden=prefs.style==='c';
  }
  function buildSettings(panel){
   const box=document.createElement('section');box.className='mg-cap-set';box.dataset.noI18n='';
   box.innerHTML='<h4 data-cap-copy="setTitle"></h4><small data-cap-copy="setHint"></small>'+
    '<label class="mg-cap-row"><span><b data-cap-copy="setOn"></b><small data-cap-copy="setOnHint"></small></span><input type="checkbox" class="mg-cap-switch" role="switch" data-cap-on></label>'+
    '<div class="mg-cap-row" data-cap-outrow hidden><span><b data-cap-copy="setOut"></b><small data-cap-copy="setOutHint"></small></span><button type="button" class="mg-cap-reset" data-cap-dock data-cap-copy="dock"></button></div>'+
    '<div class="mg-cap-row"><span><b data-cap-copy="setStyle"></b></span><button type="button" class="mg-cap-reset" data-cap-reset data-cap-copy="reset"></button></div>'+
    '<div class="mg-subtabs" role="tablist">'+STYLES.map(s=>'<button type="button" role="tab" data-cap-style="'+s+'">'+PIC[s]+'<span data-cap-copy="style'+s.toUpperCase()+'"></span></button>').join('')+'</div>'+
    '<small class="mg-cap-desc" data-cap-desc></small>';
   box.querySelector('[data-cap-on]').addEventListener('change',e=>setPrefs({on:e.target.checked}));
   for(const b of box.querySelectorAll('[data-cap-style]'))b.addEventListener('click',()=>setPrefs({style:b.dataset.capStyle}));
   box.querySelector('[data-cap-reset]').addEventListener('click',()=>{const s=prefs.style,d=host?home():clean({});setPrefs({[s]:d[s],out:host?{...d.out,on:true}:{...prefs.out,on:false}},{relayout:true});});
   box.querySelector('[data-cap-dock]').addEventListener('click',()=>dock());
   if(!host)appearanceControls(box);
   panel.prepend(box);paintSettings();
  }
  function paintSettings(){
   for(const box of document.querySelectorAll('.mg-cap-set')){
    for(const n of box.querySelectorAll('[data-cap-copy]')){const v=t(host&&n.dataset.capCopy==='setHint'?'setHintHost':n.dataset.capCopy);if(n.textContent!==v)n.textContent=v;}
    if(!host)paintControls(box);
    const on=box.querySelector('[data-cap-on]');if(on.checked!==prefs.on)on.checked=prefs.on;
    for(const b of box.querySelectorAll('[data-cap-style]')){const sel=String(b.dataset.capStyle===prefs.style);if(b.getAttribute('aria-selected')!==sel)b.setAttribute('aria-selected',sel);}
    const row=box.querySelector('[data-cap-outrow]'),floating=prefs.out.on&&!host;if(row.hidden===floating)row.hidden=!floating;
    const desc=box.querySelector('[data-cap-desc]'),dv=t('desc'+prefs.style.toUpperCase());if(desc.textContent!==dv)desc.textContent=dv;
   }
  }
  function mountSettings(){const d=openDialog(),panel=d?.querySelector('[data-menu-category=misc]');if(panel&&!panel.querySelector(':scope>.mg-cap-set'))buildSettings(panel);}

  let queued=false;const schedule=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;mountSettings();refresh();});};
  new MutationObserver(schedule).observe(document.body,{attributes:true,attributeFilter:['class']});
  new MutationObserver(records=>{if(records.some(r=>!rootEl.contains(r.target)))schedule();}).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','data-menu-tab','data-open','data-leaving']});
  window.addEventListener('resize',()=>{if(!cur.visible)return;cur.g=null;layout(true);if(cur.state)go(cur.state,{force:true,instant:true});});
  window.addEventListener('megulit-profile',()=>{if(settings&&!settings.dirty())settings.load(work);});
  window.addEventListener('megulit-language-change',()=>{if(cur.visible)setPrefs({},{rebuild:true});else build();paintSettings();});
  window.MeguHotkeys?.onChange(()=>{if(cur.visible)setPrefs({},{rebuild:true});else build();paintSettings();});
  window.addEventListener('keydown',e=>{if(e.key==='Escape'&&(cur.style==='c'||clickToOpen())&&cur.state==='open'){go('rest');settle();}});
  document.fonts?.ready.then(()=>{if(cur.visible){cur.g=null;layout(true);if(cur.state)go(cur.state,{force:true,instant:true});}});
  build();
  window.__megulitCapsule={settings,prefs:()=>({...prefs}),set:(p,o)=>setPrefs(p,o||{}),state:()=>({state:cur.state,style:cur.style,visible:cur.visible,tucked:cur.tucked,out:prefs.out.on,folded:folded(),side:rootEl.dataset.side||'',corner:(rootEl.dataset.v||'')+(rootEl.dataset.h||'')}),
   rect:()=>{const g=geom();return g&&cur.pos?vp(shape(g,cur.state||'rest')):null;},refresh:()=>{cur.g=null;layout(true);refresh();},/* the host's page changed (a menu opened): look for a free spot now, not at the next tick */avoid:()=>layout(false),hold:state=>{cur.held=['open','rest'].includes(state)?state:'';settle();},dock,core};
  schedule();
 }
 return {core,install};
});
