// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Engine diff: YU-RIS (ysbin / *.ypf). Only keys of core/profiles/defaults.cjs that every YU-RIS game needs and no other engine does;
   one game's fix goes to its seed. */
module.exports={
 engine:'yuris',
 logLayout(draw){
  const t=draw?.engineTable;
  if(t?.engine!=='yuris'||!Number.isInteger(t.logCg)||t.logCg<0||t.logCg>255||!Array.isArray(t.canvas)||t.canvas.length!==2)return false;
  const labels=[t.logOpen,t.logClose,t.logDraw,t.logReady];
  return t.canvas.every((n,i)=>Number.isInteger(n)&&n>=(i?240:320)&&n<=8192)
   &&typeof t.logLayer==='string'&&/^[\w.-]{1,23}$/.test(t.logLayer)
   &&labels.every(s=>typeof s==='string'&&/^[\w.-]{1,47}$/.test(s))&&new Set(labels.map(s=>s.toUpperCase())).size===4;
 },
 settings:{
  source:{scriptSemantics:true},
  /* #1143 (euphoria HD) and E334 (女装山脈): with Ctrl held the script stream hands over every skipped line as one text; an ADV box shows
     at most about 90 characters, so a merged text with no speaker change keeps its last sentences up to that */
  page:{skipMergedTail:90},
  /* 2026-12-08 (女装山脈) the message stream (EmbedYURISMessage, draw.yurisMessage) is hidden at the rasterizer and rebuilt by the
     engine's WORD code; the script's string stays as written: its lines stay hidden while the game skips, so the line it stops on
     never shows the original. The register streams (EmbedYURIS6: サイコロジック crashed when a skip was written back) keep E422 */
  hide:{skipHidden:['^EmbedYURISMessage$']},
 },
};
