// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// Image labels use the sprite's own pixels. Dynamic TMP/uGUI fields use live ink bounds.
function formItems(preset,packet){
 const [viewport,...fields]=packet.split('\t');
 const [sw,sh]=viewport.split(',').map(Number);
 const nodes=new Map();
 for(const field of fields){
  const match=/^(\d+)\|([-\d.,]+)\|([^|]+)$/.exec(field);
  if(match)nodes.set(Number(match[1]),{box:match[2].split(',').map(Number),value:match[3]});
 }
 return preset.fields.flatMap((field,index)=>{
  const node=nodes.get(field.node);
  if(!node)return [];
  let [x,y,w,h]=node.box;
  let text=field.text,zh=field.zh,ruby=field.ruby;
  if(field.sprite){
   if(node.value!==field.sprite)return [];
   const [sw0,sh0]=field.size,[left,top,width,height]=field.box;
   x+=left*w/sw0;y+=top*h/sh0;w*=width/sw0;h*=height/sh0;
  }else{
   text=node.value;if(!Object.hasOwn(field.values,text))return [];zh=field.values[text];
   if(field.suffix&&text.endsWith(field.suffix.text)){const end=[...text].length;ruby=[{start:end-[...field.suffix.text].length,end,reading:field.suffix.reading}];}
  }
  return [{type:'artText',source:'engine',role:'menu',controlLabel:true,id:'utage-form:'+index,
   visible:true,text,zh,ruby,rows:[{text,x,y,w,h}],sw,sh}];
 });
}

module.exports = {
 engine: 'utage',
 parent: 'unity',
 formItems,
 settings: {draw: {roles: true}},
};
