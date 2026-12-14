/* SPDX-License-Identifier: GPL-3.0-or-later
   Alt+T 文字 / 校准 tabs: denser layout only. Layout picked by the owner (top common rows + in-panel sub-tabs). Off switch: localStorage
   'megulit-altt-layout'='off' or ?alttUi=0 (old layout). No control is created, removed or renamed
   (except the sub-tab chips this file adds, marked data-ac-added): nodes may be moved, never rebuilt, so every id,
   name, binding and event stays. Scoped to .megulit-ac, so the 内嵌 / 画面与排版 tab and the shared panel CSS are untouched. */
(function installAlttCompact(){
 'use strict';
 if(window.__megulitAlttCompact)return;window.__megulitAlttCompact=true;
 const pick=()=>{try{const q=new URLSearchParams(location.search).get('alttUi');const v=q!==null?q:localStorage.getItem('megulit-altt-layout');return v==='0'||v==='off'?'':'b';}catch{return 'b';}};
 const V=pick();if(!V)return;
 const T='.megulit-ac:not(#q1):not(#q2):not(#q3) [data-menu-category=text]',C='.megulit-ac:not(#q1):not(#q2):not(#q3) [data-menu-category=calibrate]';
 const SLIDER='label:has(>output.megulit-slider-value,>[data-gal-line-spacing-value])';
 const style=document.createElement('style');style.textContent=`
 .megulit-ac:not(#q1):not(#q2):not(#q3) :is(${T},${C}) [hidden]{display:none!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-menu-content{container-type:inline-size;padding-top:6px}
 /* label | slider | value on one line */
 .megulit-ac:not(#q1):not(#q2):not(#q3) ${SLIDER}{display:grid!important;grid-template-columns:clamp(6.8em,24cqw,10em) minmax(0,1fr) 3.2em;align-items:center;column-gap:12px;margin-top:4px!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) ${SLIDER}>input[type=range]{order:2;margin:0!important;width:100%;min-width:0}
 .megulit-ac:not(#q1):not(#q2):not(#q3) ${SLIDER}>:is(output,[data-gal-line-spacing-value]){order:3;position:static!important;float:none!important;margin:0!important;text-align:right}
 .megulit-ac:not(#q1):not(#q2):not(#q3) label:has(>[data-gal-line-spacing-value]){grid-template-columns:clamp(6.8em,24cqw,10em) minmax(0,1fr) max-content}
 .megulit-ac:not(#q1):not(#q2):not(#q3) :is(${T},${C}) label:has(>select){display:grid!important;grid-template-columns:clamp(6.8em,24cqw,10em) minmax(0,1fr);align-items:center;column-gap:12px;margin-top:6px!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) :is(${T},${C}) label>select{margin:0!important;min-width:0;padding:6px 10px!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) :is(${T},${C}) label{margin-top:6px!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) :is(${T},${C}) label:has(>input[type=checkbox]){margin-top:4px!important}
 /* 文字: common switches */
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-text-general .megulit-cn-grid{display:flex!important;flex-wrap:wrap;gap:4px 24px!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-text-general .megulit-cn-grid>label{margin:0!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-ac-pair{display:grid;grid-template-columns:minmax(0,1fr);column-gap:24px}
 @container (min-width:600px){.megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-ac-pair{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-ac-pair.megulit-ac-switch-slider{grid-template-columns:max-content minmax(0,1fr)}}
 .megulit-ac:not(#q1):not(#q2):not(#q3):not(#q4) .megulit-ac-group>label:has(>input[type=checkbox])+*,.megulit-ac:not(#q1):not(#q2):not(#q3):not(#q4) .megulit-ac-group>label:has(>select)+label{margin-top:12px!important;padding-top:10px!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3):not(#q4) .megulit-ac-pane label:has(>input[type=checkbox]){margin-top:14px!important;margin-bottom:6px!important;padding-top:10px!important;padding-bottom:6px!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-ac-mode{padding:10px 0}
 .megulit-ac:not(#q1):not(#q2):not(#q3):not(#q4) .megulit-ac-mode>*+*{margin-top:10px!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-ac-group{padding:10px 0;border-top:1px solid color-mix(in srgb,var(--theme-text,#eee) 9%,transparent)}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-text-general>.megulit-ac-group:first-of-type{border-top:0;padding-top:6px}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-ac-group>:is(label,.megulit-ac-pair,.megulit-cn-grid){margin-top:0!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-ac-group>*+*{margin-top:10px!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-ac-group>small{margin-top:8px!important;line-height:1.6!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-text-general>.megulit-ac-group .megulit-cn-grid{gap:6px 22px!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) details>summary{min-height:0!important;padding:7px 12px!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) details{margin-top:8px!important;padding-top:0!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) details[open]>:is(div.megulit-cn-grid,.megulit-ruby-position){margin-top:0}
 .megulit-ac:not(#q1):not(#q2):not(#q3) details .megulit-cn-grid{gap:0 20px!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) details .megulit-cn-grid>label{margin-top:6px!important}
 @container (min-width:600px){.megulit-ac:not(#q1):not(#q2):not(#q3) [data-text-spacing]>.megulit-cn-grid{grid-template-columns:1fr 1fr 1fr!important}}
 /* 校准 */
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-game-style-sync{display:flex!important;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 12px!important;margin:0!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-game-style-sync>label{flex:1 1 100%;margin:0!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-game-style-sync>button{margin:0!important;padding:6px 12px!important;min-height:0!important;height:32px}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-game-style-sync>small{flex:1 1 100%;margin:0!important;order:5}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-game-style-sync>label{order:0}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-game-style-sync>small:empty{display:none}
 .megulit-ac:not(#q1):not(#q2):not(#q3) [data-calibration-position] .megulit-cn-grid{display:block!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-window-bind-row,.megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-window-bind-list{display:flex!important;flex-wrap:wrap;align-items:center;gap:8px;margin-top:8px!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-window-bind-list>label{flex:1 1 15em;margin:0!important}
 @container (max-width:560px){.megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-window-bind-list>label{flex-basis:100%}.megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-import-row{grid-template-columns:minmax(0,1fr) auto}}
 .megulit-ac:not(#q1):not(#q2):not(#q3) :is(.megulit-window-bind-row,.megulit-window-bind-list)>button{margin:0!important;padding:6px 12px!important;min-height:0!important;height:32px}
 .megulit-ac:not(#q1):not(#q2):not(#q3) [data-calibration-window-bind]{margin-top:4px}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-import-row{display:grid!important;grid-template-columns:9em minmax(0,1fr) auto;align-items:center;gap:10px;margin-top:6px!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-import-row>span{grid-column:auto!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-import-row>:is(select,button){margin:0!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-import-row>button{padding:5px 12px!important;height:32px}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-calibration-imports{margin-top:6px}
 /* reusable in-panel second-level tabs (.mg-subtabs): one segmented control. A single trough holds every tab in equal cells (4 a row in a narrow panel, one row when wide); the selected cell is filled. It must not look like the action buttons below it. */
 /* a pane under the segmented control already says which tab it is: its own fold header is not shown */
 details.megulit-ac-pane:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7)>summary{display:none!important}
 /* colour rows take one line: name on the left, a small swatch + hex on the right (with a small copy button) */
 .megulit-cn-dialog:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7) label:has(>.megulit-color-field){display:flex!important;flex-direction:row!important;align-items:center;justify-content:space-between;gap:10px;min-height:32px}
 .megulit-cn-dialog:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7) .megulit-color-field{display:inline-flex!important;align-items:center;gap:6px;width:auto!important;flex:none;margin:0!important}
 .megulit-cn-dialog:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7) .megulit-color-field>.megulit-color-swatch{width:24px!important;height:24px!important;min-width:0!important;min-height:0!important;padding:0!important;border-radius:6px!important}
 .megulit-cn-dialog:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7) .megulit-color-field>.megulit-color-text{width:84px!important;height:28px!important;padding:0 8px!important;font-size:12px!important;font-family:ui-monospace,Consolas,monospace}
 .megulit-cn-dialog:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7) .megulit-color-field>.megulit-color-copy{height:28px!important;min-height:0!important;padding:0 10px!important;font-size:12px!important}
 /* furigana per-row tweaks: one line each — name, row chips, slider, value — like every other slider row */
 .megulit-cn-dialog:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7) .megulit-ruby-rows{display:grid!important;grid-template-columns:64px minmax(0,1fr) 44px!important;align-items:center;column-gap:10px;row-gap:6px}
 .megulit-cn-dialog:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7) .megulit-ruby-rows>.megulit-ruby-rows-title{grid-row:1!important;grid-column:1!important;white-space:nowrap}
 .megulit-cn-dialog:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7) .megulit-ruby-rows>.megulit-ruby-rows-chips{grid-row:1!important;grid-column:2/-1!important}
 .megulit-cn-dialog:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7) .megulit-ruby-rows>.megulit-ruby-axis{grid-column:1!important;padding-left:12px;color:var(--theme-textSecondary,#aaa);white-space:nowrap}
 .megulit-cn-dialog:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7) .megulit-ruby-rows>.megulit-ruby-axis[data-a=y],.megulit-cn-dialog:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7) .megulit-ruby-rows>.megulit-ruby-rows-slider:not([data-axis-x]),.megulit-cn-dialog:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7) .megulit-ruby-rows>.megulit-ruby-rows-value:not([data-axis-x]){grid-row:2!important}
 .megulit-cn-dialog:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7) .megulit-ruby-rows>.megulit-ruby-axis[data-a=x],.megulit-cn-dialog:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7) .megulit-ruby-rows>.megulit-ruby-rows-slider[data-axis-x],.megulit-cn-dialog:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7) .megulit-ruby-rows>.megulit-ruby-rows-value[data-axis-x]{grid-row:3!important}
 .megulit-cn-dialog:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7) .megulit-ruby-rows>.megulit-ruby-rows-slider{grid-column:2!important;width:100%!important;margin:0!important}
 .megulit-cn-dialog:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7) .megulit-ruby-rows>.megulit-ruby-rows-value{grid-column:3!important;text-align:right}
 /* 2026-11-21 (user: 同类的不能左右双列吗): paired settings inside a tab page sit side by side; each cell stacks name+value over its slider */
 .megulit-cn-dialog:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7) .megulit-ac-pane .megulit-cn-grid:not(.megulit-type-sizes):not(:has(.megulit-color-field)){display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;column-gap:18px!important;row-gap:10px!important}
 .megulit-cn-dialog:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7) .megulit-ac-pane .megulit-cn-grid:not(.megulit-type-sizes):not(:has(.megulit-color-field))>label:has(input[type=range]){display:grid!important;grid-template-columns:minmax(0,1fr) auto!important;align-items:center;row-gap:4px;column-gap:6px;min-width:0}
 .megulit-cn-dialog:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7) .megulit-ac-pane .megulit-cn-grid:not(.megulit-type-sizes):not(:has(.megulit-color-field))>label:has(input[type=range])>input[type=range]{grid-row:2!important;grid-column:1/-1!important;width:100%!important;margin:0!important}
 .megulit-cn-dialog:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5):not(#q6):not(#q7) .megulit-ac-pane .megulit-cn-grid:not(.megulit-type-sizes):not(:has(.megulit-color-field))>label:has(input[type=range])>:not(input[type=range]){grid-row:1!important;grid-column:2!important}
 .mg-subtabs:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5){display:grid;grid-template-columns:repeat(var(--mg-seg-cols,4),minmax(0,1fr));gap:2px;margin:8px 0 10px;padding:3px;border:0;border-radius:10px;background:color-mix(in srgb,var(--theme-text,#e8e9ec) 7%,transparent);overflow:visible}
 .mg-subtabs:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5)>button{min-width:0;margin:0!important;padding:7px 4px!important;border:1px solid transparent!important;border-radius:7px!important;background:transparent!important;box-shadow:none!important;color:var(--theme-textSecondary,#aaa)!important;cursor:pointer;font-size:13px;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center}
 .mg-subtabs:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5)>button:hover{color:var(--theme-text,#e8e9ec)!important;background:color-mix(in srgb,var(--theme-text,#e8e9ec) 6%,transparent)!important}
 .mg-subtabs:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5)>button[aria-selected=true]{color:var(--theme-text,#f2f3f5)!important;background:color-mix(in srgb,var(--menu-accent,#e0495a) 22%,transparent)!important;border-color:color-mix(in srgb,var(--menu-accent,#e0495a) 55%,transparent)!important;font-weight:700}
 .mg-subtabs:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5)>button:focus-visible{outline:2px solid var(--menu-accent,#e0495a);outline-offset:1px}
 @media (pointer:coarse){.mg-subtabs:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5)>button{padding:11px 4px!important}}
 /* action buttons on the calibration page: an even two-column grid instead of ragged rows; toggles, hints and selects keep the full width */
 .megulit-game-style-sync:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5){display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px 8px;align-items:center}
 .megulit-game-style-sync:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5)>:not(button){grid-column:1/-1}
 .megulit-game-style-sync:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5)>button,.megulit-window-bind-row:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5)>button{width:100%;min-width:0;margin:0!important;justify-content:center;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 /* one obvious action: 校准当前句 is the main button (full width, filled); the partial ones sit under it as quiet small buttons */
 .megulit-game-style-sync:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5)>[data-game-style-sync]{grid-column:1/-1;height:38px!important;font-weight:700;color:var(--megulit-picture-on-accent,#fff)!important;background:color-mix(in srgb,var(--menu-accent,#e0495a) 80%,transparent)!important;border-color:transparent!important}
 .megulit-game-style-sync:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5)>[data-game-style-sync]:hover:not(:disabled){background:var(--menu-accent,#e0495a)!important}
 .megulit-game-style-sync:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5)>[data-calibrate-text],.megulit-game-style-sync:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5)>[data-gal-position-sync],.megulit-game-style-sync:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5)>[data-calibrate-stream]{height:28px!important;font-size:12px!important;font-weight:400!important;color:var(--theme-textSecondary,#aaa)!important;background:transparent!important;border-color:var(--menu-border,#34343a)!important}
 .megulit-window-bind-row:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5){display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px!important}
 .megulit-window-bind-row:not(#q1):not(#q2):not(#q3):not(#q4):not(#q5)>:not(button){grid-column:1/-1}
 .megulit-ac:not(#q1):not(#q2):not(#q3) output.megulit-slider-value{color:var(--theme-text,#f1f1f4)!important;background:color-mix(in srgb,var(--menu-accent,#e0495a) 30%,transparent)!important;border-radius:6px;padding:1px 6px;font-weight:600}
 .megulit-ac:not(#q1):not(#q2):not(#q3) [data-menu-category=text] details.megulit-ac-pane .megulit-cn-grid{display:block!important}
 @container (min-width:600px){.megulit-ac:not(#q1):not(#q2):not(#q3) [data-menu-category=text] details[data-text-colours] .megulit-cn-grid{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;gap:0 24px!important}.megulit-ac:not(#q1):not(#q2):not(#q3) [data-menu-category=text] details[data-text-colours] .megulit-cn-grid>label:has(>output){grid-column:1/-1}}
 .megulit-ac:not(#q1):not(#q2):not(#q3) [data-menu-category=text] details.megulit-ac-pane small{display:block;margin:6px 0 0!important}
 .megulit-ac-bindbar{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:4px 0 2px;margin-bottom:-6px}
 .megulit-ac-bindbar>small{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px!important;color:var(--theme-text,#e8e9ec)!important}
 .megulit-ac-bindbar>small::before{content:'';display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:8px;background:#d9a441;vertical-align:1px}
 .megulit-ac-bindbar[data-bound=true]>small::before{background:#45c47f}
 .megulit-ac-bindbar>button{flex:none;padding:4px 10px!important;border:0!important;background:transparent!important;color:var(--megulit-picture-accent,color-mix(in srgb,var(--menu-accent,#e0495a) 55%,#fff))!important;cursor:pointer;font-size:12.5px;border-radius:6px!important}
 .megulit-ac-bindbar>button:hover{background:color-mix(in srgb,var(--menu-accent,#e0495a) 14%,transparent)!important}
 .megulit-ac-bindbar>button.megulit-ac-bind-cta{color:var(--megulit-picture-on-accent,#fff)!important;background:color-mix(in srgb,var(--menu-accent,#e0495a) 80%,transparent)!important;border-radius:6px!important;font-weight:700}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-ac-off{display:none!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) details.megulit-ac-pane{border:0!important;background:transparent!important;margin-top:0!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) details.megulit-ac-pane>summary{display:none!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) details.megulit-ac-static>summary{pointer-events:none;cursor:default}
 .megulit-ac:not(#q1):not(#q2):not(#q3) details.megulit-ac-static>summary::after,.megulit-ac:not(#q1):not(#q2):not(#q3) details.megulit-ac-static>summary::marker{display:none!important;content:none!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-ac-cols .megulit-cn-grid{grid-template-columns:minmax(0,1fr)!important}
 .megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-ac-cols{display:grid;grid-template-columns:minmax(0,1fr);gap:0 28px}
 @container (min-width:640px){.megulit-ac:not(#q1):not(#q2):not(#q3) .megulit-ac-cols{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
 @media (pointer:coarse){.megulit-ac:not(#q1):not(#q2):not(#q3) .mg-subtabs>button{padding:11px 4px!important}}
 `;(document.head||document.documentElement).appendChild(style);
 const strip=s=>(s||'').replace(/\s*(设置|設定|settings?)$/i,'').trim();
 const mk=(tag,cls,attrs)=>{const e=document.createElement(tag);if(cls)e.className=cls;for(const k in attrs||{})e.setAttribute(k,attrs[k]);return e;};
 const wrapPair=(a,b,cls)=>{if(!a||!b||a.parentElement!==b.parentElement||a.parentElement.classList.contains('megulit-ac-pair'))return;const w=mk('div','megulit-ac-pair '+(cls||''));a.before(w);w.append(a,b);};
 const byName=(root,n)=>root.querySelector('[name='+n+']')?.closest('label');
 /* sub-tab bar: items = [{label, nodes:[...], get label()}]; idempotent, re-run on every mutation */
 /* short names for the segmented control (the full name stays as the tooltip) */
 const SHORT={'沉浸与等待图标':'沉浸模式','显示方式':'显示','行距与间距':'间距','游戏字体':'字体','菜单与界面':'菜单','校准与位置':'校准','导入与历史':'沿用设置'};
 function chips(host,before,id,items,state){
  let bar=host.querySelector(':scope>.mg-subtabs[data-ac-id='+id+']');
  if(!bar){bar=mk('div','mg-subtabs',{role:'tablist','data-ac-id':id,'data-ac-added':''});before.before(bar);bar.style.setProperty('--mg-seg-cols',String(items.length<=4?items.length:Math.ceil(items.length/2)));
   items.forEach((it,i)=>{const b=mk('button','',{type:'button',role:'tab','data-ac-added':''});/* a name that does not change with the language: the 新手引导 lights a sub-tab by it (onboarding-steps.js) */if(it.key)b.dataset.acKey=it.key;b.onclick=()=>{state.i=i;paint();save();};bar.append(b);});
   const sk='megulit-altt-subtab-'+id,save=()=>{try{localStorage.setItem(sk,String(state.i));}catch{}};
   try{const v=Number(localStorage.getItem(sk));if(Number.isInteger(v)&&v>=0&&v<items.length)state.i=v;}catch{}
   /* one row that scrolls sideways: the wheel scrolls it, a fade marks the side with more tabs */
   const edge=()=>{const m=bar.scrollWidth-bar.clientWidth;bar.toggleAttribute('data-more-left',m>1&&bar.scrollLeft>1);bar.toggleAttribute('data-more-right',m>1&&bar.scrollLeft<m-1);};
   bar.addEventListener('scroll',edge,{passive:true});new ResizeObserver(edge).observe(bar);
   bar.addEventListener('wheel',e=>{if(bar.scrollWidth<=bar.clientWidth+1||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;bar.scrollLeft+=e.deltaY;e.preventDefault();},{passive:false});
   bar.__edge=edge;
   bar.addEventListener('keydown',e=>{const k=e.key;if(!['ArrowRight','ArrowLeft','Home','End'].includes(k))return;const n=k==='Home'?0:k==='End'?items.length-1:(state.i+(k==='ArrowRight'?1:items.length-1))%items.length;state.i=n;paint();save();bar.children[n].focus();bar.children[n].scrollIntoView({block:'nearest',inline:'nearest'});e.preventDefault();});}
  function paint(){[...bar.children].forEach((b,i)=>{
   const full=items[i].label();
   // The locale observer can translate both the label and its tooltip after this paint.
   if(b.__compactLabel!==full){
    b.__compactLabel=full;const label=SHORT[full]||full;b.textContent=label;
    if(label!==full)b.title=full;else b.removeAttribute('title');
   }
   b.setAttribute('aria-selected',String(i===state.i));b.tabIndex=i===state.i?0:-1;
  });
   /* bring a newly chosen tab into view (only when the choice changed: paint runs on every mutation) */
   if(bar.__shownTab!==state.i&&bar.isConnected&&bar.offsetWidth){bar.__shownTab=state.i;const on=bar.children[state.i];if(on&&bar.scrollWidth>bar.clientWidth+1){const l=on.getBoundingClientRect().left-bar.getBoundingClientRect().left+bar.scrollLeft,r=l+on.offsetWidth;if(l<bar.scrollLeft+32||r>bar.scrollLeft+bar.clientWidth-32)bar.scrollLeft=l-(bar.clientWidth-on.offsetWidth)/2;}bar.__edge?.();}
   items.forEach((it,i)=>{for(const n of it.nodes()){n.classList.toggle('megulit-ac-off',i!==state.i);if(n.tagName==='DETAILS'&&it.pane){n.classList.add('megulit-ac-pane');const sm=n.querySelector(':scope>summary');if(sm)sm.style.setProperty('display','none','important');if(i===state.i){n.open=true;for(const d of n.querySelectorAll('details'))if(!d.dataset.acOpened){d.dataset.acOpened='1';d.open=true;}}}}});}
  paint();return bar;}
 window.__megulitSubTabs={mount:chips};
 const st={text:{i:0},cal:{i:0}},bst={open:null,last:null,expanded:false};
 function organize(dialog){
  const text=dialog.querySelector('[data-menu-category=text]'),cal=dialog.querySelector('[data-menu-category=calibrate]');if(!text||!cal)return;
  const general=text.querySelector('.megulit-text-general');if(!general)return;
  /* pairs of short rows share a line when the panel is wide */
  const tw=byName(general,'galTypewriter'),sp=byName(general,'galTypewriterSpeed');
  if(tw&&sp&&!tw.parentElement.classList.contains('megulit-ac-pair')){wrapPair(tw,sp,'megulit-ac-switch-slider');}
 /* top common rows: three loose groups with air and a hairline between them (nodes are moved, never rebuilt) */
  if(!general.querySelector(':scope>.megulit-ac-group')){
   const grp=(first,nodes)=>{const nn=nodes.filter(Boolean);if(!first||!nn.length)return;const g=mk('div','megulit-ac-group');first.before(g);g.append(...nn);};
   const bold=general.querySelector(':scope>.megulit-cn-grid'),pair=tw?.parentElement?.classList.contains('megulit-ac-pair')?tw.parentElement:tw,hintA=pair?.nextElementSibling?.tagName==='SMALL'?pair.nextElementSibling:null;
   const disp=byName(general,'galDisplay'),au=byName(general,'galAutoScale');
   /* rarely used rows leave the top: blur goes to the top of the translation page, the Alt+H note to a display-mode tab */
   const blurL=byName(general,'galTranslationBlur')?.closest('label');
   const hots=[...general.querySelectorAll(':scope>small.megulit-hotkey-hint')];
   if(hots.length){const m=mk('div','megulit-ac-mode');m.append(...hots);general.after(m);}
   grp(bold,[bold]);grp(pair,[pair,hintA,byName(general,'galRubyFade')?.closest('label')]);grp(disp,[disp]);
   /* 2026-12-14 (owner: 「莫名其妙四个按钮一个一行」): the layout switches are one group under 显示内容 */
   const inl=byName(general,'galTranslationInline')?.closest('label');grp(inl,[inl,au&&au.closest('label')||au]);if(inl)inl.parentElement.classList.add('megulit-ac-switches');}
  {const sw=general.querySelector(':scope>.megulit-ac-switches');if(sw)for(const l of general.querySelectorAll(':scope>label:has(>input[type=checkbox])'))sw.append(l);}
  const det=n=>text.querySelector(':scope>details[data-text-'+n+']'),jp=det('japanese'),cn=det('chinese'),en=det('megulit-english')||text.querySelector(':scope>details[data-megulit-english]'),ruby=det('ruby'),pal=det('colours'),spc=det('spacing'),gf=det('game-font'),mt=det('menu-text');
  const modeBox=text.querySelector('.megulit-ac-mode');{const anchor=ruby||pal||gf;if(modeBox&&anchor&&modeBox.nextElementSibling!==anchor)anchor.before(modeBox);}const modeBox2=modeBox,blurLb=byName(text,'galTranslationBlur')?.closest('label');{const tr=dialog.querySelector('[data-menu-category=translate]');if(tr&&blurLb&&tr.firstElementChild!==blurLb)tr.prepend(blurLb);}/* bold switches live in their own language tab, not on top of the page */{const into=(name,box)=>{const l=byName(text,name)?.closest('label');if(!l||!box||box.contains(l))return;const sum=box.querySelector(':scope>summary');const holder=sum?.nextElementSibling&&sum.nextElementSibling.tagName!=='LABEL'?sum.nextElementSibling:box;holder===box&&sum?sum.after(l):holder.prepend(l);};into('galJapaneseBold',jp);into('galChineseBold',cn);const bg=text.querySelector('.megulit-text-general .megulit-cn-grid');if(bg&&!bg.querySelector('input')){const g=bg.closest('.megulit-ac-group');(g||bg).remove();}}
  const groups=[jp,cn,en,modeBox2,ruby,pal,spc,gf,mt].filter(Boolean);
  const calNodes={sync:cal.querySelector(':scope>.megulit-game-style-sync'),pos:cal.querySelector(':scope>[data-calibration-position]'),bind:cal.querySelector('[data-calibration-window-bind]'),imp:cal.querySelector('.megulit-calibration-imports'),hist:cal.querySelector('.megulit-calibration-history')};
  if(V==='b'){
   chips(text,groups[0],'text',groups.map(g=>({pane:true,key:g===jp?'japanese':g===cn?'chinese':g===en?'english':g===modeBox2?'mode':g===ruby?'ruby':g===pal?'colours':g===spc?'spacing':g===gf?'font':'menu',label:()=>g.classList.contains('megulit-ac-mode')?I('显示方式'):strip(g.querySelector('summary')?.textContent),nodes:()=>[g]})),st.text);
      chips(cal,calNodes.sync||cal.firstElementChild,'cal',[
    {key:'sync',label:()=>I('校准与位置'),nodes:()=>[calNodes.sync,calNodes.pos].filter(Boolean)},
    {key:'imports',label:()=>I('导入与历史'),nodes:()=>[calNodes.imp,calNodes.hist].filter(Boolean)}],st.cal);
  }
  if(V==='b'&&calNodes.bind){
   let bar=cal.querySelector(':scope>.megulit-ac-bindbar');
   if(!bar){bar=mk('div','megulit-ac-bindbar',{'data-ac-added':''});const stat=calNodes.bind.querySelector('[data-gal-bound-window]'),btn=mk('button','',{type:'button','data-ac-added':'','aria-expanded':'false'});if(stat)bar.append(stat);bar.append(btn);
    btn.onclick=()=>{bst.open=!bst.expanded;run();};cal.prepend(bar);}
   if(bar.nextElementSibling!==calNodes.bind)bar.after(calNodes.bind);
   const bound=!!window.__megulitChinese?.galBoundTitle;if(bst.last!==bound){bst.open=null;bst.last=bound;}
   bst.expanded=bst.open===null?false:bst.open;bar.dataset.bound=String(bound);calNodes.bind.classList.toggle('megulit-ac-off',!bst.expanded);
   const btn=bar.querySelector('button'),t=I(bst.expanded?'收起':bound?'换一个窗口':'绑定游戏窗口');btn.classList.toggle('megulit-ac-bind-cta',!bound&&!bst.expanded);if(btn.textContent!==t)btn.textContent=t;btn.setAttribute('aria-expanded',String(bst.expanded));}
  for(const s of dialog.querySelectorAll('[data-menu-category=text] small,[data-menu-category=calibrate] small'))if(!s.dataset.acT){s.dataset.acT='1';s.addEventListener('mouseover',()=>{if(!s.title&&s.scrollHeight>s.clientHeight+1)s.title=s.textContent.trim();});s.addEventListener('click',()=>s.classList.toggle('megulit-ac-open'));}
 }
 const L={en:{'校准与位置':'Calibrate & position','导入与历史':'Import & history','换一个窗口':'Change window','绑定游戏窗口':'Bind game window','收起':'Hide','显示方式':'Display mode','更多文字设置':'More text settings','绑定与导入':'Binding & import'},ja:{'校准与位置':'調整と位置','导入与历史':'取り込みと履歴','换一个窗口':'ウィンドウを変更','绑定游戏窗口':'ゲーム画面をバインド','收起':'閉じる','显示方式':'表示方法','更多文字设置':'その他の文字設定','绑定与导入':'バインドと取り込み'}};
 const I=k=>(L[document.documentElement.lang.slice(0,2)]||{})[k]||k;
 let queued=0;
 const run=()=>{queued=0;const d=document.querySelector('.megulit-cn-dialog[data-menu-organized]:not([data-leaving])');if(!d)return;d.classList.add('megulit-ac');d.dataset.alttUi=V;try{organize(d);}catch(e){console.error('altt-compact',e);}};
 new MutationObserver(()=>{if(!queued)queued=requestAnimationFrame(run);}).observe(document.documentElement,{subtree:true,childList:true});
 run();
})();

/* 2026-11-21 (owner: Alt+T sliders did not move): a slider value that code writes back within 300 ms of the user's input is
   logged (reader-host.log layoutDiagnostic kind=sliderOverwrite: field, the user's value, the written value, the writer's
   first frames), so a slider held by a sync loop names that loop. */
(function sliderOverwriteWatch(){
 'use strict';
 if(window.__megulitSliderWatch)return;window.__megulitSliderWatch=true;
 const recent=new WeakMap(),desc=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
 const report=m=>{try{window.__megulitTranslateRequest(JSON.stringify(Object.assign({type:'layoutDiagnostic',kind:'sliderOverwrite'},m)));}catch{}};
 document.addEventListener('input',e=>{const t=e.target;if(!(t instanceof HTMLInputElement)||t.type!=='range'||!t.closest('.megulit-cn-dialog'))return;
  recent.set(t,{v:desc.get.call(t),at:performance.now()});
  if(t.__megulitWatched)return;t.__megulitWatched=true;
  Object.defineProperty(t,'value',{configurable:true,get(){return desc.get.call(this);},set(v){const r=recent.get(this);
   if(r&&performance.now()-r.at<300&&String(v)!==String(r.v)){const by=(new Error().stack||'').split('\n').slice(2,5).map(s=>s.trim().replace(/^at /,'')).join(' < ').slice(0,190);report({field:this.name||'',user:String(r.v),wrote:String(v),by});}
   desc.set.call(this,v);}});},true);
})();
