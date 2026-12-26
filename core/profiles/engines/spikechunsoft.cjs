// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Engine diff: Spike Chunsoft (Steam ダンガンロンパ 1・2 AGAR .wad, V3 CPK; services/original-engines/spike-wad.cjs, drv3.cjs).
   Only keys of core/profiles/defaults.cjs that every game of this engine needs; one game's fix goes to its game file. */
module.exports={
 engine:'spikechunsoft', /* this engine's own layer reports where a line's characters are */ uncalibrated:{placement:{calibrateThenHide:false}},
 /* 2026-12-14 (QQ 群友, ダンガンロンパ 希望の学園と絶望の高校生 Steam: the reader drew 「<CLT 4>そんな学園への入学資格は２つ…」 with
    「<CLT>」 on a row of its own, and the translation and history got the tags too): the generic hook that carries this engine's
    dialogue (WideCharToMultiByte) hands over the script string with its display codes. The codes are the ones the script parser
    reads (services/original-engines/spike-rows.cjs caption): <CLT n> / <CLT=key> / <CLT> colour, <PAD=…> pad icon, <R…>, and the
    %HLP_SELECT% / %CTRL_EXIT_RETURN% button-icon placeholders of the help pages. Line breaks stay. */
 settings:{source:{stripCodes:require('../../../services/original-engines/spike-caption.cjs').stripCodes}},
};
