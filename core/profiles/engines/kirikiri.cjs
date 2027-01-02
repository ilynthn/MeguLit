// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Engine diff: KiriKiri / KiriKiri Z (TVP, krkr). Only keys of core/profiles/defaults.cjs; what every KiriKiri game needs and
   no other engine does. A fix for one KiriKiri game goes to its game file, not here (千恋＊万花 and ファタモルガーナの館 are both
   KiriKiri and broke each other while their fixes lived in the shared code). */
module.exports={
 engine:'kirikiri',
 /* 2026-12-19 a release may ship one .xp3 set per language beside one launcher per language (core/language-file-sets.cjs) */
 languageFiles:['xp3'],
 settings:{source:{scriptSemantics:true},input:{keepPhysicalWheelOutsideLookup:true},draw:{krkrNameEdge:true},hide:{engineRetrial:true}},
 /* 2026-12-25 (cloud runs of every game of this engine): a line that was left out does not come back while it stands, so none is let through to see how
    the game writes (core/glyph-look.cjs) */
 letsThrough:false,
 /* 2026-12-22 a game nobody calibrated (no seed of its own): the message layer reports every sentence with its boxes, so what it drew
    is the line, and the lines still on screen are drawn together, each on its own rows */
 uncalibrated:{/* the engine layer reports the places */placement:{calibrateThenHide:false},page:{engineRows:true,reportClear:true,rowContinues:true,lineWithoutWait:true,engineRowsFit:true,pageVerdict:true,scriptWindow:true},
  source:{drawnPieces:true,labelRecheck:true,joinWraps:true},
  /* 2027-01-02 options that are buttons of a plugin: named by the script, looked for on the picture (core/krkr-choice-page.cjs) */
  choice:{afterClear:true},
  /* 2026-12-25 (KAG3, cloud run): the first line of every start was shown by the game itself for 2 s, to be looked at before the hide. The message layer
     draws it invisible and says where it stands, from the first line on; one that never says so gives way after three lines (core/hook-native.cjs placesMissing) */
  hide:{preflight:false,giveBack:true,engineAlone:true,awayWithoutLine:true,engineResync:true,engineOpenLine:true},
  draw:{backlogSignal:true,engineWeight:true,placedRubyFit:true,krkrAnyPackage:true,krkrStdcall:true,krkrStrings:true,krkrNameLayers:true,ownFill:true}},
};
