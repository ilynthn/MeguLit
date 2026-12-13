// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Engine diff: Artemis (*.pfs). Only keys of core/profiles/defaults.cjs that every Artemis game on the Artemis2 hook needs.
   2026-11-27 ハミダシクリエイティブ (D3D9, FreeType): the line is rasterised on the CPU, so GDI and GPU glyph hides see nothing; the
   Artemis2 hook (made writable in native/megulithook/Artemis.cpp) is the layout call, one glyph or ruby base per call: every piece
   is blanked while the line is hidden (source.embedGlyphPieces). */
module.exports={
 engine:'artemis',
 dialogueMetrics:dir=>require('../../artemis-dialogue-metrics.cjs')(dir),
 /* 2026-12-08 the name and choice layers as the game's own scripts build them (the entry "auto" of draw.layerRoles); null = not read */
 layerRoles:(dir,allowLua)=>require('../../artemis-layer-roles.cjs')(dir,allowLua),
 backlogRoles:(dir,allowLua)=>require('../../artemis-layer-roles.cjs').backlog(dir,allowLua),
 /* 2026-12-08 the game's canvas, for the name and choice rows the hook places in canvas pixels (core/engine-text-rows.cjs) */
 canvas:dir=>require('../../artemis-canvas.cjs')(dir),
 settings:{
  source:{scriptSemantics:true,scriptReading:true,embedGlyphPieces:['^Artemis2$']},
  /* 2026-12-06 (owner, ピオフィオーレの晩鐘 -Ricordo-（晚钟物语）: 「译文怎么飞上面去了」): the Artemis message box sits at the bottom with the
     characters above it; a translation moved above its Japanese lands on the portraits and the name plate */
  /* the IET ADV library moves its text window with the speaker's place: each script page carries its window (core/artemis-window.cjs);
     a game whose window cannot be read from its own files gets no layout and keeps the fixed box */
  placement:{scriptLayout:true,translationAbove:false},
 },
};
