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
 /* 2026-12-23 the hook says every text layer when asked to probe (native/megulithook/ArtemisTags.h) */
 probesLayers:true,
 settings:{
  source:{scriptSemantics:true,embedGlyphPieces:['^Artemis2$']},
  /* 2026-12-06 (owner, ピオフィオーレの晩鐘 -Ricordo-（晚钟物语）: 「译文怎么飞上面去了」): the Artemis message box sits at the bottom with the
     characters above it; a translation moved above its Japanese lands on the portraits and the name plate */
  /* the IET ADV library moves its text window with the speaker's place: each script page carries its window (core/artemis-window.cjs);
     a game whose window cannot be read from its own files gets no layout and keeps the fixed box */
  placement:{scriptLayout:true,translationAbove:false},
 },
 /* 2026-12-23 a game without a seed. The dialogue is hidden by the write-back of its layout call as for every Artemis game; what a
    seed used to add comes from the game itself: the name and choice layers from its scripts (none when they are built
    another way: the game keeps drawing them), the place and size of the dialogue from the layer that holds the line.
    That layer is then hidden as a layer (draw.artemisLayerHide) and the line on screen comes back with the hide switched off. An
    executable whose tag table is not found and the read-only builds (Artemis1, Artemis4A / 4W) report no layer: nothing is taken
    over there and the line stays in the default box (docs/engine-artemis-embed.md).
    The size a script gives a font is not the size of its characters on the screen (a font of size 40 is drawn 26 pixels high), and
    how wide the window is no tag says: the first lines are left to the game, and size, rows and place are read off its own picture
    (placement.calibrateThenHide). The brackets around a line, and a line without kana, are texts of their own on every writable
    build: all of the dialogue layer goes blank, not only what reads like a sentence. Each layer is a stream there, so a name on a
    layer of its own is not touched.
    2026-12-24 the hook also reads the characters the engine laid out and where each stands (draw.artemisLines): once it said a line,
    that is the line, and the game's picture is not needed any more (core/unity-lines.cjs). Reading the picture stays for a build
    whose layers cannot be read */
 uncalibrated:{
  source:{engineLines:true,joinWraps:true,labelRecheck:true,embedGlyphPieces:['^(?:Artemis2|EmbedArtemis|Artemis64x)$']},
  placement:{engineBody:true,calibrateThenHide:true},
  page:{engineRows:true,reportClear:true,engineRowsFit:true,pageVerdict:true},
  draw:{layerRoles:['auto-name','auto-choice'],lookFromPicture:true,artemisLayerHide:true,artemisLines:true,placedRubyFit:true,inkIsText:true},
 },
 /* only once the hook said a line with its places (core/unity-lines.cjs): from then on it says when a line leaves as well. An older
    game's wait marker stands behind the last character, never twice in one place, and its absence took the reader off a line in full
    view (hide.engineAlone, core/immersion.cjs) */
 /* the line's characters say where it stands: the window the game's scripts describe (placement.scriptLayout) would only move the
    sentence off them, into a box at the reader's own size (live: 49 px for a line the game draws at 33) */
 uncalibratedReady:{placement:{scriptLayout:false},hide:{engineAlone:true,awayWithoutLine:true,engineResync:true}},
};
