// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
module.exports={
 engine:'renpy',settings:{source:{scriptSemantics:true},placement:{scriptLayout:true}},
 /* 2026-12-25 (cloud runs of every game of this engine): a line that was left out does not come back while it stands, so none is let through to see how
    the game writes (core/glyph-look.cjs) */
 letsThrough:false,
 /* 2026-12-23 a game nobody calibrated: native/MeguLitRenpy.py follows the sentences on screen (page.reportClear, its #clearline), so
    what it reports is the line and the page; the name and the captions are hidden and drawn in place like it. The history screen
    stays the game's: its rows are packed closer than readings and a translation need, and the reader's line goes away while it is up.
    The Python strings behind the text streams belong to the game's script and are never written back (hide.engineOnly). */
 uncalibrated:{
  source:{engineLines:true,labelRecheck:true,joinWraps:true},
  page:{engineRows:true,reportClear:true,engineRowsFit:true,pageVerdict:true},
  hide:{engineOnly:true,engineAlone:true,awayWithoutLine:true,engineResync:true},
  draw:{renpyNameHide:true,renpyChoiceHide:true,placedRubyFit:true,inkIsText:true},
 },
 /* native/MeguLitRenpy.py say_ready: `ready` comes only with the sentences followed */
 readyAsks:{page:{reportClear:true}},
 /* only once the script said it is in place in this build (core/profiles/index.cjs). Its places are where the game drew the
    characters: the window the script files describe (placement.scriptLayout) would only move the sentence off them */
 uncalibratedReady:{source:{engineLinesFirst:true},placement:{scriptLayout:false},hide:{preflight:false,drawsHidden:true,glyphTrial:false}},
};
