// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Engine diff: KiriKiri / KiriKiri Z (TVP, krkr). Only keys of core/profiles/defaults.cjs; what every KiriKiri game needs and
   no other engine does. A fix for one KiriKiri game goes to its game file, not here (千恋＊万花 and ファタモルガーナの館 are both
   KiriKiri and broke each other while their fixes lived in the shared code). */
module.exports={
 engine:'kirikiri',
 settings:{source:{scriptSemantics:true},placement:{scriptLayout:true},input:{keepPhysicalWheelOutsideLookup:true}},
};
