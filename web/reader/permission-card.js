// SPDX-License-Identifier: GPL-3.0-or-later
import {elevationWords,blockedWords,bindElevationAction,bindSteamSteps} from '../elevation-prompt.js';

export function installPermissionCard(bridge,api){
 let card=null,dismissed=false,identity='',kind='';
 const lang=()=>document.documentElement.lang.slice(0,2);
 const words=()=>elevationWords[lang()]||elevationWords.zh;
 /* 2026-12-18: access denied without an elevated game (security software) is not the administrator card: no restart as administrator, no Steam steps */
 const blocked=()=>blockedWords[lang()]||blockedWords.zh;
 function position(){
  if(!card)return;
  const area=bridge.gameArea()||{left:0,top:0,width:innerWidth,height:innerHeight};
  const cap=window.__megulitCapsule?.rect();
  const bottom=cap&&cap.y+cap.h;
  // A capsule docked at the bottom or floated onto the desktop must not pull the card over dialogue.
  const nearTop=cap&&cap.x+cap.w>area.left&&cap.x<area.left+area.width&&bottom>=area.top&&bottom<area.top+area.height/2;
  card.style.left=(area.left+area.width/2)+'px';
  card.style.top=((nearTop?bottom:area.top)+12)+'px';
  card.style.width=Math.max(1,Math.min(560,area.width-48))+'px';
 }
 function remove(){card?.remove();card=null;}
 function localize(){
  if(!card)return;
  if(kind==='blocked'){const w=blocked();card.querySelector('h2').textContent=w.brief;card.querySelector('p').textContent=w.subtitle;card.querySelector('[data-elevation-close]').setAttribute('aria-label',w.close);return;}
  const w=words();
  card.querySelector('h2').textContent=w.brief;
  card.querySelector('p').textContent=w.subtitle;
  const note=card.querySelector('[data-elevation-message]');
  if(note)note.textContent=w[note.dataset.elevationMessage];
  card.querySelector('[data-elevation-steam]').textContent=w.steam;
  card.querySelectorAll('li').forEach((li,i)=>{li.textContent=w.steps[i];});
  card.querySelector('[data-elevation-go]').textContent=w.go;
  card.querySelector('label span').textContent=w.remember;
  card.querySelector('label').title=w.always;
  card.querySelector('input').setAttribute('aria-label',w.always);
  card.querySelector('[data-elevation-close]').setAttribute('aria-label',w.close);
 }
 function show(){
  const el=document.createElement('section');
  el.className='megulit-hook-permission-notice';el.dataset.noI18n='';el.dataset.kind=kind;
  if(kind==='blocked'){
   el.innerHTML='<header><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 2.5 20 6v5.4c0 4.8-3.6 8.2-8 10.1-4.4-1.9-8-5.3-8-10.1V6z"/></svg><div role="status"><h2></h2><p></p></div></header><button type="button" data-elevation-close>×</button>';
   el.querySelector('[data-elevation-close]').onclick=()=>{dismissed=true;remove();};
   card=el;localize();position();document.body.append(el);return;
  }
  el.innerHTML='<header><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 2.5 20 6v5.4c0 4.8-3.6 8.2-8 10.1-4.4-1.9-8-5.3-8-10.1V6z"/><path d="m8.5 11.5 2.5 2.6 4.5-5"/></svg><div role="alert"><h2></h2><p></p></div></header>'+
   '<button type="button" data-elevation-close>×</button><div class="dev-notice-actions">'+
   '<label hidden><input type="checkbox" role="switch" data-elevation-always checked><span></span></label>'+
   '<button type="button" class="notice-go" data-elevation-go hidden></button>'+
   '<button type="button" class="notice-go" data-elevation-steam aria-expanded="false" aria-controls="permission-steam-steps"></button></div>'+
   '<ol id="permission-steam-steps" hidden><li></li><li></li><li></li></ol>'+
   '<small class="elevation-note" role="status" hidden></small>';
  bindSteamSteps(el);
  el.querySelector('[data-elevation-close]').onclick=()=>{dismissed=true;remove();};
  card=el;localize();position();document.body.append(el);
  api('elevation_status').then(state=>{
   if(card!==el||!state?.available||state.elevated)return;
   el.querySelector('label').hidden=false;
   el.querySelector('[data-elevation-go]').hidden=false;
   bindElevationAction(el,api,state,words);
  }).catch(()=>{});
 }
 bridge.permissionCardStatus=(message,state)=>{
  const key=String(state.gameProcessId||'')+'|'+String(state.gameStarted||'');
  if(key!==identity||message.type==='gameClosed'||('hookPermissionNotice' in message&&!message.hookPermissionNotice&&!state.hookBlockedNotice)||('hookBlockedNotice' in message&&!message.hookBlockedNotice&&!state.hookPermissionNotice)){
   remove();dismissed=false;identity=key;
  }
  const want=state.hookPermissionNotice?'elevated':state.hookBlockedNotice?'blocked':'';
  if(!want||!state.bound||state.coverEnabled===false){remove();return;}
  if(card&&kind!==want)remove();
  kind=want;
  if(!card&&!dismissed)show();
  else if(card&&message.layout)position();
  else if(card&&('hookPermissionNotice' in message||'hookBlockedNotice' in message))localize();
 };
 addEventListener('resize',position);
 addEventListener('megulit-capsule-geometry',position);
 addEventListener('megulit-language-change',localize);
}
