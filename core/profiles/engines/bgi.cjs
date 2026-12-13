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
 backlogPage(dialogue,side,recent,glued,minLength,threads){
  if(dialogue==='EmbedBGI'){
   // HookBridge sends a longer multiline batch as hookPageText without
   // a role. A regular auxiliary message still needs the observed role.
   const page=side.type==='hookPageText'&&side.role===undefined;
   if(side.sourceName!==dialogue||!page&&side.role!==0||recent.length<3)return false;
   // EmbedBGI lays out its backlog in reading order, with indented
   // narration and bracketed name plates. A voiced entry above the
   // visible tail may be rendered twice (normal and highlighted).
   // The live box can accumulate any number of sentences. History alone
   // draws newest first, then in reading order. The first pass may only
   // be visible in the role-0 thread sample (truncated at 100 characters).
   const keys=recent.map(r=>r.key),matched=new Set(),seenEntries=new Set();
   const entries=side.text.split(/(?=　|【)/u);
   const selected=threads?.find(t=>t.selected&&t.name===dialogue&&t.id.endsWith(':1'));
   const sample=selected&&threads.find(t=>t.name===dialogue&&t.id===selected.id.slice(0,-1)+'0')?.sample;
   const reverse=[];
   for(let i=entries.length-1;i>=0;i--){
    const body=entries[i].replace(/^【[^】\r\n]{1,16}】/u,'');
    const rows=glued(body,keys);
    if(i===entries.length-1&&rows?.at(-1)!==keys.at(-1))return false;
    // At the turn the first copy can end the reverse pass and the second
    // can start the forward pass. Test that boundary before folding a pair.
    const forwardStart=i;
    const pair=entries[i]===entries[i-1]&&body!==entries[i]&&/^「.+」$/su.test(body);
    if(pair)i--;
    // An earlier voiced sentence can be incomplete in the live stream.
    // Ignore only an identical named pair, never count it as a match.
    if(!rows?.length&&!pair)return false;
    if(rows?.length){
     seenEntries.add(rows.join(''));
     for(const row of rows)if(row.length>=minLength)matched.add(row);
    }
    // A live name plate can also be drawn twice. Collapse the pair for
    // comparison, but require a separate newest-first pass in every case.
    reverse.push(entries[i]);
    if(seenEntries.size>=3&&matched.size>=2){
     const pass=reverse.join('');
     return entries.slice(0,forwardStart).join('').startsWith(pass)||
      !!sample?.startsWith(pass)&&!side.text.startsWith(pass);
    }
   }
   return false;
  }
  if(dialogue!=='BGI'||!['BGI','WideCharToMultiByte','MultiByteToWideChar'].includes(side.sourceName))return false;
  const rows=glued(side.text,recent.map(r=>r.key));
  return rows?.filter(s=>s.length>=minLength).length>=2;
 }
};
