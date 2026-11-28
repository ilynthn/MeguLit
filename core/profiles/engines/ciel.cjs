// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Engine diff: Ciel (LunaHook's Ciel hook; dialogue from one read-only stream, drawn with GDI TextOutA one character per call). Only keys
   of core/profiles/defaults.cjs that every Ciel game needs and no other engine does; one game's fix goes to its game file. */
module.exports={
 engine:'ciel',
 /* 2026-11-29 (群友, MeguLit 1.4.26: the name plate beside the text box was empty while the text was hidden): the hook text starts with
    the speaker in brackets (the user's log: 77 lines like 【隼人】「もう、大丈夫なのか？」, the reader splits the name off), and the game
    draws the name on its plate through the same TextOutA calls; the GDI hide matched the plate's characters against the whole hooked
    text. Declared here, the GDI hide leaves the bracketed name to the plate. */
 settings:{hide:{nameChannel:'inline',nameBrackets:'【】'}},
};
