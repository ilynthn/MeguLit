// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* RPG Maker's CDP wrappers require explicit draw.roles permission in addition to ownTextOutput.
   A canvas/NW.js detection alone must not install message or Bitmap hooks. */
module.exports={
 engine:'rpgmaker',
 settings:{draw:{roles:false}},
 /* 2026-12-22 a game nobody calibrated (no seed of its own): Window_Message's drawn sentence is the line (core/text-paths-rpgm.cjs,
    which reads only with draw.roles), the choices and, with the player's name-plate switch, the name box are drawn in place; the
    picture is not read for dialogue; no other window (title, menus, a plugin's scenes) is reported.
    The line is the whole message window with a box for every character of every row: its rows are the engine's (page.engineRows), the
    translation keeps off them (page.engineRowsFit) and the readings take the room between them (draw.placedRubyFit), as on the
    KiriKiri layer. Without them a two-row line had the reader's own row pitch and was pushed up out of the window (Tokyo Pandora Gate
    (东京潘多拉之门): 56.78 px rows against the game's 40). The options drawn in place hand their clicks to the game's hidden ones
    (input.choicesToGame), and are drawn at the size the page says (draw.rpgmUiSize) */
 uncalibrated:{/* the engine layer reports the places */placement:{calibrateThenHide:false},source:{textPath:true,ocrDialogue:false},page:{engineRows:true,engineRowsFit:true,lineAhead:true},input:{choicesToGame:true},
  draw:{roles:true,webChoiceHide:true,webNameHide:true,rpgmMessageOnly:true,rpgmUiSize:true,placedRubyFit:true,lookFromPicture:false}},
};
