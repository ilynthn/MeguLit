// SPDX-License-Identifier: GPL-3.0-or-later
/* Overlay placement (2026-11-14, core/overlay-placement.cjs). The game draws the current line blank and its sources
   report a box per character (client px). The reader's own line (the hook reader's .sentence-text with its
   .char-token spans, ruby bases and translation row) is laid out on exactly those boxes: same place, a size taken from
   the boxes, the game style's colour / outline / shadow as everywhere else. Interaction is untouched: the tokens stay
   the reader's own (word card, drag-select), the hit regions follow their new boxes, clicks elsewhere reach the game.
   Ruby uses the reader's shared ruby rule (gal.js paint), measured on the placed boxes. Translation sits under the
   last row without a plate; translation-only mode puts it in the Japanese's place. */
(function install() {
  'use strict';
  const b = window.__megulitChinese;
  if (!b || !document.body) { document.addEventListener('DOMContentLoaded', install, { once: true }); return; }
  if (b.textPlace) return;
  let unmatched = null;
  let bandWindow = null, bandRetired = null, appliedOffset = null;
  const UNMATCHED_MS = 400, STILL_MS = 1500 /* page.rowsAsTyped: counted from the page's last new character: its sentence comes once it is typed out */;
  let on = false, line = null, frame = 0, lastGeom = '', anchor = null, anchorLine = '', anchorLimit = NaN, anchorMode = true, drawnKept = false, drawnByGame = '', drawnHiding = false, drawnEmbedded = 0, pageOwn = false, page = null; const clones = new Map();
  const style = document.createElement('style');
  const inline = 'html body.megulit-inline-translation:not(.megulit-place-game-drawn):not(.megulit-readonly-hook) .sentence-window.megulit-hook-reader:not(.megulit-place-window):not(.megulit-island-page)';
  style.textContent = [
    'html body .sentence-window.megulit-dialogue-band{box-sizing:border-box!important;position:fixed!important;display:block!important;padding:var(--megulit-band-ruby-room,0px) 0 0!important;background:none!important;overflow:visible!important;text-align:left!important;font-size:var(--megulit-band-jp-size,var(--megulit-gal-jp-size,26px))!important;line-height:var(--megulit-dialogue-pitch,1.6)!important}',
    'html body .sentence-window.megulit-dialogue-band .sentence-text,html body .sentence-window.megulit-dialogue-band .megulit-cn-row:not([hidden]){position:static!important;text-indent:0!important;white-space:normal!important;overflow-wrap:anywhere!important;line-break:strict!important}',
    /* the profile names the column the game's own rows start at: a line that opens with 「 starts there too */
    'html body .sentence-window.megulit-band-own-rows .sentence-text{padding-left:0!important}',
    'html body .sentence-window.megulit-dialogue-band .sentence-text{font-size:inherit!important;line-height:inherit!important;text-align:var(--megulit-band-align,inherit)!important}',
    'html body .sentence-window.megulit-dialogue-band .megulit-cn-output{font-size:var(--megulit-gal-cn-size,20px)!important}',
    'html body .megulit-dialogue-band :is(.megulit-old-line,.megulit-page-lines){display:none!important}',
    /* a translation in the rest of its line's last row starts there; one that has no free place
       stands on a plate over what is there that fades upwards, dark under light text and light under dark (clipAt; island-page.js) */
    'html body .sentence-window .megulit-cn-row.megulit-cn-tail,html body .sentence-window .megulit-cn-row.megulit-cn-tail .megulit-cn-output{text-align:start!important}',
    'html body .sentence-window .megulit-cn-row.megulit-cn-plate{z-index:1!important;--megulit-plate:oklch(from currentColor clamp(0,(.6 - l)*1000,1) 0 0 / .78);background:linear-gradient(to top,var(--megulit-plate) calc(100% - .4em),transparent)!important}',
    'html body .sentence-window .megulit-cn-row.megulit-cn-plate.megulit-vertical-row{background:linear-gradient(to right,var(--megulit-plate) calc(100% - .4em),transparent)!important}',
    /* 2026-11-30 (owner: 「还有很大位置的时候译文就全部缩小了」): inject.js reserves the last three translations' height while a line is
       translated, so the text under it does not jump. On a placed or anchored line nothing sits under the translation, and the reserve
       made a short ready translation measure as a long one: the fit below shrank it with room to spare */
    'html body .sentence-window:is(.megulit-place-window,.megulit-anchor-window):not(.megulit-dialogue-band) .megulit-cn-output[data-state="ready"]{min-height:0!important}',
    'html body.megulit-no-translation-shrink .sentence-window.megulit-dialogue-band .megulit-cn-output{font-size:var(--megulit-gal-cn-size,20px)!important}',
    'body.megulit-placed .sentence-window.megulit-place-window{left:0!important;top:0!important;right:auto!important;bottom:auto!important;width:100vw!important;height:100vh!important;max-height:none!important;margin:0!important;padding:0!important;background:none!important;border:0!important;box-shadow:none!important;outline:0!important;backdrop-filter:none!important;overflow:visible!important;transform:none!important;pointer-events:none}',
    'body.megulit-placed .sentence-window.megulit-place-window::before,body.megulit-placed .sentence-window.megulit-place-window::after{display:none!important}',
    'body.megulit-placed .megulit-box-deco,body.megulit-placed .sentence-window:not(.megulit-place-window){display:none!important}',
    'body.megulit-placed .megulit-place-window .sentence-text{position:absolute!important;font-variant-ligatures:none!important;left:0!important;top:0!important;width:100vw!important;height:100vh!important;margin:0!important;padding:0!important;transform:var(--megulit-gal-jp-outlines,none)!important;overflow:visible!important}',
    'body.megulit-native-cells .megulit-place-window .char-token.megulit-native-cell,body.megulit-placed .megulit-place-window .sentence-text.megulit-native-sentence{opacity:0!important}',
    'body.megulit-placed .megulit-place-window .megulit-page-lines{display:none!important}',
    /* 2026-11-21 (ファタ two-row page: every placed row 11 px under its box): the reader's line-height margin (gal.js, a more specific
       selector) moved the full-window sentence off the surface's top; a placed page's sentence sits exactly at 0,0 */
    'html body.megulit-placed .sentence-window.megulit-place-window .sentence-text:not(#megulit-x){margin:0!important;top:0!important;left:0!important}',
    '.megulit-anchor-window.megulit-anchor-center .sentence-text,.megulit-anchor-window.megulit-anchor-center .megulit-cn-row,.megulit-anchor-window.megulit-anchor-center .megulit-cn-output,.megulit-anchor-window.megulit-anchor-center .megulit-page-lines{text-align:center!important;text-align-last:center!important}',
    '.megulit-anchor-window .sentence-text{position:relative;scale:var(--megulit-anchor-scale,none)}',
    '.megulit-anchor-window .sentence-text.megulit-rows-listed .megulit-ruby-base::before{visibility:hidden!important}',
    'body.megulit-place-gone .sentence-window.megulit-hook-reader,body.megulit-place-gone .sentence-window.megulit-hook-reader *{opacity:0!important;visibility:hidden!important}', /* 2026-11-20 (CHAOS;CHILD: the game cleared its text at a scene change, the old line stayed): gone with the game's line until the next one */
    '.megulit-anchor-window .megulit-page-lines{opacity:.6;position:absolute;left:0;right:0;bottom:100%}',
    '.megulit-anchor-window.megulit-page-fresh .megulit-page-lines{display:none!important}',
    '.megulit-anchor-window.megulit-page-fresh:not(.megulit-anchor-center) .megulit-page-lines{display:none!important}',
    '.megulit-anchor-window.megulit-game-rows .sentence-text{white-space:nowrap!important}' +
    /* 2026-12-25: the line's own newline does not break a second time where the game's row break stands (gal.js keeps newlines with a stronger rule): two rows stood three apart, the first above the text box */
    'body.megulit-gal-bound .sentence-window.megulit-anchor-window.megulit-game-rows:not(.megulit-rows-predicted) .sentence-text[data-megulit-native-breaks]{white-space:nowrap!important}' +
    '.megulit-anchor-window.megulit-rows-predicted .sentence-text{white-space:normal!important;max-width:var(--megulit-centre-width)!important;margin-left:auto!important;margin-right:auto!important}', /* a line on the game's rows breaks where the game broke it, nowhere else */ /* dialogue lines never carry the dimmed page above them (2026-11-20 user: the old lines covered the screen) */
    'body.megulit-placed .megulit-place-window .megulit-ruby-base{position:absolute!important;display:block!important;margin:0!important;padding:0!important}',
    'body.megulit-placed .megulit-place-window .megulit-ruby-base:not(:has(.char-token:not(.megulit-unplaced)))::before{visibility:hidden}',
    'body.megulit-placed .megulit-place-window .megulit-ruby-base[data-megulit-reading]::before{transform:translate(-50%,-100%) scale(var(--megulit-cell-ruby-scale,1),var(--megulit-ruby-flat,1))}',
    'body.megulit-placed .megulit-place-window .char-token{scale:var(--megulit-cell-scale,1) 1;transform-origin:left center}',
    'body.megulit-placed .megulit-place-window .char-token{position:absolute!important;display:block!important;margin:0!important;padding:0!important;text-align:center!important;white-space:pre!important;letter-spacing:0!important;text-indent:0!important;pointer-events:auto}',
    'body.megulit-placed .megulit-place-window .char-token.megulit-unplaced{display:none!important}',
    /* 2026-12-23 vertical lines (N2System: 装甲悪鬼村正 sets its body text in columns, right to left). A line the engine reports as
       vertical keeps one box per character like any placed line; the character is set upright in its box with the font's vertical
       forms (punctuation in the cell's top right, the long-vowel mark and brackets turned), a narrow advance squeezes it along the
       column, a dash is one stroke down the column, the reading stands right of its word and the translation runs in columns left
       of the line. Two characters the game sets side by side in one cell (!?) stay upright (megulit-upright). */
    'body.megulit-placed .megulit-place-window .sentence-text.megulit-vertical .char-token{writing-mode:vertical-rl!important;text-orientation:mixed!important;scale:1 var(--megulit-cell-scale,1);transform-origin:center top}',
    'body.megulit-placed .megulit-place-window .sentence-text.megulit-vertical .char-token.megulit-upright{writing-mode:horizontal-tb!important}',
    '.sentence-text.megulit-vertical .char-token.megulit-dash::after{left:50%;right:auto;top:-.03em;bottom:-.03em;width:max(1px,.07em);height:auto;margin-top:0;margin-left:calc(max(1px,.07em) / -2)}',
    'body.megulit-placed .megulit-place-window .sentence-text.megulit-vertical .megulit-ruby-base[data-megulit-reading]::before{writing-mode:vertical-rl;left:calc(100% + var(--megulit-vruby-gap,0px))!important;top:50%!important;transform:translate(0,-50%) scaleY(var(--megulit-vruby-scale,1))!important;font-size:var(--megulit-vruby-size,.5em)!important;letter-spacing:0!important}',
    'html body .sentence-window .megulit-cn-row.megulit-vertical-row{writing-mode:vertical-rl!important;text-align:start!important;overflow-wrap:anywhere;width:auto!important}',
    'body.megulit-placed .megulit-place-window .megulit-cn-row.megulit-vertical-row{left:auto!important}',
    'html body .sentence-window .megulit-cn-row.megulit-vertical-row .megulit-cn-output{text-align:start!important}',
    'html body .sentence-window .megulit-cn-row.megulit-vertical-row[data-vscroll]{overflow-x:auto;overflow-y:hidden;overscroll-behavior:contain;scrollbar-width:none}',
    'body.megulit-place-garbled .sentence-window.megulit-hook-reader{visibility:hidden!important}', /* a broken copy of the game's Japanese line: the game's own text is drawn instead */
    /* fallback (the game drew its line blank but said nowhere where): the reader keeps its own place, without any plate */
    'body.megulit-place-fallback .sentence-window.megulit-hook-reader,body.megulit-place-fallback .sentence-window.megulit-hook-reader .megulit-cn-row,body.megulit-place-game-drawn .sentence-window.megulit-hook-reader,body.megulit-place-game-drawn .sentence-window.megulit-hook-reader .megulit-cn-row{background:none!important;border-color:transparent!important;box-shadow:none!important;backdrop-filter:none!important}',
    'body.megulit-place-fallback .sentence-window.megulit-hook-reader::before,body.megulit-place-fallback .sentence-window.megulit-hook-reader::after,body.megulit-place-fallback .megulit-box-deco,body.megulit-place-game-drawn .sentence-window.megulit-hook-reader::before,body.megulit-place-game-drawn .sentence-window.megulit-hook-reader::after,body.megulit-place-game-drawn .megulit-box-deco{display:none!important}',
    /* the game still draws this line itself (core/overlay-placement.cjs `visible`, an unarmed page): the reader stays in its
       own window, Japanese on top (clickable for lookups) and the translation under it, but never on a plate (2026-11-16 user:
       no plate behind any MeguLit text). Only a placed page whose places do not hold the line yet hides its Japanese. */
    /* 2026-11-16 (1.4.16 live: the game's own line and MeguLit's 20 px above it while the game was not hidden yet): whenever the game draws its line itself, MeguLit draws only the translation, placed or not */
    'body.megulit-place-game-drawn.megulit-anchored .sentence-window.megulit-hook-reader .sentence-text:not(.megulit-old-line),body.megulit-place-game-drawn.megulit-placed .sentence-window.megulit-hook-reader .sentence-text:not(.megulit-old-line){visibility:hidden!important}',
    'body.megulit-place-game-drawn.megulit-game-line-brief .sentence-window.megulit-hook-reader .sentence-text:not(.megulit-old-line){visibility:hidden!important}',
    /* the game's own text stands there while its look is measured (core/glyph-look.cjs aside): our letters are gone for that moment, the
       readings (a base's ::before), the translation and everything one can click stay where they are. The first rows of a game stand in the
       window of the page itself, before there is a sentence of the hook's (2026-12-25, S48: they lay over the game's own for half a second) */
    'body.megulit-look-aside .sentence-window .sentence-text .char-token,body.megulit-look-aside .sentence-window .megulit-old-line:not(:has(.char-token)),body.megulit-look-aside .megulit-place-extra>span{opacity:0!important;transition:none!important}',
    'body.megulit-place-game-drawn .sentence-window.megulit-hook-reader .megulit-cn-row{visibility:visible!important}',
    /* not while the game's text is learned from its picture (host-surface.css megulit-game-draws): nobody knows yet where that text is,
       and the translation stood across it (あやかしびと（妖人） trial, 2026-12-24) */
    'body.megulit-place-game-drawn.megulit-game-draws:not(.megulit-cover-frame-on) .sentence-window.megulit-hook-reader .megulit-cn-row{visibility:hidden!important}',
    'body.megulit-place-game-drawn.megulit-game-embedded .sentence-window.megulit-hook-reader .megulit-cn-row{visibility:hidden!important}',
    /* layer 4 page model: older lines of the page (their own .sentence-text, placed like the current one) */
    'body.megulit-cleared-translation .megulit-hook-reader .megulit-cn-row{display:none!important}',
    'body.megulit-place-asleep .sentence-window.megulit-hook-reader{visibility:hidden!important}',
    'body.megulit-line-passed .sentence-window.megulit-hook-reader{opacity:0!important}',
    'body:not(.megulit-placed) .megulit-old-line{display:none!important}',
    '#megulit-page-ahead{position:fixed;left:0;top:0;width:0;height:0;pointer-events:none}','#megulit-page-ahead>i{position:fixed;display:block;pointer-events:none;background:none}',
    /* every line of the page is a full-window .sentence-text: only its characters take the pointer, or the top one swallows the clicks meant for the lines under it */
    'body.megulit-placed .megulit-place-window .sentence-text{pointer-events:none!important}',
    /* Dashes (― — ─ and their kin; never the long-vowel mark ー, which is a letter and stays the font's). A game draws
       「――」 as one unbroken line: its font's dash fills the cell. Reader fonts draw it short, low or with a gap, so the
       glyph is hidden and a stroke is drawn across the token's whole box at mid height, 7 % of the size thick, a hair
       past both edges so neighbours join. One rule for every path: the reader's own box, a flow page, in-place boxes.
       (2026-11-15: three attempts lived only in in-place mode and the last one was thinner than the game's.) */
    /* border-radius: a plain one-colour rectangle gets a layer of its own in Chromium, and the characters after it go into another layer
       that is rasterised without the skew of .sentence-text (gal.js --megulit-gal-jp-outlines): MS Gothic / MS Mincho fell back to
       their thin bitmaps from the first 「――」 of a page on. A rounded box is not taken for one; the corner is too small to see. */
    '.sentence-text .char-token.megulit-dash{position:relative;-webkit-text-fill-color:transparent!important;text-shadow:none!important;-webkit-text-stroke:0!important;overflow:visible!important}',
    '.sentence-text .char-token.megulit-dash::after{content:"";position:absolute;left:-.03em;right:-.03em;top:50%;height:max(1px,.07em);margin-top:calc(max(1px,.07em) / -2);background:var(--megulit-dash-color,currentColor);border-radius:.02px;pointer-events:none}',
    'body.megulit-typing .sentence-window.megulit-hook-reader{visibility:hidden!important}',
    'html body.megulit-row-typing .sentence-window.megulit-hook-reader.megulit-place-window .megulit-cn-row.megulit-cn-row{visibility:hidden!important}',
    '#megulit-place-extras{position:fixed;inset:0;pointer-events:none;z-index:2147483000;background:none}',
    /* 2026-12-08 (owner: 名字牌也换成 MeguLit 的字) a name MeguLit draws is read like the line: hover and look-up */
    'body.megulit-choice-look #megulit-place-extras .megulit-place-choice span{pointer-events:auto;cursor:pointer;border-radius:2px}body.megulit-choice-look #megulit-place-extras .megulit-place-choice span.hovered{background-color:#fff2;box-shadow:0 0 0 2px #fff2}',
    '#megulit-place-extras :is(.megulit-place-name,.megulit-place-backlog) span{pointer-events:auto;cursor:pointer;border-radius:2px}#megulit-place-extras :is(.megulit-place-name,.megulit-place-backlog) span.hovered{background-color:#fff2;box-shadow:0 0 0 2px #fff2}',
    'body.megulit-placed .megulit-place-window .megulit-cn-row{position:absolute!important;margin:0!important;padding:0!important;background:none!important;border:0!important;box-shadow:none!important;pointer-events:auto}',
    inline + '{display:block!important}',
    inline + ' :is(.sentence-text:not(.megulit-old-line),.megulit-cn-row,.megulit-cn-output):not([hidden]){display:inline!important;position:static!important;width:auto!important;padding:0!important;margin:0!important;text-indent:0!important;white-space:normal!important;overflow-wrap:anywhere!important;line-break:strict}',
    /* #1104 (sugar, ファタモルガーナの館 with 中文紧随日文 on: every row of a page line and the lines after it ran together into one
       left-hand paragraph): only the translation follows on; the Japanese keeps its own line breaks. A line's newline (a char
       token "\n") breaks unless the game's own row breaks (br.megulit-row-br, which stay shown) already place the rows, or the
       Japanese is set to one line; the translation's forced row breaks are the only ones hidden. */
    inline + ' .sentence-text:not(.megulit-old-line):not(#megulit-x){white-space:pre-line!important}',
    inline + '.megulit-game-rows .sentence-text:not(.megulit-old-line):not(#megulit-x){white-space:normal!important}',
    /* 2026-12-06 (QQ, たいせつなきみのために、ぼくにできるいちばんのこと: 「开『中文紧随日文』…『日文原文只占一行』就失效了」): the Japanese set to one
       line does not wrap with the translation following it either (this rule had it white-space:normal, so it wrapped at the box and
       never shrank); the translation starts after it, on the next row when the Japanese fills its row */
    inline.replace('html body.', 'html body.megulit-jp-one-line.') + ' .sentence-text:not(.megulit-old-line):not(#megulit-x){white-space:nowrap!important}',
    inline + ' .megulit-cn-output br.megulit-cn-br{display:none!important}',
    inline + ' .megulit-cn-row.megulit-fit-block:not([hidden]),' + inline + ' .megulit-cn-row.megulit-fit-block .megulit-cn-output:not([hidden]){display:block!important}',
    inline + ' .megulit-cn-row.megulit-fit-block:not([hidden]){margin-top:var(--megulit-gal-gap-moved,0px)!important}',
    inline + ' .megulit-cn-row:not(.megulit-fit-block):has(.megulit-cn-output:not([hidden]):not(:empty))::before{content:" ";white-space:pre-wrap;word-spacing:max(0px,var(--megulit-gal-gap,0px))}',
  ].join('\n');
  document.head.append(style);
  const blank = c => /^[\s　​﻿]*$/.test(c);
  /* reader characters -> indexes into the placed line's characters (null: not on the game's line, e.g. a repeated copy
     of the sentence). In order, dashes of any kind are one character; a dash the reader has twice where the game has
     it once shares that cell (index + .5 = its right half). null when fewer than 60 % of the game's characters (and
     of the reader's, up to the game's length) are found: another line. */
  const DASHES = /[‒-―─━⸺⸻]/;
  const same = (a, b) => a === b || (DASHES.test(a) && DASHES.test(b));
  function align(reader, placed) {
    /* 2026-11-16 (user: 「今日も明日も明後日も」 drawn as 「今日も明　　後日も」): a greedy match with a short look-ahead lost
       repeated stretches (日も明 twice) and anything after a long run of the game's extra glyphs (ruby, a doubled copy).
       A longest common subsequence keeps every character the two texts share, in order, earliest copy first. */
    const n = reader.length, m = placed.length, out = new Array(n).fill(null); let found = 0;
    const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let j = n - 1; j >= 0; j--) for (let q = m - 1; q >= 0; q--) L[j][q] = same(reader[j], placed[q]) ? L[j + 1][q + 1] + 1 : Math.max(L[j + 1][q], L[j][q + 1]);
    for (let j = 0, q = 0; j < n && q < m;) {
      if (same(reader[j], placed[q]) && L[j][q] === L[j + 1][q + 1] + 1) { out[j] = q; found++; j++; q++; }
      else if (L[j][q + 1] >= L[j + 1][q]) q++; else j++;
    }
    /* two reader dashes on one game dash: the second takes the right half of the first's box */
    for (let j = 1; j < n; j++) { const prev = out[j - 1]; if (out[j] == null && prev != null && prev % 1 === 0 && DASHES.test(reader[j]) && DASHES.test(placed[prev]) && !DASHES.test(placed[prev + 1] || '')) out[j] = prev + .5; }
    const need = Math.ceil(.6 * Math.min(placed.length, reader.length));
    return found && found >= need ? out : null;
  }
  b.textPlaceAlign = align;
  /* per-character placement on the game's boxes (the layout before 2026-11-16) instead of the anchored reader layout */
  /* the game's place is in use for this game (placement on, anchored mode): stable while lines come and go, unlike the body class */
  b.textPlaceAnchorActive = () => on && anchorMode;
  /* a profile switch of this game (core/profiles/defaults.cjs), off when the reader has no profile */
  /* a page whose layer itself says which sentences stand on it together (ownRows, core/overlay-placement.cjs rows()) is a page of engine rows
     in every respect, in a game whose profile says nothing about rows */
  const OWN_ROWS = new Set(['page.engineRows', 'page.engineRowsFit', 'page.rowContinues', 'page.pageVerdict']);
  const profileOn = key => window.MeguLitProfile?.get?.(key, false) === true || page?.ownRows === true && OWN_ROWS.has(key);
  /* page.placesOverFlow: lines of this game come with their places (island-page.js) */
  let placesCome = false;
  b.textPlaceComes = () => on && placesCome && profileOn('page.placesOverFlow');
  b.textPlaceEngineRowsActive = () => on && profileOn('page.engineRows');
  b.textPlaceAnchor = v => { anchorMode = v !== false; document.body.classList.toggle('megulit-anchor-mode', on && anchorMode); anchor = null; anchorLine = ''; schedule?.(); };
  /* the user's own translation wrap width (% of the game box, 0 = nothing set) and line spacing (em offset) for rows a game's glyphs lock;
     the default width (75) and a zero offset are "not set", so a game nobody touched keeps the size that follows its text */
  const userRowLayout = prefs => {
    const width = Number(prefs?.translationWidth), spacing = Number(prefs?.translationLineHeight);
    return { width: Number.isFinite(width) && width > 0 && width <= 100 && width !== 75 ? width : 0, lineHeight: Number.isFinite(spacing) ? Math.max(-.8, Math.min(3, spacing)) : 0 };
  };
  b.textPlaceUserRowLayout = userRowLayout; /* the one reading of these two settings: game-fit.js uses it for the reader's own box */
  // One bottom edge for positioned lines, pages and the reader's own box (game-fit.js).
  // A windowed game never borrows space from the desktop below its buttons.
  // The strip is a guess at buttons nobody told of. A line whose engine tells the lower edge of its text box (foot) has the room down to it.
  b.translationLimit = (bottom, glyph) => {
    const rows = Number(window.MeguLitProfile?.get?.('placement.translationButtonRows', 1.5));
    const told = page?.lines.findLast(l => l.foot > 0), own = told ? pageMap().bounds[1] + told.foot * (pageMap().bounds[3] - pageMap().bounds[1]) / page.client[1] : 0;
    return Math.min(innerHeight, Math.max(bottom - glyph * (Number.isFinite(rows) && rows >= 0 ? rows : 1.5), Math.min(bottom, own)));
  };
  /* The line being read shows a row of its translation wherever it stands. With no free place for one, the row goes right above
     the line's first row, over lines already read; only a line that starts at the top of the game has it on its own first row.
     Along the block axis, for rows and columns (island-page.js): first = where the line starts, start and foot = the picture's
     first edge and the strip kept for the game's buttons, depth = the row's. */
  b.translationRowOver = (first, start, foot, depth) => Math.max(start, Math.min(first, foot) - depth);
  // The scrolling element can be the output or its parent. The output owns the line pitch.
  // Keep fractional CSS pixels: 2 x 32.5 px is exactly 65 px, even at a non-integral DPI.
  const rowMetrics = box => {
    const output = box.querySelector('.megulit-cn-output') || box;
    const css = getComputedStyle(output);
    const padding = s => (parseFloat(s.paddingTop) || 0) + (parseFloat(s.paddingBottom) || 0);
    const pad = padding(css) + (output === box ? 0 : padding(getComputedStyle(box)));
    const line = parseFloat(css.lineHeight) || Math.min(output.getBoundingClientRect().height || Infinity, (parseFloat(css.fontSize) || 16) * 1.4);
    return { pad, line };
  };
  b.translationRows = (box, available) => {
    const { pad, line } = rowMetrics(box), count = Math.floor((available - pad + .001) / line);
    return count > 0 ? pad + count * line : 0;
  };
  b.translationRow = box => { const { pad, line } = rowMetrics(box); return pad + line; };
  /* Alt+T 「译文位置」 on 日文上面 (2027-01-01, maintainer): the translation stands right over the first row of its line, by the gap the user set,
     with everything else as under it. 悬浮框 and a translation without its Japanese have no over */
  b.translationAbove = () => b.galPreferences?.()?.translationPlace === 'above' &&
    !['megulit-gal-zh-only', 'megulit-cover-frame-on'].some(c => document.body.classList.contains(c));
  const userGap = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--megulit-gal-gap')) || 0;
  /* 2027-01-02 (たいせつなきみのために、ぼくにできるいちばんのこと（只要你不再悲伤）: 原文与译文间距 dragged from 19 to -22, the translation did not move by a pixel):
     a translation placed by its line's own boxes has no margin. It stands where it always stood at the default gap, and moves by what the user set off it */
  const gapMoved = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--megulit-gal-gap-moved')) || 0;
  /* the upper edge of the readings over the row of characters that starts at top (Infinity: it has none) */
  b.readingTop = (sentence, top) => Math.min(Infinity, ...[...sentence?.querySelectorAll('.megulit-ruby-base[data-megulit-reading]') || []].map(n => {
    const r = n.getBoundingClientRect(); if (!r.height || Math.abs(r.top - top) > r.height / 2) return Infinity;
    const s = getComputedStyle(n, '::before'); return r.top + (parseFloat(s.top) || 0) - (parseFloat(s.height) || parseFloat(s.fontSize) || 0);
  }));
  /* where a translation over the line ends. top, read: its first characters and their readings; under: how far under the last row it would
     begin; gap: to readings; lead: the blank under its characters, all that may reach into the line when the user's gap is negative */
  b.translationEdgeOver = (top, read, under, gap, lead) => Math.min(top - under, read - gap - userGap(), Math.min(top, read) + lead - 1);
  /* the room over a line that is nearest to it and holds need px: clear of names and buttons, never past another line of the page */
  b.roomOver = (box, start, head, edge, need, tall, { japanese = [], guess = false } = {}) => {
    const across = r => r[0] < box.right && r[0] + r[2] > box.left && r[1] + r[3] / 2 < head;
    const from = Math.max(start, ...japanese.filter(across).map(r => r[1] + r[3]));
    const area = window.MeguLitProfile?.get?.('placement.speakerArea'), plate = area && b.gameReferenceRect(area);
    const off = b.gameButtonBoxes().concat(namesOver(head, tall, box.left, guess), plate ? [[plate.left, plate.top, plate.right - plate.left, plate.bottom - plate.top]] : []);
    let to = edge;
    for (const r of off.filter(across).sort((a, z) => z[1] + z[3] - a[1] - a[3])) {
      if (r[1] - 4 >= to) continue;
      if (to - Math.max(from, r[1] + r[3] + 4) >= need) return { from: Math.max(from, r[1] + r[3] + 4), to };
      to = Math.min(to, r[1] - 4);
    }
    return to - from >= need ? { from, to } : null;
  };
  /* the user width on a placed row (RRFZ #1177: one rule for the line rows and the page rows): the width asked for, narrower than the
     automatic one too (Codex #1177), inside the room right of the row, never under four characters */
  const userRowWidth = (own, x0, L, R, size) => Math.max(1, Math.min(R - x0, Math.max(size * 4, (R - L) * own.width / 100)));
  const median = list => { const v = list.filter(n => n > 0).sort((x, y) => x - y); return v.length ? v[v.length >> 1] : 0; };
  /* the font size for glyphs drawn on their boxes: the size the game set when the record says it (emBox: em / box height, the page's
     computed font-size), else the boxes' width. A line of nothing but narrow marks (「……」 in 塩味の夢の中（在咸味的梦中）'s choice, 17 px
     boxes under a 30 px font) has no box as wide as its font */
  const fontPx = (boxes, widths, emBox) => { const tall = median(boxes.filter(Boolean).map(r => r[3])); return Math.max(6, emBox > 0 && tall * emBox || median(widths) || tall); };
  function target() {
    const own = document.querySelector('.sentence-window.megulit-hook-reader');
    return own && own.isConnected ? own : document.querySelector('.sentence-window');
  }
  /* 2026-12-25 (うたわれるもの, 34 px letters on the game's 32 px cells: drawn 11 px low): a character's rectangle is the font's whole
     line, 49 px for a 34 px font, its letter in the lower part. Putting that rectangle's top on the top of the game's cell lowers the
     letters by the font's space above them. Where the drawing layer gives the game's own quads, the middle of the letter goes on the
     middle of the game's row. The distance from the rectangle's top to that middle: the letter's square is .88 above the baseline
     and .12 below it. */
  let ruler = null;
  function letterMiddle(tok, box) {
    const size = parseFloat(getComputedStyle(tok).fontSize) || 0, low = lowBy(tok, size);
    return box.height / 2 + low * (tok.offsetHeight ? box.height / tok.offsetHeight : 1);
  }
  /* how far the middle of this font's letters lies under the middle of their line */
  function lowBy(tok, size) {
    const cs = getComputedStyle(tok);
    ruler ||= document.createElement('canvas').getContext('2d'); if (!ruler || !size) return 0;
    ruler.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + size + 'px ' + cs.fontFamily;
    const m = ruler.measureText(tok.textContent || 'あ'), tall = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent;
    return tall > 0 ? (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 - size * .38 : 0;
  }
  /* placement.lineOnItsPlace: a line whose places come from the game's learned layout (core/layout-learn.cjs) stands exactly there */
  const onItsPlace = () => line?.engine === 'layout' && line.approx !== true && profileOn('placement.lineOnItsPlace');
  /* the reader's own layout, its first character on the anchor */
  function pin(win, sentence, fitRow = null) {
    if (!anchor || !win || !sentence) return;
    document.body.classList.add('megulit-anchored'); win.classList.add('megulit-anchor-window');
    for (const p of ['left', 'top']) win.style.removeProperty(p);
    /* 2026-11-21 (owner's recording: the translation jumped back and forth while a slider moved): the rows a previous frame closed
       up are opened before anything is measured, so every frame places the line from the same layout and decides once */
    const row = win.querySelector('.megulit-cn-row');
    sentence.style.removeProperty('line-height'); sentence.style.removeProperty('--megulit-anchor-scale');
    row?.style.removeProperty('margin-top'); row?.style.removeProperty('translate'); win.style.removeProperty('min-width');
    /* 2026-11-19 (user: 「左右留白和边距现在都调整不了文本框位置了」): in anchored mode the box position fields are the line's offset
       from the game's own place, saved with the game's profile (anchorDX/anchorDY, client %, 0 = on the game's first character);
       the reader's own box position x/y stays as it was. A change re-pins at once (the root style observer below). */
    const pr = b.galPreferences?.() || {}, info0 = b.galLayoutInfo?.(), dpr0 = devicePixelRatio || 1, cwc = info0?.clientWidth ? info0.clientWidth / dpr0 : innerWidth, chc = info0?.clientHeight ? info0.clientHeight / dpr0 : innerHeight;
    /* an offset never takes the first character out of the game client (a stray value must not lose the line for good) */
    const cx0 = info0?.clientWidth ? (info0.clientX || 0) / dpr0 : 0, cy0 = info0?.clientHeight ? (info0.clientY || 0) / dpr0 : 0;
    const offX = Math.max(cx0 - anchor[0], Math.min(cx0 + cwc - 40 - anchor[0], (Number(pr.anchorDX) || 0) / 100 * cwc)), offY = Math.max(cy0 - anchor[1], Math.min(cy0 + chc - 40 - anchor[1], (Number(pr.anchorDY) || 0) / 100 * chc));
    appliedOffset = {x:offX / cwc * 100, y:offY / chc * 100};
    const inlineTranslation = pr.translationInline && win.matches(inline);
    const tokenBounds = () => {
      const rects = [...sentence.querySelectorAll('.char-token')].filter(t => !t.closest('.megulit-page-lines')).map(t => t.getBoundingClientRect()).filter(r => r.width > 0);
      return rects.length ? [Math.min(...rects.map(r => r.left)), Math.max(...rects.map(r => r.right))] : null;
    };
    /* 2026-11-28 (アオイトリ（青鸟）: a one-row line wider than the reader box): a centred line on the game's rows is not broken where
       the box ends; the box takes its widest row, so the box's centring and the translation's auto margins stay centred with it */
    if (anchor.center && win.classList.contains('megulit-game-rows')) { const bounds = tokenBounds(), cs = getComputedStyle(win), room = win.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (bounds && bounds[1] - bounds[0] > room + .5) set(win, 'min-width', Math.ceil(parseFloat(cs.width) + bounds[1] - bounds[0] - room) + 'px'); }
    /* 2027-01-01 (うたわれるもの 散りゆく者への子守唄（传颂之物 致逝者的摇篮曲）, three rows 40 px apart laid out 50 px apart: the line was moved up for it, its first
       row over the speaker's name): rows the graphics layer measured stand as far apart as the game has them, where the letters have room for it.
       A row distance the user set is the user's */
    const gameRow = anchor.pitch > 0 && pr.lineHeight == null && anchor.pitch >= (parseFloat(getComputedStyle(sentence).fontSize) || Infinity) * 1.1 ? anchor.pitch + 'px' : '';
    if (gameRow) set(sentence, 'line-height', gameRow);
    if (sentence.classList.contains('megulit-game-pitch') !== !!gameRow) { sentence.classList.toggle('megulit-game-pitch', !!gameRow); b.measurePlacedRuby?.(sentence); }
    const tok = sentence.querySelector('.char-token:not([data-megulit-leading-space])'), wr = win.getBoundingClientRect(), tr = tok?.getBoundingClientRect();
    const atop = tr?.height && Number.isFinite(anchor.mid) ? anchor.mid - letterMiddle(tok, tr) : anchor[1];
    /* 2026-12-31 (千恋＊万花（千恋万花）, 42 px letters where the game's have 32): the game's name ends right over the first row, and a reading laid between
       the two had 3 px. Text the reader lays out itself stands lower by what a readable reading lacks there, never by more than half a letter.
       Every line under a name moves alike, with readings or without, so the text does not jump from sentence to sentence */
    let under = 0, named = false;
    if (tr?.height && b.lineNameAbove) {
      const middle = atop + offY + letterMiddle(tok, tr), em = parseFloat(getComputedStyle(tok).fontSize) || tr.height, edge = b.lineNameAbove(middle - tr.height / 2, tr.height);
      named = edge !== null;
      if (named && sentence.classList.contains('megulit-furigana')) under = Math.max(0, Math.min(em * .5, edge + em * .8 - middle));
    }
    let left = anchor[0] - wr.width / 2;
    if (tr?.width && fitRow && !inlineTranslation) {
      const bounds = tokenBounds();
      const width = bounds ? bounds[1] - bounds[0] : 0;
      const fitWidth = fitRow.r - fitRow.l;
      if (fitWidth > 0 && width > fitWidth) {
        // Fit the bottom row horizontally while keeping the configured font height and wrapping.
        sentence.style.setProperty('--megulit-anchor-scale', (fitWidth / width) + ' 1');
        const [jpLeft, jpRight] = tokenBounds();
        left = wr.left + (fitRow.l + fitRow.r - jpLeft - jpRight) / 2;
      }
    }
    if (tr && tr.width && anchor.center) { set(win, 'left', (left + offX) + 'px'); set(win, 'top', (wr.top + atop + offY + under - tr.top) + 'px'); set(win, 'right', 'auto'); set(win, 'bottom', 'auto'); set(win, 'margin', '0'); }
    else if (tr && tr.width) { set(win, 'left', (wr.left + anchor[0] + offX - tr.left) + 'px'); set(win, 'top', (wr.top + atop + offY + under - tr.top) + 'px'); set(win, 'right', 'auto'); set(win, 'bottom', 'auto'); set(win, 'margin', '0'); }
    const glyph = anchor.size > 0 ? anchor.size : tr?.height || 0;
    const limit = b.translationLimit(cy0 + chc, glyph);
    const parts = row ? [...row.querySelectorAll('*')] : [];
    const scrollTop = resetClip(row);
    for (const o of row ? [row, ...parts] : []) o.style.removeProperty('font-size');
    row?.classList.remove('megulit-fit-block');
    if (inlineTranslation) {
      set(win, 'max-width', Math.max(40, Math.min(innerWidth, cx0 + cwc) - Math.max(cx0, win.getBoundingClientRect().left)) + 'px');
      const r = row?.getBoundingClientRect();
      if (!r || (r.top >= cy0 && r.bottom <= limit && r.left >= cx0 && r.right <= cx0 + cwc)) return;
      row.classList.add('megulit-fit-block');
    }
    /* 2026-11-20 (user, CHAOS;CHILD: 「译文咋没对齐」「译文排版同步一下」): the translation takes the Japanese block's width and side,
       centred under a centred page, from the first character of a left-aligned box; never narrower than half the box (a short line keeps a readable translation).
       2026-11-26 (QQ essence 1137, integration live test on 死に逝く君: the anchored line ignored 译文换行宽度): a wrap width the user changed from its
       default is the translation's width here too (% of the game client, inside the room right of the line); the default keeps the Japanese width */
    if (row) { for (const p of ['max-width', 'margin-left', 'margin-right']) row.style.removeProperty(p);
      const bounds = tokenBounds();
      if (bounds) { const [l, r] = bounds, rr = row.getBoundingClientRect(), own = userRowLayout(pr), w = own.width > 0 ? Math.max(80, Math.min(anchor.center ? cwc - 16 : cx0 + cwc - l - 8, boxSide(l, cwc), cwc * own.width / 100)) : Math.max(r - l, wr.width * .5);
        set(row, 'max-width', Math.ceil(w) + 'px'); if (anchor.center) { set(row, 'margin-left', 'auto'); set(row, 'margin-right', 'auto'); } else set(row, 'margin-left', Math.max(0, Math.round(l - rr.left)) + 'px'); } }
    // Fit Japanese against its own extent, never against a late translation.
    // A dialogue box with downward growth keeps its first glyph at the measured origin
    // even while the new Japanese wraps differently pending the engine's row breaks.
    const growsDown = window.MeguLitProfile?.get?.('placement.translationGrowsDown', false) === true;
    if (!inlineTranslation && !growsDown && !anchor.estimated && !anchor.center && tr && tr.height) { const glyph = tr.height; let uiLimit = cy0 + chc - glyph * 2;
      /* on its learned place (anchorFrom): over the game's own line it does not move at all; else by no more than one row of the translation needs */
      if (anchor.kept) uiLimit = document.body.classList.contains('megulit-game-line-placed') ? Infinity : anchor.listed ? cy0 + chc : cy0 + chc - (row ? b.translationRow(row) : 0);
      /* the game's name stands over the line (千恋＊万花（千恋万花）: two rows went up over it). Only the letters and one row of the translation right
         under them count, not the empty part of the line boxes */
      else if (named) uiLimit = cy0 + chc - (row ? rowMetrics(row).line : 0);
      /* rows that stand where the game has its own are not moved for the translation */
      const letters = named || !anchor.kept && anchor.foot > 0; if (!anchor.kept && anchor.foot > 0) uiLimit = Math.max(uiLimit, anchor.foot + offY + anchor.size * .5);
      const extent = () => { const box = sentence.getBoundingClientRect(); return letters ? { bottom: Math.max(...[...sentence.querySelectorAll('.char-token')].map(t => t.getBoundingClientRect().bottom)) } : box; };
      if (gameRow) set(sentence, 'line-height', gameRow); else sentence.style.removeProperty('line-height'); if (anchor.kept) sentence.classList.remove('megulit-rows-listed'); let sx = extent();
      /* choices in one string (CLANNAD, PSP: the game's bar behind the chosen row): each stays by its own row.
         The readings go before a row stands beside another row's bar */
      if (anchor.kept && anchor.listed) {
        const pitch = height => { set(sentence, 'line-height', height); set(win, 'top', (parseFloat(win.style.top) || 0) + atop + offY - tok.getBoundingClientRect().top + 'px'); sx = sentence.getBoundingClientRect(); };
        pitch(closeRows(sentence)); if (sx.bottom > uiLimit) { sentence.classList.add('megulit-rows-listed'); pitch(anchor.listed + 'px'); }
      }
      if (sx.bottom > uiLimit && (named || sentence.querySelector('br.megulit-row-br'))) { set(sentence, 'line-height', closeRows(sentence)); if (named) set(sentence, 'line-height', '1.5'); sx = extent(); }
      if (sx.bottom > uiLimit) { const up = Math.min(sx.bottom - uiLimit, Math.max(0, win.getBoundingClientRect().top - cy0)); set(win, 'top', (parseFloat(win.style.top) || win.getBoundingClientRect().top) - up + 'px'); }
    }
    if (row) {
      const bounds = [cx0, cy0, cx0 + cwc, limit];
      const gap = Math.max(4, (tr?.height || glyph) * .2);
      const boxes = inlineTranslation ? [] : [...sentence.querySelectorAll('.char-token')].filter(t => !t.closest('.megulit-page-lines')).map(t => t.getBoundingClientRect()).filter(r => r.width > 0).map(r => [r.left, r.top, r.width, r.height]);
      // GPU anchors keep their measured pitch and size. Other anchors can shrink by 20 %.
      clipAt(row, bounds, scrollTop, {
        floor: cy0 + chc, gap, shrink: anchor.gpu && !page ? [] : parts.length ? parts : [row], line: boxes.length ? lastRow(boxes, !anchor.center) : undefined, upper: sentence.getBoundingClientRect().top, head: boxes.length ? Math.min(...boxes.map(r => r[1])) : undefined, alone: !severalLines()
      });
    }
  }
  /* placement.unplacedKeepsSize (2026-12-24, a line of a KiriKiri game drawn at 51 px between lines of 36): the characters of a sentence that
     stood on the game's own places say how large this game's text is; a line without places is drawn at that size, not at the reader's
     general one. Kept as a share of the client, so a resized game keeps it too. A size the player chose stays the player's.
     Before any sentence stood on its places, the size the engine reported its rows at (reportedEm): the first one is no larger. */
  let placedEm = 0, reportedEm = 0;
  function sizeReported() {
    if (placedEm > 0 || !(page?.client[0] > 0)) return;
    const l = page.lines.findLast(l => !l.vertical && !isName(l) && l.rects.some(Boolean)); if (!l) return;
    const chars = [...l.text].map(c => ({ textContent: c }));
    reportedEm = glyphSize(chars, l.rects, l.emBox) / page.client[0];
  }
  const clientWide = () => { const i = b.galLayoutInfo?.(); return i?.clientWidth ? i.clientWidth / (devicePixelRatio || 1) : innerWidth; };
  function keepSize() {
    const w = target(); if (!w || w === measuredWindow) return; // measuredSize below has this game's size from its picture
    const em = placedEm || reportedEm;
    if (on && em > 0 && profileOn('placement.unplacedKeepsSize') && b.galPreferences?.()?.sizeSource !== 'user') set(w, '--megulit-gal-jp-size', Math.round(em * clientWide() * 100) / 100 + 'px');
    else w.style.removeProperty('--megulit-gal-jp-size');
  }
  function release(fallback = false, repin = true) {
    clearBand(); keepSize();
    document.querySelector('.megulit-script-history')?.remove();
    document.body.classList.remove('megulit-native-cells', 'megulit-row-typing');
    if (!page) document.body.classList.remove('megulit-placed');
    document.body.classList.remove('megulit-anchored');
    for (const br of document.querySelectorAll('br.megulit-row-br,br.megulit-cn-br')) br.remove();
    for (const w of document.querySelectorAll('.megulit-anchor-center,.megulit-page-fresh')) w.classList.remove('megulit-anchor-center', 'megulit-page-fresh');
    for (const w of document.querySelectorAll('.megulit-anchor-window')) { w.style.removeProperty('max-width'); for (const o of w.querySelectorAll('.megulit-cn-row,.megulit-cn-row *')) for (const p of ['font-size', 'max-height', 'overflow-y', 'overflow']) o.style.removeProperty(p); }
    for (const w of document.querySelectorAll('.megulit-anchor-window')) { w.classList.remove('megulit-anchor-window', 'megulit-game-rows', 'megulit-rows-predicted'); w.style.removeProperty('--megulit-centre-width'); const cr = w.querySelector('.megulit-cn-row'); cr?.classList.remove('megulit-fit-block'); if (cr) for (const p of ['max-width', 'margin-left', 'margin-right', 'max-height', 'overflow-y', 'overscroll-behavior', 'translate']) cr.style.removeProperty(p); for (const p of ['left', 'top', 'right', 'bottom', 'margin', 'min-width']) w.style.removeProperty(p); const s = w.querySelector('.sentence-text'); for (const p of ['line-height', '--megulit-anchor-scale']) s?.style.removeProperty(p); }
    document.body.classList.toggle('megulit-place-fallback', fallback === true);
    for (const w of document.querySelectorAll('.megulit-place-window')) {
      w.classList.remove('megulit-place-window');
      w.querySelector('.megulit-native-sentence')?.classList.remove('megulit-native-sentence');
      for (const o of w.querySelectorAll('.megulit-cn-row *')) { o.style.removeProperty('font-size'); o.style.removeProperty('line-height'); }
      for (const n of w.querySelectorAll('.char-token,.megulit-ruby-base,.megulit-cn-row')) { n.classList.remove('megulit-unplaced'); for (const p of ['left', 'top', 'width', 'height', 'font-size', 'line-height','--megulit-cell-scale','max-height','overflow','overflow-y','overscroll-behavior','translate']) n.style.removeProperty(p); }
      w.querySelector('.megulit-cn-row')?.style.removeProperty('max-width');
    }
    standing = null;
    if (lastGeom) { lastGeom = ''; dispatchEvent(new CustomEvent('megulit-reveal-progress', { detail: { typing: false } })); }
    /* between lines (the next one not matched yet) the text stays where the last line was, not at the reader's own place */
    if (fallback === true && repin && anchorMode && anchor) { const w = target(); pin(w, w?.querySelector('.sentence-text:not(.megulit-old-line)')); }
  }
  /* record px are game-client px; the reader surface may be larger than the game (galLayoutInfo: client origin and size
     in physical px), CSS px = physical / devicePixelRatio */
  function mapper(client, frameLayout) {
    const layout = b.galLayoutInfo?.(), info = layout?.clientWidth ? layout : frameLayout, dpr = devicePixelRatio || 1, cw = client?.[0] || innerWidth, ch = client?.[1] || innerHeight;
    const ox = info?.clientWidth ? (info.clientX || 0) / dpr : 0, oy = info?.clientHeight ? (info.clientY || 0) / dpr : 0;
    const k = info?.clientWidth ? info.clientWidth / cw / dpr : innerWidth / cw, ky = info?.clientHeight ? info.clientHeight / ch / dpr : innerHeight / ch;
    /* the game client on the reader surface: nothing is ever drawn outside it (a box with no size, not finite or
       outside the client is no box; the rest is clamped in) */
    const L = ox, T = oy, R = ox + cw * k, B = oy + ch * ky;
    const map = r => {
      if (!Array.isArray(r) || r.length < 4) return null;
      let [x, y, w, h] = [ox + r[0] * k, oy + r[1] * ky, r[2] * k, r[3] * ky];
      if (![x, y, w, h].every(Number.isFinite) || !(w > 0 && h > 0) || x >= R || y >= B || x + w <= L || y + h <= T) return null;
      w = Math.min(w, R - L); h = Math.min(h, B - T);
      return [Math.min(Math.max(x, L), R - w), Math.min(Math.max(y, T), B - h), w, h];
    };
    map.bounds = [L, T, R, B];
    return map;
  }
  const dialogueArea = () => window.__megulitTextPosition?.dialogueArea?.(readerLine()) || window.MeguLitProfile?.get?.('placement.dialogueArea');
  b.textPlaceUsesDialogueArea = () => on && anchorMode && !!dialogueArea();
  /* the one reading of where the game's dialogue box is for the line on screen (cover-frame.js lays its frame on it too) */
  b.textPlaceDialogueArea = dialogueArea;
  b.textPlaceMeasuredArea = () => !!dialogueArea() && dialogueArea() === window.MeguLitProfile?.get?.('placement.dialogueArea');
  b.textPlaceButtonArea = client => { const area = window.MeguLitProfile?.get?.('placement.buttonArea'); return area ? b.gameReferenceRect(area, client) : null; };
  let fitBottom = null, ownBottom = null;
  /* where the game's own data ends the window's text (placeBand `text`): its buttons are outside of it */
  b.textPlaceOwnBottom = win => win === bandWindow ? ownBottom : null;
  /* a page the layer hides in the game and MeguLit draws on its places (cover-frame.js) */
  b.textPlacePageHeld = () => !!(on && page?.armed && page.awake);
  b.textPlaceDialogueBottom = win => win === bandWindow ? fitBottom : null;
  function clearBandFit(win) {
    if (fitBottom == null) return;
    win.style.removeProperty('--megulit-gal-jp-size');
    win.style.removeProperty('--megulit-gal-cn-size');
    fitBottom = null;
  }
  function clearBand() {
    if (!bandWindow) return;
    clearBandFit(bandWindow);
    bandWindow.classList.remove('megulit-dialogue-band', 'megulit-band-own-rows', 'megulit-anchor-window');
    for (const key of ['left','top','right','bottom','width','max-width','height','max-height','margin','--megulit-dialogue-pitch','--megulit-band-align','--megulit-band-jp-size','--megulit-band-ruby-room']) bandWindow.style.removeProperty(key);
    bandWindow = null;
  }
  function retireBand(text) {
    if (!b.textPlaceUsesDialogueArea()) return;
    const sentence = target()?.querySelector('.sentence-text:not(.megulit-old-line)'), current = readerLine();
    if (current && text && (current === text || current.includes(text) && text.length / current.length >= .6)) bandRetired = {sentence,sequence:sentence.dataset.sequence,text:current};
  }
  b.gameReferenceRect = (region, client = b.gameArea?.()) => {
    const ref = region?.client;
    if (!client || !(ref?.[0] > 0 && ref[1] > 0 && region.w > 0 && region.h > 0)) return null;
    const scale = Math.min(client.width / ref[0], client.height / ref[1]);
    const x = client.left + (client.width - ref[0] * scale) / 2, y = client.top + (client.height - ref[1] * scale) / 2;
    return {left:x + region.x * scale, top:y + region.y * scale,
      right:x + (region.x + region.w) * scale, bottom:y + (region.y + region.h) * scale, scale};
  };
  // The game's name may already have advanced while the previous translation is still visible.
  // Anchored and fixed dialogue use the same reserved area for an above-line translation.
  b.translationUpperEdge = (edge, row, gap) => {
    const area = window.MeguLitProfile?.get?.('placement.speakerArea');
    const plate = area && b.gameReferenceRect(area);
    return plate && row.left < plate.right && row.right > plate.left &&
      edge > plate.top - gap && edge - row.height < plate.bottom + gap ? plate.top - gap : edge;
  };
  // An armed page that shows more than one of its lines.
  const severalLines = () => !!page?.armed && page.awake && page.lines.filter(l => l.rects.some(Boolean) && !(isName(l) && profileOn('placement.translationAboveFirst'))).length > 1;
  /* where the game's own buttons are on the screen: a press there is the game's, also where a translation found no other place (interaction.js) */
  /* the first thing the picture shows written under y, between left and right (Infinity: nothing) */
  b.drawnUnder = (y, left, right) => Math.min(Infinity, ...(drawnRound()?.boxes || []).filter(r => r[1] >= y && r[0] < right && r[0] + r[2] > left).map(r => r[1]));
  b.gameButtonBoxes = () => buttons.rects.length ? buttons.rects.map(mapper(buttons.client)).filter(Boolean) : [];
  /* What the picture of the game's window shows round the line (core/drawn-text.cjs), a game nobody calibrated: words and icons the
     translation keeps off, how far down there is nothing under the line, and the lower edge of its box (0: none is drawn, or the line
     reaches past it). null: nobody could tell. */
  /* the right edge of the text box as it was seen in the game's picture, for a width the user set in % of the whole game: the last character
     (a closing 」) lay on the frame. One nearer than two fifths of the game is something in the scene, not the frame. */
  const boxSide = (left, width) => { const round = drawnRound(), room = round?.frame && round.aside ? round.aside - left - 4 : 0; return room >= width * .4 ? room : Infinity; };
  const drawnRound = () => {
    if (!written.rects || !profileOn('placement.translationAboveFirst')) return null;
    const map = mapper(written.client), foot = y => { const at = y > 0 && map([0, y - 1, 1, 1]); return at ? at[1] + at[3] : 0; };
    return { boxes: written.rects.map(map).filter(Boolean), plain: foot(written.plain), frame: foot(written.frame), left: written.left > 0 ? map([written.left, 0, 1, 1])?.[0] || 0 : 0, aside: written.aside > 0 ? map([written.aside, 0, 1, 1])?.[0] || 0 : 0, icons: written.icons && map(written.icons), bottom: Math.min(innerHeight, map.bounds[3]) };
  };
  function placeBand(win, sentence, area, text) {
    /* `text`: the window's own data names the first character's place, the size and the row step (catsystem2-window.cjs). Its first row
       stands on the game's, the reading above it */
    const own = area.text, region = own ? { ...area, x:own.x, y:own.y, w:own.w, h:area.y + area.h - own.y, size:own.size, step:own.step } : area;
    const client = b.gameArea?.(), rect = b.gameReferenceRect(region, client);
    if (!rect) return false;
    const minX = Math.max(2, client.left + 2), maxX = Math.min(innerWidth - 2, client.left + client.width - 2);
    const minY = Math.max(2, client.top + 2), maxY = Math.min(innerHeight - 2, client.top + client.height - 2);
    const left = Math.max(minX, rect.left), right = Math.min(maxX, rect.right);
    const top = Math.max(minY, rect.top), bottom = Math.min(maxY, rect.bottom);
    if (right - left < 40 || bottom - top < 12) return false;
    const records = page?.lines || [], cur = records.findLast(l => [...l.text].filter(c => !blank(c)).join('').includes(text));
    // An armed page can hold several visible native lines at once. Keep their own rows and move the page as a unit.
    if (cur && severalLines()) return false;
    if (bandWindow !== win) { const oldPage = page; page = null; release(true, false); page = oldPage; }
    bandWindow = win;
    win.classList.add('megulit-dialogue-band', 'megulit-anchor-window');
    win.classList.toggle('megulit-band-own-rows', !!own && b.textPlaceMeasuredArea());
    const body = document.body;
    body.classList.add('megulit-anchored');
    body.classList.remove('megulit-place-garbled','megulit-place-asleep');
    if (pageOwn) { pageOwn = false; briefSync(false); }
    const native = gameDrawn() || cur && page?.awake && !page.armed;
    document.body.classList.toggle('megulit-place-game-drawn', !!native);
    const retired = bandRetired?.sentence === sentence && bandRetired.sequence === sentence.dataset.sequence && bandRetired.text === text;
    body.classList.toggle('megulit-place-gone', retired);
    body.classList.remove('megulit-cleared-translation');
    if (!native && cur) drawn(cur);
    const prefs = b.galPreferences?.() || {};
    // A fixed dialogue area uses the image inside the letterbox. Only this band inherits its font sizes.
    // Measured and per-line script boxes keep their own metrics even when the profile also has a fixed area.
    if (window.MeguLitProfile?.get?.('placement.fitDialogueArea') === true &&
        area === window.MeguLitProfile.get('placement.dialogueArea')) {
      const [w,h] = region.client;
      const scale = window.MeguLitGameStyle.gameScaleFor({settings:prefs, bound:true, dpr:1,
        layout:{clientWidth:w * rect.scale, clientHeight:h * rect.scale}});
      set(win,'--megulit-gal-jp-size',(prefs.japaneseSize * scale).toFixed(2)+'px');
      set(win,'--megulit-gal-cn-size',(prefs.translationSize * scale).toFixed(2)+'px');
      fitBottom = bottom;
    } else clearBandFit(win);
    const clamp = (n,min,max) => Math.max(min,Math.min(max,n));
    const width = right - left, height = bottom - top;
    const l = clamp(left + (Number(prefs.anchorDX) || 0) * client.width / 100, minX, maxX - width);
    const t = clamp(top + (Number(prefs.anchorDY) || 0) * client.height / 100, minY, maxY - height);
    const ruby = prefs.furigana && prefs.display !== 'chinese' ? (Number(prefs.rubyScale) || .55) : 0;
    const chosenPitch = prefs.lineHeight == null || prefs.lineHeightMode === 'pitch' ? b.galLineHeight?.(ruby > 0) : undefined;
    const pitch = Math.max(1.18 + ruby, chosenPitch ?? ((ruby ? 1.85 : 1.4) + (Number(prefs.lineHeight) || 0)));
    const em = Number(region.size) * rect.scale;
    const authoredStep = prefs.lineHeight == null && prefs.sizeSource !== 'user' && prefs.autoGameStyle !== false && em > 4 && Number.isFinite(region.step) && region.step > 0;
    set(win,'--megulit-dialogue-pitch',authoredStep ? Math.max(region.step * rect.scale, ruby ? (1.18 + ruby) * em : 0) + 'px' : String(pitch));
    if (['left','center','right'].includes(region.align)) set(win,'--megulit-band-align',region.align);
    else win.style.removeProperty('--megulit-band-align');
    set(win,'--megulit-band-ruby-room',ruby ? Math.max(.15, ruby + .32 - (pitch - 1) * .5) + 'em' : '0px');
    // Follow the engine's em unless the user chose a size or disabled style sync.
    // The Japanese wraps at the box width. game-fit positions the translation separately.
    if (em > 4 && prefs.sizeSource !== 'user' && prefs.autoGameStyle !== false) set(win,'--megulit-band-jp-size',em.toFixed(2)+'px'); else win.style.removeProperty('--megulit-band-jp-size');
    for (const [key,value] of Object.entries({left:l+'px',width:width+'px','max-width':width+'px',height:'auto',right:'auto',bottom:'auto',margin:'0'})) set(win,key,value);
    // A large manual font may need extra rows before the translation arrives.
    // Only the Japanese determines the initial anchor of this sentence.
    const measureBody = () => sentence.getBoundingClientRect().bottom - win.getBoundingClientRect().top;
    let jpHeight = measureBody();
    // A tall message would otherwise move up through the game's name plate.
    // Fit only this sentence in the authored body; the next starts at full size.
    if (fitBottom != null && jpHeight > maxY - t && prefs.autoScale !== false &&
        prefs.sizeSource !== 'user' && !prefs.anchorDY && !authoredStep) {
      const plate = b.gameReferenceRect(window.MeguLitProfile.get('placement.speakerArea'), client);
      if (plate && l < plate.right && l + width > plate.left && plate.bottom <= t && plate.bottom > maxY - jpHeight) {
        const base = parseFloat(getComputedStyle(sentence).fontSize);
        // Use the measured height, including ruby room, and respect the Japanese size minimum.
        const size = Math.floor(base * height / jpHeight);
        if (size >= 14 && size < base) {
          set(win,'--megulit-band-jp-size',size+'px');
          jpHeight = measureBody();
        }
      }
    }
    const first = own && sentence.querySelector('.char-token:not([data-megulit-leading-space])')?.getBoundingClientRect();
    const lead = first ? first.top + (first.height - parseFloat(getComputedStyle(sentence).fontSize)) / 2 - win.getBoundingClientRect().top : 0;
    const bandTop = clamp(t - lead, minY, maxY - jpHeight);
    set(win,'top',bandTop+'px');
    set(win,'max-height',Math.max(height, maxY - bandTop)+'px');
    ownBottom = own ? bandTop + lead + bottom - top : null;
    appliedOffset = {x:(l-left)/client.width*100,y:(bandTop-top)/client.height*100};
    b.gameFit?.schedule();
    document.getElementById('megulit-page-ahead')?.replaceChildren();
    return true;
  }
  /* name plate (n) and choices (o) the game drew blank: drawn character by character on their boxes in the reader's own
     text style, click-through (a click on an option reaches the game's own blank button underneath) */
  let extras = { items: [], client: null }, extraKey = '';
  /* the game's buttons beside its message (core/overlay-placement.cjs gameButtons) */
  let buttons = { rects: [], client: null }, written = { rects: null, over: [], tags: [], plain: 0, frame: 0, left: 0, aside: 0, client: null };
  /* 2026-11-21 (owner, ファタモルガーナの館 (KiriKiri): 「选项直接没了，而且对话一直少很多很多」): once the engine hide is proven the game draws
     every message-layer line invisible, choices included, while the reader drew only the lines it could align with a hooked
     sentence (this game's hook text is garbled by its text effects: 「いき、い、き」). A line the game drew hidden that the reader
     has not drawn within ORPHAN_MS is drawn from the placement itself: its own text on its own boxes, like a name or a choice.
     Whatever the game hides is on screen. It stays until the game draws over its place or starts a new page. */
  const ORPHAN_MS = 450;
  /* 2026-11-21 (ファタモルガーナの館, owner's recording 02:57Z: after each click the line just read came back in white without ruby for
     0.7 s): the game had cleared its page at the click ([cm]) while the placement still held the line, and this path drew it from
     its boxes. textPlace {gone} (core/overlay-placement.cjs, from an engine that reports its cleared line): that line, the lines
     waiting and the orphans of the page are gone with it; the line stays the anchor for the next one */
  let goneText = '';
  /* the reader's sentence once the game has moved past it. A game that skips places and clears lines faster than their text comes;
     each of those going must not bring the sentence before them back */
  let retiredLine = '';
  /* every text the game took off its page, until it is drawn again. Clicked through fast, a sentence's text can come once that sentence and
     others after it are gone (2026-12-25: up to a choice, and it stood with its translation under the options): it is for the log only */
  const left = new Set();
  const inked = text => [...String(text || '')].filter(c => !blank(c)).join('');
  function leftPage(text) { const t = inked(text); if (!t) return; left.delete(t); left.add(t); if (left.size > 24) left.delete(left.values().next().value); }
  function backOnPage(text) { const t = inked(text); if (t) for (const p of [...left]) if (t.includes(p)) left.delete(p); }
  const hasLeft = text => !!text && left.has(text);
  function pageCleared(text) { leftPage(text); goneText = [...String(text || '')].filter(c => !blank(c)).join(''); retireBand(goneText); waits.clear(); orphanWait = null; if (orphans.length) { orphans = []; extraKey = ''; } schedule(); }
  let orphans = [], orphanWait = null;
  /* 2026-11-21 (owner, ファタモルガーナの館 r30: the choice screen showed its frames and nothing in them): the game draws its options one right
     after the other, each a hidden line of its own; only the last one stayed current for ORPHAN_MS, the others never became orphans. Every
     unclaimed hidden line waits on its own (by text) and is drawn when its time is up, current or not, unless the reader drew it meanwhile */
  const waits = new Map(), drawnRecent = new Set(), readerDrawn = new Set(); /* readerDrawn: lines the engine-placed path drew (one render owner: never an orphan after) */
  /* a placed line replaced before any frame drew it (options arrive within one frame) waits like the current one. One the game has cleared
     does not (hasLeft; the next line's place has emptied goneText by now): 魔法使いの夜（魔法使之夜）, a skipped sentence stood under every later one */
  function noteReplaced(l) { if (!l || l.fallback || !Array.isArray(l.rects) || !l.text) return; const t = [...l.text].filter(c => !blank(c)).join(''); if (!t || hasLeft(t) || readerDrawn.has(t) || drawnRecent.has(t) || waits.has(t) || orphans.some(o => o.text === t)) return; waits.set(t, { at: performance.now(), l }); setTimeout(schedule, ORPHAN_MS + 20); }
  function flushWaits() { const now = performance.now(); for (const [t, w] of [...waits]) if (now - w.at >= ORPHAN_MS) { waits.delete(t); if (t) { drawnRecent.add(t); if (drawnRecent.size > 40) drawnRecent.delete(drawnRecent.values().next().value); } orphanWait = { text: t, at: w.at }; orphan(w.l); } }
  /* 2026-11-21 (owner, ファタモルガーナの館: 「一直挂着一个文本」, an old line drawn after the player had moved on): the player's advance input
     (readerInput complete: a click, Space or Enter in the game, from GalWindowBridge) cancels every orphan still waiting from before it
     (ADV_GRACE: native polling may report the click just after the next line was placed); a line placed before it is not drawn as an
     orphan any more unless the game places it again (stale). Orphans already drawn stay (a click may move nothing on: beside the
     options, on a word the reader takes): this never makes a game worse. Nothing new is drawn, hiding and positions are untouched. */
  const ADV_GRACE = 150;
  const stale = new Set();
  function advanceInput() {
    const now = performance.now(); let changed = false;
    for (const [t, w] of [...waits]) if (w.at < now - ADV_GRACE) { waits.delete(t); stale.add(t); changed = true; }
    if (orphanWait && orphanWait.at < now - ADV_GRACE) { stale.add(orphanWait.text); orphanWait = null; changed = true; }
    if (stale.size > 32) stale.delete(stale.values().next().value);
    (b.textPlaceAdvances = (b.textPlaceAdvances || 0) + 1); pressed(now); return changed;
  }
  b.textPlaceAdvance = advanceInput;
  /* #1132 (QQ essence 2026-11-23: after Alt+H the overlay came back with no text at all until the next line). With the cover off the
     hook stops hiding, the game repaints the current line itself and core reports it `visible` with `hiding` ("the game's line is
     there only until the hide is back"), which also clears its place. Alt+H again puts the hide back, but the game does not repaint
     a line it already shows, so no hidden report comes for it: the reader kept leaving the Japanese to the game and had no place
     for it. When the cover comes back on the same line, the reader takes the line back at once from its last place. */
  let coverOn = true, coverLine = null;
  function coverChanged(enabled) {
    if (enabled === coverOn) return; coverOn = enabled; if (!enabled) turnOver(); window.__megulitRegion?.keepRooms?.(enabled);
    if (!enabled) backAt = page?.armed && page.engineRows ? -1 : 0;
    else if (backAt) { backAt = performance.now(); schedule(); setTimeout(schedule, STILL_MS + 20); }
    if (!enabled) { coverLine = line && !line.cleared && line.text ? { line, text: readerLine() } : null; return; }
    const held = coverLine; coverLine = null;
    const now = readerLine(); if (!held || !now || held.text !== now) return;
    if (drawnByGame && (!drawnHiding || drawnKept)) return; /* reading without hiding: the game's line is really on screen */
    drawnByGame = ''; drawnHiding = false; drawnEmbedded = 0; briefSync(false);
    document.body.classList.remove('megulit-place-gone', 'megulit-place-game-drawn');
    if (!line || line.cleared) line = held.line;
    schedule();
  }
  b.textPlaceCover = coverChanged;
  function bindAdvance() { if (b.textPlaceAdvanceBound || typeof b.galStatus !== 'function') return; b.textPlaceAdvanceBound = true; const previous = b.galStatus; b.galStatus = m => { previous(m); if (m?.type === 'readerInput' && m.complete === true) advanceInput(); if (m?.type === 'gamePress') pressed(performance.now()) /* the same press, told by the mouse hook ahead of the poll (services/reader.cjs) */; if (m?.dialogVisible === false || m?.hookSourceOrigin === 'page-retired') turnOver(); if (typeof m?.coverEnabled === 'boolean') coverChanged(m.coverEnabled); }; }
  /* the reader's own current line, characters only (the engine-placed path draws it: the orphan path never does) */
  function readerOwns(text) { const t = [...String(text || '')].filter(c => !blank(c)).join(''); if (!t) return false; const s = target()?.querySelector('.sentence-text:not(.megulit-old-line)'); const r = s ? [...s.querySelectorAll('.char-token')].map(x => x.textContent).join('').replace(/[\s　]/g, '') : ''; const src = [...String(b.hookSourceText || '')].filter(c => !blank(c)).join(''); return !!(r && (r === t || r.includes(t) || t.includes(r) && r.length >= t.length * .6)) || !!(src && (src === t || src.includes(t))); }
  function orphanItems() { const taken = new Set(extras.items.map(i => [...String(i.text || '')].filter(c => !blank(c)).join(''))); return orphans.filter(o => !taken.has(o.text) && !readerOwns(o.text) && !readerDrawn.has(o.text)).map(o => ({ id: 'orphan:' + o.text, kind: 'l', text: o.text, rects: o.rects, client: o.client })); }
  function overlaps(a, b) { return a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]; }
  /* a new placed line: orphans under its boxes are gone (the game drew over them); a line starting above every orphan is a new page */
  function orphansMeet(l) {
    const rs = (l?.rects || []).filter(r => Array.isArray(r) && r[2] > 0 && r[3] > 0); if (!rs.length || !orphans.length) return;
    const lt = [...String(l.text || '')].filter(c => !blank(c)).join(''); if (orphans.some(o => o.text === lt)) return; /* the orphan itself, frame after frame */
    const top = Math.min(...rs.map(r => r[1])), first = Math.min(...orphans.flatMap(o => o.rects.map(r => r[1])));
    const keep = top <= first ? [] : orphans.filter(o => !o.rects.some(a => rs.some(b => overlaps(a, b))));
    if (keep.length !== orphans.length) { orphans = keep; extraKey = ''; schedule(); }
  }
  /* the placed line is not drawn by the reader (no matching sentence, nothing aligned, no box): after ORPHAN_MS it is drawn from the placement */
  /* 2026-11-21 (owner, ファタモルガーナの館 vs 千恋＊万花): a game whose text effect keeps the hidden line from pairing with the reader's
     (the reader can only redraw it at the game's place, an orphan) is not served by hiding: of the first 20 lines of a game, at least 6
     seen and over 30 % orphans sends galTextEffects once and core shows the game's own text with the translation only (read mode).
     Every counted line is logged (layoutDiagnostic kind=textEffects) so the real rates show in the owner's logs */
  let fx = { game: null, paired: new Set(), orphan: new Set(), sent: false };
  function fxCount(kind, key) {
    key = [...String(key || '')].filter(c => !blank(c)).join(''); if (!key) return;
    if (fx.game !== modeGame) fx = { game: modeGame, paired: new Set(), orphan: new Set(), sent: false };
    if (fx.sent || fx.paired.has(key) || fx.orphan.has(key) && kind === 'orphan') return;
    if (fx.paired.size + fx.orphan.size >= 20 && !fx.orphan.has(key)) return;
    if (kind === 'paired') fx.orphan.delete(key); fx[kind].add(key);
    const n = fx.paired.size + fx.orphan.size, rate = fx.orphan.size / n;
    try { window.__megulitTranslateRequest?.(JSON.stringify({ type: 'layoutDiagnostic', kind: 'textEffects', line: kind, paired: fx.paired.size, orphan: fx.orphan.size, rate: Math.round(rate * 100) })); } catch {}
    if (n >= 6 && rate > .3) { fx.sent = true; try { window.__megulitTranslateRequest?.(JSON.stringify({ type: 'galTextEffects', paired: fx.paired.size, orphan: fx.orphan.size })); } catch {} }
  }
  b.textEffectsCount = () => ({ paired: fx.paired.size, orphan: fx.orphan.size, sent: fx.sent });
  function orphan(l) {
    if (!l || l.fallback || !Array.isArray(l.rects) || !l.text) return;
    const chars = [...l.text], rects = []; chars.forEach((c, i) => { if (!blank(c)) rects.push(l.rects[i]); });
    const text = chars.filter(c => !blank(c)).join('');
    if (text && text === goneText) return; /* the game cleared it (textPlace gone) */
    /* 2026-11-21 (owner: never give way because a line cannot be drawn): a line without real boxes is simply not drawn here */
    if (!text || !rects.length || !rects.every(r => Array.isArray(r) && r[2] > 0 && r[3] > 0)) return;
    /* one render owner (owner 2026-11-21): the line the reader draws itself (its current sentence) is never drawn again from the placement */
    if (readerOwns(text) || readerDrawn.has(text)) return;
    if (window.MeguLitProfile?.get?.('placement.orphanDraw', true) === false) return; /* the game's diff: nothing is drawn from the placement */
    /* page.pageVerdict: a line of the page on the screen is the page's to draw (装甲悪鬼村正（装甲恶鬼村正）, Alt+H off and on: both lines of the
       page were placed again just before their page came; the first was drawn from its placement too, in rows' glyphs over the columns) */
    if (page?.awake && page.armed && profileOn('page.pageVerdict') && page.lines.some(l => l.text.replace(/\s/g, '') === text)) return;
    if (orphans.some(o => o.text === text) || stale.has(text)) return;
    /* 2026-11-21 (owner, ファタモルガーナの館 r33: a clump of characters in the middle of the screen; two lines on top of each other):
       the text effect redraws one place again and again, and a frame of two passes puts two characters on one box
       (「………自分……の自死体…分…の自だ…」). Such a frame is not a line: it is never drawn */
    { const near = (a, c) => Math.abs(a[0] - c[0]) < Math.min(a[2], c[2]) * .5 && Math.abs(a[1] - c[1]) < Math.min(a[3], c[3]) * .5; for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) if (near(rects[i], rects[j])) return; }
    const now = performance.now();
    if (orphanWait?.text !== text) { if (!waits.has(text)) waits.set(text, { at: now, l }); if (waits.size > 16) waits.delete(waits.keys().next().value); orphanWait = { text, at: waits.get(text).at }; setTimeout(schedule, ORPHAN_MS + 20); if (now - orphanWait.at < ORPHAN_MS) return; }
    if (now - orphanWait.at < ORPHAN_MS) return;
    /* one place, one line: an orphan whose boxes the new one covers is an earlier frame of it (the last one wins) */
    fxCount('orphan', text);
    orphans = orphans.filter(o => !o.rects.some(a => rects.some(c => overlaps(a, c)))).concat({ text, rects, client: l.client }).slice(-12); extraKey = ''; orphanWait = null; schedule(); waits.delete(text);
    const log = b.textPlaceOrphans || (b.textPlaceOrphans = []); log.push(text.slice(0, 40)); if (log.length > 30) log.shift();
  }
  /* 2026-11-21 (ファタ acceptance 3/9: the line just read came back in white 0.45 s after the next one): a line the reader drew is
     remembered as drawn, so its replacement never queues it as an undrawn option (noteReplaced) */
  function drawn(l) { document.body.classList.remove('megulit-place-garbled'); const t = l ? [...String(l.text || '')].filter(c => !blank(c)).join('') : ''; waits.delete(t); if (t) { readerDrawn.add(t); if (readerDrawn.size > 40) readerDrawn.delete(readerDrawn.values().next().value); } if (orphanWait?.text === t) orphanWait = null; if (orphans.some(o => o.text === t)) { orphans = orphans.filter(o => o.text !== t); extraKey = ''; } }
  /* 2026-12-08 (owner: 名字牌也换成 MeguLit 的字, 「和正文一样」可点读) a name MeguLit draws opens the same look-up card as a line
     (selection.js b.lookupAt), anchored on the characters of the word that was found; hover marks the character like a line's */
  function extraLookup(group, text) {
    const spans = [...group.children], at = i => spans.find(s => s.dataset.megulitChar === String(i));
    for (const span of spans) {
      span.addEventListener('mouseenter', () => span.classList.add('hovered'));
      span.addEventListener('mouseleave', () => span.classList.remove('hovered'));
      span.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); b.lookupAt?.({ text, position: Number(span.dataset.megulitChar), rects: (start, end) => { const out = []; for (let i = start; i < end; i++) { const s = at(i); if (s) out.push(s.getBoundingClientRect()); } return out; }, point: { x: e.clientX, y: e.clientY } }); });
    }
  }
  // An engine can leave the first characters blank before the reader
  // receives a whole sentence. Keep the prefix out of its text and let
  // the real sentence take over on the same paint as its tokens arrive.
  let typing = null, typingTimer = 0;
  function typePreview(item) {
    clearTimeout(typingTimer);
    typing = item;
    if (item) typingTimer = setTimeout(() => { typing = null; schedule(); }, 1200);
  }
  /* The characters of a sentence this layer already showed while the game typed it, as an extra or as a row of the page that the reader
     had not read yet. The reader starts its own typing after them (hook-reader.js), so a sentence that stood on the screen does not go
     blank and type a second time. */
  let shownAhead = null;
  const flatRow = v => [...String(v || '')].filter(c => !blank(c)).join('');
  /* page.rowsAsTyped: the page's rows arrive after the sentence was already drawn from its typing. Rows that still hold less than that wait behind it, or the sentence would shrink and type again. */
  function pageBehindTyping() {
    if (!typing || !page?.awake || !profileOn('page.rowsAsTyped')) return false;
    const rows = page.lines.map(l => flatRow(l.text)).join(''), drawn = flatRow(typing.text);
    return rows.length < drawn.length && drawn.startsWith(rows);
  }
  function takeRowsAhead() {
    const was = shownAhead; if (!was || !page?.lines.length) return; shownAhead = null;
    if (performance.now() - was.at > 1500) return;
    let left = was.text;
    for (const l of page.lines) {
      const row = flatRow(l.text); if (!row) continue;
      const n = left.startsWith(row) ? [...row].length : row.startsWith(left) ? [...left].length : 0; if (!n) return;
      onScreen.set(l.id, Math.max(onScreen.get(l.id) || 0, n)); left = left.slice(row.length); if (!left) return;
    }
  }
  b.takeShownAhead = text => {
    const now = performance.now(), flat = v => [...String(v || '')].filter(c => !blank(c)).join(''), T = flat(text), was = shownAhead; shownAhead = null;
    if (!on || !T) return 0;
    let shown = was && now - was.at <= 1500 && T.startsWith(was.text) ? [...was.text].length : 0;
    for (const l of page?.lines || []) {
      const src = clones.get(l.id); if (!src?.__megulitAhead || !src.__megulitShown?.isConnected) continue;
      const L = flat(l.text), at = L.includes(T) ? L.indexOf(T) : T.startsWith(L) ? 0 : -1; if (at < 0) continue;
      shown = Math.min([...T].length, [...L.slice(at)].length, src.__megulitBegun || Infinity); reveal = { id: l.id, n: shown, t: now };
    }
    let n = 0; for (const c of text) { if (!shown) break; n++; if (!blank(c)) shown--; }
    return n;
  };
  /* the line's look for the names and options: kept, since options come back from the game's log or menu with no line on screen yet
     (2026-12-23 レイジングループ（人狼村之谜）: they were drawn in the page's plain font then) */
  const EXTRA_LOOK = ['color', 'font-family', 'font-weight', 'text-shadow', '-webkit-text-stroke', 'paint-order']; let extraLook = null;
  function drawExtras() {
    let layer = document.getElementById('megulit-place-extras');
    if (typing && (!on || page && !pageBehindTyping() || extras.items.some(i => i.kind === 'b') || readerLine() === typing.text.replace(/\s/g, ''))) typePreview(null);
    // A single dialogue surface can turn pages faster than the sentence stream.
    // Show that draw only until its own tokens arrive. Never queue a skipped page.
    const ahead = on && !page && !drawnByGame && line?.currentOnly && !line.cleared && !extras.items.some(i => i.kind === 'b') &&
      readerLine() !== line.text.replace(/\s/g, '') ? { kind: 'l', text: line.text, rects: line.rects, client: line.client } : null;
    const preview = (typing || ahead) && !document.body.classList.contains('megulit-gal-zh-only') && !b.textPlaceUsesDialogueArea() ? (typing || ahead) : null;
    document.body.classList.toggle('megulit-typing', !!preview);
    // A hidden backlog page (kind b) is drawn even with the placement off: a paged engine lays its dialogue out elsewhere.
    const all = !on ? extras.items.filter(item => item.kind === 'b') :
      (preview ? extras.items.concat(preview) : extras.items.concat(orphanItems())).filter(item => !item.game); // game: a name plate the game draws, only kept clear of
    /* what is drawn, not what is known: an orphan the reader has taken over since leaves the layer */
    const key = on || all.length ? String(on) + JSON.stringify(extras) + JSON.stringify(all) + (preview ? JSON.stringify(preview) : '') + innerWidth + 'x' + innerHeight + JSON.stringify(b.galLayoutInfo?.() || null) : '';
    if (key === extraKey) return; extraKey = key;
    if (!all.length) { if (layer) { layer.remove(); window.__megulitHitRegionsRefresh?.(true); } return; }
    if (!layer) { layer = document.createElement('div'); layer.id = 'megulit-place-extras'; layer.setAttribute('aria-hidden', 'true'); document.body.append(layer); }
    const ref = document.querySelector('.sentence-window .char-token') || (preview && target());
    if (ref) { const cs = getComputedStyle(ref); extraLook = EXTRA_LOOK.map(p => [p, cs.getPropertyValue(p)]); }
    const map = mapper(extras.client);
    layer.replaceChildren();
    for (const item of all) {
      // Some engines measure the spaces too. Keep the complete hit area in the transport.
      // Only skip a cell when the engine supplied one for every character.
      const text = [...item.text], chars = text.filter(c => !blank(c));
      const cells = text.length === item.rects.length ? item.rects.filter((_, i) => !blank(text[i])) : item.rects;
      const boxes = cells.map(item.client ? mapper(item.client) : map);
      if (!boxes.length || !boxes.every(Boolean)) continue;
      const size = fontPx(boxes, boxes.map(r => r[2]), item.emBox);
      if (item.kind === 'l') shownAhead = { text: chars.join(''), at: performance.now() };
      const group = document.createElement('div'); group.className = 'megulit-place-extra megulit-place-' + (item.kind === 'n' ? 'name' : item.kind === 'l' ? 'line' : item.kind === 'b' ? 'backlog' : 'choice');
      chars.forEach((c, i) => { const r = boxes[i]; if (!r) return; const span = document.createElement('span'); span.textContent = c;
        span.style.cssText = 'position:absolute;left:' + r[0] + 'px;top:' + r[1] + 'px;width:' + r[2] + 'px;height:' + r[3] + 'px;line-height:' + r[3] + 'px;font-size:' + size + 'px;text-align:center;white-space:pre';
        for (const [p, v] of extraLook || []) span.style.setProperty(p, v);
        if (item.kind === 'o' && /^#[0-9a-f]{6}$/.test(item.accent)) span.style.color = item.accent;
        if (item.kind === 'l' && /^#[0-9a-f]{6}$/.test(item.color)) span.style.color = item.color; // the ink the game types this sentence in
        // Keep the pen and line height when a history row scrolls through the top of its viewport.
        if (item.kind === 'b' && item.cropTop > 0 && item.cropTop < 1) span.style.clipPath = 'inset(' + (item.cropTop * 100) + '% 0 0)';
        span.dataset.megulitChar = String(i); group.append(span); });
      if (item.kind !== 'l') extraLookup(group, chars.join(''));
      layer.append(group);
    }
    /* a glyph the game sets narrower than the reader's font draws it (「…」 at about half its size in 塩味の夢の中（在咸味的梦中）'s font)
       is pressed into its own box, as the game's is: at full width neighbouring glyphs run into each other */
    for (const span of layer.querySelectorAll('span[data-megulit-char]')) {
      const range = document.createRange(); range.selectNodeContents(span);
      const w = range.getBoundingClientRect().width, box = parseFloat(span.style.width);
      if (w > box * 1.05) { span.style.transform = 'scaleX(' + (box / w).toFixed(3) + ')'; span.style.transformOrigin = 'center'; }
    }
    window.__megulitHitRegionsRefresh?.(true);
  }
  /* 2026-11-20 (CHAOS;CHILD two-row line: closed up to 1.45 the furigana of the second row sat on the first row's glyphs): the
     tightest row pitch that still leaves the ruby its own height above the next row (ruby scale of the text, plus a small gap) */
  function closeRows(n) { const rs = parseFloat(getComputedStyle(n).getPropertyValue('--megulit-ruby-scale')) || .55; return String(Math.max(1.45, Math.round((1 + rs + .12) * 100) / 100)); }
  /* Alt+T 文字 → 「译文放不下时自动缩小」 (translationAutoShrink): off keeps the user's translation size everywhere here */
  function autoShrink() { return b.galPreferences?.()?.translationAutoShrink !== false; }
  /* Alt+T 文字 → 「译文放不下时自动挪开」 (translationAutoPlace, off unless switched on): off keeps the translation under the Japanese */
  function autoPlace() { return b.galPreferences?.()?.translationAutoPlace === true; }
  function resetClip(row) {
    if (!row) return 0;
    const scrollTop = row.scrollTop;
    for (const p of ['max-height', 'overflow-y', 'overscroll-behavior', 'translate']) row.style.removeProperty(p);
    // Measure at full width, without the previous translation's arrow gutter.
    row.removeAttribute('data-scroll');
    row.classList.remove('megulit-cn-tail', 'megulit-cn-plate');
    return scrollTop;
  }
  // Retained bitmaps can have neighbours on either side. Take the nearest free band under the line
  // that holds a row even if another band would hold the entire translation.
  // others: boxes to stay clear of, by gap or by a distance of their own ([x, y, w, h, distance]).
  function freeBand(row, start, end, others, gap) {
    const intervals = [];
    let from = start;
    for (const r of others) {
      const off = r[4] ?? gap;
      if (r[1] - off > from) intervals.push([from, Math.min(end, r[1] - off)]);
      from = Math.max(from, r[1] + r[3] + off);
      if (from >= end) break;
    }
    if (from < end) intervals.push([from, end]);
    const full = row.getBoundingClientRect().height;
    for (const [lo, hi] of intervals) {
      const height = full <= hi - lo ? full : b.translationRows(row, hi - lo);
      if (height > 0) return { y: lo, hi, height, whole: height === full };
    }
    return null;
  }
  // The last row of a line drawn on [x, y, w, h] boxes: where it ends, and its height.
  function lastRow(rects, beside = true) {
    const low = Math.max(...rects.map(r => r[1] + r[3] / 2)), row = rects.filter(r => Math.abs(r[1] + r[3] / 2 - low) < r[3] / 2);
    return { x: Math.max(...row.map(r => r[0] + r[2])), y: Math.min(...row.map(r => r[1])), h: Math.max(...row.map(r => r[3])), beside };
  }
  /* What the game says is a name (its name plate drawn in place, or a row of the page that is one): no text of the story */
  const isName = l => String(l.id).endsWith('.name');
  /* Where a translation above the line may end (placement.translationAboveFirst): over the readings of the line's first row, and over a
     name that stands in its way, never on it. A speaker the engine told only the lower edge of (over) has its row above that edge; one
     nobody told of (2026-12-24, a KiriKiri game that draws its names itself) is allowed for over a spoken line. */
  function clearAbove(row, edge, upper, gap, rb, tall) {
    const sentence = row.closest('.sentence-window')?.querySelector('.sentence-text:not(.megulit-old-line)');
    const read = [...sentence?.querySelectorAll('.megulit-ruby-base[data-megulit-reading]') || []].find(n => { const r = n.getBoundingClientRect(); return r.height && r.top < upper + r.height / 2; });
    if (read) edge = Math.min(edge, upper - gap - parseFloat(getComputedStyle(read, '::before').fontSize));
    for (const n of namesOver(upper, tall, rb.left, true)) if (n[0] < rb.right && n[0] + n[2] > rb.left && n[1] < edge && n[1] + n[3] > edge - rb.height) edge = Math.min(edge, n[1] - gap);
    return edge;
  }
  /* the names over a line, from the lowest up; guess: also one nobody told of, where a line has one as a rule */
  function namesOver(upper, tall, left, guess) {
    const names = extras.items.filter(i => i.kind === 'n').flatMap(i => i.rects.map(mapper(i.client || extras.client)))
      .concat(page ? page.lines.filter(isName).flatMap(l => l.rects).map(pageMap()) : []).filter(Boolean).sort((a, z) => z[1] - a[1]);
    const said = page?.lines.findLast(l => l.over > 0), low = said && pageMap()([0, said.over - 1, 1, 1]), foot = low ? low[1] + low[3] : upper;
    /* 2026-12-25 (a Ren'Py game opened again): nor is it known of a line without quotes before the picture round it was read */
    const looked = !!drawnRound(), plate = tall * (looked ? 1.4 : 1.8);
    if (!names.length && (low || guess && (!looked || /^\s*[「『（(“"]/.test(readerLine())))) names.push([left, foot - plate, 1, plate]);
    /* a name read off the picture is its characters; the plate under them goes on to the right (2026-12-25, a NeXAS game: the third row lay on it) */
    names.push(...(drawnRound()?.boxes || []).map(n => n[1] + n[3] <= upper ? [n[0], n[1], n[2] + tall * 4, n[3]] : n)); return names.sort((a, z) => z[1] - a[1]);
  }
  /* the characters of the page that are not the sentence's own: the other lines, and what its line says before it */
  function otherText(text) {
    if (!page) return [];
    const cur = page.lines.findLast(l => text && l.text.includes(text)), at = cur ? [...cur.text.slice(0, cur.text.indexOf(text))].length : 0;
    return page.lines.filter(l => l !== cur && !isName(l)).flatMap(l => l.rects).concat(cur ? cur.rects.slice(0, at) : []).map(pageMap()).filter(Boolean);
  }
  /* One fit for pinned rows, native Japanese, NVL pages and individual glyphs. A short translation stays at its natural
     position, including the configured gap. One that does not fit takes the first of these places that holds a whole row:
     1. under the line, down to the strip kept for the game's buttons; the configured gap gives way before the place does;
     2. the rest of the line's own last row, right of its last character (line: where that row is; for a centred line after 3; not for translationAboveFirst);
     3. above a line that is alone on the screen (upper: its top edge), clear of the speaker's name;
     4. one row on a plate, right above the line (b.translationRowOver): on a page of several paragraphs it covers one
        already read, never the line itself. The strip of the game's buttons stays free throughout.
     placement.translationAboveFirst, for a line alone on the screen: 1 with the whole rows it holds, one of them is enough (the wheel
     brings the rest), then 3, then 4; never 2 (decided 2026-12-25). There 1 counts the characters
     of its rows: the blank leading over the first and under the last takes no room from them. (2026-12-25, a KiriKiri game, a last row
     of five characters: the translation began right of them, with a free row under the line.) Where the picture of the game's window was read (drawnRound), 1 reaches down to the first thing drawn under the line, however small the
     strip leaves it, and never past the lower edge of the line's box; without such an edge one row of 1 down to the game's own edge, off
     its words and icons, comes before 3, with one after it.
     In each place 译文自动缩小 may take the size down to .8 if that shows all of it; otherwise the user's size stands, the
     whole rows that fit are shown and the wheel brings the rest.
     2026-12-27 (maintainer): all of that only with 「译文放不下时自动挪开」 on. Off, as it comes, the translation stays under the line: whole
     where it fits, else one row of it, down to the edge of the game (floor) and off its buttons, and the wheel brings the rest. The other
     places are left for a line with not one row of the game's window under it.
     2027-01-01 (maintainer): with 「译文位置」 on 日文上面 (b.translationAbove) all of that comes after the room over the line, if that holds a row. */
  function clipAt(row, bounds, scrollTop, options = {}, above = false) {
    if (!above && options.line && b.translationAbove()) { const done = clipAt(row, bounds, scrollTop, options, true); if (done !== undefined) return done; }
    const { side = Infinity /* the right edge of the text box */, gap = 4, shrink = [], align, line, upper = bounds[1], alone = false, size = 0 /* the game's characters */, floor = bounds[3] /* of the game */, head = upper /* the top of its first characters */ } = options;
    let others = options.others || [];
    const [left, top, right, bottom] = bounds;
    let rb = row.getBoundingClientRect();
    if (!rb.height || bottom <= top) return;
    const lines = others /* the other lines of the game's page */;
    const first = Math.max(0, top), edge = Math.min(innerWidth, right), aboveFirst = alone && window.MeguLitProfile?.get?.('placement.translationAboveFirst', false) === true;
    const round = aboveFirst ? drawnRound() : null, boxed = !!round && round.frame > (line ? line.y + line.h : top);
    /* off the lower edge of the window by the 8 px a translation keeps from its sides (oneUnder: a single row that has no room for that goes right under the line) */
    const low = boxed ? round.frame : Math.max(Math.min(innerHeight, bottom), round ? Math.min(round.plain, round.bottom) : 0), last = round ? Math.min(round.bottom - 8, low) : low;
    const width = edge - Math.max(0, left);
    if (rb.width > width) {
      set(row, 'max-width', Math.max(1, width) + 'px');
      rb = row.getBoundingClientRect();
    }
    /* A button of the game takes no part of the translation: rows that would run into one end left of it, and where that leaves
       less than half their width they end above it. */
    /* 2027-01-02 (たいせつなきみのために、ぼくにできるいちばんのこと（只要你不再悲伤）, a box of glass): a piece of the character behind the box, taken for something
       the game wrote there, sent the translation a row and more down, to the same place whatever gap was set, and its second row had no room left.
       What has a whole row of the box free under it is no menu at the foot of the box. The row of icons is told apart (icons) and stays clear. */
    const scene = k => boxed && !above && line && k[1] + k[3] > line.y + line.h && !(round.icons && Math.abs(k[1] - round.icons[1]) < 2 && Math.abs(k[0] - round.icons[0]) < 2) && last - k[1] - k[3] - gap >= b.translationRow(row);
    const pressed = b.gameButtonBoxes().concat((round?.boxes || []).filter(k => !scene(k))), keys = pressed.filter(k => k[0] < rb.right && k[0] + k[2] > rb.left);
    const met = above ? [] : keys.filter(k => k[1] < Math.min(rb.bottom, last) && k[1] + k[3] > rb.top);
    if (met.length) {
      const room = Math.min(...met.map(k => k[0])) - gap - Math.max(0, rb.left);
      if (room >= rb.width / 2) { set(row, 'max-width', room + 'px'); rb = row.getBoundingClientRect(); }
      else others = others.concat(met).sort((a, z) => a[1] - z[1]);
    }
    /* The same for the place and the width a row is tried at, whichever that is: the buttons under or over it bound its room. */
    const keysIn = (from, to) => pressed.filter(k => k[0] < to && k[0] + k[2] > from);
    const clear = () => others.concat(keysIn(rb.left, rb.right).map(k => [...k.slice(0, 4), 0])).sort((a, z) => a[1] - z[1]);
    const base = parseFloat(getComputedStyle(shrink[0] || row).fontSize) || 16;
    const measured = find => { align?.(); rb = row.getBoundingClientRect(); return find(); };
    const fitted = find => {
      let got = measured(find);
      if (got?.whole || !shrink.length || !autoShrink()) return got;
      const before = shrink.map(n => n.style.getPropertyValue('font-size'));
      shrinkTo(shrink, base, Math.ceil(base * .8), () => (got = measured(find))?.whole === true);
      if (got?.whole) return got;
      shrink.forEach((n, i) => before[i] ? set(n, 'font-size', before[i]) : n.style.removeProperty('font-size'));
      return measured(find);
    };
    // The blank leading over (and under) the characters of a row.
    const leading = () => Math.max(0, b.translationRow(row) - (parseFloat(getComputedStyle(row.querySelector('.megulit-cn-output') || row).fontSize) || base)) / 2;
    /* the game's characters reach past their boxes by this much (Majiro: 36 px ones in boxes of 30): the translation's row starts under them */
    const spill = round && line ? Math.max(0, (size - line.h) / 2) : 0;
    const under = () => {
      const got = freeBand(row, Math.max(first, rb.top), last, clear(), gap);
      if (aboveFirst && line && !got?.whole) {
        const lead = leading(), more = freeBand(row, Math.max(first, line.y + line.h + spill - lead), round ? last + lead : Math.min(innerHeight, last + lead), clear(), gap);
        if (more && more.height > (got?.height || 0)) { const height = more.whole || autoPlace() ? more.height : Math.min(more.height, b.translationRow(row)); return { ...more, height, y: autoPlace() ? more.hi - height : Math.max(more.y, Math.min(rb.top, more.hi - height)) }; }
      }
      if (got || !line || line.y + line.h >= rb.top) return got;
      const near = freeBand(row, Math.max(first, line.y + line.h), last, clear(), gap);
      return near && { ...near, y: near.hi - near.height };
    };
    const oneUnder = () => {
      const lead = leading(), got = freeBand(row, Math.max(first, line.y + line.h + spill - lead), round.bottom + lead, clear(), gap);
      return got && { ...got, y: Math.min(Math.max(got.y, rb.top), Math.max(line.y + line.h + spill - lead, Math.min(got.hi, round.bottom - 8 + lead) - b.translationRow(row))), height: Math.min(got.height, b.translationRow(row)), whole: got.whole && got.height <= b.translationRow(row) + 1 };
    };
    const beside = (down = 0 /* how far down the window may be used: to its edge when nothing else is left */) => {
      const x = line.x + line.h * .5, beyond = others.concat(pressed).filter(o => o[0] >= line.x - 1 && o[1] < line.y + line.h && o[1] + o[3] > line.y);
      const room = Math.min(edge, side, ...beyond.map(o => o[0] - gap)) - x;
      if (room < base * 6) return null;
      const width = row.style.getPropertyValue('max-width');
      row.classList.add('megulit-cn-tail');
      set(row, 'max-width', room + 'px');
      rb = row.getBoundingClientRect();
      const end = Math.min(Math.max(low, line.y + line.h, down) /* all of it here comes before a row pressed to the window's edge */, ...others.filter(o => o[1] > line.y + 1 && o[0] < x + room && o[0] + o[2] > x).map(o => o[1]));
      // The blank leading of its rows may reach past the Japanese row; its characters stay beside it, centred on it: larger ones (24 px
      // beside 20 px) reach past it by half the difference (装甲悪鬼村正（装甲恶鬼村正）: 4 px short, it went over the paragraph above). With nothing above the line it goes there as before.
      const lead = leading() + (others.some(o => o[1] < line.y - 1) ? 1 : 0) * Math.max(0, (parseFloat(getComputedStyle(row.querySelector('.megulit-cn-output') || row).fontSize) || base) - line.h) / 2;
      /* 2026-12-25 (an AliceSoft game, a short last row): its second row lay on BACK, SKIP and AUTO right under the message, which took no press. */
      const stop = Math.min(Math.max(line.y, end) + lead, ...keysIn(x, x + room).filter(k => k[1] > line.y + 1).map(k => k[1]));
      const got = freeBand(row, line.y - lead, stop, [], gap);
      if (got && (got.whole || !aboveFirst || !autoPlace())) return { ...got, x, y: Math.max(first, line.y + Math.max(-lead, (line.h - got.height) / 2)) };
      row.classList.remove('megulit-cn-tail');
      if (width) set(row, 'max-width', width); else row.style.removeProperty('max-width');
      return null;
    };
    const ceiling = () => {
      const edge = b.translationUpperEdge(Math.min(last, upper - gap), rb, gap);
      return aboveFirst ? clearAbove(row, edge, upper, gap, rb, line?.h || base) : edge;
    };
    const over = () => {
      const end = ceiling(), floor = Math.max(first, ...keysIn(rb.left, rb.right).filter(k => k[1] < end).map(k => k[1] + k[3]));
      const got = freeBand(row, floor, end, [], gap);
      return got && { ...got, y: got.hi - got.height };
    };
    const plate = () => { const height = Math.min(rb.height, b.translationRow(row)); return { y: b.translationRowOver(ceiling(), first, last, height), height, whole: height === rb.height, plate: true }; };
    const oneRow = find => () => { const got = find(); return got && !got.whole ? { ...got, height: Math.min(got.height, b.translationRow(row)) } : got; };
    /* close under the line, its characters between the line's and the buttons'; where even they do not fit, over the buttons on a plate (the
       press stays theirs), never over another line of the page: 千恋＊万花（千恋万花） has 45 px between the second row and SAVE / LOAD */
    const justUnder = over => () => {
      const lead = line ? leading() : 0, from = line ? line.y + line.h + spill - lead : rb.top;
      const off = (over ? lines : clear()).map(k => [k[0], k[1] + lead, k[2], Math.max(0, k[3] - lead), 0]);
      const got = freeBand(row, Math.max(first, from), Math.min(innerHeight, Math.max(floor, low)) + lead, off, 0);
      return got && over ? { ...got, y: Math.max(got.y, Math.min(rb.top, got.hi - got.height)), over } : got;
    };
    /* 2027-01-01 (サクラノ詩（樱之诗）, three rows down to the edge of the window: the translation went over the box, onto the name): with the switch off
       nothing goes over the line. Where not even the characters of one row fit under it they end at the edge of the game's window; short of more than
       half their size they would lie on the Japanese: the row goes right of its last character. Only a line that ends on the very edge and has no
       room there either, or is centred, has it over the line. */
    const pinned = () => {
      const foot = Math.min(innerHeight, Math.max(floor, low)), edge = Math.min(foot, ...lines.filter(o => line && o[1] >= line.y + line.h - 1 && o[0] < rb.right && o[0] + o[2] > rb.left).map(o => o[1]));
      const lead = leading(), height = Math.min(rb.height, b.translationRow(row)), from = line ? line.y + line.h + spill - lead : rb.top, end = edge + lead - height;
      return from - end <= (edge < foot ? 1 : base * .5) /* between two rows of a page it lies on neither */ && { y: Math.max(first, Math.min(from, end)), height, whole: height === rb.height, over: true };
    };
    /* 「译文位置」 on 日文上面: the last row ends over the line; of a translation with more rows than fit the first is shown, as under it */
    const overLine = () => {
      const lead = leading(), own = align || !parseFloat(getComputedStyle(row).marginTop) ? userGap() - gapMoved() : 0;
      const read = align ? Infinity : b.readingTop(row.closest('.sentence-window')?.querySelector('.sentence-text:not(.megulit-old-line)'), head);
      const room = b.roomOver(rb, first, head, b.translationEdgeOver(head, read, rb.top - line.y - line.h + own, gap, lead), b.translationRow(row) - lead, line.h, { japanese: otherText(readerLine()), guess: aboveFirst });
      if (!room) return null;
      const space = room.to - room.from + lead, height = rb.height <= space + .5 ? rb.height : Math.min(b.translationRows(row, space), autoPlace() ? Infinity : b.translationRow(row));
      return height > 0 ? { y: room.to - height, height, whole: height === rb.height } : null;
    };
    const besideEdge = () => beside(Math.min(innerHeight, Math.max(floor, low)));
    const band = above ? fitted(overLine) : !autoPlace() ? fitted(oneRow(under)) || round && line && fitted(oneUnder) || fitted(oneRow(justUnder(false))) || fitted(oneRow(justUnder(true))) || fitted(pinned) || line?.beside && fitted(oneRow(besideEdge)) || alone && fitted(over) || line && !line.beside && fitted(oneRow(besideEdge)) || fitted(plate) : (aboveFirst ? fitted(under) || round && !boxed && line && fitted(oneUnder) || fitted(over) || boxed && line && fitted(oneUnder) : fitted(under)) || !aboveFirst && (line?.beside && fitted(beside) || alone && fitted(over) || line && !line.beside && fitted(beside)) || fitted(plate);
    /* 2026-12-25 (an AdvHD game): the row ended where the game's icons begin and touched them, with free room over it: it keeps 6 px off them.
       What begins where not even the characters of one row fit under the line is no icon to keep off but the scene behind the box (徒花異譚（徒花异谭）).
       In a box whose edge is known only off what is written in it: seen through glass the scene is not plain either, and the row stood 8 px higher or
       lower from line to line, and jumped when the backlog was closed over the same line (an AliceSoft game) */
    const icon = !round || !line ? Infinity : !boxed ? (round.plain < round.bottom ? round.plain : Infinity) : Math.min(Infinity, ...keysIn(rb.left, rb.right).filter(k => k[1] >= line.y + line.h).map(k => k[1]));
    if (!band) return undefined;
    if (icon < Infinity && !above && !band.plate && band.x === undefined) {
      const lead = leading(), near = line.y + line.h + spill - lead;
      if (band.y > near && icon - near - lead >= b.translationRow(row) - lead * 2) band.y = Math.max(near, Math.min(band.y, icon - 6 + lead - band.height));
    }
    if (band.plate || band.over && pressed.length) row.classList.add('megulit-cn-plate');
    const dx = band.x !== undefined ? band.x - rb.left : Math.min(edge - rb.right, Math.max(0, Math.max(0, left) - rb.left));
    if (!band.whole) {
      set(row, 'max-height', band.height + 'px');
      set(row, 'overflow-y', 'auto');
      set(row, 'overscroll-behavior', 'contain');
      row.setAttribute('data-scroll', '');
    }
    if (dx || band.y !== rb.top) set(row, 'translate', dx + 'px ' + (band.y - rb.top) + 'px');
    if (scrollTop) row.scrollTop = scrollTop;
    b.gameFit?.refreshScroll?.(row);
    return band.whole;
  }
  // The largest size from base down to floor at which fits() holds.
  function shrinkTo(nodes, base, floor, fits) {
    if (!autoShrink()) return;
    const step = Math.max(1, Math.round(base * .03));
    for (let fs = base; !fits() && fs > floor;) { fs = Math.max(floor, fs - step); for (const o of nodes) set(o, 'font-size', fs + 'px'); }
  }
  function set(n, p, v) { if (n.style.getPropertyValue(p) !== v) n.style.setProperty(p, v, 'important'); }
  /* the reader's current line, as the placement compares it (blanks out) */
  function readerLine() {
    const sentence = target()?.querySelector('.sentence-text:not(.megulit-old-line)');
    return sentence ? [...sentence.querySelectorAll('.char-token')].filter(t => !t.closest('.megulit-page-lines') && !t.hasAttribute('data-megulit-leading-space') && !blank(t.textContent)).map(t => t.textContent).join('') : '';
  }
  /* one switch for "the game's own line is on screen, the reader's Japanese stays out": a line the game draws while MeguLit is hiding
     (line model, `hiding`), or a page the layer does not hide (page model, pageOwn). 2026-11-19 (user, 沙耶の唄 1.4.17: the first
     line of a page stayed and MeguLit drew the same line under it): the page branch set megulit-place-game-drawn and took
     megulit-placed away in the same step, and the rule that hides the Japanese needs both. */
  function briefSync(lineBrief) { const brief = lineBrief === true || pageOwn; if (document.body.classList.contains('megulit-game-line-brief') !== brief) document.body.classList.toggle('megulit-game-line-brief', brief); }
  /* 隐藏游戏原文 off: the game's line stands where core/overlay-placement.cjs says. The reader's Japanese is a second text for as long as its
     box is elsewhere; lying on the game's own line neither can be read (吉原彼岸花 trial, started again with the original kept) */
  let gameOwn = null;
  function onGameLine(text) {
    if (!gameOwn || gameOwn.text !== text) return false;
    const sentence = target()?.querySelector('.sentence-text:not(.megulit-old-line)'), r = sentence?.getBoundingClientRect();
    return !!r && r.width > 0 && gameOwn.rects.map(mapper(gameOwn.client)).some(g => g && g[0] < r.right && g[0] + g[2] > r.left && g[1] < r.bottom && g[1] + g[3] > r.top);
  }
  function gameDrawn() {
    const text = on && drawnByGame ? readerLine() : '';
    /* nothing hides the game's text at all (core/overlay-placement.cjs `kept`): every line is the game's, whatever piece of it was told. The
       frame over the game's box (cover-frame.js) covers that text: there the reader's line is drawn */
    const kept = drawnKept && !document.body.classList.contains('megulit-cover-frame-on');
    const drawn = !!text && (kept || drawnByGame.includes(text));
    if (document.body.classList.contains('megulit-place-game-drawn') !== drawn) { document.body.classList.toggle('megulit-place-game-drawn', drawn); window.__megulitHitRegionsRefresh?.(true); }
    /* the same line while MeguLit is hiding the game's text (core/overlay-placement.cjs `hiding`): the game's own line is there until the hide is back, wherever the reader's line sits */
    briefSync(drawn && (drawnHiding || kept));
    if (drawn && !drawnHiding && !kept && !document.body.classList.contains('megulit-cover-frame-on') && onGameLine(text)) briefSync(true);
    /* engine-draw (docs/engine-draw-protocol.md): emb=2, the game drew this line's ruby and Chinese itself; the reader adds nothing */
    const embedded = drawn && drawnEmbedded === 2; if (document.body.classList.contains('megulit-game-embedded') !== embedded) document.body.classList.toggle('megulit-game-embedded', embedded);
    return drawn;
  }
  let reveal = { id: 0, n: 0, t: 0 };
  /* tags a dash token (see the style rule); leave --megulit-dash-color unset when fill tracks currentColor (or gradient
     transparent fill) so ::after inherits currentColor dynamically across read/unread line colour transitions. Only pin
     --megulit-dash-color when a stylesheet sets an explicit non-transparent -webkit-text-fill-color different from color. */
  function applyDashColor(t, fill, color) {
    if (fill && fill !== 'rgba(0, 0, 0, 0)' && fill !== color) t.style.setProperty('--megulit-dash-color', fill);
    else t.style.removeProperty('--megulit-dash-color');
  }
  function refreshDashColors() {
    const list = [...document.querySelectorAll('.sentence-text .char-token.megulit-dash')];
    if (!list.length) return;
    // Two-phase read/write: lift inline/class overrides on all dashes first so the browser runs one style recalc.
    for (const t of list) { t.classList.remove('megulit-dash'); t.style.removeProperty('-webkit-text-fill-color'); }
    const measured = list.map(t => { const cs = getComputedStyle(t); return [t, cs.webkitTextFillColor, cs.color]; });
    for (const [t, fill, color] of measured) {
      applyDashColor(t, fill, color);
      t.classList.add('megulit-dash');
      t.style.setProperty('-webkit-text-fill-color', 'transparent', 'important');
    }
  }
  function markDash(t) {
    if (t.classList.contains('megulit-dash') || !DASH.test(t.textContent || '')) return;
    const cs = getComputedStyle(t);
    applyDashColor(t, cs.webkitTextFillColor, cs.color);
    t.classList.add('megulit-dash');
    /* 2026-11-16 (user: 「──」 drawn as two lines of different widths): a game style's own fill / outline rules outranked
       the dash rule, so the glyph was painted under the drawn line. Inline !important wins over every stylesheet. */
    /* 2026-12-23 (euphoria, gradient text: one dash was two lines, the upper one paler): a gradient style paints the glyph with
       a background clipped to the text, which a transparent fill does not take away. The token paints no background; the
       stroke carries the gradient (gal.js). */
    for (const [p, v] of [['-webkit-text-fill-color', 'transparent'], ['-webkit-text-stroke-width', '0px'], ['text-shadow', 'none'], ['paint-order', 'normal'], ['background-image', 'none']]) t.style.setProperty(p, v, 'important');
  }
  const DASH = /^[‒-―─━⸺⸻]+$/;
  /* how high the game's own letters are, measured on its picture (core/glyph-look.cjs height, in the look as k:share:letters): the font is set to
     the size at which the same letters of it are as high. An engine's font size can be another one than its letters have, and the width of its
     cells says nothing about letters set narrower or wider than they are high */
  let inkTall = null;
  function learnTall(look) { const m = /(?:^|;)k:([\d.]+):([^;:]+)(?::([\d.]+))?/.exec(String(look || '')); if (m) inkTall = { by: Number(m[1]), of: m[2], wide: Number(m[3]) || 0 }; }
  const tallOf = new Map();
  function inkShare(of) {
    const el = document.querySelector('.sentence-window .sentence-text'); if (!el) return 0;
    const font = '100px ' + getComputedStyle(el).fontFamily, key = font + of; if (tallOf.has(key)) return tallOf.get(key);
    if (document.fonts?.check && (!document.fonts.check(font, of) || document.fonts.status === 'loading')) return 0;
    const c = document.createElement('canvas').getContext('2d'); c.font = font; let sum = 0, wide = 0;
    for (const ch of of) { const m = c.measureText(ch); sum += m.actualBoundingBoxAscent + m.actualBoundingBoxDescent; wide += m.actualBoundingBoxLeft + m.actualBoundingBoxRight; }
    const n = [...of].length * 100, by = sum / n; if (tallOf.size > 64) tallOf.clear(); tallOf.set(key, by); wideOf.set(key, wide / n); return by;
  }
  /* how much wider the game sets its letters than our font has them at this size: 1 = as they are. Two fonts differ by less than a tenth */
  const wideOf = new Map();
  function letterStretch(boxes, size) {
    if (!(inkTall?.wide > 0) || !(inkShare(inkTall.of) > 0)) return 1;
    const own = wideOf.get('100px ' + getComputedStyle(document.querySelector('.sentence-window .sentence-text')).fontFamily + inkTall.of), by = median(boxes.filter(Boolean).map(r => r[3])) * inkTall.wide / own / size;
    return by > 1.1 && by < 1.7 ? by : 1;
  }
  /* a proportional font's kana take less than the font size (く in ＭＳ Ｐゴシック half of it): squeezed from a full square into the game's cell they came out half as wide again */
  const advances = new Map();
  function advanceOf(ch, family) {
    const key = family + ch; let by = advances.get(key); if (by) return by;
    if (document.fonts?.check && (!document.fonts.check('100px ' + family, ch) || document.fonts.status === 'loading')) return 1;
    const c = document.createElement('canvas').getContext('2d'); c.font = '100px ' + family; by = Math.min(1, c.measureText(ch).width / 100) || 1;
    if (advances.size > 4096) advances.clear(); advances.set(key, by); return by;
  }
  function glyphSize(shown, boxes, emBox) {
    const cjk = boxes.filter((r, j) => r && shown[j] && /[^\x00-\x7f｡-ﾟ]/.test(shown[j].textContent)).map(r => r[2]);
    const size = fontPx(boxes, cjk, emBox), own = inkTall && inkShare(inkTall.of); if (!(own > 0)) return size;
    const by = median(boxes.filter(Boolean).map(r => r[3])) * inkTall.by / own / size; return Math.abs(by - 1) > .06 && by > .6 && by < 1.7 ? size * by : size;
  }
  function placeGlyphs(sentence, place, size, geom, reported = place, vertical = false) {
    if (size > 0 && !sentence.classList.contains('megulit-old-line')) placedEm = size / clientWide();
    let rubyMoved = false; const narrow = [], family = getComputedStyle(sentence).fontFamily, stretch = vertical ? 1 : letterStretch([...place.values()], size);
    if (sentence.classList.contains('megulit-vertical') !== vertical) {
      sentence.classList.toggle('megulit-vertical', vertical); rubyMoved = true;
      if (!vertical) for (const t of sentence.querySelectorAll('.megulit-upright')) t.classList.remove('megulit-upright');
    }
    for (const base of sentence.querySelectorAll('.megulit-ruby-base')) {
      let rs = [...base.querySelectorAll('.char-token')].map(t => reported.get(t)).filter(Boolean);
      if (!rs.length) continue;
      /* a word the game wrapped (its first characters at the end of a row, the rest on the next): the base is the part
         on the first row, so the reading sits over it; a box over both rows put the reading in the middle of nowhere */
      const top = Math.min(...rs.map(r => r[1])), right = Math.max(...rs.map(r => r[0] + r[2]));
      /* a vertical line wraps into the next column on the left: the base is the part in the word's first column */
      rs = vertical ? rs.filter(r => r[0] + r[2] > right - r[2] * .5) : rs.filter(r => r[1] < top + r[3] * .5);
      const x0 = Math.min(...rs.map(r => r[0])), y0 = Math.min(...rs.map(r => r[1])), x1 = Math.max(...rs.map(r => r[0] + r[2])), y1 = Math.max(...rs.map(r => r[1] + r[3]));
      set(base, 'left', x0 + 'px'); set(base, 'top', y0 + 'px'); set(base, 'width', (x1 - x0) + 'px'); set(base, 'height', (y1 - y0) + 'px');
      base.__megulitOrigin = [x0, y0];
      const key = [x0, y0, x1, y1, size, place.has(base.firstElementChild)].join(',');
      if (base.__megulitRubyGeometry !== key) { base.__megulitRubyGeometry = key; rubyMoved = true; }
    }
    for (const [t, r] of place) {
      const base = t.parentElement?.closest('.megulit-ruby-base'), o = base && sentence.contains(base) && base.__megulitOrigin || [0, 0];
      // Fit full-width ink to the game's narrower advances without changing its height or hit box.
      const wide = /[^\x00-\x7f｡-ﾟ]/.test(t.textContent);
      if (vertical) {
        /* the column is the box's width and the advance its height; half a cell beside another character is set upright */
        const upright = !wide && r[2] < r[3] * .75, height = wide ? Math.max(size, r[3]) : r[3];
        t.classList.toggle('megulit-upright', upright);
        set(t, '--megulit-cell-scale', String(r[3] / height));
        set(t, 'left', (r[0] - o[0]) + 'px'); set(t, 'top', (r[1] - o[1]) + 'px');
        set(t, 'width', r[2] + 'px'); set(t, 'height', height + 'px');
        set(t, 'font-size', size + 'px'); set(t, 'line-height', (upright ? r[3] : r[2]) + 'px');
        markDash(t);
        geom?.push(r.map(Math.round).join(','));
        continue;
      }
      const width = wide ? Math.max(inkTall?.wide > 0 ? size * advanceOf(t.textContent, family) : size, r[2] / stretch) : r[2] / stretch; if (wide && r[2] > 0) narrow.push(r[2] / width);
      set(t, '--megulit-cell-scale', String(r[2] / width));
      set(t, 'left', (r[0] - o[0]) + 'px'); set(t, 'top', (r[1] - o[1]) + 'px');
      set(t, 'width', width + 'px'); set(t, 'height', r[3] + 'px');
      set(t, 'font-size', size + 'px'); set(t, 'line-height', r[3] + 'px');
      /* a dash is one unbroken stroke across its box in the game; fonts draw it short and raised */
      markDash(t);
      geom?.push(r.map(Math.round).join(','));
    }
    if (!sentence.classList.contains('megulit-old-line')) b.letterSet?.(size, narrow.length ? median(narrow) : 0, vertical ? size : median([...place.values()].map(r => r[3])));
    if (vertical) { if (rubyMoved || sentence.querySelector('.megulit-ruby-base:not([data-megulit-reading])')) verticalRuby(sentence, size, [...reported.values()]); }
    else if (rubyMoved) b.measurePlacedRuby?.(sentence);
  }
  /* A vertical line's readings: right of the word, in the gap the game leaves between two columns (its own ruby stands there),
     centred on the word's part in its first column. A reading longer than its word may reach half a reading character past an
     end where no other reading stands; past that it is squeezed along the column, never dropped. gal.js hands a vertical
     sentence's readings here. */
  /* the distance the game keeps between two columns, as a share of a character's width (0: no two columns seen yet). The first column of a
     page has nothing on its right: with all the room it wants, its readings stood larger than those of the columns after it */
  let columnPitch = 0;
  function columnRoom(boxes, width) {
    const wide = median(boxes.map(r => r[2])), at = [...new Set(boxes.filter(r => r[2] >= wide * .7).map(r => Math.round(r[0])))].sort((x, y) => x - y);
    const gaps = at.slice(1).map((x, i) => x - at[i]).filter(g => g >= wide);
    if (gaps.length) columnPitch = Math.min(...gaps) / wide;
    return columnPitch ? columnPitch * width - width : Infinity;
  }
  function verticalRuby(sentence, size, boxes) {
    const scale = parseFloat(getComputedStyle(sentence).getPropertyValue('--megulit-ruby-scale')) || .5;
    /* the columns of the page's other lines stand beside this line's words too */
    if (page?.lines?.some(l => l.vertical)) { const map = pageMap(); boxes = page.lines.flatMap(l => l.rects).map(map).filter(Boolean); }
    const bases = [...sentence.querySelectorAll('.megulit-ruby-base')].filter(x => (x.__megulitReading || x.dataset.megulitReading) && x.__megulitOrigin);
    const usual = columnRoom(boxes, size);
    const span = x => [x.__megulitOrigin[0], x.__megulitOrigin[1], x.__megulitOrigin[1] + (parseFloat(x.style.height) || size)];
    for (const base of bases) {
      const reading = base.__megulitReading || base.dataset.megulitReading, o = base.__megulitOrigin;
      const w = parseFloat(base.style.width) || size, h = parseFloat(base.style.height) || size, right = o[0] + w;
      /* the column on the right whose characters stand beside this word */
      let room = usual;
      for (const r of boxes) if (r[0] >= right - 1 && r[1] < o[1] + h && r[1] + r[3] > o[1]) room = Math.min(room, r[0] - right);
      const want = Math.max(6, Math.round(size * scale)), font = Number.isFinite(room) ? Math.max(6, Math.min(want, Math.floor(room))) : want;
      const beside = edge => bases.some(x => { if (x === base) return false; const [x0, y0, y1] = span(x); return Math.abs(x0 - o[0]) < w / 2 && (Math.abs(y1 - edge) < 2 || Math.abs(y0 - edge) < 2); });
      const length = [...reading].length * font, allowed = h + (beside(o[1]) ? 0 : font / 2) + (beside(o[1] + h) ? 0 : font / 2);
      set(base, '--megulit-vruby-size', font + 'px');
      set(base, '--megulit-vruby-scale', String(length > allowed ? Math.max(.5, allowed / length) : 1));
      set(base, '--megulit-vruby-gap', Math.max(0, Math.min(Math.round(font * .2), Number.isFinite(room) ? Math.floor((room - font) / 2) : font)) + 'px');
      if (base.dataset.megulitReading !== reading) base.dataset.megulitReading = reading;
    }
  }
  b.measureVerticalRuby = sentence => { if (sentence?.classList.contains('megulit-vertical')) schedule(); };
  /* put a sentence's character tokens on their boxes (boxes[j] for the j-th shown token; a missing box = not drawn yet) */
  function layout(sentence, boxes, geom, visible = boxes.length, nativeCells = null, vertical = false, emBox = 0) {
    const tokens = [...sentence.querySelectorAll('.char-token')].filter(t => !t.closest('.megulit-page-lines'));
    const shown = tokens.filter(t => !t.hasAttribute('data-megulit-leading-space') && !blank(t.textContent));
    const size = glyphSize(shown, boxes, emBox);
    /* the graphics layer's boxes have the letters in their middle: a sentence stands in them as it did alone (pin), not 3 or 4 px lower once the
       next one came (Fate/stay night, 2027-01-01) */
    const low = page?.ownRows && !vertical && shown.length ? lowBy(shown[0], size) : 0;
    if (low) boxes = boxes.map(r => r && [r[0], r[1] - low, ...r.slice(2)]);
    for (const t of tokens) if (!shown.includes(t)) t.classList.add('megulit-unplaced');
    const place = new Map(), reported = new Map();
    shown.forEach((t, j) => {
      t.classList.toggle('megulit-native-cell', nativeCells?.[j] === true);
      const r = boxes[j]; if (r) reported.set(t, r);
      if (!r || j >= visible) { t.classList.add('megulit-unplaced'); return; }
      t.classList.remove('megulit-unplaced'); place.set(t, r);
    });
    placeGlyphs(sentence, place, size, geom, reported, vertical);
    return { place, size, shown };
  }
  /* a line (or part of one) the reader has no tokens for: plain characters, in the reader sentence's own classes so they sit and look like its characters */
  /* 2026-12-24 (装甲悪鬼村正 live, Alt+H off and on): of two paragraphs the engine hides the first one a moment earlier. While the reader's
     sentence is still the game's to draw, its class went onto the paragraph above, which then stood nowhere: hidden in the game, blank here */
  const OWN_BY_GAME = 'megulit-native-sentence';
  function plain(text) { const s = document.createElement('div'), like = target()?.querySelector('.sentence-text:not(.megulit-old-line)'); s.className = like ? like.className : 'sentence-text'; s.classList.remove(OWN_BY_GAME); [...text].forEach((c, i) => { const span = document.createElement('span'); span.className = 'char-token'; span.dataset.index = String(i); span.textContent = c; s.append(span); }); return s; }
  function dropOld(win, keep) { for (const n of document.querySelectorAll('.megulit-old-line')) if (!keep || !keep.has(n) || n.parentElement !== win) n.remove(); }
  /* layer 4 page model: the whole page on the game's own places. The reader's line is the page line with its text; the
     page's other lines are drawn from the copy kept when they were the reader's line (ruby, word tokens), or as plain
     tokens when the reader never showed them. No page on screen: nothing is drawn. */
  /* issue 468 (寒蝉鸣泣之时解, full-page NVL: the game's text fills the window and MeguLit could not hide it; the translation sat in
     the reader's own box over the game's lines, and moving that box to the bottom only met other lines). While the game draws a page
     itself and the reader's sentence is on it with places, the translation goes right under that sentence's last row, from its first
     character: a page fills from the top, so the space under the newest sentence is the one place no game text is yet. Japanese is
     the game's own (not drawn again), and the same client and button bounds apply as for a hidden page. */
  function neighbours(cur, map) {
    if (!page.retainedBitmap && !(page.engineRows && profileOn('page.engineRowsFit'))) return [];
    /* the options drawn in place stand right under the question (NScripter select): a translation over them hides them and takes their clicks */
    const options = page.engineRows ? extras.items.filter(i => i.kind === 'o').flatMap(i => i.rects).map(mapper(extras.client)) : [];
    /* an option's row is its own to the edge of the picture: the option's translation stands right of its text (art-text.js beside) */
    const isOption = l => String(l.id).startsWith('option:'), rowOf = r => r && [r[0], r[1], Math.max(r[2], map.bounds[2] - r[0]), r[3]];
    const rows = page.lines.filter(l => l !== cur && !isOption(l)).flatMap(l => l.rects).map(map);
    return rows.concat(options.concat(page.lines.filter(isOption).flatMap(l => l.rects).map(map)).map(rowOf)).filter(Boolean).sort((a, b) => a[1] - b[1]);
  }
  // The page shows nothing besides this stretch of the line: what is above it is the game's picture.
  // The speaker's name is no text of the page either: a line of its own, or in brackets at the head of the row (rUGP: 【武】「…」).
  const headName = (cur, at) => /^[【［\[〔][^【】［］[\]〔〕]{1,16}[】］\]〕]$/.test([...cur.text].slice(0, at).join('')) ? at : 0;
  const alone = (cur, at, count) => {
    const names = profileOn('placement.translationAboveFirst'), from = names && headName(cur, at) ? 0 : at;
    return page.lines.filter(l => !(isName(l) && names)).reduce((n, l) => n + l.rects.filter(Boolean).length, 0) <= cur.rects.slice(from, at + count).filter(Boolean).length;
  };
  function underGameLine(win, sentence) {
    const text = readerLine(), row = win?.querySelector('.megulit-cn-row'); if (!text || !row || !page) return;
    let cur = null; for (let i = page.lines.length - 1; i >= 0; i--) if (page.lines[i].text.includes(text) && page.lines[i].rects.length) { cur = page.lines[i]; break; }
    if (!cur) return;
    const map = pageMap(), at = [...cur.text.slice(0, cur.text.indexOf(text))].length, rs = cur.rects.slice(at, at + [...text].length).map(map).filter(Boolean); if (!rs.length) return;
    const all = page.lines.flatMap(l => l.rects).map(map).filter(Boolean);
    if (row.classList.contains('megulit-vertical-row') !== (cur.vertical === true)) clearVerticalRow(row, cur.vertical === true);
    if (cur.vertical) { document.body.classList.add('megulit-anchored'); win.classList.add('megulit-anchor-window'); verticalRow(row, rs, all, map.bounds, median(rs.map(r => r[2])) || 24, win); return; }
    const x0 = Math.min(...rs.map(r => r[0])), y0 = Math.min(...rs.map(r => r[1])), y1 = Math.max(...rs.map(r => r[1] + r[3]));
    const h = median(rs.map(r => r[3])) || 24, gap = h * .25;
    const [L, T, R, B] = map.bounds, right = Math.max(...all.map(r => r[0] + r[2]));
    document.body.classList.add('megulit-anchored'); win.classList.add('megulit-anchor-window');
    const scrollTop = resetClip(row);
    for (const p of ['margin-left', 'margin-right']) row.style.removeProperty(p);
    set(row, 'max-width', Math.max(1, Math.min(R - x0, Math.max(right - x0, h * 12))) + 'px'); set(row, 'text-align', 'left');
    const parts = [...row.querySelectorAll('*')];
    for (const o of [row, ...parts]) o.style.removeProperty('font-size');
    set(win, 'right', 'auto'); set(win, 'bottom', 'auto'); set(win, 'margin', '0');
    const place = () => { const wr = win.getBoundingClientRect(), rr = row.getBoundingClientRect(); set(win, 'left', (wr.left + x0 - rr.left) + 'px'); set(win, 'top', (wr.top + y1 + gap + gapMoved() - rr.top) + 'px'); };
    place(); place();
    clipAt(row, [L, T, R, b.translationLimit(B, h)], scrollTop, {
      floor: B, gap, shrink: parts.length ? parts : [row], align: place, others: neighbours(cur, map), line: lastRow(rs), upper: y0, alone: alone(cur, at, [...text].length)
    });
  }
  /* A vertical line's translation: in columns as well, left of the line's last column (a page fills leftwards, so that is where no
     game text stands yet), from the top of the page's columns down to their foot. Translation-only mode sets it in the Japanese's
     place. What does not fit before the client's left edge stays in place: the columns that fit are shown, the left edge fades, the
     wheel brings the rest. With 译文自动缩小 on the size goes down first, as for rows. A page that has reached the game's left edge
     leaves no room there: the translation then stands right of the page's first column. 「译文位置」 on 日文上面 puts it there wherever a column of it fits. */
  function clearVerticalRow(row, vertical) {
    row.classList.toggle('megulit-vertical-row', vertical);
    for (const p of ['left', 'right', 'top', 'width', 'height', 'max-width', 'max-height', 'translate', 'font-size', 'line-height']) row.style.removeProperty(p);
    for (const k of ['data-vscroll', 'data-scroll', 'data-more', 'data-fade-top']) row.removeAttribute(k);
    for (const o of row.querySelectorAll('*')) { o.style.removeProperty('font-size'); o.style.removeProperty('line-height'); }
  }
  function verticalRow(row, rs, all, bounds, size, win = null) {
    const [L, T, R, B] = bounds, only = document.body.classList.contains('megulit-gal-zh-only');
    const x0 = Math.min(...rs.map(r => r[0])), x1 = Math.max(...rs.map(r => r[0] + r[2]));
    const top = Math.max(T, Math.min(...all.map(r => r[1]))), foot = Math.min(B, Math.max(Math.max(...all.map(r => r[1] + r[3])), top + size * 12));
    const prefs = b.galPreferences?.() || {}, above = b.translationAbove(), clear = above ? Math.max(0, userGap()) + (prefs.furigana ? size * (Number(prefs.rubyScale) || .55) : 0) : 0;
    const gap = Math.round(size * .25) + (above ? 0 : gapMoved()), before = Math.max(...all.map(r => r[0] + r[2])) + gap + clear, outer = (only ? x1 : x0 - gap) - Math.max(0, L) - 8, rightRoom = Math.min(R, innerWidth) - before - 8;
    const own = userRowLayout(prefs);
    const userCn = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--megulit-gal-cn-size'));
    const base = Number.isFinite(userCn) && userCn >= 10 ? userCn : only ? size : Math.max(12, Math.round(size * .6));
    /* the box of the columns holds one more: the translation stays in it, and the wheel brings the rest of its columns */
    const inner = only ? 0 : x0 - gap - (drawnRound()?.left || x0), leftRoom = inner >= base * Math.max(.9, 1.25 + own.lineHeight) * (autoShrink() ? .86 : 1) && inner < Infinity ? Math.min(outer, inner) : outer;
    const right = !only && (above && rightRoom >= base * Math.max(.9, 1.25 + own.lineHeight) || leftRoom === outer && leftRoom < size * 2.5 && rightRoom > leftRoom), room = Math.max(1, right ? rightRoom : leftRoom);
    let edge = only ? x1 : x0 - gap;
    const scroll = row.scrollLeft, had = row.hasAttribute('data-vscroll');
    row.removeAttribute('data-vscroll'); row.style.removeProperty('max-width');
    set(row, 'height', Math.max(size * 4, foot - top) + 'px');
    /* a hidden page's row stands on the full-window sentence; beside a line the game draws itself the reader's window is moved */
    const place = () => { if (!win) return; const wr = win.getBoundingClientRect(), rr = row.getBoundingClientRect(); set(win, 'left', (wr.left + edge - rr.right) + 'px'); set(win, 'top', (wr.top + top - rr.top) + 'px'); };
    if (win) { set(win, 'right', 'auto'); set(win, 'bottom', 'auto'); set(win, 'margin', '0'); }
    else set(row, 'top', top + 'px');
    set(row, 'font-size', base + 'px'); set(row, 'line-height', String(Math.max(.9, 1.25 + own.lineHeight)));
    for (const o of row.querySelectorAll('*')) { set(o, 'font-size', 'inherit'); set(o, 'line-height', 'inherit'); }
    const fits = () => row.scrollWidth <= room + 1;
    if (!fits() && !only) shrinkTo([row], base, Math.ceil(base * .85), fits);
    /* whole columns: a column cut down the middle reads as another character */
    if (!fits()) {
      const pitch = parseFloat(getComputedStyle(row).lineHeight), columns = Math.floor(room / pitch);
      set(row, 'max-width', (columns > 0 ? columns * pitch : room) + 'px'); row.setAttribute('data-vscroll', ''); if (had && scroll) row.scrollLeft = scroll;
    }
    if (right) edge = before + Math.min(room, row.getBoundingClientRect().width);
    if (!win) set(row, 'right', Math.max(0, innerWidth - edge) + 'px');
    place(); place();
    b.gameFit?.refreshScroll?.(row);
  }
  function pageMap() {
    const map = mapper(page.client), prefs = b.galPreferences?.() || {};
    if (!anchorMode || !(Number(prefs.anchorDX) || Number(prefs.anchorDY))) return map;
    const rects = page.lines.flatMap(l => l.rects).map(map).filter(Boolean);
    if (!rects.length) return map;
    const [l,t,r,bottom] = map.bounds;
    const dx = Math.max(l - Math.min(...rects.map(x=>x[0])), Math.min(r - Math.max(...rects.map(x=>x[0]+x[2])), (Number(prefs.anchorDX) || 0) * (r-l) / 100));
    const dy = Math.max(t - Math.min(...rects.map(x=>x[1])), Math.min(bottom - Math.max(...rects.map(x=>x[1]+x[3])), (Number(prefs.anchorDY) || 0) * (bottom-t) / 100));
    appliedOffset = {x:dx/(r-l)*100,y:dy/(bottom-t)*100};
    const move = value => { const p = map(value); return p && [p[0]+dx,p[1]+dy,p[2],p[3]]; };
    move.bounds = map.bounds;
    return move;
  }
  b.placedOwnRows = () => page?.ownRows === true && page.lines.length > 0;
  /* the lower edge of the speaker's name over a glyph of the page's first row (a plate whose place is known), or null */
  b.placedNameAbove = (top, height) => {
    const ends = extras.items.filter(i => i.kind === 'n').flatMap(i => i.rects.map(mapper(i.client || extras.client))).filter(r => r && r[1] + r[3] / 2 < top).map(r => r[1] + r[3]);
    return ends.length ? Math.max(...ends) : null;
  };
  /* the same as the engine told it with a line that stands on its own, also where the reader lays that line out itself */
  /* the tag a name stands on is exactly as long as it is seen, and ends lower than the name's characters (うたわれるもの 散りゆく者への子守唄（传颂之物）, 2027-01-02) */
  const tagAbove = (top, height, left, right) => {
    let bottom = null;
    if (right > left) for (const n of written.tags.map(mapper(written.client))) {
      const low = n && n[1] + n[3];
      if (n && n[0] < right && n[0] + n[2] > left && low < top + height * .2 && low > top - height * 2 && !(low <= bottom)) bottom = low;
    }
    return bottom;
  };
  b.lineNameAbove = (top, height, left, right) => {
    const edge = !page?.lines?.length && line && !line.fallback && line.over > 0 && mapper(line.client)([0, line.over - 1, 1, 1]), low = edge && edge[1] + edge[3];
    const tag = tagAbove(top, height, left, right);
    return low && low < top + height / 2 && low > top - height * 2 && !(tag > low) ? low : tag;
  };
  /* bottom of the game's row right above a glyph on a page, or null: gal.js fits a reading between the two rows; fill: the part of
     a box its font takes (a box taller than its font leaves room the reading can take) */
  /* left, right: where the reading stands. A name over it that nobody told the page of (one MeguLit draws, one read off the picture) is a row too */
  b.placedRowAbove = (top, height, fill = 1, left, right) => {
    /* a line on its own, not one of a page: the name the game draws over it is all that is known (千恋＊万花（千恋万花）, 2026-12-31) */
    if (!page?.lines?.length) return b.lineNameAbove(top, height, left, right);
    const map = pageMap();
    let bottom = null;
    /* over: the lower edge of the row the game draws itself right above the line (a name on a layer of its own) */
    for (const l of page.lines) {
      const edge = l.over > 0 && map([0, l.over - 1, 1, 1]), low = edge && edge[1] + edge[3];
      if (edge && low < top + height / 2 && (bottom === null || low > bottom)) bottom = low;
    }
    for (const l of page.lines) for (const r of l.rects) {
      const m = r && map(r);
      if (m && m[3] >= height * .7 && m[1] + m[3] / 2 < top && (bottom === null || m[1] + m[3] * (1 + fill) / 2 > bottom)) bottom = m[1] + m[3] * (1 + fill) / 2;
    }
    if (right > left) for (const n of extras.items.filter(i => i.kind === 'n').flatMap(i => i.rects.map(mapper(i.client || extras.client)))
      /* read off the picture under one speaker's line, it stands for the next one's, whose name may be longer (2026-12-25, a Majiro game: a reading
         on the last character of the name). over: what is known before this line's own picture */
      /* 2027-01-01 (3days, a Lass game): the end of the box's frame at the window's edge was taken for such a name, and the reading of every line's
         first word was 8 px set flat. No name begins on the edge itself: what stands there reaches as far as it is seen */
      .concat((drawnRound()?.boxes || written.over.map(mapper(written.client)).filter(Boolean)).filter(r => r[3] >= height * .6 && r[2] <= height * 12).map(r => [r[0], r[1], r[0] <= map.bounds[0] + 1 ? r[2] : Math.max(r[2], height * 5), r[3]]))) {
      const low = n && n[1] + n[3]; /* a box read off a picture is a pixel or two larger than the writing */
      if (n && n[0] < right && n[0] + n[2] > left && n[1] + n[3] / 2 < top && low < top + height * .2 && (bottom === null || low > bottom)) bottom = low;
    }
    const tag = tagAbove(top, height, left, right);
    return tag !== null && !(tag <= bottom) ? tag : bottom;
  };
  /* the engine gives a place to every character, the blanks too; the reader's line and its tokens are matched without them: a line that
     starts with an ideographic space stood one cell to the left until its source came (素晴らしき日々, 2026-12-23), and one with a space
     inside (いろとりどりのセカイ, 「夢？　……」) was never found on the page and stayed where the last page had been */
  function solid(l) {
    const chars = [...l.text], at = chars.flatMap((c, i) => blank(c) ? [] : [i]); if (at.length === chars.length) return l;
    const drawn = at.filter(i => i < l.rects.length);
    return { ...l, text: at.map(i => chars[i]).join(''), rects: drawn.map(i => l.rects[i]), ...(Array.isArray(l.nativeCells) ? { nativeCells: drawn.map(i => l.nativeCells[i]) } : {}) };
  }
  /* page.rowContinues: the reader's line may be a sentence the game added to its page piece by piece (core/sentence-pieces.cjs). The page's
     lines it runs over are one line of the page from then on; joined: id of the first -> ids of all of them */
  const joinWhole = part => { const last = part.at(-1).whole; return last ? { ...last, text: part.slice(0, -1).map(l => l.text).join('') + last.text } : undefined; };
  function joinRuby(part) {
    let from = 0; const all = [];
    for (const l of part) { for (const r of rowRuby.get(l.id) || []) all.push({ ...r, start: r.start + from, end: r.end + from }); from += [...l.text].length; }
    if (all.length) rowRuby.set(part[0].id, all);
  }
  function joinRows(text) {
    const L = page.lines, ids = l => l.ids || [l.id];
    const join = (at, n) => { const part = L.slice(at, at + n); joinRuby(part); L.splice(at, n, { ...part[0], whole: joinWhole(part), ids: part.flatMap(ids), text: part.map(l => l.text).join(''), rects: part.flatMap((l, k) => k === n - 1 ? l.rects : [...l.text].map((c, i) => l.rects[i] || null)) }); return L[at]; };
    for (const [id, all] of joined) {
      const at = L.findIndex(l => l.id === id); if (at < 0) { joined.delete(id); continue; }
      if (!L[at].ids && all.every((x, k) => L[at + k]?.id === x)) join(at, all.length);
    }
    if (!text || L.some(l => l.text.includes(text))) return;
    for (let end = L.length; end > 1; end--) for (let at = end - 2; at >= 0; at--) {
      if (L.slice(at, end).some(l => l.nativeCells)) break;
      if (L.slice(at, end).map(l => l.text).join('').includes(text)) { const l = join(at, end - at); joined.set(l.id, l.ids); return; }
    }
  }
  /* page.newestWaits: the newest line of the page is the one whose source is on its way: it comes in with the reader's own typewriter and
     furigana, not first bare and whole and then typed again. A line no source came for within UNMATCHED_MS is drawn as it is.
     2026-12-25 (an old Majiro game, the page empty for 0.2 to 0.8 s between its sentences): the text came 50 ms after the places, and the screen
     stood empty for that long after the game had its sentence. On a page that was empty the row begins at once, at the typewriter's own pace, and
     the reader's typing goes on after what stands there (takeShownAhead). The same day (Majiro 「……」, its text 0.6 s late; Siglus, a page empty
     for 23 ms): in a game nobody has calibrated any new row that stands alone begins at once, the last page is gone by then. -> true: it waits; a number: so many characters; false: all of it */
  function waitsForSource(l, begun = false) {
    if (l !== page.lines.at(-1) || clones.has(l.id) && !begun || !profileOn('page.newestWaits')) return false;
    const now = performance.now();
    if (newest?.id !== l.id) { newest = { id: l.id, at: now, begins: page.lines.length === 1 && (profileOn('page.rowsAsTyped') || emptyAt > 0 && now - emptyAt >= 100) }; setTimeout(schedule, UNMATCHED_MS + 20); }
    if (now - newest.at >= UNMATCHED_MS) return false;
    if (!newest.begins) return true;
    const pace = window.MeguLitTypewriter?.pace?.() || 0; if (!pace) return false;
    schedule(); return 1 + Math.floor((now - newest.at) * pace / 1000);
  }
  const joined = new Map(); let newest = null, emptyAt = 0 /* since when the page has had no line */;
  /* page.engineRowsFit: how wide the game's text box is, from the widest row a sentence of this page or an earlier one was broken at (the
     same left edge, the same size); 0 = no sentence was broken yet. Without it a translation got 34 characters of room, and ran out of a
     box that takes 28. A row that ends in a punctuation mark was most likely ended by the script, well before the box's edge (13
     characters of an AliceSoft box that takes 38): it says nothing about the box */
  const ROW_ENDS = /[\p{P}\s～〜♪♥☆]/u;
  let widest = null, wrapped = null;
  function wrapWidth(cells, chars, x0, size, [L, , R]) {
    if (!profileOn('page.engineRowsFit')) return 0;
    if (wrapped && (Math.abs(wrapped.x0 - x0) > size * 1.5 || Math.abs(wrapped.size - size) > size * .06)) wrapped = null;
    if (widest && (Math.abs(widest.x0 - x0) > size * 1.5 || Math.abs(widest.size - size) > size * .06)) widest = null;
    const last = Math.max(...cells.filter(Boolean).map(r => r[1])), ends = [];
    cells.forEach((r, i) => {
      if (!r || r[1] >= last - size * .6) return;
      const row = ends.find(e => Math.abs(e.r[1] - r[1]) < size * .6);
      if (!row) ends.push({ r, c: chars[i] }); else if (r[0] > row.r[0]) { row.r = r; row.c = chars[i]; }
    });
    const broken = ends.filter(e => !ROW_ENDS.test(e.c || ''));
    if (broken.length) { const width = Math.max(...broken.map(({ r }) => r[0] + r[2])) - x0 + size / 2; if (width >= size * 12 && !(wrapped?.width >= width)) wrapped = { x0, size, width }; }
    const reach = Math.max(...cells.filter(Boolean).map(r => r[0] + r[2])) - x0; if (!(widest?.width >= reach)) widest = { x0, size, width: reach };
    /* Where the script breaks every row itself, how wide the box is nobody knows: as wide as its rows have been, or as far from the game's
       right edge as they begin from its left one, up to what the picture shows standing in it (3days: a clock). */
    return wrapped?.width || (profileOn('page.rowsAsTyped') && profileOn('placement.translationAboveFirst') ? Math.max(widest.width, Math.min(Math.max(size * 20, Math.min(size * 34, R + L - x0 * 2)), (drawnRound()?.aside || Infinity) - x0)) : 0);
  }
  /* page.oldLineRuby: a line that left the reader before its readings came (the game's next paragraph follows at once) has none on its
     kept copy. They are asked for once for each copy on the page and kept the moment they are there: the readings of the reader's own
     line, often of the same answer, take every reading of the window away, and the next pass makes the copy again from what is kept */
  /* a copy of a line. A reading is kept on its base until the layout shows it (gal.js paint), and cloning leaves that behind: a line
     copied in between lost its readings the next time it was put back (Alt+H off and on) */
  /* the characters the game draws in another colour than the rest of a row the reader has no sentence for yet (hook-reader.js paints a
     sentence's own the same way): `at` says which character of the row each of the line's is. The page is in the colour of its last row: a row in
     another one says so on every character */
  function tint(line, l, at, painted = false) {
    const spans = l.inks || [], own = !painted && l.color && l.color !== page.lines.at(-1).color ? l.color : ''; if (!spans.length && !own && !line.__megulitTinted) return; line.__megulitTinted = true;
    line.querySelectorAll('.char-token').forEach((token, i) => {
      const color = spans.find(s => at(i) >= s.start && at(i) < s.end)?.color || own;
      if ((token.dataset.inlineColor || '') === color) return;
      if (color) { token.dataset.inlineColor = color; token.style.setProperty('--megulit-inline-color', color); }
      else { delete token.dataset.inlineColor; token.style.removeProperty('--megulit-inline-color'); }
    });
  }
  function copyLine(line) {
    const copy = line.cloneNode(true), to = copy.querySelectorAll('.megulit-ruby-base');
    copy.classList.remove(OWN_BY_GAME);
    line.querySelectorAll('.megulit-ruby-base').forEach((base, i) => { to[i].__megulitReading = base.__megulitReading || base.dataset.megulitReading; });
    return copy;
  }
  /* page.rowsAsTyped, 2027-01-01 (魔法使いの夜（魔法使之夜）: a sentence was typed out bare, and all its readings came at once when it was finished).
     The readings that stand on each row of the page, and since when: a node that takes the row over goes on with them (gal.js standingReadings) */
  const rowRuby = new Map(), flatTokens = n => [...n.querySelectorAll('.char-token')].filter(t => !blank(t.textContent) && !t.closest('.megulit-page-lines'));
  const stood = (id, from, to = Infinity) => (rowRuby.get(id) || []).filter(r => r.start >= from && r.end <= to).map(r => ({ ...r, start: r.start - from, end: r.end - from }));
  function noteRuby(l, parts) {
    const was = rowRuby.get(l.id) || [], now = performance.now(), all = [];
    for (const [node, from] of parts) {
      const tokens = flatTokens(node);
      for (const base of node.querySelectorAll('.megulit-ruby-base')) {
        const reading = base.__megulitReading || base.dataset.megulitReading, first = base.firstElementChild, i = tokens.indexOf(first); if (!reading || i < 0 || first.classList.contains('megulit-unplaced')) continue;
        const start = from + i; all.push({ start, end: start + base.children.length, reading, at: was.find(r => r.start === start && r.reading === reading)?.at ?? now });
      }
    }
    rowRuby.set(l.id, all);
  }
  /* the sentence a row being typed will be, when the game's script says it (HookNative.typedWhole) */
  const wholeOf = l => { const t = l.whole ? solidText(l.whole.text) : ''; return t && t.startsWith(l.text) ? t : ''; };
  const extend = (node, text) => { [...text].slice(node.querySelectorAll('.char-token').length).forEach(c => { const span = document.createElement('span'); span.className = 'char-token'; span.dataset.index = String(node.querySelectorAll('.char-token').length); span.textContent = c; node.append(span); }); node.__megulitAsked = false; };
  const KEPT = ['Text', 'At', 'Ink', 'Ahead' /* still a row the reader has not read: read later, it is not typed a second time (takeShownAhead) */, 'Begun', 'Whole', 'Partly'];
  function keepCopy(id, src, node, partly = false) {
    const kept = copyLine(node); for (const k of KEPT) kept['__megulit' + k] = src['__megulit' + k]; kept.__megulitPartly = partly; kept.__megulitShown = node; clones.set(id, kept);
  }
  function readTyped(id, src, node) {
    if (!b.readSettled || !profileOn('page.oldLineRuby')) return;
    b.readSettled(node).then(done => { if (done && node.isConnected && (!src || clones.get(id) === src && src.__megulitShown === node)) { if (src) keepCopy(id, src, node, true); cancelAnimationFrame(frame); apply(); } });
  }
  function readOldLine(id, src, node, ruby = null) {
    if (node.__megulitAsked || !b.prepareRuby || !b.galPreferences?.()?.furigana || !profileOn('page.oldLineRuby')) return;
    node.__megulitAsked = true;
    b.prepareRuby(node, { past: true, ruby }).catch(() => false).then(done => {
      if (!done || clones.get(id) !== src || src.__megulitShown !== node) return;
      keepCopy(id, src, node);
      /* in this frame: until they are placed the new readings stand at the window's corner (装甲悪鬼村正（装甲恶鬼村正）, Alt+H on again) */
      cancelAnimationFrame(frame); apply();
    });
  }
  /* 2027-01-01 魔法使いの夜（魔法使之夜）, back from the settings: the engine tells its page again as one line, and the sentence above the reader's own is
     what is left of that line. It lost its readings. A whole sentence is read like any other above; a few characters the reader's source lacks are not.
     A ruby pass of the window takes the readings away: they are asked for again then */
  const SENTENCE_ENDS = /[。！？!?…」』）―]/;
  /* 2027-01-02 (マブラヴ（Muv-Luv）, a full page after a fast-forward: one row had no reading and never got one): the sentence above the reader's own
     joined this part once the reader went on, and the readings of the rows before it passed for its own. Read is what was asked for, not what shows some */
  function readRest(node) {
    const text = node.__megulitKey, same = node.__megulitReadOf === text;
    if (same && node.querySelector('.megulit-ruby-base')) { node.__megulitRead = true; return; }
    if (same && !node.__megulitRead || !b.prepareRuby || !b.galPreferences?.()?.furigana || !profileOn('page.oldLineRuby')) return;
    node.__megulitAsked = true; node.__megulitRead = false; node.__megulitReadOf = text;
    b.prepareRuby(node, { past: true }).catch(() => false).then(done => { if (done && node.isConnected) { cancelAnimationFrame(frame); apply(); } });
  }
  /* page.rowsAsTyped: how many of the reader's characters the newest row shows when it is the start of the reader's sentence: the
     engine told the whole sentence at once and the row is still being typed; 0 = it is no part of it (a sentence that stood whole on an
     earlier row is not started again by a new one with the same first character) */
  let wholeRow = '', standing = null /* the reader's sentence while it stands on the page's places */, tailRow = { key: '', at: 0 };
  const TAIL_MS = 600;
  const sentenceKey = (sentence, text) => (sentence.dataset.sequence || '') + '|' + text;
  const typedPart = (l, text, sentence) => profileOn('page.rowsAsTyped') && l && wholeRow !== sentenceKey(sentence, text) && l === page.lines[page.lines.length - 1] && l.rects.length && l.text.length < text.length && text.startsWith(l.text) ? [...l.text].length : 0;
  /* page.rowsAsTyped, 2026-12-25 (CHAOS;HEAD（混沌之脑）: at a click inside a page the translation just read jumped one row down for three
     frames and went): the game put the next sentence under the reader's before its source came. The translation on screen is the earlier
     sentence's and its place is taken: it leaves at once instead of moving. Rows no source came for within STILL_MS are the game's own */
  let below = { key: '', at: 0 };
  function nextSentenceBelow(cur, readerText, map) {
    if (profileOn('page.halfAddedBelow')) return false;
    const i = page.lines.indexOf(cur), start = cur.text.indexOf(readerText); if (i < 0 || start < 0) return false;
    const from = [...cur.text.slice(0, start)].length, end = from + [...readerText].length, axis = cur.vertical ? 0 : 1;
    const mine = cur.rects.slice(from, end).map(map).filter(Boolean), rest = cur.rects.slice(end).concat(...page.lines.slice(i + 1).map(l => l.rects.filter((r, j) => !l.nativeCells?.[j] /* drawn by the game: no sentence of the reader's */))).map(map).filter(Boolean);
    if (!mine.length || !rest.length) return false;
    const past = cur.vertical ? Math.min(...mine.map(r => r[0])) : Math.max(...mine.map(r => r[1] + r[3])), slack = median(mine.map(r => r[axis + 2])) * .5;
    if (!rest.some(r => cur.vertical ? r[0] + r[2] <= past + slack : r[1] >= past - slack)) return false;
    const key = readerText + '|' + page.lines.slice(i).map(l => l.id + ':' + l.rects.length).join();
    if (below.key !== key) { below = { key, at: performance.now() }; setTimeout(schedule, STILL_MS + 20); }
    return performance.now() - below.at < STILL_MS;
  }
  /* characters of each row on screen, whichever copy of it drew them (reader sentence or plain row) */
  const onScreen = new Map();
  /* page.rowsAsTyped: the reader's characters the last placed row showed, on their places in the game's pixels. TyranoScript clears a
     row at [l] and sends the next one 1 ms later, the same first characters on the same places; a frame between the two takes the
     reader off the page, so the screen no longer says how far it was. The same sentence on the same places goes on from there. */
  let lastShown = null;
  function shownBefore(sentence, text, rects) {
    const s = lastShown; if (!s || s.seq !== (sentence.dataset.sequence || '') && !text.startsWith(s.text)) return 0;
    const chars = [...text]; let n = 0;
    while (n < s.n && n < rects.length && s.chars[n] === chars[n] && Math.abs(s.rects[n][0] - rects[n][0]) <= rects[n][3] * .2 && Math.abs(s.rects[n][1] - rects[n][1]) <= rects[n][3] * .2) n++;
    return n;
  }
  /* rooms: places the reader window paints although nothing is there yet; the pointer passes to the game (interaction.js).
     pageRoom: where the last page's text stood. 2026-12-25 (CHAOS;HEAD（混沌之脑）, 60 frames a second): the page was cleared, the next sentence was
     drawn 20 ms later, and the smaller window the clear had asked for came after it: the sentence was there, gone for a frame, there again.
     A page keeps the room of all its text, and one the engine cleared keeps it for the next one. A longer sentence after a short one lost
     the top of its row past the short one's end for a frame: the room never gets smaller while the client keeps its size, and it goes as
     far to the other side as the text stands from its own (a dialogue box has the same margin on both sides). */
  let pageRoom = [], pageRoomOf = '';
  function rooms(boxes) {
    let ahead = document.getElementById('megulit-page-ahead');
    const key = boxes.map(r => r.map(Math.round).join(',')).join(';');
    if (!ahead && boxes.length) { ahead = document.createElement('div'); ahead.id = 'megulit-page-ahead'; ahead.setAttribute('aria-hidden', 'true'); document.body.append(ahead); }
    if (ahead && ahead.__megulitKey !== key) { ahead.__megulitKey = key; ahead.replaceChildren(...boxes.map(r => { const i = document.createElement('i'); i.style.cssText = 'left:' + r[0] + 'px;top:' + r[1] + 'px;width:' + r[2] + 'px;height:' + r[3] + 'px'; return i; })); window.__megulitHitRegionsRefresh?.(true); }
  }
  function applyPage() {
    const body = document.body, win = target(), sentence = win?.querySelector('.sentence-text:not(.megulit-old-line)');
    /* E610 (DDLC Plus live: the layer never armed for a Unity write-back stream, said awake=0, and the reader was hidden for good) only an armed layer's "no page" hides the reader */const asleep = on && page.armed === true && page.awake === false, live = on && page.awake && page.armed && page.lines.length > 0;
    if (page.lines.length) queueMicrotask(() => { emptyAt = 0; }); else emptyAt ||= performance.now();
    if (body.classList.contains('megulit-place-asleep') !== asleep) { body.classList.toggle('megulit-place-asleep', asleep); window.__megulitHitRegionsRefresh?.(true); }
    if (!live || !sentence) { rooms(on && page.awake && page.armed && !page.lines.length && profileOn('page.rowsAsTyped') ? pageRoom : []); dropOld(null); clones.clear(); rowRuby.clear(); const p = page; page = null; release(); page = p; body.classList.remove('megulit-placed'); /* a page the layer does not hide (not armed, or no line has places yet): the game's own text is on screen, the reader's Japanese is never drawn at its own place over it; the translation stays */ const own = on && page.awake; if (body.classList.contains('megulit-place-game-drawn') !== own) { body.classList.toggle('megulit-place-game-drawn', own); window.__megulitHitRegionsRefresh?.(true); } /* only where the reader's line follows the game's place (anchor mode): in its own box elsewhere it stays, Japanese on top */ pageOwn = own === true && anchorMode === true; briefSync(false); /* page.pageVerdict: a page that is not awake says nothing about this line: the engine's own report does (it drew the line itself) */ if (!own && profileOn('page.pageVerdict')) gameDrawn(); if (own && sentence) underGameLine(win, sentence); return; }
    if (pageOwn) { pageOwn = false; briefSync(false); }
    /* page.pageVerdict: the page has places of its own, a verdict on the line model's broken copy ends here (Alt+H off, a line, Alt+H on left the reader blank) */
    if (profileOn('page.pageVerdict')) body.classList.remove('megulit-place-garbled');
    /* 2026-11-21 (ファタ two-row page, page.engineRows): the line model's anchored pin (the window moved to the line's anchor) is undone
       before the page places its lines on their own boxes, or every row sits that far off */
    if (document.querySelector('.megulit-anchor-window')) { const p0 = page; page = null; release(false, false); page = p0; }
    const readerText = readerLine(); if (page.engineRows && profileOn('page.rowContinues')) joinRows(readerText);
    const map = pageMap(), geom = [];
    body.classList.toggle('megulit-native-cells', page.lines.some(l => Array.isArray(l.nativeCells)));
    let cur = null; if (readerText) for (let i = page.lines.length - 1; i >= 0; i--) if (page.lines[i].text.includes(readerText)) { cur = page.lines[i]; break; }
    const asTyped = profileOn('page.rowsAsTyped'); if (asTyped && !pageBehindTyping()) takeRowsAhead();
    const typedOf = !cur && readerText ? typedPart(page.lines[page.lines.length - 1], readerText, sentence) : 0;
    if (typedOf) cur = page.lines[page.lines.length - 1];
    if (cur && !cur.vertical && !page.retainedBitmap && anchorMode && document.body.classList.contains('megulit-inline-translation')) {
      const canvas = mapper(page.client);
      const at = typedOf ? 0 : [...cur.text.slice(0, cur.text.indexOf(readerText))].length;
      const boxes = cur.rects.slice(at, at + [...readerText].length).map(canvas).filter(Boolean);
      if (boxes.length) {
        const size = median(boxes.map(r => r[3])) || 24;
        const previousPage = page; page = null; release(true, false); page = previousPage;
        if (page.lines.length === 1) { dropOld(null); clones.clear(); document.getElementById('megulit-page-ahead')?.replaceChildren(); }
        body.classList.remove('megulit-place-game-drawn');
        anchorFrom(boxes, size, canvas, readerText, gameRows(boxes, size, canvas, leftEdge).center);
        drawn(cur);
        pin(win, sentence);
        window.__megulitHitRegionsRefresh?.();
        return;
      }
    }
    /* 2026-11-16 (QQ group, ライムライト・レモネードジャム: ruby and translation only, no Japanese): an armed page means the game's
       own text is hidden by MeguLit, so the reader's Japanese can never be "drawn by the game". A line not found on the page
       for longer than its places take to arrive goes back to the reader's own box (every engine): never hidden twice. */
    const patience = asTyped ? STILL_MS : UNMATCHED_MS, waitKey = asTyped ? readerText + '|' + page.lines.map(l => l.id + ':' + l.rects.length).join() : readerText;
    if (cur || !readerText) unmatched = null; else if (unmatched?.text !== waitKey) { unmatched = { text: waitKey, at: performance.now() }; setTimeout(schedule, patience + 20); }
    if (!cur && readerText && page.armed && performance.now() - unmatched.at >= patience) { document.getElementById('megulit-page-ahead')?.replaceChildren(); dropOld(null); clones.clear(); const p = page; page = null; release(true); page = p; body.classList.remove('megulit-placed'); if (body.classList.contains('megulit-place-game-drawn')) { body.classList.remove('megulit-place-game-drawn'); window.__megulitHitRegionsRefresh?.(true); } return; }
    body.classList.remove('megulit-place-fallback'); body.classList.add('megulit-placed'); win.classList.add('megulit-place-window');
    for (const w of document.querySelectorAll('.megulit-place-window')) if (w !== win) w.classList.remove('megulit-place-window');
    /* the reader's line is not on the page (its places are not claimed yet, or the game shows another page): its Japanese is not drawn anywhere else */
    const nativeCur = cur?.nativeCells?.every(Boolean) === true;
    sentence.classList.toggle('megulit-native-sentence', nativeCur);
    const hideCur = !cur || nativeCur;
    let growing = false;
    if (body.classList.contains('megulit-place-game-drawn') !== hideCur) body.classList.toggle('megulit-place-game-drawn', hideCur);
    if (cur) {
      const at = typedOf ? 0 : [...cur.text.slice(0, cur.text.indexOf(readerText))].length, n = [...readerText].length;
      /* the places arrive from the game in uneven batches (several characters, then nothing for 0.1 s): the line's
         characters are let in one after another, catching up with what has arrived within about 0.1 s */
      const have = Math.max(0, Math.min(n, cur.rects.length - at)), nowT = performance.now();
      /* the row was drawn plain until the sentence arrived, or the sentence arrived in pieces (the reader had its first characters, the
         rest of the row stood there plain): what stands there stays, the typing goes on after it */
      const revealing = asTyped ? cur.id + '|' + sentenceKey(sentence, readerText) : cur.id;
      if (reveal.id !== revealing) reveal = { id: revealing, n: asTyped ? Math.max(0, (onScreen.get(cur.id) || 0) - at, shownBefore(sentence, readerText, cur.rects.slice(at, at + have))) : 0, t: nowT };
      /* page.rowsAsTyped: the places come as the game draws them, so one that is there is drawn: nothing lags behind the game's wait mark */
      if (reveal.n > have || asTyped) reveal.n = have;
      else if (reveal.n < have && nowT - reveal.t >= 8) { reveal.n = Math.min(have, reveal.n + Math.max(1, (have - reveal.n) * (nowT - reveal.t) / 100)); reveal.t = nowT; }
      if (reveal.n < have) schedule(); else reveal.t = nowT;
      const visible = Math.floor(reveal.n);
      growing = have < n;
      if (asTyped) { onScreen.set(cur.id, cur.rects.length > at + n ? cur.rects.length /* the rest of the row, drawn plain below */ : at + visible); if (!growing) wholeRow = sentenceKey(sentence, readerText); lastShown = { seq: sentence.dataset.sequence || '', text: readerText, chars: [...readerText], rects: cur.rects.slice(at, at + visible), n: visible }; }
      const boxes = cur.rects.slice(at, at + (page.engineRows ? have : visible)).map(map);
      if (asTyped && sentence.__megulitStoodFor !== revealing + at) { sentence.__megulitStoodFor = revealing + at; b.standingReadings?.(sentence, stood(cur.id, at, at + n)); }
      const revealed = layout(sentence, boxes, geom, visible, cur.nativeCells?.slice(at), cur.vertical === true, cur.emBox);
      const row = win.querySelector('.megulit-cn-row');
      // Anchor and size a native row's translation from its report, including the still-unrevealed glyphs.
      const all = page.engineRows ? boxes.filter(Boolean) : [...revealed.place.values()];
      /* the game went on typing after a wait inside the sentence: the reader's text ends at the wait, the rows below it are the game's already */
      const under = asTyped && !cur.vertical ? all.concat(cur.rects.slice(at + n).map(map).filter(Boolean)) : all;
      if (row && row.classList.contains('megulit-vertical-row') !== (cur.vertical === true)) clearVerticalRow(row, cur.vertical === true);
      if (row && all.length && cur.vertical) verticalRow(row, all, page.lines.flatMap(l => l.rects).map(map).filter(Boolean), map.bounds, page.engineRows ? glyphSize(revealed.shown, boxes, cur.emBox) : revealed.size);
      else if (row && all.length) {
        const size = page.engineRows ? glyphSize(revealed.shown, boxes, cur.emBox) : revealed.size;
        const x0 = Math.min(...all.map(r => r[0])), y0 = Math.min(...all.map(r => r[1])), x1 = Math.max(...all.map(r => r[0] + r[2])), y1 = Math.max(...under.map(r => r[1] + r[3]));
        const only = body.classList.contains('megulit-gal-zh-only');
        const scrollTop = resetClip(row), gap = size * .25;
        row.style.removeProperty('max-width');
        set(row, 'left', x0 + 'px'); set(row, 'top', (only ? y0 : y1 + gap + gapMoved()) + 'px');
        // Use the page width from the first glyph, capped at the game client's right edge.
        const pageRight = Math.max(...page.lines.flatMap(l => l.rects).map(map).filter(Boolean).map(r => r[0] + r[2]));
        const own = userRowLayout(b.galPreferences?.() || {}), [L, T, R, B] = map.bounds;
        const free = Math.max(1, R - x0 - 8);
        /* the text box the engine told of is as wide as it says, whatever its rows were broken at */
        const told = cur.side > 0 ? map([cur.side - 1, 0, 1, 1]) : null;
        const width = own.width > 0 ? userRowWidth(own, x0, L, R, size) : told ? Math.max(told[0] + told[2], x1) - x0 :
          page.retainedBitmap ? free : Math.max(pageRight - x0, x1 - x0, wrapWidth(boxes, [...readerText], x0, size, map.bounds) || size * 34);
        set(row, 'width', Math.min(free, width) + 'px');
        if (own.lineHeight) set(row, 'line-height', String(Math.max(.9, 1.25 + own.lineHeight))); else row.style.removeProperty('line-height');
        const userCn = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--megulit-gal-cn-size'));
        const base = Number.isFinite(userCn) && userCn >= 10 ? userCn : only ? size : Math.max(12, Math.round(size * .6));
        set(row, 'font-size', base + 'px');
        /* RRFZ #1289 review 4: as in placeRow, the translation's own elements take the row's size and spacing; the game style's
           .megulit-cn-output rule (!important) kept its own line height, so a spacing set here only moved the outer row */
        for (const o of row.querySelectorAll('*')) { set(o, 'font-size', 'inherit'); if (own.lineHeight) set(o, 'line-height', 'inherit'); else o.style.removeProperty('line-height'); }
        clipAt(row, [L, T, R, b.translationLimit(B, size)], scrollTop, {
          floor: B, gap, side: x0 + Math.min(free, width), shrink: only ? [] : [row], others: neighbours(cur, map), line: only ? undefined : lastRow(under), size, upper: y0, alone: alone(cur, at, n)
        });
      }
      const copy = copyLine(sentence); copy.__megulitText = readerText; copy.__megulitAt = at; copy.__megulitInk = b.linePainted?.(readerText) || null; clones.set(cur.id, copy);
    }
    /* The reader window paints only inside its regions, and a character's own region reached the window a frame or two
       after the character: every new character came in cut off on its right. While the newest line is being typed the
       rest of its row and the next row are regions ahead of time (painted, the pointer passes to the game). */
    {
      const all = page.lines.flatMap(l => l.rects).map(map).filter(Boolean), last = cur && cur.rects.length ? map(cur.rects[cur.rects.length - 1]) : null;
      let boxes = [];
      /* a row the game types before the reader has its sentence (nothing says how long it gets): the same, while characters keep coming */
      const tail = asTyped && page.lines[page.lines.length - 1], tailKey = tail ? tail.id + ':' + tail.rects.length : '', nowT = performance.now();
      if (tailRow.key !== tailKey) { tailRow = { key: tailKey, at: nowT }; if (tail) for (const ms of [TAIL_MS, STILL_MS]) setTimeout(schedule, ms + 20); }
      const tailLast = tail && tail !== cur && !tail.vertical && tail.rects.length && nowT - tailRow.at < TAIL_MS ? map(tail.rects[tail.rects.length - 1]) : null;
      if (tailLast && all.length) {
        const x0 = Math.min(...all.map(r => r[0])), x1 = Math.max(Math.max(...all.map(r => r[0] + r[2])), x0 + tailLast[3] * 20), h = tailLast[3], pitch = h * 1.3;
        boxes = [[tailLast[0] + tailLast[2], tailLast[1] - h * .5, Math.max(0, x1 - tailLast[0] - tailLast[2]), h * 1.6], [x0, tailLast[1] + pitch - h * .5, x1 - x0, h * 1.6]];
      } else if (cur && last && all.length && (cur.rects.length < [...cur.text].length || typedOf)) {
        const x0 = Math.min(...all.map(r => r[0])), x1 = Math.max(Math.max(...all.map(r => r[0] + r[2])), x0 + last[3] * 20), h = last[3], pitch = h * 1.3;
        /* a vertical line goes on down its column, then in the next column on the left */
        if (cur.vertical) { const y0 = Math.min(...all.map(r => r[1])), y1 = Math.max(Math.max(...all.map(r => r[1] + r[3])), y0 + last[2] * 20), w = last[2]; boxes = [[last[0] - w * .3, last[1] + last[3], w * 1.6, Math.max(0, y1 - last[1] - last[3])], [last[0] - w * 1.6, y0, w * 1.6, y1 - y0]]; }
        else boxes = [[last[0] + last[2], last[1] - h * .5, Math.max(0, x1 - last[0] - last[2]), h * 1.6], [x0, last[1] + pitch - h * .5, x1 - x0, h * 1.6]];
      }
      /* the translation streams in the same way: its row (three lines of room) is a region before the text is there */
      { const row = cur && win.querySelector('.megulit-cn-row'), rb = row && row.style.left ? row.getBoundingClientRect() : null; if (rb && rb.width > 0) { const fs = parseFloat(getComputedStyle(row).fontSize) || 16; boxes.push([rb.left - 6, rb.top - 4, rb.width + 12, Math.max(rb.height, fs * 1.6 * 3) + 8]); } }
      if (all.length) { const h = median(all.map(r => Math.min(r[2], r[3]))); const vertical = page.lines.some(l => l.vertical), of = [vertical, ...(page.client || [])].join(), [L, T, R, B] = map.bounds;
        const at = [Math.min(...all.map(r => r[0])), Math.min(...all.map(r => r[1])), Math.max(...all.map(r => r[0] + r[2])), Math.max(...all.map(r => r[1] + r[3]))];
        if (vertical) at[3] = Math.max(at[3], B - (at[1] - T)); else at[2] = Math.max(at[2], R - (at[0] - L));
        const was = pageRoomOf === of ? pageRoom[0] : null, x = Math.min(at[0] - h, was ? was[0] : Infinity), y = Math.min(at[1] - h, was ? was[1] : Infinity);
        pageRoomOf = of; pageRoom = [[x, y, Math.max(at[2] + h, was ? was[0] + was[2] : 0) - x, Math.max(at[3] + h, was ? was[1] + was[3] : 0) - y]]; }
      /* and from its first character on: a row typed out one by one asked for a shape a few characters long, which cut the row that was there already */
      if (asTyped && all.length) boxes.push(...pageRoom);
      rooms(boxes);
    }
    const keep = new Set();
    /* characters of a line that the reader's own text lacks (its source was shortened on the way: a repeated syllable
       dropped, a name cut off): the game does not draw them either, so they are drawn plain on their places; the line
       keeps them when it is no longer the reader's own */
    const rest = (l, at, n) => { const whole = asTyped ? wholeOf(l) : ''; restOf(l, 0, at, ''); restOf(l, at + n, Infinity, whole); };
    /* the part before the reader's sentence and the one after it: the first stands as it is while the second is typed on */
    const restOf = (l, from, to, whole) => {
      const all = [...l.text], idx = all.map((c, i) => i).filter(i => i >= from && i < to && l.rects[i]), side = from ? 'after' : 'before';
      let node = [...win.querySelectorAll(':scope>.megulit-line-rest')].find(x => x.__megulitLine === l.id && x.__megulitSide === side);
      if (!idx.length) { node?.remove(); return; }
      const end = idx.at(-1) + 1, text = (whole ? [...whole].slice(from) : all.slice(from, end)).join('');
      if (node && asTyped && node.__megulitFrom === from && text !== node.__megulitKey && text.startsWith(node.__megulitKey)) { extend(node, text); b.standingReadings?.(node, stood(l.id, from, end)); }
      else if (!node || node.__megulitFrom !== from || node.__megulitKey !== text && !(asTyped && node.__megulitWhole && node.__megulitKey.startsWith(text))) {
        node?.remove(); node = plain(text); node.classList.add('megulit-old-line', 'megulit-line-rest'); node.__megulitLine = l.id; node.__megulitSide = side; node.__megulitFrom = from; win.append(node);
        if (asTyped) b.standingReadings?.(node, stood(l.id, from, end));
      }
      if (node.__megulitKey === undefined || text.length > node.__megulitKey.length) { node.__megulitKey = text; node.__megulitWhole = !!whole; }
      if (whole) { if (node.__megulitAskedFor !== text) { node.__megulitAskedFor = text; if (b.prepareRuby && b.galPreferences?.()?.furigana && profileOn('page.oldLineRuby')) b.prepareRuby(node, { past: true, ruby: l.whole.ruby }).catch(() => false).then(done => { if (done && node.isConnected) { cancelAnimationFrame(frame); apply(); } }); } }
      else {
        if (idx.length === end - from && SENTENCE_ENDS.test(all[end - 1])) readRest(node);
        if (asTyped && side === 'after' && !node.__megulitWhole && !node.__megulitAsked) readTyped(l.id, null, node);
      }
      if (clones.get(l.id)?.__megulitAhead) tint(node, l, i => from + i);
      keep.add(node); layout(node, all.slice(from, end).map((c, i) => map(l.rects[from + i])), geom, undefined, all.slice(from, end).map((c, i) => l.nativeCells?.[from + i]), l.vertical === true, l.emBox);
    };
    if (cur) rest(cur, typedOf ? 0 : [...cur.text.slice(0, cur.text.indexOf(readerText))].length, [...readerText].length);
    /* the translation stands under the sentence's last row: until that row is there it would move down with every new one. 2026-12-31 (a player:
       Japanese and readings, never a translation): the reader's sentence can have a character the engine reports no place for, so a row
       shorter than the sentence is being typed only while characters come */
    { const typed = growing && performance.now() - tailRow.at < STILL_MS, waits = asTyped && !!readerText && (!cur || typed || nextSentenceBelow(cur, readerText, map)); if (body.classList.contains('megulit-row-typing') !== waits) { body.classList.toggle('megulit-row-typing', waits); window.__megulitHitRegionsRefresh?.(true); } }
    const ids = new Set(page.lines.map(l => l.id));
    for (const id of [...clones.keys()]) if (!ids.has(id)) clones.delete(id);
    for (const id of [...onScreen.keys()]) if (!ids.has(id)) onScreen.delete(id);
    for (const l of page.lines) {
      if (l === cur || !l.rects.length || l.nativeCells?.every(Boolean)) continue;
      const begun = waitsForSource(l, clones.get(l.id)?.__megulitBegun > 0);
      if (begun === true) continue;
      let src = clones.get(l.id);
      const tail = src ? [...l.text].slice(src.__megulitAt).join('') : '', whole = asTyped ? wholeOf(l) : '', want = whole || l.text;
      if (src && asTyped && !tail.startsWith(src.__megulitText) && !(src.__megulitWhole && src.__megulitText.startsWith(tail))) src = null; /* the row went on as another sentence */
      /* page.rowsAsTyped, 2026-12-25 (ランス03（兰斯03）: 降 got its own reading こう while the game typed 降って): a row still being typed has no
         readings of its first characters alone, they are no word yet: they are read in the sentence the script says the row will be, or once their
         word has ended (gal.js readSettled). One no sentence came for is read as it stands in the end */
      const typed = asTyped && l === page.lines[page.lines.length - 1] && performance.now() - tailRow.at < TAIL_MS;
      if (asTyped && !typed && src?.__megulitAhead && !src.__megulitWhole && src.__megulitText !== l.text && !src.querySelector('.megulit-ruby-base')) src = null;
      /* the row typed on: what stands there stays, the new characters go after it */
      if (src?.__megulitAhead && asTyped && src.__megulitText !== want && want.startsWith(src.__megulitText)) { for (const n of [src, src.__megulitShown]) if (n) { extend(n, want); n.__megulitText = want; } src.__megulitWhole = !!whole; }
      if (!src) { src = plain(want); src.__megulitText = want; src.__megulitAt = 0; src.__megulitAhead = true; src.__megulitWhole = !!whole; clones.set(l.id, src); }
      src.__megulitBegun = begun || 0;
      /* the kept copy stays out of the document; what is shown is a copy of it, made again when the reader's own passes
         (a new sentence's ruby pass clears every base in the window) took its ruby away */
      const bases = src.querySelectorAll('.megulit-ruby-base').length;
      let node = src.__megulitShown;
      /* 2027-01-02 (Fate/stay night（命运之夜）, Alt+H and on again): readings that stood on the row already are put on what is shown before the copy has any.
         Counted as another number of readings it was made again, got them again, and so on without end: the page hung until it was loaded anew.
         Only readings that went missing are a reason */
      if (!node || node.parentElement !== win || node.querySelectorAll('.megulit-ruby-base').length < Math.max(bases, node.__megulitStood || 0)) {
        node?.remove(); node = copyLine(src); node.__megulitText = src.__megulitText; node.__megulitAt = src.__megulitAt; src.__megulitShown = node;
        node.classList.add('megulit-old-line'); node.removeAttribute('data-sequence'); for (const t of node.querySelectorAll('.megulit-typewriter-pending')) t.classList.remove('megulit-typewriter-pending'); for (const t of node.querySelectorAll('.megulit-page-lines,.megulit-inline-wait')) t.remove();
        win.append(node); if (asTyped) b.standingReadings?.(node, stood(l.id, node.__megulitAt)); node.__megulitStood = node.querySelectorAll('.megulit-ruby-base').length;
      }
      keep.add(node);
      const start = node.__megulitAt, end = start + [...node.__megulitText].length;
      if (src.__megulitAhead) tint(node, l, i => start + i, profileOn('page.lineColors') /* the row's own colour: oldLineLook below */);
      layout(node, l.rects.slice(start, end).map(map), geom, begun || undefined, l.nativeCells?.slice(start, end), l.vertical === true, l.emBox);
      if (profileOn('page.lineColors') || page.ownRows && (l.color || l.solid)) b.oldLineLook?.(node, l, page.dim, src.__megulitInk);
      if (src.__megulitWhole) { if (!node.__megulitAsked) { readOldLine(l.id, src, node, l.whole?.ruby); if (l.whole?.next) b.prefetchRuby?.(solidText(l.whole.next)); /* its first word has no character before it to wait behind */ } }
      else if (typed && src.__megulitAhead) readTyped(l.id, src, node);
      else if ((!bases || src.__megulitPartly) && !begun && !typed) readOldLine(l.id, src, node);
      if (asTyped) onScreen.set(l.id, Math.min(l.rects.length, begun || Infinity));
      rest(l, node.__megulitAt, [...node.__megulitText].length);
    }
    dropOld(win, keep);
    if (asTyped) {
      for (const id of [...rowRuby.keys()]) if (!ids.has(id)) rowRuby.delete(id);
      const rests = [...win.querySelectorAll(':scope>.megulit-line-rest')];
      for (const l of page.lines) {
        const node = l !== cur && clones.get(l.id)?.__megulitShown, own = l === cur ? [[sentence, typedOf ? 0 : [...cur.text.slice(0, cur.text.indexOf(readerText))].length]] : node?.isConnected ? [[node, node.__megulitAt]] : [];
        noteRuby(l, own.concat(rests.filter(r => r.__megulitLine === l.id).map(r => [r, r.__megulitFrom])));
      }
    }
    const key = geom.join(';');
    /* a sentence that comes to its place has its readings there in the same frame: known ones are put on it, and ones measured while it
       had no place (Alt+H off) are measured again (2026-12-25, CHAOS;HEAD（混沌之脑）: 8 px for one frame, then 6) */
    if (cur && page.engineRows) { if (b.knownReadings?.(sentence)) window.__megulitHitRegionsRefresh?.(true); else if (standing !== sentence) b.measurePlacedRuby?.(sentence); }
    standing = cur ? sentence : null;
    if (cur) window.MeguLitTypewriter?.placed?.(sentence);
    if (key !== lastGeom) { lastGeom = key; dispatchEvent(new CustomEvent('megulit-reveal-progress', { detail: { typing: false } })); window.__megulitHitRegionsRefresh?.(true); }
  }
  /* the line's top-left: the leftmost box of its top row (the first matched character may sit further right), taken once per
     line and kept while a new line starts within a few px of it (the same text box) */
  /* the game's rows of this line: which reader character starts a new row, and the rows' common centre when the game
     centres them (two or more rows sharing a centre with different left edges, or one row centred in the client away from
     its left side) */
  let rowsLine = '', rowsPrev = null, rowsFresh = false, rowsSeq = 0, rowsCentred = false;
  /* 2026-11-21 (owner, CHAOS;CHILD centred narration: a new line typed out on one row and only wrapped and centred when it was
     complete): the widest row of the last fully drawn centred line; a centred line the game is still typing wraps at it */
  let centreWidth = 0, leftEdge = null; /* left edge of the last fully drawn left-aligned line */
  function gameRows(boxes, size, map, leftEdge = null, pending = 0, glyph = j => j) {
    const rows = [], rowOf = new Array(boxes.length).fill(-1); let cur = null;
    boxes.forEach((r, j) => { if (!r || r[3] < size * .7 || r[2] > size * 1.6) return; /* a small glyph (the game's own ruby) or a wide one (a UI button the layer took for a glyph) is no row */ if (!cur || r[1] > cur.t + size * .6 || r[0] < cur.l - size * .5 && r[1] > cur.t + size * .3) { cur = { l: r[0], r: r[0] + r[2], t: r[1], first: j }; rows.push(cur); } else { cur.l = Math.min(cur.l, r[0]); cur.r = Math.max(cur.r, r[0] + r[2]); } rowOf[j] = rows.length - 1; });
    let center = null, single = null; const [L, , R] = map.bounds || [0, 0, innerWidth], mid = r => (r.l + r.r) / 2;
    if (rows.length >= 2) { const c = mid(rows[0]); if (rows.every(r => Math.abs(mid(r) - c) < size * .75) && Math.max(...rows.map(r => r.l)) - Math.min(...rows.map(r => r.l)) > size * 1.5) center = rows.reduce((t, r) => t + mid(r), 0) / rows.length; }
    /* 2026-11-21 (owner, 千恋＊万花: 「普通说话以为要居中，点一下又左对齐」): a text box that sits in the middle of the screen makes a full
       one-row line look centred; a row that starts at the left edge of the page's left-aligned lines is that box, not a centred line */
    /* 2026-11-28 (user, アオイトリ（青鸟）: 「一闪一闪」): a one-row line the game is still typing is measured at the width it will have.
       A centred box puts its first glyph where the whole line starts, so the drawn part's own middle sits left of the box's: the
       row goes on at the drawn glyphs' pitch for the game glyphs it has not drawn yet (`pending`, counted in game glyphs like the
       pitch: two reader dashes on one game dash are one; never the reader's own extras, which the game never draws). A line the
       game will wrap starts where its first row starts, so its projection (past the client's edge or the page's row width) is
       never centred: the drawn row decides, as before. `single`: a centred line the game keeps on one row (complete, or projected) */
    else if (rows.length === 1) {
      const centredRow = row => Math.abs(mid(row) - (L + R) / 2) < size * .75 && row.l > L + (R - L) * .15 && !(Number.isFinite(leftEdge) && Math.abs(row.l - leftEdge) <= size * .5);
      const lefts = new Map(); boxes.forEach((r, j) => { if (rowOf[j] === 0) lefts.set(glyph(j), Math.min(r[0], lefts.get(glyph(j)) ?? Infinity)); });
      const xs = [...lefts.values()].sort((a, b) => a - b), pitch = xs.length > 1 ? (xs.at(-1) - xs[0]) / (xs.length - 1) : rows[0].r - rows[0].l;
      const whole = { ...rows[0], r: rows[0].r + pitch * pending };
      if (centredRow(whole)) { center = mid(whole); single = whole; }
      else if (centredRow(rows[0])) center = mid(rows[0]);
      if (!single && onItsPlace()) single = whole;
    }
    return { rows, rowOf, center, single };
  }
  /* a line break before each reader character the game put at the start of a new row */
  /* 2026-11-20 (user, CHAOS;CHILD: 「排版同步一下啊 对应一下每一行的日文」): the translation gets as many rows as the game gave the
     Japanese, each the part that matches one Japanese row: breaks after the translation's punctuation nearest to where each
     Japanese row ends (by share of the sentence), else at that share. One-row lines and unfinished translations are left alone. */
  const CN_PUNCT = /[，、。；：！？…—,.;:!?」』）)”’》】〕〗〉\]\}]/;
  const CN_NONWORD = /[，、。；：！？…—,.;:!?」』）)”’》】〕〗〉\]\}“‘「『（(《【〔〖〈\s]/g;
  const CN_CLOSE_QUOTE = /[」』”’]/, CN_OPEN_QUOTE = /[「『“‘]/;
  /* breaks for `shares` (where each Japanese row ends, as a share of the sentence): the set of break points after the
     translation's punctuation that lies nearest to the shares overall (least squares); a share no punctuation is left for
     breaks at its own place */
  function cnSplit(text, shares) {
    const n = text.length, k = shares.length; if (!n || !k) return [];
    /* never split closing punctuation onto its own line or orphan a single trailing character; allow a 1-char quoted reply after a closing quote */
    const quoteGap = i => CN_CLOSE_QUOTE.test(text[i - 1]) && CN_OPEN_QUOTE.test(text.slice(i).trimStart()[0] || '');
    const tailOk = i => text.slice(i).replace(CN_NONWORD, '').length >= (quoteGap(i) ? 1 : 2);
    const cand = []; for (let i = 1; i < n; i++) if (CN_PUNCT.test(text[i - 1]) && !CN_PUNCT.test(text[i]) && tailOk(i)) cand.push(i);
    /* not enough punctuation: a break goes where a Chinese clause can start (before 在/将/变…, after 的/了…), never inside a word; none near: no break */
    if (cand.length < k) { const soft = i => CN_PUNCT.test(text[i - 1]) || /[在将把被让使变是有和与而但却又也就都才从向对]/.test(text[i]) || /[的了着过地]/.test(text[i - 1]); const out = []; let last = 0;
      for (const sh of shares) { const p = sh * n; let best = -1, c = Infinity; for (let i = last + 1; i < n; i++) if (soft(i) && !CN_PUNCT.test(text[i]) && tailOk(i) && Math.abs(i - p) < c) { c = Math.abs(i - p); best = i; } if (best > last && c <= n * .2) { out.push(best); last = best; } } return out; }
    const m = cand.length, cost = (j, i) => (cand[i] / n - shares[j]) ** 2, INF = 1e9;
    const D = Array.from({ length: k }, () => new Array(m).fill(INF)), P = Array.from({ length: k }, () => new Array(m).fill(-1));
    for (let i = 0; i < m; i++) D[0][i] = cost(0, i);
    for (let j = 1; j < k; j++) for (let i = j; i < m; i++) for (let h = j - 1; h < i; h++) { const v = D[j - 1][h] + cost(j, i); if (v < D[j][i]) { D[j][i] = v; P[j][i] = h; } }
    let end = -1, best = INF; for (let i = k - 1; i < m; i++) if (D[k - 1][i] < best) { best = D[k - 1][i]; end = i; }
    const out = []; for (let j = k - 1, i = end; j >= 0 && i >= 0; i = P[j][i], j--) out.unshift(cand[i]);
    return out;
  }
  /* a Japanese row's weight in translation length: kana carry about half a Chinese character, kanji and the rest one */
  const jpWeight = c => /[\u3040-\u30ff]/.test(c) ? .55 : 1;
  b.textPlaceCnSplit = cnSplit;
  function cnRows(win, shown, rows) {
    const out = win.querySelector('.megulit-cn-output'); if (!out) return;
    const counts = []; let cur = 0;
    shown.forEach((t, j) => { const r = rows.rowOf[j]; if (r >= 0) cur = r; counts[cur] = (counts[cur] || 0) + jpWeight(t.textContent); });
    const filled = counts.filter(Boolean), total = filled.reduce((a, c) => a + c, 0);
    const chars = [...out.querySelectorAll('.megulit-translation-char')], text = chars.map(c => c.textContent).join('');
    const ready = out.dataset.state === 'ready' && chars.length >= filled.length * 2 && text.length === chars.length;
    const shares = []; let acc = 0; for (let i = 0; i < filled.length - 1; i++) { acc += filled[i]; shares.push(acc / total); }
    const want = new Set(ready && filled.length >= 2 ? cnSplit(text, shares).map(i => chars[i]) : []);
    for (const br of out.querySelectorAll('br.megulit-cn-br')) if (!want.has(br.nextSibling)) br.remove();
    for (const at of want) if (!(at.previousSibling && at.previousSibling.nodeName === 'BR')) { const br = document.createElement('br'); br.className = 'megulit-cn-br'; at.parentNode.insertBefore(br, at); }
  }
  function rowBreaks(win, shown, rows, clientWidth) {
    const want = new Set(); let prev = -1;
    /* one-line Japanese (QQ essence 1145, Codex #1177): no game row breaks; they come back when the option is off */
    if (!document.body.classList.contains('megulit-jp-one-line')) shown.forEach((t, j) => { const r = rows.rowOf[j]; if (r < 0) return; if (prev >= 0 && r > prev) { const base = t.closest('.megulit-ruby-base'); const at = base && base.querySelector('.char-token') === t ? base : t; if (!base || at === base) want.add(at); } prev = r; });
    for (const br of win.querySelectorAll('br.megulit-row-br')) if (!want.has(br.nextSibling)) br.remove();
    for (const at of want) if (!(at.previousSibling && at.previousSibling.nodeName === 'BR' && at.previousSibling.classList.contains('megulit-row-br'))) { const br = document.createElement('br'); br.className = 'megulit-row-br'; at.parentNode.insertBefore(br, at); }
    win.classList.toggle('megulit-game-rows', want.size > 0); /* 2026-11-20 (CHAOS;CHILD: a two-row line drawn as three) the game's row breaks only */
    win.classList.toggle('megulit-anchor-center', Number.isFinite(rows.center));
    /* 2026-11-28 (アオイトリ（青鸟）: a 23-glyph line the game drew on one centred row became two at the reader box's width): a centred
       line the game keeps on one row (gameRows `single`) is not broken either, unless the reader's row would not fit in the game
       client or the Japanese is set to one line (its own fit). Measured as pin lays it out (release took the squeeze off) */
    if (!rows.single || document.body.classList.contains('megulit-jp-one-line')) return false;
    win.classList.add('megulit-anchor-window', 'megulit-game-rows');
    const rects = shown.map(t => t.getBoundingClientRect()).filter(r => r.width > 0);
    if (rects.length && Math.max(...rects.map(r => r.right)) - Math.min(...rects.map(r => r.left)) > clientWidth) { win.classList.remove('megulit-game-rows'); return false; }
    return true;
  }
  /* 2026-12-24 (a game calibrated from its picture: its letters measured 33 px, the reader's own drawn at 49 px, a long line past the
     text box and its translation cut): the size measured there is the game's letter size, and the hidden line is drawn at it, the
     translation in the user's own proportion to the Japanese. A size the user set, or the game's style not followed, stays theirs. */
  let measuredWindow = null;
  /* 2027-01-01 (うたわれるもの 散りゆく者への子守唄（传颂之物 致逝者的摇篮曲）, its characters 30 px apart and the reader's 34, over the mark that waits for a
     click): a game nobody calibrated whose graphics layer says where its characters are is drawn at the distance they stand at, a line whose
     places are still to come as well (placedEm) */
  function stepOf(boxes, size) {
    const step = median(boxes.map((r, j) => { const n = boxes[j + 1]; return r && n && Math.abs(n[1] - r[1]) < r[3] / 2 ? n[0] - r[0] : 0; }));
    const em = step > size * .75 && step < size * 1.25 ? step : size, was = placedEm * clientWide();
    return Math.abs(em - was) < 1 ? was : em; /* half a pixel between two lines is no other size */
  }
  function measuredSize(win, boxes, size = 0) {
    const prefs = b.galPreferences?.() || {}, known = boxes.filter(Boolean), gpu = line?.engine === 'gpu' && !line.fallback && known.length > 3 && profileOn('placement.unplacedKeepsSize');
    const em = line?.engine === 'layout' ? median(known.map(r => r[3])) : gpu ? stepOf(boxes, size) : 0; if (gpu) placedEm = em / clientWide();
    const follow = em > 4 && prefs.sizeSource !== 'user' && prefs.autoGameStyle !== false;
    if (measuredWindow && (!follow || measuredWindow !== win)) {
      for (const p of ['--megulit-gal-jp-size', '--megulit-gal-cn-size']) measuredWindow.style.removeProperty(p);
      measuredWindow = null;
    }
    if (!follow) return;
    const ratio = Number(prefs.translationSize) / Number(prefs.japaneseSize);
    set(win, '--megulit-gal-jp-size', em.toFixed(2) + 'px'); set(win, '--megulit-gal-cn-size', (em * (ratio > 0 ? ratio : .9)).toFixed(2) + 'px');
    measuredWindow = win;
  }
  /* the distance between the rows of a sentence, as the graphics layer saw them (gpuPitch: a share of the client, for the next one, still on its first row) */
  let gpuPitch = 0;
  function rowPitch(got, size) {
    const tops = []; for (const y of got.map(b => b[1] + b[3] / 2).sort((x, z) => x - z)) if (!tops.length || y - tops.at(-1) > size * .5) tops.push(y);
    return median(tops.slice(1).map((y, i) => y - tops[i]));
  }
  function anchorFrom(got, size, map, lineKey, center = null, projected = false) {
    const top = Math.min(...got.map(b => b[1]));
    let a = [Number.isFinite(center) ? center : Math.min(...got.filter(b => b[1] < top + size * .5).map(b => b[0])), top];
    /* the middle of the game's first row, for the quads of the drawing layer; it stays or moves with the anchor's top */
    const mid = line?.engine === 'gpu' && !line.fallback || onItsPlace() ? (top + Math.max(...got.filter(b => b[1] < top + size * .5).map(b => b[1] + b[3]))) / 2 : NaN, held = anchor;
    /* a centred page and a left-aligned box are different places: switching between them moves the line at once */
    if (anchor && !!anchor.center !== Number.isFinite(center)) anchor = null;
    /* 2026-11-20 (CHAOS;CHILD acceptance: 「発生は、突然だった。」 sat right of the game's centre): a centred line's middle is measured
       again while it types (the first boxes give a middle too far left or right); only its top is kept */
    /* 2026-11-28 (review, アオイトリ（青鸟）: a game glyph that never gets a box, 「…なりたかった」」 without its 」): a middle projected
       over glyphs still to come is an estimate; one within the same text box's slack of the line's place keeps that place, so the
       line does not move sideways while it types (the drawn row is measured again when nothing is left to come) */
    if (anchor && anchor.center && Number.isFinite(center) && anchorLine === lineKey && Math.abs(a[1] - anchor[1]) < size * 2) a = [projected && Math.abs(center - anchor[0]) <= Math.max(6, size * .6) ? anchor[0] : center, anchor[1]];
    else if (anchor && anchorLine === lineKey && Math.abs(a[0] - anchor[0]) < size * 2 && Math.abs(a[1] - anchor[1]) < size * 2) a = anchor;
    else if (anchor && Math.abs(a[0] - anchor[0]) <= Math.max(6, size * .6) && Math.abs(a[1] - anchor[1]) <= Math.max(6, size * .6)) a = anchor;
    /* 2026-11-19 (audit of 528a2bae): a game that indents narration by one full-width space and starts dialogue with 「 at the
       margin gave two anchors one character apart, and the line jumped sideways at every change between them. On the same row a
       start up to about one and a half characters off is the same text box: the anchor keeps the leftmost (one move at most) */
    else if (anchor && Math.abs(a[1] - anchor[1]) <= Math.max(6, size * .6) && Math.abs(a[0] - anchor[0]) <= size * 1.6) a = [Math.min(a[0], anchor[0]), anchor[1]];
    /* placement.gameRowPitch: the game's row pitch and foot only where the profile asks for them (a calibrated game keeps the reader's rows) */
    const gameRows = line?.engine === 'gpu' && !line.fallback && profileOn('placement.gameRowPitch');
    const pitch = gameRows ? rowPitch(got, size) : 0, wide = clientWide(), before = gameRows ? gpuPitch * wide : 0;
    if (pitch) gpuPitch = pitch / wide;
    a.mid = held && held[1] === a[1] && Number.isFinite(held.mid) && Number.isFinite(mid) ? held.mid : mid;
    anchor = a; anchor.estimated = false; anchor.center = Number.isFinite(center); anchor.size = size; anchor.gpu = line?.engine === 'gpu' && !line.fallback; anchorLine = lineKey;
    anchor.pitch = gameRows ? pitch || before : 0; anchor.foot = gameRows ? Math.max(...got.map(b => b[1] + b[3])) : 0;
    /* what pin() asks of a learned place; listed: the game's row pitch, for choices in one string (core/layout-learn.cjs listed) */
    anchor.kept = onItsPlace(); anchor.listed = anchor.kept && line.listed ? Math.min(...got.map(b => b[1] - top).filter(d => d > size * .5)) : 0; if (!Number.isFinite(anchor.listed)) anchor.listed = 0;
    anchorLimit = map.bounds[3] - (median(got.map(b => b[3])) || size) * 1.3;
  }
  /* 2026-12-25 (装甲悪鬼村正（装甲恶鬼村正）, Alt+H off and on): the reader came back 0.1 s before the engine had hidden its text again, and the
     translation stood at the edge of the game's sentence, smaller, before it went to its place. MeguLit's page was hidden, not the game's
     choice: until the engine takes its text back the translation waits for its place */
  let backAt = 0 /* -1: hidden while MeguLit's page stood there */;
  function takingBack() {
    if (backAt <= 0) return false;
    if (on && page?.engineRows && !(page.armed && page.lines.length) && performance.now() - backAt < STILL_MS) return true;
    backAt = 0; return false;
  }
  /* 2026-12-25 (a YU-RIS game, cloud run): the player went on, the scene changed and took the text window away; it came back 0.1 s before the engine
     told of the next sentence, and the last one, long read, stood there again for that time. A sentence that was up at a press which came before the
     window went is over: it waits for the page to change. PASSED_MS later it is shown all the same (the press had opened a menu, closed with a key);
     a press while the window was away closed what lay over it, and there it is back at once. In the games nobody has calibrated only */
  const PASSED_MS = 300, onPage = () => page ? page.lines.map(l => l.text).join('\n') : ''; let awayAt = 0, passed = null;
  function passedOver() { if (!passed) return; clearTimeout(passed.timer); passed = null; document.body.classList.remove('megulit-line-passed'); window.__megulitHitRegionsRefresh?.(true); }
  b.textPlaceWindow = visible => {
    if (!visible) { awayAt ||= performance.now(); return; }
    const at = awayAt; awayAt = 0;
    if (!at || !on || !redrawn() || !page?.engineRows || !page.lines.length) return;
    /* 2027-01-01 (Fate/stay night REMASTERED, a page turned: the window came back with the new page on it, whose text was 0.15 s behind, and the
       whole page that had faded out stood there again for that time): with the next page here and nothing of this one on it, this one is over */
    const over = next?.lines.length ? !page.lines.some(l => next.lines.some(n => n.text === l.text)) : pressAt > placedAt && pressAt < at;
    if (!over) return;
    passed = { text: onPage(), timer: setTimeout(passedOver, PASSED_MS) }; document.body.classList.add('megulit-line-passed');
  };
  let matched = null /* the sentence and the place that were last put together */, apart = { pair: '', at: 0 }, brokenIn = null;
  function apply() {
    frame = 0;
    appliedOffset = null;
    rowsGoOn();
    if (next?.lines.length && readNow(next) && !partial(next) && opened(next)) turn();
    if (passed && passed.text !== onPage()) passedOver();
    if (waits.size) flushWaits();
    drawExtras();
    if (document.body.classList.contains('megulit-typing')) return;
    // A native clear can precede retirement of the reader sentence and its asynchronous translation.
    const cleared = on && page?.engineRows && !page.lines.length && (goneText || page.retiredReader) /* the next line's place empties goneText before its page is here */;
    const reader = cleared ? readerLine() : null;
    const hideTranslation = !!cleared && (!reader || reader === goneText || reader === page.retiredReader || hasLeft(reader)) || takingBack();
    document.body.classList.toggle('megulit-cleared-translation', hideTranslation);
    /* shown away from the game's text (gal.js gameAside): no place of an earlier line holds */
    if (document.body.classList.contains('megulit-game-aside') && !document.body.classList.contains('megulit-cover-frame-on')) { document.body.classList.remove('megulit-placed', 'megulit-place-garbled'); release(); gameDrawn(); return; }
    if (!page?.retainedBitmap && b.textPlaceUsesDialogueArea()) {
      const win = target(), text = readerLine(), sentence = win?.querySelector('.sentence-text:not(.megulit-old-line)');
      if (sentence && text && placeBand(win, sentence, dialogueArea(), text)) return;
    }
    clearBand();
    if (page) return applyPage();
    if (!on || !line) { document.body.classList.remove('megulit-place-garbled'); release(); gameDrawn(); return; }
    if (line.nativeCells && readerLine() !== line.text.replace(/\s/g, '')) { release(); return; }
    if (line.cleared) {
      gameDrawn();
      release(true);
      const shown = readerLine();
      document.body.classList.toggle('megulit-place-gone', shown === line.text || shown === line.retiredReader);
      return;
    }
    if (line.fallback) {
      const native = gameDrawn();
      document.body.classList.remove('megulit-place-garbled');
      if (native || !line.rects?.length) { release(!native); return; }
    }
    const win = target(), sentence = win?.querySelector('.sentence-text:not(.megulit-old-line)');
    orphansMeet(line);
    if (!sentence) { orphan(line); release(); return; }
    /* 2026-11-21 (ファタ acceptance 3/9: at each click the reader hid its new line as a "broken copy" and drew the old one in white):
       the game cleared this line (textPlace gone, an engine that reports its clear) and the reader already shows the next one before
       its placement: the cleared line is the anchor only, never matched against the reader's text */
    if (goneText && [...String(line.text)].filter(c => !blank(c)).join('') === goneText) { document.body.classList.remove('megulit-place-garbled'); const off = readerLine() !== goneText && hasLeft(readerLine()) || extras.items.some(i => i.kind === 'o') && readerLine() === goneText; document.body.classList.toggle('megulit-place-gone', off); if (off) { release(true); return; } if (anchorMode && anchor) { release(true); pin(win, sentence); } return; }
    const tokens = [...sentence.querySelectorAll('.char-token')].filter(t => !t.closest('.megulit-page-lines'));
    const shown = tokens.filter(t => !t.hasAttribute('data-megulit-leading-space') && !blank(t.textContent));
    const readerText = shown.map(t => t.textContent).join(''), placeText = [...line.text].filter(c => !blank(c)).join('');
    /* map the reader's characters onto the record (the record may carry a speaker or more before the reader's text) */
    const placeRects = [], chars = [...line.text];
    chars.forEach((c, i) => { if (!blank(c)) placeRects.push(line.rects[i]); });
    /* 2026-11-16 (死に逝く君、館に芽吹く憎悪: every other line jumped between the game's text box and the reader's own place):
       the reader's text is not always a copy of the placed line: its source doubles a dash (「――」 for the game's 「―」),
       repeats the sentence, drops a repeated syllable. An exact match was required, and every such line fell back to the
       reader's own place, a different spot from the line before. The characters are aligned instead (align()); a line
       is placed when most of the game's characters are found in it. */
    /* A verified translation has different glyphs. Keep the game's anchor and
       the reader's own typography instead of stretching it onto source cells. */
    if (b.studyLine && b.studyLine.text !== b.studyLine.original &&
        readerText === [...b.studyLine.text].filter(c=>!blank(c)).join('') &&
        placeText.includes([...b.studyLine.original].filter(c=>!blank(c)).join(''))) {
      const map = mapper(line.client, line.frameLayout);
      const boxes = placeRects.map(r => r && map(r)).filter(r => r && r[2]>0 && r[3]>0);
      drawn(line);
      if (boxes.length && anchorMode) anchorFrom(boxes, median(boxes.map(r => r[3])), map, line.text);
      release(true);
      if (anchorMode && anchor) pin(win, sentence);
      return;
    }
    let idx = readerText ? align([...readerText], [...placeText]) : null;
    /* 2027-01-02: the next sentence is here and its place is not. A short one finds most of its characters somewhere in the three rows of the last
       one (「そうか。」: う, か, 。) and was laid out on two of them: characters strewn over the line are no copy of it */
    if (idx && matched && placeText === matched.place && readerText !== matched.reader) { const at = idx.filter(k => k != null).map(Math.floor); if (at.length < .6 * (at.at(-1) - at[0] + 1)) idx = null; }
    // A blank-stream placement supplies geometry only for its matching source. The reader may already be one line ahead.
    if (!idx && line.fallback) { release(true); return; }
    // Estimated glyph rows describe the host's guess. Use their origin with the reader's own wrap width.
    // The rows of a calibrated layout are laid out in the width measured on the game's own rows: they keep the text inside its box.
    if (anchorMode && line.approx && line.engine !== 'layout') {
      const map = mapper(line.client), first = map(line.rects[0]);
      if (first && idx) {
        if (document.body.classList.contains('megulit-place-game-drawn')) {
          document.body.classList.remove('megulit-place-game-drawn');
          window.__megulitHitRegionsRefresh?.(true);
        }
        drawn(line);
        fxCount('paired', line.text);
        anchorFrom([first], first[3], map, line.text);
        anchor.estimated = true;
      }
      release(true);
      return;
    }
    /* a placement of another line (the current one is not placed yet): the game's own copy of this line may still be on
       screen, so no plateless Japanese at the reader's place when the source said so */
    /* 2026-11-19 (千恋＊万花 with its Chinese patch shown, user: the reader sat at the left edge over the name plate): the game draws
       another language than the reader's text (a translation patch, a Chinese display), so no character can be aligned. In anchored
       mode only the place is needed, never the characters: the top-left of the game's first row of boxes, taken like any anchor. */
    if (!idx && anchorMode && !gameDrawn()) { const map0 = mapper(line.client), got0 = placeRects.map(r => r && map0(r)).filter(r => r && r[2] > 0 && r[3] > 0);
      /* 2026-11-21 (ファタモルガーナの館: its hook text garbled by the text effects, 「いき、い、き」 for 「呼吸をひとつする度に、指先に感覚が宿る。」): the
         game's line is Japanese too, so the reader's line is not another language of it but a broken copy. The game's own text is drawn on its
         place (and core delivers it as a source line for furigana and translation); the broken copy is not shown */
      /* 2026-12-25: at an advance the place and the text of the next sentence come apart, up to 0.1 s. That is no broken copy: the sentence
         that stands there stays until both are here (a place that came first), and a text that came first is
         shown where the last one stood (not in a game whose text came broken before) */
      if (got0.length && readerText && matched && (readerText === matched.reader || placeText === matched.place && brokenIn !== modeGame)) {
        const pair = readerText + '|' + placeText; if (apart.pair !== pair) { apart = { pair, at: performance.now() }; setTimeout(schedule, TURN_MS + 10); }
        /* the breaks are the last sentence's rows: a short one after it was cut in two until its own place came (2027-01-02) */
        if (performance.now() - apart.at < TURN_MS) { if (readerText !== matched.reader) { for (const br of win.querySelectorAll('br.megulit-row-br')) br.remove(); win.classList.remove('megulit-game-rows', 'megulit-rows-predicted'); } orphan(line); return; }
      }
      if (got0.length && readerText && /[぀-ヿ]/.test(placeText)) { orphan(line); release(); brokenIn = modeGame; document.body.classList.add('megulit-place-garbled'); return; }
      document.body.classList.remove('megulit-place-garbled');
      if (got0.length && !readerText) orphan(line); /* nothing of the reader's for this hidden line (its hook line was dropped) */
      if (got0.length) { if (readerText) { fxCount('paired', line.text); drawn(line); } anchorFrom(got0, median(got0.map(r => r[3])) || 0, map0, String(line.text || '')); release(true); pin(win, sentence); return; } }
    if (!idx) { if (!gameDrawn()) orphan(line); if (gameDrawn()) release(); else release(true); return; }
    matched = { reader: readerText, place: placeText };
    if (document.body.classList.contains('megulit-place-game-drawn')) { document.body.classList.remove('megulit-place-game-drawn'); window.__megulitHitRegionsRefresh?.(true); }
    /* record px are game-client px; the reader surface may be larger than the game (galLayoutInfo: client origin and size
       in physical px), CSS px = physical / devicePixelRatio */
    const map = mapper(line.client, line.frameLayout);
    const boxes = shown.map((t, j) => { const k = idx[j]; if (k == null) return null; const r = placeRects[Math.floor(k)]; if (!r) return null; const m = map(r); /* half cells: two reader dashes on one game dash */ return m && k % 1 ? [m[0] + m[2] / 2, m[1], m[2] / 2, m[3]] : m && idx[j + 1] === k + .5 ? [m[0], m[1], m[2] / 2, m[3]] : m; });
    const cjk = boxes.filter((r, j) => r && /[^\x00-\x7f｡-ﾟ]/.test(shown[j].textContent)).map(r => r[2]);
    const size = fontPx(boxes, cjk, line.emBox);
    /* no real box for any of the reader's characters (all 0 / null / outside the game): the reader keeps its own place;
       placing would leave the translation row at the surface's top-left corner */
    if (!boxes.some(Boolean)) { orphan(line); release(true); return; }
    drawn(line);
    /* 2026-11-16 (user: 字号和换行宽度要听设置；位置要跟着原文走但是别抖): the line is laid out by the reader itself with the
       user's own font size and wrap width; only its place comes from the game: the top-left of the game's first character,
       taken once per line (typing never moves it) and kept while a new line starts within a few px of it (the same text
       box). A box that really moved (another text box, a different scene layout) moves it. */
    if (anchorMode && !line.nativeCells) {
      /* 2026-11-20 (user, CHAOS;CHILD: 「排版要贴近游戏」 — narration centred mid-screen, a dialogue box left-aligned): the game's rows
         decide where the reader breaks the line and whether the block is centred; size stays the user's, and so does the wrap
         width, except that a centred line the game keeps on one row is not wrapped (rowBreaks).
         A sentence whose first part the game drew earlier (core/page-text.cjs `continues`) keeps the place that part had. */
      const later = j => idx[j] != null && !boxes[j], glyph = j => Math.floor(idx[j]); /* a character of the game's line it has not drawn yet; its game glyph */
      const pending = new Set(shown.map((_, j) => later(j) ? glyph(j) : null).filter(g => g != null)).size;
      const rows = gameRows(boxes, size, map, leftEdge, pending, glyph), lead = idx.findIndex(k => k != null), firstBox = boxes.find(Boolean), atLeft = !!firstBox && Number.isFinite(leftEdge) && Math.abs(firstBox[0] - leftEdge) <= size * .5;
      /* 2026-11-20 (user: a centred line started at the left as 「流」 while the game typed it): with under half of the line's boxes known
         the centring cannot be measured yet; a page that was centred stays centred on the same middle until it can */
      /* a line whose first characters start at the left edge of the page's left-aligned lines is not centred, whatever came before */ if (!Number.isFinite(rows.center) && anchor && anchor.center && !atLeft && boxes.filter(Boolean).length < shown.length * .5) rows.center = anchor[0]; b.textPlaceRows = { text: readerText, rows: rows.rows.map(r => [Math.round(r.l), Math.round(r.r), Math.round(r.t), r.first]), center: rows.center, boxes: boxes.map(r => r && r.map(Math.round)), idx };
      fxCount('paired', line.text);
      if (!(anchor && lead >= 3 && Number(b.hookSourceContinues) > 0)) anchorFrom(boxes.filter(Boolean), size, map, String(line.text || ''), rows.center, !!rows.single && pending > 0);
      /* the page's earlier lines stay above only when the game drew this line under them; a line that starts at or above
         where the last one ended is a new page (a title card, a cleared box), whatever the text stream said */
      { const k = String(line.text || ''), first = rows.rows[0], seq = Number(sentence.dataset.sequence) || 0; if (k !== rowsLine) { /* only the line placed just before counts (lines skipped through were never placed) */ rowsFresh = !(rowsPrev && rowsSeq && seq - rowsSeq <= 1 && first && first.t >= rowsPrev - size * .3 && Number.isFinite(rows.center) === rowsCentred); /* a centred page and a text box are never one page */ rowsCentred = Number.isFinite(rows.center); rowsPrev = rows.rows.length ? rows.rows[rows.rows.length - 1].t + size : null; rowsLine = k; rowsSeq = seq; } }
      measuredSize(win, boxes, size);
      release(true, false); /* pinned once below, after the row breaks: a pin from the unbroken layout here decided the translation's place from a different block every other frame */
      win.classList.toggle('megulit-page-fresh', rowsFresh); if (rowsFresh) b.hookPageReset?.();
      const oneRow = rowBreaks(win, shown, rows, map.bounds[2] - map.bounds[0]);
      { const known = boxes.filter(Boolean).length, centred = Number.isFinite(rows.center);
        /* only a line the game broke shows where its page wraps; a one-row line shows its own length (アオイトリ（青鸟）, 2026-11-28: a
           23-glyph line typed after an 11-glyph one was wrapped at the short line's width) */
        if (centred && known >= shown.length && rows.rows.length > 1) centreWidth = Math.max(...rows.rows.map(r => r.r - r.l)) + size;
        if (!centred && known >= shown.length && rows.rows.length) leftEdge = Math.min(...rows.rows.map(r => r.l));
        else if (!centred && !(anchor && anchor.center)) centreWidth = 0;
        /* while the game has not drawn every row of a centred line, the whole line already wraps at the page's row width and is
           centred, so typing only reveals characters in their final place; the game's own breaks replace it row by row */
        const predict = centred && !oneRow && centreWidth > size * 4 && shown.some((t, j) => !(rows.rowOf[j] >= 0));
        win.classList.toggle('megulit-rows-predicted', predict); if (predict) win.style.setProperty('--megulit-centre-width', Math.round(centreWidth) + 'px'); else win.style.removeProperty('--megulit-centre-width'); }
      cnRows(win, shown, rows);
      // Use the two-glyph bottom strip for stand-alone rows. Leave retained page lines at their own width.
      const first = rows.rows[0];
      /* a one-row line the game is still typing fits at the row it will have (its characters not drawn yet count as on it), so the
         squeeze does not change when it completes; reader characters the game has no place for (a repeated copy) never fit */
      const bottomRow = !line.fallback && rowsFresh && Number.isFinite(rows.center) && rows.rows.length === 1 &&
        rows.rowOf.every((i, j) => i === 0 || oneRow && later(j)) && first.t + firstBox[3] * 2 >= map.bounds[3] - 1;
      /* the projected row on the line's place (a projected middle is kept within the box's slack, anchorFrom) */
      const fit = oneRow ? { l: anchor[0] - (rows.single.r - rows.single.l) / 2, r: anchor[0] + (rows.single.r - rows.single.l) / 2 } : first;
      pin(win, sentence, bottomRow ? fit : null);
      /* the readings were measured before the name over the line was told */
      if ((sentence.__megulitOver || 0) !== line.over) { sentence.__megulitOver = line.over; b.measurePlacedRuby?.(sentence); }
      return;
    }
    document.body.classList.remove('megulit-place-fallback');
    document.body.classList.toggle('megulit-native-cells', !!line.nativeCells);
    document.body.classList.add('megulit-placed');
    win.classList.add('megulit-place-window');
    for (const w of document.querySelectorAll('.megulit-place-window')) if (w !== win) w.classList.remove('megulit-place-window');
    const geom = [];
    for (const t of tokens) if (!shown.includes(t)) t.classList.add('megulit-unplaced');
    const place = new Map();
    // Older NVL rows can still be blank in the game after the active sentence
    // moves on. Only their confirmed missing characters remain on the reader.
    let older = document.querySelector('.megulit-script-history');
    const history = line.previousCells || [];
    const oldText = history.map(cell => cell[0]).join('');
    if (!oldText || older?.textContent !== oldText || older?.parentElement !== win) {
      older?.remove();
      older = null;
      if (oldText) {
        older = plain(oldText);
        older.classList.add('megulit-old-line','megulit-script-history');
        win.append(older);
      }
    }
    if (older) layout(older, history.map(cell => map(cell[1])), geom);
    const ink = line.nativeCells?.filter((_, i) => !blank(chars[i]));
    shown.forEach((t, j) => {
      t.classList.toggle('megulit-native-cell', ink?.[idx[j]] === true);
      const r = boxes[j]; if (!r) { t.classList.add('megulit-unplaced'); return; } t.classList.remove('megulit-unplaced'); place.set(t, r); });
    placeGlyphs(sentence, place, size, geom);
    /* translation: under the last row, starting at the line's left edge, no plate; translation only: in the Japanese's place */
    const row = win.querySelector('.megulit-cn-row'), all = [...place.values()];
    if (row && all.length) {
      const x0 = Math.min(...all.map(r => r[0])), y0 = Math.min(...all.map(r => r[1])), x1 = Math.max(...all.map(r => r[0] + r[2])), y1 = Math.max(...all.map(r => r[1] + r[3]));
      const only = document.body.classList.contains('megulit-gal-zh-only');
      /* 2026-11-26 (QQ essence 1137: the placed rows locked the translation's wrap width and line spacing): a translation wrap width
         or line spacing the user changed from its default now applies here too; the defaults keep the game-following size */
      const own = userRowLayout(b.galPreferences?.() || {});
      const [L, T, R, B] = map.bounds, width = own.width > 0 ? userRowWidth(own, x0, L, R, size) : Math.max(1, Math.min(R - x0, Math.max(x1 - x0, Math.min(R - x0 - 8, size * 20))));
      set(row, 'left', Math.min(Math.max(x0, L), Math.max(L, R - width)) + 'px'); set(row, 'width', width + 'px');
      /* 2026-11-16 (user recording: the translation was small, then suddenly large and over the game's SAVE/LOAD bar, its
         last row out of the window): its size came from the stylesheet and was only made smaller when there was room, so a
         line that filled the text box got the full stylesheet size. The size is now always derived from the Japanese
         glyphs (one size for every line of the box) and only ever made smaller to fit. */
      /* from the boxes' height (one per text box): widths vary with proportional kana and moved the size line to line */
      const tall = median(all.map(r => r[3])) || size, userCn = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--megulit-gal-cn-size')), base = Number.isFinite(userCn) && userCn >= 10 ? userCn : Math.max(12, Math.round((only ? 1 : .55) * tall));
      /* 2026-11-19 (user: 中文不要随便调尺寸, 只有显示不下才小): the standard size is the user's translation size, the same for every line;
         it is made smaller only when this line's translation does not fit, once, and the result is kept for the line (key: its text) */
      const scrollTop = resetClip(row);
      row.style.removeProperty('max-width');
      const lineHeight = Math.max(.9, 1.25 + own.lineHeight);
      set(row, 'font-size', base + 'px'); set(row, 'line-height', String(lineHeight));
      /* 2026-11-16 (1.4.16 live: the row was 10px, its text 32px and over the SAVE/LOAD bar): the translation's own elements carry the
         game style's size rule; inline, they take the row's size and line height */
      for (const o of row.querySelectorAll('*')) { set(o, 'font-size', 'inherit'); set(o, 'line-height', 'inherit'); }
      /* not before the line is complete: during the game's typewriter only part of it is placed, and a translation of the
         whole line next to half a Japanese line does not match it */
      row.style.visibility = shown.filter(t => !t.classList.contains('megulit-unplaced')).length < shown.length * .85 ? 'hidden' : '';
      const limit = b.translationLimit(B, tall), gap = size * .2;
      set(row, 'top', Math.max(T, only ? y0 : y1 + gap + gapMoved()) + 'px');
      const options = { floor: B, gap, shrink: [row], line: only ? undefined : lastRow(all, !rowsCentred), upper: y0, alone: true }, compact = autoShrink() && !b.translationAbove() && row.getBoundingClientRect().bottom > limit;
      if (compact) {
        // Try the existing compact pitch and wider measure before reducing the font.
        if (lineHeight > 1.1) set(row, 'line-height', '1.1');
        if (row.getBoundingClientRect().bottom > limit && R - x0 - 8 > width) set(row, 'width', (R - x0 - 8) + 'px');
      }
      if (clipAt(row, [L, T, R, limit], scrollTop, options) === false && compact) {
        // Not all of it shows even so: the user's own size, spacing and width, and the wheel.
        resetClip(row);
        row.style.removeProperty('max-width');
        set(row, 'line-height', String(lineHeight)); set(row, 'width', width + 'px');
        clipAt(row, [L, T, R, limit], scrollTop, { ...options, shrink: [] });
      }
    }
    const key = geom.join(';');
    if (key !== lastGeom) { lastGeom = key; dispatchEvent(new CustomEvent('megulit-reveal-progress', { detail: { typing: false } })); window.__megulitHitRegionsRefresh?.(true); }
  }
  const schedule = () => { if (!frame) frame = requestAnimationFrame(apply); };
  b.textPlaceLayoutChanged = schedule;
  // The overlay covers the desktop, so moving the game need not resize the WebView or deliver another line.
  let clientArea = b.gameArea?.();
  b.textPlaceClientArea = area => {
    const prev = clientArea;
    clientArea = area;
    if (!on || (prev && prev.left === area.left && prev.top === area.top &&
        prev.width === area.width && prev.height === area.height)) return;
    // These caches are in surface CSS pixels. Carry them with the client before anchor smoothing and page detection.
    if (prev) {
      const sx = area.width / prev.width, sy = area.height / prev.height;
      const x = value => area.left + (value - prev.left) * sx;
      const y = value => area.top + (value - prev.top) * sy;
      if (anchor) {
        anchor[0] = x(anchor[0]); anchor[1] = y(anchor[1]);
        anchor.size *= sy; anchor.mid = y(anchor.mid); anchorLimit = y(anchorLimit);
      }
      if (leftEdge !== null) leftEdge = x(leftEdge);
      if (rowsPrev !== null) rowsPrev = y(rowsPrev);
      centreWidth *= sx;
    }
    schedule();
  };
  /* 2026-12-25: a line whose place is taken back and given again a moment later (the next sentence) left the sentence on the screen jumping
     to the reader's own box and back. It stays where it is until the next place comes, as a page does (hold() below); anything else said meanwhile
     (the game shows the line itself, a line without a place) ends the wait at once */
  /* 2026-12-25 (the typewriter off): a sentence that is up already goes to its place in one move, all its characters painted. Where that begins left of the last
     one the window was not open yet, and its first two characters were missing until it was. The move waits for the window, ADVANCE_MS at most */
  let arriving = null;
  const arrived = () => { const a = arriving; arriving = null; if (a) { clearTimeout(a.timer); placeLine(a.m); } };
  function waitsForWindow(m) {
    if (!on || page || !anchorMode || !anchor || !line || line.fallback || m.fallback) return false;
    const a = { m, timer: 0 };
    if (roomOpen(m.rects, m.client, () => { if (arriving === a) arrived(); })) return false;
    a.timer = setTimeout(() => { if (arriving === a) arrived(); }, ADVANCE_MS); arriving = a; return true;
  }
  /* the sentences on the page now; of a page about to be replaced, those of the next one */
  b.linesStanding = () => ((turning && next || page)?.lines || []).map(l => String(l?.text || ''));
  b.textPlace = m => {
    if (typeof m?.aside === 'boolean') { document.body.classList.toggle('megulit-look-aside', m.aside); return; }
    if (m?.text && Array.isArray(m.rects) && m.typing !== true && m.fallback !== true) b.linePlaced?.(m.id, m.text);
    /* the same line told again, longer or corrected, takes the place of the one that waits; anything else comes after it */
    if (arriving) { if (m?.text && Array.isArray(m.rects) && m.id === arriving.m.id) { clearTimeout(arriving.timer); arriving = null; } else arrived(); }
    if (clearing) { const c = clearing; clearing = null; unhold(c.timer); if (!(m?.text && Array.isArray(m.rects)) && !m?.clear) placeLine(c.m); }
    if (m?.clear === true && on && anchorMode && anchor && !page && line && !line.fallback && !line.cleared) { turnStarts(line.text); clearing = { m }; clearing.timer = hold(clearedNow); return; }
    if (m?.text && Array.isArray(m.rects)) turnDone(m.text);
    if (m?.visible === true) turnOver();
    if (m?.text && Array.isArray(m.rects) && m.typing !== true && waitsForWindow(m)) return;
    placeLine(m);
  };
  function placeLine(m) {
    if (m?.typing === true) {
      if (on && m.text && Array.isArray(m.rects)) typePreview({ id: m.id, kind: 'l', text: m.text, rects: m.rects, client: m.client, color: m.color });
      learnTall(m.look); if (on && m.color) b.lineColorTyped?.(m.text, m.color, m.look);
      schedule(); return;
    }
    if (typing) typePreview(m?.id === typing.id && m?.text && Array.isArray(m.rects) ?
      { ...typing, text: m.text, rects: m.rects, client: m.client } : null);
    if (m?.clearedFallback) {
      drawnByGame = '';
      line = { cleared: true, fallback: true, retiredReader: m.currentOnly === true ? readerLine() : null, text: [...String(m.text)].filter(c => !blank(c)).join('') };
      retireBand(line.text);
      schedule(); return;
    }
    if (m?.gone === true) { pageCleared(m.text); return; } if (m && Array.isArray(m.rects) && m.text) backOnPage(m.text); if (m && Array.isArray(m.rects) && m.text && [...String(m.text)].filter(c => !blank(c)).join('') !== goneText) goneText = '';
    const draw = Number.isSafeInteger(m?.sourceToken) ? m.id + '/' + m.sourceToken : undefined;
    if (m?.text && typeof m.read === 'boolean') b.lineReadDrawn?.(m.text, m.read, draw);
    learnTall(m?.look); if (m?.text && typeof m.color === 'string') { b.lineColorDrawn?.(m.text, m.color, draw, m.look); if (profileOn('page.lineAhead')) b.lineColorAhead?.(m.text, m.color, m.look); }
    /* core/overlay-placement.cjs sourceShown: the line it said the game drew is no longer the game's (the next one came hidden) */
    if (m?.visible === false) { if (drawnByGame && drawnByGame === [...String(m.text || '')].filter(c => !blank(c)).join('')) { drawnByGame = ''; drawnHiding = false; drawnEmbedded = 0; } schedule(); return; }
    if (m?.visible === true) { const vis = [...String(m.text || '')].filter(c => !blank(c)).join(''), cur = line && !line.fallback ? [...String(line.text || '')].filter(c => !blank(c)).join('') : '';
    /* 2026-11-20 (CHAOS;CHILD: the click that clears a page at a scene change makes the game draw the whole page once more as plain text,
       earlier lines and the placed one together, while its hidden line leaves the screen): the placed line goes with the page until the next line */
    if (m.hiding === true && cur && vis.length > cur.length && vis.endsWith(cur)) { document.body.classList.add('megulit-place-gone'); line = null; schedule(); return; }
    if (line?.cleared) { line = null; document.body.classList.remove('megulit-place-gone'); }
    drawnEmbedded = m.embedded === 1 || m.embedded === 2 ? m.embedded : 0; drawnKept = m.kept === true; drawnByGame = vis; drawnHiding = m.hiding === true; schedule(); return; } if (m?.text && (m.fallback || Array.isArray(m.rects))) { drawnByGame = ''; if (!m.fallback) stale.delete([...String(m.text)].filter(c => !blank(c)).join('')); } { const nb = t => [...String(t || '')].filter(c => !blank(c)).join(''), cur = line && !line.fallback ? nb(line.text) : '', nt = m?.fallback && m.text ? nb(m.text) : '';
    /* the same page redraw seen first as an unplaced line of the whole page (earlier lines + the placed one) */
    if (cur && nt.length > cur.length && nt.endsWith(cur)) { document.body.classList.add('megulit-place-gone'); line = null; schedule(); return; } }
    document.body.classList.remove('megulit-place-gone'); if (m?.clear) line = null; else if (m?.text && (m.fallback || Array.isArray(m.rects))) {
      const text = String(m.text);
      if (!m.fallback && line && !line.currentOnly && !line.nativeCells && line.text !== text) noteReplaced(line);
      line = { text, engine: m.engine, currentOnly: m.currentOnly === true && !m.fallback && Array.isArray(m.rects), frameLayout: m.frameLayout, previousCells: Array.isArray(m.previousCells) ? m.previousCells : null, nativeCells: Array.isArray(m.nativeCells) && m.nativeCells.length === [...text].length ? m.nativeCells : null, fallback: m.fallback === true, approx: m.approx === true, listed: m.listed === true, over: m.over > 0 ? m.over : 0, emBox: m.emBox > 0 ? m.emBox : 0, rects: m.rects, client: Array.isArray(m.client) ? m.client : [innerWidth, innerHeight] };
      if (!m.fallback && !placesCome) { placesCome = true; if (profileOn('page.placesOverFlow')) b.islandPage?.placed?.(); }
    } schedule(); }
  const pageGone = () => { for (const n of document.querySelectorAll('.megulit-old-line')) n.remove(); clones.clear(); document.body.classList.remove('megulit-place-asleep'); };
  /* 2026-11-15 `elsewhere` (core/overlay-placement.cjs page()): the layer is not armed and another path hides the game's
     line (write-back, glyph layer); the page says nothing about the line, so the reader places it as without a page */
  /* 2026-12-25 (the maintainer's video: "every advance blinks, in very many games"): a game empties its page and draws the next one a moment
     later, 20 to 110 ms with the way its rows take to get here, and the reader showed that moment as an empty screen. The page that was
     there stays until the next one is, and the two change in one frame. One that is hidden
     (a menu, Alt+H, the backlog) is not up any more and goes at once.
     Later that day (KiriKiri, TyranoScript): a game says nothing for about 0.2 s between the two, and the box stood empty for the rest of it. Where the
     player has just gone on, or the game goes on by itself (its last page was turned without a press), the next sentence is sure to come and
     the last one waits ADVANCE_MS for it; turnOver() is every sign that it does not come: the box put away, the backlog or a menu,
     options, the game's own text back. A page taken away without either is the box being closed: it goes with the next frame (one frame, as the
     press is polled every 16 ms and can be told just after the page it cleared), and the same page coming back is no going on. */
  const TURN_MS = 150, ADVANCE_MS = 300, PRESS_MS = 500, SLOW_MS = 1200, BLINK_MS = 80, REDRAW_MS = 200; let turning = null, next = null, clearing = null, pressAt = -Infinity, turnAt = 0, turned = '', placedAt = 0, turnOpen = false, bySelf = false, redraws = false;
  const solidText = t => [...String(t || '')].filter(c => !blank(c)).join('');
  const redrawn = () => window.MeguLitProfile?.get?.('page.rowsAsTyped', false) === true;/* on in the games nobody has calibrated, and only there */
  function hold(done) {
    /* 2026-12-25 (cloud runs: Siglus, FVP and NeXAS games empty their page 510 to 1140 ms after the press): as long as no sentence has come since the press,
       the page that goes is the one it turned */
    if (!bySelf && turnAt - pressAt >= (placedAt < pressAt ? SLOW_MS : PRESS_MS)) {
      /* the same day (a NeXAS game: the sentence went for 0.1 s in the middle of being read): a game takes its page down and draws the same sentence again
         by itself, 4 to 130 ms later. A moment's wait covers the short ones; a game that has done it once gets the longer one. Not in an adapted game: there the page goes with the frame, as before */
      if (!redrawn()) return { frame: requestAnimationFrame(done) };
      /* gone at that moment, not a frame later: on a slow computer that frame made the sentence stay past 110 ms */
      return { timer: setTimeout(() => { done(); if (frame) { cancelAnimationFrame(frame); apply(); } }, Math.max(0, turnAt + (redraws ? TURN_MS : BLINK_MS) - performance.now())) };
    }
    return { timer: setTimeout(done, Math.max(0, turnAt + ADVANCE_MS - performance.now())) };
  }
  function unhold(h) { if (h?.frame) cancelAnimationFrame(h.frame); if (h?.timer) clearTimeout(h.timer); }
  function turnStarts(text) { turnAt = performance.now(); turnOpen = true; turned = solidText(text); }
  function turnDone(text) { if (turnOpen) { turnOpen = false; const now = solidText(text), same = turned.endsWith(now) || redrawn() && now.length >= 4 && turned.startsWith(now);
    bySelf = pressAt < placedAt && !same; if (now && same && pressAt < placedAt && performance.now() - turnAt <= REDRAW_MS) redraws = true; } placedAt = performance.now(); }
  /* polled: the press can be told a moment after the page it cleared */
  function pressed(now) {
    pressAt = now; bySelf = false;
    if (turning && !next?.lines.length) { unhold(turning); turning = hold(turn); }
    if (clearing) { unhold(clearing.timer); clearing.timer = hold(clearedNow); }
  }
  function clearedNow() { const c = clearing; clearing = null; if (c) { unhold(c.timer); placeLine(c.m); } }
  function turnOver() { if (turning && next && !next.lines.length) turn(); clearedNow(); }
  b.textPlaceTurnOver = turnOver;
  const turn = () => { const m = next; unhold(turning); turning = null; next = null; if (m) pagePlaced(m); };
  /* the first characters of the very page that is up, taken down and drawn again: the rest comes a few ms later (records of 16 characters) */
  /* after a press too when they are the very rows of it (core/engine-body.cjs keeps their numbers) */
  const partial = m => { if (!turning || !redrawn() || pressAt >= placedAt && !m.lines.every(l => page.lines.some(x => x.id === l?.id))) return false; const now = solidText(m.lines.map(l => l?.text).join('')); return now.length >= 4 && now.length < turned.length && turned.startsWith(now); };
  /* page.newestWaits: a page of one new row shows nothing before its sentence is here */
  const unread = m => profileOn('page.newestWaits') && m.lines.length === 1 && !page.lines.some(l => l.id === m.lines[0].id) && !readNow(m);
  /* 2026-12-25 (RealLive, cloud run: the last sentence stood after its speaker's name, the next one began left of it): the window is painted only inside its
     shape, and the first character came where that was not open yet: half of it for 0.1 s. The page that is there stays until the window is open for the next. */
  let roomFor = null;
  function opened(m) {
    const had = new Set(page?.lines.map(l => l.id)), asked = roomFor === m; roomFor = m;
    return roomOpen(m.lines.filter(l => !had.has(l?.id) && Array.isArray(l?.rects)).flatMap(l => l.rects), m.client, asked ? null : () => { if (next === m && !unread(m)) turn(); });
  }
  /* is the window open where these boxes of the game are; if not it is asked for, and done is called once it is */
  function roomOpen(boxes, client, done) {
    const rects = boxes.map(mapper(Array.isArray(client) ? client : [innerWidth, innerHeight])).filter(Boolean);
    if (!rects.length || !window.__megulitRegion?.open) return true;
    const x = Math.min(...rects.map(r => r[0])), y = Math.min(...rects.map(r => r[1])), em = Math.max(...rects.map(r => r[3])) * .2;
    return window.__megulitRegion.open({ x: x - em, y: y - em, w: Math.max(...rects.map(r => r[0] + r[2])) - x + em * 2, h: Math.max(...rects.map(r => r[1] + r[3])) - y + em * 2 }, done);
  }
  function readNow(m) { const row = flatRow(m.lines.at(-1)?.text), reader = readerLine(); return !!row && !!reader && (row.includes(reader) || reader.includes(row)); }
  /* page.rowsAsTyped: the characters of the row being typed come as they are told, each with its reading: one whose word is not read yet waits for that, and
     is shown all the same once it is as old as a reading may take (gal.js rowReadings) */
  let rowAges = null, rowsTimer = 0;
  /* the second half of a sentence whose first half stands on the page: once the reader has the whole of it, it reveals the rest itself (typewriter.js) */
  const goesOn = l => { const row = flatRow(l.text), reader = readerLine(); return !!row && reader.length > row.length && reader.includes(row) && !reader.startsWith(row); };
  /* the sentence was there, all of it, before its place was told: its characters are on the screen and do not go away to wait for anything */
  const standsAlready = l => { if (readerLine() !== flatRow(l.text)) return false; const s = document.querySelector('.sentence-text'), all = s?.querySelectorAll('.char-token'); return !!all?.length && !s.querySelector('.megulit-typewriter-pending') && all[all.length - 1].checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) === true; };
  const rowsGoOn = () => { const m = rowAges?.waits; if (m && goesOn(m.lines.at(-1))) { rowAges.waits = null; b.textPlacePage(m); } };
  function rowsWait(m) {
    clearTimeout(rowsTimer); const l = m?.lines?.at?.(-1);
    if (!b.rowReadings || m?.awake !== true || m.armed !== true || !l || l.vertical || !Array.isArray(l.rects) || !profileOn('page.rowsAsTyped') || !profileOn('page.oldLineRuby')) return m;
    const chars = [...String(l.text || '')], now = performance.now(); if (chars.length !== l.rects.length) return m;
    if (goesOn(l) || standsAlready(l) || l.nativeCells?.every(Boolean) /* the game's own letters: on the screen already */) { rowAges = null; return m; }
    if (rowAges?.id !== l.id || !chars.join('').startsWith(rowAges.text) && !rowAges.text.startsWith(chars.join(''))) {
      const flat = flatRow(l.text), stood = page?.lines.filter(x => x.id === l.id || flatRow(x.text) && flat.startsWith(flatRow(x.text))).map(x => [...flatRow(x.text)].length) || [], n = Math.max(0, ...stood);
      rowAges = { id: l.id, text: '', at: [] }; for (let i = 0, ink = 0; i < chars.length && ink < n; i++) { rowAges.at.push(-Infinity); if (!blank(chars[i])) ink++; }
    }
    /* the page stood empty and the whole row is told in one go: it begins at once (waitsForSource). With the typewriter on it is typed from its first kana, each
       kanji with its reading; off, it is there as it is, its readings a frame later: the screen was empty long enough */
    if (rowAges.text === '') rowAges.begins = m.lines.length === 1 && chars.length > 1 && !page?.lines.length && emptyAt > 0 && now - emptyAt >= 100;
    if (rowAges.begins && !window.MeguLitTypewriter?.pace?.()) { rowAges = null; return m; }
    rowAges.text = chars.join(''); while (rowAges.at.length < chars.length) rowAges.at.push(now);
    const again = () => { if (rowAges?.waits !== m) return; b.textPlacePage(m); if (frame) { cancelAnimationFrame(frame); apply(); } /* it waited long enough: not for another frame */ }, { known, wait } = b.rowReadings(rowAges.text, wholeOf(l) || (readerLine() === flatRow(l.text) ? rowAges.text : ''), again);
    let n = Math.max(known, Math.min(rowAges.shown || 0, chars.length)); while (n < chars.length && now - rowAges.at[n] >= wait) n++;
    if (n < chars.length && !rowAges.begins) while (n > (rowAges.shown || 0) && rowAges.at[n] - rowAges.at[n - 1] < 16) n--; /* what the game drew at once comes at once: not its first kana alone */
    rowAges.shown = n; /* what was shown stays */
    rowAges.waits = n < chars.length ? m : null; if (n >= chars.length) return m;
    rowsTimer = setTimeout(again, Math.max(1, rowAges.at[n] + wait - now));
    opened(m); /* the window opens for all of it meanwhile */
    const cut = a => Array.isArray(a) ? a.slice(0, n) : a;
    return n ? { ...m, lines: [...m.lines.slice(0, -1), { ...l, text: chars.slice(0, n).join(''), rects: cut(l.rects), ...(l.nativeCells ? { nativeCells: cut(l.nativeCells) } : {}) }] } : m.lines.length > 1 ? { ...m, lines: m.lines.slice(0, -1) } /* the rows above it stay where they are */ : false;
  }
  b.textPlacePage = m => { const now = rowsWait(m); if (now !== false) placePage(now); };
  const placePage = m => {
    for (const l of m?.lines || []) learnTall(l?.look);
    arrived();
    if (page?.lines.length && page.awake && page.armed && m?.awake === true && m.armed === true && m.elsewhere !== true && Array.isArray(m.lines) && (!m.lines.length || partial(m) || !opened(m) || unread(m))) {
      if (!m.lines.length && !next) { turnStarts(page.lines.map(l => l.text).join('')); turning = hold(turn); }
      else if (m.lines.length && !next?.lines.length) { unhold(turning); turning = { timer: setTimeout(turn, TURN_MS) }; }
      if (!m.lines.length && redrawn()) m = { ...m, left: goneText }; /* the next line's place can come while the empty page waits, and takes goneText */
      next = m; return;
    }
    unhold(turning); turning = null; next = null; if (m?.lines?.length) turnDone(m.lines.map(l => l?.text).join('')); pagePlaced(m);
  };
  function pagePlaced(m) {
    const had = !!page, stood = page?.engineRows && profileOn('page.rowsAsTyped') ? inked(page.lines.map(l => l.text).join('')) : '';
    if (m) window.__megulitRegion?.keepRooms?.(m.awake === true && m.armed === true || m.elsewhere === true || !Array.isArray(m.lines));
    if (m?.elsewhere === true || !Array.isArray(m?.lines)) {
      if (pageOwn) { pageOwn = false; briefSync(false); }
    }
    if (m?.elsewhere === true) {
      page = null; drawnByGame = '';
      if (had) { pageGone(); dropOld(null); document.getElementById('megulit-page-ahead')?.replaceChildren(); document.body.classList.remove('megulit-place-game-drawn'); }
      schedule(); return;
    }
    for (const l of m?.lines || []) if (l?.rects?.length) backOnPage(l.text);
    page = Array.isArray(m?.lines) ? {
      awake: m.awake === true, armed: m.armed === true, engineRows: m.engineRows === true, ownRows: m.ownRows === true, retainedBitmap: m.retainedBitmap === true, dim: Number(m.dim) || 0,
      lines: m.lines.filter(l => l && typeof l.text === 'string' && Array.isArray(l.rects)).map(solid),
      client: Array.isArray(m.client) ? m.client : [innerWidth, innerHeight]
    } : null;
    if (page) {
      const goneNow = goneText || m.left || '';
      if (page.engineRows && !page.lines.length && goneNow) {
        const reader = readerLine();
        /* 2026-12-26 (S57, an old Majiro game, two rows drawn one after the other): the row named here is the last one drawn. The sentence of both was
           not taken for gone, and its translation stood beside the empty box until the next one came
           2027-01-01 (マブラヴ（Muv-Luv）): nor was a sentence with a few characters more than the row that went; its Japanese left and its translation stayed 1 s */
        if (goneNow.includes(reader) || reader && (reader === retiredLine || stood.includes(reader) || [goneNow, stood].some(t => reader.includes(t) && t.length >= reader.length * .6))) page.retiredReader = retiredLine = reader;
      } else if (page.engineRows && page.lines.length) {
        const reader = readerLine(), shown = page.lines.map(l => [...l.text].filter(c => !blank(c)).join('')).join('');
        retiredLine = reader && !shown.includes(reader) && !reader.includes(shown) ? reader : '';
      }
      /* a space draws nothing and the reader's sentence is matched without it: it goes with its box */
      if (profileOn('page.rowsAsTyped')) page.lines = page.lines.map(l => { const t = [...l.text]; if (t.length !== l.rects.length || !t.some(blank)) return l;
        const ink = (v, i) => !blank(t[i]); return { ...l, text: t.filter(ink).join(''), rects: l.rects.filter(ink), ...(l.inks ? { inks: l.inks.map(s => ({ ...s, start: t.slice(0, s.start).filter(ink).length, end: t.slice(0, s.end).filter(ink).length })) } : {}), ...(Array.isArray(l.nativeCells) ? { nativeCells: l.nativeCells.filter(ink) } : {}) }; });
      line = null; drawnByGame = '';
      { const typed = page.lines.at(-1); if (typed?.color) b.lineColorTyped?.(typed.text, typed.color, typed.look); }
      sizeReported();
    } else if (had) pageGone();
    schedule();
  }
  b.textPlaceGame = m => { gameOwn = Array.isArray(m?.rects) ? { text: [...String(m.text || '')].filter(c => !blank(c)).join(''), rects: m.rects.filter(Boolean), client: m.client } : null; schedule(); };
  b.textPlaceButtons = m => { buttons = { rects: Array.isArray(m?.rects) ? m.rects : [], client: Array.isArray(m?.client) ? m.client : null }; schedule(); window.__megulitHitRegionsRefresh?.(); };
  b.textPlaceDrawn = m => { written = { rects: Array.isArray(m?.rects) ? m.rects : null, over: Array.isArray(m?.over) ? m.over : [], tags: Array.isArray(m?.tags) ? m.tags : [], plain: Number(m?.plain) || 0, frame: Number(m?.frame) || 0, left: Number(m?.left) || 0, aside: Number(m?.aside) || 0, icons: Array.isArray(m?.icons) ? m.icons : null, client: Array.isArray(m?.client) ? m.client : null }; standing = null /* the readings are fitted under what stands over the line */; schedule(); };
  b.textPlaceExtra = m => { if (m?.items?.some?.(i => i?.kind === 'o')) turnOver(); extras = { items: Array.isArray(m?.items) ? m.items.filter(i => i && typeof i.text === 'string' && Array.isArray(i.rects)) : [], client: Array.isArray(m?.client) ? m.client : null }; standing = null; schedule(); };
  let modeGame = null;
  b.textPlaceMode = m => { on = m?.on === true; if (!on) document.body.classList.remove('megulit-look-aside'); window.__megulitRegion?.keepRooms?.(on); if (!on) { unhold(turning); turning = null; next = null; if (arriving) { clearTimeout(arriving.timer); arriving = null; } if (clearing) { unhold(clearing.timer); clearing = null; } } if (!on) placedEm = reportedEm = 0; document.body.classList.toggle('megulit-anchor-mode', on && anchorMode); if (on) bindAdvance(); if (!on) stale.clear(); if (!on) waits.clear(); if (!on) { orphans = []; orphanWait = null; } const g = m && 'game' in m ? String(m.game || '') : modeGame; if (!on || g !== modeGame) placesCome = false; if (g !== modeGame) inkTall = null; if (g !== modeGame) buttons = { rects: [], client: null }; if (!on || g !== modeGame) { typePreview(null); measuredSize(null, []); anchor = null; anchorLine = ''; } modeGame = g; if (!on) { document.body.classList.remove('megulit-place-gone'); if (pageOwn) { pageOwn = false; briefSync(false); } line = null; drawnByGame = ''; if (page) { page = null; pageGone(); } } schedule(); };
  /* 2026-11-21 (owner's recording 08:28, 千恋＊万花): game-fit.js measured the reader on its own place in the gap between two lines and cut the
     next line's translation; while this module anchors lines on the game's place it owns their layout, gaps included */
  b.textPlaceOwns = () => on && anchorMode && (!!anchor || !!bandWindow);
  b.textPlaceAppliedOffset = () => appliedOffset;
  // Replacing the tokens can change the first glyph's indent and ascent before
  // a fresh set of boxes arrives. Pin the new text in the same paint as the swap.
  b.textPlaceFirstPaint = (win, sentence) => {
    const text = readerLine();
    if (text && b.textPlaceUsesDialogueArea() && placeBand(win, sentence, dialogueArea(), text)) return;
    if (on && anchorMode && anchor && !page && win.classList.contains('megulit-anchor-window')
        && window.MeguLitProfile?.get?.('placement.translationGrowsDown', false) === true) pin(win, sentence);
  };
  b.textPlaceStatus = () => ({ on, line: line ? { text: line.text, n: line.rects?.length || 0, fallback: !!line.fallback, approx: line.approx === true } : null, placed: document.body.classList.contains('megulit-placed'), geom: lastGeom.split(';').length });
  let busy = false;
  /* 2026-12-06 Elements over the page that move no line: the Alt+T dialog (its contents were already left out) and the
     layer interaction.js adds for a repaint whenever the window region changes. Each one placed the line again, a forced
     layout inside the task that opened the menu. */
  /* 2026-12-22 (Tokyo Pandora Gate, RPG Maker MV: a two-row line never got its translation): the row breaks a pass takes out and puts
     back (release, rowBreaks, cnRows) are this module's own; read as a layout change they placed the line again every frame, and
     inject.js put off the line's translation request for good (validation/row-break-settles.test.cjs) */
  const UNPLACED = '.megulit-cn-dialog,[data-megulit-repaint],br.megulit-row-br,br.megulit-cn-br';
  new MutationObserver(records => { if (on && (line || drawnByGame || page || bandWindow) && records.some(r => !(r.target.closest?.('.megulit-cn-dialog,#megulit-place-extras,#megulit-page-ahead,.megulit-old-line')) && !r.target.classList?.contains('megulit-old-line') && !(r.type === 'childList' && [...r.addedNodes, ...r.removedNodes].every(n => n.matches?.(UNPLACED))))) { /* page mode: at once, before the next paint, so a line that just stopped being the reader's own never misses a frame */ if (page && !busy) { busy = true; try { apply(); } finally { busy = false; } } else schedule(); } }).observe(document.documentElement, { subtree: true, childList: true, characterData: true });
  const markAll = root => { for (const t of (root.querySelectorAll ? root.querySelectorAll('.sentence-text .char-token:not(.megulit-dash)') : [])) markDash(t); };
  let dashRefreshQueued = false;
  const scheduleDashRefresh = () => {
    if (dashRefreshQueued || !document.querySelector('.sentence-text .char-token.megulit-dash')) return;
    dashRefreshQueued = true;
    requestAnimationFrame(() => { dashRefreshQueued = false; refreshDashColors(); });
  };
  new MutationObserver(records => { for (const r of records) for (const n of r.addedNodes) if (n.nodeType === 1) { if (n.matches?.('.char-token') && n.closest('.sentence-text')) markDash(n); else markAll(n); } }).observe(document.documentElement, { subtree: true, childList: true });
  if (document.body) new MutationObserver(scheduleDashRefresh).observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] });
  markAll(document);
  addEventListener('resize', schedule);
  new MutationObserver(() => { scheduleDashRefresh(); if (on && (anchor || page || line || bandWindow)) schedule(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
  addEventListener('megulit-profile', schedule);
})();
