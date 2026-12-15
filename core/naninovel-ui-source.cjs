// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const {bridgeSettings,receive}=require('./profiles/engines/naninovel.cjs');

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

/* draw.unityChoiceHide: the game's option labels draw nothing (native/megulithook/UnityChoiceText.h), so each measured option is
   handed to the channel the font layer's names and options already use (HookNative.glyphExtra 'placed' ->
   OverlayPlacement.extras -> the reader draws it in place): the option's text with one box per character in screen pixels.
   An option that left the screen, lost its place or changed is taken back. Without the key nothing is placed. */
function placeOptions(hooks,visible){
 const on=require('./profiles/index.cjs').get(hooks.profile,'draw.unityChoiceHide',false)===true;
 const S=hooks.unityPlacedOptions;
 if(!on&&!S)return;
 const state=S||(hooks.unityPlacedOptions={ids:new WeakMap(),next:930000000,placed:new Map()}),now=new Map();
 if(on)for(const b of visible){
  const glyphs=b.box?.glyphs;
  if(!b.covered||!glyphs?.length||glyphs.length!==[...b.text].length)continue;
  let id=state.ids.get(b);
  if(!id){id=state.next++;state.ids.set(b,id);}
  const rects=glyphs.map(([l,t,r,bottom])=>[l,t,r-l,bottom-t]),key=JSON.stringify([b.text,rects,b.box.sw,b.box.sh]);
  now.set(id,key);
  if(state.placed.get(id)!==key)hooks.glyphExtra({type:'hookGlyphExtra',state:'placed',id,kind:'o',text:b.text,rects,canvas:[b.box.sw,b.box.sh]});
 }
 for(const id of state.placed.keys())if(!now.has(id))hooks.glyphExtra({type:'hookGlyphExtra',state:'gone',id});
 state.placed=now;
}

// Each bridge owns its panel map. A hidden panel can be shown again with the
// same buttons; removing a button (or clearing its panel) retires its ID.
function choice(hooks,panels,m){
 if(!/^[0-9a-f]{1,16}$/i.test(m.panel)||!['add','remove','clear','hide','show','box','lost','covered','uncovered'].includes(m.event))return;
 let panel=panels.get(m.panel);
 // A panel can disappear during a stream probe or a window transition.
 // Consume retirements for known panels without accepting new content.
 const inactive=hooks.windowState?.bound!==true||hooks.wanted===false||hooks.streamProbe;
 if(inactive&&(!panel||!['remove','clear','hide','lost','uncovered'].includes(m.event)))return;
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
 }else if(m.event==='covered'||m.event==='uncovered'){
  const button=panel.buttons.get(m.id);if(!button)return;button.covered=m.event==='covered';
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
 const allowed=!inactive&&hooks.choiceReaderAllowed?.()!==false;
 placeOptions(hooks,allowed?visible:[]);
 if(!allowed||!next.length){
  if(previous)hooks.clearChoices('Naninovel panel closed');
  return;
 }
 const measured=visible.some(button=>button.box);
 if(!measured&&!hooks.state.hookChoices?.buttonGeometry&&previous?.length===next.length&&next.every((text,i)=>text===previous[i]))return;
 hooks.naninovelOptions=next;
 hooks.requestChoices(0,!!hooks.state.hookChoices?.buttonGeometry,measured?visible:null);
}
module.exports={bridgeSettings,receive,choice};
