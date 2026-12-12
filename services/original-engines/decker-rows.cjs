// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');
const {phrase}=require('./plaintext-markup.cjs');

// Decker v1 property records and attached Lil scripts. Do not inspect
// program examples stored in editable fields, modules or JS runtimes.
const unescape=s=>s.replace(/\{([lrcs])\}/g,(_,c)=>({l:'{',r:'}',c:':',s:'/'})[c]);
function deck(source,name){
 if(/\.html?$/i.test(name)){
  const m=/<script\b[^>]*\blanguage=["']decker["'][^>]*>([\s\S]*?)<\/script\s*>/i.exec(source);
  if(!m)return;
  source=m[1];
 }
 const lines=source.split(/\r?\n/);
 if(lines.length>120000)return;
 const cards=new Map(),scripts=new Map(),deck=new Map();
 let widgets=0;
 let properties,card,module,dialogizer=false;
 for(let i=0;i<lines.length;i++){
  const line=lines[i];
  if(!line.trim()||line[0]==='#')continue;
  const header=/^\{([a-z]+)(?::(.+))?\}$/.exec(line);
  if(header){
   const [,type,raw]=header,id=raw&&unescape(raw);
   properties=null;
   if(type==='deck')properties=deck;
   else if(type==='card'&&id){
    if(cards.has(id)||cards.size>=4096)return;
    card={id,index:cards.size,properties:new Map(),widgets:new Map()};
    cards.set(id,card);properties=card.properties;
   }else if(type==='widgets')properties=card?.widgets;
   else if(type==='module'){
    module={id,fields:new Map()};properties=module.fields;card=null;
   }else if(type==='contraption')card=null;
   else if(type==='script'){
    const start=++i;
    while(i<lines.length&&lines[i]!=='{end}')i++;
    if(i===lines.length)return;
    const body=unescape(lines.slice(start,i).join('\n'));
    if(id)scripts.set(id,scripts.has(id)?'':body);
    else if(module?.id==='dd'&&module.fields.get('version')===2){
     dialogizer=['open','say','close'].every(key=>new RegExp('^module\\.'+key+'\\s*:\\s*on\\s+','m').test(body));
    }
   }
   continue;
  }
  if(!properties)continue;
  const colon=line.indexOf(':');
  if(colon<1)continue;
  const key=unescape(line.slice(0,colon));
  if(properties===card?.widgets&&++widgets>12000)return;
  try{properties.set(key,JSON.parse(line.slice(colon+1)));}catch{}
 }
 if(deck.get('version')!==1||!cards.size)return;
 return {cards,scripts,deck,dialogizer};
}

function spans(w){
 if(w?.type!=='field'||w.style==='code')return [];
 if(typeof w.value==='string')return [{text:w.value,font:w.font}];
 const {text,font,arg}=w.value||{};
 if(!Array.isArray(text)||!Array.isArray(font)||!Array.isArray(arg)||text.length!==font.length||arg.length!==text.length)return [];
 const out=[];
 for(const [i,s] of text.entries()){
  if(typeof s!=='string'||typeof arg[i]!=='string'||typeof font[i]!=='string')return [];
  if(!arg[i].startsWith('%%IMG'))out.push({text:s,font:font[i]||w.font,link:arg[i]});
 }
 return out;
}
const pair=a=>Array.isArray(a)&&a.length===2&&a.every(Number.isFinite);
function box(id,w){
 const window={id};
 if(pair(w.pos))[window.x,window.y]=w.pos;
 if(pair(w.size))[window.w,window.h]=w.size;
 return window;
}
function pages(parts,split){
 const out=[];
 let p=phrase();
 for(const part of parts){
  const fragments=split?part.text.split('\n\n'):[part.text];
  for(const [i,s] of fragments.entries()){
   if(i){out.push(p.done());p=phrase();}
   if(part.font)p.open('font',part.font);
   let offset=0;
   for(const m of s.matchAll(/%%|%\[([^\]\n]+)\][a-z]/gi)){
    p.append(s.slice(offset,m.index));offset=m.index+m[0].length;
    if(m[1])p.variable(m[1]);
    else p.append('%');
   }
   p.append(s.slice(offset));
   if(part.font)p.close('font');
  }
 }
 out.push(p.done());
 return out;
}
function statements(raw){
 const result=[];
 let quote=false,depth=0,line='';
 for(let i=0;i<raw.length;i++){
  const ch=raw[i];
  if(quote){
   line+=ch;
   if(ch==='\\'&&i+1<raw.length)line+=raw[++i];
   else if(ch==='"')quote=false;
  }else if(ch==='#'){
   const j=raw.indexOf('\n',i);
   i=j<0?raw.length:j-1;
  }else if(ch==='"'){line+=ch;quote=true;}
  else if(ch==='\n'&&!depth){
   if(line.trim())result.push(line.trim());
   line='';
  }else{
   if(ch==='['||ch==='(')depth++;
   if(ch===']'||ch===')')depth--;
   if(depth<0)return [];
   line+=ch;
  }
 }
 if(quote||depth)return [];
 if(line.trim())result.push(line.trim());
 return result;
}
function handler(lines,event){
 const start=lines.findIndex(line=>new RegExp('^on\\s+'+event+'(?:\\s+\\w+)*\\s+do$').test(line));
 if(start<0)return [];
 let nested=0;
 for(let i=start+1;i<lines.length;i++){
  if(lines[i]==='end'){
   if(!nested)return lines.slice(start+1,i);
   nested--;
  }
  if(/^(if|while|each|on)\b/.test(lines[i])&&!/\bend$/.test(lines[i]))nested++;
 }
 return [];
}
function literal(raw){
 try{return JSON.parse(raw.replace(/\n/g,'\\n'));}catch{}
}
function destination(arg,card,cards){
 const count=cards.size;
 if(Number.isInteger(arg)&&arg>=0&&arg<count)return {target:arg,targetKind:'index'};
 if(typeof arg!=='string')return;
 const index=new Map([['Next',(card.index+1)%count],['Prev',(card.index+count-1)%count],['First',0],['Last',count-1]]);
 if(index.has(arg))return {target:index.get(arg),targetKind:'index'};
 if(arg!=='Back'&&cards.has(arg))return {target:arg,targetKind:'label'};
}
function go(line,card,cards,caption){
 const match=/^go\[\s*(me\.text|\d+|"(?:[^"\\]|\\.)*")(?=\s|\])[\s\S]*\]$/.exec(line);
 if(match)return destination(match[1]==='me.text'?caption:literal(match[1]),card,cards);
}

