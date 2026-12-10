/* SPDX-License-Identifier: GPL-3.0-or-later */
/* The in-game panels' look, shared by Settings → 游戏内面板 (web/settings-ingame.js, web/settings-compact.js) and the Alt+T menu's
   外观 page (web/reader/modules/background.js), so both explain and show it the same way (owner, 2026-12-07: 「设置页和 Alt+T 外观页
   共用同一份结构，别各写一套」):
   - USES: which slider groups a background style uses (背景图 → picture + panel, 毛玻璃 → glass + panel, both → all, 纯色 → panel);
   - GROUPS: the three groups, their keys and one line each on what they change;
   - WORDS: the 外观 page's two lines.
   Both show the real panels, not drawings: web/reader/panel-preview.html draws them for the Settings preview and the 外观 page's cards. */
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
 root.MeguPanelLook={PANELS,STYLES,USES,GROUPS,WORDS,groupOf,word,lang:L};
})(typeof globalThis!=='undefined'?globalThis:this);
