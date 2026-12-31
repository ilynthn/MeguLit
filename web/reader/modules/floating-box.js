// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-31 (maintainer): 悬浮框 (cover-frame.js) is not offered for now. This is the one switch: with shown false nobody sees a way in
   (the Alt+T card, the question at launch) and nothing enters it; a game it was picked for is shown in place, like every other.
   The saved choice (coverFrame in the reader settings and in a work's own) stays as it was and counts again with shown true.
   Whoever asks whether the box is on asks on(), never the setting itself. Used by the service, the native side of core and the page. */
(function(root){
 const api={shown:false,on:preferences=>api.shown&&preferences?.coverFrame===true};
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.MeguLitFloatingBox=api;
})(globalThis);
