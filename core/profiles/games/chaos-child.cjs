// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Game diff: CHAOS;CHILD (カオスチャイルド, MAGES.). Its text box is a page: each click adds a line under the ones before until the page
   is turned (verified live 2026-11-20, dcc4bf37: the stream sends the page again when it turns it). Declared here, so the reader keeps
   the page's lines from the first one; before, the kernel guessed a page only after the stream's first resend. Not on the MAGES engine
   file: STEINS;GATE and ROBOTICS;NOTES, also MAGES., show one message per click. */
module.exports={
 engine:'mages',
 title:'CHAOS;CHILD',
 match:{
  titles:['CHAOS;CHILD','CHAOS CHILD','カオスチャイルド','混沌之子'],
  notTitles:['らぶchu☆chu','Love Chu Chu'],
 },
 settings:{page:{textPages:true}},
};
