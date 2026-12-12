// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* draw.sourceHide / draw.sourceHideProbe (2026-12-08, docs/engine-reallive-embed.md) are not turned on here: until they have passed a full
   live check in MeguLit, a game's version diff turns them on (sourceHide 3: the dialogue and the speaker's name are left undrawn at the
   engine's one character routine, native/megulithook/RealliveDraw.h; sourceHideProbe true: the mask is also sent while the hide probe runs,
   since RealLive's text stream cannot write back). With the keys off every RealLive game behaves as before. */
/* Only a measured version can tell the shared history / restore callers apart.
   textBox: surface origin, extent, pitch, first baseline offset, row step.
   nameBox: origin, minimum width, height, pitch and maximum verified width.
   Both colour references and callers are relative to the game image. */
const ints=(a,n,limit=8192)=>Array.isArray(a)&&a.length===n&&a.every(x=>Number.isInteger(x)&&x>=0&&x<=limit);
function logLayout(draw){
 const t=draw?.engineTable;
 if(t?.engine!=='reallive'||!ints(t.canvas,2)||!ints(t.textBox,7)||!ints(t.nameBox,6)||
    !ints(t.ink,3,0x7fffffff)||!ints(t.sites,3,0x7fffffff))return false;
 const [w,h]=t.canvas,[x,y,bw,bh,p,first,step]=t.textBox,[a,b,min,nh,q,max]=t.nameBox;
 return w>=320&&h>=240&&x+bw<=w&&y+bh<=h&&p>=8&&p<=128&&bw>=p&&first+p<=bh&&step>=p&&step<=bh&&
  a+max<=w&&b+nh<=h&&q>=8&&q<=128&&min>=q&&max>=min&&(max-min)%q===0&&nh>=q&&
  t.ink[0]>0&&t.ink[0]<t.ink[1]&&t.ink[1]+4===t.ink[2]&&t.sites.every(n=>n>0)&&new Set(t.sites).size===3;
}
module.exports = {engine:'reallive',logLayout,settings:{source:{scriptSemantics:true}}};
