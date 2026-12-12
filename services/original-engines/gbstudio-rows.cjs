// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');

function dialogue(raw,args){
 const refs=[],controls=[],window={};
 for(const key of ['position','textX','textY','textHeight','minHeight','maxHeight','showFrame']){
  if(['string','number','boolean'].includes(typeof args[key]))window[key]=args[key];
 }
 if(args.clearPrevious===true)controls.push({type:'clear',at:0});
 let text='',pos=0;
 const token=/(%D[1-9]|%[cdtf])?([$#])([LV]\d|T[01]|\d+|[a-z0-9-]{36})\2|!S([0-5])!|!F:([\w-]+)!|!W:(\d+(?:\.\d+)?[sf])!|\\012|\\00([34])\\([0-7]{3})\\([0-7]{3})|\\006\\([0-7]{3})/g;
 for(const m of raw.matchAll(token)){
  text+=raw.slice(pos,m.index);pos=m.index+m[0].length;
  const at=text.length;
  if(m[3]){
   if(m[1]==='%t'||m[1]==='%f')controls.push({type:m[1]==='%t'?'speed':'font',ref:m[3],at});
   else{
    const format=m[1]||(m[2]==='#'?'%c':'');
    for(let j=controls.length-1;j>=0&&controls[j].at===at;j--)controls[j].beforeRef=true;
    refs.push({start:at,end:at,ref:m[3],...(format&&{format})});
   }
  }else if(m[4])controls.push({type:'speed',value:m[4],at});
  else if(m[5])controls.push({type:'font',value:m[5],at});
  else if(m[6])controls.push({type:'pause',value:m[6],at});
  else if(m[7]){
   const relative=m[7]==='4',coord=s=>{const n=parseInt(s,8);return relative&&n>127?n-256:n;};
   controls.push({type:'cursor',relative,x:coord(m[8]),y:coord(m[9]),at});
  }else if(m[10])controls.push({type:'wait',mask:parseInt(m[10],8),at});
  else text+='\n';
 }
 text+=raw.slice(pos);
 if(args.closeWhen==='key')controls.push({type:'wait',at:text.length,...(args.closeButton&&{button:args.closeButton})});
 if(args.closeWhen==='text'&&Number.isInteger(args.closeDelayFrames)&&args.closeDelayFrames>0)
  controls.push({type:'pause',at:text.length,frames:args.closeDelayFrames});
 return {text,page:true,role:'body',...(Object.keys(window).length&&{window}),
  ...(typeof args.avatarId==='string'&&args.avatarId&&{face:{id:args.avatarId}}),
  ...(refs.length&&{refs}),...(controls.length&&{controls})};
}
// A menu writes a variable. Only the immediately following test of the same
// variable can connect its value to a literal scene-switch command.
function destination(next,variable,value){
 if(variable==null||!next?.args||next.args.__comment)return;
 const a=next.args;
 let arm;
 if(next.command==='EVENT_IF'&&a.condition?.type==='variable'&&a.condition.value===variable)arm=value?'true':'false';
 if(next.command==='EVENT_SWITCH'&&a.variable===variable&&Number.isInteger(a.choices)&&a.choices<=16){
  arm='false';
  for(let i=0;i<a.choices;i++){
   const test=a['value'+i];
   if(test?.type!=='number')return;
   if(test.value===value){arm='true'+i;break;}
  }
 }
 if(!arm||arm==='false'&&a.__disableElse)return;
 const first=next.children?.[arm]?.[0];
 if(first?.command==='EVENT_SWITCH_SCENE'&&!first.args?.__comment&&typeof first.args?.sceneId==='string')return first.args.sceneId;
}
function script(events,name){
 const model={name,records:[],choices:[]};
 function walk(list,prefix,depth,conditional=false){
  if(depth>48||!Array.isArray(list))return;
  let after=-1;
  for(const [i,event] of list.entries()){
   if(!/^EVENT_/.test(event?.command)||event.args?.__comment)continue;
   const pos=prefix+i,a=event.args||{};
   if(event.command==='EVENT_TEXT'){
    const pages=Array.isArray(a.text)?a.text:[a.text];
    for(const [j,page] of pages.entries()){
     if(typeof page!=='string')continue;
     const {text,...fields}=dialogue(page,a);
     if(conditional)fields.conditional=true;
     if(text.trim())after=add(model,pos+'.'+j,'unknown',text,fields).index;
     else if(fields.refs?.length)add(model,pos+'.'+j,'template','',{...fields,role:'template'});
    }
   }else if(event.command==='EVENT_CHOICE'||event.command==='EVENT_MENU'){
    const binary=event.command==='EVENT_CHOICE',count=binary?2:a.items,rows=[];
    if(!Number.isInteger(count)||count<1||count>8)continue;
    // textChoice/textMenu place the overlay in tile coordinates. These
    // are not a pixel layout or the position of the preceding message.
    const narrow=!binary&&a.layout==='menu';
    const lines=binary?[a.trueText,a.falseText].reduce((n,s)=>n+String(s||'').split('\n').length,0)
     :narrow?count:Math.min(count,4);
    const h=lines+2;
    const window={type:'menu',unit:'tile',x:narrow?10:0,y:18-h,w:narrow?10:20,h};
    for(let j=1;j<=count;j++){
     const raw=binary?(j===1?a.trueText:a.falseText):a['option'+j];
     if(typeof raw!=='string')continue;
     const {text,refs,controls}=dialogue(raw,{});
     if(!text.trim())continue;
     const selection=j===count&&(binary||a.cancelOnLastOption)?0:j;
     const target=destination(list[i+1],a.variable,selection);
     rows.push(add(model,pos+'.'+j,'choice',text,{selection,window,...(refs&&{refs}),...(controls&&{controls}),
      ...(target&&{target}),...(conditional&&{conditional:true})}));
    }
    addGroup(model,after,rows);
   }
   for(const [arm,child] of Object.entries(event.children||{})){
    if(arm==='false'&&a.__disableElse)continue;
    if(event.command==='EVENT_SWITCH'&&/^true\d+$/.test(arm)&&Number(arm.slice(4))>=a.choices)continue;
    walk(child,pos+'.'+arm+'.',depth+1,conditional||event.command==='EVENT_IF'||event.command==='EVENT_SWITCH');
   }
  }
 }
 walk(events,'',0);
 return model;
}
function parse(source,name){
 let doc;try{doc=JSON.parse(source);}catch{return [];}
 const scenes=[];
 function owner(obj,key){
  if(!obj||typeof obj!=='object')return;
  for(const field of ['script','startScript','updateScript','hit1Script','hit2Script','hit3Script','leaveScript','playerHit1Script','playerHit2Script','playerHit3Script']){
   if(!Array.isArray(obj[field]))continue;
   const model=script(obj[field],key+'.'+field);
   if(model.records.length)scenes.push(model);
  }
 }
 if(/\.gbsres$/i.test(name)){
  if(['scene','actor','trigger','script','actorPrefab','triggerPrefab'].includes(doc?._resourceType))owner(doc,name);
 }else{
  if(Array.isArray(doc?.scenes))for(const [i,scene] of doc.scenes.entries()){
   const key=name+'#'+i;
   owner(scene,key);
   for(const kind of ['actors','triggers'])if(Array.isArray(scene?.[kind]))
    scene[kind].forEach((item,j)=>owner(item,key+'.'+kind+j));
  }
  if(Array.isArray(doc?.customEvents))doc.customEvents.forEach((e,i)=>owner(e,name+'#custom'+i));
 }
 return scenes;
}
module.exports={parse};
