// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Newer hooks also use the name BGI. Only the affected game's Seed opts in.
module.exports={
 engine:'bgi',
 settings:{source:{scriptSemantics:true}},
 // A growing quote can span several voice cues. Preserve authored breaks inside
 // each translation, but don't add a page break between fragments of one line.
 patchSeparator(text,source){
  if(source?.bgiQuoteSpans!==true)return;
  const {open}=require('../../translation-format.cjs').dialogueEdges(text.trim());
  if(open==='「'||open==='『')return '';
 },
 // Without glyph boxes, only a page made of distinct, already displayed
 // sentences is evidence. A single line drawn twice is common during play.
 backlogPage(dialogue,side,recent,glued,minLength){
  if(dialogue!=='BGI'||!['BGI','WideCharToMultiByte','MultiByteToWideChar'].includes(side.sourceName))return false;
  const rows=glued(side.text,recent.map(r=>r.key));
  return rows?.filter(s=>s.length>=minLength).length>=2;
 }
};
