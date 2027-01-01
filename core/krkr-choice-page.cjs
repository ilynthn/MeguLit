// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02 (S01 of the cloud runs: 「選択肢ボタン」) a KiriKiri game whose options are buttons of a plugin (SelectPlugin, ButtonLinkPlugin ...), each
   on a layer of its own. The message layer is cleared and the script waits; of the options only the last letter of each button, three times over,
   reached a text stream. The script has their words, and that the choice comes right after the line that was cleared
   (core/script-line-sync.cjs choiceAfterLine): it is up once no line follows.
   Options typed into the message layer ([link]) are reported by the engine with their places: those are not looked for. choice.afterClear */
const WAIT=300;
const Profiles=require('./profiles/index.cjs');
const wanted=h=>h.profile?.engine==='kirikiri'&&Profiles.get(h.profile,'choice.afterClear',false)===true;
function forget(h,why){
 const p=h.krkrChoicePage;if(!p)return;h.krkrChoicePage=null;clearTimeout(p.timer);
 if(p.asked&&h.state?.hookChoices?.geometryPending)h.clearChoices(why);
}
function look(h,p){
 p.timer=setTimeout(()=>{
  if(h.krkrChoicePage!==p)return;
  if(h.skipBurst?.held||h.skipKey){look(h,p);return;}/* the script stands at the line that is still held back */
  if(h.state?.hookChoices)return;
  const group=h.scriptSync?.choiceAfterLine();if(!group)return;
  const options=group.options.map(o=>o.text);p.asked=true;
  h.trace?.('choice after the cleared line '+JSON.stringify(options));h.requestChoices(0,false,null,{options,display:options,group});
 },WAIT);p.timer.unref?.();
}
/* every record of the message layer (HookNative.charRects) */
function receive(h,rec,ui){
 if(rec.engine!=='krkr'||!wanted(h))return;
 if(ui){if(rec.role==='choice'&&rec.text)forget(h,'the engine reports the options');return;}
 if(rec.text){forget(h,'a line is on the page');return;}
 forget(h,'the page was cleared again');look(h,h.krkrChoicePage={timer:null,asked:false});
}
/* its options are being looked for: the picture is wanted although the dialogue box is away (core/gal-native.cjs visualActivity looks) */
const looking=h=>h.krkrChoicePage?.asked===true&&h.state?.hookChoices?.scriptGroup===true;
module.exports={receive,forget,looking,WAIT};
