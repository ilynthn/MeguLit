// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const ser=require('./unity-serialized.cjs');
const {add,addGroup,rendered}=require('./semantic-rows.cjs');

// Game Creator 2 Dialogue stores nodes, command types and string providers
// in a single SerializeReference registry belonging to the Dialogue component.
function accept(obj){
 return obj.type===114&&obj.tree?.some(n=>n.level===1&&n.name==='m_Story')&&
  obj.tree.some(n=>n.level===1&&n.type==='ManagedReferencesRegistry');
}

function registry(entries){
 const refs=new Map();
 if(Array.isArray(entries))for(const item of entries){
  if(typeof item?.rid!=='string'||!/^\d+$/.test(item.rid))continue;
  refs.set(item.rid,refs.has(item.rid)?null:item);
 }
 return (ptr,cls)=>{
  const r=refs.get(ptr?.rid);
  const common=cls==='GetStringTextArea';
  const ns=common?'GameCreator.Runtime.Common':'GameCreator.Runtime.Dialogue';
  const asm=common?'GameCreator.Runtime.Core':ns;
  if(r?.type?.class===cls&&r.type.ns===ns&&r.type.asm===asm)return r.data;
 };
}
function table(dict){
 const map=new Map(),keys=dict?.m_Keys,values=dict?.m_Values;
 if(!Array.isArray(keys)||!Array.isArray(values)||values.length!==keys.length)return map;
 for(const [i,value] of values.entries()){
  const id=keys[i];
  if(!Number.isInteger(id)||id!==value?.m_Id||map.has(id))return new Map();
  map.set(id,value);
 }
 return map;
}

// Numeric local values and keyed global values are both runtime variables.
// Measure slots in displayed UTF-16 text, never in the tagged source.
function display(source){
 if(typeof source!=='string')return {};
 const refs=[];
 const raw=source.replaceAll('\u0000','').trim();
 const marked=raw.replace(/\{([-\w]+)\}/g,(_,ref)=>{refs.push({ref});return '\u0000';});
 if(!refs.length)return {text:raw};
 let at=0;
 for(const [i,s] of rendered(marked).text.split('\u0000').entries()){
  if(i===refs.length)break;
  at+=s.length;
  refs[i].start=refs[i].end=at;
 }
 return {text:marked.replaceAll('\u0000',''),refs};
}

function story(asset,name){
 if(asset?.m_Enabled===0||asset?.references?.version!==2)return;
 const get=registry(asset.references.RefIds);
 const content=get(asset.m_Story?.m_Content,'Content');
 if(!Array.isArray(content?.m_Roots))return;
 const nodes=table(content.m_Nodes),data=table(content.m_Data);
 const scene={name,records:[],choices:[]};
 const visited=new Set();
 function child(id,parent){
  const edge=nodes.get(id);
  if(!edge||edge.m_Parent!==parent||visited.has(id)||!Array.isArray(edge.m_Children))return;
  visited.add(id);
  const node=get(data.get(id)?.m_Value,'Node');
  if(!node)return;
  const choice=get(node.m_NodeType,'NodeTypeChoice');
  const type=choice||get(node.m_NodeType,'NodeTypeText');
  if(!type?.m_IsEnabled)return;
  const string=get(node.m_Text?.m_Text?.m_Property,'GetStringTextArea');
  const {text,refs}=display(string?.m_Text?.m_Text);
  const fields={};
  if(refs)fields.refs=refs;
  if(node.m_Conditions?.m_Conditions?.m_Conditions?.length)fields.conditional=true;
  const actor=node.m_Acting?.m_Actor;
  if(Number.isInteger(actor?.m_FileID)&&Number.isSafeInteger(actor.m_PathID)&&actor.m_PathID){
   fields.speakerRef='Actor:'+actor.m_FileID+':'+actor.m_PathID;
  }
  return {id,edge,node,choice,text,fields};
 }

 // m_Data and RefIds are lookups. Only m_Roots and m_Children determine
 // order. The choice's direct children are labels and their IDs are the
 // values passed to NodeTypeChoice.Choose. Their repetition as speech can
 // be overridden by a skin, so do not insert them into the dialogue stream.
 let after=-1;
 function visit(ids,parent,depth,conditional=false){
  if(depth>128)return;
  for(const id of ids){
   const current=child(id,parent);
   if(!current)continue;
   const {edge,node,choice,text,fields}=current;
   if(conditional)fields.conditional=true;
   if(text){
    const kind=fields.speakerRef?'dialogue':'unknown';
    const row=add(scene,id,kind,text,{...fields,...(kind==='unknown'&&{role:'body'}),
     command:choice?'NodeTypeChoice':'NodeTypeText'});
    after=row.index;
   }else if(fields.refs)add(scene,id,'template','',fields);
   if(node.m_Jump?.m_Jump)break;
   if(!choice){
    visit(edge.m_Children,id,depth+1,fields.conditional);
    continue;
   }
   const options=[],branches=[];
   for(const next of edge.m_Children){
    const option=child(next,id);
    if(!option||option.choice)continue;
    branches.push(option);
    if(!option.text&&!option.fields.refs)continue;
    if(fields.conditional||choice.m_HideVisited)option.fields.conditional=true;
    options.push(add(scene,next,'choice',option.text||'',{...option.fields,target:String(next),targetKind:'label'}));
   }
   addGroup(scene,after,options);
   for(const branch of branches){
    if(!branch.node.m_Jump?.m_Jump)visit(branch.edge.m_Children,branch.id,depth+1,true);
   }
  }
 }
 visit(content.m_Roots,-1,0);
 if(scene.records.length)return scene;
}

function blocks(buf,parsed,name){
 const candidates=parsed.objects.filter(accept);
 if(!candidates.length)return [];
 const models=[];
 let types;
 try{types=ser.parse(buf,{references:true})?.references;}catch{return [];}
 if(!types?.size)return [];
 for(const obj of candidates){
  if(!Number.isSafeInteger(obj.id)||obj.offset<0||obj.size<=0||obj.offset+obj.size>buf.length)continue;
  try{
   const asset=ser.readValue(buf,obj,obj.offset,parsed.little,types,{exactRid:true});
   const model=story(asset,name+'#GC2@'+obj.id);
   if(model)models.push(model);
  }catch{
   // Stripped or inconsistent registries cannot prove an event edge.
  }
 }
 return models;
}
module.exports={accept,blocks,story};
