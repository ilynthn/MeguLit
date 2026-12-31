// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-18 cover mode (AGENTS.md: shown by default is the embed; cover mode is turned on by the user in Alt+T 内嵌 and the program
   never switches between the two). A frame lies over the game's dialogue box and the reader draws its line in it exactly as it always
   does: the same tokens, furigana, translation, lookups, voice, log and typewriter. Only what lies under the text changes, and the
   frame does not move from line to line; a new line comes in with the reader's own typewriter.
   Looks (picked in Alt+T and remembered per work; the game's profile only gives the default, placement.coverFrameLook, kernel 'panel'):
    blend  in place (2026-12-18, owner): the box is not covered. Only the rows the game drew this line on are: the bridge erases its
           glyphs there from the picture of this moment and fills them in (GameTextMask.InPlace, TextErase), and the reader's line
           lies on those rows over the patch, in the game's glyph size, pitch and colour, so it reads as drawn by the game. The line
           waits, hidden, for the patch of its own read (the game's text shows until then) and goes at once with the game's text
           (CoverTextWatch) or the next line: a patch is a picture of one moment. A textured box (see-through over a scene,
           patterned) is refined by the AOT model on a GPU; without one, and when the bridge finds no rows of the line, the line keeps
           the blurred look instead and Alt+T says why. On a page (NVL over a CG) blend stays as below, the page covered line by line.
    blend on a page: the box's own picture with nothing on it, shown unblurred: the text looks drawn by the game. The picture comes from the
           bridge (GameTextMask.Cover: read only when a line arrives; a box without any line on it is kept, per scene for a box the
           scene shows through), never from a timer here. With no such picture yet, or one that no longer matches what is around
           the game's text (another scene behind a translucent box, a page that changes under its text), the frame frosts the live
           picture instead (blur) and Alt+T says why in one line, until the bridge reads an empty box again.
    blur   the game picture under the frame blurred past reading and darkened, with no outline: its top and sides fade out into
           the game, its bottom fades in, and it stays above the game's bottom button rows (placement.translationButtonRows)
           unless the game's frame area says otherwise.
    panel  MeguLit's glass in the box's shape (placement.coverFrameArea / coverFrameRadius) and colour (taken from the game's box,
           or the user's colour); without the box's shape, a rounded panel with room on both sides, not a bar from edge to edge.
   On the frame a light outline round light text is dropped (it only made the glyphs heavier than the game's), and readings may
   reach past the text's band to the frame's edge. A click on the frame's blank part, or between its lines, reaches the game (the
   frame is painted but is no click region, interaction.js); the reader's words and lines take clicks as always, and the wheel over
   the frame stays MeguLit's.
   Where: placement.coverFrameArea, else placement.dialogueArea (the text body, with some room): the positioning the reader already
   has, in game reference pixels, so the frame follows the game window. A game with neither (not adapted) has its box found by the
   bridge (GameTextMask locate, TextDetect: a text detection model on Windows ML, else Windows OCR): a box once per scene, a page
   line by line; the frame waits for that first answer instead of jumping, and with nothing found it takes the reader's text
   box (Alt+T 文本框). On a box found there the reader's line lies on the game's own text in it (follow). On a page the game adds
   its lines to (NVL), each line lies on the rows the game drew for it, the next page's first line back at its top, and a line
   waits for the bridge before it shows. Vertical text is found by its columns. A page of
   full-screen text (the frame over most of the game) is covered line by line: the frame is cut to the reader's lines, which lie on
   the game's, so the picture around them stays; a line the typewriter is still revealing is already laid out whole, so it is
   covered whole from the start. Vertical text follows the reader's vertical layout (columns instead of rows). The live picture
   is the glass read (background.js glassReport -> GlassLayer), which never sees MeguLit's own layer. */
(function installCoverFrame(){
 'use strict';
 const b=window.__megulitChinese;
 if(!b||!document.body){document.addEventListener('DOMContentLoaded',installCoverFrame,{once:true});return;}
 if(b.coverFrameInstalled)return;b.coverFrameInstalled=true;
 const LOOKS=['blend','blur','panel','paper'],HIDE_MS=320,PANEL_BLUR=20,PANEL_RADIUS=16,PAGE_SHARE=.55;
 const T={
  zh:{blend:'原位换字',blur:'夜幕',panel:'玻璃',paper:'和纸',useDefault:'恢复默认',fromGame:'跟游戏框',
   blendDesc:'只抹掉游戏这一句的字，在原处换上 MeguLit 的字，对话框和按钮都不动',blurDesc:'没有边框，把对话框一带模糊、压暗，四周淡进画面',panelDesc:'圆角毛玻璃面板，底色跟游戏的对话框走，也可以自己选色',paperDesc:'乳白的纸面，墨色的字，暗的场景里也好认',
   noPlate:'还没取到空对话框的画面，这一页先不换',stale:'画面和取到的空框对不上，先不换，空框出现时再换',
   cpuFill:'这个对话框有花纹，没有独立显卡精修，擦掉的地方可能看得出来',noRows:'没在对话框里找到这一句游戏的字，这一句没有换',fits:'这部游戏的字按原位摆放，悬浮框跟着字走，位置和大小不用调',away:'MeguLit 现在被 Alt+H 藏起来了，再按一次 Alt+H 就能看到悬浮框'},
  en:{blend:'Replace in place',blur:'Veil',panel:'Glass',paper:'Paper',useDefault:'Reset to default',fromGame:'Match the game',
   blendDesc:"Erases only this line's text from the game and draws MeguLit's in the same place; the box and its buttons stay as they are",blurDesc:'No edges: the area of the dialogue box is blurred and darkened, and fades into the picture',panelDesc:"Rounded frosted glass in the colour of the game's dialogue box, or a colour you pick",paperDesc:'Milky paper with ink-coloured text, easy to read in dark scenes too',
   noPlate:'No picture of the empty box yet, so this page is not replaced for now',stale:'The picture no longer matches the empty box, so nothing is replaced until the box is empty again',
   cpuFill:'This box is patterned and there is no GPU to refine the fill, so the erased part may show',noRows:"The game's text for this line was not found in the box, so this line is not replaced",fits:"In this game the text stays where the game puts it, so the frame follows it and needs no position or size",away:'Alt+H has MeguLit hidden right now. Press Alt+H again to see the floating box'},
  ja:{blend:'その場で差し替え',blur:'ベール',panel:'ガラス',paper:'和紙',useDefault:'既定に戻す',fromGame:'枠の色に合わせる',
   blendDesc:'この台詞のゲームの文字だけを消し、同じ場所に MeguLit の文字を描きます。枠やボタンはそのままです',blurDesc:'枠なしで、台詞枠のあたりをすりガラスのように暗くぼかし、周りは画面に溶け込みます',panelDesc:'角の丸いすりガラス。色は台詞枠に合わせるか、好きな色を選べます',paperDesc:'乳白色の紙に墨色の文字。暗い場面でも読みやすい',
   noPlate:'空の会話枠をまだ取れていないので、このページはまだ差し替えていません',stale:'画面が空の枠と合わないので、枠が空になるまで差し替えません',
   cpuFill:'模様のある枠で、GPU がないため仕上げができません。消した跡が見えることがあります',noRows:'この台詞のゲームの文字が枠の中に見つからないため、この台詞は差し替えていません',fits:'このゲームでは文字を元の位置に置くため、枠は文字に合わせて動き、位置や大きさの調整は不要です',away:'いまは Alt+H で MeguLit を隠しています。もう一度 Alt+H を押すとフローティング枠が見えます'}};
 /* one text with the main window's notice (web/cover-exclusive-notice.js, by bootstrap.js) */
 for(const l of Object.keys(T))T[l].exclusive=window.__megulitCoverExclusiveNotice?.[l]||'';
 const lang=()=>{const l=(document.documentElement.lang||'zh').slice(0,2);return T[l]?l:'zh';};
 const t=k=>T[lang()][k];
 const style=document.createElement('style');style.id='megulit-cover-frame-style';
 style.textContent=`
.megulit-cover-frame{position:fixed;left:0;top:0;width:0;height:0;z-index:19;pointer-events:none;opacity:0;transition:opacity .16s ease-out;overflow:hidden;contain:strict;
 --cf-radius:0px;--cf-fl:0px;--cf-ft:0px;--cf-fr:0px;--cf-fb:0px;--cf-mb:0px;--cf-blur:0px;--cf-tone-a:transparent;--cf-tone-b:transparent}
.megulit-cover-frame[hidden]{display:none}
.megulit-cover-frame[data-shown]{opacity:1}
body.megulit-cover-hidden .megulit-cover-frame{display:none}
.megulit-cover-frame>b{position:absolute;inset:0;background-repeat:no-repeat;will-change:background-position}
.megulit-cover-frame>i{position:absolute;inset:0;background:linear-gradient(180deg,var(--cf-tone-a),var(--cf-tone-b))}
.megulit-cover-frame>span{position:absolute;left:var(--cf-fl);right:var(--cf-fr);bottom:var(--cf-fb);top:var(--cf-ft)}
.megulit-cover-frame[data-grab]>span{pointer-events:auto;cursor:var(--mg-cursor-move,move);touch-action:none}
.megulit-cover-grips{position:fixed;left:0;top:0;width:0;height:0;z-index:21;pointer-events:none;--cf-radius:0px}
.megulit-cover-grips[hidden]{display:none}
.megulit-cover-grips>u,.megulit-cover-grips>[data-move]{position:absolute;touch-action:none;pointer-events:auto;display:grid;place-items:center}
.megulit-cover-grips>[data-move]{left:18px;top:50%;margin-top:-12px;width:24px;height:24px;cursor:var(--mg-cursor-move,move)}
.megulit-cover-grips svg{position:absolute;width:16px;height:16px;color:#fff1d5;background:#271e20dc;border-radius:50%;pointer-events:none;box-shadow:0 0 0 1px #f3ce8f88}
.megulit-cover-grips>[data-move] svg{width:22px;height:22px}
.megulit-cover-grips>:hover svg,.megulit-cover-grips>:active svg{background:#9d3143;color:white}
.megulit-cover-grips>u[data-edge=n] svg{top:1px}.megulit-cover-grips>u[data-edge=s] svg{bottom:1px}
.megulit-cover-grips>u[data-edge=w] svg{left:1px}.megulit-cover-grips>u[data-edge=e] svg{right:1px}
.megulit-cover-grips>u[data-edge=n],.megulit-cover-grips>u[data-edge=s]{left:18px;right:18px;height:12px;cursor:var(--mg-cursor-resize-ns,ns-resize)}
.megulit-cover-grips>u[data-edge=w],.megulit-cover-grips>u[data-edge=e]{top:18px;bottom:18px;width:12px;cursor:var(--mg-cursor-resize-ew,ew-resize)}
.megulit-cover-grips>u[data-edge=n]{top:0}.megulit-cover-grips>u[data-edge=s]{bottom:0}.megulit-cover-grips>u[data-edge=w]{left:0}.megulit-cover-grips>u[data-edge=e]{right:0}
.megulit-cover-grips>u[data-edge=nw],.megulit-cover-grips>u[data-edge=ne],.megulit-cover-grips>u[data-edge=sw],.megulit-cover-grips>u[data-edge=se]{width:18px;height:18px;--cf-in:calc(var(--cf-radius) * .29)}
.megulit-cover-grips>u[data-edge^=n]:not([data-edge=n]){top:var(--cf-in)}.megulit-cover-grips>u[data-edge^=s]:not([data-edge=s]){bottom:var(--cf-in)}
.megulit-cover-grips>u[data-edge$=w]:not([data-edge=w]){left:var(--cf-in)}.megulit-cover-grips>u[data-edge$=e]:not([data-edge=e]){right:var(--cf-in)}
.megulit-cover-grips>u[data-edge=nw],.megulit-cover-grips>u[data-edge=se]{cursor:var(--mg-cursor-resize-nwse,nwse-resize)}
.megulit-cover-grips>u[data-edge=ne],.megulit-cover-grips>u[data-edge=sw]{cursor:var(--mg-cursor-resize-nesw,nesw-resize)}
.megulit-cover-frame[data-dragging]{transition:none;will-change:translate}
body.megulit-cover-moved #reader-host .sentence-window.megulit-hook-reader{will-change:translate}
body.megulit-cover-moved #reader-host .sentence-window.megulit-hook-reader{translate:var(--megulit-cover-shift,0px 0px)}
.megulit-cover-frame[data-look=blend]{-webkit-mask-image:linear-gradient(90deg,transparent,#000 24px,#000 calc(100% - 24px),transparent),linear-gradient(180deg,transparent,#000 8px,#000 calc(100% - 8px),transparent);
 -webkit-mask-composite:source-in;mask-composite:intersect}
.megulit-cover-frame[data-look=blend]>i{display:none}
.megulit-cover-frame[data-look=inplace]{transition:none}
.megulit-cover-frame[data-look=inplace]>i{display:none}
.megulit-cover-frame[data-look=inplace]>b{background-size:100% 100%}
.megulit-cover-frame[data-look=blur]>b{filter:blur(var(--cf-blur)) saturate(1.15)}
.megulit-cover-frame[data-look=blur]{-webkit-mask-image:linear-gradient(180deg,transparent,#000 var(--cf-ft),#000 calc(100% - var(--cf-mb)),transparent),linear-gradient(90deg,transparent,#000 var(--cf-fl),#000 calc(100% - var(--cf-fr)),transparent);
 -webkit-mask-composite:source-in;mask-composite:intersect}
/* 2026-12-19 (owner): a drop shadow under the panel read as a dark band at its bottom, like a fault; the glass keeps only its own edge */
/* 2026-12-22 (owner: 悬浮框, 「把这个框做好看」, and unlike LunaTranslator's square dark band): 玻璃 is the frosted game picture in the
   box's colour with a warm light from its top-left and a rim that is light at the top and fades down; 和纸 is milky paper with a
   fine grain and ink-coloured text. No drop shadow (2026-12-19: one read as a dark band at the bottom, like a fault). */
.megulit-cover-frame:is([data-look=panel],[data-look=paper]){border-radius:var(--cf-radius)}
.megulit-cover-frame[data-look=panel]>b{filter:blur(var(--cf-blur)) saturate(1.45) brightness(.86)}
.megulit-cover-frame[data-look=panel]>i{border-radius:inherit;background:radial-gradient(90% 120% at 0 0,rgba(255,220,170,.1),transparent 60%),linear-gradient(180deg,rgba(255,255,255,.08),rgba(255,255,255,0) 38%),linear-gradient(180deg,var(--cf-tone-a),var(--cf-tone-b))}
.megulit-cover-frame[data-look=paper]>b{filter:blur(var(--cf-blur)) saturate(1.05) brightness(1.3)}
.megulit-cover-frame[data-look=paper]>i{border-radius:inherit;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='240' height='240'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .45 0 0 0 0 .36 0 0 0 0 .28 0 0 0 .5 0'/%3E%3C/filter%3E%3Crect width='240' height='240' filter='url(%23n)' opacity='.22'/%3E%3C/svg%3E"),linear-gradient(180deg,var(--cf-tone-a),var(--cf-tone-b))}
.megulit-cover-frame:is([data-look=panel],[data-look=paper])::after{content:"";position:absolute;inset:0;border-radius:inherit;padding:1px;pointer-events:none;
 background:linear-gradient(180deg,var(--cf-rim-a),var(--cf-rim-b) 45%,var(--cf-rim-c));-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude}
.megulit-cover-frame[data-look=panel]{--cf-rim-a:rgba(255,232,196,.42);--cf-rim-b:rgba(255,232,196,.1);--cf-rim-c:rgba(255,232,196,.16)}
.megulit-cover-frame[data-look=paper]{--cf-rim-a:rgba(255,255,255,.95);--cf-rim-b:rgba(255,255,255,.5);--cf-rim-c:rgba(150,120,90,.3)}
.megulit-cover-frame[data-edge=off]::after{display:none}
/* 和纸: the line in ink on the paper, its readings in vermilion; a word's own colour (data-inline-color) keeps its own */
body[data-cover-ink] #reader-host .megulit-hook-reader{--megulit-gal-color:#241d1a}
body[data-cover-ink] #reader-host .megulit-hook-reader .megulit-cn-output{--megulit-gal-color:#5b4a40}
body[data-cover-ink] #reader-host .megulit-hook-reader :is(.sentence-text,.sentence-text .char-token,.megulit-cn-output){-webkit-text-stroke-width:0!important;text-shadow:none!important}
body[data-cover-ink] #reader-host .megulit-hook-reader .megulit-ruby-base[data-megulit-reading]::before{-webkit-text-fill-color:#a24c38!important;-webkit-text-stroke-width:0!important;text-shadow:none!important}
body.megulit-cover-wait #reader-host .megulit-hook-reader :is(.sentence-text:not(.megulit-old-line),.megulit-cn-output){visibility:hidden!important}
body[data-cover-plain~=jp] #reader-host .megulit-hook-reader .sentence-text,body[data-cover-plain~=jp] #reader-host .megulit-hook-reader .sentence-text .char-token:not([data-inline-edge]){-webkit-text-stroke-width:0!important}
body[data-cover-plain~=cn] #reader-host .megulit-hook-reader .megulit-cn-output{-webkit-text-stroke-width:0!important}
body[data-cover-plain~=ruby] #reader-host .megulit-hook-reader .megulit-ruby-base[data-megulit-reading]::before{-webkit-text-stroke-width:0!important}
[data-cover-frame-card] .megulit-cover-looks{display:flex;gap:8px;flex-wrap:wrap}
/* 2026-12-18 (owner): a tile, square with small corners like its picture, not the menu's pill button (controls-b.js leaves it out) */
[data-cover-frame-card] .megulit-cover-looks>button[data-cover-look]{display:flex;flex-direction:column;align-items:center;gap:4px;padding:8px;min-width:96px;border-radius:6px!important;
 border:1px solid var(--mgc-glass-line,rgba(255,255,255,.16));background:transparent;color:var(--mgc-ink,inherit);font:500 13px/1.2 var(--mgc-ui,inherit);cursor:pointer;transition:background-color .16s ease,border-color .16s ease}
[data-cover-frame-card] .megulit-cover-looks>button[data-cover-look]:hover{background:var(--mgc-tint,rgba(255,255,255,.06))}
[data-cover-frame-card] .megulit-cover-looks>button[aria-selected=true]{outline:2px solid var(--megulit-picture-accent,var(--menu-accent,#e0495a));outline-offset:-2px}
[data-cover-frame-card] .megulit-cover-thumb{position:relative;display:block;width:80px;height:44px;border-radius:4px;overflow:hidden;
 background:linear-gradient(160deg,#6d86a8,#3b4f6e 55%,#2a2a3a)}
[data-cover-frame-card] .megulit-cover-thumb::before{content:"";position:absolute;left:6px;right:6px;bottom:4px;height:16px;border-radius:2px;
 background:linear-gradient(180deg,#2b2340,#1d1830);box-shadow:inset 0 0 0 1px rgba(214,180,110,.7)}
[data-cover-frame-card] .megulit-cover-thumb::after{content:"";position:absolute;left:12px;bottom:12px;width:36px;height:2px;background:#f3efe6;box-shadow:0 4px 0 rgba(243,239,230,.7)}
[data-cover-frame-card] .megulit-cover-thumb[data-look=blur]::before{left:0;right:0;bottom:0;height:24px;border-radius:0;box-shadow:none;
 background:linear-gradient(180deg,transparent,rgba(40,28,48,.85) 40%,rgba(30,20,36,.92))}
[data-cover-frame-card] .megulit-cover-thumb[data-look=paper]::before{border-radius:6px;background:linear-gradient(180deg,#fcf9f3,#efe7da);box-shadow:inset 0 0 0 1px rgba(255,255,255,.8)}
[data-cover-frame-card] .megulit-cover-thumb[data-look=paper]::after{background:#3a2e28;box-shadow:0 4px 0 rgba(90,70,60,.7)}
[data-cover-frame-card] .megulit-cover-thumb[data-look=panel]::before{border-radius:8px;background:linear-gradient(180deg,rgba(60,130,160,.9),rgba(30,90,120,.95));
 box-shadow:inset 0 0 0 1px rgba(200,240,255,.35)}
[data-cover-frame-card] [data-cover-frame-state]:empty,[data-cover-frame-card] [data-cover-look-desc]:empty{display:none}
`;
 document.head.append(style);
 const frame=document.createElement('div'),pic=document.createElement('b'),tone=document.createElement('i'),hit=document.createElement('span');
 frame.className='megulit-cover-frame';frame.setAttribute('aria-hidden','true');frame.hidden=true;hit.className='megulit-cover-frame-hit';
 /* in #reader-host beside the line: the host is fixed, so it is its own stack and a frame outside it would lie over the whole reader */
 /* 2026-12-19 (owner): the frame of 模糊背景 / 玻璃面板 is sized by its four edges and four corners while Alt+T is open */
 const edges=['n','s','w','e','nw','ne','sw','se'].map(k=>{const u=document.createElement('u');u.dataset.edge=k;return u;});
 frame.append(pic,tone,hit);const grips=document.createElement('div');grips.className='megulit-cover-grips';grips.setAttribute('aria-hidden','true');grips.hidden=true;grips.append(...edges);
 const mover=document.createElement('i');mover.dataset.move='';grips.append(mover);
 for(const el of [...edges,mover]){
  const k=el.dataset.edge,angle=({n:90,s:90,nw:45,se:45,ne:-45,sw:-45})[k]||0;
  const arrow='<path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4"/>';
  el.innerHTML='<svg viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g transform="rotate('+angle+' 12 12)">'+arrow+'</g>'+(!k?'<g transform="rotate(90 12 12)">'+arrow+'</g>':'')+'</svg>';
 }
 /* over the line (z 20): an edge under the line's first row is still taken; only the 8 px rims take the pointer */
 {const host=document.getElementById('reader-host')||document.body;host.prepend(frame);host.append(grips);}

 const prefs=()=>b.galPreferences?.()||{};
 const prof=k=>window.MeguLitProfile?.get?.('placement.'+k,null)??null;
 const gameLook=()=>LOOKS.includes(prof('coverFrameLook'))?prof('coverFrameLook'):'panel';
 const chosen=()=>{const v=prefs().coverFrameLook;return LOOKS.includes(v)?v:gameLook();};
 const glyph=()=>{const v=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--megulit-gal-jp-size'));return v>0?v:Number(prefs().japaneseSize)||34;};
 /* the dialogue box on screen (CSS px), from the positioning the reader already has */
 /* 2026-12-19 (owner, 沙耶の唄 (沙耶之歌), a full-screen page: 「遮盖模式用不了这个 NVL 游戏」): a page whose engine reports where each of its
    lines lies (KiriKiri, Ren'Py and OCR-located pages, Nitroplus engine rows; island-page.js) stacks its lines where the game draws them,
    and the frame did not show at all: it looked for the single-line reader. On such a page the frame is the page's text area, the
    largest seen while the page reader is up (so it does not grow and shrink line by line or page by page), and each line keeps its own
    place. A page with no line positions (the flow page) and the ADV-style pages (cs2) are as before. */
 /* 2026-12-22 live test (ピオフィオーレの晩鐘 -Ricordo- (晚钟物语), あやかしびと (妖人) trial, うみねこのなく頃に (海猫鸣泣之时)):
    with the embed hiding the game's text, the bridge looked for that text on screen to find the box (it found a name plate, a row
    caught in the moment before the hiding took, or nothing) and 原位换字 had it erase text that was not there (about a second of
    detection a line, then "not found"). While MeguLit hides the game's text itself (hook-panel.js gameTextHidden) the frame neither
    looks for it nor erases it: it lies where the reader lays its line, and 原位换字 is the reader's line on the game's own place. */
 /* 2026-12-23 live test (沙耶の唄 (沙耶之歌), started in learning mode): text-place lays the whole page on the places the engine gave, the
    game's own text hidden, and nothing told the frame so: it looked for that hidden text on screen, and lay empty over the reader's
    default box, then over a column of the scenery. Text laid there (placed) says itself where it is, and that the game's is hidden.
    A line whose places have not come yet is drawn nowhere (undrawn): on a page MeguLit holds, the frame stays where it was for it. */
 const undrawn=()=>document.body.classList.contains('megulit-place-game-drawn');
 const placed=()=>b.textPlacePageHeld?.()===true||document.body.matches('.megulit-placed,.megulit-place-fallback')&&!undrawn();
 const hidden=()=>b.gameTextHidden?.()===true||placed();
 const PAGE_ENGINES=new Set(['krkr','renpy','ocr','nitroplus']);let pageArea=null;
 function pagePairs(){if(!PAGE_ENGINES.has(b.islandPage?.pageEngine?.()||''))return null;
  return [...document.querySelectorAll('.megulit-island-page .megulit-island-pair')].filter(n=>!n.hidden&&/\S/.test(n.querySelector('.sentence-text')?.textContent||''));}
 /* the text of a placed page: a placed sentence fills the screen, its characters are where it is */
 function placedText(){const host=document.querySelector('.sentence-window.megulit-hook-reader'),{x,y}=applied;if(!host||undrawn())return [];
  /* the translation as far as it is written and shown, not its box (as wide as the page allows, scrolled when long) */
  const row=host.querySelector('.megulit-cn-row')?.getBoundingClientRect(),cn=[...host.querySelectorAll('.megulit-cn-output')].flatMap(e=>{const range=document.createRange();range.selectNodeContents(e);return [...range.getClientRects()];})
   .map(r=>{const top=row?Math.max(r.top,row.top):r.top,bottom=row?Math.min(r.bottom,row.bottom):r.bottom;return {left:r.left,top,right:r.right,bottom,width:r.width,height:bottom-top};});
  /* where it lies before it goes with a moved frame */
  return [...[...host.querySelectorAll('.sentence-text .char-token')].map(e=>e.getBoundingClientRect()),...cn].map(r=>({left:r.left-x,top:r.top-y,right:r.right-x,bottom:r.bottom-y,width:r.width,height:r.height}));}
 function pageText(client,on=pagePairs()){const pairs=on;if(!pairs){pageArea=null;return null;}
  const boxes=(pairs===placed?placedText():pairs.flatMap(n=>[...n.querySelectorAll('.sentence-text,.megulit-cn-output')]).map(e=>e.getBoundingClientRect())).filter(r=>r.width>0&&r.height>0);
  /* 2026-12-23 live test (沙耶の唄 (沙耶之歌), full screen and back): the area was kept in screen px and only grew, so the text measured
     in the moment between the client's change and its own stayed in it, and the frame lay over the wrong corner. It is kept in parts of
     the client: what the earlier lines took, and what this line takes now, measured anew each time. Text elsewhere on the screen starts
     it over; the next page, or a moment without places, does not. A client of another shape has its text elsewhere. */
  const shape=client.width/client.height;if(pageArea&&Math.abs(pageArea.shape/shape-1)>.01)pageArea=null;
  const shown=a=>a&&{left:client.left+a.left*client.width,top:client.top+a.top*client.height,right:client.left+a.right*client.width,bottom:client.top+a.bottom*client.height,scale:1};
  const apart=(a,z)=>a.top>z.bottom||a.bottom<z.top,join=(a,z)=>!a||apart(a,z)?z:{left:Math.min(a.left,z.left),top:Math.min(a.top,z.top),right:Math.max(a.right,z.right),bottom:Math.max(a.bottom,z.bottom)};
  if(!boxes.length)return shown(pageArea&&join(pageArea.before,pageArea.line));const g=glyph()*.5,columns=pairs===placed&&!!document.querySelector('.sentence-window.megulit-hook-reader .sentence-text.megulit-vertical:not(.megulit-old-line)'),up=pairs===placed&&!columns?g*2.2:g,beside=columns?g*2.2:g;/* readings of the first row, of the first column */
  const r={left:Math.max(client.left,Math.min(...boxes.map(x=>x.left))-g),top:Math.max(client.top,Math.min(...boxes.map(x=>x.top))-up),
   right:Math.min(client.left+client.width,Math.max(...boxes.map(x=>x.right))+beside),bottom:Math.min(client.top+client.height,Math.max(...boxes.map(x=>x.bottom))+g)};
  if(r.right<=r.left||r.bottom<=r.top)return shown(pageArea&&join(pageArea.before,pageArea.line));/* the client moved, the text not yet */
  const line={left:(r.left-client.left)/client.width,top:(r.top-client.top)/client.height,right:(r.right-client.left)/client.width,bottom:(r.bottom-client.top)/client.height};
  const text=pairs===placed?document.querySelector('.sentence-window.megulit-hook-reader .sentence-text:not(.megulit-old-line)')?.textContent||'':pairs.map(n=>n.querySelector('.sentence-text')?.textContent||'').join('\n');
  /* 2026-12-24 live test (装甲悪鬼村正 (装甲恶鬼村正)): a vertical box with a name plate has its columns begin under it, narration at the top of the
     same box. The frame kept narration's top and lay over the name. Columns that begin elsewhere start the area over */
  if(columns&&pageArea&&pageArea.text!==text&&Math.abs(line.top-pageArea.line.top)*client.height>glyph()*2)pageArea=null;
  const before=pageArea?pageArea.text===text?pageArea.before:join(pageArea.before,pageArea.line):null;pageArea={shape,text,before,line,placed:pairs===placed};
  return shown(join(before,line));}
 /* 2026-12-23 one place where the game's own px are put on the screen. A picture (what the bridge read, a place kept for the work) has
    the px of the game's client it was taken of, cw x ch. It goes on the game's client as it is now: of the same shape scaled, of
    another shape with the picture's shape kept and centred, as a game leaves bars, unless the bridge saw no bars there (the game
    fills its window). That client goes on the screen as it is shown, across and down each by its own scale: Magpie may stretch it
    (GalWindowBridge CoverBoxOnClient counts the same way back). */
 const sizeOf=c=>{const k=dpr();return {w:Math.round(c.width*k),h:Math.round(c.height*k)};},same=(a,z)=>!!a&&!!z&&a.w===z.w&&a.h===z.h;
 /* the client the bridge read last and the size it was shown at then; bars: the least it saw black at a client's sides */
 let read=null,bars=null;
 /* the game's client px: told with the layout; a bridge that does not tell: the client it read, while the game is shown as it was then */
 function game(client){const l=b.galLayoutInfo?.();if(l?.gameWidth>0&&l.gameHeight>0)return {w:l.gameWidth,h:l.gameHeight};
  const now=sizeOf(client);return read&&same(read.shown,now)?read:now;}
 function heard(m){const c=b.gameArea?.();if(!c||!(m.cw>0&&m.ch>0))return;read={w:m.cw,h:m.ch,shown:sizeOf(c)};
  if(m.bars&&m.bars.x>=0&&m.bars.y>=0)bars={w:m.cw,h:m.ch,x:same(bars,read)?Math.min(bars.x,m.bars.x):m.bars.x,y:same(bars,read)?Math.min(bars.y,m.bars.y):m.bars.y};}
 function onClient(f,r,client){
  if(!client||!r||!(f?.cw>0&&f.ch>0))return null;const g=game(client);let kx=Math.min(g.w/f.cw,g.h/f.ch),ky=kx,ox=(g.w-f.cw*kx)/2,oy=(g.h-f.ch*ky)/2;
  if(same(bars,g)&&(ox>g.w*.01&&bars.x<ox*.5||oy>g.h*.01&&bars.y<oy*.5)){kx=g.w/f.cw;ky=g.h/f.ch;ox=oy=0;}
  const sx=client.width/g.w,sy=client.height/g.h,left=client.left+(ox+r.x*kx)*sx,top=client.top+(oy+r.y*ky)*sy;
  return {left,top,right:left+r.width*kx*sx,bottom:top+r.height*ky*sy,scale:ky*sy,across:kx*sx};}
 /* 2026-12-23: where nothing tells the game's box (no area, no dialogue area: the bridge's search, or the reader's text box when it finds
    none), the place the user gave the frame is kept as it was: coverFramePlace is the frame's own box when the user moved or sized it
    (x,y,w,h in the game's client cw x ch as it was then), and coverFrameX/Y/W/H count from it. Before, they counted from whatever the search answered, so a
    frame put in its place on a scene where nothing was found jumped away on the scene where something was. With no offset and no size
    there is no place of the user's. Offsets saved without one count from the scene's box as they always did. */
 const PLACE=['X','Y','W','H'];
 function own(client=b.gameArea?.()){const p=prefs();if(!client||chosen()==='blend'||!PLACE.some(k=>Number(p['coverFrame'+k])))return null;
  /* a line drawn on the places the game gave for it is not the frame's to lay */
  if(document.body.matches('.megulit-placed,.megulit-anchored'))return null;
  const [x,y,w,h,cw,ch]=String(p.coverFramePlace||'').split(',').map(Number);
  const kept={cw,ch},r=onClient(kept,{x,y,width:w,height:h},client);if(!r)return null;
  const all=onClient(kept,{x:0,y:0,width:cw,height:ch},client);return {...r,span:{left:all.left,top:all.top,width:all.right-all.left,height:all.bottom-all.top}};}
 /* the game window the percentages count on: with a place of the user's, the game's picture in it (a full screen with bars) */
 const span=()=>rect?.own&&own()?.span||b.gameArea?.();
 function area(){
  const client=b.gameArea?.();if(!client)return null;let keep=null,mine=null;
  const ref=region=>region?b.gameReferenceRect?.(region,client):null;
  let r=ref(prof('coverFrameArea')),source='area';
  const pairs=pagePairs(),at=placed();if(!r&&pairs){const p=pageText(client);if(p){r=p;source='page';}}
  if(!r){const d=ref(b.textPlaceDialogueArea?.()||prof('dialogueArea'));if(d){const px=Math.max(12,client.width*.02),py=Math.max(8,client.height*.03);r={left:d.left-px,top:d.top-py,right:d.right+px,bottom:d.bottom+py,scale:d.scale};source='dialogue';keep=r;}}
  /* placed text with no box told: one panel about all of it (nothing of the game's shows there to be covered line by line) */
  if(!r&&at){const p=pageText(client,placed);if(!p)return null;r=p;source='placed';}
  if(!r&&!(found&&!hidden()&&found.page===true)&&(mine=own(client))){r=mine;source='box';}
  if(!r&&found&&!hidden()&&(r=onClient(found,found,client))){source='found';
   /* the game's own rows stay under the frame, however wide they run */
   const rows=(Array.isArray(found.lines)?found.lines:[]).map(l=>onClient(found,l,client)).filter(Boolean),g=glyph()*.5;
   if(rows.length)keep={left:Math.min(...rows.map(l=>l.left))-g,right:Math.max(...rows.map(l=>l.right))+g};}
  if(!r){const p=prefs(),num=(v,d)=>Number.isFinite(Number(v))?Number(v):d,x=num(p.x,4),y=num(p.y,70),w=num(p.width,92),h=num(p.height,27);
   r={left:client.left+client.width*x/100,top:client.top+client.height*y/100,right:client.left+client.width*Math.min(100,x+w)/100,bottom:client.top+client.height*Math.min(100,y+h)/100,scale:1};source='box';
   /* 2026-12-24 live test (WHITE ALBUM2 (白色相簿2)): a row the game breaks itself is never wrapped and ran out of the frame's side, the
      translation laid above for want of room under the line was outside it. The frame takes in what the line really covers */
   if(chosen()!=='blend'){const all=placedText().filter(t=>t.width>0&&t.height>0),g=glyph();if(all.length){
    const l=Math.min(...all.map(t=>t.left)),t=Math.min(...all.map(t=>t.top)),e=Math.max(...all.map(t=>t.right)),d=Math.max(...all.map(t=>t.bottom));
    if(l<r.left)r.left=l-g*.6;if(t<r.top)r.top=t-g*.6;if(e>r.right)r.right=e+g*.6;if(d>r.bottom)r.bottom=d+g*.3;}}}
  const clientBottom=client.top+client.height;let bottom=Math.min(r.bottom,clientBottom);
  /* found from the text, not drawn for the box: keep the game's bottom button rows clear */
  /* 2026-12-22 live test (ピオフィオーレの晩鐘 -Ricordo- (晚钟物语)): the box's third row lies lower than that, and the frame's bottom
     edge ran across it. A box found or told shorter than the reader's line did the same with no button rows at all. The frame never ends above the line it carries (原位换字 shows no frame of its own: there the box is only
     where the bridge reads, and the line takes the game's size from the bridge's answer, so it never sizes what is read). */
  if(source!=='area'&&source!=='placed'){const rows=Number(prof('translationButtonRows')),cut=rows>0?clientBottom-rows*glyph():Infinity;
   bottom=Math.max(mine?bottom:Math.min(bottom,cut),chosen()==='blend'?-Infinity:Math.min(clientBottom,lineBottom()));}
  const left=Math.max(client.left,r.left),top=Math.max(client.top,r.top),right=Math.min(client.left+client.width,r.right);
  if(right-left<40||bottom-top<16)return null;
  const told=prof('coverFrameRadius'),radius=told==null&&source==='placed'?Math.min(glyph(),(bottom-top)*.24):told;
  return {left:Math.round(left),top:Math.round(top),width:Math.round(right-left),height:Math.round(bottom-top),source,own:!!mine,keep,page:source==='page'||source==='found'&&found.page===true,perLine:source==='found'&&found.perLine===true,
   radius:radius==null?null:radius*(r.scale||1),share:(right-left)*(bottom-top)/Math.max(1,client.width*client.height)};
 }
 /* the bottom of the reader's Japanese on screen, with a little room (the game's box keeps some under its last row) */
 function lineBottom(){if(placed()){const all=placedText().filter(r=>r.height>0);return all.length?Math.max(...all.map(r=>r.bottom))+glyph()*.3:-Infinity;}
  const r=document.querySelector('.sentence-window.megulit-hook-reader .sentence-text:not(.megulit-old-line)')?.getBoundingClientRect();
  /* where the line lies before it goes with a moved frame */
  return r&&r.height>0?r.bottom-(lastShift?.y||0)+glyph()*.3:-Infinity;}
 /* Shown while there is a line of the reader's in the dialogue (the hook reader is visible and holds text); a short gap between two
    lines does not take it away, so it never flickers from line to line. */
 function wanted(){
  const p=prefs();if(p.coverFrame!==true||p.display==='none')return false;
  const body=document.body;
  if(!body.classList.contains('megulit-gal-bound')||!body.classList.contains('megulit-ui-translation'))return false;
  if(body.matches('.megulit-cover-hidden,.megulit-dialog-hidden,.megulit-choice-only,.megulit-place-gone,.megulit-place-garbled,.megulit-line-unreadable'))return false;
  const host=document.querySelector('.sentence-window.megulit-hook-reader');
  {const pairs=pagePairs();if(pairs)return pairs.length>0;}
  if(!host||host.closest('[hidden]')||typeof host.checkVisibility==='function'&&!host.checkVisibility({visibilityProperty:true}))return false;
  return /\S/.test(host.querySelector('.sentence-text:not(.megulit-old-line)')?.textContent||'')||/\S/.test(host.querySelector('.megulit-cn-output')?.textContent||'');
 }
 let drag=null,lastShift=null,found,rect=null,sceneRect=null,look='panel',lastWanted=0,leaving=0,live=null,plate=null,stale=false,tint=null,dark=null,sampleAt=0,sampling=false,note='',asked='',askedOf='';
 /* 原位换字: the bridge's answer for a line (GameTextMask.InPlace): {for: the line it read, patch (client device px, png), rows, size,
    pitch, colour, refine} or {for, none} when it found no rows of the line */
 let inplace=null;
 const dpr=()=>Number(devicePixelRatio)||1;
 /* a page: a frame over most of the game, or a page of text the bridge found (NVL, the game adds its lines to it) */
 const isPage=r=>!!r&&(r.share>PAGE_SHARE&&r.source!=='placed'||r.page===true),page=()=>isPage(rect);
 /* 2026-12-18 NVL: on a found page the bridge finds each line's own rows on the game's picture (GameTextMask.CoverFind) and answers
    every line with the line it read (source). While it reads every line (perLine: a page, or maybe one, as on a page's first line),
    a new line is not drawn over the line before it until the bridge has answered for it (where the reader would otherwise lie for
    that moment): it waits, hidden, and comes in on its own rows. A box (ADV) is read once per scene and its lines never wait. An
    answer for the line before (still on its way when this one came) is not this line's. */
 let line='',before=null,waiting=false;
 function watch(){const now=b.sourceText||'';if(now!==line){before=line;line=now;waiting=true;}}
 /* 模糊背景 fades into the game on every side that is not the game's own edge: the top and the sides outward, so the box itself
    stays fully covered; the bottom inward, because what lies under a dialogue box is mostly the game's own buttons. */
 function fades(){
  if(look!=='blur'||!rect||page())return {l:0,t:0,r:0,b:0,mb:0};const c=b.gameArea?.()||{left:0,top:0,width:innerWidth,height:innerHeight};
  const top=Math.round(Math.min(64,rect.height*.4)),side=Math.round(Math.min(56,rect.height*.35)),room=(a,z)=>a-z>2;
  const l=room(rect.left,c.left)?side:0,r=room(c.left+c.width,rect.left+rect.width)?side:0,t=room(rect.top,c.top)?top:0;
  const free=room(c.top+c.height,rect.top+rect.height);
  return {l,t,r,b:0,mb:free?Math.round(Math.min(36,rect.height*.17)):0};
 }
 /* 玻璃面板 without the game box's own shape (no placement.coverFrameRadius): a rounded panel inside the game with some room,
    not a bar from edge to edge */
 function capsule(r){
  if(r.radius!=null)return r;const c=b.gameArea?.();if(!c)return r;
  const center=r.left+r.width/2,width=Math.min(r.width,c.width*.82);let left=Math.max(r.left,c.left+c.width*.05,center-width/2),right=Math.min(r.left+r.width,c.left+c.width*.95,left+width);
  /* never narrower than the text the box was told or found with (both sides, so it stays centred); the user's own box as it was given */
  if(r.own){left=r.left;right=r.left+r.width;}
  else if(r.keep){const out=Math.max(0,left-r.keep.left,r.keep.right-right);left=Math.max(r.left,left-out);right=Math.min(r.left+r.width,right+out);}
  const bottom=Math.min(r.top+r.height,c.top+c.height*.975),height=Math.round(bottom-r.top);
  return {...r,left:Math.round(left),width:Math.round(right-left),height,radius:Math.max(14,Math.min(height,right-left)*.24)};
 }
 const glassy=v=>v==='panel'||v==='paper';
 const frost=()=>{const v=Number(prefs().coverFrameFrost);return Number.isFinite(v)?Math.max(0,Math.min(48,v)):PANEL_BLUR;};
 const blurPx=()=>look==='blur'?Math.max(8,Math.min(48,Number(prefs().coverFrameBlur)||24)):glassy(look)?frost():0;
 /* the user's corner (coverFrameCorner, px) over the game box's shape or the rounded panel; 0 = those */
 const corner=()=>{const v=Number(prefs().coverFrameCorner);return glassy(look)&&v>0?Math.min(48,v):rect?.radius??PANEL_RADIUS;};
 const pad=()=>Math.ceil(blurPx()*2);
 /* writes only what changed: the hit-region reporter and the glass observer watch style and class mutations */
 const css=(el,k,v)=>{if(el.style.getPropertyValue(k)!==v){if(v)el.style.setProperty(k,v);else el.style.removeProperty(k);}};
 const data=(k,v)=>{if(frame.dataset[k]!==v)frame.dataset[k]=v;};
 /* a page of full-screen text: the reader's lines (rows, or columns when vertical), merged per line, with some room */
 function lines(){
  const host=document.querySelector('.sentence-window.megulit-hook-reader');if(!host)return [];
  const first=host.querySelector('.sentence-text'),vertical=!!first&&getComputedStyle(first).writingMode.startsWith('vertical'),out=[];
  const pairs=pagePairs(),els=pairs?pairs.flatMap(n=>[...n.querySelectorAll('.sentence-text,.megulit-cn-output')]):[...host.querySelectorAll('.sentence-text')];
  for(const el of els){const range=document.createRange();range.selectNodeContents(el);
   for(const r of range.getClientRects()){if(r.width<1||r.height<1)continue;
    const same=out.find(x=>vertical?Math.min(x.r,r.right)-Math.max(x.l,r.left)>Math.min(x.r-x.l,r.width)*.5:Math.min(x.b,r.bottom)-Math.max(x.t,r.top)>Math.min(x.b-x.t,r.height)*.5);
    if(same){same.l=Math.min(same.l,r.left);same.t=Math.min(same.t,r.top);same.r=Math.max(same.r,r.right);same.b=Math.max(same.b,r.bottom);}else out.push({l:r.left,t:r.top,r:r.right,b:r.bottom});}}
  return out;
 }
 /* 2026-12-18 live test (euphoria, the typewriter on): the patch took the game's whole line away at once while the reader typed its
    own line out over about 1.3 s, so the part not typed yet was an empty box. The patch goes with the typing: a row of the game's
    text is covered as far as the reader's line has typed into it (each character of the reader's line to the row it lies on), the
    rest of the game's line shows until the reader's own comes over it. Typed out, the whole patch shows. */
 function typedClip(){
  const sentence=document.querySelector('.sentence-window.megulit-hook-reader .sentence-text:not(.megulit-old-line)'),client=b.gameArea?.();
  const rows=Array.isArray(inplace?.rows)?inplace.rows.filter(r=>r&&r.height>0):[];
  if(!sentence||!client||!rows.length||!sentence.querySelector('.megulit-typewriter-pending'))return '';
  const bands=rows.map(r=>onClient(inplace,r,client)).filter(Boolean).map(r=>({top:r.top-rect.top,bottom:r.bottom-rect.top,typed:0,pending:false,any:false})).sort((a,z)=>a.top-z.top);
  const middle=band=>(band.top+band.bottom)/2;
  for(const token of sentence.querySelectorAll('.char-token')){const r=token.getBoundingClientRect();if(!r.width||!r.height)continue;
   const y=(r.top+r.bottom)/2-rect.top,band=bands.reduce((a,z)=>Math.abs(middle(z)-y)<Math.abs(middle(a)-y)?z:a);
   band.any=true;if(token.closest('.megulit-typewriter-pending'))band.pending=true;else band.typed=Math.max(band.typed,r.right-rect.left);}
  let parts='';
  bands.forEach((band,i)=>{
   const top=i?Math.round((bands[i-1].bottom+band.top)/2):0,bottom=i<bands.length-1?Math.round((band.bottom+bands[i+1].top)/2):Math.round(rect.height);
   const right=band.any&&!band.pending?Math.round(rect.width):Math.min(Math.round(rect.width),Math.round(band.typed>0?band.typed+2:0));
   if(right>0&&bottom>top)parts+='M0 '+top+'h'+right+'v'+(bottom-top)+'h'+(-right)+'Z';});
  return parts?"path('"+parts+"')":'inset(50%)';
 }
 /* typewriter.js: each step of the reader's typing */
 window.__megulitRevealStep=element=>{if(look==='inplace'&&rect&&!frame.hidden&&element?.closest?.('.megulit-hook-reader'))css(frame,'clip-path',typedClip());};
 function clip(){
  if(look==='inplace')return typedClip();
  if(!page())return '';const g=glyph()*.3;
  const parts=lines().map(x=>{const l=Math.round(Math.max(0,x.l-g-rect.left)),t=Math.round(Math.max(0,x.t-g-rect.top)),w=Math.round(Math.min(rect.width,x.r+g-rect.left))-l,h=Math.round(Math.min(rect.height,x.b+g-rect.top))-t;
   return w>0&&h>0?'M'+l+' '+t+'h'+w+'v'+h+'h'+(-w)+'Z':'';}).join('');
  return parts?"path('"+parts+"')":'inset(50%)';
 }
 function place(){
  /* an edge being pulled lays the frame itself until release */
  if(drag?.size)return;
  const e=fades(),p=pad();
  css(frame,'left',(rect.left-e.l)+'px');css(frame,'top',(rect.top-e.t)+'px');css(frame,'width',(rect.width+e.l+e.r)+'px');css(frame,'height',(rect.height+e.t+e.b)+'px');
  for(const k of ['l','t','r','b','mb'])css(frame,'--cf-'+(k==='mb'?'mb':'f'+k),e[k]+'px');css(frame,'--cf-blur',blurPx()+'px');
  css(frame,'--cf-radius',Math.round(Math.max(0,Math.min(rect.height/2,rect.width/2,corner())))+'px');data('edge',prefs().coverFrameEdge===false?'off':'on');
  css(pic,'inset',(-p)+'px');css(frame,'clip-path',clip());data('page',String(page()));grip();
 }
 const rgba=(c,a)=>'rgba('+c.map(v=>Math.round(Math.max(0,Math.min(255,v)))).join(',')+','+a.toFixed(3)+')';
 const hex=c=>'#'+c.map(v=>Math.round(Math.max(0,Math.min(255,v))).toString(16).padStart(2,'0')).join('');
 const fromHex=h=>/^#[0-9a-f]{6}$/i.test(h||'')?[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)):null;
 /* the bridge's pictures are in the game's client pixels; on this page they lie at the client's place (device px) */
 function pictureArea(p,box){const r=p&&box?onClient(p,box,b.gameArea?.()):null,k=dpr();return r?{x:r.left*k,y:r.top*k,w:(r.right-r.left)*k,h:(r.bottom-r.top)*k}:null;}
 const plateArea=()=>pictureArea(plate,plate?.box),inplaceArea=()=>pictureArea(inplace,inplace?.patch);
 /* the client the bridge read; a message without it: the client as it is shown */
 const readOn=m=>{const c=b.gameArea?.(),k=dpr();return m.cw>0&&m.ch>0?{cw:m.cw,ch:m.ch}:{cw:(c?.width||1)*k,ch:(c?.height||1)*k};};
 function paint(){
  if(!rect)return;const src=look==='inplace'?inplace?.patch&&{url:inplace.url,area:inplaceArea()}:look==='blend'?plate&&{url:plate.url,area:plateArea()}:live,e=fades(),p=pad(),k=dpr();
  if(src?.area){css(pic,'background-image',src.url);css(pic,'background-size',(src.area.w/k)+'px '+(src.area.h/k)+'px');
   css(pic,'background-position',(src.area.x/k-(rect.left-e.l-p))+'px '+(src.area.y/k-(rect.top-e.t-p))+'px');}
  else if(pic.style.backgroundImage)pic.style.removeProperty('background-image');
  const pr=prefs();
  if(look==='blur'){const d=Math.max(0,Math.min(80,Number(pr.coverFrameDim)))/100,c=dark||[22,14,24];
   css(frame,'--cf-tone-a',rgba(c,Math.min(.95,d*.72+.08)));css(frame,'--cf-tone-b',rgba(c,Math.min(.97,d+.12)));}
  else if(look==='panel'){const c=fromHex(pr.coverFrameTint)||tint||[34,46,60],a=Math.max(40,Math.min(100,Number(pr.coverFrameAlpha)||80))/100;
   /* without a picture under it the glass would show the game's text: the colour alone then covers fully */
   const full=src?a:1;css(frame,'--cf-tone-a',rgba(c,full*.78));css(frame,'--cf-tone-b',rgba(c.map(v=>v*.82),full*.94));}
  else if(look==='paper'){const a=Math.max(40,Math.min(100,Number(pr.coverFrameAlpha)||80))/100,full=src?a:1;
   css(frame,'--cf-tone-a',rgba([253,250,244],full));css(frame,'--cf-tone-b',rgba([246,240,229],Math.min(1,full*1.05)));}
 }
 /* the colour of the box: the mean of the picture inside the frame, the bright pixels (the game's text) left out */
 function decode(url){return new Promise(resolve=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>resolve(null);img.src=url.slice(5,-2);});}
 async function sample(){
  if(sampling||!live||!rect||performance.now()-sampleAt<2000)return;sampling=true;sampleAt=performance.now();const src=live;
  try{const img=await decode(src.url);if(!img||!rect)return;const k=dpr(),w=32,h=12,c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d',{willReadFrequently:true});
   g.drawImage(img,(rect.left*k-src.area.x)*img.naturalWidth/src.area.w,(rect.top*k-src.area.y)*img.naturalHeight/src.area.h,rect.width*k*img.naturalWidth/src.area.w,rect.height*k*img.naturalHeight/src.area.h,0,0,w,h);
   const d=g.getImageData(0,0,w,h).data;let n=0,sum=[0,0,0];
   for(let i=0;i<d.length;i+=4){const l=(d[i]*.299+d[i+1]*.587+d[i+2]*.114)/255;if(l>.72)continue;sum[0]+=d[i];sum[1]+=d[i+1];sum[2]+=d[i+2];n++;}
   if(!n)return;const mean=sum.map(v=>v/n),grey=mean[0]*.299+mean[1]*.587+mean[2]*.114;
   /* the glass takes the box's hue a step richer than its mean, which a translucent box over the scene greys out */
   tint=mean.map(v=>(grey+(v-grey)*1.6)*.74);dark=mean.map(v=>v*.42);paint();}
  finally{sampling=false;}
 }
 /* background.js: the latest glass read (device px relative to this page) */
 b.coverFramePicture=(a,url)=>{if(!a||!url){live=null;return;}live={area:{x:a.x,y:a.y,w:a.w,h:a.h},url};if(frame.hidden||!rect)return;sample();paint();};
 /* the bridge (GameTextMask.Cover, sent when a line arrives): the empty box's picture when another is shown, and whether the
    picture around the game's text still matches it */
 b.coverPlate=m=>{
  if(!m||m.clear){plate=null;stale=false;inplace=null;tick();return;}
  watch();heard(m);
  /* 原位换字: the patch for the line on screen (an answer for the line before is dropped); the refined patch (stage 2) replaces it */
  if('inplace' in m){if(typeof m.source==='string'&&m.source===line){const a=m.inplace;
    inplace=a&&a.width>0&&a.height>0&&a.png?{for:m.source,...readOn(m),patch:{x:a.x,y:a.y,width:a.width,height:a.height},url:'url("data:image/png;base64,'+a.png+'")',rows:Array.isArray(a.rows)?a.rows:[],
     size:Number(a.size)||0,pitch:Number(a.pitch)||0,color:Array.isArray(a.color)?a.color:null,refine:String(a.refine||'none'),stage:a.stage|0}:{for:m.source,none:true,reason:String(m.reason||'')};}
   tick();return;}
  if(typeof m.source==='string'&&(m.source===line||m.source!==before))waiting=false;
  if(found!==undefined&&!('located' in m)&&!('plate' in m)&&!('message' in m)){tick();return;}
  /* where the bridge found the box (client device px of a picture cw x ch); its first answer, found or not, lets the frame show */
  if('located' in m||found===undefined){const f=m.located;found=f&&f.width>0&&f.height>0?scene(found,wide({...f,cw:m.cw,ch:m.ch})):null;if('located' in m){tick();return;}}
  if(m.plate===false)plate=null;
  else if(m.jpeg)plate={url:'url("data:image/jpeg;base64,'+m.jpeg+'")',...readOn(m),box:{x:m.x,y:m.y,width:m.width,height:m.height}};
  stale=m.stale===true;tick();
 };
 /* 2026-12-19 live test (owner, 素晴らしき日々～不連続存在～ (美好的每一天～不连续的存在～)): a box found from the text on screen
    is as wide as what was on screen when it was read: on a scene whose first line was short the frame was a small block, the next
    longer line ran out of it onto the game's own text, and it changed size from scene to scene. A dialogue box lies across the
    middle of the game, so a box found in a row (not a page, not a column of vertical text) reaches as far from the right edge as
    it does from the left. */
 /* 2026-12-19 live test (owner, WHITE ALBUM2 (白色相簿2)): the box found ends with the last row of text read then, so the blurred
    frame's bottom (it fades inward there) lay across that row, and a later line of the scene with a row more ran out under it: the
    game's last row showed through like a ghost. A box that ends where its text ends (the bridge could not follow the box's own
    colour past it: a patterned box) in the lower half of the game reaches down to the game's bottom (the game's buttons there stay
    clear: placement.translationButtonRows); a box found to its own edge stays as found. */
 function wide(f){if(f.page===true||f.perLine===true||!(f.cw>0)||f.width<f.height)return f;
  const margin=Math.max(0,Math.min(f.x,f.cw-(f.x+f.width))),rows=Array.isArray(f.lines)?f.lines.filter(r=>r&&r.height>0):[];
  const last=rows.length?Math.max(...rows.map(r=>r.y+r.height)):-1,size=rows.length?Math.max(...rows.map(r=>r.height)):0;
  const tight=rows.length>0&&last>=f.y+f.height-Math.max(4,size*.25),low=f.ch>0&&f.y+f.height/2>f.ch/2;
  return {...f,x:margin,width:f.cw-margin*2,...(tight&&low?{height:f.ch-f.y}:{})};}
 /* 2026-12-19 (owner: the frame changed size from line to line): a box read again where the box before it was (the same dialogue box,
    the same scene) keeps the largest extent seen on it, so a line with fewer rows does not shrink the frame; a box elsewhere (another
    scene, the box moved), a page or a column of vertical text starts over */
 function scene(old,f){const row=x=>x&&x.page!==true&&x.perLine!==true&&x.width>=x.height;
  if(!row(old)||!row(f)||old.cw!==f.cw||old.ch!==f.ch||Math.abs(old.x-f.x)>f.cw*.02||Math.abs(old.y-f.y)>f.ch*.04)return f;
  const x=Math.min(old.x,f.x),y=Math.min(old.y,f.y);
  return {...f,x,y,width:Math.max(old.x+old.width,f.x+f.width)-x,height:Math.max(old.y+old.height,f.y+f.height)-y};}
 /* what the bridge reads (client device px): the box's picture for 像游戏原框, and where the box is on a game without its area; once
    the bridge has found the box, the box sent here is its own and a new one does not start its reads over */
 function ask(withPlate,locate,erase=false){
  const client=b.gameArea?.(),k=dpr();let on=withPlate||locate||erase;if(on&&(!client||!rect))on=false;
  const box=on?{x:Math.round((rect.left-client.left)*k),y:Math.round((rect.top-client.top)*k),width:Math.round(rect.width*k),height:Math.round(rect.height*k)}:{x:0,y:0,width:0,height:0};
  /* of: the size the game is shown at, for which the box is; the bridge reads a game switched to another size once it has the box for
     it (GameTextMask.Cover). On the size alone what it read before stays until it answers */
  const of=on?sizeOf(client):{w:0,h:0},ofKey=on?of.w+'x'+of.h:'';
  const key=on?(erase?'inplace ':'')+(withPlate?'plate ':'')+(locate?'locate '+(found?'':[box.x,box.y,box.width,box.height].join(',')):[box.x,box.y,box.width,box.height].join(',')):'';
  if(key===asked&&ofKey===askedOf)return;
  if(key!==asked){plate=null;stale=false;inplace=null;}asked=key;askedOf=ofKey;
  try{window.__megulitTranslateRequest?.(JSON.stringify({type:'galCoverPlate',on,plate:on&&withPlate,locate:on&&locate,inplace:on&&erase,...box,cw:of.w,ch:of.h}));}catch{}
 }
 /* 原位换字 asks the bridge once and keeps asking while the user has it chosen: a line hidden with the game's text (a CG, the box
    hidden) does not turn the bridge's reads off, so the text check follows the text back and the models stay warm */
 const keepInPlace=()=>prefs().coverFrame===true&&chosen()==='blend'&&asked.startsWith('inplace ');
 /* background.js glassReport: the area to read for the frame (device px); none while hidden or while the box's own picture shows */
 b.coverFrameGlass=()=>{
  if(drag)return drag.glass;
  if(frame.hidden||!rect||look==='blend'||look==='inplace')return [];const k=dpr(),x=Math.round(rect.left*k),y=Math.round(rect.top*k),width=Math.round(rect.width*k),height=Math.round(rect.height*k);
  const e=fades(),[l,t,r,bt]=[e.l,e.t,e.r,e.b].map(v=>Math.round(v*k)),p=Math.round(pad()*k);
  return [{x:x-l,y:y-t,width:width+l+r,height:height+t+bt,fx:x-l-p,fy:y-t-p,fw:width+l+r+p*2,fh:height+t+bt+p*2,radius:Math.round(Math.min(rect.height/2,rect.width/2,corner())*k),blur:Math.round(blurPx()*k),dim:0,saturate:100,alpha:100,every:66}];
 };
 /* A light outline round light text is there to read it over the game's picture; on the frame there is a box under it and it only
    makes the glyphs heavier than the game's own (12-18 side by side with the game). Dropped while the frame is up; a dark outline,
    the edge colour the game draws its text with (megulit-line-edge) and a word's own edge (data-inline-edge) stay. A word's own
    colour (hook-reader.js data-inline-color) is never touched here, in any look. */
 const luma=h=>{const c=fromHex(h);return c?(.2126*c[0]+.7152*c[1]+.0722*c[2])/255:null;};
 function plain(on){
  const p=prefs(),light=h=>(luma(h)??0)>.6,text=on&&p.textGradient!==true&&light(p.textColor)&&!document.body.classList.contains('megulit-line-edge');
  const v=text?[['jp',p.japaneseOutlineColor],['cn',p.chineseOutlineColor],['ruby',p.rubyOutlineColor]].filter(([,c])=>light(c)).map(([k])=>k).join(' '):'';
  if((document.body.dataset.coverPlain||'')!==v){if(v)document.body.dataset.coverPlain=v;else delete document.body.dataset.coverPlain;}
  const ink=on&&look==='paper'&&p.textGradient!==true;if(ink!==('coverInk' in document.body.dataset)){if(ink)document.body.dataset.coverInk='';else delete document.body.dataset.coverInk;}
 }
 /* a patch is a picture of one moment: it goes at once, without the fade */
 function hideNow(){if(frame.hidden)return;delete frame.dataset.shown;frame.hidden=true;rect=null;window.__megulitHitRegionsRefresh?.(true);}
 /* 原位换字: the reader's line in the game's glyph size, pitch and colour (on the body, over the user's own on the root) */
 /* 2026-12-19 live test (owner, WHITE ALBUM2 (白色相簿2)): the line was wider and its rows closer than the game's: a game's
    characters stand closer than its glyphs are tall (WHITE ALBUM2: 25 px ink, 26.5 px apart), so the spacing is the pitch less
    the size, below zero too, and the rows are as far apart as the game's own rows (42 px there, the reader's own 37) */
 const GAME_TEXT=['--megulit-gal-jp-size','--megulit-gal-jp-spacing','--megulit-gal-color','--megulit-gal-read-color','--megulit-gal-line-height','--megulit-gal-ruby-line-height'];
 function gameText(a,scale=1/dpr(),across=scale){
  const st=document.body.style;
  if(!a||!(a.size>0)){for(const v of GAME_TEXT)if(st.getPropertyValue(v))st.removeProperty(v);return;}
  const c=a.color&&a.color.length===3?'rgb('+a.color.map(v=>Math.round(Math.max(0,Math.min(255,v)))).join(',')+')':'';
  /* px on the page: a game stretched by Magpie has its characters further apart than it has them tall */
  const spacing=a.pitch>0?Math.max(-a.size*.45*scale,a.pitch*across-a.size*scale):0;
  css(document.body,'--megulit-gal-jp-size',(a.size*scale).toFixed(1)+'px');css(document.body,'--megulit-gal-jp-spacing',spacing.toFixed(1)+'px');
  css(document.body,'--megulit-gal-color',c);css(document.body,'--megulit-gal-read-color',c);
  /* the step from row to row: the ink of a row reaches up or down a little further on some rows (a long stroke, the box's own light
     under it), so its tops and its bottoms both count, the middle of them */
  const rows=(Array.isArray(a.rows)?a.rows:[]).filter(r=>r&&r.height>0).sort((x,y)=>x.y-y.y);
  const steps=rows.slice(1).flatMap((r,i)=>[r.y-rows[i].y,r.y+r.height-rows[i].y-rows[i].height]).sort((x,y)=>x-y),n=steps.length;
  const step=n?(steps[(n-1)>>1]+steps[n>>1])/2:0,lh=step>a.size?(step/a.size).toFixed(3):'';
  css(document.body,'--megulit-gal-line-height',lh);css(document.body,'--megulit-gal-ruby-line-height',lh);
 }
 function show(){if(frame.hidden){frame.hidden=false;leaving=0;requestAnimationFrame(()=>{if(!frame.hidden)frame.dataset.shown='';window.__megulitHitRegionsRefresh?.(true);});}
  else if(!('shown' in frame.dataset)){frame.dataset.shown='';leaving=0;}}
 function hide(){if(frame.hidden)return;if('shown' in frame.dataset){delete frame.dataset.shown;leaving=performance.now();window.__megulitHitRegionsRefresh?.(true);return;}
  if(performance.now()-leaving>=180){frame.hidden=true;rect=null;window.__megulitHitRegionsRefresh?.(true);}}
 function tick(){
  if(drag){if(!bound?.card?.closest('[open]'))drag.cancel();return;}
  document.body.classList.toggle('megulit-cover-frame-on',prefs().coverFrame===true&&prefs().display!=='none');
  const now=performance.now(),want=wanted();resized();if(want)lastWanted=now;else if(prefs().coverFrame!==true)lastWanted=0; /* turned off: at once, not after the gap between two lines */
  watch();
  const shown=look==='inplace'&&!frame.hidden;
  const next=want||!frame.hidden&&!shown&&now-lastWanted<HIDE_MS?area():null;
  /* 原位换字: blend off a page; the line waits for its own patch */
  const onPage=isPage(next),erase=!!next&&chosen()==='blend'&&!onPage&&!hidden(),answer=erase&&inplace&&inplace.for===line?inplace:null;
  const hold=!!next&&(next.perLine&&waiting&&!erase||erase&&!answer);
  document.body.classList.toggle('megulit-cover-wait',hold);
  if(!want&&(frame.hidden||shown||now-lastWanted>=HIDE_MS)){moved(null);if(shown)hideNow();else hide();if(!keepInPlace())ask(false,false);plain(false);gameText(null);if(prefs().coverFrame!==true)follow(null);cardState();return;}
  if(!next){moved(null);hide();ask(false,false);plain(false);gameText(null);follow(null);cardState();return;}
  /* 原位换字 while MeguLit hides the game's text: nothing of the game's to erase, the reader's line is already in its place */
  if(chosen()==='blend'&&!onPage&&hidden()){rect=next;look='inplace';note='';ask(false,false);hideNow();plain(false);gameText(null);follow(null);data('look',look);data('wanted','blend');data('note',note);cardState();return;}
  const locate=(next.source==='found'||next.source==='box')&&!hidden();
  if(erase&&!answer){rect=next;ask(false,locate,true);hideNow();plain(false);gameText(null);follow(null);note='';data('wanted','blend');cardState();return;}
  if(locate&&found===undefined&&!erase&&!next.own||hold){rect=next;ask(hold&&chosen()==='blend',true);hide();plain(false);cardState();return;}
  rect=next;const want2=chosen();
  if(erase){ask(false,locate,true);
   /* 2026-12-19 live test (owner, WHITE ALBUM2 (白色相簿2)): 原位换字 showed a blurred plate over the box: a line the bridge had no
      patch for (no rows found, or no picture while Alt+T read the game for its glass) and a textured box without a GPU went to the
      blurred look. 原位换字 is the erased rows and MeguLit's line on them, nothing else, never 模糊背景's plate: with no rows found
      the line is not replaced (the reader's line as with the frame off, and the card says why); without a GPU the fast fill stays */
   if(answer.none){look='inplace';note='noRows';hideNow();plain(false);gameText(null);follow(null);data('look',look);data('wanted',want2);data('note',note);cardState();return;}
   look='inplace';note=answer.refine==='blur'?'cpuFill':'';{const a=onClient(answer,answer.patch,b.gameArea?.());
    if(a)rect={...next,left:a.left,top:a.top,width:a.right-a.left,height:a.bottom-a.top,radius:null,box:Math.max(next.top+next.height,a.bottom)};gameText(answer,a?.scale,a?.across);}}
  /* the bridge reads the box where the user put it */
  else{if(next.own)rect=laid(next).rect;ask(want2==='blend',locate);rect=next;gameText(null);
   /* 原位换字 on a page: the game's empty box laid over it (像游戏原框), and while there is none (or it no longer matches) nothing */
   if(want2==='blend'&&(!plate||stale)){look='blend';note=plate?'stale':'noPlate';hideNow();plain(false);follow(null);data('look',look);data('wanted',want2);data('note',note);cardState();return;}
   look=want2;note='';}
  const {scene,sized,s,rect:last}=look==='inplace'?{scene:rect,sized:null,s:null,rect}:laid(rect);
  sceneRect=scene;rect=last;moved(s);
  data('look',look);data('wanted',want2);data('note',note);
  place();paint();
  follow(look==='inplace'?inplaceRows(next,answer):next.source==='page'||next.source==='placed'?null:sized?boxOf(sized):next.own?boxOf(scene):next.source==='found'?next:next.source==='box'&&glassy(look)?{...boxOf(scene),sideways:true}:null);if(want)show();plain(true);cardState();
 }
 /* 2026-12-19 (owner): the frame of 模糊背景 / 玻璃面板 goes where the user puts it (coverFrameX/Y, % of the game window: dragged
    while Alt+T is open, or its two sliders; both are the same two fields), and the reader's line goes with it. 原位换字 lies on the
    game's own rows and a page is covered line by line on them: neither moves. */
 function shift(r,sized){const p=prefs(),c=span();if(!c||r.source==='placed'||chosen()==='blend'||page())return null;
  const v=k=>Math.max(-50,Math.min(50,Number(p[k])||0)),x=v('coverFrameX'),y=v('coverFrameY');if(!x&&!y&&!sized)return null;
  const s=inGame(r,Math.round(c.width*x/100),Math.round(c.height*y/100),c);return s.x||s.y?s:null;}
 /* the frame stays on the game, whole: a move ends at the game's edge, with the whole line still in sight, and a size the user gave
    that reaches past an edge from where the box is (it grows about the box's middle) lies against that edge */
 function inGame(r,x,y,c=span()){const hold=(v,a,z)=>Math.max(a,Math.min(z,v));
  return c&&r?{x:Math.round(hold(x,c.left-r.left,c.left+c.width-r.left-r.width)),y:Math.round(hold(y,c.top-r.top,c.top+c.height-r.top-r.height))}:{x,y};}
 /* where the frame of the three plates goes from the scene's box: its shape, the user's size, the user's place */
 function laid(r){const scene=glassy(chosen())&&!page()?capsule(r):r,sized=size(scene),at=sized||scene,s=shift(at,!!sized);
  return {scene,sized,s,rect:s?{...at,left:at.left+s.x,top:at.top+s.y}:at};}
 /* the reader's own page is laid anew on a client of another size: its area starts over (text on the game's places goes with the client) */
 let clientSize='';
 function resized(){const c=b.gameArea?.(),now=c?Math.round(c.width)+'x'+Math.round(c.height):'';if(!now||now===clientSize)return;if(!pageArea?.placed)pageArea=null;clientSize=now;}
 /* the first move or size the user gives on a scene whose box was searched for: the frame's box there becomes the work's */
 function keepPlace(card){const c=b.gameArea?.(),r=sceneRect,f=card?.querySelector('[name=galCoverFramePlace]');
  if(!f||!c||!r||!rect||rect.own||page()||!['found','box'].includes(rect.source)||document.body.matches('.megulit-placed,.megulit-anchored'))return;
  const g=game(c),x=g.w/c.width,y=g.h/c.height;put(f,[(r.left-c.left)*x,(r.top-c.top)*y,r.width*x,r.height*y,g.w,g.h].map(Math.round).join(','));}
 /* the size the user gave the frame by its edges (coverFrameW/H, % of the game window, 0 = the scene's own): it wins over every
    scene's box, about the same middle, so a scene changes where the frame is and not how big; the line is laid in it as in a box
    the bridge found */
 const dimension=(percent,span,automatic)=>percent?Math.round(span*percent/100):automatic;
 /* text on the game's own places (placed) stays there, and the page grows line by line: the frame is about the text, neither moved nor
    sized (moved with it, text-place measured the shifted line and put its translation over the lines above); the card says so */
 const fits=()=>rect?.source==='placed';
 function size(r){const p=prefs(),c=span();if(!c||!r||r.source==='placed'||chosen()==='blend'||page())return null;
  const v=k=>Math.max(0,Math.min(100,Number(p[k])||0)),w=v('coverFrameW'),h=v('coverFrameH');if(!w&&!h)return null;
  const W=Math.min(Math.round(c.width),dimension(w,c.width,r.width)),H=Math.min(Math.round(c.height),dimension(h,c.height,r.height));
  return {...r,left:Math.round(r.left+(r.width-W)/2),top:Math.round(r.top+(r.height-H)/2),width:W,height:H};}
 function boxOf(r){const c=b.gameArea?.();return c?{x:r.left-c.left,y:r.top-c.top,width:r.width,height:r.height,cw:c.width,ch:c.height,lines:[],shown:true}:null;}
 /* applied: the shift the line lies at now, a drag's own part in it */
 let applied={x:0,y:0};
 function moved(s){lastShift=s;if(drag)s={x:(s?.x||0)+drag.dx,y:(s?.y||0)+drag.dy};const on=!!s&&(s.x!==0||s.y!==0);applied=on?s:{x:0,y:0};if(document.body.classList.contains('megulit-cover-moved')!==on)document.body.classList.toggle('megulit-cover-moved',on);
  css(document.body,'--megulit-cover-shift',on?s.x+'px '+s.y+'px':'');}
 /* the frame takes the pointer only while Alt+T is open (a drag moves it); otherwise a click on its blank part is the game's */
 function grab(){const on=!!bound?.card?.closest('[open]')&&prefs().coverFrame===true&&chosen()!=='blend'&&!frame.hidden&&!page()&&!fits();
  if(on!==('grab' in frame.dataset)){if(on)frame.dataset.grab='';else delete frame.dataset.grab;window.__megulitHitRegionsRefresh?.(true);}grip();}
 /* the edges lie on the frame's own box (without its fades), over the line */
 function grip(){if(drag?.size)return;const on='grab' in frame.dataset&&!frame.hidden&&!!rect;if(grips.hidden===on)grips.hidden=!on;if(!on)return;
  for(const [k,v] of [['left',rect.left],['top',rect.top],['width',rect.width],['height',rect.height]])css(grips,k,Math.round(v)+'px');css(grips,'--cf-radius',frame.style.getPropertyValue('--cf-radius'));
  const c=span();if(!c||drag)return;
  for(const [k,dim] of [['W','width'],['H','height']]){
   const f=bound?.card.querySelector('[name=galCoverFrame'+k+']');if(!f||!c[dim])continue;
   if(prefs()['coverFrame'+k]){delete f.dataset.sceneSize;continue;}
   const pct=String(Math.min(100,Math.round(rect[dim]*1000/c[dim])/10));
   if(f.value!==pct)f.value=pct;
   f.dataset.sceneSize=f.value;
   const out=f.previousElementSibling;if(out&&out.value!==pct+'%')out.value=pct+'%';
  }
 }
 /* 2026-12-19 live test (owner, WHITE ALBUM2 (白色相簿2), 玻璃面板 dragged in Alt+T: 「卡爆了」, the game went black, the panel's
    edge in steps): every pointer move wrote both fields, and each of their input and change events ran Alt+T's whole preview
    (every setting read and applied again, sent to the host), the frame was laid out again, its glass read moved (the bridge read
    the game anew) and the hit region was sent anew (the overlay's window region set anew; it clips drawing too, so the panel was
    drawn in the region of a move before). A drag now only moves: the frame by translate and the line by its shift, at most once
    a frame; the window region is the whole layer for the gesture (as for a dragged Alt+T) and the glass read stays where it was,
    its picture riding along. On release the fields are written once and the frame is laid out, read and reported once. */
 /* a gesture's moves and its end, on the window as the lookup card's drag: it ends wherever the pointer is let go. The pressed pointer
    is relayed by the bridge while Windows' own hover moves (no button) still reach the page, and one of those takes an element's
    pointer capture away: 2026-12-23 live test (沙耶の唄 (沙耶之歌)), a drag that listened on its handle stood still after its first
    step and never ended, and the whole window stayed MeguLit's (no click reached the game). Alt+T closed ends it too (tick) */
 function gesture(id,move,end){const off=new AbortController(),on=fn=>e=>{if(e.pointerId===id)fn(e);};
  addEventListener('pointermove',on(move),{capture:true,signal:off.signal});for(const n of ['pointerup','pointercancel'])addEventListener(n,on(end),{capture:true,signal:off.signal});
  drag.cancel=()=>end({type:'pointercancel'});return ()=>off.abort();}
 for(const hit of [frame.querySelector('span'),mover])hit.addEventListener('pointerdown',event=>{
  const card=bound?.card,c=span();if(!('grab' in frame.dataset)||event.button!==0||!card||!c||drag||!rect)return;
  const fx=card.querySelector('[name=galCoverFrameX]'),fy=card.querySelector('[name=galCoverFrameY]');if(!fx||!fy)return;
  event.preventDefault();event.stopPropagation();hit.setPointerCapture?.(event.pointerId);
  /* from where the frame is: a place saved past the game's edge starts at the edge */
  const x0=event.clientX,y0=event.clientY,s0={x:lastShift?.x||0,y:lastShift?.y||0},r0={...rect},px=Number(prefs().coverFrameX)||0,py=Number(prefs().coverFrameY)||0;
  const from=(v,px,span)=>Math.round(span*v/100)===px?v:px*100/span,p0=from(px,s0.x,c.width),q0=from(py,s0.y,c.height),r1=v=>Math.round(Math.max(-50,Math.min(50,v))*2)/2;
  const glass=b.coverFrameGlass();drag={dx:0,dy:0,glass,frame:0};frame.dataset.dragging='';window.__megulitHitRegionsRefresh?.(true);
  /* the drag's own offset: the value it will leave in the fields, in px */
  const at=e=>{const x=r1(p0+(e.clientX-x0)*100/c.width),y=r1(q0+(e.clientY-y0)*100/c.height),d=inGame(r0,Math.round(c.width*x/100)-s0.x,Math.round(c.height*y/100)-s0.y);return {x,y,dx:d.x,dy:d.y};};
  let last=null;
  const step=()=>{drag.frame=0;if(!last)return;for(const el of [frame,grips])css(el,'translate',last.dx||last.dy?last.dx+'px '+last.dy+'px':'');drag.dx=last.dx;drag.dy=last.dy;moved(lastShift);
   /* the fields show the value without their events (no preview until release) */
   if(fx.value!==String(last.x))fx.value=String(last.x);if(fy.value!==String(last.y))fy.value=String(last.y);};
  const move=e=>{last=at(e);if(!drag.frame)drag.frame=requestAnimationFrame(step);};
  const end=e=>{off();
   if(drag.frame)cancelAnimationFrame(drag.frame);const done=e.type==='pointerup'?at(e):null;
   drag=null;css(frame,'translate','');css(grips,'translate','');delete frame.dataset.dragging;
   if(done){keepPlace(card);put(fx,String(done.x));put(fy,String(done.y));}else{fx.value=String(px);fy.value=String(py);}
   tick();window.__megulitHitRegionsRefresh?.(true);};
  const off=gesture(event.pointerId,move,end);
 });
 /* an edge or a corner sizes the frame: the opposite edge stays (the size grows about the middle, so the middle moves by half the
    pull, which is the position fields' share); as for a move, the gesture only lays the frame, at most once a frame, and the
    fields are written once on release */
 for(const u of edges)u.addEventListener('pointerdown',event=>{
  const card=bound?.card,c=span();if(!('grab' in frame.dataset)||event.button!==0||!card||!c||drag||!rect)return;
  const field=n=>card.querySelector('[name=galCoverFrame'+n+']'),fx=field('X'),fy=field('Y'),fw=field('W'),fh=field('H');if(!fx||!fy||!fw||!fh)return;
  event.preventDefault();event.stopPropagation();u.setPointerCapture?.(event.pointerId);
  const k=u.dataset.edge,x0=event.clientX,y0=event.clientY,r0={...rect},p=prefs(),px0=(lastShift?.x||0)*100/c.width,py0=(lastShift?.y||0)*100/c.height;
  const box0={left:frame.offsetLeft,top:frame.offsetTop,width:frame.offsetWidth,height:frame.offsetHeight};
  const pct=(v,lo,hi)=>Math.round(Math.max(lo,Math.min(hi,v))*10)/10,minW=Math.max(48,c.width*.08),minH=Math.max(32,c.height*.06);
  const horizontal=/[we]/.test(k),vertical=/^[ns]/.test(k);
  drag={dx:0,dy:0,glass:b.coverFrameGlass(),frame:0,size:true};frame.dataset.dragging='';window.__megulitHitRegionsRefresh?.(true);
  const at=e=>{let w=r0.width,h=r0.height,cx=0,cy=0;
   if(k.includes('w')){const m=Math.max(r0.width-c.width,Math.min(e.clientX-x0,r0.width-minW));w=r0.width-m;cx=m/2;}
   else if(k.includes('e')){const m=Math.min(c.width-r0.width,Math.max(e.clientX-x0,minW-r0.width));w=r0.width+m;cx=m/2;}
   if(k.startsWith('n')){const m=Math.max(r0.height-c.height,Math.min(e.clientY-y0,r0.height-minH));h=r0.height-m;cy=m/2;}
   else if(k.startsWith('s')){const m=Math.min(c.height-r0.height,Math.max(e.clientY-y0,minH-r0.height));h=r0.height+m;cy=m/2;}
   return {w,h,cx,cy,W:pct(w*100/c.width,1,100),H:pct(h*100/c.height,1,100),X:pct(px0+cx*100/c.width,-50,50),Y:pct(py0+cy*100/c.height,-50,50)};};
  let last=null;
  const step=()=>{drag.frame=0;if(!last)return;const {w,h,cx,cy}=last;
   css(frame,'left',Math.round(box0.left+(r0.width-w)/2+cx)+'px');css(frame,'width',Math.round(box0.width+w-r0.width)+'px');
   css(frame,'top',Math.round(box0.top+(r0.height-h)/2+cy)+'px');css(frame,'height',Math.round(box0.height+h-r0.height)+'px');
   css(grips,'left',Math.round(r0.left+(r0.width-w)/2+cx)+'px');css(grips,'width',Math.round(w)+'px');css(grips,'top',Math.round(r0.top+(r0.height-h)/2+cy)+'px');css(grips,'height',Math.round(h)+'px');
   if(horizontal&&fw.value!==String(last.W))fw.value=String(last.W);if(vertical&&fh.value!==String(last.H))fh.value=String(last.H);
   if(fx.value!==String(last.X))fx.value=String(last.X);if(fy.value!==String(last.Y))fy.value=String(last.Y);};
  const move=e=>{last=at(e);if(!drag.frame)drag.frame=requestAnimationFrame(step);};
  const end=e=>{off();
   if(drag.frame)cancelAnimationFrame(drag.frame);const done=e.type==='pointerup'&&(e.clientX!==x0||e.clientY!==y0)?at(e):null;
   drag=null;delete frame.dataset.dragging;
   if(done){keepPlace(card);if(horizontal)put(fw,String(done.W));if(vertical)put(fh,String(done.H));put(fx,String(done.X));put(fy,String(done.Y));}
   else{fw.value=String(Number(p.coverFrameW)||0);fh.value=String(Number(p.coverFrameH)||0);fx.value=String(Number(p.coverFrameX)||0);fy.value=String(Number(p.coverFrameY)||0);}
   tick();window.__megulitHitRegionsRefresh?.(true);};
  const off=gesture(event.pointerId,move,end);
 });
 /* 原位换字: the reader's line lies on the rows the bridge erased, in the box the frame was asked for */
 function inplaceRows(box,answer){
  const client=b.gameArea?.();if(!client)return null;
  return {...boxOf(box),lines:answer.rows.map(r=>onClient(answer,r,client)).filter(Boolean).map(r=>({x:r.left-client.left,y:r.top-client.top,width:r.right-r.left,height:r.bottom-r.top}))};
 }
 /* #2573 review: on a box the bridge found, the reader's line lies on the game's own text in it, as on a game's dialogueArea: its
    first character where the game's first line starts (vertical text: the first column's top right), with the room the game gives
    its text. The user's text box (Alt+T, galLayout's reader box on the root) is not changed: these values are the body's own and
    go with the found box. A line the reader places on the game's text itself (text-place: megulit-placed / megulit-anchored) is
    not moved by them. */
 const foundBox=()=>found;
 const FOLLOW=['--megulit-reader-x','--megulit-reader-y','--megulit-reader-width','--megulit-fallback-x','--megulit-fallback-y'];
 function follow(on){
  const st=document.body.style;
  /* on: the found box (found), or the rows the in-place read erased (their own box and lines) */
  const found=on&&Array.isArray(on.lines)&&on.cw>0?on:on&&foundBox();
  if(!on||!found){for(const k of FOLLOW)if(st.getPropertyValue(k))st.removeProperty(k);return;}
  const client=b.gameArea?.(),host=document.querySelector('.sentence-window.megulit-hook-reader');if(!client||!host)return;
  /* shown: already px of this page (boxOf), not of a picture the bridge read */
  const R=r=>found.shown?{left:client.left+r.x,top:client.top+r.y,right:client.left+r.x+r.width,bottom:client.top+r.y+r.height}:onClient(found,r,client);
  const box=R(found),rows=(Array.isArray(found.lines)?found.lines:[]).filter(r=>r&&r.width>0&&r.height>0).map(R);
  const union=rows.length?{left:Math.min(...rows.map(r=>r.left)),top:Math.min(...rows.map(r=>r.top)),right:Math.max(...rows.map(r=>r.right)),bottom:Math.max(...rows.map(r=>r.bottom))}:null;
  /* without its lines: the box with a game's margin, the first row at its top (room for its readings) and not across its middle,
     where the rows after it and the translation ran out of the frame's bottom */
  const g=glyph(),mx=Math.min((box.right-box.left)*.06,g*1.2),my=Math.min((box.bottom-box.top)*.15,g*.9);
  const text=union||{left:box.left+mx,top:box.top+my,right:box.right-mx,bottom:box.bottom-my};
  const sentence=host.querySelector('.sentence-text:not(.megulit-old-line)'),vertical=!!sentence&&getComputedStyle(sentence).writingMode.startsWith('vertical');
  const tok=sentence?.querySelector('.char-token:not([data-megulit-leading-space])')||host.querySelector('.megulit-cn-output'),t=tok?.getBoundingClientRect();if(!t||!t.width||!t.height)return;
  const cs=getComputedStyle(host),h=host.getBoundingClientRect(),n=k=>parseFloat(cs[k])||0;let x,y,right;
  if(vertical){const first=rows.length?rows.reduce((a,r)=>r.right>a.right?r:a):text;
   right=first.right;x=Math.min(text.left,box.left+(box.right-first.right))-n('paddingLeft')-n('marginLeft');y=first.top-(t.top-h.top)-n('marginTop');}
  else{const first=rows.length?rows.reduce((a,r)=>r.top<a.top?r:a):text;
   right=Math.max(text.right,box.right-(text.left-box.left));x=text.left-(t.left-h.left)-n('marginLeft');y=(rows.length?(first.top+first.bottom)/2:first.top+t.height/2)-((t.top+t.bottom)/2-h.top)-n('marginTop');}
  const w=right+n('paddingRight')+n('marginRight')-x;
  /* sideways: on the reader's own text box only its sides give way to the frame's; the height the user chose for the text stays */
  const y0=on.sideways&&!vertical?'':Math.round(y)+'px';
  css(document.body,'--megulit-reader-x',Math.round(x)+'px');css(document.body,'--megulit-reader-y',y0);css(document.body,'--megulit-reader-width',Math.round(w)+'px');
  css(document.body,'--megulit-fallback-x',Math.round(x)+'px');css(document.body,'--megulit-fallback-y',y0);
 }
 /* the card follows the frame only when what it shows changes; gal.js paints it when it fills the menu, and its own input repaints it */
 let shownState='';
 function cardState(){grab();const s=note+'|'+frame.hidden+'|'+fits()+'|'+away();if(s!==shownState){shownState=s;paintCard();}}
 (window.__megulitReaderIntervals?.set||setInterval)(tick,120);
 /* 2026-12-18 live test (euphoria): on the next line the patch of the line before lay over the new line's text for up to a tick
    (about 180 ms seen). A patch is of its own line only: it goes the moment the line changes */
 {const onSource=b.onSourceText;b.onSourceText=text=>{const r=onSource?.(text);if(look==='inplace'&&!frame.hidden&&text!==inplace?.for)tick();return r;};}
 /* the bridge (GalWindowBridge ExclusiveTick): a game in exclusive full screen draws over every window, the frame included. Said here
    and by the main window; MeguLit does not switch the game or the way the text is shown */
 let exclusive=false;
 b.coverExclusive=m=>{exclusive=m?.on===true;paintCard();};
 addEventListener('resize',tick);addEventListener('megulit-profile',()=>{plate=null;pageArea=null;found=undefined;read=bars=null;
  /* #2573 review: the bridge forgets its box too (Cover off), or it would keep it and not answer again on the same scene */
  ask(false,false);tick();});

 /* Alt+T 内嵌 → 遮盖: gal.js owns the fields (galCoverFrame*), their saving and per-work memory; this paints the look tiles from the
    hidden select, shows each look's own settings and the one-line state */
 /* Alt+T 内嵌 → 遮盖 (the card is in gal.js's template): the fields are gal.js's like every other 内嵌 setting (its form fills,
    previews and saves them, and a work remembers them: game-profile embedKeys). This paints the look tiles from the hidden select,
    shows each look's own settings and the one-line state; it binds when the menu opens (megulit-menu-tab comes on every open and
    tab change) and every listener on the card goes when the menu closes. */
 let bound=null;
 /* what 恢复默认 puts back (core/game-style.js defaults); a size slider showing the scene's own size (sceneSize) is automatic */
 const RESET={Look:'',Blur:'24',Dim:'60',Tint:'',Alpha:'80',Frost:'20',Corner:'0',Edge:true,X:'0',Y:'0',W:'0',H:'0'};
 const changed=card=>Object.entries(RESET).some(([k,v])=>{const f=card.querySelector('[name=galCoverFrame'+k+']');return !!f&&!('sceneSize' in f.dataset)&&(f.type==='checkbox'?f.checked!==v:Number.isFinite(Number(v))&&v!==''?Number(f.value)!==Number(v):f.value!==v);});
 const openCard=()=>document.querySelector('.megulit-cn-dialog[open] [data-cover-frame-card]');
 /* 2026-12-19 live test (owner): Alt+T opens on the tab used last; on 内嵌 its event came while the menu was being built, before the
    dialog was open, so the card was never bound: the looks had no names, a tile did nothing and none was marked. The card is the
    one in the dialog the event comes from, open or not yet; it is painted once the dialog is open. */
 function onMenu(event){const card=event?.target?.querySelector?.('[data-cover-frame-card]')||openCard();if(!card)return;if(bound?.card!==card)bindCard(card);
  requestAnimationFrame(()=>{paintCard();tick();});
  const picker=card.querySelector('[data-cover-tint-picker]'),hidden=card.querySelector('[name=galCoverFrameTint]');if(picker&&hidden&&document.activeElement!==picker)picker.value=fromHex(hidden.value)?hidden.value:hex(tint||[34,46,60]);
  paintCard();}
 /* a field set here tells the form as the user's own edit would */
 const put=(field,value)=>{if(!field)return;field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true}));};
 function bindCard(card){
  bound?.abort();const controller=new AbortController(),o={signal:controller.signal};bound={card,abort:()=>controller.abort()};
  const select=card.querySelector('[name=galCoverFrameLook]'),hidden=card.querySelector('[name=galCoverFrameTint]'),picker=card.querySelector('[data-cover-tint-picker]');
  for(const tile of card.querySelectorAll('[data-cover-look]'))tile.addEventListener('click',()=>put(select,tile.dataset.coverLook),o);
  /* 恢复默认: the look of this game's default and every setting of the frame as it comes, its size and place automatic again */
  card.querySelector('[data-cover-default]')?.addEventListener('click',()=>{for(const [k,v] of Object.entries(RESET)){const f=card.querySelector('[name=galCoverFrame'+k+']');if(!f)continue;delete f.dataset.sceneSize;if(f.type==='checkbox'){f.checked=v;f.dispatchEvent(new Event('input',{bubbles:true}));f.dispatchEvent(new Event('change',{bubbles:true}));}else put(f,v);}
   put(card.querySelector('[name=galCoverFramePlace]'),'');
   if(picker&&tint)picker.value=hex(tint);},o);
  picker?.addEventListener('input',event=>{event.stopPropagation();put(hidden,picker.value);},o);
  card.querySelector('[data-cover-tint-game]')?.addEventListener('click',()=>{if(tint&&picker)picker.value=hex(tint);put(hidden,'');},o);
  const fields=[...card.querySelectorAll('[data-cover-move] input')];
  const reset=card.querySelector('[data-cover-auto]');
  reset?.addEventListener('click',()=>{for(const f of fields.slice(2)){delete f.dataset.sceneSize;f.value='0';}put(fields[2],'0');},o);
  // During a slider gesture keep the sampled glass and only resize the painted rectangle.
  // One input on release updates layout, text, hit regions and the native preview together.
  for(const f of fields){
   f.addEventListener('input',()=>{if(!drag)keepPlace(card);delete f.dataset.sceneSize;},o);
   f.addEventListener('pointerdown',ev=>{
    const c=span();if(drag||!rect||frame.hidden||!c||ev.button!==0)return;
    const initial=Number(f.value),box={...rect},scene=sceneRect||rect,wasAuto=f.dataset.sceneSize;
    const x=frame.offsetLeft,y=frame.offsetTop,w=frame.offsetWidth,h=frame.offsetHeight;
    const axis=f.name.slice(-1),scale=(axis==='W'||axis==='X'?c.width:c.height)/100;
    const listeners=new AbortController(),opts={signal:listeners.signal},id=ev.pointerId;
    const paint=()=>{
     drag.frame=0;const value=Number(f.value);
     const delta=axis==='W'?dimension(value,c.width,scene.width)-box.width
      :axis==='H'?dimension(value,c.height,scene.height)-box.height:(value-initial)*scale;
     const dw=axis==='W'?delta:0,dh=axis==='H'?delta:0;
     const dx=axis==='X'?delta:-dw/2,dy=axis==='Y'?delta:-dh/2;
     for(const [node,l,t,a,b] of [[frame,x,y,w,h],[grips,box.left,box.top,box.width,box.height]]){
      css(node,'left',Math.round(l+dx)+'px');css(node,'top',Math.round(t+dy)+'px');
      css(node,'width',Math.max(1,Math.round(a+dw))+'px');css(node,'height',Math.max(1,Math.round(b+dh))+'px');
     }
     drag.dx=dx;drag.dy=dy;moved(lastShift);
    };
    const end=e=>{
     if(e.pointerId!=null&&e.pointerId!==id)return;
     listeners.abort();if(drag.frame)cancelAnimationFrame(drag.frame);
     drag=null;delete frame.dataset.dragging;
     if(e.type==='pointercancel'||Number(f.value)===initial){f.value=String(initial);if(wasAuto)f.dataset.sceneSize=wasAuto;}
     else f.dispatchEvent(new Event('input',{bubbles:true}));
     tick();window.__megulitHitRegionsRefresh?.(true);
    };
    drag={size:true,glass:b.coverFrameGlass(),dx:0,dy:0,frame:0};frame.dataset.dragging='';
    window.__megulitHitRegionsRefresh?.(true);
    f.addEventListener('input',e=>{e.stopPropagation();if(!drag.frame)drag.frame=requestAnimationFrame(paint);},opts);
    f.addEventListener('change',e=>e.stopPropagation(),opts);
    for(const name of ['pointerup','pointercancel','blur'])window.addEventListener(name,end,{...opts,capture:true});
    controller.signal.addEventListener('abort',()=>end({type:'pointercancel'}),opts);
   },o);
  }
  const later=()=>requestAnimationFrame(()=>{tick();paintCard();});
  card.addEventListener('input',later,o);card.addEventListener('change',later,o);
  addEventListener('megulit-language-change',paintCard,o);
  card.closest('dialog')?.addEventListener('close',()=>{controller.abort();if(bound?.card===card)bound=null;},o);
 }
 /* 2026-12-31 (#2947): the frame switched on here while Alt+H had MeguLit away changed nothing to be seen, and stood there at the next
    Alt+H: it looked as if Alt+H had switched the display. The card says it */
 const away=()=>document.body.classList.contains('megulit-cover-hidden');
 function paintCard(){
  const card=bound?.card;if(!card||!card.isConnected||!card.closest('[open]'))return;
  const select=card.querySelector('[name=galCoverFrameLook]'),on=card.querySelector('[name=galCoverFrame]')?.checked===true;
  const current=LOOKS.includes(select?.value)?select.value:gameLook();
  for(const tile of card.querySelectorAll('[data-cover-look]')){const v=tile.dataset.coverLook,sel=String(v===current),name=tile.querySelector('[data-cover-look-name]');
   if(tile.getAttribute('aria-selected')!==sel)tile.setAttribute('aria-selected',sel);if(name&&name.textContent!==t(v))name.textContent=t(v);}
  for(const box of card.querySelectorAll('[data-cover-params]'))box.hidden=!on||!box.dataset.coverParams.split(' ').includes(current);
  const move=card.querySelector('[data-cover-move]');if(move)move.hidden=!on||current==='blend'||fits();
  const looks=card.querySelector('.megulit-cover-looks');if(looks)looks.hidden=!on;
  const back=card.querySelector('[data-cover-default]');if(back){back.hidden=!on||!changed(card);if(back.textContent!==t('useDefault'))back.textContent=t('useDefault');}
  const match=card.querySelector('[data-cover-tint-game]');if(match&&match.textContent!==t('fromGame'))match.textContent=t('fromGame');
  const desc=card.querySelector('[data-cover-look-desc]'),about=on?t(current+'Desc'):'';if(desc&&desc.textContent!==about)desc.textContent=about;
  const state=card.querySelector('[data-cover-frame-state]'),text=on&&exclusive?t('exclusive'):on&&away()?t('away'):on&&note&&(!frame.hidden||current==='blend')?t(note):on&&fits()&&!frame.hidden?t('fits'):'';if(state&&state.textContent!==text)state.textContent=text;
 }
 addEventListener('megulit-menu-tab',onMenu);
 /* gal.js measureRuby: how far readings may reach sideways while the frame is on (its box, also before its first show) */
 b.coverFrameBounds=()=>{if(prefs().coverFrame!==true||!wanted())return null;const r=rect||area();return r?{left:r.left,right:r.left+r.width}:null;};
 /* interaction.js: where the frame is painted (a pass region: a click there is the game's) and where the wheel is MeguLit's; on a
    page of full-screen text both are the frame's lines */
 b.coverFrameShapes=()=>{
  if(frame.hidden||!rect)return null;
  if(page()){const g=glyph()*.3,rows=lines().map(x=>({left:x.l-g,top:x.t-g,right:x.r+g,bottom:x.b+g}));return {paint:rows,wheel:rows};}
  const f=frame.getBoundingClientRect(),h=hit.getBoundingClientRect();
  return {paint:[{left:f.left,top:f.top,right:f.right,bottom:f.bottom}],wheel:[{left:h.left,top:h.top,right:h.right,bottom:h.bottom}],grab:'grab' in frame.dataset};
 };
 /* game-fit.js: in place, the translation stays in the game's dialogue box under the line (its bottom, CSS px), never moved above */
 b.coverFrameInPlace=()=>look==='inplace'&&rect&&!frame.hidden&&rect.box>0?{bottom:rect.box}:null;
 b.coverFrameState=()=>({shown:!frame.hidden&&'shown' in frame.dataset,look:frame.dataset.look||'',wanted:frame.dataset.wanted||'',note,rect:rect&&{...rect}});
})();
