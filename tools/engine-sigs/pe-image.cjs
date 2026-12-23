// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* a 32-bit program the way Windows loads it: {b, base, lo, hi: the first (code) section}. For the matchers that look at data as well as code */
function imageOf(raw){
 const pe=raw.readUInt32LE(0x3c);if(raw.readUInt16LE(pe+4)!==0x14c)throw Error('not a 32-bit program');
 const n=raw.readUInt16LE(pe+6),sections=pe+24+raw.readUInt16LE(pe+20),b=Buffer.alloc(raw.readUInt32LE(pe+24+56));
 for(let i=0;i<n;i++){const s=sections+i*40,size=Math.min(raw.readUInt32LE(s+8),raw.readUInt32LE(s+16)),at=raw.readUInt32LE(s+20);raw.copy(b,raw.readUInt32LE(s+12),at,at+size);}
 const lo=raw.readUInt32LE(sections+12);return {b,base:raw.readUInt32LE(pe+24+28),lo,hi:lo+raw.readUInt32LE(sections+8)};
}
module.exports={imageOf};
