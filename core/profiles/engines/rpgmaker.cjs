// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* RPG Maker's CDP wrappers require explicit draw.roles permission in addition to ownTextOutput.
   A canvas/NW.js detection alone must not install message or Bitmap hooks. */
module.exports={
 engine:'rpgmaker',
 settings:{draw:{roles:false}},
 /* 2026-12-22 a game nobody calibrated (no seed of its own): Window_Message's drawn sentence is the line (core/text-paths-rpgm.cjs,
    which reads only with draw.roles), the choices and, with the player's name-plate switch, the name box are drawn in place; the
    picture is not read for dialogue; no other window (title, menus, a plugin's scenes) is reported */
 uncalibrated:{source:{textPath:true,ocrDialogue:false},draw:{roles:true,webChoiceHide:true,webNameHide:true,rpgmMessageOnly:true}},
};
