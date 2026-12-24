// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* AliceSoft System4 (docs/engine-alicesoft-draw.md). A game no seed knows gets the engine's own reader for the message
   window: which characters are the message's and where the engine put them come from the game's library calls
   (native/megulithook/AliceDraw.h), found by the library names of that game's own .ain. A game whose .ain does not carry
   those libraries has nothing that says where a line is: it is measured and calibrated like any other (calibrateThenHide).
   Every character comes with its box, so the line keeps the engine's rows (page.engineRows), as on the KiriKiri layer: without
   them only the first character was the game's, and a two-row line in a low box was pushed up out of it (ランス03（兰斯03）: 29 px).
   translationButtonRows: the message window reaches down to the window's edge; with the usual strip kept free there the translation
   of a two-row line found no room below it and ran out of the window to the right.
   choicesToGame: the options stay the game's; what is drawn over them takes no press (戦国ランス（战国兰斯）: a click on an option's text
   did nothing, one on the bare part of its button worked). */
const OBSERVED={input:{choicesToGame:true},placement:{calibrateThenHide:false,translationButtonRows:.2},page:{engineRows:true,engineRowsFit:true,pageVerdict:true},draw:{aliceText:true,placedRubyFit:true,inkIsText:true}};
module.exports={engine:'system4',OBSERVED,
 uncalibrated:input=>!input?.exe||require('../../alice-draw.cjs').controlLines(String(input.exe)).length?OBSERVED:null};
