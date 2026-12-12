// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// HTMLVN 0.1 XML element/attribute names documented by the public scene
// inventory in GiovanH/namco-py (schema.md). No game data or converter code.
const {add,addGroup}=require('./semantic-rows.cjs');
const namespace='http://datenighto.com/schemas/htmlvn/0.1';
function document(source){
 if(!source.includes(namespace))return;
 const sax=require('../vendor/sax/sax.js').parser(true,{xmlns:true,strictEntities:true});
 let root,n=0;
 const stack=[];
 sax.onerror=error=>{throw error;};
 sax.ondoctype=()=>{throw Error('doctype');};
 sax.onopentag=tag=>{
  if(++n>64000||stack.length>=48)throw Error('size');
  const attrs=Object.create(null);
  for(const a of Object.values(tag.attributes))if(!a.uri)attrs[a.local]=a.value;
  const node={type:tag.uri===namespace?tag.local:'',attrs,children:[],text:''};
  if(stack.length)stack.at(-1).children.push(node);
  else root=node;
  stack.push(node);
 };
 sax.onclosetag=()=>stack.pop();
 sax.ontext=sax.oncdata=s=>{if(stack.at(-1)?.type==='value')stack.at(-1).text+=s;};
 try{sax.write(source).close();}catch{return;}
 if(!stack.length&&root?.type==='scene'&&root.attrs.id)return root;
}

const children=(node,type)=>node.children.filter(c=>c.type===type);
const events=node=>children(node,'events').flatMap(c=>c.children);
function assets(root){
 const labels=new Map();
 for(const list of children(root,'assets'))for(const item of children(list,'TextAsset')){
  const key=item.attrs.key,values=new Map();
  if(!key)continue;
  for(const entry of children(item,'value')){
   const lang=entry.attrs.key?.toLowerCase();
   if(!lang||!entry.text||entry.children.length)continue;
   values.set(lang,values.has(lang)?null:entry.text);
  }
  labels.set(key,labels.has(key)?null:values);
 }
 return (key,language)=>{
  if(!key)return;
  if(!key.startsWith('@')&&!/^t_[\w.]+$/.test(key))return {text:key};
  const values=labels.get(key.replace(/^@/,''));
  if(!values?.size)return;
  const lang=language||['ja','jp','ja-jp'].find(l=>values.get(l))||
    (values.size===1?values.keys().next().value:undefined);
  const text=values.get(lang);
  if(!text)return;
  const langs=Object.fromEntries([...values].filter(([l,v])=>l!==lang&&v));
  return {text,lang,...(Object.keys(langs).length&&{langs})};
 };
}
function condition({type,attrs:a}){
 if(type==='IfTrue')return a.value;
 if(type==='IfFalse'&&a.value)return '!('+a.value+')';
 const op={IfLTE:'<=',IfGTE:'>=',IfEqual:'=='}[type];
 if(typeof op==='string'&&a.lvalue&&a.rvalue)return a.lvalue+' '+op+' '+a.rvalue;
}
const target=path=>path&&!/[{}$]/.test(path)?{target:path,targetKind:'label'}:{};
// A yes/no stores a result. Connect only adjacent tests on that precise
// store, each with a single literal destination.
function destinations(list,index,a){
 const jumps=new Map();
 if(a.storeName&&a.varName){
  const ref='$'+'{'+a.storeName+':'+a.varName+'}';
  for(let i=index+1;i<list.length;i++){
   const next=list[i],branch=events(next);
   if(!['IfTrue','IfFalse'].includes(next.type)||next.attrs.value!==ref)break;
   const value=next.type==='IfTrue';
   const direct=branch.length===1&&branch[0].type==='JumpEvent';
   jumps.set(value,jumps.has(value)||!direct?{}:target(branch[0].attrs.path));
  }
 }
 return jumps;
}
function parse(source,name){
 const root=document(source);if(!root)return [];
 const lookup=assets(root);
 const scene={name:name+'#'+root.attrs.id,records:[],choices:[]};
 let ordinal=0,after=-1;
 function walk(list,context={}){
  for(const [i,event] of list.entries()){
   const {type,attrs:a}=event, id=ordinal++, fields={...context,command:type};
   if(type==='ParallelEvent'){walk(events(event),{...context,parallel:id});continue;}
   if(/^If(?:True|False|Equal|LTE|GTE)$/.test(type)){
    const expr=condition(event), outer=context.condition;
    const test=outer&&expr?'('+outer+') && ('+expr+')':outer||expr;
    walk(events(event),{...context,conditional:true,...(test&&{condition:test})});
   }else if(type==='TextEvent'){
    const body=lookup(a.text);if(!body)continue;
    const speaker=lookup(a.char,body.lang)?.text;
    // char names a display text asset. It is not an ActorCreate.actorId.
    if(a.char?.startsWith('@'))fields.speakerRef=a.char.slice(1);
    if(speaker){
     add(scene,id+'.name','speaker-name',speaker,context);
     fields.speaker=speaker;
    }
    if(a.append==='true')fields.mode='append';
    if(body.langs)fields.langs=body.langs;
    const kind=a.char?'dialogue':a.char===''?'narration':'unknown';
    if(kind==='unknown')fields.role='body';
    const row=add(scene,id,kind,body.text,fields);
    for(const key of ['letterClass','letterDelay','transform'])if(a[key]&&row.text)
     (row.effects??=[]).push({type:key,value:a[key],start:0,end:row.text.length});
    after=row.index;
   }else if(type==='JumpEvent'||type==='BranchMacro'){
    add(scene,id,'system','',{...fields,...target(a.path),
     ...(type==='BranchMacro'&&{conditional:true,condition:a.comparison})});
   }else if(type==='YesNoChoice'||type==='LockoutChoice'){
    const prompt=lookup(a.promptText);
    if(prompt)add(scene,id+'.prompt','ui',prompt.text,fields);
    const options=[], jumps=destinations(list,i,a);
    for(const [key,selection] of [['yesText',true],['noText',false]]){
     const label=lookup(a[key]);if(!label)continue;
     options.push(add(scene,id+'.'+key,'choice',label.text,{...fields,selection,
      ...jumps.get(selection),...(label.langs&&{langs:label.langs})}));
    }
    addGroup(scene,after,options);
   }
  }
 }
 walk(events(root));
 return scene.choices.length||after>=0?[scene]:[];
}
module.exports={parse,namespace};
