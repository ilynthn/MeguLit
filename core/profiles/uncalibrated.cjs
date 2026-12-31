// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* What every game nobody calibrated runs with, whatever its engine (also an engine MeguLit does not know): the part of the
   `engine-uncalibrated` layer that is not one engine's. An engine file's own `uncalibrated` block goes over it
   (core/profiles/index.cjs profileFor). Only keys of core/profiles/defaults.cjs; a game with a seed, a seed version, a diff from the
   relay or a calibration verified on this PC never gets it and runs as it did.
   The rule these keys serve: the reader shows the sentence the game is drawing on its window right now, inside that window, where the
   game's own text is; when it cannot tell, the game is left as it is. */
module.exports={
 source:{drawnOnly:true,firstSentence:true,bracketRuby:true,boxLineWave:true},
 hide:{webMarkStays:true,webRehide:true,gpuByConvertedText:true,gpuIndexRead:true,gpuDrawBatches:true,gpuHoldLine:true,gpuFollowText:true,gpuRemember:true,gpuPageAdds:true,gpuTargetMap:true,twoDotLine:true,startHold:true},
 /* calibrateThenHide: the first lines stay the game's until its layout was read off them. For engines nothing reports a line's place in; an
    engine whose own layer does says false in its `uncalibrated` block, or its engine side says when it found this build's text
    (profileFor, input.layoutReady) */
 /* rowsAsTyped: whichever engine reports its rows (page.engineRows) while it types them: every character stands on the game's place at the
    game's size from its first frame, however the sentence's text arrives (whole, in pieces, or only once it is typed out) */
 /* coveredByPage: the game's backlog or settings page over the line, whichever engine */
 /* oldLineRuby: a sentence that left before its readings came still gets them on its place on the page (2026-12-25, KiriKiri clicked through fast) */
 /* lineColors: every sentence of a page in its own colour, whichever engine names one */
 /* draw.lookFromPicture is not here: an engine's own file says true once its games were watched on recordings, frame by frame: no line redrawn, none missing,
    no wrong colour, no line left to the game (2026-12-26: Softpal, Siglus, NScripter, NeXAS and others showed the first three, Artemis and Majiro the
    last: words of that line could not be clicked). None says so now: they take the colour their engine names */
 draw:{plainOutline:true},
 page:{rowsAsTyped:true,placesOverFlow:true,coveredByPage:true,oldLineRuby:true,lineColors:true},
 /* lineOnItsPlace: the reader's font is not the game's, so the letters go on the middle of the game's row, not one box's top on the other's (2026-12-31:
    9 px low in a game whose font is not known), and a line of several rows moves up by one row of the translation at most */
 placement:{insideClient:true,translationAboveFirst:true,calibrateThenHide:true,placeFromOneLine:true,lineOnItsPlace:true,webPageBottom:true,unplacedKeepsSize:true},
};
