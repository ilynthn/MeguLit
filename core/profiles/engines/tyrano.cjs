// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
module.exports={engine:'tyrano',settings:{source:{scriptSemantics:true},placement:{scriptLayout:true}},
 /* 2026-12-22 a game nobody calibrated (no seed of its own): the page's message layer is the line (core/text-paths-web.cjs), the
    choices and, with the player's name-plate switch, the name are drawn in place; the picture is not read for dialogue */
 uncalibrated:{source:{textPath:true,ocrDialogue:false},draw:{webChoiceHide:true,webNameHide:true}},
};
