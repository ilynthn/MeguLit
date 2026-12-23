// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* CatSystem2, a game nobody calibrated (draw.cs2Plane; native/megulithook/CS2Plane.h): the line is read, and handed over blank, where
   the message window's text plane is given it. This is what the control file asks the hook for and what happens when a build does not
   work that way. The engine draws nothing of a hidden line; the window's own data says where it stands and how large it is
   (services/original-engines/catsystem2-window.cjs), and the reader sets it there. */
const Profiles=require('./profiles/index.cjs');
const OFF='ToMe_DRAWRUN engine=cs2 plane=off';
const isOff=h=>!!h.cs2PlaneOff&&h.cs2PlaneOff===h.identity;
/* The hook hides the line ahead of any answer. With another stream picked by hand the reader never gets it, so the plane is left alone */
function drawn(h,p){
 if(p?.draw?.cs2Plane!==true)return p;
 const picked=h.manualThread&&(h.state?.hookThreads||[]).find(t=>t.id===h.manualThread);
 return isOff(h)||picked&&picked.name!=='EmbedCS2Plane'?Profiles.apply(p,{draw:{cs2Plane:false}},'cs2-plane-off'):p;
}
/* no text plane of a known shape, or the script's lines reach none: the run's profile is made without the uncalibrated layer, and the
   script stream is the dialogue, as before it */
function receive(h,raw){
 if(raw!==OFF||h.profile?.draw?.cs2Plane!==true||!h.identity||isOff(h))return;
 h.cs2PlaneOff=h.identity;
 h.trace?.('cs2 plane off: this build does not show its lines where they are read');
 h.runFact?.(h.identity,'advice',false);
}
module.exports={drawn,receive,isOff,OFF};
