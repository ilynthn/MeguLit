// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-17 the endings read in MeguLit, for services/progress-story.cjs: the script's ending list (services/save-progress.cjs
   endingTables) against the lines MeguLit has shown for this executable (services/read-progress.cjs seenSet). An ending counts as read
   when one of its closing lines was shown. It never reads a save; with no lines recorded there is no answer (null), never 0. */
function read(root,game){
 const exe=String(game?.executable||'');if(!exe)return null;
 const tables=require('./save-progress.cjs').endingTables(exe,{root});if(!tables.length)return null;
 const seen=require('./read-progress.cjs').seenSet(root,exe);if(!seen)return null;
 return {total:tables.length,entries:tables.map(e=>({id:e.id,label:{ja:e.name},done:e.closing.some(h=>seen.has(h))}))};
}
module.exports={read};
