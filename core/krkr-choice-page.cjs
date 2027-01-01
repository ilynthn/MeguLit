// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02 (S01 of the cloud runs: 「選択肢ボタン」) a KiriKiri game whose options are buttons of a plugin (SelectPlugin, ButtonLinkPlugin ...), each
   on a layer of its own. The message layer is cleared and the script waits; of the options only the last letter of each button, three times over,
   reached a text stream. The script has their words, and that the choice comes right after the line that was cleared
   (core/script-line-sync.cjs choiceAfterLine): it is up once no line follows.
   Options typed into the message layer ([link]) are reported by the engine with their places: those are not looked for. choice.afterClear
   A save loaded right at its options has no line in front of them, and where the script was before the load says nothing about where it is
   now. The engine says that the script stands (page.scriptWindow) and no line came: the picture is read, and what is read counts only when
   it is one of the script's own groups of options (core/choice-look.cjs scripted). A title screen or a save page is none. */
const WAIT=300;
const Profiles=require('./profiles/index.cjs');
const wanted=h=>h.profile?.engine==='kirikiri'&&Profiles.get(h.profile,'choice.afterClear',false)===true;
function forget(h,why){
 const p=h.krkrChoicePage;if(!p)return;h.krkrChoicePage=null;clearTimeout(p.timer);
 if(p.watching){h.lookChoices?.(0,false,false,h.choiceLookId=(h.choiceLookId||0)+1);if(p.found&&h.state?.hookChoices)h.clearChoices(why);}
 else if(p.asked&&h.state?.hookChoices?.geometryPending)h.clearChoices(why);
}
/* the script stands and no line is on the page: whatever options came up are on the picture */
function watch(h,p){
 if(h.scriptStopped!==true||h.krkrLineShown||typeof h.lookChoices!=='function'||!h.scriptSync?.groups?.length)return;
 p.watching=true;h.choiceLookId=(h.choiceLookId||0)+1;h.trace?.('choice look: the script stands without a line');h.lookChoices(1,false,true,h.choiceLookId);
}
function look(h,p){
 p.timer=setTimeout(()=>{
  if(h.krkrChoicePage!==p)return;
  if(h.skipBurst?.held||h.skipKey){look(h,p);return;}/* the script stands at the line that is still held back */
  p.timer=null;if(h.state?.hookChoices)return;
  const group=p.loaded?null:h.scriptSync?.choiceAfterLine();if(!group){watch(h,p);return;}
  const options=group.options.map(o=>o.text);p.asked=true;
  h.trace?.('choice after the cleared line '+JSON.stringify(options));h.requestChoices(0,false,null,{options,display:options,group});
 },WAIT);p.timer.unref?.();
}
/* every record of the message layer (HookNative.charRects) */
function receive(h,rec,ui){
 if(rec.engine!=='krkr'||!wanted(h))return;
 if(ui){if(rec.role==='choice'&&rec.text)forget(h,'the engine reports the options');return;}
 h.krkrLineShown=!!rec.text;
 if(rec.text){forget(h,'a line is on the page');return;}
 forget(h,'the page was cleared again');look(h,h.krkrChoicePage={timer:null,asked:false});
}
/* the message layer comes up anew: the line it held before is not what stands on it now */
function shown(h){if(wanted(h))h.krkrLineShown=false;}
/* the script stands, or goes on (HookNative.scriptState) */
function stopped(h,on){
 if(!wanted(h))return;const p=h.krkrChoicePage;
 if(!on){if(p?.watching)forget(h,'the script goes on');return;}
 if(h.krkrLineShown||h.state?.hookChoices||p?.timer||p?.watching)return;
 look(h,h.krkrChoicePage={timer:null,asked:false,loaded:true});
}
/* what the look read off the picture (core/choice-look.cjs found) */
function seen(h,m,items){
 const p=h.krkrChoicePage;if(!p?.watching)return false;
 if(!items){if(p.found&&h.pageOver!==true&&h.state?.hookChoices){p.found=false;h.clearChoices('choices no longer on screen');}return true;}
 p.found=true;h.choiceSearch=null;h.choiceOptions=h.choiceDisplayOptions=items.map(i=>String(i.text));h.choiceScriptItems=null;h.choice??=h.newChoiceCapture();
 h.choiceBoxes({...m,items,look:false,missed:[],drawn:true});return true;
}
/* its options are being looked for: the picture is wanted although the dialogue box is away (core/gal-native.cjs visualActivity looks) */
const looking=h=>h.krkrChoicePage?.watching===true||h.krkrChoicePage?.asked===true&&h.state?.hookChoices?.scriptGroup===true;
module.exports={receive,forget,shown,stopped,seen,looking,WAIT};
