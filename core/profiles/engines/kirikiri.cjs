// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Engine diff: KiriKiri / KiriKiri Z (TVP, krkr). Only keys of core/profiles/defaults.cjs; what every KiriKiri game needs and
   no other engine does. A fix for one KiriKiri game goes to its game file, not here (千恋＊万花 and ファタモルガーナの館 are both
   KiriKiri and broke each other while their fixes lived in the shared code). */
module.exports={
 engine:'kirikiri',
 /* 2026-12-19 a release may ship one .xp3 set per language beside one launcher per language (core/language-file-sets.cjs) */
 languageFiles:['xp3'],
 settings:{source:{scriptSemantics:true},input:{keepPhysicalWheelOutsideLookup:true}},
};
