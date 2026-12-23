// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Per-engine source gates, checked in order at every source boundary (HookNative source/deliverSource/emitSource).
   A gate returns true when a line claims an engine origin it cannot prove. Add a new engine here, not at each call site.
   source() passes the raw message and no origin; deliver/emit pass the line's authority and origin.
   load is the caller's require, so a test that swaps an engine module inside hook-native also swaps its gate. */
const GATES=[
 ['./danganronpa-pc-source.cjs',(e,h,m,origin)=>e.shouldBlock(h,m,origin)],
 ['./unity-il2cpp-source.cjs',(e,h,m,origin)=>e.shouldBlock(h.textPath,m||{origin},h.target)],
 ['./unity-kemco-source.cjs',(e,h,m)=>e.shouldBlock(h.textPath,m,h.target)],
 ['./rpgm-source.cjs',(e,h,m,origin)=>e.shouldBlock(h,origin)],
 ['./engine-lines.cjs',(e,h,m,origin)=>e.shouldBlock(h,m,origin)],
 ['./artemis-session.cjs',(e,h,m,origin)=>e.shouldBlock(h.textPath,m,h.target,origin,h.wanted!==false)],
];
function blocks(h,m,origin,load=require){
 if(m?.bridgeSerial!==undefined&&m.bridgeSerial!==h.serial)return true;
 return m?.streamSelection?.withdrawn===true||h.textPath?.formActive===true||GATES.some(([name,gate])=>gate(load(name),h,m,origin));}
module.exports={GATES,blocks};
