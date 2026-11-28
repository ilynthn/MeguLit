// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Engine diff: Ciel (LunaHook's Ciel hook; dialogue from one read-only stream, drawn with GDI TextOutA one character per call). Only keys
   of core/profiles/defaults.cjs that every Ciel game needs and no other engine does; one game's fix goes to its game file. */
module.exports={
 engine:'ciel',
 /* the library has no Ciel entry; LunaHook's own static check names the engine (services/original-engines/lunahook-fingerprints.json
    'Ciel': sys/kidoku.dat), so a game folder it matches runs with this file (core/profiles/index.cjs profileFor -> lunaEngine) */
 lunaHook:['Ciel'],
 settings:{
  /* 2026-11-29 (群友, MeguLit 1.4.26, たいせつなきみのために、ぼくにできるいちばんのこと（只要你不再悲伤）: five or six sentences piled up in the
     reader, older ones above the current one). A Ciel text box holds one sentence and clears it at the next click (ADV). The hook stream
     now and then sends the whole scene buffer again (the user's log: 1078 chars = the scene twice), whose tail is the last lines shown;
     core/page-text.cjs takes that as a page game's resend (CHAOS;CHILD) and the reader kept up to six lines on one page. Declared ADV,
     no line joins a page, and no sentence continues the one before. */
  page:{presentation:'adv',textPages:false},
 },
};
