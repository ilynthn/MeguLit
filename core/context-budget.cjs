// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 long translation context: the previous lines a translation request carries, bounded by a line count and a token
   budget. The window starts on a multiple of BLOCK in the line order, so consecutive requests of one stretch of the story share
   the same opening lines: the provider's prefix cache (DeepSeek, OpenAI, Qwen, Claude) then bills them at the cached price. */
const fs=require('node:fs'),path=require('node:path');

const LINES={min:1,max:80,default:40,saver:8,old:4};
const TOKENS={min:500,max:16000,default:3000};
const BLOCK=10;
/* the context of a model served on this computer until its real window is read: 4096 tokens, less the instructions, the line and
   the answer (llama-server answers within the same window) */
const LOCAL_TOKENS=1500;

/* An estimate, not a tokenizer: one token per kana, kanji or full-width character (the BPE vocabularies of the hosted models give
   0.6 to 1.0, so this is the expensive side), one per four other characters. */
function tokens(text){
 const s=String(text||'');let wide=0;
 for(const ch of s)if(ch.codePointAt(0)>0x2e7f)wide++;
 return wide+Math.ceil((s.length-wide)/4);
}
const blockFor=limit=>limit>=2*BLOCK?BLOCK:Math.max(1,Math.floor(limit/2));
const lineTokens=h=>tokens(h.source)+tokens(h.translation||'')+8;/* +8: the JSON keys and quotes of one entry */

/* lines: the candidates, oldest first, each {position, source, translation?}; position is the line's place in the order it was
   read or in the script (it only grows); next: the position of the line being translated. Returns the entries to send, oldest first. */
const clamp=(value,{min,max,default:fallback})=>{const n=Math.round(Number(value));return Number.isFinite(n)&&value!==null&&value!==''?Math.max(min,Math.min(max,n)):fallback;};
function pick(lines,{contextLines=LINES.default,contextTokens=TOKENS.default}={},next=lines.at(-1)?.position+1){
 if(!lines.length)return [];
 const limit=clamp(contextLines,LINES),budget=clamp(contextTokens,TOKENS);
 /* the first position the window may hold: at most `limit` lines back, rounded up to a block boundary. A short limit (the 8-line
    saver) takes half of it as the block, so the window keeps between half and all of its lines rather than dropping to none. */
 const block=blockFor(limit);
 let start=Math.ceil((next-limit)/block)*block;
 let kept=lines.filter(h=>h.position>=start);
 const cost=list=>list.reduce((n,h)=>n+lineTokens(h),0);
 /* over the budget: whole blocks go first, so the window still opens on a boundary */
 while(kept.length&&cost(kept)>budget&&kept.at(-1).position>=start+block){start+=block;kept=kept.filter(h=>h.position>=start);}
 /* a single block of very long lines: single lines go, oldest first */
 while(kept.length>1&&cost(kept)>budget)kept=kept.slice(1);
 if(kept.length===1&&cost(kept)>budget)return [];
 return kept;
}

/* 2026-11-29 one-time move to the long default: a stored contextLines of exactly the old default (4) was never chosen by the user
   (the settings page saves every field it shows), so it becomes 40 and the reader tells them once. Any other stored value is the
   user's own and stays. Runs once per install: contextMigrated marks it done. A file that cannot be read or written is left as it is. */
function migrate(folder){
 const file=path.join(folder,'preferences.json');
 let value;try{value=JSON.parse(fs.readFileSync(file,'utf8').replace(/^﻿/,''));}catch{return false;}
 if(!value||typeof value!=='object'||Array.isArray(value)||(value.contextMigrated===1&&value.memoryMigrated===1))return false;
 const next={...value};
 if(value.contextMigrated!==1){next.contextMigrated=1;
  /* on the old default: stored as 4, or never stored (the reader then sent its own default 4) */
  if(value.contextLines===LINES.old){next.contextLines=LINES.default;next.contextNotice=true;}
  else if(value.contextLines===undefined)next.contextNotice=true;}
 /* 2026-11-29 the game profile excerpt (core/game-memory.cjs) costs tokens too: a user who chose to save (the saver preset's
    8 lines or fewer, or context translation off) is not made to pay for it unasked; memoryMigrated marks it done */
 if(value.memoryMigrated!==1){next.memoryMigrated=1;
  if(value.memoryTokens===undefined&&(value.contextEnabled===false||(Number.isFinite(next.contextLines)&&next.contextLines<=LINES.saver)))next.memoryTokens=0;}
 const tmp=file+'.'+process.pid+'.ctx.tmp';
 try{fs.writeFileSync(tmp,JSON.stringify(next,null,2));fs.renameSync(tmp,file);}catch{try{fs.rmSync(tmp,{force:true});}catch{}return false;}
 return value.contextMigrated!==1&&next.contextNotice===true;
}

module.exports={LINES,TOKENS,BLOCK,LOCAL_TOKENS,blockFor,tokens,lineTokens,pick,migrate};
