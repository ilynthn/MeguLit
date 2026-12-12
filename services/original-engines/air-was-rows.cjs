// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');
const {substitutions}=require('./scenario-events.cjs');
const {clean}=require('./voice-ref.cjs');
const utf8=new TextDecoder('utf-8',{fatal:true});
const anchor=/^__[\w-]+$/;
const fields=s=>substitutions(s,/\$\{([A-Za-z_]\w*)\}/g);
const string=v=>typeof v==='string'?v:'';
const target=v=>typeof v==='string'&&anchor.test(v)?{target:v,targetKind:'label'}:{};
const stage=new Set(['image','alphafade','se','soundfade','sestop','wait','alphamask','sound','effect',
 'screeneffect','effectcommand','mosaic','colorflush','particle','movie','zoom','layervisible',
 'if','else','endif','select','selectlabel','endselect','params','call']);

function guard(args){
 if(!Array.isArray(args?.query)||!['and','or'].includes(args.type))return;
 const tests=[];
 for(const q of args.query){
  if(!/^[A-Za-z_]\w*$/.test(string(q?.name))||!['=','==','!='].includes(q.exp)||
     !['string','number','boolean'].includes(typeof q.value))return;
  tests.push(q.name+' '+q.exp+' '+JSON.stringify(q.value));
 }
 return tests.join(args.type==='and'?' && ':' || ');
}

function timeline(name,rows){
 if(!anchor.test(rows[0]?.trimEnd()))return;
 const scene={name,records:[],choices:[]},stack=[];
 const control=/(?:^|[\\/])ctrl_/i.test(name);
 let menu,after=-1,context={};
 function branch(){
  if(!stack.length){context={};return;}
  const condition=stack.every(Boolean)?stack.map(s=>'('+s+')').join(' && '):'';
  context={conditional:true,...(condition&&{condition})};
 }
 function body(line,text,args){
  if(control||args===null)return;
  const content=fields(text);
  if(args&&args.target!=='textMain'){
   if(string(args.target))add(scene,line,'ui','',{...content,...context,window:{id:args.target}});
   return;
  }
  const label=string(args?.label), speakerRef=/^\$\{([A-Za-z_]\w*)\}$/.exec(label)?.[1];
  const speaker=/\$\{/.test(label)?'':label;
  const voice=clean(string(args?.voiceFile));
  let kind=label?'dialogue':voice?'unknown':'narration';
  if(!content.text.trim()){
   if(!content.refs)return;
   kind='template';
  }
  if(speaker)add(scene,line+'.name','speaker-name',speaker,context);
  const row=add(scene,line,kind,'',{...content,...context,...(kind==='unknown'&&{role:'body'}),
   ...(args&&{command:'message',window:{id:args.target}}),...(speaker&&{speaker}),...(speakerRef&&{speakerRef}),
   ...(voice&&{voice}),...(string(args?.faceFile)&&{face:args.faceFile})});
  if(kind!=='template')after=row.index;
 }

 let message;
 for(let i=0;i<rows.length;i++){
  const line=rows[i];
  if(/^\t　*\S/u.test(line)){
   const pos=i,block=[line.slice(1)];
   while(i+1<rows.length&&/^\t　*\S/u.test(rows[i+1]))block.push(rows[++i].slice(1));
   body(pos,block.join('\n'),message);
   message=undefined;
   continue;
  }
  if(!line.trim()||line.startsWith('//'))continue;
  if(anchor.test(line.trimEnd())){
   menu=message=undefined;
   add(scene,i,'system','',{command:'label',label:line.trimEnd()});
   continue;
  }
  const m=/^@@(\w+)(.*)$/.exec(line);if(!m)continue;
  const op=m[1];
  let args;
  if(m[2])try{args=JSON.parse(m[2]);}catch{}
  // A malformed message or an unknown command may own an indented
  // argument block. Never let it inherit a prior speaker or voice.
  message=stage.has(op)?undefined:null;
  if(op==='message'){
   message=args&&typeof args==='object'?args:null;
  }else if(op==='if'){
   if(stack.length>=64)return;
   stack.push(guard(args));branch();
  }else if(op==='else'&&stack.length){
   const test=stack.pop();stack.push(test?'!('+test+')':undefined);branch();
  }else if(op==='endif'){
   stack.pop();branch();
  }else if(op==='select'&&!control&&args){
   menu=[];
  }else if(op==='selectlabel'&&menu&&string(args?.label)){
   const label=fields(args.label);
   if(label.text.trim()||label.refs)menu.push({i,fields:{...label,...context,...target(args.call)}});
  }else if(op==='endselect'&&menu){
   addGroup(scene,after,menu.map(v=>add(scene,v.i,'choice','',v.fields)));
   menu=undefined;
  }else if(op==='call'&&args){
   add(scene,i,'system','',{command:op,...context,...target(args.id),
    ...(typeof args.clearAfter==='boolean'&&{clearAfter:args.clearAfter})});
  }else if(op==='params'&&args?.parameter&&typeof args.parameter==='object'){
   add(scene,i,'system','',{command:op,...context,parameter:args.parameter,
    ...(typeof args.global==='boolean'&&{global:args.global})});
  }else if(op==='wait'&&Number.isFinite(args?.time)){
   add(scene,i,'system','',{command:op,...context,controls:[{type:'pause',at:0,value:args.time,
    ...(typeof args.force==='boolean'&&{force:args.force})}]});
  }
 }
 return scene;
}

// The package has separate scripts for route controllers and menus.
// Keep the controller calls, but import only referenced SYS labels.
function models(files){
 const scenes=[],targets=new Set();
 let system;
 for(const file of files){
  const basename=file.name.split(/[\\/]/).at(-1);
  if(!/^[\w-]+\.was$/i.test(basename)||/^(?:menu|config)\./i.test(basename))continue;
  let rows;
  try{
   const bytes=file.read();
   if(bytes.length>4*1024*1024)continue;
   rows=utf8.decode(bytes).split(/\r?\n/);
  }catch{continue;}
  if(/^sys\.was$/i.test(basename)){system={name:file.name,rows};continue;}
  const scene=timeline(file.name,rows);
  if(!scene?.records.length)continue;
  for(const r of scene.records)if(r.target)targets.add(r.target);
  scenes.push(scene);
 }
 if(system){
  const s={name:system.name,records:[],choices:[]};
  for(const [i,row] of system.rows.entries()){
   const label=row.trimEnd();
   if(targets.has(label))add(s,i,'system','',{command:'label',label});
  }
  if(s.records.length)scenes.push(s);
 }
 return scenes;
}
const parse=(bytes,name)=>models([{name,read:()=>bytes}])[0]||null;
module.exports={models,parse};
