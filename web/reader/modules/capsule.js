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
   Game preferences share the reader's work profile. The original localStorage 'megulit-capsule' stays the starting point for an unconfigured work.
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
 const SIZES=['s','m','l'];
 const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
 const num=(v,d,lo,hi)=>v===null||v===''||v===undefined||!Number.isFinite(Number(v))?d:clamp(Number(v),lo,hi);
 function clean(value){
  const o=value&&typeof value==='object'?value:{};
  return {on:o.on!==false,style:STYLES.includes(o.style)?o.style:'a',a:{x:num(o.a?.x,.5,0,1)},b:{side:o.b?.side==='left'?'left':'right',y:num(o.b?.y,.42,0,1)},c:{corner:CORNERS.includes(o.c?.corner)?o.c.corner:'tl'},
   out:{on:o.out?.on===true,x:num(o.out?.x,0,0,1e5),y:num(o.out?.y,0,0,1e5)}};
 }
 function appearance(value={},defaults={}){
  return {size:SIZES.includes(value.size)?value.size:defaults.capsuleSize||'m',
   opacity:Math.round(num(value.opacity,defaults.capsuleOpacity??.6,.2,1)*20)/20,
   expand:(['click','hover'].includes(value.expand)?value.expand:defaults.capsuleExpand)==='click'?'click':'hover'};
 }
 function profile(p){
  return {capsuleSize:p.size,capsuleOpacity:p.opacity,capsuleExpand:p.expand,capsuleStyle:p.style,capsuleOn:p.on,
   capsuleX:p.a.x,capsuleSide:p.b.side,capsuleY:p.b.y,capsuleCorner:p.c.corner,capsuleOutside:p.out.on,capsuleLeft:p.out.x,capsuleTop:p.out.y};
 }
 function fromProfile(p){
  return {size:p.capsuleSize,opacity:p.capsuleOpacity,expand:p.capsuleExpand,style:p.capsuleStyle,on:p.capsuleOn,
   a:{x:p.capsuleX},b:{side:p.capsuleSide,y:p.capsuleY},c:{corner:p.capsuleCorner},out:{on:p.capsuleOutside,x:p.capsuleLeft,y:p.capsuleTop}};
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
 const core={KEY,STYLES,CORNERS,TOP,EDGE,PAD,clean,appearance,profile,fromProfile,press,shownAs,overlaps,placeA,placeB,placeC,placeOut,placeClear,outside,dropAt,snapCorner,sideOf,clip};

 function install(window){
  const document=window.document;
  if(!document.documentElement||!document.body){document.addEventListener('DOMContentLoaded',()=>install(window),{once:true});return;}
  if(window.__megulitCapsule)return;
  let localStorage;try{localStorage=window.localStorage;}catch{const m=new Map();localStorage={getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>{m.set(k,String(v));}};}
  const bridge=()=>window.__megulitChinese||{};
  const IDLE_MS=2600,FIRST_IDLE_MS=4200,INTENT_MS=110,GRACE_MS=380,CARD_GRACE_MS=1400,DRAG_PX=5,TICK_MS=500,SETTLE_TICKS=3;
  const MOTION={open:{duration:.36,ease:'expo.out'},close:{duration:.22,ease:'power3.out'},idle:{duration:.4,ease:'power2.out'},
   show:{duration:.18,ease:'power2.out',stagger:.02},hide:{duration:.1,ease:'power1.in'},snap:{duration:.36,ease:'expo.out'},slip:{duration:.14,ease:'power1.out'}};
  const T={
   zh:{brand:'MeguLit',menuTip:'打开 / 收起 Alt+T 菜单\n拖到游戏窗口外即外置',menuTipOut:'打开 / 收起 Alt+T 菜单\n已外置；拖回游戏画面即收回',translate:'翻译',text:'文字',calibrate:'校准',log:'记录',look:'外观',hide:'收起',learn:'学习',voice:'语音',menuTipHost:'打开 / 收起点读设置',setHintHost:'阅读页上的 MeguLit 入口：点它打开点读设置（翻译、词典、语音），按住拖动换位置',rowLearn:'词典与学习',rowTranslate:'翻译设置',
    logTip:'对话记录（L）',hideTip:'收起胶囊，只留一个半透明小把手；原文、注音、译文和点读照常工作。隐藏全部覆盖用 Alt+H',lookTip:'外观与胶囊设置',
    cardTitle:'快捷键',rowMenu:'打开设置菜单',rowHide:'显示 / 隐藏全部覆盖',rowLog:'对话记录',rowText:'文字设置',rowCal:'校准位置',pin:'常驻显示',
    pinOff:'已收起成小把手：指上去变清楚，点一下展开',handleTip:'MeguLit 胶囊已收起：点一下展开',
    setTitle:'快捷胶囊',setHint:'按住胶囊可拖动，也能拖到游戏窗口外。展开后点 MeguLit 开关 Alt+T 菜单。这里的改动立刻显示在游戏上方的胶囊上',setOut:'已外置到游戏窗口外',setOutHint:'位置会记住；游戏最小化时一起隐藏，恢复时回来',dock:'收回游戏窗口',setOn:'常驻显示',setOnHint:'关闭后只留一个可点击的小把手，文字和点读照常使用',
    translateTip:'翻译设置（Alt+T 菜单「翻译」页）',textTip:'文字设置（Alt+T 菜单「文字」页）',calibrateTip:'校准位置（Alt+T 菜单「校准」页）',
    disabledTip:'绑定游戏窗口后可用',grpPlace:'样式与位置',grpLook:'大小与透明度',
    grpOpen:'展开与显示',setPos:'位置',posA:['左','居中','右'],
    posB:['左边','右边'],posC:['左上','右上','左下','右下'],posCustom:'已拖到自定义位置；点一个选项回到预设',
    setSize:'大小',sizes:['紧凑','标准','大'],setAlpha:'平时的不透明度',
    setAlphaHint:'没指着它时那条细线有多明显',setOpen:'展开方式',opens:['指上去展开','点一下展开'],
    openC:'角落圆点总是点一下展开',
    clickHint:'点击展开快捷区，再点 MeguLit 打开菜单',setStyle:'样式',styleA:'顶部灵动岛',styleB:'侧边竖条',styleC:'角落圆点',
    descA:'平时缩成一条细线，可沿顶部左右拖动',descB:'沿侧边上下拖动，拖过画面中线可换边',
    descC:'角落半透明小圆点，几乎不挡画面；点开看快捷键和常驻开关，拖到四个角之一',reset:'位置复原'},
   en:{brand:'MeguLit',menuTip:'Open / close the Alt+T menu\nDrop it outside the game window to float it there',menuTipOut:'Open / close the Alt+T menu\nFloating; drag it back onto the game to dock it',translate:'Translate',text:'Text',calibrate:'Calibrate',log:'Log',look:'Look',hide:'Tuck',learn:'Study',voice:'Voice',menuTipHost:'Open / close the lookup settings',setHintHost:'MeguLit’s handle on the reading page: click it for the lookup settings (translation, dictionaries, voice), drag it to move',rowLearn:'Dictionaries & study',rowTranslate:'Translation settings',
    logTip:'Dialogue log (L)',hideTip:'Tuck the capsule into a faint handle; text, readings, translation and lookup keep working. Alt+H hides every overlay',lookTip:'Appearance and capsule settings',
    cardTitle:'Shortcuts',rowMenu:'Open the settings menu',rowHide:'Show / hide all overlays',rowLog:'Dialogue log',rowText:'Text settings',rowCal:'Calibrate position',pin:'Always show',
    pinOff:'Tucked into a small handle: point at it to see it, click to open',handleTip:'MeguLit capsule tucked away: click to open',
    setTitle:'Quick capsule',setHint:'Drag the capsule to move it, even outside the game. Click MeguLit on the expanded bar to toggle the Alt+T menu. Changes here show on the capsule at once',setOut:'Floating outside the game window',setOutHint:'The spot is remembered. It hides while the game is minimised and comes back with it',dock:'Dock in the game',setOn:'Always show',setOnHint:'When off, a small clickable handle remains. Text and lookup stay available',
    translateTip:'Translation settings (Alt+T → Translate)',textTip:'Text settings (Alt+T → Text)',calibrateTip:'Calibrate position (Alt+T → Calibrate)',
    disabledTip:'Available once a game window is bound',grpPlace:'Style & position',grpLook:'Size & opacity',
    grpOpen:'Opening & showing',setPos:'Position',posA:['Left','Centre','Right'],
    posB:['Left edge','Right edge'],posC:['Top left','Top right','Bottom left','Bottom right'],posCustom:'Dragged to a spot of its own; pick one to snap back',
    setSize:'Size',sizes:['Compact','Standard','Large'],setAlpha:'Resting opacity',
    setAlphaHint:'How visible the thin line is while you are not pointing at it',setOpen:'Opens',opens:['On hover','On click'],
    openC:'The corner dot always opens on click',
    clickHint:'Click to expand, then click MeguLit to open the menu',setStyle:'Style',styleA:'Top island',styleB:'Side rail',styleC:'Corner dot',
    descA:'Shrinks to a line when idle. Drag along the top edge',descB:'Drag along the edge or across the middle to switch sides',
    descC:'A faint dot in a corner; click for the shortcuts and the always-show switch. Drops into any of the four corners',reset:'Reset position'},
   ja:{brand:'MeguLit',menuTip:'Alt+T メニューを開く / 閉じる\nゲーム画面の外に置くと独立表示',menuTipOut:'Alt+T メニューを開く / 閉じる\n独立表示中。ゲーム画面へ戻すと格納',translate:'翻訳',text:'文字',calibrate:'校正',log:'履歴',look:'外観',hide:'しまう',learn:'学習',voice:'音声',menuTipHost:'タップ辞書の設定を開く / 閉じる',setHintHost:'読書画面上の MeguLit の入口。クリックでタップ辞書の設定（翻訳・辞書・音声）、ドラッグで移動',rowLearn:'辞書と学習',rowTranslate:'翻訳の設定',
    logTip:'バックログ（L）',hideTip:'カプセルを半透明の小さなつまみにしまいます。原文・ルビ・訳文・タップ辞書はそのまま使えます。全体を隠すのは Alt+H',lookTip:'外観とカプセルの設定',
    cardTitle:'ショートカット',rowMenu:'設定メニューを開く',rowHide:'表示 / 非表示を切り替え',rowLog:'バックログ',rowText:'文字の設定',rowCal:'位置の校正',pin:'常に表示',
    pinOff:'小さなつまみにしまいました。ポインタを合わせると表示、クリックで展開',handleTip:'MeguLit カプセル（しまい中）：クリックで展開',
    setTitle:'クイックカプセル',setHint:'ドラッグでゲーム画面の外にも移動できます。展開後に MeguLit を押すと Alt+T メニューを開閉できます。ここでの変更はすぐ上のカプセルに反映されます',setOut:'ゲームウィンドウの外に表示中',setOutHint:'位置は記憶されます。ゲームを最小化すると一緒に隠れ、戻すと再表示',dock:'ゲーム画面に戻す',setOn:'常に表示',setOnHint:'オフにすると小さなつまみだけが残ります。文字とタップ辞書はそのまま使えます',
    translateTip:'翻訳の設定（Alt+T メニュー「翻訳」）',textTip:'文字の設定（Alt+T メニュー「文字」）',calibrateTip:'位置の校正（Alt+T メニュー「校正」）',
    disabledTip:'ゲームウィンドウを結び付けると使えます',grpPlace:'スタイルと位置',grpLook:'サイズと不透明度',
    grpOpen:'開き方と表示',setPos:'位置',posA:['左','中央','右'],
    posB:['左端','右端'],posC:['左上','右上','左下','右下'],posCustom:'ドラッグした位置にあります。選ぶと定位置に戻ります',
    setSize:'サイズ',sizes:['小さめ','標準','大きめ'],setAlpha:'待機中の不透明度',
    setAlphaHint:'触れていないときの細い線の濃さ',setOpen:'開き方',opens:['ポインタで開く','クリックで開く'],
    openC:'コーナードットは常にクリックで開きます',
    clickHint:'クリックで展開し、MeguLit を押すとメニューが開きます',setStyle:'スタイル',styleA:'トップアイランド',styleB:'サイドレール',styleC:'コーナードット',
    descA:'普段は細い線になります。画面上部を左右にドラッグできます',descB:'画面の端を上下にドラッグできます。中央を越えると反対側に移動します',
    descC:'隅の半透明の小さな点。クリックでショートカットと常駐スイッチ。四隅のどこかへ吸着',reset:'位置を戻す'}};
  /* 2026-11-27 the words name the default keys (Alt+T, Alt+H, L for the log); shown with the keys chosen in 热键 (web/hotkeys.js) */
  const t=k=>{const v=(T[window.__megulitI18n?.get?.()]||T.zh)[k]??T.zh[k];return typeof v==='string'&&window.MeguHotkeys?window.MeguHotkeys.localize(v.replace(/（L）|\(L\)/,m=>m.replace('L','Alt+L'))):v;};
  /* the key of an action as the capsule writes it: 'Alt T'; '' when the action has no key */
  const keyOf=(action,fallback)=>{const H=window.MeguHotkeys;if(!H)return fallback;return H.get(action)?H.display(action).replace(/\+/g,' '):'';};
  const icons={...window.__megulitMenuIcons,
   tuck:'<path d="M5 4.5h14"/><path d="M12 20V9.5M7.5 14 12 9.5l4.5 4.5"/>',
   tuckR:'<path d="M19.5 5v14"/><path d="M4 12h10.5M10 7.5l4.5 4.5-4.5 4.5"/>',
   cover:'<path d="M3 3l18 18"/><path d="M10.6 5.1A9.8 9.8 0 0 1 12 5c5 0 9 4.5 10 7-.4 1-1.2 2.3-2.4 3.5M6.5 6.6C4.4 8 2.8 10 2 12c1 2.5 5 7 10 7 1.8 0 3.4-.5 4.8-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
   menu:'<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',go:'<path d="m9.5 6 6 6-6 6"/>'};
  const icon=k=>'<svg class="mg-cap-i" viewBox="0 0 24 24" aria-hidden="true">'+(icons[k.replace(/^tab:/,'')]||'')+'</svg>';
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
  const defaults=window.__megulitReaderLayout?.capsule;
  const normalize=value=>({...clean(value),...appearance(value,defaults)});
  function readPrefs(){
   let saved;try{saved=JSON.parse(localStorage.getItem(STORE));}catch{}
   const p=normalize(clean(saved||home()));if(host)p.out.on=true;return p;
  }
  const initial=profile(readPrefs());
  let prefs=normalize(fromProfile({...initial,...(!host&&bridge().savedCapsule?.())}));
  /* An Alt+T draft, its confirmed snapshot and history belong to the same Session as fonts and
     positioning. An outside drag or fold saves only the capsule without confirming a calibration. */
  const settings=host?null:{
   initial,values:()=>profile(prefs),
   apply(values){
    if(!values||!Object.keys(values).some(k=>k in initial))return;
    const next=normalize(fromProfile({...initial,...values}));
    if(JSON.stringify(next)!==JSON.stringify(prefs))setPrefs(next,{restore:true,relayout:true});
   }
  };
  function save(){
   if(!host&&bridge().gameProfileKey){
    if(openDialog())window.__megulitStyleSyncPaint?.();
    else if(bridge().gameProfileKey())bridge().saveCapsuleFromGame();
    return;
   }
   try{localStorage.setItem(STORE,JSON.stringify(clean(prefs)));}catch{}
  }

  const DIAMOND='<svg class="mg-cap-sigil" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 .8 11.2 6 6 11.2.8 6Z"/></svg>';
  const css=String.raw`
#mg-cap{
 --cap-ink:#f0e5da;--cap-ink2:#d2c3b7;--cap-ink3:#9a8b81;
 --cap-tint:rgba(18,13,15,.70);--cap-plate:rgba(20,14,16,.86);--cap-sheen:linear-gradient(180deg,rgba(255,244,232,.07),rgba(255,244,232,0) 60%);
 --cap-hover:rgba(240,229,218,.10);--cap-press:rgba(240,229,218,.16);--cap-sep:rgba(240,229,218,.18);
 --cap-red:#c8323c;--cap-red-ink:#ff8a90;--cap-gold:#d6a434;--cap-edge:rgba(255,244,232,.42);
 --cap-blur:16px;--cap-glass-filter:blur(var(--cap-blur)) saturate(1.25) brightness(.75);
 --cap-shadow:drop-shadow(0 0 1px var(--cap-edge)) drop-shadow(0 2px 6px rgba(0,0,0,.38));
 --cap-shadow-drag:drop-shadow(0 0 1px var(--cap-edge)) drop-shadow(0 3px 6px rgba(0,0,0,.5));
 /* size M (default) */
 --cap-h:44px;--cap-btn:36px;--cap-inset:4px;--cap-icon:16px;--cap-fs:var(--fs-body,14px);--cap-lh:var(--lh-body,24px);
 --cap-pad-i:8px;--cap-pad-t:12px;--cap-gap:8px;--cap-sigil:10px;--cap-brand-l:12px;--cap-brand-r:16px;
 --cap-idle-w:48px;--cap-idle-h:6px;--cap-key:40px;--cap-dot:32px;--cap-card-w:272px;--cap-row:40px;
 --cap-fast:.15s;--cap-mid:.22s;--cap-ease-out:cubic-bezier(.19,1,.22,1);
 position:fixed;left:0;top:0;width:0;height:0;z-index:2147481500;color:var(--cap-ink);
 font:500 var(--cap-fs)/var(--cap-lh) "Microsoft YaHei UI","Yu Gothic UI","Segoe UI",sans-serif;
 -webkit-font-smoothing:antialiased;letter-spacing:.02em;font-variant-numeric:tabular-nums;user-select:none;-webkit-user-select:none;-webkit-app-region:no-drag}
#mg-cap[data-size=s]{--cap-h:36px;--cap-btn:28px;--cap-icon:14px;--cap-fs:var(--fs-note,12px);--cap-lh:var(--lh-note,20px);--cap-pad-i:8px;--cap-pad-t:8px;--cap-gap:4px;--cap-sigil:8px;--cap-brand-l:8px;--cap-brand-r:12px;
 --cap-idle-w:40px;--cap-idle-h:4px;--cap-key:32px;--cap-dot:28px;--cap-card-w:240px;--cap-row:32px}
#mg-cap[data-size=l]{--cap-h:52px;--cap-btn:44px;--cap-icon:20px;--cap-fs:var(--fs-sub,17px);--cap-lh:var(--lh-sub,28px);--cap-pad-i:12px;--cap-pad-t:16px;--cap-gap:8px;--cap-sigil:12px;--cap-brand-l:16px;--cap-brand-r:20px;
 --cap-idle-w:56px;--cap-idle-h:6px;--cap-key:48px;--cap-dot:40px;--cap-card-w:320px;--cap-row:48px}
#mg-cap[hidden]{display:none!important}
#mg-cap .mg-cap-hit{position:fixed;left:0;top:0;width:0;height:0;background:transparent;pointer-events:auto}
#mg-cap .mg-cap-b{position:fixed;left:0;top:0;width:max-content;pointer-events:none;filter:var(--cap-shadow)}
#mg-cap.mg-cap-dragging .mg-cap-b{filter:var(--cap-shadow-drag)}
#mg-cap .mg-cap-s{position:relative;isolation:isolate;overflow:hidden;box-sizing:border-box;pointer-events:auto;transform-origin:0 0;scale:var(--cap-scale,none);touch-action:none}
#mg-cap .mg-cap-s::before{content:'';position:absolute;inset:0;z-index:-1;background:var(--cap-sheen),var(--cap-plate);transition:background-color .16s linear}
#mg-cap .mg-cap-glass{position:absolute;inset:0;z-index:-2;opacity:1;background:transparent;border-radius:0;overflow:visible;pointer-events:none}
#mg-cap .mg-cap-glass>b{display:block;position:absolute;inset:-40px;filter:var(--cap-glass-filter);opacity:0;transition:opacity .16s linear;background-repeat:no-repeat}
#mg-cap[data-glass=on] .mg-cap-glass>b{opacity:1}
#mg-cap[data-glass=on] .mg-cap-s::before{background-color:var(--cap-tint)}
#mg-cap .mg-cap-glass>i,#mg-cap .mg-cap-glass::after{display:none}
#mg-cap .mg-cap-i{width:var(--cap-icon);height:var(--cap-icon);flex:none;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
#mg-cap .mg-cap-sigil{width:var(--cap-sigil);height:var(--cap-sigil);flex:none;fill:var(--cap-red)}
#mg-cap :is(button,label){font:inherit;color:inherit;letter-spacing:inherit}
#mg-cap button{appearance:none;border:0;margin:0;background:transparent;color:var(--cap-ink2);position:relative;display:inline-flex;align-items:center;white-space:nowrap;cursor:var(--mg-cursor-pointer,pointer);
 transition:background-color var(--cap-fast) ease-out,color var(--cap-fast) ease-out,transform .1s ease-out}
#mg-cap button:enabled:hover{background:var(--cap-hover);color:var(--cap-ink)}
#mg-cap button:enabled:active{background:var(--cap-press);color:var(--cap-ink);transform:scale(.96)}
#mg-cap button:disabled{opacity:.38!important;cursor:default}
#mg-cap button:focus-visible,#mg-cap input:focus-visible{outline:1px solid rgba(214,164,52,.7);outline-offset:-1px}
#mg-cap.mg-cap-dragging button:active{transform:none}
#mg-cap.mg-cap-dragging,#mg-cap.mg-cap-dragging *{cursor:var(--mg-cursor-grabbing,grabbing)!important}
#mg-cap[data-folded] .mg-cap-b{transition:opacity .18s ease-out}
#mg-cap[data-folded]:hover .mg-cap-b{opacity:1!important}
#mg-cap[data-folded] .mg-cap-hit{cursor:var(--mg-cursor-pointer,pointer)}
#mg-cap button[data-active]{color:var(--cap-red-ink)}
#mg-cap .mg-cap-g>button[data-active]::before,#mg-cap[data-style=b] .mg-cap-s>button[data-active]::before{content:'';position:absolute;left:50%;bottom:3px;width:4px;height:4px;margin-left:-2px;background:var(--cap-red);transform:rotate(45deg)}
/* Centre the Latin wordmark by its capitals, independent of the surrounding UI font's line gap. */
#mg-cap .mg-cap-brand>span:not(.mg-cap-k){text-box:trim-both cap alphabetic}
#mg-cap .mg-cap-brand[data-active]{background:rgba(200,50,60,.22);box-shadow:inset 0 0 0 1px rgba(200,50,60,.5);color:var(--cap-ink)}
#mg-cap:is(.mg-cap-dragging,.mg-cap-outside,[data-out]) :is(.mg-cap-brand,.mg-cap-dot){box-shadow:inset 0 0 0 1px rgba(214,164,52,.6)}
#mg-cap:not([data-state=open]) [data-show=open],#mg-cap[data-state=idle] [data-show]:not([data-show~=idle]){pointer-events:none}
/* A: two equal groups grow outward from the centre of the resting brand. */
#mg-cap[data-style=a] .mg-cap-s{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;height:var(--cap-h);padding:0 var(--cap-inset)}
/* At the library's bottom-right corner the shorter, two-button arm sits against the edge. */
#mg-cap[data-host][data-style=a] .mg-cap-s{grid-template-columns:auto auto auto}
#mg-cap[data-style=a] .mg-cap-g{display:flex;gap:4px;align-items:center}
#mg-cap[data-style=a] .mg-cap-glass+.mg-cap-g{justify-content:flex-end;padding-right:4px}
#mg-cap[data-style=a] .mg-cap-g:last-child{justify-content:flex-start;padding-left:4px}
#mg-cap[data-style=a] button{height:var(--cap-btn);padding:0 var(--cap-pad-t) 0 var(--cap-pad-i);gap:var(--cap-gap);border-radius:calc(var(--cap-btn)/2)}
#mg-cap[data-style=a] button::after{content:'';position:absolute;inset:-4px 0}
#mg-cap[data-style=a] .mg-cap-brand{padding:0 var(--cap-brand-r) 0 var(--cap-brand-l);gap:8px;color:var(--cap-ink);font-weight:600;letter-spacing:.04em;cursor:var(--mg-cursor-grab,grab)}
#mg-cap[data-style=a] .mg-cap-sep{width:1px;height:var(--cap-icon);background:var(--cap-sep);margin:0 4px;flex:none}
/* B: labels face the game. */
#mg-cap[data-style=b] .mg-cap-s{display:flex;flex-direction:column;gap:4px;padding:4px;border-radius:calc(var(--cap-key)/2 + 4px)}
#mg-cap[data-style=b] .mg-cap-s>button{height:var(--cap-key);border-radius:calc(var(--cap-key)/2);display:grid;grid-template-columns:var(--cap-key) auto;justify-items:start;padding:0}
#mg-cap[data-style=b][data-side=right] .mg-cap-s>button{grid-template-columns:auto var(--cap-key);justify-items:end}
#mg-cap[data-style=b] .mg-cap-k{width:var(--cap-key);height:var(--cap-key);display:grid;place-items:center}
#mg-cap[data-style=b] .mg-cap-l{padding-right:16px}
#mg-cap[data-style=b][data-side=right] .mg-cap-l{order:-1;padding:0 0 0 16px}
#mg-cap[data-style=b] .mg-cap-brand{cursor:var(--mg-cursor-grab,grab)}
#mg-cap[data-style=b] .mg-cap-brand .mg-cap-l{color:var(--cap-ink);font-weight:600;letter-spacing:.04em}
#mg-cap:is([data-style=b],[data-style=c]) .mg-cap-sigil{width:calc(var(--cap-sigil) + 2px);height:calc(var(--cap-sigil) + 2px)}
#mg-cap[data-style=b] .mg-cap-s>button[data-active]::before{left:auto;right:4px;bottom:auto;top:50%;margin:-2px 0 0}
#mg-cap[data-style=b][data-side=right] .mg-cap-s>button[data-active]::before{right:auto;left:4px}
#mg-cap[data-style=b] .mg-cap-sep{height:1px;margin:0 8px;background:var(--cap-sep)}
#mg-cap[data-style=b][data-side=left] [data-act=fold] .mg-cap-i{transform:scaleX(-1)}
/* C: unfold the card from its own corner, keeping the dot in place. */
#mg-cap[data-style=c] .mg-cap-s{width:var(--cap-card-w);border-radius:20px;padding:8px}
#mg-cap[data-style=c] .mg-cap-dot{position:absolute;width:var(--cap-dot);height:var(--cap-dot);padding:0;display:grid;place-items:center;border-radius:50%;z-index:2;cursor:var(--mg-cursor-grab,grab)}
#mg-cap[data-style=c][data-v=t] .mg-cap-dot{top:0}#mg-cap[data-style=c][data-v=b] .mg-cap-dot{bottom:0}
#mg-cap[data-style=c][data-h=l] .mg-cap-dot{left:0}#mg-cap[data-style=c][data-h=r] .mg-cap-dot{right:0}
#mg-cap[data-style=c] .mg-cap-card{display:flex;flex-direction:column}
#mg-cap[data-style=c][data-v=b] .mg-cap-card{flex-direction:column-reverse}
#mg-cap[data-style=c] .mg-cap-head{height:calc(var(--cap-dot) - 8px);display:flex;align-items:center;gap:8px;margin:-4px 0 4px;font-weight:600;letter-spacing:.04em}
#mg-cap[data-style=c][data-v=b] .mg-cap-head{margin:4px 0 -4px}
#mg-cap[data-style=c][data-h=l] .mg-cap-head{padding-left:calc(var(--cap-dot) - 4px)}
#mg-cap[data-style=c][data-h=r] .mg-cap-head{padding-right:calc(var(--cap-dot) - 4px);flex-direction:row-reverse}
#mg-cap[data-style=c] .mg-cap-head small{font-size:var(--fs-note,12px);line-height:var(--lh-note,20px);font-weight:400;color:var(--cap-ink3)}
#mg-cap[data-style=c] .mg-cap-card button{width:100%;height:var(--cap-row);border-radius:12px;padding:0 12px;gap:12px;color:var(--cap-ink);display:grid;grid-template-columns:var(--cap-icon) 1fr auto;text-align:left;white-space:normal;line-height:calc(var(--cap-row)/2)}
#mg-cap[data-style=c] .mg-cap-card button>.mg-cap-i{color:var(--cap-ink2)}
#mg-cap[data-style=c] kbd{font:600 var(--fs-note,12px)/var(--lh-note,20px) "Cascadia Mono",Consolas,monospace;white-space:nowrap;padding:0 6px;border-radius:6px;background:rgba(240,229,218,.08);color:var(--cap-ink2);letter-spacing:0}
#mg-cap[data-style=c] .mg-cap-go{color:var(--cap-ink3);display:grid;place-items:center}
#mg-cap[data-style=c] .mg-cap-pin{height:var(--cap-row);display:flex;align-items:center;justify-content:space-between;padding:0 12px;margin-top:4px;border-top:1px solid rgba(240,229,218,.08);color:var(--cap-ink2);cursor:var(--mg-cursor-pointer,pointer)}
#mg-cap[data-style=c][data-v=b] .mg-cap-pin{margin:0 0 4px;border-top:0;border-bottom:1px solid rgba(240,229,218,.08)}
#mg-cap[data-style=c] .mg-cap-note{padding:4px 12px 8px;color:var(--cap-red-ink);font-size:var(--fs-note,12px);line-height:var(--lh-note,20px);text-wrap:pretty}
#mg-cap[data-style=c] .mg-cap-note:empty{display:none}
#mg-cap .mg-cap-switch{appearance:none;-webkit-appearance:none;flex:none;width:36px;height:20px;margin:0;border-radius:10px;background:rgba(240,229,218,.18);position:relative;cursor:var(--mg-cursor-pointer,pointer);transition:background-color var(--cap-mid) ease-out}
#mg-cap .mg-cap-switch::after{content:'';position:absolute;left:2px;top:2px;width:16px;height:16px;border-radius:8px;background:var(--cap-ink);transition:transform var(--cap-mid) var(--cap-ease-out)}
#mg-cap .mg-cap-switch:checked{background:var(--cap-red)}
#mg-cap .mg-cap-switch:checked::after{transform:translateX(16px)}
.mg-cap-set{--cap-mid:.22s;--cap-ease-out:cubic-bezier(.19,1,.22,1);--cap-muted:var(--mgc-ink-2,var(--megulit-picture-muted,#b9ada3));--cap-gold:var(--mgc-gold,#e8b84a);padding:16px 0;margin:0;container:cap-settings/inline-size}
.megulit-cn-dialog .mg-cap-set :is(h4,h5){margin:0 0 4px;color:var(--cap-gold);font-size:var(--fs-body,14px);font-weight:600;line-height:var(--lh-body,24px)}
.mg-cap-set small{display:block;color:var(--cap-muted);font-size:var(--fs-note,12px);line-height:var(--lh-note,20px);text-wrap:pretty}
.mg-cap-set [hidden]{display:none!important}
.mg-cap-set [data-cap-outrow]{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:8px 16px;margin-top:16px;border-radius:16px;background:rgba(214,164,52,.08);box-shadow:inset 0 0 0 1px rgba(214,164,52,.3);color:var(--cap-gold)}
.mg-cap-set .mg-cap-controls{display:grid;gap:8px;margin:0;padding:0;min-width:0;grid-template-columns:minmax(0,1fr)}
.megulit-cn-dialog .mg-cap-set .mg-cap-controls h5{margin:16px 0 0;color:var(--cap-gold)!important;font-size:var(--fs-body,14px)!important;line-height:var(--lh-body,24px)!important}
.mg-cap-set .mg-cap-controls .mg-cap-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);column-gap:16px;row-gap:4px;align-items:center;min-height:48px;margin:0}
.mg-cap-set .mg-cap-row>.megulit-look-label{align-self:start;padding-top:8px;line-height:var(--lh-body,24px);white-space:normal}
.mg-cap-set .mg-cap-row>:not(.megulit-look-label){grid-column:2/-1;min-width:0}
.mg-cap-set .mg-cap-row .mg-subtabs{display:grid!important;grid-template-columns:repeat(var(--mg-seg-cols,3),minmax(0,1fr))!important}
.mg-cap-set .mg-cap-controls .mg-cap-row .mg-subtabs>button{padding-inline:4px!important;min-width:0;white-space:normal;overflow-wrap:anywhere;line-height:1.25!important;text-wrap:balance}
.mg-cap-set .mg-cap-row .mg-cap-tiles{gap:4px;padding:4px;margin:0;border-radius:20px;background:color-mix(in srgb,currentColor 6%,transparent)}
.mg-cap-set .mg-cap-tiles>button{display:flex!important;flex-direction:column;justify-content:center;align-items:center;gap:4px;padding:12px 4px 8px!important;height:auto!important;border-radius:16px!important}
.mg-cap-set .mg-cap-tiles>button[aria-selected=true]{background:rgba(200,50,60,.22)!important;box-shadow:inset 0 0 0 1px rgba(200,50,60,.65)!important}
.mg-cap-set .mg-cap-tiles>button svg{width:52px;height:32px;flex:none}
.mg-cap-set .mg-cap-tiles>button svg .scr{fill:none;stroke:currentColor;stroke-opacity:.45}
.mg-cap-set .mg-cap-tiles>button svg .cap{fill:currentColor}
.mg-cap-set .mg-cap-tiles>button svg .txt{fill:currentColor;opacity:.25}
.mg-cap-set .mg-cap-tiles>button[aria-selected=true] svg .cap{fill:var(--menu-accent,#e0495a)}
.mg-cap-set [data-cap-custom]{display:flex;align-items:center;justify-content:space-between;gap:8px}
.mg-cap-set .mg-cap-reset{flex:none;margin:0!important}
.mg-cap-set [data-cap-row=setOpen][aria-disabled=true] :is(.megulit-look-label,.mg-subtabs){opacity:.45}
.mg-cap-set .mg-cap-always{display:flex;flex-direction:column;align-items:flex-start;gap:4px;justify-self:start}
.mg-cap-set .mg-cap-always>*{align-self:start;justify-self:start}
.mg-cap-set .megulit-bg-range>.megulit-look-num{max-width:80px;justify-self:end}
@container cap-settings (max-width:680px){
 .mg-cap-set .mg-cap-row [data-cap-pos=c]{--mg-seg-cols:2!important}
}
@media (prefers-reduced-motion:reduce){
 #mg-cap button,#mg-cap .mg-cap-switch,#mg-cap .mg-cap-switch::after{transition:none}
 #mg-cap button:enabled:active{transform:none}
 #mg-cap .mg-cap-b{transition:opacity .12s linear}
}
`;
  const style=document.createElement('style');style.id='megulit-capsule-style';style.textContent=css;document.head.append(style);
  /* geometry lives in a rule of its own: moving the capsule edits the CSSOM, not an attribute, so the page's mutation observers
     (hit regions, reader refresh) are not woken on every frame of a drag */
  const dyn=document.createElement('style');dyn.id='megulit-capsule-geometry';dyn.textContent='#mg-cap .mg-cap-b{}#mg-cap .mg-cap-hit{}';document.head.append(dyn);
  const [bodyRule,hitRule]=dyn.sheet.cssRules;
  const setBox=(rule,r)=>{rule.style.setProperty('left',Math.round(r.x)+'px');rule.style.setProperty('top',Math.round(r.y)+'px');if('w' in r){rule.style.setProperty('width',Math.round(r.w)+'px');rule.style.setProperty('height',Math.round(r.h)+'px');}};

  const rootEl=document.createElement('div');rootEl.id='mg-cap';rootEl.className='mg-cap';rootEl.hidden=true;rootEl.dataset.noI18n='';rootEl.toggleAttribute('data-host',!!host);rootEl.setAttribute('role','toolbar');
  const hit=document.createElement('div');hit.className='mg-cap-hit';hit.setAttribute('aria-hidden','true');
  const wrap=document.createElement('div');wrap.className='mg-cap-b';
  const surface=document.createElement('div');surface.className='mg-cap-s';wrap.append(surface);rootEl.append(hit,wrap);document.body.append(rootEl);

  const cur={state:'',painted:'',style:'',g:null,pos:null,place:null,want:null,settle:0,visible:false,hovered:false,tucked:false};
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
   const s=prefs.style;cur.style=s;rootEl.dataset.style=s;rootEl.dataset.open=prefs.expand;rootEl.dataset.size=prefs.size;
   delete rootEl.dataset.glass;
   surface.innerHTML='<div class="megulit-menu-bg mg-cap-glass" aria-hidden="true"><b></b><i></i></div>';
   rootEl.dataset.side=prefs.b.side;rootEl.dataset.v=prefs.c.corner[0];rootEl.dataset.h=prefs.c.corner[1];
   if(s==='a'){
    const left=document.createElement('div');left.className='mg-cap-g';left.dataset.show='open';
    const right=left.cloneNode();
    const tab=k=>button('tab:'+k,icon(k)+'<span>'+esc(t(k==='misc'?'look':k))+'</span>',t(k==='misc'?'lookTip':host?k:k+'Tip'));
    left.append(tab('translate'),...(host?['learn','voice']:['text','calibrate']).map(tab));
    if(!host)right.append(button('log',icon('log')+'<span>'+esc(t('log'))+'</span>',t('logTip')));
    right.append(tab('misc'),Object.assign(document.createElement('i'),{className:'mg-cap-sep'}),button('fold',icon('tuck')+'<span>'+esc(t('hide'))+'</span>',t('hideTip')));
    const brand=button('menu',DIAMOND+'<span>'+esc(t('brand'))+'</span>',t('menuTip'));brand.classList.add('mg-cap-brand');brand.dataset.show=host?'idle rest open':'rest open';
    surface.append(left,brand,right);
   }else if(s==='b'){
    const key=(act,label,title)=>{const b=button(act,'<span class="mg-cap-k">'+(act==='menu'?DIAMOND:icon(act==='fold'?'tuckR':act))+'</span><span class="mg-cap-l" data-show="open">'+esc(label)+'</span>',title);b.dataset.show='rest open';return b;};
    const brand=key('menu',t('brand'),t('menuTip'));brand.classList.add('mg-cap-brand');
    const sep=()=>{const i=document.createElement('i');i.className='mg-cap-sep';i.dataset.show='rest open';return i;};
    const tab=k=>key('tab:'+k,t(k),t(host?k:k+'Tip'));
    surface.append(brand,sep(),tab('translate'),...(host?['learn','voice']:['text','calibrate']).map(tab),sep(),
     host?key('tab:misc',t('look'),t('lookTip')):key('log',t('log'),t('logTip')),key('fold',t('hide'),t('hideTip')));
   }else{
    const dot=button('card',DIAMOND,t('menuTip'));dot.className='mg-cap-dot';dot.setAttribute('aria-label',t('cardTitle'));dot.dataset.show='idle rest open';dot.setAttribute('aria-expanded','false');
    const card=document.createElement('div');card.className='mg-cap-card';card.dataset.show='open';
    const head=document.createElement('div');head.className='mg-cap-head';head.innerHTML='<span>'+esc(t('brand'))+'</span><small>'+esc(t('cardTitle'))+'</small>';
    const row=(act,key,label,go)=>{
     if(key)key=keyOf(act,key).replace(/ /g,'+');
     const tail=go?'<span class="mg-cap-go">'+icon('go')+'</span>':key?'<kbd>'+esc(key)+'</kbd>':'';
     return button(act,icon(act)+'<span>'+esc(label)+'</span>'+tail);
    };
    const pin=document.createElement('label');pin.className='mg-cap-pin';pin.innerHTML='<span>'+esc(t('pin'))+'</span>';
    const sw=document.createElement('input');sw.type='checkbox';sw.className='mg-cap-switch';sw.setAttribute('role','switch');sw.checked=prefs.on;sw.dataset.capPin='';pin.append(sw);
    const msg=document.createElement('div');msg.className='mg-cap-note';msg.setAttribute('role','status');msg.textContent=note;
    if(host)card.append(head,row('menu','',t('rowMenu')),row('tab:translate','',t('rowTranslate'),true),row('tab:learn','',t('rowLearn'),true),pin,msg);
    else card.append(head,row('menu','Alt+T',t('rowMenu')),row('cover','Alt+H',t('rowHide')),row('log','L',t('rowLog')),row('tab:text','',t('rowText'),true),row('tab:calibrate','',t('rowCal'),true),pin,msg);
    surface.append(dot,card);
   }
   cur.g=null;cur.state=cur.painted='';paintTips();
  }
  /* the handle's tip says how to float or dock it; tips open toward the game, away from the edge the capsule sits on */
  function paintTips(){
   const tip=t(host?'menuTipHost':clickToOpen()&&cur.state!=='open'?'clickHint':prefs.out.on?'menuTipOut':'menuTip');for(const b of surface.querySelectorAll('[data-act=menu].mg-cap-brand,[data-act=card]'))b.dataset.mgTip=tip;
   const s=cur.style,side=s==='a'?'bottom':s==='b'?(rootEl.dataset.side==='right'?'left':'right'):(rootEl.dataset.h==='r'?'left':'right');
   rootEl.dataset.mgTipSide=host?(cur.pos&&cur.pos.y<window.innerHeight/2?'bottom':'top'):side;rootEl.toggleAttribute('data-out',prefs.out.on);
  }
  /* the open shape is the surface itself; rest and idle are rectangles inside it */
  function measure(){
   /* Try the chosen size first, then the smaller type steps. Only a client too narrow for the
      compact bar needs a scale. Restore the painted size until the new window region is ready. */
   const s=cur.style,prior=cur.scale||1,painted=rootEl.dataset.size,bounds=prefs.out.on?screen():view();
   let size,w,h,fit;
   for(let i=SIZES.indexOf(prefs.size);i>=0;i--){
    size=SIZES[i];if(rootEl.dataset.size!==size)rootEl.dataset.size=size;
    const box=surface.getBoundingClientRect();
    w=Math.ceil(box.width/prior-.0001);h=Math.ceil(box.height/prior-.0001);
    fit=Math.min((bounds.w-2*EDGE)/w,(bounds.h-2*EDGE)/h);
    if(fit>=1)break;
   }
   if(!w||!h){rootEl.dataset.size=painted;return null;}
   const css=getComputedStyle(rootEl),px=name=>parseFloat(css.getPropertyValue('--cap-'+name));
   const scale=Math.min(1,Math.max(.1,fit)),rail=px('key')+8,dot=px('dot');
   const g={w:w*scale,h:h*scale,size,scale,bounds,full:{x:0,y:0,w,h,r:s==='a'?h/2:s==='b'?rail/2:20}};
   if(s==='a'){const b=surface.querySelector('.mg-cap-brand'),iw=px('idle-w'),ih=px('idle-h');
    g.rest={x:b.offsetLeft,y:b.offsetTop,w:b.offsetWidth,h:b.offsetHeight,r:b.offsetHeight/2};
    /* A library host keeps its pill in view beside the reading controls. */
    g.idle=host?g.rest:{x:Math.round((w-iw)/2),y:2,w:iw,h:ih,r:ih/2};g.anchor=g.rest;g.hitIdle=g.rest;}
   else if(s==='b'){const right=rootEl.dataset.side==='right';g.rest={x:right?w-rail:0,y:0,w:rail,h,r:rail/2};
    g.idle={x:right?w-7:1,y:Math.round((h-56)/2),w:6,h:56,r:3};g.anchor=g.rest;g.hitIdle={x:right?w-16:0,y:g.idle.y-4,w:16,h:64};}
   else{const right=rootEl.dataset.h==='r',bottom=rootEl.dataset.v==='b';g.rest={x:right?w-dot:0,y:bottom?h-dot:0,w:dot,h:dot,r:dot/2};
    g.idle={x:g.rest.x+6,y:g.rest.y+6,w:dot-12,h:dot-12,r:dot/2-6};g.anchor=g.rest;g.hitIdle=g.rest;}
   if(size!==painted)rootEl.dataset.size=painted;
   if(scale!==1)for(const r of new Set([g.full,g.rest,g.idle,g.hitIdle]))for(const key of Object.keys(r))r[key]*=scale;
   return g;
  }
  const changingSize=g=>g.size!==rootEl.dataset.size||g.scale!==(cur.scale||1);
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
    if(rootEl.contains(n)||cur.style==='a'&&!prefs.out.on&&n.matches('.megulit-backlog'))continue;const st=window.getComputedStyle(n);if(st.display==='none'||st.visibility==='hidden'||Number(st.opacity)===0||n.closest('[hidden]'))continue;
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
   /* A wider client need not resize the desktop overlay or move a left-aligned bar. */
   if(changingSize(g)){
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
    hostGlass?.();
   };
   if(!slip||!animated()||cur.state==='idle'){apply();if(cur.tucked&&cur.state&&cur.state!=='idle'&&!cur.hovered&&!menuOpen())go('idle');return;}
   gsap.to(wrap,{opacity:0,duration:MOTION.slip.duration,ease:MOTION.slip.ease,onUpdate:hostGlass,onComplete:()=>{
    apply();if(!pending)gsap.to(wrap,{opacity:alpha(cur.state),duration:MOTION.slip.duration*1.6,ease:MOTION.slip.ease,onUpdate:hostGlass});
   }});
  }
  const alpha=state=>state==='idle'?prefs.opacity*(folded()?.6:1):1;
  const shown=(el,state)=>(el.dataset.show||'').split(' ').includes(state);
  /* the clip is tweened through plain numbers: a computed clip-path folds equal sides together, which string tweening cannot follow */
  const clipNow={t:0,r:0,b:0,l:0,rad:0};
  const clipTo=(g,r)=>({t:r.y/g.scale,r:(g.w-r.x-r.w)/g.scale,b:(g.h-r.y-r.h)/g.scale,l:r.x/g.scale,rad:r.r/g.scale});
  const paintClip=()=>{surface.style.clipPath='inset('+clipNow.t+'px '+clipNow.r+'px '+clipNow.b+'px '+clipNow.l+'px round '+clipNow.rad+'px)';};

  /* The book's blur is outside the iframe. It follows this frame's clip and transform, even mid-tween. */
  const hostGlass=host?reportGlass:undefined;
  function glassBounds(){
   const r=surface.getBoundingClientRect(),s=cur.scale||1;
   return {left:r.left+clipNow.l*s,top:r.top+clipNow.t*s,right:r.right-clipNow.r*s,bottom:r.bottom-clipNow.b*s,
    radius:clipNow.rad*s,opacity:Number(getComputedStyle(wrap).opacity)};
  }
  function reportGlass(){
   if(!cur.visible||cur.state==='idle'&&!warmHit)delete rootEl.dataset.glass;
   window.__megulitGlassReport?.();
  }
  function go(next,opt={}){
   const g=geom();if(!g||!cur.pos)return;
   if(next===cur.state&&!opt.force)return;
   if(warmHit){warmHit=null;delete rootEl.dataset.warm;}
   /* A second request can replace the first while its region is still pending. Only a
      shape painted on this surface can be the starting clip for the next animation. */
   const prev=cur.painted;cur.state=next;rootEl.dataset.state=next;if(clickToOpen())paintTips();
   const before=prev?hitFor(g,prev):null,after=hitFor(g,next),target=before?union(before,after):after;
   const resizing=prev&&shownHit&&changingSize(g),need=resizing?union(shownHit,target):target;
   setHit(need);
   const items=[...surface.querySelectorAll('[data-show]')],on=items.filter(n=>shown(n,next)),off=items.filter(n=>!shown(n,next));
   const dot=surface.querySelector('.mg-cap-dot');if(dot)dot.setAttribute('aria-expanded',String(next==='open'));
   if(tl){tl.kill();tl=null;
    if(cur.style==='a')gsap.set(surface.querySelectorAll('.mg-cap-g>*'),{clearProps:'transform,opacity'});
   }
   /* nothing of the new shape is painted before its region is on the window: the old shape stays (a first showing stays hidden) */
   if(!resizing&&(!prev||opt.instant)&&regionWaits()&&!inside(need,shownHit)){
    wrap.style.transition='none';wrap.style.opacity='0';
   }
   whenShown(need,()=>{if(cur.state===next)paint(g,prev,next,after,items,on,off,opt);});
  }
  function paint(g,prev,next,after,items,on,off,opt){
   cur.painted=next;
   wrap.style.transition='';
   if(changingSize(g)){
    rootEl.dataset.size=g.size;cur.scale=g.scale;bodyRule.style.setProperty('--cap-scale',g.scale===1?'none':String(g.scale));setBox(bodyRule,cur.pos);
   }
   const finish=()=>{tl=null;if(cur.state===next){wrap.style.opacity=String(alpha(next));setHit(after);}};
   if(!animated()||opt.instant||!prev){
    Object.assign(clipNow,clipTo(g,shape(g,next)));paintClip();for(const n of on)n.style.opacity='1';for(const n of off)n.style.opacity='0';
    if(gsap)gsap.set([surface,wrap,...items],{clearProps:'transform'});finish();reportGlass();return;
   }
   reportGlass();
   const m=next==='open'?MOTION.open:next==='idle'?MOTION.idle:MOTION.close;
   const fresh=on.filter(n=>!prev||!shown(n,prev)),axis=cur.style==='b'?'x':'y',from=cur.style==='b'?(rootEl.dataset.side==='right'?6:-6):cur.style==='c'?(rootEl.dataset.v==='b'?4:-4):-3;
   tl=gsap.timeline({onUpdate:hostGlass,onComplete:finish});
   tl.to(clipNow,{...clipTo(g,shape(g,next)),duration:m.duration,ease:m.ease,onUpdate:paintClip},0)
    .to(wrap,{opacity:alpha(next),duration:m.duration*.7,ease:'power1.out'},0)
    .to(off,{opacity:0,[axis]:-from/2,duration:MOTION.hide.duration,ease:MOTION.hide.ease},0);
   /* Both arms of A reveal the buttons nearest the brand first. */
   const arms=cur.style==='a'&&next==='open'?fresh.filter(n=>n.matches('.mg-cap-g')):[];
   if(arms.length){
    const [left,right]=arms;gsap.set(arms,{opacity:1,clearProps:'transform'});
    const l=[...left.children].reverse(),r=[...right.children];
    for(let i=0;i<Math.max(l.length,r.length);i++)tl.fromTo([l[i],r[i]].filter(Boolean),{opacity:0,y:from},
     {opacity:1,y:0,duration:MOTION.show.duration,ease:MOTION.show.ease,clearProps:'transform,opacity'},.06+i*MOTION.show.stagger);
   }
   const entering=fresh.filter(n=>!arms.includes(n));
   if(entering.length)tl.fromTo(entering,{opacity:0,[axis]:from},{opacity:1,[axis]:0,duration:MOTION.show.duration,ease:MOTION.show.ease,stagger:next==='open'?MOTION.show.stagger:0,clearProps:'transform'},next==='open'?.06:.1);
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
   const menu=menuOpen(),backToBook=host&&cur.hadMenu&&!menu;
   cur.hadMenu=menu;
   paintFold();
   if(cur.preview){
    if(editing()){go('idle',{instant:true});return;}
    cur.preview=false;timer('preview',null);
   }
   if(folded()){timer('idle',null);timer('intent',null);go('idle');return;}
   /* pointed at while it comes back from the handle (常驻 switched on, menu opened over it): show it, do not stay a line */
   if(cur.hovered){if(cur.state==='idle'||cur.state==='')go(cur.style==='c'||clickToOpen()?'rest':'open');if(cur.style==='c'&&cur.state==='open')timer('leave',null);return;}
   /* 2026-11-27 the 新手引导 holds the capsule open while it explains it (onboarding.js), so it does not fade to idle under the light */
   if(cur.held){go(cur.held);timer('idle',null);return;}
   if(editing()){go('rest');timer('idle',null);return;}
   if(menu&&cur.style!=='c'){go(fitsOpen()?'open':'rest');timer('idle',null);return;}
   /* The book blurs both the menu and the resting capsule. Release the menu's hold straight to idle
      so an inactive capsule leaves no blur behind the iframe after the panel closes. */
   if(backToBook){timer('idle',null);cur.firstShow=false;go('idle');return;}
   if(cur.state==='open'||cur.state===''){go('rest');}
   if(cur.tucked){go('idle');return;}
   if(cur.state!=='idle'&&!timers.idle)timer('idle',cur.firstShow?FIRST_IDLE_MS:IDLE_MS,()=>{cur.firstShow=false;if(!cur.hovered&&!drag&&!(menuOpen()&&cur.style!=='c'))go('idle');});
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
   setHit(r);warmHit=r;rootEl.dataset.warm='';reportGlass();whenShown(r,()=>{});}
  /* only the early ask is taken back: a shape that go() is showing or closing keeps its region */
  function cool(){if(!warmHit)return;const cancel=curHit===warmHit;warmHit=null;delete rootEl.dataset.warm;reportGlass();if(!cancel)return;dropWait();const g=geom();if(g&&cur.pos&&cur.state)setHit(hitFor(g,cur.state));}
  /* hover: A and B open after a short intent delay; C only brightens and opens on click */
  rootEl.addEventListener('pointerover',e=>{if(rootEl.contains(e.relatedTarget)||drag)return;cur.hovered=true;cur.firstShow=false;timer('idle',null);timer('leave',null);
   if(folded())return;
   if(cur.state==='idle')go('rest');
   if(cur.style==='c'||clickToOpen())return;
   if(cur.state!=='open'){warm();timer('intent',INTENT_MS,()=>{if(cur.hovered&&!drag)go('open');});}});
  rootEl.addEventListener('pointerout',e=>{if(rootEl.contains(e.relatedTarget)||drag)return;cur.hovered=false;timer('intent',null);cool();if(folded())return;
   timer('leave',(cur.style==='c'||clickToOpen())&&cur.state==='open'?CARD_GRACE_MS:GRACE_MS,()=>{if(!cur.hovered)settle();});});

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
   if(cur.state!=='rest')go('rest',{instant:true});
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
   cur.pos={x,y};setBox(bodyRule,cur.pos);hostGlass?.();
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
   if(canSnap&&animated()&&cur.pos){const g2=geom(),to=vp(g2.anchor);gsap.fromTo(wrap,{x:fromAnchor.x-to.x,y:fromAnchor.y-to.y},{x:0,y:0,duration:MOTION.snap.duration,ease:MOTION.snap.ease,clearProps:'transform',onUpdate:hostGlass,onComplete:()=>setHit(hitFor(geom(),cur.state))});}
   if(cur.g&&cur.state)setHit(canSnap&&animated()&&cur.pos?union(hitFor(cur.g,cur.state),grow(fromAnchor)):hitFor(cur.g,cur.state));
   if(cur.style!=='a'||!cur.hovered)settle();
  }

  /* visibility: bound to a game; the capsule, or the handle it is tucked into (never nothing, so it can always be found again) */
  function wanted(){if(host)return host.visible?.()===true;const body=document.body;return body.classList.contains('megulit-ui-translation')&&body.classList.contains('megulit-gal-bound');}
  let tick=0;
  function refresh(){
   const want=wanted();
   if(want!==cur.visible){
    cur.visible=want;cur.hadMenu=false;rootEl.hidden=!want;
    if(want){loadGsap();if(cur.style!==prefs.style)build();cur.g=null;cur.pos=null;cur.state=cur.painted='';cur.firstShow=true;layout(true);go('rest',{instant:true});settle();if(!tick)tick=setInterval(()=>{layout(false);syncActive();},TICK_MS);}
    else{clearInterval(tick);tick=0;for(const k of Object.keys(timers))timer(k,null);if(tl){tl.kill();tl=null;}dropWait();curHit=shownHit=warmHit=null;delete rootEl.dataset.warm;cur.state='';cur.pos=null;reportGlass();window.__megulitHitRegionsRefresh?.();}
   }
   if(!cur.visible)return;
   syncActive();layout(false);settle();
  }
  /* back into the game at the style's own spot; the floating spot stays remembered for the next time it is dragged out */
  function dock(){if(host)return;if(prefs.out.on)setPrefs({out:{...prefs.out,on:false}});}
  function setPrefs(patch,opt={}){
   if(cur.preview&&(opt.restore||!Object.hasOwn(patch,'opacity'))){cur.preview=false;timer('preview',null);}
   const was=prefs;prefs=normalize({...prefs,...patch});if(!opt.restore&&Object.keys(patch).length)save();
   if(was.size!==prefs.size||was.out.on!==prefs.out.on){cur.g=null;opt={...opt,relayout:true};}
   if(!opt.restore&&!was.on&&prefs.on){const r=press(was,'unfold',{coverHidden:document.body.classList.contains('megulit-cover-hidden')});if(r.send)send(r.send);}
   if(was.out.on!==prefs.out.on||was.out.x!==prefs.out.x||was.out.y!==prefs.out.y){paintTips();if(!opt.rebuild&&prefs.style===cur.style)opt={...opt,relayout:true};}
   if(opt.from==='card'&&was.on&&!prefs.on){note=t('pinOff');const msg=surface.querySelector('.mg-cap-note');if(msg)msg.textContent=note;timer('note',2200,()=>{note='';const m=surface.querySelector('.mg-cap-note');if(m)m.textContent='';refresh();});}
   if(prefs.style!==cur.style||opt.rebuild){if(tl){tl.kill();tl=null;}build();cur.pos=null;cur.place=null;if(cur.visible){layout(true);go('rest',{instant:true});cur.firstShow=true;settle();}}
   else if(opt.relayout){cur.pos=null;cur.place=null;layout(true);if(cur.state)go(cur.state,{force:true,instant:true});}
   if(was.opacity!==prefs.opacity&&cur.state&&!tl&&!pending)wrap.style.opacity=String(alpha(cur.state));
   if(was.expand!==prefs.expand){timer('intent',null);paintTips();}
   rootEl.dataset.open=prefs.expand;
   const pin=surface.querySelector('[data-cap-pin]');if(pin)pin.checked=prefs.on;
   refresh();paintSettings();
  }

  /* Alt+T → 外观: the switch, the three styles with a small picture each, and a reset of the current style's position */
  const PIC={a:'<svg viewBox="0 0 42 26" aria-hidden="true"><rect class="scr" x=".5" y=".5" width="41" height="25" rx="3"/><rect class="txt" x="6" y="17" width="30" height="5" rx="1"/><rect class="cap" x="15" y="3" width="12" height="3.4" rx="1.7"/></svg>',
   b:'<svg viewBox="0 0 42 26" aria-hidden="true"><rect class="scr" x=".5" y=".5" width="41" height="25" rx="3"/><rect class="txt" x="6" y="17" width="26" height="5" rx="1"/><rect class="cap" x="35" y="5" width="3.6" height="12" rx="1.8"/></svg>',
   c:'<svg viewBox="0 0 42 26" aria-hidden="true"><rect class="scr" x=".5" y=".5" width="41" height="25" rx="3"/><rect class="txt" x="6" y="17" width="30" height="5" rx="1"/><circle class="cap" cx="5.5" cy="5.5" r="2.4"/></svg>'};
  const POSITIONS={a:['0','0.5','1'],b:['left','right'],c:['tl','tr','bl','br']};
  function previewOpacity(value,held){
   if(!Number.isFinite(value))return;
   cur.preview=true;timer('preview',null);
   setPrefs({opacity:value/100});
   if(!held)finishPreview();
  }
  function finishPreview(){
   if(cur.preview)timer('preview',600,()=>{cur.preview=false;settle();});
  }
  function buildSettings(panel){
   const box=document.createElement('section');box.className='mg-cap-set';box.dataset.noI18n='';
   const copy=(tag,name)=>'<'+tag+(tag==='h5'?' class="mg-group-title"':'')+' data-cap-copy="'+name+'"></'+tag+'>';
   const row=(name,control,extra='',hint='')=>'<div class="setting-row megulit-look-row mg-cap-row" data-cap-row="'+name+'">'+
    '<span class="megulit-look-label">'+copy('span',name)+hint+'</span>'+control+extra+'</div>';
   const tabs=(key,values)=>'<div class="mg-subtabs megulit-look-chips" role="tablist" data-cap-'+key+' style="--mg-seg-cols:'+values.length+'">'+
    values.map(v=>'<button type="button" role="tab" data-cap-'+key+'-value="'+v+'"></button>').join('')+'</div>';
   const styles='<div class="mg-subtabs mg-cap-tiles" role="tablist">'+STYLES.map(s=>'<button type="button" role="tab" data-cap-style="'+s+'">'+PIC[s]+
    copy('span','style'+s.toUpperCase())+'</button>').join('')+'</div>';
   const reset='<button type="button" class="mg-cap-reset" data-cap-reset data-cap-copy="reset"></button>';
   const alpha='<div class="megulit-bg-range"><input type="range" min="20" max="100" step="5" data-cap-alpha>'+
    '<label class="megulit-look-num"><input type="number" min="20" max="100" step="5" inputmode="numeric" data-cap-num="opacity"><span>%</span></label></div>';
   const pin='<label class="mg-cap-always"><input type="checkbox" role="switch" data-cap-on>'+copy('small','setOnHint')+'</label>';
   box.innerHTML=copy('h4','setTitle')+copy('small','setHint')+
    '<div data-cap-outrow hidden><span>'+copy('b','setOut')+copy('small','setOutHint')+'</span><button type="button" class="mg-cap-reset" data-cap-dock data-cap-copy="dock"></button></div>'+
    '<div class="megulit-look mg-cap-controls">'+(host?'':copy('h5','grpPlace'))+
    row('setStyle',styles,'<small class="mg-cap-desc" data-cap-desc></small>')+
    (host?reset:row('setPos',tabs('pos',[]),'<div data-cap-custom hidden>'+copy('small','posCustom')+reset+'</div>')+
    copy('h5','grpLook')+row('setSize',tabs('size',SIZES))+row('setAlpha',alpha,'',copy('small','setAlphaHint'))+
    copy('h5','grpOpen')+row('setOpen',tabs('open',['hover','click']),copy('small','openC')))+row('setOn',pin)+'</div>';
   box.querySelector('[data-cap-on]').onchange=e=>setPrefs({on:e.target.checked});
   for(const b of box.querySelectorAll('[data-cap-style]'))b.onclick=()=>setPrefs({style:b.dataset.capStyle});
   box.querySelector('[data-cap-reset]').onclick=()=>{const s=prefs.style,d=host?home():clean({});setPrefs({[s]:d[s],out:host?{...d.out,on:true}:{...prefs.out,on:false}},{relayout:true});};
   box.querySelector('[data-cap-dock]').onclick=dock;
   if(!host){
    const pos=box.querySelector('[data-cap-pos]');
    pos.onclick=e=>{
     const value=e.target.closest('button')?.dataset.capPosValue;if(!value)return;
     const s=prefs.style,spot=s==='a'?{x:Number(value)}:s==='b'?{side:value,y:.42}:{corner:value};
     setPrefs({[s]:spot,out:{...prefs.out,on:false}},{relayout:true});
    };
    for(const b of box.querySelectorAll('[data-cap-size-value]'))b.onclick=()=>setPrefs({size:b.dataset.capSizeValue});
    for(const b of box.querySelectorAll('[data-cap-open-value]'))b.onclick=()=>setPrefs({expand:b.dataset.capOpenValue});
    const slider=box.querySelector('[data-cap-alpha]'),number=box.querySelector('[data-cap-num]');
    slider.oninput=()=>previewOpacity(slider.valueAsNumber,slider.matches(':active'));
    slider.onchange=slider.onpointerup=slider.onpointercancel=finishPreview;
    number.onchange=()=>{previewOpacity(number.valueAsNumber,false);number.value=Math.round(prefs.opacity*100);};
    number.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();number.onchange();number.select();}};
   }
   panel.prepend(box);paintSettings();
  }
  function paintControls(box){
   const s=prefs.style,corner=s==='c',floating=prefs.out.on,position=box.querySelector('[data-cap-pos]');
   if(position.dataset.capPos!==s){
    position.dataset.capPos=s;position.style.setProperty('--mg-seg-cols',POSITIONS[s].length);
    position.replaceChildren(...POSITIONS[s].map(v=>{const b=document.createElement('button');b.type='button';b.setAttribute('role','tab');b.dataset.capPosValue=v;return b;}));
   }
   const choices=(key,label,labels,selected,disabled=false)=>{
    const group=box.querySelector('[data-cap-'+key+']');group.setAttribute('aria-label',t(label));
    group.setAttribute('aria-disabled',String(disabled));
    Array.from(group.children).forEach((b,i)=>{
     const word=t(labels)[i];if(b.textContent!==word)b.textContent=word;
     b.setAttribute('aria-selected',String(selected(b.getAttribute('data-cap-'+key+'-value'))));b.disabled=disabled;
    });
   };
   choices('pos','setPos','pos'+s.toUpperCase(),v=>!floating&&(s==='a'?Math.abs(prefs.a.x-Number(v))<.02:v===(s==='b'?prefs.b.side:prefs.c.corner)));
   choices('size','setSize','sizes',v=>v===prefs.size);
   choices('open','setOpen','opens',v=>v===(corner?'click':prefs.expand),corner);
   box.querySelector('[data-cap-row=setOpen]').setAttribute('aria-disabled',String(corner));
   box.querySelector('[data-cap-copy=openC]').hidden=!corner;
   box.querySelector('[data-cap-custom]').hidden=s!=='a'||floating||!!position.querySelector('[aria-selected=true]');
   for(const input of box.querySelectorAll('[data-cap-alpha],[data-cap-num]')){
    input.setAttribute('aria-label',t('setAlpha'));const v=String(Math.round(prefs.opacity*100));
    if((input.type==='range'||document.activeElement!==input)&&input.value!==v)input.value=v;
   }
  }
  function paintSettings(){
   for(const box of document.querySelectorAll('.mg-cap-set')){
    for(const n of box.querySelectorAll('[data-cap-copy]')){const v=t(host&&n.dataset.capCopy==='setHint'?'setHintHost':n.dataset.capCopy);if(n.textContent!==v)n.textContent=v;}
    if(!host)paintControls(box);
    box.querySelector('.mg-cap-tiles').setAttribute('aria-label',t('setStyle'));
    const on=box.querySelector('[data-cap-on]');on.setAttribute('aria-label',t('setOn'));if(on.checked!==prefs.on)on.checked=prefs.on;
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
  window.addEventListener('megulit-language-change',()=>{if(cur.visible)setPrefs({},{rebuild:true});else build();paintSettings();});
  window.MeguHotkeys?.onChange(()=>{if(cur.visible)setPrefs({},{rebuild:true});else build();paintSettings();});
  window.addEventListener('keydown',e=>{if(e.key==='Escape'&&(cur.style==='c'||clickToOpen())&&cur.state==='open'){go('rest');settle();}});
  document.fonts?.ready.then(()=>{if(cur.visible){cur.g=null;layout(true);if(cur.state)go(cur.state,{force:true,instant:true});}});
  build();
  window.__megulitCapsule={settings,glassBounds,prefs:()=>({...prefs}),set:(p,o)=>setPrefs(p,o||{}),state:()=>({state:cur.state,style:cur.style,visible:cur.visible,tucked:cur.tucked,out:prefs.out.on,folded:folded(),side:rootEl.dataset.side||'',corner:(rootEl.dataset.v||'')+(rootEl.dataset.h||'')}),
   rect:()=>{const g=geom();return g&&cur.pos?vp(shape(g,cur.state||'rest')):null;},refresh:()=>{cur.g=null;layout(true);refresh();},/* the host's page changed (a menu opened): look for a free spot now, not at the next tick */avoid:()=>layout(false),hold:state=>{cur.held=['open','rest'].includes(state)?state:'';settle();},dock,core};
  schedule();
 }
 return {core,install};
});
