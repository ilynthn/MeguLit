// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
module.exports={engine:'tyrano',settings:{source:{scriptSemantics:true},placement:{scriptLayout:true}},
 /* 2026-12-22 a game nobody calibrated (no seed of its own): the page's message layer is the line (core/text-paths-web.cjs), the
    choices and, with the player's name-plate switch, the name are drawn in place; the picture is not read for dialogue. The page
    reports a box for every character of the message: the line keeps the engine's rows (page.engineRows), so a row the game fills to
    the window's side is not redrawn wider than the window, and the readings take the room between the rows (draw.placedRubyFit).
    The options drawn in place hand their clicks to the game's hidden buttons (input.choicesToGame). The page's boxes are where the
    characters stand: the window the script describes (placement.scriptLayout) would only move the sentence off them */
 uncalibrated:{/* the engine layer reports the places */placement:{calibrateThenHide:false,scriptLayout:false},source:{textPath:true,ocrDialogue:false},page:{engineRows:true,engineRowsFit:true,lineAhead:true},input:{choicesToGame:true},
  draw:{webChoiceHide:true,webNameHide:true,placedRubyFit:true,webLook:true,lookFromPicture:false}},
};
