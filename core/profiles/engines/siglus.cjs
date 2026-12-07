// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* draw.sourceHide 7 (2026-12-08): the dialogue (1), the speaker's name (2) and the choices (4) are left undrawn at the engine's own
   glyph function (native/megulithook/SiglusDraw.h) while MeguLit hides the game's text, and MeguLit draws them in place
   (core/siglus-draw.cjs). The backlog page (8) is left to the game until the shared backlog channel exists. It only acts in a build
   whose code the draw signature finds (1.1.102.1, 1.1.134.0, 1.1.137.0: docs/engine-siglus-embed.md); any other build logs "off"
   and keeps the write-back alone. The kernel asks for the choices only while it can draw them (HookNative.sourceHideWanted). */
module.exports={engine:'siglus',settings:{source:{scriptSemantics:true},draw:{sourceHide:7}}};
