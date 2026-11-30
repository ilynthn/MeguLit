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

// TMP includes whitespace, inline readings and sprites in characterInfo. Mark
// the latter two as skipped slots even when the next base kana is identical.
function captionGlyphs(raw,text){
 const {rubySize}=require('./unity-source.cjs'),{stripRichText}=require('./rich-text.cjs');
 const slots=stripRichText(rubySize(raw,kana=>'\0'.repeat([...kana].length)),'\0');
 const chars=[...text],indices=new Set();
 for(const [i,char] of [...slots].entries()){
  if(char===chars[indices.size])indices.add(i);
 }
 return indices;
}

// Each bridge owns its panel map. A hidden panel can be shown again with the
// same buttons; removing a button (or clearing its panel) retires its ID.
function choice(hooks,panels,m){
 if(hooks.windowState?.bound!==true||hooks.wanted===false||hooks.streamProbe||
    !/^[0-9a-f]{1,16}$/i.test(m.panel)||!['add','remove','clear','hide','show','box','lost'].includes(m.event))return;
 let panel=panels.get(m.panel);
 if(!panel){
  if(!['add','hide'].includes(m.event)||panels.size>=32)return;
  panel={visible:true,buttons:new Map()};panels.set(m.panel,panel);
 }
 if(m.event==='add'){
  if(typeof m.id!=='string'||!m.id||typeof m.text!=='string'||m.text.length>320)return;
  const text=require('./hook-native.cjs').cleanSource(m.text,'',':JIT:UNITY').trim();
  if(!text||(!panel.buttons.has(m.id)&&panel.buttons.size>=64))return;
  if(panel.buttons.get(m.id)?.raw!==m.text)panel.buttons.set(m.id,{raw:m.text,text,glyphIndices:captionGlyphs(m.text,text)});
 }else if(m.event==='box'){
  const button=panel.buttons.get(m.id);
  if(!panel.visible||!button)return;
  if(m.offset===0)button.parts=[];
  if(button.parts?.length!==m.offset)return;
  button.parts.push(...m.glyphs);
  if(button.parts.length!==m.count)return;
  button.box={sw:m.sw,sh:m.sh,button:m.button,size:m.size,glyphs:button.parts.filter((_,i)=>button.glyphIndices.has(i))};
  delete button.parts;
 }else if(m.event==='lost'){
  const button=panel.buttons.get(m.id);
  if(!button)return;
  delete button.box;delete button.parts;
 }else if(m.event==='remove')panel.buttons.delete(m.id);
 else if(m.event==='clear')panel.buttons.clear();
 else {
  panel.visible=m.event==='show';
  if(!panel.visible)for(const button of panel.buttons.values()){delete button.box;delete button.parts;}
 }
 if(panel.visible&&!panel.buttons.size)panels.delete(m.panel);
 const buttons=[];
 for(const p of panels.values())if(p.visible)buttons.push(...p.buttons.values());
 const visible=buttons.slice(0,12),next=visible.map(b=>b.text),previous=hooks.naninovelOptions;
 if(hooks.choiceReaderAllowed?.()===false||!next.length){
  if(previous)hooks.clearChoices('Naninovel panel closed');
  return;
 }
 if(visible.some(b=>b.box)){
  clearTimeout(hooks.choiceTimer);
  hooks.naninovelOptions=hooks.choiceOptions=next;
  (hooks.choice||(hooks.choice=hooks.newChoiceCapture())).active=true;
  hooks.notify({hookChoices:{items:visible.map(({text,box})=>({text,box})),buttonGeometry:true,scriptGroup:true,at:hooks.now()}});
  return;
 }
 if(!hooks.state.hookChoices?.buttonGeometry&&previous?.length===next.length&&next.every((text,i)=>text===previous[i]))return;
 hooks.naninovelOptions=next;
 hooks.requestChoices(0,!!hooks.state.hookChoices?.buttonGeometry);
}
module.exports={codes,receive,choice};
