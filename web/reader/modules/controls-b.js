/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 2026-11-13 (user: 落地 B) Control system B「红魔魔导书·进阶」in the in-game reader: Alt+T menu, word card, backlog, HUD.
   Same language as the launcher (web/controls-b.css, tokens in web/controls-b-tokens.css): one 2px radius, hover is a
   whisper, press settles, red = commit / you are here, gold = keyboard focus only, the diamond marks the current page,
   the switch knob and the radio core. In-game controls only change colour: nothing moves or glows over the game.
   Loaded last; rules sit under one high-specificity root so they win over the older module styles without editing them.
   The shared tokens follow the reader's own appearance (bootstrap.js sets --theme-* for light / dark / black). */
(function installControlsB(){
 'use strict';
 if(document.getElementById('megulit-controls-b'))return;
 const R='html:not(#mgr1):not(#mgr2):not(#mgr3):not(#mgr4):not(#mgr5):not(#mgr6):not(#mgr7):not(#mgr8)';
 /* 2026-12-14 Alt+T grid (owner: 记录 / 文字 的下半部分「简直是灾难」; megulit-ui-design 「网格与版式」): every page but 学习 sits on
    one 6-column grid with a 12 px gutter on a 4 px unit. A setting row is 标签 | 控件 | 数值: the label spans two columns, the
    control three, the value box one; a switch leads its label and an optional note; a select spans control and
    value. Rows are 40 px, groups are set apart by space instead of lines. The 外观 rows (.megulit-look-row) use the same tracks. */
 const A=R+':not(#mga1):not(#mga2) body .megulit-cn-dialog';
 /* 点读卡 (see its section below) */
 const K=R+':not(#mgq1):not(#mgq2) body .megulit-selection-card',KEN=K.replace(/^html/,'html:lang(en)');
 const PG=A+' .megulit-menu-content [data-menu-category]:not([data-menu-category=learn])';
 const NO=':not([hidden]):not(.megulit-ac-off):not(.megulit-look *:not([data-ac-id=appearance])):not(.mg-cap-set *):not(.megulit-log-preview *):not(.megulit-speaker-pick *)';
 const C3='calc((100% - 60px) / 3 + 12px) minmax(0,1fr) max(56px,(100% - 60px) / 6)',C2='calc((100% - 60px) / 3 + 12px) minmax(0,1fr)';
 const css=String.raw`
${R} body{
 & .megulit-cn-dialog,& .megulit-selection-card,& .megulit-backlog{
  /* 2026-11-19 (user: alt+t 菜单选中的高亮做和谐点, 太割裂): keyboard focus is a soft warm-gold hairline with a faint glow, not a bright orange box; the shape follows the element; a mouse click shows nothing (:focus-visible only) */
  & :is(button,summary,input,select,textarea,[role=tab]):focus-visible{outline:1px solid color-mix(in srgb,var(--mgc-gold) 40%,transparent)!important;outline-offset:1px!important;box-shadow:0 0 0 3px color-mix(in srgb,var(--mgc-gold) 12%,transparent),0 0 14px color-mix(in srgb,var(--mgc-gold) 16%,transparent)!important}
  & summary:focus-visible{outline:none!important;border-radius:10px;background-color:color-mix(in srgb,var(--mgc-gold) 5%,transparent)!important;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--mgc-gold) 26%,transparent),0 0 14px color-mix(in srgb,var(--mgc-gold) 10%,transparent)!important}
  & [role=tab]:focus-visible{border-radius:8px;background-color:color-mix(in srgb,var(--mgc-gold) 7%,transparent)!important}
  & input[type=range]:focus-visible{outline:none!important;box-shadow:none!important}
  & input[type=range]:focus-visible{filter:drop-shadow(0 0 3px color-mix(in srgb,var(--mgc-gold) 70%,transparent)) drop-shadow(0 0 8px color-mix(in srgb,var(--mgc-gold) 30%,transparent))}
 }

 /* ---------- Alt+T rail: a hairline spine, the current page gets the red rule and the diamond ---------- */
 & .megulit-menu-tabs{border-right:0!important}
 & .megulit-menu-tabs button{position:relative;border:0!important;border-radius:var(--mgc-r)!important;background:transparent!important;color:var(--mgc-ink-2)!important;box-shadow:none!important;transform:none!important;
  font-family:var(--mgc-ui)!important;letter-spacing:.06em!important;transition:background-color var(--mgc-t),color var(--mgc-t)!important}
 & .megulit-menu-tabs button:hover{background:var(--mgc-tint)!important;color:var(--mgc-ink)!important}
 & .megulit-menu-tabs button:active{background:var(--mgc-tint-2)!important}
 & .megulit-menu-tabs button[aria-selected=true]{color:var(--mgc-ink)!important;font-weight:600!important;background:linear-gradient(90deg,color-mix(in srgb,var(--mgc-red) 18%,transparent),transparent)!important;box-shadow:inset 2px 0 0 var(--mgc-red)!important}
 & .megulit-menu-tabs button[aria-selected=true] svg{color:var(--mgc-red-ink)!important}
 & .megulit-menu-tabs button[aria-selected=true]::after{content:""!important;position:absolute!important;left:-4.5px!important;top:50%!important;width:7px!important;height:7px!important;margin-top:-3.5px!important;transform:rotate(45deg)!important;background:var(--mgc-red)!important;border:1px solid color-mix(in srgb,var(--mgc-red) 60%,#fff)!important;border-radius:0!important;display:block!important;opacity:1!important}

 /* ---------- buttons in the menu ---------- */
 & .megulit-cn-dialog button:not(.megulit-menu-tabs button):not(.megulit-color-swatch):not(.megulit-menu-close):not(.megulit-ruby-row-chip):not([type=submit]):not(.megulit-reset-row>button):not(.mg-subtabs>button):not([data-game-style-sync]):not(.megulit-ac-bind-cta):not(.megulit-look-tile):not(.megulit-cover-looks>[data-cover-look]):not(.megulit-log-clear):not(.megulit-log-hotkey){
  min-height:32px;padding:0 16px!important;border:1px solid var(--mgc-glass-line)!important;border-radius:999px!important;background:transparent!important;color:var(--mgc-ink)!important;
  font:500 13px/1 var(--mgc-ui)!important;letter-spacing:.03em!important;box-shadow:none!important;transform:none!important;transition:background-color var(--mgc-t),border-color var(--mgc-t)!important}
 & .megulit-cn-dialog button:not(.megulit-menu-tabs button):not(.megulit-color-swatch):not(.megulit-menu-close):not(.megulit-ruby-row-chip):not([type=submit]):not(.megulit-reset-row>button):not(.mg-subtabs>button):not([data-game-style-sync]):not(.megulit-ac-bind-cta):not(.megulit-look-tile):not(.megulit-cover-looks>[data-cover-look]):not(.megulit-log-clear):not(.megulit-log-hotkey):hover:not(:disabled){background:var(--mgc-tint)!important;border-color:color-mix(in srgb,var(--mgc-ink) 55%,transparent)!important}
 & .megulit-cn-dialog button:not(.megulit-menu-tabs button):not(.megulit-color-swatch):not(.megulit-menu-close):not(.megulit-ruby-row-chip):not([type=submit]):not(.megulit-reset-row>button):not(.mg-subtabs>button):not([data-game-style-sync]):not(.megulit-ac-bind-cta):not(.megulit-look-tile):not(.megulit-cover-looks>[data-cover-look]):not(.megulit-log-clear):not(.megulit-log-hotkey):active:not(:disabled){background:var(--mgc-tint-2)!important;border-color:var(--mgc-ink)!important}
 /* 2026-11-19: same :not chain as the base rule, otherwise the base rule (more specific) wins and a disabled button looks enabled */
 & .megulit-cn-dialog button:not(.megulit-menu-tabs button):not(.megulit-color-swatch):not(.megulit-menu-close):not(.megulit-ruby-row-chip):not([type=submit]):not(.megulit-reset-row>button):not(.mg-subtabs>button):not([data-game-style-sync]):not(.megulit-ac-bind-cta):not(.megulit-look-tile):not(.megulit-cover-looks>[data-cover-look]):not(.megulit-log-clear):not(.megulit-log-hotkey):disabled,& .megulit-cn-dialog button:disabled{border-style:solid!important;border-color:color-mix(in srgb,var(--mgc-ink) 14%,transparent)!important;color:var(--mgc-ink-3)!important;background:transparent!important;opacity:.5!important;cursor:not-allowed!important}
 /* 2026-12-14 (owner: the save button is one of the unified capsules, not a solid red square): the menu's primary actions
    (保存本作品设置, 校准当前句) are the frosted glass pill of the 我的网盘 sheet (web/controls-b.css); hover warms it to red */
 & .megulit-cn-dialog :is(footer button[type=submit],button[type=submit],.megulit-game-style-sync>[data-game-style-sync]){display:inline-flex!important;align-items:center!important;justify-content:center!important;height:40px!important;min-height:40px!important;padding:0 24px!important;
  border:1px solid var(--mgc-glass-line)!important;border-radius:999px!important;background:var(--mgc-glass)!important;color:var(--mgc-ink)!important;-webkit-backdrop-filter:blur(18px) saturate(1.5)!important;backdrop-filter:blur(18px) saturate(1.5)!important;
  font:600 14px/1 var(--mgc-ui)!important;letter-spacing:.06em!important;box-shadow:var(--mgc-glass-shadow)!important;transform:none;transition:border-color var(--mgc-t) var(--mgc-ease),background-color var(--mgc-t) var(--mgc-ease),box-shadow var(--mgc-t) var(--mgc-ease),transform var(--mgc-t) var(--mgc-ease)!important}
 & .megulit-cn-dialog :is(button[type=submit],.megulit-game-style-sync>[data-game-style-sync]):hover:not(:disabled){border-color:var(--mgc-glass-line-hot)!important;background:var(--mgc-glass-hot)!important;box-shadow:var(--mgc-glass-shadow-hot)!important}
 & .megulit-cn-dialog :is(button[type=submit],.megulit-game-style-sync>[data-game-style-sync]):active:not(:disabled){transform:scale(.97)}
 & .megulit-cn-dialog :is(button[type=submit],.megulit-game-style-sync>[data-game-style-sync]):disabled{background:transparent!important;border:1px solid color-mix(in srgb,var(--mgc-ink) 14%,transparent)!important;color:var(--mgc-ink-3)!important;box-shadow:none!important;backdrop-filter:none!important}
 /* danger: crimson text on a hairline pill, the deep blood fill when pressed */
 & .megulit-cn-dialog :is(.megulit-reset-row>button,button.megulit-log-clear){min-height:32px;padding:0 16px!important;border:1px solid color-mix(in srgb,var(--mgc-red) 45%,transparent)!important;border-radius:999px!important;background:transparent!important;color:var(--mgc-red-ink)!important;font:500 13px/1 var(--mgc-ui)!important;box-shadow:none!important}
 & .megulit-cn-dialog :is(.megulit-reset-row>button,button.megulit-log-clear):hover{background:color-mix(in srgb,var(--mgc-red) 16%,transparent)!important;border-color:var(--mgc-red)!important}
 & .megulit-cn-dialog :is(.megulit-reset-row>button,button.megulit-log-clear):active,& .megulit-cn-dialog button.megulit-log-clear[data-armed]{background:var(--mgc-red-deep)!important;border-color:var(--mgc-red-deep)!important;color:var(--megulit-picture-on-accent,#fff)!important}
 /* close buttons (menu, card, backlog) and backlog icon buttons */
 & :is(.megulit-cn-dialog .megulit-menu-close,.megulit-backlog header button,.megulit-log-actions button){border:1px solid transparent!important;border-radius:var(--mgc-r)!important;background:transparent!important;color:var(--mgc-ink-2)!important;box-shadow:none!important;transform:none!important;transition:background-color var(--mgc-t),color var(--mgc-t),border-color var(--mgc-t)!important}
 & :is(.megulit-cn-dialog .megulit-menu-close,.megulit-backlog header button,.megulit-log-actions button):hover{background:var(--mgc-tint)!important;border-color:color-mix(in srgb,var(--mgc-ink) 40%,transparent)!important;color:var(--mgc-ink)!important}
 & :is(.megulit-cn-dialog .megulit-menu-close,.megulit-backlog header button,.megulit-log-actions button):active{background:var(--mgc-tint-2)!important}
 /* ruby-row chips: a segmented row, the chosen count is solid crimson */
 & .megulit-ruby-row-chip{border:1px solid var(--mgc-line)!important;border-radius:var(--mgc-r)!important;background:transparent!important;color:var(--mgc-ink-2)!important;font:500 12px/1 var(--mgc-mono)!important;box-shadow:none!important}
 & .megulit-ruby-row-chip:hover{background:var(--mgc-tint)!important;color:var(--mgc-ink)!important}
 & .megulit-ruby-row-chip.is-on{background:var(--mgc-red)!important;border-color:var(--mgc-red)!important;color:var(--megulit-picture-on-accent,#fff)!important}

 & .megulit-cn-dialog label:has(>input[type=checkbox]:disabled){cursor:not-allowed!important;color:var(--mgc-ink-3)!important}

 /* ---------- fields ---------- */
 & :is(.megulit-cn-dialog,.megulit-backlog) :is(input:not([type=range]):not([type=checkbox]):not([type=color]):not([type=radio]),select,textarea){border:1px solid var(--mgc-line)!important;border-radius:var(--mgc-r)!important;background-color:color-mix(in srgb,var(--mgc-well) 70%,transparent)!important;color:var(--mgc-ink)!important;box-shadow:none!important;font-family:var(--mgc-ui)!important;transition:border-color var(--mgc-t),background-color var(--mgc-t)!important}
 & :is(.megulit-cn-dialog,.megulit-backlog) :is(input:not([type=range]):not([type=checkbox]):not([type=color]):not([type=radio]),select,textarea):hover:not(:disabled){border-color:color-mix(in srgb,var(--mgc-ink) 40%,transparent)!important}
 & :is(.megulit-cn-dialog,.megulit-backlog) :is(input:not([type=range]):not([type=checkbox]):not([type=color]):not([type=radio]),select,textarea):focus{border-color:var(--mgc-ink)!important}
 & :is(.megulit-cn-dialog,.megulit-backlog) :is(input,select,textarea)::placeholder{color:var(--mgc-ink-3)!important}
 & .megulit-log-search{border-radius:var(--mgc-r)!important}

 /* The Alt+T and launcher thumbs share a 15px grab box and a 9px diamond.
    On the 4px track the fill ends under its centre. --fill-r comes from polish.js. */
 & .megulit-cn-dialog input[type=range]{accent-color:var(--mgc-red)!important;height:20px!important}
 & .megulit-cn-dialog input[type=range]::-webkit-slider-runnable-track{height:4px!important;border-radius:2px!important;
  background:linear-gradient(90deg,var(--mgc-red),var(--mgc-red)) 0/calc(7.5px + (100% - 15px) * var(--fill-r,.5)) 100% no-repeat,color-mix(in srgb,var(--mgc-ink) 16%,transparent)!important}
 & .megulit-cn-dialog input[type=range]:hover:not(:disabled)::-webkit-slider-runnable-track{background-color:color-mix(in srgb,var(--mgc-ink) 22%,transparent)!important}
 & .megulit-cn-dialog input[type=range]::-webkit-slider-thumb{width:15px!important;height:15px!important;margin-top:-5.5px!important;box-sizing:border-box!important;border-radius:0!important;transform:rotate(45deg)!important;
  background:var(--mgc-ink) padding-box!important;border:3px solid transparent!important;box-shadow:inset 0 0 0 1px var(--mgc-gold)!important}
 & .megulit-cn-dialog input[type=range]:hover::-webkit-slider-thumb{background:#fff padding-box!important;box-shadow:inset 0 0 0 1px var(--mgc-red)!important}
 & .megulit-cn-dialog input[type=range]:active::-webkit-slider-thumb{background:var(--mgc-red) padding-box!important;box-shadow:inset 0 0 0 1px #fff!important}
 & .megulit-cn-dialog input[type=range]:disabled::-webkit-slider-thumb{background:transparent!important;box-shadow:inset 0 0 0 1px var(--mgc-ink-3)!important}

 /* ---------- marks ---------- */
 & :is(.megulit-menu-header,.megulit-cn-dialog,.megulit-backlog) kbd{border:1px solid color-mix(in srgb,var(--mgc-ink) 35%,transparent)!important;border-bottom-width:2px!important;border-radius:var(--mgc-r)!important;background:transparent!important;color:var(--mgc-ink)!important;font:500 11px/1 var(--mgc-mono)!important;letter-spacing:.06em!important;box-shadow:none!important}
 & .megulit-download-track{height:4px!important;border-radius:0!important;background:var(--mgc-line)!important}
 & .megulit-download-track>*{border-radius:0!important;background:var(--mgc-red)!important}

}
@keyframes megulit-anki-sweep{from{transform:translateX(-100%)}to{transform:translateX(250%)}}
/* Alt+T sections without boxes (2026-11-15, user: 内部就不要按部分来加玻璃底框了 看的很烦 / anki这种就挺好): like the 学习 →
   Anki section, every section's heading, notes and controls sit directly on the panel, sections are set apart by a faint
   line and some room, and the status block inside 原文隐藏 (game connected, N characters, picture to confirm) is plain
   rows. Controls keep their own borders; the red 危险区 and the 记录 look preview keep theirs on purpose. */
${R}:not(#mgq1):not(#mgq2) body .megulit-cn-dialog .megulit-menu-content :is(.megulit-mask-card,.megulit-v4-immersion,.megulit-gamefont,.megulit-game-style-sync,.megulit-calibration-imports,.megulit-dictionary-card,.megulit-voice-pack,.megulit-bg-panels,.megulit-credit){
 border:0!important;border-top:1px solid var(--line,rgba(243,239,232,.1))!important;border-radius:0!important;background:transparent!important;box-shadow:none!important;backdrop-filter:none!important;
 padding:18px 0 4px!important;margin:18px 0 0!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-cn-dialog .megulit-menu-content :is(.megulit-mask-card,.megulit-v4-immersion,.megulit-gamefont,.megulit-game-style-sync,.megulit-calibration-imports,.megulit-dictionary-card,.megulit-voice-pack,.megulit-bg-panels,.megulit-credit):is(:first-child,:first-of-type:not(:has(~*:first-child))){margin-top:6px!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-cn-dialog .megulit-menu-content :is(.megulit-hook-main,.megulit-hook-summary,.megulit-hook-proof,.megulit-hook-state){
 border:0!important;border-radius:0!important;background:transparent!important;box-shadow:none!important;padding-inline:0!important;padding-block:2px!important;margin-inline:0!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-cn-dialog .megulit-menu-content :is(.megulit-hook-summary,.megulit-hook-proof,.megulit-hook-state){margin-top:10px!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-cn-dialog .megulit-menu-content :is(.megulit-mask-card,.megulit-v4-immersion,.megulit-gamefont,.megulit-game-style-sync,.megulit-calibration-imports,.megulit-dictionary-card,.megulit-voice-pack,.megulit-bg-panels,.megulit-credit)>:is(h4,h5,legend,summary):first-child{margin-top:0!important;padding-inline:0!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-cn-dialog .megulit-menu-content :is(.megulit-bg-panels,.megulit-voice-pack) details>:is(summary,:not(summary)){padding-inline:0!important}
/* ---------- 点读卡 (2026-12-15, owner: 大体还好但是各种小细节简直是设计地狱). Every card rule of this module lives here, under K
   (ten id-selectors: one more than reader-panels.js, so the older module styles lose without being edited). The card is the
   Alt+T panel's sibling: the same glass controls (round capsules, the hot red glass on hover, no solid red and no cut corner),
   a fading hairline under the toolbar instead of the red rule, a 4 px rhythm (16 px inset, 12 between groups, 4 inside a group),
   three type steps (24 headword, 14 reading and senses, 12/11 notes), and groups set apart by space instead of lines.
   The inflection note gets its own row under the headword instead of a narrow column beside it. Older history:
   2026-11-15 (user: 字太大, 滚动条隐藏) no scrollbar, a bottom fade while more is below; 2026-12-06 (owner: 点读框上面的功能太丑了)
   one toolbar row, left the ways to look further, right what to keep; a narrow card turns the AI buttons into icons. ---------- */
${K}{font-size:13px!important;line-height:1.6!important;scrollbar-width:none!important}
${K}::-webkit-scrollbar{display:none!important;width:0!important;height:0!important}
${K}::after{content:""!important;position:sticky!important;display:block!important;bottom:0!important;height:28px!important;margin-top:-28px!important;pointer-events:none!important;
 background:linear-gradient(to bottom,transparent,rgba(10,9,10,.92))!important;border-radius:0!important;opacity:0!important;transition:opacity .15s!important}
${K}[data-more]::after{opacity:1!important}

/* toolbar */
${K}>header{display:flex!important;align-items:center!important;gap:8px!important;padding:12px 12px 12px 16px!important;border-bottom:0!important}
${K}>header>.mgp-line{height:1px!important;bottom:0!important;background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--mgc-ink) 14%,transparent) 16px,color-mix(in srgb,var(--mgc-ink) 14%,transparent) calc(100% - 16px),transparent)!important}
${K} .megulit-card-bar{display:flex!important;flex-wrap:nowrap!important;flex:1 1 auto!important;align-items:center!important;gap:8px!important;min-width:0!important}
${K} .megulit-card-bar .megulit-save-sentence-button{margin-left:auto!important}
/* a label that does not fit gives way instead of pushing Anki under the ×: English drops it on a narrow card, any language clips it last */
${K} .megulit-card-bar{container:mgk-bar/inline-size}
${K} .mg-ai-btn{flex:0 1 auto!important;min-width:28px!important;overflow:hidden!important}
${K} .mg-ai-btn>span{min-width:0;overflow:hidden;text-overflow:ellipsis}
@container mgk-bar (max-width:379px){${KEN} .mg-ai-btn>span{display:none!important}${KEN} .mg-ai-btn{flex:none!important;width:28px!important;padding:0!important;border-radius:50%!important}}
${K} .megulit-card-bar .megulit-save-sentence-button~.megulit-anki-button{margin-left:0!important}
/* with the voice button in the row there is no room for the label either: the icon with its tooltip, not half a word */
@container mgk-bar (max-width:379px){${K}.megulit-card-voiced .mg-ai-btn>span{display:none!important}${K}.megulit-card-voiced .mg-ai-btn{flex:none!important;width:28px!important;padding:0!important;border-radius:50%!important}}
${K} .megulit-card-bar .megulit-voice-cut-button{width:28px!important;padding:0!important;border-radius:50%!important}
/* one control: a 28 px glass capsule; icon-only ones are circles */
${K} :where(.megulit-card-bar>button,header>button,.megulit-speak-button,.megulit-pitch-choices button,.megulit-selection-body .megulit-local-entry>button,.megulit-selection-body>button,footer button){box-sizing:border-box!important;display:inline-flex!important;flex-direction:row!important;align-items:center!important;justify-content:center!important;gap:6px!important;
 flex:none!important;height:28px!important;min-height:28px!important;max-height:28px!important;width:auto!important;min-width:0!important;margin:0!important;padding:0 10px!important;
 border:1px solid var(--mgc-glass-line)!important;border-radius:999px!important;background:var(--mgc-glass)!important;box-shadow:var(--mgc-glass-shadow)!important;color:var(--mgc-ink-2)!important;
 font:500 12px/1 var(--mgc-ui)!important;letter-spacing:.02em!important;white-space:nowrap!important;text-shadow:none!important;transform:none!important;filter:none!important;clip-path:none!important;opacity:1;outline:none;cursor:pointer!important;
 transition:border-color var(--mgc-t) var(--mgc-ease),background-color var(--mgc-t) var(--mgc-ease),box-shadow var(--mgc-t) var(--mgc-ease),color var(--mgc-t)!important}
${K} :where(.megulit-card-bar>button,header>button,.megulit-speak-button,.megulit-pitch-choices button,.megulit-selection-body .megulit-local-entry>button,.megulit-selection-body>button,footer button):hover:not(:disabled){border-color:var(--mgc-glass-line-hot)!important;background:var(--mgc-glass-hot)!important;box-shadow:var(--mgc-glass-shadow-hot)!important;color:var(--mgc-ink)!important}
${K} :where(.megulit-card-bar>button,header>button,.megulit-speak-button,.megulit-pitch-choices button,.megulit-selection-body .megulit-local-entry>button,.megulit-selection-body>button,footer button):active:not(:disabled){box-shadow:inset 0 1px 3px rgb(0 0 0 / .35)!important}
${K} :is(button,summary,select):focus-visible{outline:1px solid color-mix(in srgb,var(--mgc-gold) 80%,transparent)!important;outline-offset:2px!important}
${K} :is(.megulit-card-bar>button,header>button,.megulit-speak-button) svg{width:14px!important;height:14px!important;flex:none!important;margin:0!important;color:inherit!important;animation:none}
${K} .mg-ai-btn svg{fill:currentColor!important;stroke:currentColor!important;stroke-width:1.6!important;stroke-linecap:round!important;stroke-linejoin:round!important}
${K} :is(.mg-ai-btn,.megulit-host-action:has(svg)){padding:0 10px 0 8px!important}
${K} :is(.mg-ai-btn[data-mg-ai=summary],.megulit-host-action:has(svg),.megulit-save-sentence-button,header>button:not(.megulit-anki-button):not(.mg-ai-btn),.megulit-speak-button),${K}.megulit-card-compact .mg-ai-btn{width:28px!important;padding:0!important;border-radius:50%!important}
${K} .mg-ai-btn[data-mg-ai=summary]>span,${K}.megulit-card-compact .mg-ai-btn>span{display:none!important}
${K} header>button:not(.megulit-anki-button):not(.mg-ai-btn){font:400 16px/1 var(--mgc-ui)!important}
${K} .megulit-card-bar .megulit-host-action svg{stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
${K} .mg-ai-btn[aria-pressed=true]{border-color:var(--mgc-glass-line-hot)!important;background:var(--mgc-glass-hot)!important;color:var(--mgc-ink)!important}
${K} .mg-ai-btn[data-loading] svg{animation:mg-spin .9s linear infinite!important}
/* 收藏句子: the star drawn, not a font glyph; gold once kept (gold = saved, as in the Alt+T header) */
${K} .megulit-save-sentence-button{font-size:0!important;gap:0!important}/* 文字缩成 0 号字仍是一个 flex 项目，按钮的 gap 会把星标往左挤 3px */
${K} .megulit-save-sentence-button::before{content:""!important;width:14px;height:14px;background:currentColor;-webkit-mask:var(--mgk-star) center/contain no-repeat;mask:var(--mgk-star) center/contain no-repeat}
${K} .megulit-save-sentence-button.megulit-sentence-saved{color:var(--mgk-gold)!important}
${K} .megulit-save-sentence-button.megulit-sentence-saved::before{-webkit-mask-image:var(--mgk-star-full);mask-image:var(--mgk-star-full)}
/* the card is always a dark plate (reader-panels.js), whatever the app theme: its control tokens come from the plate's own ink, not the light theme's */
${K}{color-scheme:dark;--mgc-ink:var(--ink,#f3efe8);--mgc-ink-2:var(--ink2,#cfc8bd);--mgc-ink-3:var(--ink3,#b0aaa0);--mgc-red:#c8323c;--mgc-red-ink:var(--redi,#ff8a90);--mgc-gold:#d6a434;
 --mgk-gold:var(--megulit-picture-reading,var(--mgc-gold));--mgk-star:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='1.8' stroke-linejoin='round'%3E%3Cpath d='M12 3.6l2.6 5.3 5.8.85-4.2 4.1 1 5.8L12 16.9l-5.2 2.75 1-5.8-4.2-4.1 5.8-.85z'/%3E%3C/svg%3E");
 --mgk-star-full:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M12 3.6l2.6 5.3 5.8.85-4.2 4.1 1 5.8L12 16.9l-5.2 2.75 1-5.8-4.2-4.1 5.8-.85z'/%3E%3C/svg%3E")}
/* + Anki: the one action that commits, so it is the hot glass at rest; syncing sweeps a light line along its foot; added goes quiet */
${K} .megulit-anki-button{position:relative!important;overflow:hidden!important;padding:0 12px 0 8px!important;border-color:var(--mgc-glass-line-hot)!important;background:var(--mgc-glass-hot)!important;box-shadow:var(--mgc-glass-shadow-hot)!important;color:var(--mgc-ink)!important;font-weight:600!important}
${K} .megulit-anki-button:hover:not(:disabled){background:linear-gradient(180deg,color-mix(in srgb,var(--mgc-red) 36%,transparent),color-mix(in srgb,var(--mgc-red) 16%,transparent))!important}
${K} .megulit-anki-button::after{content:none!important}
${K} .megulit-anki-button svg{fill:none!important;stroke:currentColor!important;stroke-width:2.4!important;stroke-linecap:round!important;stroke-linejoin:round!important}
${K} .megulit-anki-button:disabled:not([data-state]){opacity:.55!important;cursor:default!important}
${K} .megulit-anki-button[data-state=busy]{color:var(--mgc-ink-2)!important;cursor:progress!important}
${K} .megulit-anki-button[data-state=busy]::before{content:''!important;position:absolute!important;left:0!important;bottom:0!important;width:40%!important;height:2px!important;background:color-mix(in srgb,var(--mgc-red-ink) 80%,transparent)!important;animation:megulit-anki-sweep 1.1s cubic-bezier(.45,0,.55,1) infinite!important;pointer-events:none!important}
${K} .megulit-anki-button[data-state=done]{border-color:var(--mgc-glass-line)!important;background:var(--mgc-glass)!important;box-shadow:var(--mgc-glass-shadow)!important;color:var(--mgc-ink-2)!important;font-weight:500!important;cursor:default!important}
${K} .megulit-anki-button[data-state=done] svg{color:var(--mgk-gold)!important}
/* 音调 choices under the toolbar: glass capsules on the body's inset; the chosen one is the hot glass */
${K} .megulit-v4-actions{padding:12px 16px 0!important;margin:0!important}
${K} .megulit-v4-actions:not(:has(.megulit-pitch-choices:not([hidden]),.megulit-save-sentence-button)){display:none!important}
${K} .megulit-pitch-choices{gap:8px!important}
${K} .megulit-pitch-choices button{height:24px!important;min-height:24px!important;max-height:24px!important;padding:0 10px 0 8px!important;gap:6px!important;font-size:12px!important}
${K} .megulit-pitch-choices button[aria-checked=true]{border-color:var(--mgc-glass-line-hot)!important;background:var(--mgc-glass-hot)!important;color:var(--mgc-ink)!important}

/* body */
${K} .megulit-selection-body{padding:16px!important}
${K} .megulit-word-heading{display:grid!important;grid-template-columns:minmax(0,1fr) auto!important;column-gap:12px!important;row-gap:4px!important;align-items:center!important}
${K} .megulit-word-heading>:first-child{grid-column:1!important;grid-row:1!important;min-width:0!important}
${K} .megulit-word-heading>:nth-child(2){grid-column:1/-1!important;grid-row:2!important;min-width:0!important}
${K} .megulit-word-heading>:nth-child(2):empty{display:none!important}
${K} .megulit-word-heading>:nth-child(3){grid-column:2!important;grid-row:1!important}
${K} .megulit-speak-row{display:flex!important;align-items:center!important;gap:12px!important;min-width:0!important}
${K} .megulit-word-heading strong{min-width:0!important;font-size:24px!important;line-height:32px!important;font-weight:700!important;overflow-wrap:anywhere!important}
${K} :is(.megulit-word-part,.megulit-row-detail) .megulit-word-heading strong{font-size:16px!important;line-height:24px!important}
${K} .megulit-word-form{display:block!important;font-size:12px!important;line-height:16px!important;color:var(--mgc-ink-3)!important}
${K} .megulit-word-form b{display:inline!important;font-weight:500!important;color:var(--mgc-ink-2)!important}
${K} .megulit-word-form small{display:block!important;margin-top:2px!important;font-size:11px!important;line-height:16px!important;color:var(--mgc-ink-3)!important}
${K} .megulit-word-pos{max-width:132px!important;font:400 12px/16px var(--mgc-ui)!important;color:var(--mgc-ink-3)!important;text-align:right!important}
${K} .megulit-word-pos.has-facts{display:grid!important;justify-items:end!important;gap:4px!important}
${K} .megulit-word-facts{display:flex!important;gap:4px!important;justify-content:flex-end!important}
${K} .megulit-word-facts>span{display:inline-flex!important;align-items:center!important;height:20px!important;padding:0 8px!important;border:1px solid var(--mgc-glass-line)!important;border-radius:999px!important;background:color-mix(in srgb,var(--mgc-ink) 6%,transparent)!important;
 color:var(--mgc-ink-2)!important;font:500 11px/1 var(--mgc-ui)!important;font-variant-numeric:tabular-nums!important;white-space:nowrap!important}
${K} .megulit-word-facts>.megulit-word-jlpt{color:var(--mgk-gold)!important;font-weight:700!important}
${K} .megulit-word-reading{margin:4px 0 0!important;font:500 13px/20px "Noto Sans JP","Yu Gothic UI",var(--mgc-ui)!important;letter-spacing:.04em!important}
${K} .megulit-word-reading small{display:inline-block!important;margin-left:12px!important;font:400 12px/20px var(--mgc-ui)!important;letter-spacing:0!important;color:var(--mgc-ink-3)!important}
${K} .megulit-senses{margin-top:12px!important}
${K} .megulit-sense{position:relative!important;display:block!important;padding:4px 0 4px 16px!important;border:0!important;font-size:13px!important;line-height:20px!important}
${K} .megulit-sense::before{content:""!important;position:absolute!important;left:2px!important;top:12px!important;width:5px!important;height:5px!important;transform:rotate(45deg)!important;background:color-mix(in srgb,var(--mgc-ink) 34%,transparent)!important}
${K} .megulit-sense *{font-size:inherit!important;line-height:inherit!important}
${K} .megulit-sense>div{font-weight:400!important;color:var(--mgc-ink)!important}
${K} .megulit-senses details{margin-top:4px!important}
${K} .megulit-senses summary{display:inline-flex!important;align-items:center!important;gap:6px!important;padding:4px 0!important;font:400 12px/20px var(--mgc-ui)!important;color:var(--mgc-ink-3)!important;cursor:pointer!important;list-style:none!important}
${K} .megulit-senses summary::-webkit-details-marker{display:none}
${K} .megulit-senses summary::before{content:""!important;width:5px!important;height:5px!important;border-right:1.5px solid currentColor!important;border-bottom:1.5px solid currentColor!important;transform:rotate(-45deg)!important;transition:transform var(--mgc-t)!important}
${K} .megulit-senses details[open]>summary::before{transform:rotate(45deg)!important}
${K} .megulit-senses summary:hover{color:var(--mgc-ink)!important}
${K} :is(.megulit-muted,.megulit-match-note){font-size:12px!important;line-height:20px!important;color:var(--mgc-ink-3)!important}
${K} .megulit-local-entry>.megulit-muted{display:block!important;margin-top:12px!important}
${K} .megulit-selection-body .megulit-local-entry>button,${K} .megulit-selection-body>button{margin-top:8px!important}
/* 异表记 / 其他同形词条: the label, then a glass capsule select */
${K} :is(.megulit-spellings,.megulit-alternative){display:flex!important;align-items:center!important;gap:8px!important;margin-top:12px!important;font:400 12px/20px var(--mgc-ui)!important;color:var(--mgc-ink-3)!important}
${K} :is(.megulit-spellings,.megulit-alternative) select{-webkit-appearance:none!important;appearance:none!important;box-sizing:border-box!important;height:28px!important;min-width:0!important;max-width:100%!important;padding:0 28px 0 12px!important;
 border:1px solid var(--mgc-glass-line)!important;border-radius:999px!important;background:var(--mgk-chevron) right 10px center/10px 10px no-repeat,color-mix(in srgb,var(--mgc-ink) 6%,transparent)!important;color:var(--mgc-ink)!important;font:400 12px/1 var(--mgc-ui)!important;cursor:pointer!important;
 transition:border-color var(--mgc-t)!important}
${K} :is(.megulit-spellings,.megulit-alternative) select:hover{border-color:color-mix(in srgb,var(--mgc-ink) 34%,transparent)!important}
${K} :is(.megulit-spellings,.megulit-alternative) option{background:#1c1819;color:#f3efe8}
${K}{--mgk-chevron:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23b0aaa0' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")}
${K} :is(.megulit-word-part,.megulit-user-dict){padding-top:12px!important;margin-top:12px!important;border-top:0!important}

/* 整句拆解: each phrase one row (2026-12-06), quieter labels, the reading and meaning wrap as a unit instead of mid-word */
${K} .megulit-chunks{margin-top:12px!important;border-top:0!important}
${K} .megulit-chunk{grid-template-columns:7em minmax(0,1fr)!important;column-gap:12px!important;padding:4px 0!important;border-bottom:1px solid color-mix(in srgb,var(--mgc-ink) 7%,transparent)!important}
${K} .megulit-chunk:last-child{border-bottom:0!important}
${K} .megulit-chunk-title{padding:0!important}
${K} .megulit-chunk-text{font-size:14px!important;line-height:20px!important;font-weight:600!important}
${K} .megulit-chunk-role{font:500 11px/16px var(--mgc-ui)!important;color:var(--mgc-ink-3)!important}
${K} .megulit-word-row>summary{display:flex!important;flex-wrap:wrap!important;align-items:baseline!important;column-gap:8px!important;row-gap:0!important;padding:2px 4px!important}
${K} .megulit-word-row>summary strong{font-size:14px!important;line-height:20px!important}
${K} .megulit-word-row>summary strong{flex:none!important}
${K} :is(.megulit-row-reading,.megulit-row-pos){white-space:nowrap!important;flex:none!important}
${K} .megulit-row-reading{flex:0 1 auto!important;min-width:0!important;overflow:hidden!important;text-overflow:ellipsis!important}
${K} .megulit-row-pos{padding:0 6px!important;border-radius:999px!important;font-size:11px!important;line-height:16px!important}
${K} .megulit-row-meaning{flex:1 1 0!important;min-width:0!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;font-size:13px!important;line-height:20px!important}
${K} .megulit-word-row[open]>summary .megulit-row-meaning{white-space:normal!important;flex-basis:100%!important}
${K} .megulit-row-form{flex-basis:100%!important}

/* AI, translation and Weblio blocks: a quiet glass well, the label in gold */
${K} .megulit-ai-result{margin:12px 16px 0!important;padding:12px!important;border:1px solid var(--mgc-glass-line)!important;border-radius:12px!important;background:transparent!important;font-size:13px!important;line-height:20px!important}
${K} .megulit-ai-result>strong{display:flex!important;align-items:center!important;gap:6px!important;margin:0 0 8px!important;font:600 11px/16px var(--mgc-ui)!important;letter-spacing:.04em!important;color:var(--mgk-gold)!important}
${K} .megulit-ai-result>strong::before{content:""!important;width:5px!important;height:5px!important;border-radius:0!important;transform:rotate(45deg)!important;background:currentColor!important;box-shadow:none!important}
${K} .megulit-ai-result :is(small,.megulit-muted){display:block!important;margin-top:4px!important;font-size:12px!important;line-height:16px!important;color:var(--mgc-ink-3)!important}

/* the note line under the card: on the body's inset, under a fading hairline */
${K} .megulit-card-meta{display:flex!important;flex-wrap:wrap!important;align-items:center!important;gap:4px 12px!important;padding:12px 16px!important;border-top:0!important;
 background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--mgc-ink) 10%,transparent) 16px,color-mix(in srgb,var(--mgc-ink) 10%,transparent) calc(100% - 16px),transparent) top/100% 1px no-repeat!important}
${K} .megulit-card-meta .megulit-mark-sentence{height:24px!important;padding:0 10px!important;border:1px solid var(--mgc-glass-line)!important;border-radius:999px!important;background:var(--mgc-glass)!important;color:var(--mgc-ink-2)!important;font:500 11px/1 var(--mgc-ui)!important}
${K} .megulit-card-meta .megulit-mark-sentence:hover:not(:disabled){border-color:var(--mgc-glass-line-hot)!important;background:var(--mgc-glass-hot)!important;color:var(--mgc-ink)!important}
${K} .megulit-card-meta .megulit-mark-sentence:disabled{opacity:.55!important;border-style:dashed!important;cursor:default!important}
${K} .megulit-card-meta :is(small,span){margin:0!important;font:400 11px/16px var(--mgc-ui)!important;text-align:left!important;color:var(--mgc-ink-3)!important}
${K} :is(footer){font-size:12px!important}
/* ---------- 2026-12-14 Alt+T header: title line with 教程 and × as glass controls on its centre line; the save state is its own
   quiet line under the title (the 12-15 block below redraws title and state); a fading hairline instead of the red rule ---------- */
/* the glass of these controls is made from the panel's own ink, so it reads in both themes and over a picture (whose ink stays light) */
${A},${K}{--mgc-glass:linear-gradient(180deg,color-mix(in srgb,var(--mgc-ink) 12%,transparent),color-mix(in srgb,var(--mgc-ink) 4%,transparent));--mgc-glass-line:color-mix(in srgb,var(--mgc-ink) 18%,transparent);
 --mgc-glass-hot:linear-gradient(180deg,color-mix(in srgb,var(--mgc-red) 22%,transparent),color-mix(in srgb,var(--mgc-red) 8%,transparent));--mgc-glass-line-hot:color-mix(in srgb,var(--mgc-red) 55%,transparent);
 --mgc-glass-shadow:inset 0 1px 0 color-mix(in srgb,var(--mgc-ink) 16%,transparent),0 3px 8px -2px rgb(0 0 0 / .3);
 --mgc-glass-shadow-hot:inset 0 1px 0 color-mix(in srgb,var(--mgc-red-ink) 30%,transparent),0 0 0 1px color-mix(in srgb,var(--mgc-red) 14%,transparent),0 0 12px -3px color-mix(in srgb,var(--mgc-red) 45%,transparent),0 2px 6px -2px color-mix(in srgb,var(--mgc-red) 22%,transparent)}
/* 2026-12-15 (owner: alt+t左上角设计简直是灾难; a big red dot, bold MeguLit, and a red 预览中 under it while the bound game sat
   further down as 当前：…): the header is a subgrid of the form's two tracks. The small logo (the main window's mark) heads the
   tab column, centred over the tab icons; the bound game is the title and starts on the content's text line; the save state
   is a quiet line under it. The dot says the state without the error red: filled gold = saved, gold ring = previewing
   (the title-coloured text is the only thing that asks for attention), grey ring = nothing saved yet or no game. */
${A} .megulit-menu-header{display:grid!important;grid-column:1 / -1!important;grid-template-columns:subgrid!important;gap:0!important;align-items:center!important;padding:12px var(--megulit-head-end,140px) 12px 0!important;min-height:0!important;border-bottom:0!important}
${A} .megulit-menu-header h3{grid-column:1 / -1!important;display:grid!important;grid-template-columns:subgrid!important;grid-template-rows:20px 16px!important;gap:4px 0!important;align-items:center!important;margin:0!important;min-height:0!important;font:400 0/0 var(--mgc-ui)!important;letter-spacing:0!important}
${A} .megulit-menu-header h3::before{content:none!important;display:none!important}
${A} .megulit-menu-header h3>.megulit-menu-brand{grid-column:1!important;grid-row:1 / 3!important;justify-self:center!important;display:block!important;width:57px!important;height:24px!important;overflow:hidden!important;color:transparent!important;font-size:0!important;user-select:none!important;
 background:url("../assets/megulit-logo.svg") center / contain no-repeat!important;filter:drop-shadow(0 0 4px rgba(208,91,52,.3))!important}
${R}[data-theme=light]:not(#mga1):not(#mga2) body .megulit-cn-dialog .megulit-menu-header h3>.megulit-menu-brand{filter:drop-shadow(0 0 .5px #301919) drop-shadow(0 0 .5px #301919)!important}
${A} .megulit-menu-header h3>:is([data-menu-game],[data-calibration-current]){grid-column:2!important;display:block!important;min-width:0!important;max-width:none!important;flex:none!important;margin:0!important;padding:0 0 0 24px!important;
 letter-spacing:0!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important}
${A} .megulit-menu-header h3>[data-menu-game]{grid-row:1!important;font:600 14px/20px var(--mgc-ui)!important;color:var(--mgc-ink)!important}
${A} .megulit-menu-header h3>[data-menu-game][data-bound=false]{font-weight:500!important;color:var(--mgc-ink-2)!important}
${A} .megulit-menu-header h3>[data-calibration-current]{grid-row:2!important;font:400 12px/16px var(--mgc-ui)!important;color:var(--mgc-ink-3)!important}
${A} .megulit-menu-header h3>[data-calibration-current]::before{content:""!important;display:inline-block!important;box-sizing:border-box!important;width:6px;height:6px;margin-right:8px;vertical-align:1px;border-radius:50%;
 border:1px solid color-mix(in srgb,var(--mgc-ink) 40%,transparent);background:transparent}
${A} .megulit-menu-header h3>[data-calibration-current][data-state=unbound]::before{border-color:color-mix(in srgb,var(--mgc-ink) 25%,transparent)}
${A} .megulit-menu-header h3>[data-calibration-current][data-state=saved]::before{border-color:var(--mgc-gold);background:var(--mgc-gold)}
${A} .megulit-menu-header h3>[data-calibration-current][data-state=preview]{color:var(--mgc-ink)!important}
${A} .megulit-menu-header h3>[data-calibration-current][data-state=preview]::before{border:1.5px solid var(--mgc-gold)}
${A} .megulit-menu-header :is(#mg-menu-tour,.megulit-menu-close){position:absolute!important;top:16px!important;z-index:1;display:inline-flex!important;align-items:center!important;justify-content:center!important;box-sizing:border-box!important;height:32px!important;min-height:32px!important;max-height:32px!important;margin:0!important;
 border:1px solid var(--mgc-glass-line)!important;background:var(--mgc-glass)!important;box-shadow:var(--mgc-glass-shadow)!important;color:var(--mgc-ink-2)!important;-webkit-backdrop-filter:blur(18px) saturate(1.5)!important;backdrop-filter:blur(18px) saturate(1.5)!important;
 transition:border-color var(--mgc-t) var(--mgc-ease),background-color var(--mgc-t) var(--mgc-ease),box-shadow var(--mgc-t) var(--mgc-ease),color var(--mgc-t)!important}
${A} .megulit-menu-header :is(#mg-menu-tour,.megulit-menu-close):hover{border-color:var(--mgc-glass-line-hot)!important;background:var(--mgc-glass-hot)!important;box-shadow:var(--mgc-glass-shadow-hot)!important;color:var(--mgc-ink)!important}
${A} .megulit-menu-header :is(#mg-menu-tour,.megulit-menu-close)::before{content:""!important;position:absolute!important;inset:-4px!important;display:block!important;background:none!important;border:0!important}
${A} .megulit-menu-header .megulit-menu-close{right:20px!important;width:32px!important;padding:0!important;border-radius:50%!important;font:400 18px/1 var(--mgc-ui)!important}
${A} .megulit-menu-header #mg-menu-tour{right:64px!important;padding:0 14px!important;border-radius:999px!important;font:500 12.5px/1 var(--mgc-ui)!important;letter-spacing:.04em!important}
${A} form>.mgp-line{height:1px!important;bottom:0!important;background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--mgc-ink) 14%,transparent) 24px,color-mix(in srgb,var(--mgc-ink) 14%,transparent) calc(100% - 24px),transparent)!important}

/* ---------- 2026-12-14 Alt+T rows on the grid (see A / PG above) ---------- */
/* 2026-12-15 (owner: 这四个开关一行两个不行吗): a switch leads its name. In a two-column run the name then sits right after its own
   switch instead of next to the neighbour's switch, and every switch starts on a column line. A note under a switch lines up
   with the name. Short switches that belong together (.megulit-ac-switches, the log toggles, the hook switches, .mg-switches)
   go two to a row, each on three of the six columns; a panel narrower than 360 px puts them one to a row again. */
${PG} label:has(>input[type=checkbox])${NO}{display:grid!important;grid-template-columns:max-content minmax(0,1fr)!important;column-gap:12px!important;row-gap:4px!important;align-items:center!important;align-content:center!important;min-height:40px!important;box-sizing:border-box!important;margin:0!important;padding:8px 0!important;border:0!important;background:none!important;
 font:400 14px/20px var(--mgc-ui)!important;color:var(--mgc-ink)!important;text-align:left!important;cursor:pointer}
${PG} label:has(>input[type=checkbox]:disabled)${NO}{cursor:not-allowed!important;color:var(--mgc-ink-3)!important}
${PG} label:has(>input[type=checkbox])${NO}>input[type=checkbox]{grid-column:1!important;grid-row:1!important;order:0!important;margin:0!important;align-self:start!important;margin-top:0!important;position:relative!important}
${PG} label:has(>input[type=checkbox])${NO}>:not(input){grid-column:2!important;min-width:0!important;order:0!important}
${PG} label:has(>input[type=checkbox])${NO}>:is(small,p){margin:0!important;font-size:12px!important;line-height:16px!important;color:var(--mgc-ink-3)!important}
${PG} :is(.megulit-ac-switches,.megulit-log-toggles,.megulit-emb-rows,.mg-switches)${NO}{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;column-gap:12px!important;row-gap:0!important;align-items:start!important}
${PG} :is(.megulit-ac-switches,.megulit-log-toggles,.megulit-emb-rows,.mg-switches)${NO}>:not(label:has(>input[type=checkbox])){grid-column:1/-1!important}
@container (max-width:359px){${PG} :is(.megulit-ac-switches,.megulit-log-toggles,.megulit-emb-rows,.mg-switches)${NO}{grid-template-columns:minmax(0,1fr)!important}}
${PG} label:has(>input[type=range])${NO}{display:grid!important;grid-template-columns:${C3}!important;column-gap:12px!important;row-gap:4px!important;align-items:center!important;min-height:40px!important;margin:0!important;padding:0!important;border:0!important;
 font:400 14px/20px var(--mgc-ui)!important;color:var(--mgc-ink)!important}
${PG} label:has(>input[type=range])${NO}>input[type=range]{grid-column:2!important;grid-row:1!important;order:0!important;width:100%!important;min-width:0!important;margin:0!important}
${PG} label:has(>input[type=range])${NO}>:is(output,[data-gal-line-spacing-value]){grid-column:3!important;grid-row:1!important;order:0!important}
${PG} label:has(>input[type=range])${NO}>:is(small,p){grid-column:1/-1!important}
${PG} .megulit-ruby-rows{grid-template-columns:${C3}!important;column-gap:12px!important;row-gap:0!important}
${PG} .megulit-ruby-rows>*{min-height:40px;display:flex;align-items:center}
${PG} :is(output.megulit-slider-value,.megulit-log-row>output,[data-gal-line-spacing-value],.megulit-ruby-rows-value)${NO}{display:flex!important;align-items:center!important;justify-content:flex-end!important;box-sizing:border-box!important;height:32px!important;width:auto!important;min-width:0!important;padding:0 8px!important;margin:0!important;position:static!important;float:none!important;
 border:1px solid color-mix(in srgb,var(--mgc-ink) 14%,transparent)!important;border-radius:16px!important;background:color-mix(in srgb,var(--mgc-ink) 6%,transparent)!important;color:var(--mgc-ink)!important;
 font:500 14px/1 var(--mgc-ui)!important;font-variant-numeric:tabular-nums!important;letter-spacing:0!important;white-space:nowrap!important;overflow:hidden!important}
${PG} :is(label:has(>select),.megulit-log-row:not(:has(>input,>select,>output)))${NO}{display:grid!important;grid-template-columns:${C2}!important;column-gap:12px!important;row-gap:4px!important;align-items:center!important;min-height:40px!important;margin:0!important;padding:0!important;
 font:400 14px/20px var(--mgc-ui)!important;color:var(--mgc-ink)!important}
${PG} :is(label:has(>select),.megulit-log-row:not(:has(>input,>select,>output)))${NO}>:is(select,.megulit-log-hk){grid-column:2!important;grid-row:1!important;width:100%!important;min-width:0!important;margin:0!important}
${PG} :is(label:has(>select),.megulit-log-row:not(:has(>input,>select,>output)))${NO}>:is(small,p){grid-column:1/-1!important}
${PG} select${NO}{box-sizing:border-box!important;height:36px!important;padding:0 32px 0 14px!important;border:1px solid var(--mgc-glass-line)!important;border-radius:999px!important;background-color:color-mix(in srgb,var(--mgc-ink) 6%,transparent)!important;font:400 13px/1 var(--mgc-ui)!important}
${PG} h4${NO}{margin:24px 0 4px!important;padding:0!important;font:600 12px/16px var(--mgc-ui)!important;letter-spacing:.08em!important;color:var(--mgc-group)!important}
${PG} h4${NO}:first-child{margin-top:0!important}
${PG} small${NO}{font-size:12px!important;line-height:20px!important}
${PG} :is(.megulit-mask-card,.megulit-v4-immersion,.megulit-gamefont,.megulit-calibration-imports,.megulit-dictionary-card,.megulit-voice-pack,.megulit-bg-panels,.megulit-credit){border-top:0!important;padding-top:0!important;margin-top:32px!important}
${PG} .megulit-ac-group{margin:24px 0 0!important;padding:0!important;border:0!important}
${PG} :is(.megulit-ac-group:first-child,.megulit-text-general>.megulit-ac-group:first-of-type,.mg-subtabs+*){margin-top:0!important}
${PG} .megulit-ac-group>*{margin-top:0!important}
${PG} .megulit-ac-group>small,${PG} .megulit-ac-pane>small{margin:4px 0 0!important}
${PG} .megulit-ac-pair{display:block!important}
${PG} .megulit-cn-grid${NO}{display:block!important}
${PG} .megulit-cn-grid${NO}>label{margin:0!important}
${PG} details.megulit-ac-pane{margin:0!important;padding:0!important;border:0!important}
${PG} .megulit-game-style-sync{padding:0!important;gap:8px!important;border:0!important;margin-top:0!important}
${PG} [data-calibration-position]{margin-top:24px!important}
${PG} .megulit-ac-bindbar>button.megulit-ac-bind-cta{height:28px!important;padding:0 14px!important;border:1px solid var(--mgc-glass-line)!important;border-radius:999px!important;background:var(--mgc-glass)!important;box-shadow:var(--mgc-glass-shadow)!important;color:var(--mgc-ink)!important;font:600 12.5px/1 var(--mgc-ui)!important}
${PG} .megulit-ac-bindbar>button.megulit-ac-bind-cta:hover{border-color:var(--mgc-glass-line-hot)!important;background:var(--mgc-glass-hot)!important;box-shadow:var(--mgc-glass-shadow-hot)!important}
/* sub-tabs: one row of pills in a trough; more than fit scroll sideways (the wheel scrolls them too), a fade marks the hidden side */
${PG} .mg-subtabs${NO}{display:flex!important;flex-wrap:nowrap!important;gap:4px!important;margin:24px 0 16px!important;padding:4px!important;border:0!important;border-radius:999px!important;background:color-mix(in srgb,var(--mgc-ink) 6%,transparent)!important;
 overflow-x:auto!important;overflow-y:hidden!important;scrollbar-width:none!important;overscroll-behavior-x:contain;scroll-padding-inline:32px}
${PG} .mg-subtabs${NO}::-webkit-scrollbar{display:none}
${PG} .mg-subtabs${NO}:first-child{margin-top:0!important}
${PG} .mg-subtabs${NO}[data-more-right]{-webkit-mask-image:linear-gradient(to right,#000 calc(100% - 32px),transparent);mask-image:linear-gradient(to right,#000 calc(100% - 32px),transparent)}
${PG} .mg-subtabs${NO}[data-more-left]{-webkit-mask-image:linear-gradient(to right,transparent,#000 32px);mask-image:linear-gradient(to right,transparent,#000 32px)}
${PG} .mg-subtabs${NO}[data-more-left][data-more-right]{-webkit-mask-image:linear-gradient(to right,transparent,#000 32px,#000 calc(100% - 32px),transparent);mask-image:linear-gradient(to right,transparent,#000 32px,#000 calc(100% - 32px),transparent)}
${PG} .mg-subtabs${NO}>button{flex:1 0 auto!important;min-width:0!important;height:32px!important;margin:0!important;padding:0 14px!important;border:1px solid transparent!important;border-radius:999px!important;background:transparent!important;box-shadow:none!important;
 color:var(--mgc-ink-2)!important;font:500 13px/1 var(--mgc-ui)!important;white-space:nowrap!important;overflow:visible!important;transition:background-color var(--mgc-t),color var(--mgc-t),border-color var(--mgc-t)!important}
${PG} .mg-subtabs${NO}>button:hover{color:var(--mgc-ink)!important;background:var(--mgc-tint)!important}
${PG} .mg-subtabs${NO}>button[aria-selected=true]{color:var(--mgc-ink)!important;font-weight:600!important;border-color:var(--mgc-glass-line)!important;background:var(--mgc-glass)!important;box-shadow:var(--mgc-glass-shadow)!important}
/* hotkeys: the action name on the label columns, the key and its two buttons on the rest */
${PG} .megu-hotkeys-row{display:grid!important;grid-template-columns:${C2} auto auto!important;grid-template-areas:"name key clear reset" "msg msg msg msg"!important;column-gap:12px!important;align-items:center!important;min-height:56px!important;padding:8px 0!important;border:0!important}
${PG} .megu-hotkeys-row>.megu-hotkeys-key{width:100%!important;min-width:0!important}
/* 外观 and the choice look: the same three tracks; the range and its number box take the control and value columns */
${A} .megulit-look .megulit-look-row{grid-template-columns:${C3}!important;column-gap:12px!important;min-height:40px!important;padding:4px 0!important}
${A} .megulit-look .megulit-look-row>.megulit-bg-range{display:grid!important;grid-column:2/-1!important;grid-template-columns:subgrid!important;align-items:center!important;gap:0 12px!important;min-width:0!important}
${A} .megulit-look .megulit-look-row>.megulit-bg-range>input[type=range]{grid-column:1!important;width:100%!important;min-width:0!important}
${A} .megulit-look .megulit-look-row>.megulit-bg-range>.megulit-look-num{grid-column:2!important;width:auto!important;min-width:0!important}
${A} .megulit-look .megulit-look-row>:not(.megulit-look-label):not(.megulit-bg-range){grid-column:2/-1!important}
${A} .megulit-look .megulit-look-label{font-size:14px!important;line-height:20px!important}
${A} .megulit-look .megulit-look-num>input[type=number]{padding:0 20px 0 4px!important;border:1px solid color-mix(in srgb,var(--mgc-ink) 14%,transparent)!important;border-radius:16px!important;background:color-mix(in srgb,var(--mgc-ink) 6%,transparent)!important;color:var(--mgc-ink)!important;font:500 14px/1 var(--mgc-ui)!important;font-variant-numeric:tabular-nums!important}
${A} .megulit-look .megulit-look-num>input[type=number]:focus{border-color:color-mix(in srgb,var(--mgc-red) 60%,transparent)!important;background:color-mix(in srgb,var(--mgc-red) 10%,transparent)!important}
/* the 外观 style chips: the sub-tab pills in a 2 x 2 trough */
${A} .megulit-look .mg-subtabs.megulit-look-chips{gap:4px!important;padding:4px!important;border:0!important;border-radius:20px!important;background:color-mix(in srgb,var(--mgc-ink) 6%,transparent)!important}
${A} .megulit-look .mg-subtabs.megulit-look-chips>button{height:32px!important;padding:0 12px!important;border:1px solid transparent!important;border-radius:999px!important;background:transparent!important;box-shadow:none!important;color:var(--mgc-ink-2)!important;font:500 13px/1 var(--mgc-ui)!important}
${A} .megulit-look .mg-subtabs.megulit-look-chips>button:hover{color:var(--mgc-ink)!important;background:var(--mgc-tint)!important}
${A} .megulit-look .mg-subtabs.megulit-look-chips>button[aria-selected=true],${A} .megulit-look .mg-subtabs.megulit-look-chips>button[aria-pressed=true]{color:var(--mgc-ink)!important;font-weight:600!important;border-color:var(--mgc-glass-line)!important;background:var(--mgc-glass)!important;box-shadow:var(--mgc-glass-shadow)!important}
${A} .megulit-look .megulit-look-num>span{right:6px!important}
${A} :is(.megulit-look-group,.megulit-look.megulit-look-group){border-top:0!important;margin-top:24px!important;padding-top:8px!important}
/* ---------- 2026-12-15 one set of components on every Alt+T page (owner: 全部页面同一套组件和节奏) ----------
   Group titles: one kind on every page (they were a 16 px white h4, a 14 px gold h5 and a 13 px bold h4): small gold text with
   air above, the 设置 page's .sc-title. Rows stay 40 px; groups are 24 px apart. */
/* Picture panels always put a dark backing under the text, including in the light theme. */
${A}{--mgc-group:var(--megulit-picture-reading,color-mix(in srgb,var(--mgc-gold) 82%,var(--mgc-ink)))}
${A} .megulit-menu-content :is([data-menu-category]:not([data-menu-category=learn]) h4:not(.megulit-log-preview *),.megulit-look-title,.megulit-cm-title,.mg-anki-group>h5,.megulit-hooks h5,.mg-group-title,.megulit-v4-settings>h4,.megulit-learning-panel h4){margin:24px 0 4px!important;padding:0!important;border:0!important;
 font:600 12px/16px var(--mgc-ui)!important;letter-spacing:.08em!important;color:var(--mgc-group)!important;text-transform:none!important}
${A} .megulit-menu-content :is([data-menu-category] h4,.mg-group-title,.megulit-v4-settings>h4):first-child{margin-top:0!important}
${A} .megulit-menu-content .megulit-look-titlebar{min-height:32px!important;align-items:center!important;margin:24px 0 0!important}
${A} .megulit-menu-content .megulit-look-titlebar>.megulit-look-title{margin:0!important}
/* switch rows the grid above does not reach (学习 → Anki, 外观 → 快捷胶囊, 语音): the switch leads its name there too */
${A} .megulit-menu-content :is(label.mg-anki-switch,label.mg-cap-row:has(>input[type=checkbox]),label.megulit-voice-switch){display:flex!important;flex-direction:row!important;align-items:flex-start!important;justify-content:flex-start!important;gap:12px!important;min-height:40px!important;padding:8px 0!important;cursor:pointer}
${A} .megulit-menu-content :is(label.mg-anki-switch,label.mg-cap-row:has(>input[type=checkbox]),label.megulit-voice-switch)>input[type=checkbox]{order:-1!important;margin:0!important;flex:none!important}
${A} .megulit-menu-content :is(label.mg-anki-switch,label.mg-cap-row:has(>input[type=checkbox]),label.megulit-voice-switch)>:not(input){flex:1 1 0!important;min-width:0!important}
${A} .megulit-menu-content label.megulit-voice-switch{display:grid!important;grid-template-columns:max-content minmax(0,1fr)!important;column-gap:12px!important;row-gap:4px!important}
${A} .megulit-menu-content label.megulit-voice-switch>input[type=checkbox]{grid-column:1!important;grid-row:1!important}
${A} .megulit-menu-content label.megulit-voice-switch>:not(input){grid-column:2!important}
${A} .megulit-menu-content :is(.mg-anki-hint,.mg-cap-row small,.megulit-voice-note){font-size:12px!important;line-height:16px!important;color:var(--mgc-ink-3)!important}
/* Ten destinations fit the standard panel. Shorter game windows keep the rail scrollable. */
${A} .megulit-menu-tabs{box-sizing:border-box!important;min-height:0!important;padding:8px!important;gap:4px!important;overscroll-behavior:contain}
${A} .megulit-menu-tabs button[data-menu-key]{flex:1 0 48px!important;min-height:48px!important;max-height:60px!important;box-sizing:border-box!important;justify-content:center!important;gap:4px!important;padding:4px!important;border-radius:12px!important;letter-spacing:0!important;font:500 13px/16px var(--mgc-ui)!important}
${A} .megulit-menu-tabs button[data-menu-key][aria-selected=true]{font-weight:700!important}
${A} .megulit-menu-tabs button[data-menu-key] svg{width:18px!important;height:18px!important;flex:none}
${A} .megulit-menu-content{padding:16px 24px 32px!important;overscroll-behavior:contain}
${A} .megulit-menu-header small[data-mg-keys]:not([hidden]){display:flex!important;pointer-events:auto!important;left:24px!important;right:24px!important;gap:4px!important;justify-content:space-between!important;font-size:11px!important;line-height:20px!important}
${A} .megulit-menu-header small[data-mg-keys]>span{margin:0!important}
${A} .megulit-menu-header small[data-mg-keys] kbd{font-size:10px!important;padding:0 4px!important;margin-right:4px!important}
${A} form>footer{padding:44px 24px 12px!important;gap:12px!important}
${A} form>footer button{margin:0!important}
${A} .megulit-menu-content .megulit-ac-off{display:none!important}
${A} .megulit-menu-content .mg-page-lead:not([hidden]){display:block!important;margin:0 0 24px!important;padding:0!important;font:400 12px/20px var(--mgc-ui)!important;color:var(--mgc-ink-2)!important}
${A} .megulit-menu-content .mg-group{margin:24px 0 0!important}
${A} .megulit-menu-content .mg-page-lead+:is(.mg-group,.mg-group-title,.mg-subtabs){margin-top:0!important}
${A} .megulit-menu-content .mg-group :is(small,p.hint){margin:4px 0 0!important;padding:0!important;font:400 12px/20px var(--mgc-ui)!important;background:none!important;color:var(--mgc-ink-3)!important}
${A} .megulit-menu-content .megulit-cn-status:empty{display:none!important}
/* galStatus owns script availability. A label grid must never override that state. */
${A} .megulit-menu-content .mg-group[hidden],
${R} body:not(.megulit-script-source) .megulit-cn-dialog [data-ac-box=script]{display:none!important}
${PG} .megulit-text-general>[data-ac-box=follow]{margin-top:8px!important}
${PG} .megulit-text-general>[data-ac-box=switches]{margin-top:16px!important}
${PG} .megulit-text-general>small[data-ac-tw-hint]{margin:4px 0 0!important}
${A}:has([name=galTypewriter]:not(:checked)) label:has(>[name=galTypewriterSpeed]):not(:hover,:focus-within)>input[type=range],
${A}:has([name=galTranslationBlur]:not(:checked)) label[data-layer-key=translationBlurRadius]:not(:hover,:focus-within)>input[type=range]{opacity:.5}
${A} .megulit-menu-content .megulit-ac-effects>.mg-sub{display:block!important;margin:0 0 8px!important;font:400 12px/16px var(--mgc-ui)!important;color:var(--mgc-ink-3)!important}
${A} .megulit-menu-content details:not(.megulit-ac-pane){padding:0!important;margin:16px 0 0!important;border:0!important}
${A} .megulit-menu-content details:not(.megulit-ac-pane)>summary{display:flex!important;align-items:center!important;gap:8px!important;min-height:40px!important;padding:8px 0!important;margin:0!important;box-sizing:border-box!important;font:500 14px/20px var(--mgc-ui)!important;cursor:pointer;overflow-wrap:anywhere}
${A} .megulit-menu-content details:not(.megulit-ac-pane)>summary::after{flex:none;margin-left:auto;margin-right:4px}
${A} .megulit-menu-content details.megulit-ac-fold[open]>summary{margin-bottom:8px!important}
/* The six text tabs share spare width through flex-grow. Fixed inline padding would
   reserve it before the labels fit, especially with wider Windows fallback fonts. */
${PG} .mg-subtabs${NO}[data-ac-id=text]>button{padding-inline:0!important}
@container (width < 404px){
 ${PG} .mg-subtabs${NO}[data-ac-id=text]{display:grid!important;grid-template-columns:repeat(3,minmax(max-content,1fr))!important;border-radius:20px!important}
}
${A} .megulit-menu-content:lang(ja) :is(.mg-page-lead,label,summary,button){word-break:auto-phrase;text-wrap:balance}
${PG} .megulit-ac-switches label:lang(ja)${NO}{word-break:keep-all}
@container (min-width:360px) and (max-width:403px){
 ${PG} .megulit-ac-switches label:has(>input[type=checkbox])${NO}{font-size:13px!important;column-gap:6px!important}
}
@container (min-width:360px) and (max-width:371px){
 ${PG} .megulit-ac-switches label:has(>input[type=checkbox])${NO}{font-size:12px!important}
}
/* Layer names in Japanese and English need three of the six columns. */
${PG} .megulit-ac-effects:is(:lang(ja),:lang(en)) label[data-layer-key]${NO}{grid-template-columns:calc((100% - 12px) / 2) minmax(0,1fr) max(56px,(100% - 60px) / 6)!important}
@container (max-width:407px){
 ${PG} .megulit-ac-effects:is(:lang(ja),:lang(en)) label[data-layer-key]${NO}{grid-template-columns:minmax(0,1fr) 56px!important;padding-block:4px!important}
 ${PG} .megulit-ac-effects:is(:lang(ja),:lang(en)) label[data-layer-key]${NO}>input[type=range]{grid-column:1/-1!important;grid-row:2!important}
 ${PG} .megulit-ac-effects:is(:lang(ja),:lang(en)) label[data-layer-key]${NO}>output{grid-column:2!important}
}
${A} .megulit-menu-content :is(.megulit-cn-gpt,.megulit-learning-panel,.megulit-v4-voice) :is(input[type=text],input[type=url],input[type=password],input[type=number],select),
${A} .megulit-menu-content .megulit-pick-btn{box-sizing:border-box!important;border:1px solid var(--mgc-glass-line)!important;border-radius:20px!important;background-color:color-mix(in srgb,var(--mgc-ink) 6%,transparent)!important;min-width:0!important;height:36px!important;padding-block:0!important;font:400 13px/20px var(--mgc-ui)!important}
${A} .megulit-menu-content .megulit-cn-gpt textarea{border-radius:12px!important}
${A} .megulit-menu-content .megulit-cn-gpt>label:not([hidden]):has(>input:is([type=text],[type=url],[type=password])){display:grid!important;grid-template-columns:${C2}!important;align-items:center!important;gap:12px!important;min-height:40px!important;margin:0!important}
${A} .megulit-menu-content .megulit-cn-gpt>label>input:is([type=text],[type=url],[type=password]){width:100%!important;margin:0!important}
/* Keep secondary actions on the same column lines. Short status text shares the heading. */
${PG} .megulit-game-style-sync{grid-template-columns:repeat(6,minmax(0,1fr))!important;gap:8px 12px!important}
${PG} .megulit-game-style-sync>button:not([data-game-style-sync]){grid-column:span 2;align-self:stretch;white-space:normal!important;text-wrap:balance;height:auto!important;min-height:32px!important;padding:4px!important;font:500 12px/16px var(--mgc-ui)!important;letter-spacing:0!important;overflow-wrap:anywhere}
${PG} .megulit-game-style-sync>button[data-calibrate-stream]{grid-column:span 4}
@container (min-width:360px){
 ${PG} .megulit-game-style-sync:has(>[data-game-style-state][data-error=false]:not(:empty))>.mg-group-title:first-child{grid-row:1;grid-column:1/3}
 ${PG} .megulit-game-style-sync>[data-game-style-state][data-error=false]:not(:empty){grid-row:1;grid-column:3/-1;margin:0!important;text-align:right}
}
${PG} .megulit-game-style-sync>.mg-group-title:not(:first-child){margin-top:16px!important}
${PG} .megulit-ac-bindbar{padding:0!important;margin:0 0 16px!important}
/* 2026-12-15 the bar only says bound or not, in the header's dot language (gold = bound, grey ring = not); the title is the header's */
${PG} .megulit-ac-bindbar>small{font:400 12px/16px var(--mgc-ui)!important;color:var(--mgc-ink-2)!important}
${PG} .megulit-ac-bindbar>small::before{box-sizing:border-box!important;width:6px!important;height:6px!important;margin-right:8px!important;border:1px solid color-mix(in srgb,var(--mgc-ink) 40%,transparent)!important;background:transparent!important}
${PG} .megulit-ac-bindbar[data-bound=true]>small::before{border-color:var(--mgc-gold)!important;background:var(--mgc-gold)!important}
${PG} .megulit-window-bind-row>button[data-gal-anchor-reset]{white-space:normal!important;height:auto!important;min-height:32px!important;padding:4px 8px!important;line-height:16px!important;overflow-wrap:anywhere}
${PG} [data-calibration-window-bind]+.mg-subtabs{margin-top:16px!important}
${PG} .megulit-mask-card:not(.megulit-ac-off){margin:24px 0 0!important}
${PG} [data-ac-id=embed]+.megulit-mask-card:not(.megulit-ac-off){margin-top:0!important}
${PG} .megulit-mask-hide .megulit-hotkey-hint{display:block!important;margin:12px 0 0!important}
${PG} .megulit-mask-wait>h4{grid-column:1/-1}
${PG} .megulit-mask-wait label{overflow-wrap:anywhere}
/* The speaker ID is only offered when there is no usable voice list. */
${A} .megulit-menu-content .megulit-v4-voice>.megulit-voice-field:has(>[data-v4-key=aivisSpeaker]){display:grid!important;grid-template-columns:${C2}!important;align-items:center;gap:8px 12px;margin:0!important}
${A} .megulit-menu-content .megulit-voice-field:has(>[data-v4-key=aivisSpeaker][hidden])>.megulit-voice-caption{display:none!important}
${A} .megulit-menu-content .megulit-voice-field>[data-v4-key=aivisSpeaker]:not([hidden]){width:100%!important;margin:0!important}
${A} .megulit-menu-content .megulit-voice-field>.megulit-speaker-pick{grid-column:1/-1;display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr)) auto;align-items:end!important;gap:12px!important;margin:0!important}
${A} .megulit-menu-content .megulit-speaker-pick>label{display:grid!important;gap:4px!important;margin:0!important;padding:0!important;min-width:0}
${A} .megulit-menu-content .megulit-speaker-pick>label:has(>select[hidden]){display:none!important}
${A} .megulit-menu-content .megulit-speaker-pick>label>select{width:100%!important;margin:0!important}
${A} .megulit-menu-content .megulit-speaker-try{height:36px!important;min-width:0!important;margin:0!important}
${A} .megulit-menu-content .megulit-voice-first{display:block!important;grid-column:1/-1!important;margin:0!important}
${A} .megulit-menu-content .megulit-voice-adjustments{margin:0 0 8px!important}
${A} .megulit-menu-content .megulit-voice-actions{margin:16px 0 0!important;gap:12px!important}
${A} .megulit-menu-content .megulit-voice-pack-head{width:100%!important}
${A} .megulit-menu-content .megulit-learning-panel>label:has(>select){display:grid!important;grid-template-columns:${C2}!important;align-items:center;gap:12px;min-height:44px!important;padding:0!important;margin:0!important}
${A} .megulit-menu-content .megulit-learning-panel>label>select{width:100%!important;margin:0!important}
${A} .megulit-menu-content .megulit-learning-panel>small{display:block;margin:4px 0 0!important}
${A} .megulit-menu-content .megulit-dictionary-card{padding:0!important;margin:16px 0 0!important;border:0!important}
${A} .megulit-menu-content .megulit-v4-settings{padding:0!important;margin:24px 0 0!important;border:0!important}
${A} .megulit-menu-content .mg-anki-group{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:12px}
${A} .megulit-menu-content .mg-anki-group :is(h5,label:last-child){grid-column:1/-1}
${A} .megulit-menu-content .mg-anki-group label.mg-anki-switch{border:0!important;margin:0!important;min-width:0;overflow-wrap:anywhere}
${A} .megulit-menu-content .megulit-log-settings>.megulit-log-preview{margin-top:8px!important}
${A} .megulit-menu-content .megulit-log-settings .megulit-log-toggles label{overflow-wrap:anywhere}
${A} .megulit-menu-content .megulit-game-bg.megulit-look{margin:0!important;padding:0!important}
${A} .megulit-menu-content .megulit-look-head{margin:0 0 8px!important;gap:4px!important}
${A} .megulit-menu-content [data-ac-id=appearance]~.megulit-look-head :is(h4,[data-bg-copy=gameText]){display:none!important}
${A} .megulit-menu-content .megulit-look-pick{margin:0 0 8px!important;font:400 12px/20px var(--mgc-ui)!important;color:var(--mgc-ink-2)!important}
/* The three thumbnails are painted side by side in one preview frame, even in a narrow menu. */
${A} .megulit-menu-content .megulit-look-preview{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:12px!important;margin:0!important}
${A} .megulit-menu-content .megulit-game-bg>.megulit-look-group{margin-top:24px!important;padding-top:0!important}
${PG} .megulit-game-bg>.megulit-look-group>.megulit-look-title:first-child{margin-top:0!important}
${A} .megulit-menu-content .megulit-look-sub{gap:0!important;margin:16px 0 0!important}
${A} .megulit-menu-content .megulit-look-sub h6{font:600 12px/16px var(--mgc-ui)!important;color:var(--mgc-group)!important}
${A} .megulit-menu-content .mg-cap-set{margin-top:0!important;padding-top:0!important;border-top:0!important}
${A} .megulit-menu-content .megu-hotkeys-row button{min-width:0!important;padding:4px 12px!important;margin:0!important;line-height:16px!important;white-space:normal!important;overflow-wrap:anywhere}
${A} .megulit-menu-content .megu-hotkeys-name{min-width:0!important}
/* Only the grouped menu has scope headings. Settings still needs the scope on each row. */
${A} .megulit-menu-content .megu-hotkeys .mg-page-lead+.mg-group-title{margin-top:0!important}
${A} .megulit-menu-content .megu-hotkeys .mg-group-title~.megu-hotkeys-row .megu-hotkeys-scope{display:none!important}
${A} .megulit-menu-content .megu-hotkeys-name small{font-size:12px!important;line-height:16px!important}
${A} .megulit-menu-content .megulit-about-page{padding:0!important;margin:24px 0 0!important}
${A} .megulit-menu-content .megulit-about-page :is(.megulit-credits,.megulit-credit){margin:0!important;padding:0!important}
${A} .megulit-menu-content .megulit-reset-zone{margin:24px 0 0!important;padding:16px!important;border:1px solid color-mix(in srgb,var(--mgc-red) 32%,transparent)!important;border-radius:16px!important}
${A} .megulit-menu-content .megulit-reset-zone h4{color:var(--mgc-red-ink)!important}
${A} .megulit-menu-content .megulit-reset-row button{margin:0!important;border-radius:999px!important}
${PG} .megulit-look-head>small[data-game-source]{margin:0!important}
${A} .megulit-menu-content .megulit-cm-head .megulit-cm-link{height:28px!important;min-height:28px!important;line-height:16px!important;border-radius:999px!important;white-space:normal!important}
${A} .megulit-menu-content .megulit-learning-panel>.mg-group-title:first-of-type,${A} .megulit-menu-content .megulit-v4-settings>h4:first-child{margin-top:0!important}
${A} .megulit-menu-content .megulit-dictionary-title button{border-radius:999px!important;padding:4px 12px!important}
${PG} .megulit-mask-card :is(.megulit-emb-rows,.megulit-emb-rows label){margin-top:0!important}
${A} .megulit-menu-content .megulit-v4-voice>.megulit-voice-pack{margin-top:16px!important}
${A} .megulit-menu-content .megulit-color-field .megulit-color-text{border-radius:16px!important}
${A} .megulit-menu-content .megulit-look-colour .megulit-look-follow{margin:0!important}
@container (max-width:359px){
 ${PG} label:has(>input[type=range])${NO}:lang(zh){letter-spacing:0!important}
 ${PG} .megulit-ac-switch-slider label:has(>input[type=range])${NO}{grid-template-columns:max-content minmax(0,1fr) 56px!important;white-space:nowrap!important}
 ${A} .megulit-menu-content .mg-anki-group{grid-template-columns:minmax(0,1fr)}
 ${A} .megulit-menu-content .megulit-learning-panel>label:has(>select){grid-template-columns:minmax(0,1fr)!important;gap:4px!important;margin-bottom:12px!important}
 ${PG} .megu-hotkeys-row{grid-template-columns:minmax(0,1fr) auto auto!important;grid-template-areas:"name name name" "key clear reset" "msg msg msg"!important;gap:8px!important}
 ${PG} .megu-hotkeys-row button{padding-inline:8px!important}
 ${PG} .megulit-game-style-sync>button:not([data-game-style-sync]){grid-column:span 3}
 ${PG} .megulit-game-style-sync>button[data-calibrate-stream]{grid-column:1/-1}
 ${A} .megulit-menu-content .megulit-speaker-pick{grid-template-columns:repeat(2,minmax(0,1fr))!important}
 ${A} .megulit-menu-content .megulit-speaker-try{grid-column:1/-1}
 ${A} .megulit-menu-content .megulit-look .megulit-look-row{grid-template-columns:minmax(0,1fr) 64px!important;gap:4px 12px!important}
 ${A} .megulit-menu-content .megulit-look .megulit-look-row>.megulit-look-label{grid-column:1/-1!important}
 ${A} .megulit-menu-content .megulit-look .megulit-look-row>:not(.megulit-look-label){grid-column:1/-1!important}
}
@media (prefers-reduced-motion:reduce){${R} body :is(.megulit-cn-dialog,.megulit-selection-card,.megulit-backlog) *{transition:none!important}${R} body .megulit-selection-card .megulit-anki-button[data-state=busy]::before{animation:none!important;width:100%!important;opacity:.5}}
`;
 const style=document.createElement('style');style.id='megulit-controls-b';style.textContent=css;document.head.appendChild(style);
 /* The reader's appearance is applied as --theme-* on <html> (bootstrap.js). Mirror its light / dark choice onto the
    shared control tokens: light when the theme background is light. */
 const root=document.documentElement;
 /* 2027-01-02: a line sets its own colours on <html> several times while it comes, and asking for the computed background there made the page work out
    every style again each time (8 ms of a sentence in the cloud). Only another theme, or another class, can change the answer */
 let known=null;
 const sync=()=>{const now=root.style.getPropertyValue('--theme-background')+'|'+root.className;if(now===known)return;known=now;
  const bg=getComputedStyle(root).getPropertyValue('--theme-background').trim();const m=bg.match(/^#([0-9a-f]{6})$/i);let light=false;
  if(m){const n=parseInt(m[1],16);const l=(0.2126*((n>>16)&255)+0.7152*((n>>8)&255)+0.0722*(n&255))/255;light=l>0.6;}
  if(light)root.dataset.theme='light';else if(root.dataset.theme==='light')delete root.dataset.theme;};
 sync();new MutationObserver(sync).observe(root,{attributes:true,attributeFilter:['style','class']});
})();