function options(raw){
 if(!raw)return [];
 const labels=[];
 let cursor=0;
 for(const m of raw.matchAll(/"(?:[^"\\]|\\.)*"/g)){
  if(!/^[\s(),]*$/.test(raw.slice(cursor,m.index)))return [];
  const value=literal(m[0]);
  if(typeof value!=='string'||!value.trim())return [];
  labels.push(value);cursor=m.index+m[0].length;
 }
 return /^[\s)]*$/.test(raw.slice(cursor))?labels:[];
}
function dialog(scene,card,path,lines,doc,click){
 const variables=new Map(),context=click?{conditional:true}:{};
 let active=false,style={},menu,branch,nested=0;
 for(const [i,line] of lines.entries()){
  const pos=path+'.'+i;
  if(/^(?:if|elseif|else|end)\b/.test(line)){
   const test=/^(if|elseif)\s+(\w+)\s*~\s*(\d+)$/.exec(line);
   if(line==='end')nested=Math.max(0,nested-1);
   else if(/^if\b/.test(line))nested++;
   branch=test&&nested===1&&menu?.variable===test[2]?menu.rows[Number(test[3])]:null;
   if(branch){
    if(menu.cases.has(branch)){
     delete branch.target;delete branch.targetKind;
     branch=null;
    }else menu.cases.add(branch);
   }
   continue;
  }
  // A later assignment no longer tests this ask's return value.
  if(menu?.variable&&/^(\w+)\s*:/.exec(line)?.[1]===menu.variable)menu=null;
  const jump=go(line,card,doc.cards);
  if(jump&&branch)Object.assign(branch,jump);
  branch=null;
  const set=/^(\w+)\.(size|pos|align|tfont):\s*(.+)$/.exec(line);
  if(set){
   const [,key,field,raw]=set;
   const value=/^-?\d+\s*,\s*-?\d+$/.test(raw)?raw.split(',').map(Number):literal(raw);
   if(!variables.has(key))variables.set(key,{});
   variables.get(key)[field]=nested?undefined:value;
   continue;
  }
  const config=/^dd\.(open|style)\[\s*(?:deck\b\s*)?(\w*)\s*\]$/.exec(line);
  if(config){
   if(config[1]==='open')active=true;
   style={...variables.get(config[2])};
   continue;
  }
  if(!active)continue;
  if(/^dd\.close\[\]$/.test(line)){
   add(scene,pos,'system','',{command:'dd.close',controls:[{at:0,type:'clear'}],...context});active=false;continue;
  }
  const command=/^(?:(\w+):\s*)?dd\.(say|ask)\[\s*("(?:[^"\\]|\\.)*"|[\w]+\.value)\s*([\s\S]*?)\s*\]$/.exec(line);
  if(!command)continue;
  const [,variable,op,arg,rest]=command;
  if(op==='say'&&rest)continue;
  const parts=arg.startsWith('"')?[{text:literal(arg),font:style.tfont}]:spans(card.widgets.get(arg.slice(0,-6)));
  if(!parts.length||typeof parts[0].text!=='string')continue;
  const window=box('dd_overlay',style);
  if(style.pos==='center')window.type='center';
  if(!window.w)delete window.w;
  if(!window.h)delete window.h;
  const info={window,...(style.align&&{align:style.align}),...(nested?{conditional:true}:context)};
  let after=-1;
  for(const [page,content] of pages(parts,op==='say').entries()){
   if(content.text.startsWith('!')){
    add(scene,pos+'.'+page,'system','',{command:'command',argument:content.text.slice(1),...context});continue;
   }
   if(!content.text.trim()&&!content.refs)continue;
   const controls=op==='say'?[{type:'wait',at:content.text.length},{type:'page',at:content.text.length}]:undefined;
   const row=add(scene,pos+'.'+page,content.text.trim()?'unknown':'template','',{...content,...info,role:'body',command:'dd.'+op,controls});
   after=row.index;
  }
  if(op==='ask'){
   const rows=options(rest).map((text,j)=>add(scene,pos+'.o'+j,'choice','',{text,command:'dd.ask',selection:j,...context}));
   menu={variable,rows,cases:new Set()};scene.groups.push({after,rows});
  }
 }
}
function parse(source,name){
 const doc=deck(source,name);
 if(!doc)return [];
 const out=[],cache=new Map();
 function script(id){
  if(id==null)return [];
  const key=String(id);
  if(!cache.has(key))cache.set(key,statements(doc.scripts.get(key)||''));
  return cache.get(key);
 }
 for(const card of doc.cards.values()){
  const scene={name:name+'#'+card.id,records:[],choices:[],groups:[]},nav=[];
  const start=script(card.properties.get('script'));
  if(doc.dialogizer)dialog(scene,card,'view',handler(start,'view'),doc,false);
  for(const [id,w] of card.widgets){
   if(!w||w.show==='none')continue;
   const attached=script(w.script),window=box(id,w);
   if(w.type==='button'&&!w.locked&&w.style!=='invisible'){
    const click=handler(attached,'click');
    const direct=click.length&&click.slice(0,-1).every(s=>/^(?!me\.)\w+\.\w+:\s*"(?:[^"\\]|\\.)*"$/.test(s));
    const dest=direct&&go(click.at(-1),card,doc.cards,w.text);
    if(dest&&typeof w.text==='string'&&w.text.trim())nav.push(add(scene,id,'choice','',{text:w.text,command:'go',window,...dest}));
    if(doc.dialogizer)dialog(scene,card,id,click,doc,true);
   }
   if(w.type!=='field'||!w.locked||w.style==='code')continue;
   const parts=spans(w);
   if(!parts.length)continue;
   const text=parts.map(p=>p.text).join('');
   if(text)add(scene,id,'ui','',{text,window,...(w.align&&{align:w.align})});
   if([attached,start,script(doc.deck.get('script'))].some(s=>handler(s,'link').length))continue;
   for(const [i,part] of parts.entries()){
    const dest=part.link&&destination(part.link,card,doc.cards);
    if(dest&&part.text.trim())nav.push(add(scene,id+'.'+i,'choice','',{text:part.text,command:'link',window,...dest}));
   }
  }
  for(const g of scene.groups)addGroup(scene,g.after,g.rows);
  delete scene.groups;
  addGroup(scene,-1,nav);
  if(scene.choices.length||scene.records.some(r=>r.role==='body'))out.push(scene);
 }
 return out;
}
module.exports={parse};
