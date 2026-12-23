// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* AliceSoft System 3.x (SYSTEM35.EXE, System39.exe; docs/engine-alicesoft-draw.md). The game draws every character with one
   GDI call into its own screen bitmap; a game no seed knows gets the observer of those calls (native/megulithook/
   AliceDraw.h, namespace Gdi): each character with its place on the game's screen, hidden while MeguLit hides the text.
   The line keeps the engine's rows, as on the System4 layer. */
module.exports={engine:'system3',uncalibrated:{page:{engineRows:true,engineRowsFit:true,pageVerdict:true},draw:{aliceText:true,placedRubyFit:true}}};
