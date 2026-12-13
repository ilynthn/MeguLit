// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// BGI1 installs the Windows conversion hooks alongside its character hook.
// Once the latter has the dialogue, conversions of history entries and font
// names must not take over. Versions with only a conversion hook still need it.
module.exports={
 engine:'bgi',
 settings:{source:{scriptSemantics:true,keepStream:['^BGI$']}},
 // Without glyph boxes, only a page made of distinct, already displayed
 // sentences is evidence. A single line drawn twice is common during play.
 backlogPage(dialogue,side,recent,glued,minLength){
  if(dialogue!=='BGI'||!['BGI','WideCharToMultiByte','MultiByteToWideChar'].includes(side.sourceName))return false;
  const rows=glued(side.text,recent.map(r=>r.key));
  return rows?.filter(s=>s.length>=minLength).length>=2;
 }
};
