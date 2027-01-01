/* SPDX-License-Identifier: GPL-3.0-or-later
   Alt+T groups existing controls without changing their names, bindings or values.
   The original layout remains available via megulit-altt-layout=off or ?alttUi=0. */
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
 const mk=(tag,cls,attrs)=>{const e=document.createElement(tag);if(cls)e.className=cls;for(const k in attrs||{})e.setAttribute(k,attrs[k]);return e;};
 const byName=(root,n)=>root.querySelector('[name='+n+']')?.closest('label');
 /* sub-tab bar: items = [{key, label(), nodes(), folds?(), pane, own}]; idempotent, re-run on every mutation.
    The chosen tab is kept by its key; a bar whose tabs have keys ignores an index stored before 2026-12-15 (the 文字 tabs were reordered).
    A bar whose set of tabs changed is built again. folds() are details shown with the tab as ordinary folds (their summary stays). */
 /* short names for the segmented control (the full name stays as the tooltip) */
 const SHORT={'沉浸与等待图标':'沉浸模式','显示方式':'显示','行距与间距':'间距','游戏字体':'字体','菜单与界面':'菜单','校准与位置':'校准','导入与历史':'沿用设置','Choices & menus':'Choices / UI','Colours':'Colour'};
 function chips(host,before,id,items,state){
  const sig=items.map((it,i)=>it.key||i).join(',');
  let bar=host.querySelector(':scope>.mg-subtabs[data-ac-id='+id+']');
  if(bar&&bar.dataset.acSig!==sig){bar.__resize?.disconnect();bar.remove();bar=null;}
  const sk='megulit-altt-subtab-'+id,save=()=>{try{localStorage.setItem(sk,items[state.i]?.key||String(state.i));}catch{}};
  if(!bar){if(!before)return null;bar=mk('div','mg-subtabs',{role:'tablist','data-ac-id':id,'data-ac-added':'','data-ac-sig':sig});before.before(bar);bar.style.setProperty('--mg-seg-cols',String(items.length<=4?items.length:Math.ceil(items.length/2)));
   items.forEach((it,i)=>{const b=mk('button','',{type:'button',role:'tab','data-ac-added':''});/* a name that does not change with the language: the 新手引导 lights a sub-tab by it (onboarding-steps.js) */if(it.key)b.dataset.acKey=it.key;if(it.own)b.dataset.noI18n='';b.onclick=()=>{state.i=i;paint();save();};bar.append(b);});
   try{const v=localStorage.getItem(sk),k=items.findIndex(it=>it.key&&it.key===v),n=Number(v);if(k>=0)state.i=k;else if(!items.some(it=>it.key)&&v!==null&&Number.isInteger(n)&&n>=0&&n<items.length)state.i=n;}catch{}
   /* one row that scrolls sideways: the wheel scrolls it, a fade marks the side with more tabs */
   const edge=()=>{
    // Layout reads in the hidden form make Chromium retain it in console diagnostics.
    // ResizeObserver runs again once the menu surface is ready.
    if(!bar.isConnected||bar.closest('[data-surface-pending]')||!bar.offsetWidth)return;
    if(bar.__shownTab!==state.i){
     bar.__shownTab=state.i;
     const on=bar.children[state.i];
     if(on&&bar.scrollWidth>bar.clientWidth+1){
      const l=on.getBoundingClientRect().left-bar.getBoundingClientRect().left+bar.scrollLeft,r=l+on.offsetWidth;
      if(l<bar.scrollLeft+32||r>bar.scrollLeft+bar.clientWidth-32)bar.scrollLeft=l-(bar.clientWidth-on.offsetWidth)/2;
     }
    }
    const m=bar.scrollWidth-bar.clientWidth;bar.toggleAttribute('data-more-left',m>1&&bar.scrollLeft>1);bar.toggleAttribute('data-more-right',m>1&&bar.scrollLeft<m-1);
   };
   bar.addEventListener('scroll',edge,{passive:true});bar.__resize=new ResizeObserver(edge);bar.__resize.observe(bar);
   bar.addEventListener('wheel',e=>{if(bar.scrollWidth<=bar.clientWidth+1||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;bar.scrollLeft+=e.deltaY;e.preventDefault();},{passive:false});
   bar.__edge=edge;
   bar.addEventListener('keydown',e=>{const k=e.key;if(!['ArrowRight','ArrowLeft','Home','End'].includes(k))return;const n=k==='Home'?0:k==='End'?items.length-1:(state.i+(k==='ArrowRight'?1:items.length-1))%items.length;state.i=n;paint();save();bar.children[n].focus();bar.children[n].scrollIntoView({block:'nearest',inline:'nearest'});e.preventDefault();});}
  if(state.i>=items.length)state.i=0;
  function paint(){[...bar.children].forEach((b,i)=>{
   const full=items[i].label();
   /* the locale observer can translate both the label and its tooltip after this paint */
   if(b.__compactLabel!==full){
    bar.__shownTab=null;b.__compactLabel=full;const label=SHORT[full]||full;b.textContent=label;
    b.title=label!==full?full:'';/* tip.js keeps the title elsewhere: only an empty one clears it */
   }
   b.setAttribute('aria-selected',String(i===state.i));b.tabIndex=i===state.i?0:-1;
  });
   /* bring a newly chosen tab into view (only when the choice changed: paint runs on every mutation) */
   if(bar.__shownTab!==state.i)bar.__edge?.();
   items.forEach((it,i)=>{for(const n of it.nodes()){n.classList.toggle('megulit-ac-off',i!==state.i);if(n.tagName==='DETAILS'&&it.pane){n.classList.add('megulit-ac-pane');const sm=n.querySelector(':scope>summary');if(sm)sm.style.setProperty('display','none','important');if(i===state.i){n.open=true;for(const d of n.querySelectorAll('details:not([data-ac-closed]):not(.megulit-look-more)'))if(!d.dataset.acOpened){d.dataset.acOpened='1';d.open=true;}}}}
    for(const n of it.folds?.()||[]){n.classList.toggle('megulit-ac-off',i!==state.i);if(!n.classList.contains('megulit-ac-fold'))n.classList.add('megulit-ac-fold');}});}
  paint();return bar;}
 window.__megulitSubTabs={mount:chips};
 const st={text:{i:0},cal:{i:0},appearance:{i:0}},bst={open:null,last:null,expanded:false};
 /* ---------- 2026-12-15 Alt+T 重做 (owner: 真的给我去好好重做 现在用起来真是有点难懂的): what a page manages, how it is grouped and
    what is used most has to be clear at a glance. Nodes are moved into place, never rebuilt; every helper below only writes when a node
    is not where it belongs yet, so a run on every mutation settles. */
 /* put nodes, in this order, as children of parent ending right before ref (null: at the end) */
 const seq=(parent,nodes,ref=null)=>{const list=[...new Set(nodes.filter(Boolean))];for(let i=list.length-1;i>=0;i--){const n=list[i];if(n.parentElement!==parent||n.nextElementSibling!==ref)parent.insertBefore(n,ref);ref=n;}};
 /* a wrapper of ours, found again by its key */
 const box=(parent,key,cls,tag='div')=>parent.querySelector(':scope>[data-ac-box="'+key+'"]')||mk(tag,cls,{'data-ac-box':key,'data-ac-added':''});
 /* a text node of ours (group title, page lead, switch note) in the current language */
 const say=(n,key)=>{const t=I(key);if(n.textContent!==t)n.textContent=t;return n;};
 const title=(parent,key)=>say(own(box(parent,'t:'+key,'mg-group-title','h4'),'data-no-i18n'),key);
 const own=(n,flag)=>{if(n&&!n.hasAttribute(flag))n.setAttribute(flag,'');return n;};
 const hide=(n,v)=>{if(n&&n.hidden!==v)n.hidden=v;};
 const lead=(page,key,existing)=>{const p=existing||own(box(page,'lead','mg-page-lead','p'),'data-no-i18n');if(!p.classList.contains('mg-page-lead'))p.classList.add('mg-page-lead');return key?say(p,key):p;};
 /* the short line under a switch's name: what it does, in plain words */
 const note=(label,key)=>{if(!label)return;const n=box(label,'note','mg-sub','small');own(n,'data-no-i18n');say(n,key);if(n.parentElement!==label||n.nextElementSibling)label.append(n);};
 const NOTE={galTranslationInline:'译文接在原文同一行后面',galJapaneseOneLine:'放不下就缩小，不换行',galAutoScale:'随游戏窗口大小变化',
  galTranslationAutoShrink:'译文过长时缩小字号',galTranslationAutoPlace:'挪到原文上方或旁边',galTypewriter:'在下方调节速度',galTranslationBlur:'鼠标移上去即可查看',galChoiceTextToGame:'关掉后，点字查词，点旁边空白才是选'};
 /* Keep each slider in its own section, including rows added after the tabs mount. */
 const MAIN_LAYERS=['translationOpacity','japaneseOpacity','rubyOpacity','nameOpacity'];
 const MORE_LAYERS=['choiceJpOpacity','choiceRubyOpacity','choiceCnOpacity','menuJpOpacity','menuRubyOpacity','menuCnOpacity'];
 function organizeLayers(dialog,follow,speed){
  const rows=new Map([...dialog.querySelectorAll('label[data-layer-key]')].map(n=>[n.dataset.layerKey,n]));
  seq(follow,[speed,byName(dialog,'galRubyFade'),rows.get('translationBlurRadius')]);
  const misc=dialog.querySelector('[data-menu-category=misc]');
  if(!misc||!rows.size)return;
  const main=MAIN_LAYERS.map(key=>rows.get(key)).filter(Boolean),more=MORE_LAYERS.map(key=>rows.get(key)).filter(Boolean);
  if(!main.length&&!more.length)return;
  const effects=box(misc,'effects','megulit-ac-effects');
  if(!effects.parentElement)misc.insertBefore(effects,misc.querySelector(':scope>.mg-cap-set'));
  const hint=say(own(box(effects,'hint','mg-sub','small'),'data-no-i18n'),'1 是完全不透明，0 是完全看不见');
  let fold=null;
  if(more.length){
   fold=box(effects,'opacity-more','megulit-ac-fold','details');
   own(fold,'data-ac-closed');
   const sm=say(own(box(fold,'sum','','summary'),'data-no-i18n'),'选项与菜单');
   seq(fold,[sm,...more]);
  }
  seq(effects,[title(effects,'文字透明度'),hint,...main,fold]);
 }
 function organizeAppearance(misc){
  const look=misc.querySelector(':scope>.megulit-look'),cap=misc.querySelector(':scope>.mg-cap-set');
  if(!look)return;
  const effects=misc.querySelector(':scope>[data-ac-box=effects]');
  /* background.js keeps the preview iframe in the first section. Its header can host
     the tabs without moving the frame or rebuilding the capsule settings. */
  const tabs=[{key:'panels',label:()=>I('面板背景'),own:true,nodes:()=>[...look.children].filter(n=>!n.matches('[data-ac-id=appearance]'))}];
  if(effects)tabs.push({key:'effects',label:()=>I('文字效果'),own:true,nodes:()=>[effects]});
  if(cap)tabs.push({key:'capsule',label:()=>I('顶部胶囊'),own:true,nodes:()=>[cap]});
  if(tabs.length>1)chips(look,look.querySelector('.megulit-look-head'),'appearance',tabs,st.appearance);
 }
 function organizeText(dialog,text){
  const general=text.querySelector('.megulit-text-general');if(!general)return;
  const L1=n=>byName(dialog,n);
  /* 1 显示内容; 2 the layout switches, two to a row (owner: 这四个开关一行两个不行吗); 3 reveal timing and translation blur */
  const disp=L1('galDisplay'),speed=L1('galTypewriterSpeed');
  const names=['galTranslationInline','galJapaneseOneLine','galTranslationAutoShrink','galTranslationAutoPlace','galAutoScale','galTypewriter','galTranslationBlur'],sws=names.map(L1);
  let twHint=general.querySelector('small[data-ac-tw-hint]');if(!twHint&&speed?.nextElementSibling?.tagName==='SMALL'){twHint=speed.nextElementSibling;twHint.dataset.acTwHint='';}
  const gDisp=box(general,'display','megulit-ac-group'),gSw=box(general,'switches','megulit-ac-group megulit-ac-switches'),gFol=box(general,'follow','megulit-ac-group megulit-ac-switch-slider');
  seq(gDisp,[disp,L1('galTranslationPlace')]);seq(gSw,[...sws,...general.querySelectorAll(':scope>label:has(>input[type=checkbox])')]);organizeLayers(dialog,gFol,speed);
  names.forEach((n,i)=>note(sws[i],NOTE[n]));
  seq(general,[gDisp,gSw,gFol,twHint],general.querySelector(':scope>details')||null);
  /* Alt+H turns 内嵌 off and on: its note goes to the 内嵌 page, under 隐藏原文 */
  const hide1=dialog.querySelector('.megulit-mask-card.megulit-mask-hide');if(hide1)for(const s of general.querySelectorAll(':scope>small.megulit-hotkey-hint'))hide1.append(s);
  const det=n=>text.querySelector(':scope>details[data-text-'+n+']'),jp=det('japanese'),cn=det('chinese'),en=text.querySelector(':scope>details[data-megulit-english]'),ruby=det('ruby'),pal=det('colours'),spc=det('spacing'),gf=det('game-font'),mt=det('menu-text');
  /* bold switches live in their own language tab, not on top of the page */
  {const into=(name,pane)=>{const l=byName(text,name);if(!l||!pane||pane.contains(l))return;const sum=pane.querySelector(':scope>summary');const holder=sum?.nextElementSibling&&sum.nextElementSibling.tagName!=='LABEL'?sum.nextElementSibling:pane;holder===pane&&sum?sum.after(l):holder.prepend(l);};into('galJapaneseBold',jp);into('galChineseBold',cn);const bg=general.querySelector(':scope>.megulit-cn-grid');if(bg&&!bg.querySelector('input'))bg.remove();}
  /* in a language tab: font, size and spacing first, then its two switches side by side, then the outline's colour and width */
  const pair=(pane,key,a,b)=>{const x=pane&&byName(pane,a),y=pane&&byName(pane,b);if(!x||!y)return;const sw=box(y.parentElement.dataset.acBox?y.parentElement.parentElement:y.parentElement,key,'mg-switches');if(!sw.parentElement)y.before(sw);seq(sw,[x,y]);};
  pair(jp,'jp-sw','galJapaneseBold','galJapaneseOutline');pair(cn,'cn-sw','galChineseBold','galChineseOutline');pair(en,'en-sw','galEnglishBold','galEnglishOutline');
  if(ruby){const furi=byName(ruby,'galFurigana'),font=byName(ruby,'galRubyFont');if(furi&&font&&furi.parentElement===font.parentElement&&font.compareDocumentPosition(furi)&Node.DOCUMENT_POSITION_FOLLOWING)font.before(furi);}
  /* 选项与菜单: the choice font and colours join the choice and menu looks (they were under 颜色) */
  const cf=pal?.querySelector('[data-megulit-choice-fields]')||mt?.querySelector('[data-megulit-choice-fields]');
  if(mt&&cf){const sm=mt.querySelector(':scope>summary');if(sm&&cf.previousElementSibling!==sm)sm.after(cf);note(byName(cf,'galChoiceTextToGame'),NOTE.galChoiceTextToGame);}
  /* a fold follows the pane of its tab: 游戏字体 under 日文, 英文 under 译文 */
  if(jp&&gf&&jp.nextElementSibling!==gf)jp.after(gf);if(cn&&en&&cn.nextElementSibling!==en)cn.after(en);
  if(V==='b'){
   const T=[{key:'japanese',label:'原文',nodes:[jp],folds:[gf]},{key:'chinese',label:'译文',nodes:[cn],folds:[en]},{key:'ruby',label:'注音',nodes:[ruby]},
    {key:'colours',label:'颜色',nodes:[pal]},{key:'spacing',label:'间距',nodes:[spc]},{key:'menu',label:'选项与菜单',nodes:[mt]}].filter(t=>t.nodes[0]);
   chips(text,T[0]?.nodes[0],'text',T.map(t=>({key:t.key,own:true,pane:true,label:()=>I(t.label),nodes:()=>t.nodes,folds:()=>(t.folds||[]).filter(Boolean)})),st.text);
  }
 }
 function organizeCal(dialog,cal){
  const calNodes={sync:cal.querySelector(':scope>.megulit-game-style-sync'),pos:cal.querySelector(':scope>[data-calibration-position]'),bind:cal.querySelector('[data-calibration-window-bind]'),imp:cal.querySelector('.megulit-calibration-imports'),hist:cal.querySelector('.megulit-calibration-history')};
  /* titles inside the blocks: 一键校准 (the main button), 只校准一部分 (the small ones), 位置与换行 */
  if(calNodes.sync){const s=calNodes.sync,t1=title(s,'一键校准'),t2=title(s,'只校准一部分'),first=s.querySelector(':scope>[data-calibrate-text]');if(s.firstElementChild!==t1)s.prepend(t1);if(first&&first.previousElementSibling!==t2)first.before(t2);}
  if(calNodes.pos){const t=title(calNodes.pos,'位置与换行');if(calNodes.pos.firstElementChild!==t)calNodes.pos.prepend(t);}
  if(V==='b'){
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
  /* the page says what it is for, above the window bar */
  const p=lead(cal,'先绑定游戏窗口，再校准文字的位置和大小');if(cal.firstElementChild!==p)cal.prepend(p);
 }
 /* 翻译, 内嵌, 学习, 语音, 记录, 外观, 热键, 关于: a lead that says what the page is for, and titled groups */
 function organizePages(dialog){
  const page=k=>dialog.querySelector('.megulit-menu-content [data-menu-category='+k+']');
  const tr=page('translate');
  if(tr){
   const service=box(tr,'service','mg-group'),script=box(tr,'script','mg-group'),display=box(tr,'look','mg-group');
   const toggle=tr.querySelector('.megulit-script-toggle'),bg=byName(tr,'transparent');
   seq(service,[title(service,'翻译服务'),byName(tr,'enabled'),byName(tr,'provider'),tr.querySelector('.megulit-cn-gpt'),tr.querySelector('.megulit-cn-status')]);
   seq(script,[title(script,'汉化脚本'),toggle,tr.querySelector('.megulit-script-hint')]);
   seq(display,[title(display,'显示'),bg]);
   hide(script,!toggle||toggle.hidden);hide(display,!bg);
   const groups=[lead(tr,'选择翻译引擎。有汉化脚本时，可以优先使用脚本译文'),service,script,display];
   seq(tr,groups,[...tr.children].find(n=>!groups.includes(n))||null);
  }
  const mask=page('mask');
  if(mask){
   const top=mask.querySelector(':scope>small[data-emb-word]');if(top)lead(mask,'',top);
   const wait=mask.querySelector('.megulit-mask-wait');
   if(wait&&!wait.classList.contains('mg-switches'))wait.classList.add('mg-switches');
  }
  const learn=page('learn');
  if(learn){
   const fs=learn.querySelector('.megulit-learning-panel'),first=fs?.querySelector(':scope>label');
   const p=lead(learn,'选择查词和注音用的词典，设置 AI 讲解和 Anki 制卡');
   if(learn.firstElementChild!==p)learn.prepend(p);
   if(first){const t=title(fs,'词典');if(first.previousElementSibling!==t)first.before(t);}
  }
  const voice=page('voice')?.querySelector('.megulit-v4-voice');
  if(voice){
   const intro=voice.querySelector(':scope>.megulit-voice-intro'),adj=voice.querySelector(':scope>.megulit-voice-adjustments');
   if(intro){
    hide(voice.querySelector(':scope>h4:first-child'),true);lead(voice,'',intro);
    const sound=title(voice,'声音'),play=title(voice,'播放');
    if(intro.nextElementSibling!==sound)intro.after(sound);
    if(adj&&adj.previousElementSibling!==play)adj.before(play);
   }
  }
  const log=page('log')?.querySelector('.megulit-log-settings');
  if(log){
   const h=log.querySelector(':scope>h4:first-child'),sm=h?.nextElementSibling;
   if(sm?.tagName==='SMALL'){hide(h,true);lead(log,'',sm);}
  }
  const misc=page('misc');if(misc)organizeAppearance(misc);
  const keys=page('hotkeys')?.querySelector('.megu-hotkeys');
  if(keys){
   const note=keys.querySelector('.megu-hotkeys-note');if(note)lead(keys,'',note);
   const seen=new Set();
   for(const row of keys.querySelectorAll('.megu-hotkeys-row')){
    const game=window.MeguHotkeys.SCOPE[row.dataset.action]==='game';
    if(seen.has(game))continue;
    seen.add(game);
    const h=title(keys,game?'游戏在前台时':'全局快捷键');
    if(row.previousElementSibling!==h)row.before(h);
   }
  }
  const about=page('about'),lang=about?.querySelector('.megulit-lang-misc');
  if(lang){
   const h=title(about,'语言');
   if(lang.previousElementSibling!==h)lang.before(h);
  }
 }
 function organize(dialog){
  const text=dialog.querySelector('[data-menu-category=text]:not(button)'),cal=dialog.querySelector('[data-menu-category=calibrate]:not(button)');
  if(text)organizeText(dialog,text);if(cal)organizeCal(dialog,cal);organizePages(dialog);
  for(const s of dialog.querySelectorAll('[data-menu-category=text] small,[data-menu-category=calibrate] small'))if(!s.dataset.acT&&!s.classList.contains('mg-sub')){s.dataset.acT='1';s.addEventListener('mouseover',()=>{if(!s.title&&s.scrollHeight>s.clientHeight+1)s.title=s.textContent.trim();});s.addEventListener('click',()=>s.classList.toggle('megulit-ac-open'));}
 }
 /* every text this file writes, in English and Japanese (zh is the key) */
 const L={
  en:{
   '校准与位置':'Calibration & position','导入与历史':'Import & history','换一个窗口':'Change window','绑定游戏窗口':'Bind game window','收起':'Hide',
   '原文':'Original','译文':'Translation','注音':'Furigana','颜色':'Colours','间距':'Spacing','选项与菜单':'Choices & menus',
   '译文接在原文同一行后面':'Same line as original','放不下就缩小，不换行':'Shrink the line to fit','随游戏窗口大小变化':'Follow the game window',
   '译文过长时缩小字号':'Only if it doesn’t fit','挪到原文上方或旁边':'Above or beside original','在下方调节速度':'Adjust speed below','鼠标移上去即可查看':'Hover to read','关掉后，点字查词，点旁边空白才是选':'Off: a word opens the look-up card, a click beside it picks',
   '1 是完全不透明，0 是完全看不见':'1 is fully opaque, 0 is invisible',
   '一键校准':'Quick calibration','只校准一部分':'Adjust one part','位置与换行':'Position & wrapping','先绑定游戏窗口，再校准文字的位置和大小':'Bind the game window, then align the text and adjust its size.',
   '选择翻译引擎。有汉化脚本时，可以优先使用脚本译文':'Choose an engine. If a translation script is available, you can use its lines first.',
   '翻译服务':'Translation service','汉化脚本':'Translation script','显示':'Display',
   '选择查词和注音用的词典，设置 AI 讲解和 Anki 制卡':'Choose a dictionary for lookups and readings, then set up AI explanations and Anki cards.',
   '词典':'Dictionary','声音':'Voice','播放':'Playback','面板背景':'Panel backgrounds','文字效果':'Text effects','顶部胶囊':'Top capsule',
   '文字透明度':'Text opacity','全局快捷键':'Global shortcuts','游戏在前台时':'While the game is active','语言':'Language'
  },
  ja:{
   '校准与位置':'調整と位置','导入与历史':'取り込みと履歴','换一个窗口':'ウィンドウを変更','绑定游戏窗口':'ゲーム画面をバインド','收起':'閉じる',
   '原文':'原文','译文':'訳文','注音':'ふりがな','颜色':'色','间距':'間隔','选项与菜单':'選択肢とメニュー',
   '译文接在原文同一行后面':'原文と同じ行に表示','放不下就缩小，不换行':'折り返さずに縮小','随游戏窗口大小变化':'ウィンドウに連動',
   '译文过长时缩小字号':'枠に収まらない時だけ','挪到原文上方或旁边':'原文の上か横に移動','在下方调节速度':'下のバーで速度を調整','鼠标移上去即可查看':'マウスを重ねて読む','关掉后，点字查词，点旁边空白才是选':'オフ：文字は辞書、横の余白で選択',
   '1 是完全不透明，0 是完全看不见':'1 で不透明、0 で見えなくなります',
   '一键校准':'ワンクリック調整','只校准一部分':'個別に調整','位置与换行':'位置と折り返し','先绑定游戏窗口，再校准文字的位置和大小':'ゲーム画面をバインドしてから、文字の位置とサイズを合わせます',
   '选择翻译引擎。有汉化脚本时，可以优先使用脚本译文':'翻訳エンジンを選び、翻訳パッチの訳文を優先するか設定します',
   '翻译服务':'翻訳サービス','汉化脚本':'翻訳パッチの台本','显示':'表示',
   '选择查词和注音用的词典，设置 AI 讲解和 Anki 制卡':'辞書とふりがな、AI 解説、Anki カード作成を設定します',
   '词典':'辞書','声音':'音声','播放':'再生','面板背景':'パネルの背景','文字效果':'文字の表示','顶部胶囊':'上部カプセル',
   '文字透明度':'文字の不透明度','全局快捷键':'グローバルキー','游戏在前台时':'ゲームが前面のとき','语言':'言語'
  }
 };
 const I=k=>L[document.documentElement.lang.slice(0,2)]?.[k]||k;
 let queued=0;
 const run=()=>{queued=0;const d=document.querySelector('.megulit-cn-dialog[data-menu-organized]:not([data-leaving])');if(!d)return;d.classList.add('megulit-ac');d.dataset.alttUi=V;try{organize(d);}catch(e){console.error('altt-compact',e);}};
 const schedule=()=>{if(!queued)queued=requestAnimationFrame(run);};
 new MutationObserver(schedule).observe(document.documentElement,{subtree:true,childList:true});
 document.addEventListener('megulit-menu-tab',schedule);
 addEventListener('megulit-language-change',schedule);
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
