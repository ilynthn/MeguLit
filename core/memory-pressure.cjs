// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31 (#2832): a computer whose memory was used up. The local translation model, AivisSpeech and the voice separation each failed
   to get memory and each was started again for the next line, a few seconds later, for over half an hour: what was left went to them, and
   MeguLit itself ended. The memory is one for all of them, so whoever finds it used up says so here, and what works in the background by
   itself waits before it starts a program. Something the player asks for by hand is tried at once. */
const HOLD_MS=60000;
let last=0;
/* what a Python program says when Windows has no memory left for it. cpuOnly: a program that never uses the graphics card; onnxruntime
   says the same words of a full card, where the CPU can still do the work */
const short=(text,{cpuOnly=false}={})=>/OpenBLAS error: Memory allocation still failed|^(?:[\w.]+\.)?_?(?:Array)?MemoryError\b/m.test(String(text||''))
 ||cpuOnly&&/\bbad allocation\b|Failed to allocate memory for requested buffer/.test(String(text||''));
const note=(now=Date.now())=>{last=now;};
const held=(now=Date.now())=>last>0&&now-last>=0&&now-last<HOLD_MS;
module.exports={HOLD_MS,short,note,held,_reset:()=>{last=0;}};
