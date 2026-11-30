// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const {garbledSource}=require('./text-sanity.cjs');
const segment=/^[A-Za-z_][A-Za-z0-9_.-]{0,39}$/;
const method=/^([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)$/;

function codes(profile){
 const table=profile?.draw?.engineTable;
 if(profile?.engine!=='unity'||table?.engine!=='naninovel'||!Array.isArray(table.uiBody)||
    !segment.test(table.assembly||'')||!segment.test(table.namespace||''))return [];
 return [...new Set(table.uiBody.slice(0,8).flatMap(entry=>{
  const match=typeof entry==='string'&&entry.length<=40&&method.exec(entry);
  return match?['HMF2@'+table.assembly+':'+table.namespace+':'+match[1]+':'+match[2]+':1:JIT:UNITY']:[];
 }))];
}

function receive(hooks,m){
 if(hooks.windowState?.bound!==true||hooks.wanted===false||hooks.streamProbe||
    hooks.skipKey||!codes(hooks.profile).includes(m.code)||typeof m.text!=='string'||m.text.length>4000)return;
 const {cleanSource}=require('./hook-native.cjs');
 const text=cleanSource(hooks.stripHookAnnotations(m.text),'',m.code).trim();
 if(!/[ぁ-ヺ㐀-鿿]/u.test(text)||garbledSource(text,{controls:false}))return;
 hooks.trace('naninovel ui body chars='+text.length);
 hooks.emitSource(text,'naninovel-ui','naninovel-ui');
}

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
  if(typeof m.id!=='string'||!m.id||typeof m.text!=='string'||m.text.length>400)return;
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
module.exports={codes,receive,choice};
