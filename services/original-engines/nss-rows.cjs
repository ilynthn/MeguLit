// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// N2System NSS grammar. See NitroSharp.NsScript / Syntax and the VM's
// CreateWindow and CreateChoice arguments. A case tests an entity path,
// not a caption. Only an unconditional leading call supplies a target.
function quoted(s,i){
 for(i++;i<s.length;i++){
  if(s[i]==='\\')i++;
  else if(s[i]==='"')return i+1;
 }
 return s.length;
}
function trivia(s,i){
 if(s.startsWith('//',i)){
  const m=/[\r\n]/g;
  m.lastIndex=i+2;
  return m.exec(s)?.index??s.length;
 }
 if(s.startsWith('/*',i)){
  const end=s.indexOf('*/',i+2);
  return end<0?s.length:end+2;
 }
 return i;
}
function codeEnd(s,i){
 let depth=1;
 while(i<s.length){
  const skip=trivia(s,i);
  if(skip>i){i=skip;continue;}
  if(s[i]==='"'){i=quoted(s,i);continue;}
  const ch=s[i++];
  if(ch==='{')depth++;
  if(ch==='}'&&!--depth)return i;
 }
 return i;
}
function block(s,i){
 let source='',start=i;
 const literals=[];
 while(i<s.length){
  // An inner <pre> is literal text, including tags, newlines and braces.
  // Hide it from both tokenizers until this precise position is rendered.
  if(s[i]==='<'&&s.slice(i,i+5).toLowerCase()==='<pre>'){
   const end=/<\/pre>/ig;
   end.lastIndex=i+5;
   const close=end.exec(s);
   if(!close)return null;
   source+=s.slice(start,i)+'<\0'+literals.length+'>';
   literals.push(s.slice(i+5,close.index).replace(/\r\n?/g,'\n'));
   i=start=end.lastIndex;
   continue;
  }
  if(s[i]==='{'){
   // Inside PRE a brace delimits executable statements. Never let a
   // literal from that code become part of the surrounding dialogue.
   source+=s.slice(start,i)+'\n\n';
   i=start=codeEnd(s,i+1);
   continue;
  }
  if(s.startsWith('//',i)){i=trivia(s,i);continue;}
  if(s[i]==='<'&&s.slice(i,i+6).toLowerCase()==='</pre>')return {source:source+s.slice(start,i),literals,end:i+6};
  i++;
 }
 return null;
}

function syntax(source){
 // A source string cannot supply the private literal marker.
 if(source.includes('\0'))return null;
 const root=[],stack=[root];
 let head='',i=0;
 while(i<source.length){
  const skip=trivia(source,i);
  if(skip>i){head+=' ';i=skip;continue;}
  const body=stack.at(-1),ch=source[i];
  if(ch==='"'){
   const end=quoted(source,i);
   head+=source.slice(i,end);
   i=end;
   continue;
  }
  if(ch==='<'&&/^<PRE[ \t>]/i.test(source.slice(i,i+5))&&!head.trim()){
   const end=source.indexOf('>',i+4);
   if(end===-1||end-i>256)return null;
   const id=source.slice(i+4,end).trim();
   const result=block(source,end+1);
   if(!result)return null;
   body.push({source:result.source,literals:result.literals,id});
   i=result.end;
   head='';
   continue;
  }
  i++;
  if(ch==='{'){
   if(stack.length>128)return null;
   const contents=[];
   body.push({head:head.trim(),contents});
   stack.push(contents);
   head='';
  }else if(ch==='}'){
   if(stack.length===1)return null;
   stack.pop();
   head='';
  }else if(ch===';'){
   if(head.trim())body.push({head:head.trim()});
   head='';
  }else head+=ch;
 }
 return stack.length===1?root:null;
}

