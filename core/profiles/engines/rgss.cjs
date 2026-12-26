// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Ruby RGSS1-3 is separate from the NW.js MV/MZ path. The bounded RGSS2 observer requires a per-game grant. */
module.exports={engine:'rgss',settings:{draw:{roles:false}},
 /* 2026-12-25 (cloud runs of every game of this engine): a line that was left out does not come back while it stands, so none is let through to see how
    the game writes (core/glyph-look.cjs) */
 letsThrough:false,
 /* 2026-12-23 a game nobody calibrated: a script in the game's own Ruby follows the message window (draw.rgssLines, native/megulithook/
    RgssLines.h), so what that window holds is the line and the page. The strings behind the text streams belong to the game's scripts
    and are never written back (hide.engineOnly) */
 uncalibrated:{
  /* what the streams carry before the script is in place is the title's menu and the fonts' names (core/engine-lines.cjs waits) */
  source:{engineLines:true,engineLinesFirst:true,labelRecheck:true,joinWraps:true},
  page:{engineRows:true,reportClear:true,engineRowsFit:true,pageVerdict:true},
  hide:{engineOnly:true,engineAlone:true,awayWithoutLine:true,engineResync:true},
  draw:{rgssLines:true,placedRubyFit:true,inkIsText:true},
 },
 /* only once the script said it is in place in this game (core/profiles/index.cjs) */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false}}};
