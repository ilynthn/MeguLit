// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');
const {phrase,words}=require('./plaintext-markup.cjs');

function inline(raw){
 const p=phrase();
 const pattern=/\\([#@^fopwML!])\{([^}]*)\}|\\n|%\w|\$\d+/g;
 let end=0,window;
 for(const m of raw.matchAll(pattern)){
  p.append(raw.slice(end,m.index));end=m.index+m[0].length;
  const [,op,value]=m;
  if(m[0]==='\\n')p.append('\n');
  else if(!op)p.variable(m[0]);
  else if(op==='#')p.set('color',/^[0-9a-f]{6}$/i.test(value)?'#'+value.toLowerCase():null);
  else if(op==='@'&&/^!?\d+$/.test(value))p.set('size',value.replace('!',''));
  else if(op==='^'){
   // The ruby pen is saved at the last glyph, not at the last word.
   const glyph=/.$/u.exec(p.text)?.[0];
   if(glyph)p.reading(p.text.length-glyph.length,value);
  }else if(op==='f')p.set('font',value);
  else if(op==='o')p.set('outline',value==='+'?'true':'false');
  else if(op==='w'&&/^\d+(?:\.\d+)?$/.test(value))p.control('pause',{value:value+'s'});
  else if(op==='L')p.set('lineHeight',value);
  else if((op==='p'||op==='M')&&/^-?\d+,\s*-?\d+$/.test(value)){
   const [x,y]=value.split(',').map(Number);
   if(op==='p'&&!p.text)window={type:'custom',x,y};
   p.control(op==='p'?'cursor':'margin',{x,y});
  }
 }
 p.append(raw.slice(end));
 return {...p.done(),...(window&&{window})};
}
function options(model,after,pos,command,args){
 const rows=[],legacy=command==='select',masked=command.startsWith('m'),width=masked?3:2;
 if(legacy&&args.length!==6)return;
 const n=legacy?3:Math.min(10,Math.floor(args.length/width));
 for(let i=0;i<n;i++){
  const base=i*width+Number(masked);
  const target=args[legacy?i:base].replace(/^l\d+=/,'');
  const content=inline(args[legacy?3+i:base+1].replace(/^t\d+=/,''));
  if(!content.text||!target)continue;
  const state=masked?{conditional:true,condition:args[i*width]+' != 0'}:{};
  rows.push(add(model,pos+'.'+i,'choice','',{...content,...state,target}));
 }
 addGroup(model,after,rows);
}
function parse(source,name){
 const model={name,records:[],choices:[]};
 let pending=null,after=-1;
 const flush=()=>{
  if(!pending)return;
  const {pos,raw,speaker,voice,kind}=pending;
  pending=null;
  const fields=inline(raw);
  if(!fields.text&&!fields.refs)return;
  if(speaker){
   if(/^%[a-z]$/.test(speaker))fields.speakerRef=speaker;
   else fields.speaker=speaker;
  }
  // The middle operand identifies the clip. The first operand is only
  // the displayed name, which can be masked or entirely different.
  if(voice)fields.voice=voice;
  const row=add(model,pos,fields.text?kind:'template','',fields);
  if(fields.text)after=row.index;
 };
 for(const [i,raw] of source.split(/\r?\n/).entries()){
  let line=raw.trim();
  if(!line||line.startsWith('#')||line.startsWith('using '))continue;
  if(/^\+\w\w\+/.test(line)){
   if(!line.startsWith('+ja+'))continue;
   line=line.slice(4);
  }
  if(line.startsWith('\\')&&!/^\\(?:---|===|n|[#@^fopwML!]\{)/.test(line)){
   line=line.slice(1);
   if(pending){pending.raw+=line;continue;}
  }
  flush();
  if(line==='\\---'||line==='\\==='||line==='@click'||line.startsWith('@wait ')){
   const row=model.records[after];
   if(!row)continue;
   const at=row.text.length,controls=row.controls??=[];
   if(line==='\\===')controls.push({type:'clear',at},{type:'page',at});
   else if(line.startsWith('@wait '))controls.push({type:'pause',value:line.slice(6).trim()+'s',at});
   else controls.push({type:'wait',at});
   continue;
  }
  if(line.startsWith(':')){after=-1;continue;}
  if(line.startsWith('@')){
   const [op,...args]=words(line.slice(1));
   if(/^(?:m?i?choose|select)$/.test(op))options(model,after,i,op,args);
   else if(op==='chapter'&&args[0])add(model,i,'title','',inline(args[0].replace(/^title=/,'')));
   else if(op==='pencil'&&args[1])add(model,i,'ui','',{...inline(args[1].replace(/^text=/,'')),layer:args[0].replace(/^layer=/,'')});
   continue;
  }
  const dialogue=/^\*([^*]+)\*(?:([^*]+)\*)?(.+)$/.exec(line);
  const quoted=/^([^「]+)「(.+)」$/.exec(line);
  if(dialogue)pending={pos:i,kind:'dialogue',speaker:dialogue[1],voice:dialogue[2],raw:dialogue[3]};
  else if(line.startsWith('*'))continue;
  else if(quoted)pending={pos:i,kind:'dialogue',speaker:quoted[1],raw:quoted[2]};
  else pending={pos:i,kind:'narration',raw:line};
 }
 flush();
 return model;
}
module.exports={parse};
