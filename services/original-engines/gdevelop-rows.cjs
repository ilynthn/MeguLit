// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path').posix;
const {add,addGroup,rendered}=require('./semantic-rows.cjs');

// Project files retain the event graph. Exported layouts instead call the
// Dialogue Tree extension from generated code. Both use a JSON resource name.
function actions(events,names,depth=0){
 if(depth>64||!Array.isArray(events))return;
 for(const event of events){
  if(event?.disabled)continue;
  if(Array.isArray(event?.actions))for(const a of event.actions){
   if(a?.type?.value!=='DialogueTree::LoadDialogueFromJsonFile'||a.disabled)continue;
   const resource=a.parameters?.[1];
   if(typeof resource==='string')names.add(resource);
  }
  actions(event?.events,names,depth+1);
 }
}
function calls(code,names){
 const t=[];
 require('./webbundle.cjs').jsStrings(code,t);
 for(let i=0;i<t.length;i++){
  if(t[i]!=='gdjs'||t[i+1]!=='.'||t[i+2]!=='dialogueTree'||t[i+3]!=='.'||t[i+4]!=='loadFromJsonFile')continue;
  if(t[i+5]!=='('||typeof t[i+6]!=='string'||t[i+7]!==','||!t[i+8]?.text)continue;
  if(t[i+9]===','||t[i+9]===')')names.add(t[i+8].text);
 }
}
function load(entry){
 let source=entry.read().toString('utf8').trim();
 if(/\.js$/i.test(entry.name)){
  if(!/^gdjs\.projectData\s*=/.test(source))return;
  source=source.replace(/^gdjs\.projectData\s*=\s*/,'').replace(/;\s*gdjs\.runtimeGameOptions\s*=[\s\S]*$/,'').replace(/;\s*$/,'');
 }
 return JSON.parse(source);
}
function files(_dir,es){
 const byName=new Map(es.map(e=>[e.name,e])),used=new Map();
 for(const project of es){
  const exported=/(?:^|\/)data\.js$/i.test(project.name);
  if(!exported&&(!/\.json$/i.test(project.name)||!/"gdVersion"\s*:/.test(project.head(512).toString('utf8'))))continue;
  let doc;try{doc=load(project);}catch{continue;}
  if(!Array.isArray(doc?.layouts)||!Array.isArray(doc.resources?.resources))continue;
  const names=new Set(),dir=path.dirname(project.name);
  for(const group of [doc.layouts,doc.externalEvents])if(Array.isArray(group))
   for(const layout of group)actions(layout?.events,names);
  const inputs=[project];
  if(exported)for(const e of es){
   if(path.dirname(e.name)!==dir||!/^code\d+\.js$/i.test(path.basename(e.name)))continue;
   try{calls(e.read().toString('utf8'),names);inputs.push(e);}catch{}
  }
  for(const resource of doc.resources.resources){
   if(resource?.kind!=='json'||!names.has(resource.name)||typeof resource.file!=='string')continue;
   const target=byName.get(path.join(dir,resource.file.replaceAll('\\','/')));
   if(!target)continue;
   for(const input of inputs)used.set(input.name,{...input,dependency:true});
   used.set(target.name,target);
  }
 }
 return [...used.values()];
}
function format(s){
 return s.replace(/\[(\/?(?:b|u|i|color|size)(?:=[^\]]+)?)\]/gi,'<$1>');
}
function parse(source,name){
 let nodes;try{nodes=JSON.parse(source);}catch{return [];}
 if(!Array.isArray(nodes))return [];
 const scenes=[];
 for(const node of nodes){
  if(typeof node?.title!=='string'||!node.title||typeof node.body!=='string')continue;
  const model={name:name+'#'+node.title,records:[],choices:[]};
  const conditions=[];
  let after=-1,options=[];
  function flush(){addGroup(model,after,options);options=[];}
  for(const [pos,raw] of node.body.split(/\r?\n/).entries()){
   if(/^\s*\/\//.test(raw))continue;
   let text='',at=0,flags;
   const controls=[];
   function append(s){
    if(!flags&&s.trim())flags=conditions.length?{conditional:true,...(conditions.length===1&&conditions[0]&&{condition:conditions[0]})}:{};
    text+=s;
   }
   for(const m of raw.matchAll(/<<(.+?)>>/g)){
    append(raw.slice(at,m.index));at=m.index+m[0].length;
    const [,cmd,arg]=/^(\w+)\s*(.*)$/.exec(m[1].trim())||[];
    if(cmd==='if')conditions.push(arg);
    else if(cmd==='elseif'&&conditions.length)conditions[conditions.length-1]=arg;
    else if(cmd==='endif')conditions.pop();
    else if(cmd==='else'&&conditions.length)conditions[conditions.length-1]=null;
    // The wait command is applied only by projects that enable clipping
    // and process dialogue commands. Keep its position and this uncertainty.
    else if(cmd==='wait'&&/^\d+$/.test(arg)){
     const offset=rendered(format(text.trimStart())+'x').text.length-1;
     controls.push({type:'pause',at:offset,value:arg+'ms',conditional:true});
    }
   }
   append(raw.slice(at));
   const found=[...text.matchAll(/\[\[([^\[\]|]+)\|([^\[\]|]+)\]\]/g)];
   const body=text.replace(/\[\[[^\[\]]*\]\]/g,'').trim();
   if(body){
    flush();
    const row=add(model,pos,'unknown',format(body),{role:'body',...flags});
    if(controls.length)row.controls=controls.map(c=>({...c,at:Math.min(c.at,row.text.length)}));
    after=row.index;
   }
   for(const [i,m] of found.entries()){
    const label=m[1].trim(),target=m[2].trim();
    if(label&&target)options.push(add(model,pos+'.'+i,'choice',format(label),{target,...flags}));
   }
  }
  flush();if(model.records.length)scenes.push(model);
 }
 return scenes;
}
module.exports={files,parse};
