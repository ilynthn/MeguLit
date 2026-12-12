// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add}=require('./semantic-rows.cjs');
const effects={wvy:'wave',shk:'shake',rbw:'rainbow'};

function dialog(source){
 const active=[],ranges=[],controls=[],refs=[];
 let text='',depth=0,quote=false,start=0;
 function close(index){
  const item=active.splice(index,1)[0];
  if(text.length>item.start)ranges.push({type:item.type,value:item.value,start:item.start,end:text.length});
 }
 function command(s){
  if(s==='br'){text+='\n';return;}
  if(s==='pg'){controls.push({type:'page',at:text.length});return;}
  const print=/^(?:say|print)\s+("(?:\\.|[^"\\])*"|[A-Za-z_]\w*)$/.exec(s);
  if(print){
   if(print[1].startsWith('"')){try{text+=JSON.parse(print[1]);}catch{}}
   else{
    for(let i=controls.length-1;i>=0&&controls[i].at===text.length;i--)controls[i].beforeRef=true;
    refs.push({ref:print[1],start:text.length,end:text.length});
   }
   return;
  }
  const tag=/^(\/?)(wvy|shk|rbw|clr[1-3]?)(?:\s+(\d+))?$/.exec(s);
  if(!tag)return; // item, blip and other actions are not literal dialogue
  const id=tag[2],index=active.findLastIndex(e=>e.id===id);
  if(tag[1]||id!=='clr'&&index>=0){
   if(index>=0)close(index);
  }else if(id!=='clr'||tag[3]!=null){
   active.push({id,type:effects[id]||'palette',value:tag[3]||id[3]||'true',start:text.length});
  }
 }
 for(let i=0;i<source.length;i++){
  const c=source[i];
  if(!depth&&c!=='{'){text+=c;continue;}
  if(quote&&c==='\\'){i++;continue;}
  if(c==='"')quote=!quote;
  if(quote)continue;
  if(c==='{'){
   if(depth===0)start=i+1;
   depth++;
  }else if(c==='}'){
   depth--;
   if(!depth)command(source.slice(start,i).trim());
  }
 }
 while(active.length)close(active.length-1);
 return {text,...(ranges.length&&{effects:ranges}),...(controls.length&&{controls}),...(refs.length&&{refs})};
}
// Bitsy lists choose their own line by state or by a condition. They do not
// present a player menu. Keep each alternative separate, including multiline
// bodies, without trying to run item checks or assign variables.
function alternatives(source){
 const block=/^\s*\{(sequence|cycle|shuffle)?[ \t]*\n([\s\S]+)\n\s*\}\s*$/.exec(source);
 if(!block)return [{raw:source}];
 const items=[];
 let columns=0;
 for(const line of block[2].split('\n')){
  const head=/^([ \t]*)-[ \t](.*)$/.exec(line);
  if(head&&(!columns||columns===head[1].length+2)){
   columns=head[1].length+2;
   if(block[1])items.push({raw:head[2],conditional:true});
   else{
    const condition=/^(.+?)\s*\?\s*$/.exec(head[2])?.[1]?.trim();
    if(!condition)return [];
    items.push({raw:'',conditional:true,...(condition!=='else'&&{condition})});
   }
   continue;
  }
  if(!line.trim())continue;
  if(!columns||line.length<columns||line.slice(0,columns).trim())return [];
  const item=items.at(-1);
  item.raw+=(item.raw?'\n':'')+line.slice(columns);
 }
 return items;
}
function parse(source,name){
 if(/\.html?$/i.test(name)){
  const data=/<script\b[^>]*\bbitsyGameData\b[^>]*>([\s\S]*?)<\/script>/i.exec(source);
  if(!data)return [];
  source=data[1];
 }
 const lines=source.trimStart().replace(/\r/g,'').split('\n');
 const links=new Map(),dialogs=[];
 let i=0,title='';
 function body(){
  if(lines[i]?.trim()!=='"""')return lines[i++]||'';
  const start=++i;
  while(i<lines.length&&lines[i].trim()!=='"""')i++;
  return i<lines.length?lines.slice(start,i++).join('\n'):'';
 }
 if(!/^(?:DLG|SPR|ROOM|ITM|TIL)\s|^#/.test(lines[0]))title=body();
 while(i<lines.length){
  if(!lines[i].trim()){i++;continue;}
  const header=/^(DLG|SPR|ITM)\s+(\S+)/.exec(lines[i++]);
  if(header?.[1]==='DLG')dialogs.push({id:header[2],source:body()});
  // DLG inside SPR or ITM links to a definition; NAME is an editor
  // identifier. Neither is a script to display as a character's name.
  while(i<lines.length&&lines[i].trim()){
   const ref=/^DLG\s+(\S+)/.exec(lines[i++]);
   if(ref&&header&&header[1]!=='DLG'){
    const actor=header[1]==='SPR'?header[2]:null;
    links.set(ref[1],links.has(ref[1])?null:actor);
   }
  }
 }
 const scenes=[];
 for(const entry of dialogs){
  const model={name:name+'#'+entry.id,records:[],choices:[]};
  const actor=links.get(entry.id);
  for(const [i,{raw,...branch}] of alternatives(entry.source).entries()){
   const {text,...fields}=dialog(raw);
   if(!text.trim()&&!fields.refs)continue;
   if(!scenes.length&&!model.records.length&&title)add(model,'title','title',dialog(title).text);
   const body=!!text.trim();
   add(model,i,body?'unknown':'template',text,{role:body?'body':'template',...(actor&&{speakerId:actor}),...branch,...fields});
  }
  if(model.records.length)scenes.push(model);
 }
 return scenes;
}
module.exports={parse};
