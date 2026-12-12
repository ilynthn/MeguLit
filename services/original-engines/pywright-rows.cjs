// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');
const {phrase,words}=require('./plaintext-markup.cjs');

function color(s){
 if(/^\d{3}$/.test(s))return '#'+[...s].map(v=>Math.floor(255*v/9).toString(16).padStart(2,'0')).join('');
 if(/^[0-9a-f]{6}$/i.test(s))return '#'+s.toLowerCase();
}
function inline(raw){
 const p=phrase();
 let end=0,align;
 for(const m of raw.matchAll(/\{([^{}]*)\}/g)){
  p.append(raw.slice(end,m.index));end=m.index+m[0].length;
  const command=m[1].trim();
  if(command==='n')p.append('\n');
  else if(command==='center')align='center';
  else if(command==='c')p.close('color');
  else if(/^c(?:\s|\d)/.test(command)){
   const value=color(command.slice(1).trim());if(value)p.open('color',value);
  }else if(/^\$\w+$/.test(command))p.variable(command.slice(1));
  else if(/^s(?:\s|$)/.test(command))p.control('shake',{value:command.slice(1).trim()});
  else if(/^p\s*\d+$/.test(command))p.control('pause',{frames:Number(command.slice(1))});
  else if(/^spd\s*\d+(?:\.\d+)?$/.test(command))p.control('speed',{value:command.slice(3).trim()});
  else if(command==='next')p.control('advance');
  // sound changes the character-by-character blip. Neither it nor sfx
  // identifies a recorded speaking voice.
 }
 p.append(raw.slice(end));
 return {...p.done(),...(align&&{align})};
}
function parse(source,name){
 const model={name,records:[],choices:[]};
 let after=-1,pending=null,actor={},next,macro=false;
 for(const [pos,raw] of source.split(/\r?\n/).entries()){
  const line=raw.trim();
  if(!line||line.startsWith('#'))continue;
  if(/^macro\b/.test(line))macro=true;
  if(macro){if(line==='endmacro')macro=false;continue;}
  const [op,...args]=words(line);
  if(op==='nt'){
   next=args.length?{speaker:args.join(' ')}:{};
   continue;
  }
  const override=next;next=undefined;
  if(op==='char'){
   const speaker=args.find(s=>s.startsWith('nametag='))?.slice(8);
   const id=args[0];
   actor={...(id&&!id.startsWith('$')&&{speakerId:id}),...(speaker&&{speaker})};continue;
  }
  if(op==='set'&&args[0]==='_speaking')actor={};
  if(op==='label'||op==='goto'||op==='exit'){actor={};after=-1;pending=null;continue;}
  if(op==='list'){pending=[];continue;}
  if(op==='li'&&pending){
   const target=args.at(-1)?.startsWith('result=')?args.pop().slice(7):null;
   const text=args.join(' ');
   if(text)pending.push({pos,text,target:target||text});
   continue;
  }
  if(op==='showlist'&&pending){
   const rows=pending.map(item=>add(model,item.pos,'choice','',{text:item.text,target:item.target}));
   addGroup(model,after,rows);pending=null;continue;
  }
  if(op==='textblock'){
   const coords=args.splice(0,4).map(Number);
   if(coords.length!==4||!coords.every(Number.isFinite))continue;
   const [x,y,w,h]=coords,fields={window:{type:'custom',x,y,w,h}};
   while(/^(?:name|color)=/.test(args[0])){
    const arg=args.shift();
    if(arg.startsWith('color='))fields.color=color(arg.slice(6));
   }
   if(args.length)add(model,pos,'ui','',{...fields,text:args.join(' ')});
   continue;
  }
  const text=/^"(.*)"$/.exec(line)?.[1]??/^textbox\s+(.+)$/.exec(line)?.[1];
  if(!text)continue;
  const fields=inline(text);
  const who=override??actor;
  if(fields.text)after=add(model,pos,who.speaker||who.speakerId?'dialogue':'unknown','',{role:'body',...who,...fields}).index;
  else if(fields.refs)add(model,pos,'template','',{...who,...fields});
  if(override)actor={};
 }
 return model;
}
module.exports={parse};
