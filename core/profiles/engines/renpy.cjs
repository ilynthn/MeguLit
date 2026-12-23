// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
module.exports={
 engine:'renpy',settings:{source:{scriptSemantics:true},placement:{scriptLayout:true}},
 /* 2026-12-23 a game nobody calibrated: native/MeguLitRenpy.py follows the sentences on screen (page.reportClear, its #clearline), so
    what it reports is the line and the page; the name, the captions and the history screen are hidden and drawn in place like it.
    The Python strings behind the text streams belong to the game's script and are never written back (hide.engineOnly). */
 uncalibrated:{
  source:{engineLines:true,labelRecheck:true,joinWraps:true},
  page:{engineRows:true,reportClear:true,engineRowsFit:true,pageVerdict:true},
  hide:{engineOnly:true,engineAlone:true,awayWithoutLine:true,engineResync:true},
  draw:{renpyNameHide:true,renpyChoiceHide:true,renpyBacklog:true,placedRubyFit:true,inkIsText:true},
 },
 /* only once the script said it is in place in this build (core/profiles/index.cjs) */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false}},
};
