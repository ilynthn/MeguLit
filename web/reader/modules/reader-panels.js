// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-11-13 reader panels「推镜 Push-cut」(option D, judges 8.5 / 8.7): 点读卡, 对话记录 and Alt+T share one quiet ink
   surface. The saved opacity sets the picture weight, and the tint can raise the total opacity. Alt+T gets a one-line header, its hotkeys move to
   the footer; no ordinal numbers, corner marks or stripes. Motion: the panel cuts in at 97% and pushes to 100% (220 ms),
   one red line runs under the header, the word card's headword slides 10 px. GSAP is loaded on idle from ../vendor; until
   it is there (or with reduced motion) panels simply appear. Timelines are killed on completion: nothing keeps running. */
(function installReaderPanels(){
 'use strict';if(!document.head||!document.body){document.addEventListener('DOMContentLoaded',installReaderPanels,{once:true});return;}
 if(window.__megulitPanels)return;window.__megulitPanels=true;
 const R='html:not(#mgp1):not(#mgp2):not(#mgp3):not(#mgp4):not(#mgp5):not(#mgp6):not(#mgp7):not(#mgp8):not(#mgp9) body';
 const P=':is(.megulit-cn-dialog,.megulit-selection-card,.megulit-backlog)';
 /* The background tab's blocks by name. 2026-12-25 (the cloud runs, a page of five sentences): as [class*=megulit-bg] every class changed on body had
    every element of the page styled again, three times a sentence, 4-7 ms each on a free computer and the longer part of a turn on a busy one */
 const BG=':is(.megulit-bg,.megulit-bg-actions,.megulit-bg-grid,.megulit-bg-hint,.megulit-bg-menu,.megulit-bg-panel,.megulit-bg-panels,.megulit-bg-range,.megulit-bg-selected,.megulit-bg-surfaces,.megulit-bg-tab)';
 const G=R.replace('html','html:is([data-megulit-card-surface=glass],[data-megulit-card-surface=both])');
 const pictureSurfaces=':is([data-megulit-menu-surface=image][data-megulit-menu-picture] .megulit-cn-dialog,[data-megulit-log-surface=image][data-megulit-log-picture] .megulit-backlog,[data-megulit-card-surface=image][data-megulit-card-picture] .megulit-selection-card)';
 /* the bookshelf host (library.html) floats the same panels over a page: its picture surfaces read the same as over a game */
 const picturePanels=`${R}:is(.megulit-ui-translation,.megulit-library-host) ${pictureSurfaces}`;
 const pictureLayer=`${picturePanels}>.megulit-menu-bg`;
 const css=String.raw`
${R} ${P}{--ink:#f3efe8;--ink2:#cfc8bd;--ink3:#b0aaa0;--line:rgba(243,239,232,.13);--red:#d8343e;--redi:#ff7880;
 color:var(--ink)!important;border:1px solid rgba(243,239,232,var(--megulit-p-border,.08))!important;border-radius:var(--megulit-p-radius,18px)!important;
 box-shadow:0 24px 64px rgba(0,0,0,.5)!important}
/* 2026-12-14 (owner: a dark triangle outside the menu's bottom-right rounded corner): over a game the overlay window is cut to
   the panels' rectangles, so the drop shadow survived only between a rounded corner and its rectangle. No outer shadow there. */
${R}.megulit-ui-translation ${P}{box-shadow:none!important}
${R} ${P} .megulit-menu-bg{background-color:#0a090a!important}
/* 2026-12-06: on the bookshelf host the frosted glass is drawn under the iframe by the page itself (lookup-host.js), not as a
   picture inside this layer: the layer has no dark base there, or the glass panel would show as solid black. */
${R.replace('html','html:is([data-megulit-menu-surface=glass],[data-megulit-menu-surface=both])')}.megulit-library-host .megulit-cn-dialog>.megulit-menu-bg,${G}.megulit-library-host .megulit-selection-card>.megulit-menu-bg{background-color:transparent!important}
${R} .mgp-line{position:absolute;left:0;bottom:-1px;height:2px;width:100%;background:var(--red);transform-origin:0 50%;pointer-events:none}
${R} ${P} :is(.hint,small,.megulit-muted,.megulit-imm-hint,.megulit-bg-hint,.megulit-speaker-hint,.megulit-voice-note,.megulit-card-meta *,.megulit-log-tr){letter-spacing:0!important}

/* ---------- Alt+T: one-line header, hotkeys live in the footer's left column ---------- */
${R} .megulit-cn-dialog form{position:relative!important}
${R} .megulit-cn-dialog form>.mgp-line{grid-area:1 / 1 / 2 / -1}
${R} .megulit-cn-dialog .megulit-menu-header{position:static!important;display:flex!important;align-items:baseline!important;gap:12px!important;padding:16px 22px 14px!important;min-height:0!important;border-bottom:1px solid var(--line)!important;background:transparent!important}
${R} .megulit-cn-dialog .megulit-menu-header h3{display:flex!important;align-items:baseline!important;gap:12px!important;margin:0!important;font:700 17px/1.2 "Microsoft YaHei UI",sans-serif!important;color:var(--ink)!important;letter-spacing:.01em!important}
${R} .megulit-cn-dialog .megulit-menu-header h3 span{font:400 12px/1.4 "Microsoft YaHei UI",sans-serif!important;color:var(--ink3)!important;letter-spacing:0!important}
${R} .megulit-cn-dialog .megulit-menu-header small{position:absolute!important;left:22px!important;right:22px!important;bottom:66px!important;top:auto!important;width:auto!important;max-height:42px!important;overflow:hidden!important;margin:0!important;display:block!important;
 font:400 11.5px/1.75 "Microsoft YaHei UI",sans-serif!important;color:var(--ink3)!important;pointer-events:none;z-index:2}
${R} .megulit-cn-dialog .megulit-menu-header small>span{margin-right:14px!important;white-space:nowrap}
${R} .megulit-cn-dialog .megulit-menu-header small kbd{margin-right:4px!important;font-size:10.5px!important;height:18px!important;min-width:18px!important;padding:0 4px!important}
${R} .megulit-cn-dialog .megulit-menu-tabs{border-right:1px solid var(--line)!important;padding:12px 8px!important;background:transparent!important}
${R} .megulit-cn-dialog .megulit-menu-tabs button[aria-selected=true]{box-shadow:none!important;background:rgba(243,239,232,.08)!important}
${R} .megulit-cn-dialog .megulit-menu-tabs button[aria-selected=true]::after{display:none!important}
${R} .megulit-cn-dialog .megulit-menu-tabs button[aria-selected=true] :is(span,svg){color:var(--ink)!important}
${R} .megulit-cn-dialog .megulit-menu-tabs button[aria-selected=true] svg{color:var(--redi)!important}
${R} .megulit-cn-dialog .megulit-menu-content{padding:18px 22px!important}
${R} .megulit-cn-dialog .megulit-menu-content fieldset{border:0!important;padding:0!important;background:transparent!important}
${R} .megulit-cn-dialog .megulit-menu-content :is(.megulit-mask-card,.megulit-hook-main,.megulit-dictionary-card,.megulit-voice-pack,.megulit-calibration-imports,.megulit-game-style-sync,.megulit-bg-panels){border:1px solid var(--line)!important;border-radius:2px!important;background:rgba(243,239,232,.03)!important;box-shadow:none!important}
${R} .megulit-cn-dialog .megulit-menu-content :is(legend,h4,h5,.megulit-ruby-rows-title,.megulit-gamefont-head,.megulit-voice-pack-head){font:700 13px/1.4 "Microsoft YaHei UI",sans-serif!important;letter-spacing:0!important;text-transform:none!important;color:var(--ink)!important}
${R} .megulit-cn-dialog .megulit-menu-content details{border:0!important;border-top:1px solid var(--line)!important;border-radius:0!important;background:transparent!important}
${R} .megulit-cn-dialog .megulit-menu-content details>summary{font:700 13.5px/1.3 "Microsoft YaHei UI",sans-serif!important;padding:12px 2px!important;color:var(--ink)!important}
${R} .megulit-cn-dialog .megulit-menu-content :is(.hint,small,.megulit-muted,.megulit-imm-hint,.megulit-bg-hint,.megulit-speaker-hint,.megulit-voice-note){font-size:12px!important;line-height:1.65!important;color:var(--ink3)!important}
${R} .megulit-cn-dialog .megulit-menu-content label{font-size:13.5px!important;font-weight:500!important;color:var(--ink)!important}
${R} .megulit-cn-dialog :is(.megulit-slider-value,output){color:var(--ink)!important;background:rgba(243,239,232,.08)!important;font:600 12px/1 "Cascadia Mono",Consolas,monospace!important;border-radius:2px!important}
${R} .megulit-cn-dialog form>footer{position:relative;min-height:0!important;border-top:1px solid var(--line)!important;padding:58px 22px 14px!important;background:transparent!important;align-items:center!important}

/* ---------- 点读卡 ---------- */
${R} .megulit-selection-card>header{position:relative;padding:10px 14px!important;border-bottom:1px solid var(--line)!important;background:transparent!important}
${R} .megulit-selection-card .megulit-selection-body{padding:18px 22px 10px!important}
${R} .megulit-selection-card .megulit-word-heading strong{position:relative;font:700 32px/1.1 "Noto Sans JP","Yu Gothic UI","Microsoft YaHei UI",sans-serif!important;color:var(--megulit-picture-text,#fff)!important;letter-spacing:.01em!important}
${R} .megulit-selection-card .megulit-word-heading strong::after{content:"";position:absolute;left:0;bottom:-7px;width:24px;height:3px;background:var(--red)}
${R} .megulit-selection-card .megulit-word-reading{margin-top:14px!important;font:500 14px/1.5 "Noto Sans JP","Yu Gothic UI",sans-serif!important;letter-spacing:.06em!important;color:var(--ink2)!important}
${R} .megulit-selection-card .megulit-word-pos{font:400 12px/1 "Microsoft YaHei UI",sans-serif!important;letter-spacing:0!important;color:var(--ink3)!important;border:0!important;padding:0!important}
${R} .megulit-selection-card .megulit-senses{margin-top:14px!important}
${R} .megulit-selection-card .megulit-sense{padding:9px 0!important;border-top:1px solid var(--line)!important;align-items:baseline!important}
${R} .megulit-selection-card .megulit-sense-number{font:700 12px/1 "Cascadia Mono",Consolas,monospace!important;color:var(--redi)!important;min-width:28px!important}
${R} .megulit-selection-card .megulit-sense>div{font:400 14.5px/1.7 "Microsoft YaHei UI",sans-serif!important;color:var(--ink)!important}
${R} .megulit-selection-card .megulit-card-meta{padding:6px 22px 12px!important}
${R} .megulit-selection-card .megulit-card-meta :is(small,span){font:400 12px/1.4 "Microsoft YaHei UI",sans-serif!important;color:var(--ink3)!important}

/* ---------- 对话记录 ---------- */
${R} .megulit-backlog>header{position:relative;padding:16px 22px 14px!important;border-bottom:1px solid var(--line)!important;background:transparent!important}
${R} .megulit-backlog .megulit-log-heading span{display:none!important}
${R} .megulit-backlog .megulit-log-heading h3{margin:0!important;font:700 17px/1.2 "Microsoft YaHei UI",sans-serif!important}
${R} .megulit-backlog .megulit-log-count{font:400 12px/1 "Microsoft YaHei UI",sans-serif!important;color:var(--ink3)!important}
${R} .megulit-backlog .megulit-log-break{font:400 12px/1 "Cascadia Mono",Consolas,monospace!important;letter-spacing:0!important;color:var(--ink3)!important}
${R} .megulit-backlog .megulit-log-item{background:transparent!important;border-radius:0!important;border-bottom:1px solid var(--line)!important;padding:14px 22px!important;box-shadow:none!important}
${R} .megulit-backlog .megulit-log-item:last-of-type .megulit-log-src{font-weight:700!important;color:var(--megulit-picture-text,#fff)!important}
${R} .megulit-backlog .megulit-log-item:last-of-type .megulit-log-name i{color:var(--redi)!important}
${R} .megulit-backlog .megulit-log-item:hover{background:rgba(243,239,232,.04)!important}
${R} .megulit-backlog .megulit-log-name i{font:500 12px/1.4 "Microsoft YaHei UI",sans-serif!important;font-style:normal!important;letter-spacing:0!important;color:var(--ink3)!important}
${R} .megulit-backlog .megulit-log-src{font:500 18px/1.75 "Noto Sans JP","Yu Gothic UI",sans-serif!important;color:var(--ink)!important}
${R} .megulit-backlog .megulit-log-tr{margin-top:4px!important;font:400 13.5px/1.6 "Microsoft YaHei UI",sans-serif!important;color:var(--ink2)!important}
${R} .megulit-backlog>footer{border-top:1px solid var(--line)!important;font:400 12px/1 "Microsoft YaHei UI",sans-serif!important;color:var(--ink3)!important;background:transparent!important}
/* ---------- round 3 ---------- */
/* weights: body 400, options 500, section titles 600, headword 800 */
${R} .megulit-cn-dialog .megulit-menu-content :is(label,p,div,span){font-weight:400}
${R} .megulit-cn-dialog .megulit-menu-content label{font-weight:500!important}
${R} .megulit-cn-dialog .megulit-menu-content :is(legend,h4,h5,.megulit-ruby-rows-title,.megulit-gamefont-head,.megulit-voice-pack-head),${R} .megulit-cn-dialog .megulit-menu-content details>summary{font-weight:600!important;font-size:14px!important}
${R} .megulit-cn-dialog .megulit-menu-content details>summary::before{content:none!important;display:none!important;border:0!important;transform:none!important;background:none!important;height:auto!important;position:static!important;opacity:1!important;box-shadow:none!important;mask:none!important;-webkit-mask:none!important}
${R} .megulit-cn-dialog .megulit-menu-content details>summary{list-style:none!important}
${R} .megulit-cn-dialog .megulit-menu-content details>summary::-webkit-details-marker{display:none!important}
${R} .megulit-cn-dialog .megulit-menu-content details>summary>:is(svg:first-child,i:first-child,.chevron-left){display:none!important}
/* content fades out above the footer: there is more below */
${R} .megulit-cn-dialog .megulit-menu-content{-webkit-mask-image:linear-gradient(to bottom,#000 calc(100% - 26px),transparent);mask-image:linear-gradient(to bottom,#000 calc(100% - 26px),transparent)}
/* hotkeys: one line of keys; the two tips go to the tooltip */
${R} .megulit-cn-dialog .megulit-menu-header small{max-height:22px!important;bottom:62px!important;white-space:nowrap!important}
/* 2026-12-12 (owner: the row ended at 「Alt+B 回到」): the key row keeps one line and scrolls sideways when the keys do not fit, faded at the
   edge that hides more; it never cuts a key off */
${R} .megulit-cn-dialog .megulit-menu-header small{flex-wrap:nowrap!important;overflow-x:auto!important;overflow-y:hidden!important;scrollbar-width:none!important;overscroll-behavior-x:contain;-webkit-mask-image:linear-gradient(to right,#000 calc(100% - 22px),transparent);mask-image:linear-gradient(to right,#000 calc(100% - 22px),transparent)}
${R} .megulit-cn-dialog .megulit-menu-header small::-webkit-scrollbar{display:none}
${R} .megulit-cn-dialog .megulit-menu-header small[data-scrolled-end]{-webkit-mask-image:none;mask-image:none}
${R} .megulit-cn-dialog .megulit-menu-header small>span{flex:none!important}
/* 2026-12-12 恢复原版 is a quiet round pill like the rest of MeguLit's buttons (web/buttons.css), not a square box */
${R} .megulit-cn-dialog .megulit-look-reset{display:inline-flex!important;align-items:center!important;height:24px!important;min-height:0!important;padding:0 12px!important;border-radius:999px!important;border:1px solid color-mix(in srgb,currentColor 28%,transparent)!important;background:color-mix(in srgb,currentColor 6%,transparent)!important;box-shadow:none!important;font-size:12px!important;line-height:1!important;cursor:pointer;transition:background-color .16s,border-color .16s}
${R} .megulit-cn-dialog .megulit-look-reset:hover:not(:disabled){background:color-mix(in srgb,currentColor 14%,transparent)!important;border-color:color-mix(in srgb,currentColor 55%,transparent)!important}
${R} .megulit-cn-dialog .megulit-look-reset:focus-visible{outline:2px solid currentColor;outline-offset:2px}
${R} .megulit-cn-dialog .megulit-menu-header small>span:not(:has(kbd)){display:none!important}
${R} .megulit-cn-dialog form>footer{padding-top:44px!important}
${R} .megulit-cn-dialog .megulit-menu-tabs button{padding-block:7px!important}
/* word card: reading in gilt (the one gold text), no underline under the headword, meta fully opaque */
${R} .megulit-selection-card .megulit-word-heading strong{font-weight:800!important}
${R} .megulit-selection-card .megulit-word-heading strong::after{display:none!important}
${R} .megulit-selection-card .megulit-word-reading{margin-top:8px!important;color:var(--megulit-picture-reading,#d9b46a)!important}
${R} .megulit-selection-card .megulit-card-meta,${R} .megulit-selection-card .megulit-card-meta :not(.megulit-mark-sentence){opacity:1!important;color:var(--ink3)!important}
${R} .megulit-selection-card .megulit-card-meta .megulit-mark-sentence{color:var(--ink3)!important;border-color:var(--line)!important;border-radius:var(--mgc-r,2px)!important}
${R} .megulit-selection-card .megulit-card-meta .megulit-mark-sentence:hover:not(:disabled){color:var(--ink)!important;border-color:var(--red)!important;background:rgba(243,239,232,.08)!important}
${R} .megulit-selection-card .megulit-card-meta .megulit-mark-sentence:disabled{opacity:.55!important;border-style:dashed!important}
/* backlog: no stripes at all; current line = speaker in red + brighter text */
${R} .megulit-backlog .megulit-log-item,${R} .megulit-backlog .megulit-log-item:last-of-type{border-left:0!important;box-shadow:none!important;background-image:none!important;background-color:transparent!important;outline:0!important}
${R} .megulit-backlog .megulit-log-item::before,${R} .megulit-backlog .megulit-log-item::after{display:none!important;content:none!important}
${R} .megulit-backlog .megulit-log-tr{border-left:0!important;padding-left:0!important;color:var(--megulit-picture-muted,#c5beb3)!important}
${R} .megulit-backlog .megulit-log-item:last-of-type .megulit-log-src{font-weight:500!important}

/* ---------- round 4 ---------- */
${R} .megulit-cn-dialog .megulit-menu-content :is(legend,h4,h5,.megulit-ruby-rows-title,.megulit-gamefont-head,.megulit-voice-pack-head),${R} .megulit-cn-dialog .megulit-menu-content details>summary{font-size:15px!important;font-weight:600!important;color:var(--megulit-picture-text,#fff)!important}
${R} .megulit-cn-dialog .megulit-menu-content label{font-weight:400!important;color:var(--ink)!important}
${R} .megulit-cn-dialog .megulit-bg-surfaces .setting-row{display:grid!important;grid-template-columns:96px minmax(0,1fr)!important;align-items:center!important;gap:12px!important}
${R} .megulit-cn-dialog .megulit-dictionary-title span{display:inline-block;padding:3px 7px!important;border:1px solid var(--line)!important;border-radius:2px!important;background:rgba(243,239,232,.06)!important;color:var(--ink2)!important;font:400 12px/1 "Microsoft YaHei UI",sans-serif!important}
${R} .megulit-backlog :is(.megulit-log-tr,.megulit-log-tr *){font-size:13px!important}
${R} .megulit-selection-card .megulit-word-heading strong{font-size:40px!important;line-height:1.05!important}

${R} .megulit-backlog :is(.megulit-log-tr,.megulit-log-tr *){opacity:1!important;color:var(--ink3)!important}
${R} .megulit-backlog .megulit-log-tr:not([data-missing]){opacity:var(--mg-translationOpacity,1)!important}
${R} .megulit-cn-dialog .megulit-menu-content :is(.megulit-bg-panels,.megulit-mask-card,.megulit-voice-pack,.megulit-calibration-imports)>details:first-of-type{border-top:0!important}
${R} .megulit-cn-dialog .megulit-menu-content :is(.megulit-bg-panels,.megulit-mask-card,.megulit-voice-pack,.megulit-calibration-imports)>:first-child{border-top:0!important;margin-top:0!important}

/* ---------- round 5: small layout fixes ---------- */
${R} .megulit-cn-dialog .megulit-menu-content details{border:0!important;border-top:1px solid var(--line)!important;background:transparent!important;border-radius:0!important}
${R} .megulit-cn-dialog .megulit-menu-content details>summary{display:flex!important;align-items:center!important;min-height:48px!important;padding:0 2px!important}
${R} .megulit-cn-dialog .megulit-bg-panels{border:0!important;background:transparent!important;padding:0!important}
${R} .megulit-cn-dialog .megulit-bg-surfaces .setting-row>*{align-self:center!important;margin-block:0!important}
${R} .megulit-cn-dialog .megulit-menu-content :is(.hint,.megulit-bg-hint)+:is(.hint,.megulit-bg-hint){margin-top:8px!important}
${R} .megulit-cn-dialog .megulit-menu-content p.megulit-bg-hint,${R} .megulit-cn-dialog .megulit-menu-content .megulit-bg-hint p{margin-block:0 8px!important}
${R} .megulit-selection-card .megulit-word-heading{align-items:center!important}
${R} .megulit-selection-card .megulit-word-pos{align-self:center!important}

${R} .megulit-cn-dialog .megulit-menu-content ${BG} details>summary{padding:0 14px!important}
${R} .megulit-cn-dialog .megulit-menu-content ${BG} details>:not(summary){padding-inline:14px!important}

/* ---------- 外观 → 危险区 (settings-reset.js): the menu's own h4 and button rules gave the heading a 22 px top margin and
   white 15 px type, and the button a 10 px top / 8 px right margin, so the zone looked loose and lopsided (2026-11-14). ---------- */
${R} .megulit-cn-dialog .megulit-reset-zone{margin:24px 0 8px!important;padding:14px 16px!important;border:1px solid rgba(216,52,62,.38)!important;border-radius:2px!important;background:rgba(216,52,62,.04)!important}
${R} .megulit-cn-dialog .megulit-menu-content .megulit-reset-zone h4{margin:0 0 10px!important;padding:0!important;font:600 12.5px/1.4 "Microsoft YaHei UI",sans-serif!important;letter-spacing:.04em!important;color:var(--redi)!important}
${R} .megulit-cn-dialog .megulit-reset-zone .megulit-reset-row{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:16px!important}
${R} .megulit-cn-dialog .megulit-reset-zone .megulit-reset-row>span{min-width:0;font:500 14px/1.45 "Microsoft YaHei UI",sans-serif!important;color:var(--ink)!important}
${R} .megulit-cn-dialog .megulit-menu-content .megulit-reset-zone small{display:block!important;margin-top:4px!important;font-size:12px!important;line-height:1.6!important;color:var(--ink3)!important}
${R} .megulit-cn-dialog .megulit-reset-zone [data-reset-open]{flex:none!important;margin:0!important;height:32px!important;padding:0 14px!important;border-radius:2px!important;border:1px solid rgba(216,52,62,.55)!important;background:transparent!important;color:var(--redi)!important;font:500 13px/1 "Microsoft YaHei UI",sans-serif!important;white-space:nowrap}
${R} .megulit-cn-dialog .megulit-reset-zone [data-reset-open]:hover{background:rgba(216,52,62,.12)!important}

/* ---------- 点读卡 over a bright frame (user, 2026-11-14, ダストマニア): with 纯色 at the saved opacity the ink tint let a
   white game through, the card turned pale grey and the light chips / × / reading vanished. The tint behind the card never
   drops below 88% (glass: the tint over the blurred frame below 80%), whatever the background type or saved opacity. ---------- */
${R} .megulit-selection-card>.megulit-menu-bg{--megulit-p-layer-alpha:max(var(--megulit-p-alpha,.62),.88);opacity:var(--megulit-p-layer-alpha)!important}
/* 对话记录 the same (user's beta38 shot: at 81% the game's own line read straight through the log rows) */
${R} .megulit-backlog>.megulit-menu-bg{--megulit-p-layer-alpha:max(var(--megulit-p-alpha,.62),.9);opacity:var(--megulit-p-layer-alpha)!important}
${G} .megulit-selection-card>.megulit-menu-bg{opacity:1!important}
${G} .megulit-selection-card>.megulit-menu-bg::after{opacity:max(calc(var(--megulit-p-alpha,.62) * .6),.8)!important;background:#0a090a!important}
/* Bind the theme, control and polish text tokens at the panel, where the picture palette is in effect. */
${picturePanels}{color-scheme:dark;--ink2:#e6ded3;--ink3:#ddd5cb;--redi:#ffd0d4;
 --megulit-picture-text:var(--ink);--megulit-picture-muted:var(--ink3);--megulit-picture-accent:var(--redi);
 --megulit-picture-on-accent:#fff;--megulit-picture-reading:#efd49c;--megulit-picture-text-opacity:1;--megulit-picture-inactive-control-opacity:.35;
 --theme-text:var(--ink);--theme-textSecondary:var(--ink3);--theme-primary:var(--mgc-red);
 --theme-background:#14161b;--theme-surface:#24272e;--theme-border:#393e49;
 --mg-text:var(--ink);--mg-sub:var(--ink3);--mg-accent:var(--theme-primary);--mg-tint:color-mix(in srgb,var(--mg-accent) 14%,transparent);
 --mg-base:var(--theme-background);--mg-surface:var(--theme-surface);
 --mgc-ink:var(--ink);--mgc-ink-2:var(--ink2);--mgc-ink-3:var(--ink3);--mgc-well:var(--theme-background);
 --mgc-red-ink:var(--redi);--mgc-red-hi:#bd303a}
${picturePanels} :is(button:disabled,.megulit-autospeak-hint,.megulit-hook-time,.megulit-trouble>summary small){opacity:1!important}
${picturePanels} .megulit-menu-close{color:var(--mgc-ink)!important}
${picturePanels} .megulit-anki-button:disabled:not([data-state]){background:#443436!important}
/* 2026-12-14 (owner: 背景图 looked overlaid, grey and dark, with a seam: 「应该长得像背景图+毛玻璃这边这样子」): the picture
   surface is opaque. The game no longer shows through it (its edges read as seams and ghosts); 面板不透明度 is how strongly
   the picture shows over the ink backing. The readable picture (highlights squeezed to the picture limit in background.js)
   keeps the text at 4.5:1 at any strength. */
${pictureLayer}{opacity:1!important;background-color:rgb(var(--megulit-p-picture-ink-tint) var(--megulit-p-picture-ink-tint) var(--megulit-p-picture-ink-tint))!important}
${pictureLayer}>i{background-image:var(--megulit-p-readable-image,var(--megulit-p-image,none));opacity:clamp(0,var(--megulit-p-alpha,.62),1)}
${R} .megulit-selection-card .megulit-sense{grid-template-columns:minmax(0,1fr)!important}
${R} .megulit-selection-card>header button:not(.megulit-anki-button),${R} .megulit-selection-card>footer button{color:var(--ink2)!important;border-color:rgba(243,239,232,.24)!important}
${R} .megulit-selection-card>header button:not(.megulit-anki-button):hover,${R} .megulit-selection-card>footer button:hover{color:var(--ink)!important;background:rgba(243,239,232,.08)!important}
`;
 const style=document.createElement('style');style.id='megulit-reader-panels';style.textContent=css;document.head.appendChild(style);
 let gsap=window.gsap||null,reduce=matchMedia('(prefers-reduced-motion: reduce)');
 const load=()=>{if(gsap||load.p)return;load.p=1;const s=document.createElement('script');s.src=new URL('../vendor/gsap.min.js',document.baseURI).href;s.async=true;
  s.onload=()=>{gsap=window.gsap||null;};s.onerror=()=>{load.p=0;};document.head.append(s);};
 (window.requestIdleCallback||setTimeout)(load,{timeout:4000});
 const once=(parent,cls)=>{let n=parent.querySelector(':scope>.'+cls);if(!n){n=document.createElement('i');n.className=cls;n.setAttribute('aria-hidden','true');parent.appendChild(n);}return n;};
 const E='expo.out',LINE=.22;
 const play=(el,lineHost,extra)=>{
  if(!gsap||reduce.matches||!el.isConnected)return;
  const line=lineHost?once(lineHost,'mgp-line'):null;
  const tl=gsap.timeline({defaults:{ease:E},onComplete:()=>tl.kill()});
  /* The panel's own push (97% to 100%) is its CSS open animation (backlog.js / menu-layout.js keyframes). GSAP never
     tweens the panel itself: it read the running keyframe scale, baked it into an inline transform, and the log stayed
     a squashed 70 px strip (user, 2026-11-14). Only the red line and the headword move here. */
  if(line&&el.matches('.megulit-cn-dialog')){
   // The header is the first grid row. Its accent can animate while the form
   // awaits the native surface without asking Edge to measure hidden controls.
   const accent={scale:0};line.style.transform='scaleX(0)';
   tl.to(accent,{scale:1,duration:LINE,onUpdate:()=>{line.style.transform='scaleX('+accent.scale+')';},onComplete:()=>line.style.removeProperty('transform')},0);
  }else if(line)tl.fromTo(line,{scaleX:0},{scaleX:1,duration:LINE,clearProps:'transform'},0);
  if(extra)extra(tl);
 };
 const seen=new WeakSet();
 const open=n=>{
  if(n.nodeType!==1)return;
  const card=n.matches('.megulit-selection-card')?n:n.querySelector?.('.megulit-selection-card');
  if(card&&!seen.has(card)){seen.add(card);const w=card.querySelector('.megulit-word-heading strong'),h=card.querySelector(':scope>header');
   requestAnimationFrame(()=>play(card,h,tl=>{if(w)tl.fromTo(w,{x:-10},{x:0,duration:.24,clearProps:'transform'},.02);}));}
  const log=n.matches('.megulit-backlog')?n:n.querySelector?.('.megulit-backlog');
  if(log&&!seen.has(log)){seen.add(log);const h=log.querySelector(':scope>header');requestAnimationFrame(()=>play(log,h));}
 };
 new MutationObserver(list=>{for(const m of list){
  if(m.type==='childList'){for(const n of m.addedNodes)open(n);continue;}
  const d=m.target;if(!d.matches?.('dialog.megulit-cn-dialog')||!d.open)continue;
  const form=d.querySelector('form'),head=d.querySelector('.megulit-menu-header');
  const sm=head?.querySelector('small');if(sm&&!sm.title)sm.title=[...sm.querySelectorAll(':scope>span')].filter(x=>!x.querySelector('kbd')).map(x=>x.textContent.trim()).join(' · ');
  requestAnimationFrame(()=>play(d,form));
 }}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});
 document.addEventListener('click',e=>{if(!gsap||reduce.matches||!e.target.closest?.('.megulit-cn-dialog .megulit-menu-tabs button'))return;
  requestAnimationFrame(()=>{const c=document.querySelector('.megulit-cn-dialog .megulit-menu-content');if(!c)return;
   const tl=gsap.timeline({onComplete:()=>tl.kill()});tl.fromTo(c,{x:-8},{x:0,duration:.18,ease:E,clearProps:'transform'});});},true);
})();
