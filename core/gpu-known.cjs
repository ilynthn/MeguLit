// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* hide.gpuHoldKnown, 2027-01-01 (うたわれるもの 散りゆく者への子守唄（传颂之物 致逝者的摇篮曲）, Fate/stay night REMASTERED, started again after
   their text had been found in an earlier start): the graphics layer was told where the text stands (core/engine-learned.cjs), and the hide still
   stayed off until the layout had been read off the picture once more: the first sentence stood there as the game's own, or nobody drew it for
   1.2 s. A game whose place is known starts with the hide on.
   The layer checks the place against what the game draws and says `none` where it does not hold; a layer that says nothing at all about three lines
   in a row does not reach this game's text. Either way the game shows its lines again and is calibrated as on the first start. */
const Profiles=require('./profiles/index.cjs'),Learned=require('./engine-learned.cjs');
const ANSWER_MS=1500,SILENT=3;
const run=h=>Learned.storage(h)?.run||'';
function known(h){
 if(Profiles.get(h.profile,'hide.gpuHoldKnown',false)!==true||h.profile?.placement?.calibrateThenHide!==true)return false;
 const now=run(h);return !!now&&h.gpuRefused!==now&&!!Learned.kept(h,'gpu');}
const state=h=>{const now=run(h);if(h.gpuAnswer?.run!==now){clearTimeout(h.gpuAnswer?.timer);h.gpuAnswer={run:now,heard:false,silent:0,timer:null};}return h.gpuAnswer;};
/* the layer left characters out, or said where the line's stand */
function heard(h){if(!h.gpuAnswer&&!known(h))return;const s=state(h);s.heard=true;s.silent=0;clearTimeout(s.timer);}
/* the game draws this line, and the ones after it until its text was found again */
function refuse(h,why){
 if(!known(h))return;clearTimeout(state(h).timer);h.gpuRefused=run(h);h.trace?.('graphics layer: the place known from an earlier start is not used: '+why);
 h.lineHidden=false;h.layoutHold(true);h.reapplyConfig();}
/* a line came with the hide on */
function line(h){
 if(!known(h))return;const s=state(h);clearTimeout(s.timer);if(s.heard||h.lineHidden!==true)return;
 s.timer=setTimeout(()=>{if(s!==h.gpuAnswer||s.heard||!known(h)||h.lineHidden!==true)return;
  if(++s.silent>=SILENT)refuse(h,'nothing was heard of '+SILENT+' lines');else{h.lineHidden=false;h.layoutHold(true);}},ANSWER_MS);s.timer.unref?.();}
module.exports={known,heard,refuse,line,ANSWER_MS,SILENT};
