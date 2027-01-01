// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* What the reader page has to know beyond the sentence on screen. The services say each of these once, when it changes, and the page keeps it.
   2027-01-01 (サクラノ詩（樱之诗）, blind test): the page was loaded again in the middle of a game and nobody told the new one that the text is placed
   on the game's own rows, so place, colour and size were wrong until the game was started again. The last word on each is kept here, and a page that
   connects gets all of them, in the order they were said (services/reader.cjs attach).
   Not kept: what only belongs to a moment (typing, the wait marker, a page turn), and what the page asks for itself (settings, prompt, the sentence:
   loadGalPreferences; the style: gameStyleStatus). */
const LAST=new Set(['textPlaceExtra','textPlaceButtons','textPlaceDrawn','textPlaceGame','textPlacePage','dialogVisibility','glassFrame','coverExclusive','hookTextPos','lineStyleSample','fonts']);
/* stays when the game is closed: it is not about the game */
const OURS=new Set(['fonts','hotkey']);
class PageState{
 constructor(){this.last=new Map();}
 put(key,message){this.last.delete(key);this.last.set(key,message);}
 drop(...keys){for(const key of [...this.last.keys()])if(keys.some(k=>k.endsWith(' ')?key.startsWith(k):key===k))this.last.delete(key);}
 note(m){
  if(!m||typeof m!=='object')return;
  if(m.type==='gameClosed'){for(const key of [...this.last.keys()])if(!OURS.has(key))this.last.delete(key);return;}
  if(LAST.has(m.type)){this.put(m.type,m);return;}
  if(m.type==='textPlaceMode'){
   const was=this.last.get('textPlaceMode');
   if(m.on!==true||was?.game!==m.game)this.drop('textPlace','textPlaceAside','textPlacePage','textPlaceDrawn','textPlaceGame');
   this.put('textPlaceMode',m);return;
  }
  if(m.type==='textPlace'){
   if(typeof m.aside==='boolean')this.put('textPlaceAside',m);
   else if(m.visible===false){const was=this.last.get('textPlace');if(was?.visible===true&&was.text===m.text)this.drop('textPlace');}
   else if(m.typing!==true)this.put('textPlace',m);
   return;
  }
  if(m.type==='coverPlate'){if(m.clear)this.drop('coverPlate ');else this.put('coverPlate '+('inplace' in m?'inplace':'located' in m?'located':'plate'),m);return;}
  if(m.type==='artText'){
   if(m.clear)this.drop('artText ');
   else if(typeof m.menuOpen==='boolean')this.put('artMenu',m);
   else if(m.visible===true)this.put('artText '+m.id,m);
   else this.drop('artText '+m.id);
   return;
  }
  if(m.type==='call'){if(m.method==='galWorkTitle')this.put('workTitle',m);return;}
  /* parts of the hook's and the bridge's own messages that the page reads apart from the status (web/reader/bootstrap.js event) */
  if(typeof m.dialogVisible==='boolean')this.put('dialogVisible',{dialogVisible:m.dialogVisible,...(typeof m.choiceOnly==='boolean'&&{choiceOnly:m.choiceOnly})});
  if(typeof m.bound==='boolean')this.put('bound',{bound:m.bound});
  /* which window that is: bound:false is also said of a game read in the normal interface, so the window itself decides
     (2027-01-01 サクラノ刻（樱之刻）: the page came back with the game's keys, size and text, and Alt+T said 「未绑定游戏」) */
  if(m.type==='bound'||m.gameAttached===false){
   const window=m.type==='bound'&&typeof m.gameTitle==='string'&&(m.bound!==false||m.gameAttached===true||/^[1-9]\d*$/.test(String(m.gameHwnd||'')));
   if(window)this.put('window',Object.fromEntries(['type','bound','gameAttached','gameTitle','gameHwnd','gameProcessId','gameStarted'].filter(k=>k in m).map(k=>[k,m[k]])));
   else if(m.gameAttached!==true)this.drop('window');
  }
  if(m.gameProfile&&typeof m.gameProfile==='object')this.put('gameProfile',{gameProfile:m.gameProfile});
  if(typeof m.hotkey==='boolean'&&m.type!=='hotkey')this.put('hotkey',{hotkey:m.hotkey,coverHotkey:m.coverHotkey===true});
  for(const key of ['hookNativeLog','hookLineUnreadable'])if(typeof m[key]==='boolean')this.put(key,{[key]:m[key]});
  if(typeof m.hookGameDraws==='boolean')this.put('hookGameDraws',{hookGameDraws:m.hookGameDraws,hookGameLinePlaced:m.hookGameLinePlaced===true,hookGameAside:m.hookGameAside||''});
 }
 /* the game and the mode first: what follows is read by them */
 all(){const first=['bound','gameProfile','textPlaceMode'];return [...first.filter(k=>this.last.has(k)),...[...this.last.keys()].filter(k=>!first.includes(k))].map(k=>this.last.get(k));}
}
module.exports={PageState};
