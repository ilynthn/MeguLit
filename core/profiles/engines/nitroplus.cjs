// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Only a measured system.dll build with a matching dialogue table can
// hide its text. NPA and NPK releases use different rendering paths.
function menuObserver(gal,profile){
 if(profile.draw?.engineTable?.engine!=='nitroplus')return null;
 // Returning to the title screen keeps the body bitmap alive. The next
 // load may paint exactly the same text at exactly the same coordinates.
 const observe=m=>{
  const h=gal.hooks,page=h.nitroplusDraw;
  if(!page?.line||page.log||page.buttons)return;
  if(m.type!=='dialogScene'||m.visible!==false||m.box||h.engineLog?.open)return;
  require('../../nitroplus-draw.cjs').reset(h);
  h.lastSource='';h.lastSourceAt=0;
  h.notify({hookSource:'',hookSpeaker:'',hookSourceOrigin:'page-retired',hookSourceRuby:[],receivedText:false,hookSequence:(h.state.hookSequence||0)+1});
 };
 // The choice fade can settle just after the first new paragraph. The
 // comparison belongs to the screen on which the input was made.
 observe.staleScene=m=>m.visible===false&&!m.box&&m.inputAt>0&&
  !!gal.hooks.nitroplusDraw?.line&&m.inputAt<gal.hooks.lastSourceAt;
 return observe;
}
// A whole page is placed row by row. When 文字显示 (or Alt+H) goes off and on again,
// the first new line is briefly compared with the old one and called a broken copy;
// the page that follows ends that verdict, or every later line stays invisible.
module.exports={engine:'nitroplus', /* this engine's own layer reports where a line's characters are */ uncalibrated:{placement:{calibrateThenHide:false}},settings:{page:{pageVerdict:true}},menuObserver};
