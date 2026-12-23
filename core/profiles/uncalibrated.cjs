// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* What every game nobody calibrated runs with, whatever its engine (also an engine MeguLit does not know): the part of the
   `engine-uncalibrated` layer that is not one engine's. An engine file's own `uncalibrated` block goes over it
   (core/profiles/index.cjs profileFor). Only keys of core/profiles/defaults.cjs; a game with a seed, a seed version, a diff from the
   relay or a calibration verified on this PC never gets it and runs as it did.
   The rule these keys serve: the reader shows the sentence the game is drawing on its window right now, inside that window, where the
   game's own text is; when it cannot tell, the game is left as it is. */
module.exports={
 source:{drawnOnly:true,firstSentence:true},
 hide:{webMarkStays:true,webRehide:true},
 placement:{insideClient:true,webPageBottom:true},
};
