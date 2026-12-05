// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Engine diff: Artemis (*.pfs). Only keys of core/profiles/defaults.cjs that every Artemis game on the Artemis2 hook needs.
   2026-11-27 ハミダシクリエイティブ (D3D9, FreeType): the line is rasterised on the CPU, so GDI and GPU glyph hides see nothing; the
   Artemis2 hook (made writable in native/megulithook/Artemis.cpp) is the layout call, one glyph or ruby base per call: every piece
   is blanked while the line is hidden (source.embedGlyphPieces). */
module.exports={
 engine:'artemis',
 settings:{
  source:{scriptSemantics:true,embedGlyphPieces:['^Artemis2$']},
  /* the IET ADV library moves its text window with the speaker's place: each script page carries its window (core/artemis-window.cjs);
     a game whose window cannot be read from its own files gets no layout and keeps the fixed box */
  placement:{scriptLayout:true},
 },
};
