// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* source.glyphLetters: an engine whose font holds several marks in one cell (「!!?」) writes that cell as one letter Japanese text never uses.
   The hook's sentence and the boxes of the layer that drew it get the marks the player sees, each on its own share of the cell, so the two
   still name the same sentence. What the native side is told stays as the game has it. */
const mapOf=profile=>profile?.source?.glyphLetters||null;
const expand=(text,map)=>map?[...String(text)].map(c=>map[c]||c).join(''):text;
function source(m,profile){const map=mapOf(profile);if(!map||typeof m?.text!=='string')return m;const text=expand(m.text,map);return text===m.text?m:{...m,text};}
function record(said,profile){const map=mapOf(profile);if(!map||!said?.text)return said;
 const chars=[...said.text];if(!chars.some(c=>map[c]))return said;
 /* a box for every character, or for every one that is not blank */
 const boxes=said.rects||[],all=boxes.length===chars.length,rects=[];let at=0;
 for(const c of chars){if(!all&&!c.trim())continue;const r=boxes[at++];if(!r)break;const n=[...(map[c]||c)].length;for(let i=0;i<n;i++)rects.push(n===1?r:[r[0]+r[2]*i/n,r[1],r[2]/n,r[3]]);}
 return {...said,text:expand(said.text,map),rects};}
module.exports={expand,source,record};
