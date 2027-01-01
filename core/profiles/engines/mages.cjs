// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* MAGES. The five calibrated games name their exe's addresses in their own seed (draw.engineTable). A game nobody calibrated is found
   by the shape of the engine's dialogue pages (native/megulithook/MagesDrawSig.h): drawDialogue leaves the dialogue undrawn and the
   commit says where each character goes (MagesDraw.h, core/mages-draw.cjs). The speaker and the choices stay the game's and are
   annotated beside. A build the shape does not fit is left alone. */
module.exports={engine:'mages',
 tableReads:true,/* draw.engineTable alone has the dialogue read and hidden: a seed with one is calibrated */
 uncalibrated:{draw:{roles:true,sourceHide:1,engineBody:true,placedRubyFit:true,inkIsText:true},
  hide:{awayWithoutLine:true},
  page:{engineRows:true,reportClear:true,rowContinues:true,newestWaits:true,engineRowsFit:true,pageVerdict:true},
  source:{labelRecheck:true,joinWraps:true}},
 /* only once the engine side found this build's text layout (core/profiles/index.cjs) */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false}}};
