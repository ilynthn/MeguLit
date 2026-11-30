// SPDX-License-Identifier: GPL-3.0-or-later
import {elevationWords,bindElevationAction} from '../elevation-prompt.js';

export function installPermissionCard(bridge,api){
 let card=null,dismissed=false,identity='';
 const words=()=>elevationWords[document.documentElement.lang.slice(0,2)]||elevationWords.zh;
 function position(){
  if(!card)return;
  const area=bridge.gameArea()||{left:0,top:0,width:innerWidth};
  card.style.left=(area.left+area.width/2)+'px';
  card.style.top=(area.top+56)+'px';
  card.style.maxWidth=Math.max(1,area.width-16)+'px';
 }
 function remove(){card?.remove();card=null;}
 function localize(){
  if(!card)return;
  const w=words();
  card.querySelector('p').textContent=w.brief;
  card.querySelector('[data-elevation-go]').textContent=w.go;
  card.querySelector('label span').textContent=w.always;
  card.querySelector('[data-elevation-close]').setAttribute('aria-label',w.close);
 }
 function show(){
  const el=document.createElement('section');
  el.className='megulit-hook-permission-notice';el.dataset.noI18n='';
  el.innerHTML='<p role="alert"></p><button type="button" data-elevation-close>×</button>'+
   '<div class="permission-actions" hidden><button type="button" data-elevation-go></button>'+
   '<label><input type="checkbox" data-elevation-always checked><span></span></label></div>'+
   '<small class="elevation-note" role="status" hidden></small>';
  el.querySelector('[data-elevation-close]').onclick=()=>{dismissed=true;remove();};
  card=el;localize();position();document.body.append(el);
  api('elevation_status').then(state=>{
   if(card!==el||!state?.available||state.elevated)return;
   el.querySelector('.permission-actions').hidden=false;
   bindElevationAction(el,api,state,words());
  }).catch(()=>{});
 }
 bridge.permissionCardStatus=(message,state)=>{
  const key=String(state.gameProcessId||'')+'|'+String(state.gameStarted||'');
  if(key!==identity||message.type==='gameClosed'||('hookPermissionNotice' in message&&!message.hookPermissionNotice)){
   remove();dismissed=false;identity=key;
  }
  if(!state.hookPermissionNotice||!state.bound||state.coverEnabled===false){remove();return;}
  if(!card&&!dismissed)show();
  else if(card&&(message.layout||'hookPermissionNotice' in message)){localize();position();}
 };
 addEventListener('resize',position);
 addEventListener('megulit-language-change',localize);
}
