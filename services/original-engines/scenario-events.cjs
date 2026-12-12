// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');

// The original-text index counts displayed lines. The semantic model also
// counts speaker and option rows, so its "after" must use the record index.
// targetKind identifies the address space: "byte" in the decoded script,
// "index" in this event's command list, "label" for a named destination.
// Dynamic branches have neither a target nor a targetKind.
function scenario(name, targetKind, {decoded=false}={}){
 const lines=[],who=[],voices=[],choices=[];
 const model=name?{name,records:[],choices:[]}:null;
 let after=-1;
 // Readers that already expanded their own escapes own all visible text,
 // including nameplates and choices. A literal backslash must survive.
 function record(pos,kind,text,fields={}){
  return decoded||fields.text!=null ? add(model,pos,kind,'',{text,...fields}) : add(model,pos,kind,text,fields);
 }
 function message(pos,text,speaker='',voice=null,fields={}){
  if(!text){
   // A variable-only message has an address, but no literal that can
   // identify it in the hook. Never advance the dialogue cursor for it.
   if(model&&fields.kind==='template'&&fields.refs?.length)add(model,pos,'template','',fields);
   return;
  }
  lines.push(text);who.push(speaker);voices.push(voice);
  if(!model)return;
  if(speaker)record(pos+'.name','speaker-name',speaker);
  after=record(pos,speaker||fields.speakerRef?'dialogue':'narration',text,{
   ...(speaker&&{speaker}),...(voice&&{voice}),...fields,
  }).index;
 }
 function select(pos,options){
  if(!options.length)return;
  const labels=options.filter(o=>o.role!=='branch').map(o=>o.text);
  if(labels.length)choices.push({after:lines.length-1,options:labels});
  if(!model)return;
  const rows=options.map(({text,...fields},i)=>record(pos+'.'+i,fields.role==='branch'?'unknown':'choice',text,
   {...fields,...(fields.target!=null&&targetKind&&{targetKind})}));
  addGroup(model,after,rows.filter(row=>row.role!=='branch'));
 }
 function result(){
  return {lines,anchors:[],...(who.some(Boolean)&&{who}),...(voices.some(Boolean)&&{voices}),
   ...(choices.length&&{choices}),...(model&&{model})};
 }
 return {message,select,result};
}
// Unresolved substitutions occupy a zero-width slot in the literal text.
// The synchronizer expands its range only after observing an actual value.
function substitutions(source, pattern){
 const refs=[],controls=[];
 let text='',at=0;
 for(const m of source.matchAll(pattern)){
  text+=source.slice(at,m.index);
  if(m[1]===undefined)controls.push({at:text.length,type:'break'});
  else {
   // A line break immediately before a name shares its offset with one
   // immediately after it until the observed name fills this slot.
   for(let i=controls.length-1;i>=0&&controls[i].at===text.length;i--)controls[i].beforeRef=true;
   refs.push({start:text.length,end:text.length,ref:m[1]});
  }
  at=m.index+m[0].length;
 }
 return {text:text+source.slice(at),...(refs.length&&{refs}),...(controls.length&&{controls})};
}
function semanticReader(engine,read){
 return {
  semanticSources:engine.sources,
  semanticScenes:dir=>engine.scenes(dir).map(s=>read(s.read(),s.name)).filter(s=>s?.records.length),
 };
}
module.exports={scenario,substitutions,semanticReader};
