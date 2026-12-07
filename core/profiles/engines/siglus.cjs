// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* draw.sourceHide 3 (2026-12-08): the dialogue (1) and the speaker's name (2) are left undrawn at the engine's own glyph function
   (native/megulithook/SiglusDraw.h) while MeguLit hides the game's text. It only acts in a build whose code the draw signature
   finds (1.1.102.1, 1.1.134.0, 1.1.137.0: docs/engine-siglus-embed.md); any other build logs "off" and keeps the write-back alone.
   Choices (4) and the backlog page (8) stay the game's until the reader draws them in place. */
module.exports={engine:'siglus',settings:{source:{scriptSemantics:true},draw:{sourceHide:3}}};
