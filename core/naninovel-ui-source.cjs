// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const {bridgeSettings,receive}=require('./profiles/engines/naninovel.cjs');

// Each bridge owns its panel map. A hidden panel can be shown again with the
// same buttons; removing a button (or clearing its panel) retires its ID.
function choice(hooks,panels,m){
 if(hooks.windowState?.bound!==true||hooks.wanted===false||hooks.streamProbe||
    !/^[0-9a-f]{1,16}$/i.test(m.panel)||!['add','remove','clear','hide','show'].includes(m.event))return;
 let panel=panels.get(m.panel);
 if(!panel){
  if(!['add','hide'].includes(m.event)||panels.size>=32)return;
  panel={visible:true,buttons:new Map()};panels.set(m.panel,panel);
 }
 if(m.event==='add'){
  if(typeof m.id!=='string'||!m.id||typeof m.text!=='string'||m.text.length>320)return;
  const text=require('./hook-native.cjs').cleanSource(m.text,'',':JIT:UNITY').trim();
  if(!text||(!panel.buttons.has(m.id)&&panel.buttons.size>=64))return;
  panel.buttons.set(m.id,text);
 }else if(m.event==='remove')panel.buttons.delete(m.id);
 else if(m.event==='clear')panel.buttons.clear();
 else panel.visible=m.event==='show';
 if(panel.visible&&!panel.buttons.size)panels.delete(m.panel);
 const texts=[];
 for(const p of panels.values())if(p.visible)texts.push(...p.buttons.values());
 const next=texts.slice(0,12),previous=hooks.naninovelOptions;
 if(hooks.choiceReaderAllowed?.()===false||!next.length){
  if(previous)hooks.clearChoices('Naninovel panel closed');
  return;
 }
 if(previous?.length===next.length&&next.every((text,i)=>text===previous[i]))return;
 hooks.naninovelOptions=next;
 hooks.requestChoices(0);
}
module.exports={bridgeSettings,receive,choice};
