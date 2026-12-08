// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 long translation context: the previous lines a translation request carries, bounded by a line count and a character
   budget. The window starts on a multiple of BLOCK in the line order, so consecutive requests of one stretch of the story share
   the same opening lines: the provider's prefix cache (DeepSeek, OpenAI, Qwen, Claude) then bills them at the cached price.
   2026-12-08 (owner: 「限制 token 每家根本不一样」): the budget counts characters, not tokens. Every provider splits Japanese into
   tokens its own way (and machine translation has none), so a token budget computed here was never what the provider counted; the
   characters of the previous lines are exact for every engine. What a line really costs in tokens is measured from the usage the
   provider reports (core/usage-meter.cjs). */
const fs=require('node:fs'),path=require('node:path');

const LINES={min:1,max:80,default:40,saver:8,old:4};
/* contextChars: the characters (source plus translation) the previous lines may take. It replaces contextTokens, which counted one
   per kana, kanji or full-width character and one per four other characters: for a Japanese line and its Chinese translation that is
   the character count, so a stored contextTokens carries over one to one (core/preferences.cjs). */
const CHARS={min:500,max:16000,default:3000};
const BLOCK=10;
/* the context of a model on this computer until its real window is read: 4096 tokens, less the instructions, the line and the answer
   (llama-server answers within the same window). A window is in the model's tokens: its previous lines get at most as many characters
   as it has tokens, since the local models (Qwen, Sakura) take at most about one token per kana or kanji. */
const LOCAL_TOKENS=1500;

/* characters as the user counts them (a kana, a kanji, a letter: one each) */
function chars(text){let n=0;for(const _ of String(text||''))n++;return n;}
/* An estimate, not a tokenizer: one per kana, kanji or full-width character, one per four other characters. Only for the budgets
   that are still set in tokens (the game profile excerpt, the per-game prompt in a local window), never shown as a provider's count. */
function tokens(text){
 const s=String(text||'');let wide=0;
 for(const ch of s)if(ch.codePointAt(0)>0x2e7f)wide++;
 return wide+Math.ceil((s.length-wide)/4);
}
const blockFor=limit=>limit>=2*BLOCK?BLOCK:Math.max(1,Math.floor(limit/2));
/* what one previous line takes of the budget: its source and its translation */
const lineChars=h=>chars(h.source)+chars(h.translation||'');

const clamp=(value,{min,max,default:fallback})=>{const n=Math.round(Number(value));return Number.isFinite(n)&&value!==null&&value!==''&&value!==undefined?Math.max(min,Math.min(max,n)):fallback;};
/* the character budget of a set of options: contextChars, else a contextTokens kept from before 2026-12-08 (one to one) */
const budgetOf=options=>clamp(options?.contextChars??options?.contextTokens,CHARS);
/* lines: the candidates, oldest first, each {position, source, translation?}; position is the line's place in the order it was
   read or in the script (it only grows); next: the position of the line being translated. Returns the entries to send, oldest first. */
function pick(lines,options={},next=lines.at(-1)?.position+1){
 if(!lines.length)return [];
 const limit=clamp(options.contextLines??LINES.default,LINES),budget=budgetOf(options);
 /* the first position the window may hold: at most `limit` lines back, rounded up to a block boundary. A short limit (the 8-line
    saver) takes half of it as the block, so the window keeps between half and all of its lines rather than dropping to none. */
 const block=blockFor(limit);
 let start=Math.ceil((next-limit)/block)*block;
 let kept=lines.filter(h=>h.position>=start);
 const cost=list=>list.reduce((n,h)=>n+lineChars(h),0);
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

module.exports={LINES,CHARS,BLOCK,LOCAL_TOKENS,blockFor,chars,tokens,lineChars,budgetOf,pick,migrate};
