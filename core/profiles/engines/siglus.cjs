// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* draw.sourceHide (2026-12-08, docs/engine-siglus-embed.md) is not turned on here: until it has passed a full live check in
   MeguLit, a game's version diff turns it on (7: the dialogue, the speaker's name and the choices are left undrawn at the engine's
   own glyph function, native/megulithook/SiglusDraw.h, and MeguLit draws them in place, core/siglus-draw.cjs). With the key off
   every Siglus game behaves as before. */
module.exports={engine:'siglus', /* this engine's own layer reports where a line's characters are */ uncalibrated:{placement:{calibrateThenHide:false}},settings:{source:{scriptSemantics:true}}};