function target(head){
 const m=/^call_scene\s+((?:@->|[\w./-]+\.nss->)?[\p{L}\w.-]+)$/u.exec(head)||
  /^call_chapter\s+([\p{L}\w./-]+\.nss)$/u.exec(head);
 return m?.[1];
}
function selection(items,defined){
 const options=[];
 for(const section of items){
  const path=/^case\s+([^\s:;{}"'()$%]+)\s*:?$/.exec(section.head)?.[1];
  if(!section.contents||!path||!defined.has(path))continue;
  const first=section.contents[0],label=first&&!first.contents&&target(first.head);
  options.push({role:'branch',text:'',selection:path,...(label&&{target:label,targetKind:'label'})});
 }
 return options;
}

// Scope facts to a linear run. No coordinate is borrowed from another
// subroutine, a dynamic expression, or a window before an intervening call.
function blocks(source){
 const tree=syntax(source.replace(/\0+$/,''));
 if(!tree)return [];
 const out=[];
 function walk(body){
  const windows=new Map(),choices=new Set();
  for(const item of body){
   const {head,contents,id}=item;
   if(item.source!=null){
    const window=windows.get(id)||id&&{id};
    out.push({source:item.source,literals:item.literals,window});
   }else if(contents){
    if(head==='select'){
     const options=selection(contents,choices);
     if(options.length)out.push({options});
    }
    walk(contents);
    windows.clear();
    choices.clear();
   }else{
    const window=/^CreateWindow\(\s*"([^"]+)"\s*,\s*-?\d+\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*false\s*\)$/.exec(head);
    const entity=/^CreateChoice\(\s*"([^"]+)"\s*\)$/.exec(head);
    if(window){
     const [,ref,x,y,w,h]=window;
     if(+w&&+h&&window.slice(2).every(n=>Number.isSafeInteger(+n)))windows.set(ref,{id:ref,x:+x,y:+y,w:+w,h:+h});
     else windows.delete(ref);
    }else if(entity)choices.add(entity[1]);
    else{
     windows.clear();
     if(!/^(?:CreateColor|CreateTexture|CreateText|Fade)\(/.test(head))choices.clear();
    }
   }
  }
 }
 walk(tree);
 return out;
}

const named={black:'000000',white:'ffffff',whited:'ffffff',gray:'808080',red:'ff0000',green:'008000',blue:'0000ff',yellow:'ffff00'};
function color(value){
 if(!value)return;
 const key=value.toLowerCase();
 if(Object.hasOwn(named,key))return '#'+named[key];
 if(/^#?[\da-f]{1,8}$/.test(key))return '#'+key.replace(/^#/,'').padStart(6,'0').slice(-6);
}
const size=value=>/^\d+$/.test(value)&&+value>0&&+value<65536?String(+value):undefined;
function span(tails,list,start,end,fields){
 const key=fields.type||'color',last=tails[key];
 if(last?.end===start&&Object.keys(fields).every(prop=>last[prop]===fields[prop]))last.end=end;
 else{
  tails[key]={start,end,...fields};
  list.push(tails[key]);
 }
}

// NSS FONT supplies a foreground and a distinct outline colour. SPAN's
// value changes the font size. Ranges use offsets in the rendered text.
function markup(){
 const stack=[];
 let active={},fields={text:''},tails={};
 function set(cmd,attrs){
  if(cmd.startsWith('/')){
   if(stack.at(-1)?.cmd===cmd.slice(1))active=stack.pop().old;
   return;
  }
  if(!['font','span','i'].includes(cmd))return;
  stack.push({cmd,old:active});
  active={...active};
  if(cmd==='i')active.italic=true;
  else if(cmd==='span')active.size=size(attrs.value);
  else{
   active.size=size(attrs.size);
   if(attrs.incolor!=null)active.color=color(attrs.incolor);
   if(attrs.outcolor!=null)active.outline=color(attrs.outcolor);
  }
 }
 function append(text,reading){
  if(!text)return;
  const start=fields.text.length,end=start+text.length;
  fields.text+=text;
  if(reading){
   (fields.ruby??=[]).push([text,reading]);
   (fields.readings??=[]).push({start,end,reading});
  }
  if(active.color)span(tails,fields.colors??=[],start,end,{color:active.color});
  for(const type of ['size','outline','italic']){
   if(active[type])span(tails,fields.effects??=[],start,end,{type,value:String(active[type])});
  }
 }
 function finish(){
  const result=fields;
  fields={text:''};tails={};
  const full=result.effects?.find(e=>e.type==='size'&&!e.start&&e.end===result.text.length);
  if(full)result.size=Number(full.value);
  return result;
 }
 return {set,append,finish};
}
module.exports={blocks,markup};
