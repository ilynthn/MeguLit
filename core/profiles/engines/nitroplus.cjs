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
/* 2026-12-23 N2System (装甲悪鬼村正（装甲恶鬼村正）: the scripts are nss.npa): a game no seed knows reads its sentences, their characters'
   places and the hide from the engine's own text blocks (draw.n2systemText, native/megulithook/N2Text.h). Where the observer
   does not find the routines (input.n2systemOff, a fact of the run: core/n2system-draw.cjs) the whole advice goes and the game runs as before. The blocks make pages: a vertical page keeps every paragraph until
   the script clears it. The system.dll games (.pak) and the NPK games are not N2System and get no advice. */
const fs=require('node:fs'),path=require('node:path');
function n2system(input){
 const exe=String(input?.exe||''),dir=String(input?.folder||(path.isAbsolute(exe)?path.dirname(exe):''));
 try{return !!dir&&fs.existsSync(path.join(dir,'nss.npa'));}catch{return false;}
}
const N2SYSTEM={draw:{n2systemText:true,ownFill:true,placedRubyFit:true},page:{engineRows:true,rowContinues:true,engineRowsFit:true,oldLineRuby:true}};
// A whole page is placed row by row. When 文字显示 (or Alt+H) goes off and on again,
// the first new line is briefly compared with the old one and called a broken copy;
// the page that follows ends that verdict, or every later line stays invisible.
module.exports={engine:'nitroplus',settings:{page:{pageVerdict:true}},menuObserver,n2system,uncalibrated:input=>input?.n2systemOff!==true&&n2system(input)?N2SYSTEM:null};
