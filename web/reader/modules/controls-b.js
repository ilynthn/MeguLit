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
 & .megulit-cn-dialog button:not(.megulit-menu-tabs button):not(.megulit-color-swatch):not(.megulit-menu-close):not(.megulit-ruby-row-chip):not([type=submit]):not(.megulit-reset-row>button):not(.mg-subtabs>button):not([data-game-style-sync]):not(.megulit-ac-bind-cta):not(.megulit-look-tile):not(.megulit-log-clear):not(.megulit-log-hotkey){
  min-height:32px;padding:0 16px!important;border:1px solid var(--mgc-glass-line)!important;border-radius:999px!important;background:transparent!important;color:var(--mgc-ink)!important;
  font:500 13px/1 var(--mgc-ui)!important;letter-spacing:.03em!important;box-shadow:none!important;transform:none!important;transition:background-color var(--mgc-t),border-color var(--mgc-t)!important}
 & .megulit-cn-dialog button:not(.megulit-menu-tabs button):not(.megulit-color-swatch):not(.megulit-menu-close):not(.megulit-ruby-row-chip):not([type=submit]):not(.megulit-reset-row>button):not(.mg-subtabs>button):not([data-game-style-sync]):not(.megulit-ac-bind-cta):not(.megulit-look-tile):not(.megulit-log-clear):not(.megulit-log-hotkey):hover:not(:disabled){background:var(--mgc-tint)!important;border-color:color-mix(in srgb,var(--mgc-ink) 55%,transparent)!important}
 & .megulit-cn-dialog button:not(.megulit-menu-tabs button):not(.megulit-color-swatch):not(.megulit-menu-close):not(.megulit-ruby-row-chip):not([type=submit]):not(.megulit-reset-row>button):not(.mg-subtabs>button):not([data-game-style-sync]):not(.megulit-ac-bind-cta):not(.megulit-look-tile):not(.megulit-log-clear):not(.megulit-log-hotkey):active:not(:disabled){background:var(--mgc-tint-2)!important;border-color:var(--mgc-ink)!important}
 /* 2026-11-19: same :not chain as the base rule, otherwise the base rule (more specific) wins and a disabled button looks enabled */
 & .megulit-cn-dialog button:not(.megulit-menu-tabs button):not(.megulit-color-swatch):not(.megulit-menu-close):not(.megulit-ruby-row-chip):not([type=submit]):not(.megulit-reset-row>button):not(.mg-subtabs>button):not([data-game-style-sync]):not(.megulit-ac-bind-cta):not(.megulit-look-tile):not(.megulit-log-clear):not(.megulit-log-hotkey):disabled,& .megulit-cn-dialog button:disabled{border-style:solid!important;border-color:color-mix(in srgb,var(--mgc-ink) 14%,transparent)!important;color:var(--mgc-ink-3)!important;background:transparent!important;opacity:.5!important;cursor:not-allowed!important}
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
 & :is(.megulit-cn-dialog .megulit-menu-close,.megulit-selection-card header button:not(.megulit-anki-button):not(.mg-ai-btn):not(.megulit-speak-button):not(.megulit-save-sentence-button),.megulit-backlog header button,.megulit-log-actions button){border:1px solid transparent!important;border-radius:var(--mgc-r)!important;background:transparent!important;color:var(--mgc-ink-2)!important;box-shadow:none!important;transform:none!important;transition:background-color var(--mgc-t),color var(--mgc-t),border-color var(--mgc-t)!important}
 & :is(.megulit-cn-dialog .megulit-menu-close,.megulit-selection-card header button:not(.megulit-anki-button):not(.mg-ai-btn):not(.megulit-speak-button):not(.megulit-save-sentence-button),.megulit-backlog header button,.megulit-log-actions button):hover{background:var(--mgc-tint)!important;border-color:color-mix(in srgb,var(--mgc-ink) 40%,transparent)!important;color:var(--mgc-ink)!important}
 & :is(.megulit-cn-dialog .megulit-menu-close,.megulit-selection-card header button:not(.megulit-anki-button):not(.mg-ai-btn):not(.megulit-speak-button):not(.megulit-save-sentence-button),.megulit-backlog header button,.megulit-log-actions button):active{background:var(--mgc-tint-2)!important}
 /* ruby-row chips: a segmented row, the chosen count is solid crimson */
 & .megulit-ruby-row-chip{border:1px solid var(--mgc-line)!important;border-radius:var(--mgc-r)!important;background:transparent!important;color:var(--mgc-ink-2)!important;font:500 12px/1 var(--mgc-mono)!important;box-shadow:none!important}
 & .megulit-ruby-row-chip:hover{background:var(--mgc-tint)!important;color:var(--mgc-ink)!important}
 & .megulit-ruby-row-chip.is-on{background:var(--mgc-red)!important;border-color:var(--mgc-red)!important;color:var(--megulit-picture-on-accent,#fff)!important}

 /* ---------- switches (every menu checkbox is drawn as a switch) ----------
    2026-12-15 (owner: altt 菜单里面的开关现在也是有点丑丑的 要继续美化; 开和关一眼分得清，不只靠颜色): one family with the slider
    handle and the pill buttons. A 36 x 20 pill with a 14 px round knob. Off: a hollow knob (a ring) on the left of an empty
    track; on: the track fills with the accent and the knob turns solid white with a check, on the right. Position, fill and
    the knob's shape all change, so the state reads without colour. Hover lifts the ring, pressing stretches the knob, keyboard
    focus is the gold ring of the menu's focus language, disabled fades and refuses the pointer. The whole row is the target. */
 & .megulit-cn-dialog input[type=checkbox]{-webkit-appearance:none!important;appearance:none!important;position:relative!important;flex:none!important;box-sizing:border-box!important;width:36px!important;min-width:36px!important;height:20px!important;margin:0!important;padding:0!important;border:0!important;border-radius:10px!important;
  background:color-mix(in srgb,var(--mgc-ink) 7%,transparent)!important;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--mgc-ink) 38%,transparent)!important;outline:none;cursor:pointer!important;vertical-align:middle;
  transition:background-color var(--mgc-t) var(--mgc-ease),box-shadow var(--mgc-t) var(--mgc-ease)!important}
 & .megulit-cn-dialog input[type=checkbox]::before{content:""!important;position:absolute!important;top:3px!important;left:3px!important;width:14px!important;height:14px!important;box-sizing:border-box!important;border:0!important;border-radius:7px!important;
  background:transparent!important;box-shadow:inset 0 0 0 2px color-mix(in srgb,var(--mgc-ink) 80%,transparent)!important;transform:none!important;display:block!important;
  transition:transform var(--mgc-t) var(--mgc-ease),width var(--mgc-t) var(--mgc-ease),background-color var(--mgc-t),box-shadow var(--mgc-t)!important}
 & .megulit-cn-dialog input[type=checkbox]::after{content:""!important;position:absolute!important;top:7px!important;left:22.5px!important;width:5px!important;height:2.5px!important;box-sizing:content-box!important;border:solid var(--mgc-red)!important;border-width:0 0 2px 2px!important;border-radius:0!important;
  background:none!important;box-shadow:none!important;transform:rotate(-45deg) scale(.3)!important;opacity:0!important;display:block!important;transition:opacity var(--mgc-t),transform var(--mgc-t) var(--mgc-ease)!important}
 & .megulit-cn-dialog input[type=checkbox]:checked{background:var(--mgc-red)!important;box-shadow:inset 0 0 0 1px var(--mgc-red)!important}
 & .megulit-cn-dialog input[type=checkbox]:checked::before{transform:translateX(16px)!important;background:#fff!important;box-shadow:0 1px 2px rgb(0 0 0 / .35)!important}
 & .megulit-cn-dialog input[type=checkbox]:checked::after{opacity:1!important;transform:rotate(-45deg) scale(1)!important}
 & .megulit-cn-dialog :is(input[type=checkbox]:hover,label:hover>input[type=checkbox],label:hover>span>input[type=checkbox]):not(:disabled){background:color-mix(in srgb,var(--mgc-ink) 12%,transparent)!important;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--mgc-ink) 62%,transparent)!important}
 & .megulit-cn-dialog :is(input[type=checkbox]:hover,label:hover>input[type=checkbox],label:hover>span>input[type=checkbox]):not(:disabled)::before{box-shadow:inset 0 0 0 2px var(--mgc-ink)!important}
 & .megulit-cn-dialog :is(input[type=checkbox]:hover,label:hover>input[type=checkbox],label:hover>span>input[type=checkbox]):checked:not(:disabled){background:var(--mgc-red-hi)!important;box-shadow:inset 0 0 0 1px var(--mgc-red-hi)!important}
 & .megulit-cn-dialog :is(input[type=checkbox]:hover,label:hover>input[type=checkbox],label:hover>span>input[type=checkbox]):checked:not(:disabled)::before{box-shadow:0 1px 3px rgb(0 0 0 / .4)!important}
 & .megulit-cn-dialog input[type=checkbox]:active:not(:disabled)::before{width:17px!important}
 & .megulit-cn-dialog input[type=checkbox]:checked:active:not(:disabled)::before{transform:translateX(13px)!important}
 & .megulit-cn-dialog input[type=checkbox]:focus-visible{outline:2px solid color-mix(in srgb,var(--mgc-gold) 75%,transparent)!important;outline-offset:2px!important}
 & .megulit-cn-dialog input[type=checkbox]:disabled{opacity:.4!important;cursor:not-allowed!important;border-style:none!important}
 & .megulit-cn-dialog label:has(>input[type=checkbox]:disabled){cursor:not-allowed!important;color:var(--mgc-ink-3)!important}

 /* ---------- fields ---------- */
 & :is(.megulit-cn-dialog,.megulit-backlog) :is(input:not([type=range]):not([type=checkbox]):not([type=color]):not([type=radio]),select,textarea){border:1px solid var(--mgc-line)!important;border-radius:var(--mgc-r)!important;background-color:color-mix(in srgb,var(--mgc-well) 70%,transparent)!important;color:var(--mgc-ink)!important;box-shadow:none!important;font-family:var(--mgc-ui)!important;transition:border-color var(--mgc-t),background-color var(--mgc-t)!important}
 & :is(.megulit-cn-dialog,.megulit-backlog) :is(input:not([type=range]):not([type=checkbox]):not([type=color]):not([type=radio]),select,textarea):hover:not(:disabled){border-color:color-mix(in srgb,var(--mgc-ink) 40%,transparent)!important}
 & :is(.megulit-cn-dialog,.megulit-backlog) :is(input:not([type=range]):not([type=checkbox]):not([type=color]):not([type=radio]),select,textarea):focus{border-color:var(--mgc-ink)!important}
 & :is(.megulit-cn-dialog,.megulit-backlog) :is(input,select,textarea)::placeholder{color:var(--mgc-ink-3)!important}
 & .megulit-log-search{border-radius:var(--mgc-r)!important}

 /* Match the launcher treatment. The 14px grab box has a 2px clear border, leaving
    a 10px diamond. The 4px track fills to its centre, using --fill-r from polish.js. */
 & .megulit-cn-dialog input[type=range]{accent-color:var(--mgc-red)!important;height:20px!important}
 & .megulit-cn-dialog input[type=range]::-webkit-slider-runnable-track{height:4px!important;border-radius:2px!important;
  background:linear-gradient(90deg,var(--mgc-red),var(--mgc-red)) 0/calc(7px + (100% - 14px) * var(--fill-r,.5)) 100% no-repeat,color-mix(in srgb,var(--mgc-ink) 16%,transparent)!important}
 & .megulit-cn-dialog input[type=range]:hover:not(:disabled)::-webkit-slider-runnable-track{background-color:color-mix(in srgb,var(--mgc-ink) 22%,transparent)!important}
 & .megulit-cn-dialog input[type=range]::-webkit-slider-thumb{width:14px!important;height:14px!important;margin-top:-5px!important;box-sizing:border-box!important;border:2px solid transparent!important;border-radius:0!important;transform:rotate(45deg)!important;background:var(--mgc-ink) padding-box!important;
  box-shadow:inset 0 0 0 1px var(--mgc-gold)!important;transition:box-shadow var(--mgc-t) var(--mgc-ease),background-color var(--mgc-t)!important}
 & .megulit-cn-dialog input[type=range]:hover:not(:disabled)::-webkit-slider-thumb{background:#fff padding-box!important;box-shadow:inset 0 0 0 1px var(--mgc-red)!important}
 & .megulit-cn-dialog input[type=range]:active:not(:disabled)::-webkit-slider-thumb{background:var(--mgc-red) padding-box!important;box-shadow:inset 0 0 0 1px #fff!important}
 & .megulit-cn-dialog input[type=range]:focus-visible::-webkit-slider-thumb{box-shadow:inset 0 0 0 1px var(--mgc-gold),0 0 0 2px var(--mgc-gold)!important}
 & .megulit-cn-dialog input[type=range]:disabled::-webkit-slider-thumb{background:var(--mgc-ink-3) padding-box!important;box-shadow:none!important}

 /* ---------- marks ---------- */
 & :is(.megulit-menu-header,.megulit-cn-dialog,.megulit-backlog) kbd{border:1px solid color-mix(in srgb,var(--mgc-ink) 35%,transparent)!important;border-bottom-width:2px!important;border-radius:var(--mgc-r)!important;background:transparent!important;color:var(--mgc-ink)!important;font:500 11px/1 var(--mgc-mono)!important;letter-spacing:.06em!important;box-shadow:none!important}
 & .megulit-download-track{height:4px!important;border-radius:0!important;background:var(--mgc-line)!important}
 & .megulit-download-track>*{border-radius:0!important;background:var(--mgc-red)!important}

 /* ---------- word card actions: compact plates, a whisper on hover, the fill only when pressed ---------- */
 & .megulit-selection-card footer button,& .megulit-selection-card :is(.mg-ai-btn,.megulit-save-sentence-button){border:1px solid var(--mgc-line)!important;border-radius:var(--mgc-r)!important;background:transparent!important;color:var(--mgc-ink-2)!important;box-shadow:none!important;transform:none!important;font-family:var(--mgc-ui)!important;transition:background-color var(--mgc-t),color var(--mgc-t),border-color var(--mgc-t)!important}
 & .megulit-selection-card footer button:hover,& .megulit-selection-card :is(.mg-ai-btn,.megulit-save-sentence-button):hover{background:var(--mgc-tint)!important;color:var(--mgc-ink)!important;border-color:color-mix(in srgb,var(--mgc-ink) 50%,transparent)!important}
 & .megulit-selection-card footer button:active,& .megulit-selection-card :is(.mg-ai-btn,.megulit-save-sentence-button):active{background:var(--mgc-tint-2)!important}
 & .megulit-selection-card :is(.mg-ai-btn,.megulit-save-sentence-button){display:inline-flex!important;flex-direction:row!important;align-items:center!important;justify-content:center!important;gap:6px!important;height:32px!important;min-height:32px!important;max-height:32px!important;width:auto!important;min-width:0!important;padding:0 12px!important;font:500 12.5px/1 var(--mgc-ui)!important;letter-spacing:.02em!important;white-space:nowrap!important}
 & .megulit-selection-card .mg-ai-btn svg{width:15px!important;height:15px!important;flex:none!important;margin:0!important;color:inherit!important;fill:currentColor!important;stroke:currentColor!important;stroke-width:1.6!important;stroke-linecap:round!important;stroke-linejoin:round!important}
 & .megulit-selection-card .mg-ai-btn[aria-pressed=true]{background:var(--mgc-red)!important;border-color:var(--mgc-red)!important;color:var(--megulit-picture-on-accent,#fff)!important}
 & .megulit-selection-card .megulit-anki-button{position:relative!important;display:inline-flex!important;align-items:center!important;gap:7px!important;height:32px!important;min-height:32px!important;padding:0 18px 0 12px!important;border:0!important;border-radius:var(--mgc-r) 0 var(--mgc-r) var(--mgc-r)!important;background:var(--mgc-red)!important;color:var(--megulit-picture-on-accent,#fff)!important;font:600 13px/1 var(--mgc-ui)!important;letter-spacing:.03em!important;box-shadow:none!important;outline:none!important;overflow:hidden!important;transform:none!important;filter:none!important;opacity:1!important;cursor:pointer!important;clip-path:polygon(0 0,calc(100% - 9px) 0,100% 9px,100% 100%,0 100%)!important;transition:background-color var(--mgc-t),color var(--mgc-t),box-shadow var(--mgc-t)!important}
  /* 切角 (user pick 2026-11-13): a flash-card corner folded back in deeper red */
 & .megulit-selection-card .megulit-anki-button::after{content:''!important;position:absolute!important;top:0!important;right:0!important;width:9px!important;height:9px!important;background:linear-gradient(225deg,transparent 50%,var(--mgc-red-lo) 50%)!important;pointer-events:none!important}
 & .megulit-selection-card .megulit-anki-button svg{width:14px!important;height:14px!important;flex:none!important;fill:none!important;stroke:currentColor!important;stroke-width:2.6!important;stroke-linecap:round!important;stroke-linejoin:round!important;animation:none!important}
 & .megulit-selection-card .megulit-anki-button:focus-visible{box-shadow:inset 0 0 0 2px var(--mgc-focus)!important}
 & .megulit-selection-card .megulit-anki-button:hover:not(:disabled){background:var(--mgc-red-hi)!important}
 & .megulit-selection-card .megulit-anki-button:active:not(:disabled){background:var(--mgc-red-lo)!important}
 & .megulit-selection-card .megulit-anki-button:active:not(:disabled)::after{background:linear-gradient(225deg,transparent 50%,var(--mgc-red-deep) 50%)!important}
 & .megulit-selection-card .megulit-anki-button:disabled:not([data-state]){opacity:.55!important;cursor:default!important}
  /* syncing: deeper red, a short white line sweeps along the bottom edge */
 & .megulit-selection-card .megulit-anki-button[data-state=busy]{background:var(--mgc-red-lo)!important;color:var(--megulit-picture-on-accent,rgba(255,255,255,.8))!important;cursor:progress!important}
 & .megulit-selection-card .megulit-anki-button[data-state=busy]::after{background:linear-gradient(225deg,transparent 50%,var(--mgc-red-deep) 50%)!important}
 & .megulit-selection-card .megulit-anki-button[data-state=busy]::before{content:''!important;position:absolute!important;left:0!important;bottom:0!important;width:40%!important;height:2px!important;background:rgba(255,255,255,.75)!important;animation:megulit-anki-sweep 1.1s cubic-bezier(.45,0,.55,1) infinite!important;pointer-events:none!important}
  /* added: neutral frame, red check; the cut corner is closed by a 1px diagonal so it reads as cut, not broken */
 & .megulit-selection-card .megulit-anki-button[data-state=done]{background:transparent!important;color:var(--mgc-ink-2)!important;box-shadow:inset 0 0 0 1px var(--mgc-line)!important;cursor:default!important}
 & .megulit-selection-card .megulit-anki-button[data-state=done] svg{color:var(--mgc-red-ink)!important}
 & .megulit-selection-card .megulit-anki-button[data-state=done]::after{background:linear-gradient(225deg,transparent calc(50% - .7px),var(--mgc-line) calc(50% - .7px) calc(50% + .7px),transparent calc(50% + .7px))!important}
 & .megulit-selection-card .megulit-speak-button{border-radius:var(--mgc-r)!important;border:1px solid var(--mgc-line)!important;background:transparent!important;box-shadow:none!important;transform:none!important}
 & .megulit-selection-card .megulit-word-facts>span{border-radius:var(--mgc-r)!important;border-color:var(--mgc-line)!important;color:var(--mgc-ink-2)!important;font-weight:600}
 & .megulit-selection-card .megulit-word-facts>.megulit-word-jlpt{border-color:color-mix(in srgb,var(--mgc-red) 55%,transparent)!important;color:var(--mgc-ink)!important;font-weight:800}
 & .megulit-selection-card .megulit-speak-button:hover{background:var(--mgc-tint)!important;border-color:color-mix(in srgb,var(--mgc-ink) 50%,transparent)!important}
 & .megulit-selection-card footer button:is(.active,.on,.is-on,[aria-pressed=true]){background:var(--mgc-red)!important;border-color:var(--mgc-red)!important;color:var(--megulit-picture-on-accent,#fff)!important}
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
/* 点读卡 (2026-11-15, user: 字太大, 滚动条隐藏): one step smaller everywhere, on the Alt+T menu's type scale; headword at
   60% of the former 40 px; tighter rows; (one id-selector more than reader-panels.js, whose 40 px headword had nine); no scrollbar (wheel and touchpad still scroll); a fade at the bottom while more
   content is below; a narrow card turns the AI and save buttons into icons. */
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card{font-size:13px!important;line-height:1.6!important;scrollbar-width:none!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card::-webkit-scrollbar{display:none!important;width:0!important;height:0!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card::after{content:""!important;position:sticky!important;display:block!important;bottom:0!important;height:28px!important;margin-top:-28px!important;pointer-events:none!important;
 background:linear-gradient(to bottom,transparent,rgba(10,9,10,.92))!important;border-radius:0 0 13px 13px!important;opacity:0!important;transition:opacity .15s!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card[data-more]::after{opacity:1!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card>header{padding:8px 10px 8px 12px!important;gap:6px!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card .megulit-card-bar{display:flex!important;/* 2026-12-06 (owner: 点读框上面的功能太丑了, two rows of labelled pills plus 校订原文 on a row of its own): one row.
   Left the ways to look further (上下文解释, 归纳义项, Weblio, and a reading page's own tools such as 校订原文), right what to keep
   (收藏句子, + Anki); only 上下文解释 and Anki keep a label, the rest are icons named in their tooltip. Fits a 360 px card. */flex-wrap:nowrap!important;flex:1 1 auto!important;align-items:center!important;gap:6px!important;min-width:0!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card .megulit-card-bar .megulit-save-sentence-button{margin-left:auto!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card .mg-ai-btn[data-mg-ai=summary]>span{display:none!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card .mg-ai-btn[data-mg-ai=summary]{width:28px!important;padding:0!important;justify-content:center!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card .megulit-card-bar .megulit-host-action{display:inline-flex!important;align-items:center!important;justify-content:center!important;width:28px!important;height:26px!important;min-height:26px!important;padding:0!important;flex:none!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card .megulit-card-bar .megulit-host-action:not(:has(svg)){width:auto!important;padding:0 8px!important;font-size:12px!important;white-space:nowrap!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card .megulit-card-bar .megulit-host-action svg{width:14px!important;height:14px!important;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card :is(.mg-ai-btn,.megulit-save-sentence-button,.megulit-anki-button){height:26px!important;min-height:26px!important;font-size:12px!important;gap:4px!important;white-space:nowrap!important;flex:none!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card :is(.mg-ai-btn,.megulit-save-sentence-button){padding:0 8px!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card .megulit-anki-button{padding:0 14px 0 9px!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card :is(.mg-ai-btn,.megulit-anki-button) svg{width:13px!important;height:13px!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card>header>button:not(.megulit-anki-button){width:26px!important;height:26px!important;min-height:26px!important;padding:0!important;font-size:14px!important;flex:none!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card.megulit-card-compact .mg-ai-btn>span{display:none!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card.megulit-card-compact .mg-ai-btn{width:28px!important;padding:0!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card .megulit-save-sentence-button{font-size:0!important;width:28px!important;padding:0!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card .megulit-save-sentence-button::before{content:"☆";font-size:14px}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card .megulit-save-sentence-button.megulit-sentence-saved::before{content:"★";color:var(--mgc-red,#d8343e)}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card .megulit-selection-body{padding:12px 14px 14px!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card .megulit-word-heading{gap:10px!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card .megulit-word-heading strong{font-size:24px!important;line-height:1.15!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card .megulit-word-part .megulit-word-heading strong{font-size:16px!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card .megulit-speak-button{width:26px!important;height:26px!important;min-height:26px!important;padding:0!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card .megulit-speak-button svg{width:13px!important;height:13px!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card :is(.megulit-word-pos,.megulit-word-form,.megulit-word-form small,.megulit-word-facts>span){font-size:11px!important;line-height:1.5!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card .megulit-word-reading{margin-top:4px!important;font-size:12.5px!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card .megulit-sense{padding:4px 0!important;line-height:1.55!important;font-size:13px!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card .megulit-sense *{font-size:inherit!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card :is(.megulit-senses summary,.megulit-muted,footer,.megulit-card-meta){font-size:11.5px!important}
${R}:not(#mgq1):not(#mgq2) body .megulit-selection-card .megulit-word-part{padding-top:10px!important;margin-top:10px!important}
/* ---------- 2026-12-14 Alt+T header: title line with 教程 and × as glass controls on its centre line; the save state is its own
   quiet line under the title (a dot: gold saved, red previewing); a fading hairline instead of the red rule ---------- */
/* the glass of these controls is made from the panel's own ink, so it reads in both themes and over a picture (whose ink stays light) */
${A}{--mgc-glass:linear-gradient(180deg,color-mix(in srgb,var(--mgc-ink) 12%,transparent),color-mix(in srgb,var(--mgc-ink) 4%,transparent));--mgc-glass-line:color-mix(in srgb,var(--mgc-ink) 18%,transparent);
 --mgc-glass-hot:linear-gradient(180deg,color-mix(in srgb,var(--mgc-red) 22%,transparent),color-mix(in srgb,var(--mgc-red) 8%,transparent));--mgc-glass-line-hot:color-mix(in srgb,var(--mgc-red) 55%,transparent);
 --mgc-glass-shadow:inset 0 1px 0 color-mix(in srgb,var(--mgc-ink) 16%,transparent),0 3px 8px -2px rgb(0 0 0 / .3);
 --mgc-glass-shadow-hot:inset 0 1px 0 color-mix(in srgb,var(--mgc-red-ink) 30%,transparent),0 0 0 1px color-mix(in srgb,var(--mgc-red) 14%,transparent),0 0 12px -3px color-mix(in srgb,var(--mgc-red) 45%,transparent),0 2px 6px -2px color-mix(in srgb,var(--mgc-red) 22%,transparent)}
${A} .megulit-menu-header{display:block!important;padding:16px 140px 12px 24px!important;min-height:0!important;border-bottom:0!important}
${A} .megulit-menu-header h3{display:grid!important;grid-template-columns:auto minmax(0,1fr)!important;align-items:center!important;column-gap:10px!important;row-gap:0!important;margin:0!important;min-height:32px!important;font:700 17px/24px var(--mgc-ui)!important;letter-spacing:.02em!important}
${A} .megulit-menu-header h3::before{grid-row:1;grid-column:1}
${A} .megulit-menu-header h3>[data-calibration-current]{grid-row:2!important;grid-column:2!important;display:block!important;min-width:0!important;max-width:100%!important;flex:none!important;margin:0!important;
 font:400 12px/16px var(--mgc-ui)!important;letter-spacing:0!important;color:var(--mgc-ink-3)!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important}
${A} .megulit-menu-header h3>[data-calibration-current]::before{content:""!important;display:inline-block!important;width:6px;height:6px;margin-right:6px;vertical-align:1px;border-radius:50%;background:color-mix(in srgb,var(--mgc-ink) 40%,transparent)}
${A} .megulit-menu-header h3>[data-calibration-current][data-state=saved]::before{background:var(--mgc-gold)}
${A} .megulit-menu-header h3>[data-calibration-current][data-state=preview]{color:var(--mgc-red-ink)!important}
${A} .megulit-menu-header h3>[data-calibration-current][data-state=preview]::before{background:var(--mgc-red)}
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
${PG} label:has(>input[type=checkbox])${NO}{display:grid!important;grid-template-columns:36px minmax(0,1fr)!important;column-gap:12px!important;row-gap:4px!important;align-items:center!important;align-content:center!important;min-height:40px!important;box-sizing:border-box!important;margin:0!important;padding:8px 0!important;border:0!important;background:none!important;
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
${A} .megulit-menu-content label.megulit-voice-switch{display:grid!important;grid-template-columns:36px minmax(0,1fr)!important;column-gap:12px!important;row-gap:4px!important}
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
${PG} .mg-subtabs${NO}[data-ac-id=text]>button{padding-inline:8px!important}
${PG} .mg-subtabs${NO}[data-ac-id=text]:lang(en)>button{padding-inline:4px!important}
${A} .megulit-menu-content:lang(ja) :is(.mg-page-lead,label,summary,button){word-break:auto-phrase;text-wrap:balance}
${PG} .megulit-ac-switches label:lang(ja)${NO}{word-break:keep-all}
@container (min-width:360px) and (max-width:391px){
 ${PG} .megulit-ac-switches label:has(>input[type=checkbox])${NO}{font-size:13px!important;column-gap:6px!important}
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
 const sync=()=>{const bg=getComputedStyle(root).getPropertyValue('--theme-background').trim();const m=bg.match(/^#([0-9a-f]{6})$/i);let light=false;
  if(m){const n=parseInt(m[1],16);const l=(0.2126*((n>>16)&255)+0.7152*((n>>8)&255)+0.0722*(n&255))/255;light=l>0.6;}
  if(light)root.dataset.theme='light';else if(root.dataset.theme==='light')delete root.dataset.theme;};
 sync();new MutationObserver(sync).observe(root,{attributes:true,attributeFilter:['style','class']});
})();
