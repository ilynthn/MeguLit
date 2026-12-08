/* SPDX-License-Identifier: GPL-3.0-or-later */
/* The in-game panels' look, shared by Settings → 游戏内面板 (web/settings-ingame.js, web/settings-compact.js) and the Alt+T menu's
   外观 page (web/reader/modules/background.js), so both explain and show it the same way (owner, 2026-12-07: 「设置页和 Alt+T 外观页
   共用同一份结构，别各写一套」):
   - USES: which slider groups a background style uses (背景图 → picture + panel, 毛玻璃 → glass + panel, both → all, 纯色 → panel);
   - GROUPS: the three groups, their keys and one line each on what they change;
   - thumb(): the Alt+T 外观 page's small cards, one per panel (the Settings preview shows the real panels instead,
     web/reader/panel-preview.html): a small live picture of a panel (Alt+T menu rows, dialogue log lines, a lookup card) drawn the way the panel is drawn:
     the background layer (picture and/or glass over the panel colour) at the panel's opacity, its corners and its border.
     Sizes are in container units, so the same markup fills a 150 px card or a wide preview. */
(function(root){
 'use strict';
 const T=(zh,en,ja)=>({zh,en,ja});
 const L=lang=>{const l=String(lang||'zh').slice(0,2);return l==='en'||l==='ja'?l:'zh';};
 const PANELS=[['menu',T('Alt+T 菜单','Alt+T menu','Alt+T メニュー')],['log',T('对话记录','Dialogue log','会話ログ')],['card',T('点读窗口','Lookup card','辞書カード')]];
 const STYLES=[['image',T('背景图','Picture','背景画像')],['glass',T('毛玻璃','Frosted glass','すりガラス')],['both',T('背景图 + 毛玻璃','Picture + glass','画像＋すりガラス')],['plain',T('纯色','Plain','単色')]];
 const USES={image:['image','panel'],glass:['glass','panel'],both:['image','glass','panel'],plain:['panel']};
 const GROUPS=[
  {id:'image',keys:['blur','dim','saturate'],title:T('背景图','Picture','背景画像'),note:T('面板底下垫的那张图：模糊、变暗和饱和度。','The picture under the panel: blur, dimming and saturation.','パネルの下に敷く画像：ぼかし・暗さ・彩度。')},
  {id:'glass',keys:['glassBlur','glassDim','glassSaturate'],title:T('毛玻璃','Frosted glass','すりガラス'),note:T('透过面板看到的游戏画面，磨砂的模糊、变暗和饱和度。','The game seen through the panel: how blurred, dimmed and saturated the frosting is.','パネル越しに見えるゲーム画面のすりガラス：ぼかし・暗さ・彩度。')},
  {id:'panel',keys:['alpha','radius','border'],title:T('面板','Panel','パネル'),note:T('面板本身：背景有多不透明、圆角和边框亮度。','The panel itself: how opaque its background is, its corners and its border.','パネル本体：背景の不透明度・角の丸み・枠の明るさ。')}
 ];
 const WORDS={pick:T('点选要调的面板，改动即时显示在卡片上','Pick the panel to adjust; changes show on its card at once','調整するパネルを選んでください。変更はすぐカードに表示されます'),
  style:T('背景样式','Background style','背景のスタイル')};
 const groupOf=key=>GROUPS.find(g=>g.keys.includes(String(key).split('.').pop()))?.id||'';
 const word=(w,lang)=>w[L(lang)]||w.zh;
 const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'})[c]);
 const num=(v,d)=>Number.isFinite(Number(v))?Number(v):d;
 /* spans only: hosts size small and b with their own heavy rules */
 const BODY={
  menu:()=>`<div class="pl-title">MeguLit</div>${[1,1,0,1].map(on=>`<div class="pl-row"><span class="pl-line"></span><span class="pl-switch${on?' on':''}"></span></div>`).join('')}`,
  log:()=>[['めぐみん','「我が名はめぐみん！」','「吾名惠惠！」'],['','風が冷たい夜だった。','那是个寒风凛冽的夜晚。'],['カズマ','「またか……」','「又来了……」']].map(([n,j,z])=>`<div class="pl-log"><span class="pl-name">${esc(n||'·')}</span><span class="pl-src">${esc(j)}</span><span class="pl-tr">${esc(z)}</span></div>`).join(''),
  card:()=>`<div class="pl-word">漆黒<span class="pl-reading">しっこく</span></div><div class="pl-def">名詞 · 漆黑；乌黑发亮的黑色</div><div class="pl-def dim">漆黒の闇に包まれる</div>`
 };
 /* v: {surface, blur, dim, saturate, alpha, radius, border, glassBlur, glassDim, glassSaturate} in the stored units.
    o.scene: CSS image behind the panel (what glass blurs); o.picture: CSS image of the panel's picture; o.filtered: the picture
    already carries blur/dim/saturation (the Alt+T menu renders it so), otherwise they are applied here. */
 function thumb(kind,v,o={}){
  const surface=USES[v.surface]?v.surface:'image',image=surface==='image'||surface==='both',glass=surface==='glass'||surface==='both';
  const alpha=Math.max(0,Math.min(100,num(v.alpha,62)))/100,border=Math.max(0,Math.min(100,num(v.border,8)))/100,radius=Math.max(0,num(v.radius,18));
  const effects=(b,d,s)=>`blur(calc(${num(b,0)} * var(--pl-px))) brightness(${1-num(d,0)/100}) saturate(${num(s,100)}%)`;
  /* the images go into style="…": a quote inside url("…") would end the attribute */
  const quote=v=>String(v).replace(/"/g,'&quot;'),scene=o.scene?`background-image:${quote(o.scene)}`:'';
  return `<div class="pl-frame"><div class="pl-scene" data-panel="${kind}" data-surface="${surface}" style="${scene}"><div class="pl-panel pl-${kind}" data-part="panel" style="border-radius:calc(${radius} * var(--pl-px));border-color:rgba(255,255,255,${border.toFixed(3)})">`+
   `<div class="pl-layer" style="opacity:${alpha.toFixed(3)}">${glass?`<i class="pl-glass" data-part="glass" style="${scene};filter:${effects(v.glassBlur,v.glassDim,v.glassSaturate)}"></i>`:''}${image&&o.picture?`<i class="pl-pic" data-part="image" style="background-image:${quote(o.picture)};${o.filtered?'':`filter:${effects(v.blur,v.dim,v.saturate)}`}${glass?';opacity:.55':''}"></i>`:''}</div>`+
   `<div class="pl-body">${BODY[kind]()}</div></div></div></div>`;
 }
 root.MeguPanelLook={PANELS,STYLES,USES,GROUPS,WORDS,groupOf,thumb,word,lang:L};
})(typeof globalThis!=='undefined'?globalThis:this);
