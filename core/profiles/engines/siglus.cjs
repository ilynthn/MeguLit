// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* draw.sourceHide (2026-12-08, docs/engine-siglus-embed.md) is not turned on for a game a seed knows: until it has passed a full live check in
   MeguLit, a game's version diff turns it on (7: the dialogue, the speaker's name and the choices are left undrawn at the engine's
   own glyph function, native/megulithook/SiglusDraw.h, and MeguLit draws them in place, core/siglus-draw.cjs). With the key off
   such a game behaves as before. */
module.exports={engine:'siglus',bodyStream:'EmbedSiglus',settings:{source:{scriptSemantics:true}},
 /* 2026-12-23 a game nobody calibrated (no seed of its own): the glyph function is found by its structure in each build (a build where
    it is not found gets no hook). It leaves the dialogue, the options and, with the player's name-plate switch, the name undrawn, and
    says where its layout put them: the lines of a page stand on the engine's own rows until the engine clears it */
 uncalibrated:{draw:{sourceHide:7,engineBody:true,placedRubyFit:true,inkIsText:true},
  hide:{awayWithoutLine:true},
  page:{engineRows:true,reportClear:true,rowContinues:true,breakRunsOn:true,newestWaits:true,engineRowsFit:true,pageVerdict:true},source:{labelRecheck:true,joinWraps:true}},
 /* only once the engine side found this build's text layout (core/profiles/index.cjs) */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false}}};
