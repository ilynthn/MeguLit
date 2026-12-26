// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// E475: which Japanese font the reader uses for a game, from what the engine reports it draws with (hookFont).
// face: the font the game's text layer uses (KiriKiri: the KAG lineLayer's font.face). prerendered: a pre-rendered glyph
// file mapped over it ([mappfont storage=mincho2.tft]); its glyphs win over the face, so when its name says another
// family (mincho / gothic) than the face, the reader takes that family instead of the face.
// fonts: the game's own bundled fonts (core/game-fonts.cjs scan); one of the same family is used before the system face.
function flat(v){return String(v||'').replace(/[\s　]/g,'').normalize('NFKC').toLowerCase();}
function familyClass(name){const n=flat(name);if(!n)return '';
 if(/mincho|明朝|minchou|serif|ming|song|宋|ｍｉｎ/.test(n)||/(^|[^a-z])min(\d|[^a-z]|$)/.test(n))return 'mincho';
 if(/gothic|ゴシック|goth|sans|meiryo|メイリオ|hei|黑|丸ゴ|round/.test(n))return 'gothic';
 return '';}
/* given: the face this PC puts in place of `face`, which it does not have ('' = it has it; native/GlyphLook.cs FontGiven). The game's own
   letters come out in that one, so the reader's do too: MS Mincho, asked for on a PC without it, is drawn in MS Gothic by the game, and the
   reader stood beside it in a thin serif (2026-12-25, three games of a cloud run). A face that says neither has its Japanese from a gothic. */
/* E503 family: an engine that ships only a glyph atlas (MAGES FONT.PNG) names no face, only mincho / gothic from its strokes */
/* drawn: the family of the letters on the game's picture (core/glyph-look.cjs). A game that brings a font this PC does not have, and loads it for
   itself alone, writes in that one whatever Windows puts in its place elsewhere. The reader's own serif face has every weight, the system's may be
   missing too (2026-12-25, S60: a bold serif stood beside a thin one) */
function pick({face,prerendered,fonts,family,given,drawn}={}){
 face=String(face||'').trim().slice(0,64);if(!face&&drawn==='mincho')return {key:'notoSerifJP',face:'mincho',reason:'the game writes thin level strokes'};if(!face&&(family==='mincho'||family==='gothic'))return {key:family==='mincho'?'originalMincho':'originalGothic',face:family,reason:'atlas '+family};if(!face||/["\<>;{}]/.test(face))return null;
 const want=familyClass(String(prerendered||'').replace(/\.[a-z0-9]+$/i,'')),have=familyClass(face);
 if(want&&have&&want!==have)return {key:want==='mincho'?'originalMincho':'originalGothic',face,reason:'prerendered '+prerendered};
 const hit=(fonts||[]).find(f=>f&&f.lang!=='zh'&&[f.family,...(Array.isArray(f.names)?f.names:[])].some(n=>flat(n)===flat(face)));
 if(!hit&&given&&drawn==='mincho'&&familyClass(given)!=='mincho')return {key:'notoSerifJP',face,reason:'the game writes thin level strokes, this PC gives '+given};
 if(!hit&&given&&!/["\\<>;{}]/.test(given))return {key:'engine:'+(familyClass(given)?given:'ＭＳ ゴシック'),face,reason:'this PC gives '+given};
 return {key:hit?'game:'+hit.id:'engine:'+face,face,reason:hit?'bundled':'face'};}
/* Which report wins for a game: an engine's own report (KiriKiri lineLayer) over the font probe (GDI/GDI+/DirectWrite draw
   counts); among probe reports the newest leader. */
/* Windows UI faces: a launcher, title-bar or message box drawn before any dialogue (live: ファタモルガーナの館 / WA2 start-up\r
   reported Segoe UI); never the dialogue font. */
const UI_FACE=/^(segoe ui.*|tahoma|ms shell dlg.*|system|ms sans serif|marlett|microsoft sans serif|yu gothic ui|meiryo ui|ms ui gothic|arial|verdana)$/i;
function uiFace(face){return UI_FACE.test(String(face||'').trim());}
/* E503 a scan of the game's files (Unity / MAGES / Ren'Py) sits between the probe and an engine's live report */
/* listed: the engine picks the face from a list in the game's config, and the player may pick another one: the probe corrects it */
function rank(message){return message&&(message.probe||message.listed)?1:message&&message.scanned?1.5:2;}
/* E550 (ファタモルガーナの館, a MeguLitKrkr DLL built before E475): KiriKiri reported a layer whose font was never set, i.e. the
   engine's own Font defaults (ＭＳ Ｐゴシック, height 12). That says nothing about the dialogue font, yet as an engine report it
   outranked every other source and the reader drew MS Gothic. Such a report is ignored; any other face or size still counts. */
function engineDefault(m){return !!m&&!m.probe&&!m.scanned&&String(m.engine||'').toLowerCase()==='krkr'&&!m.prerendered&&Number(m.size)===12&&flat(m.face)===flat('ＭＳ Ｐゴシック');}
/* the face Windows gives in place of a missing one is taken over for a game nobody calibrated; a web page picks its own */
function substitute(profile){const {get}=require('./profiles/index.cjs');return get(profile,'draw.fontRemember',false)===true&&get(profile,'draw.webChoiceHide',false)!==true;}
module.exports={pick,substitute,familyClass,rank,uiFace,engineDefault};
