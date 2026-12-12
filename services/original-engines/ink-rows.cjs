// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');
const {substitutions}=require('./scenario-events.cjs');

function writer(name,describe){
 const scene={name,records:[],choices:[]};
 let after=-1,options=[];
 function flush(){addGroup(scene,after,options);options=[];}
 function put(pos,raw,choice,tags){
  if(!raw.trim())return;
  // A host can explicitly turn Ink output and tags into engine commands.
  // Plain Ink has no built-in speaker separators. A colon is ordinary text.
  const {text,...fields}=describe?describe(raw.trim(),!!choice,tags||[]):substitutions(raw.trim(),/\{([A-Za-z_]\w*)\}/g);
  if(!text&&!(describe&&fields.refs?.length))return;
  if(choice)options.push(add(scene,pos,'choice',text,{...choice,...fields}));
  else{
   flush();
   if(fields.speaker)add(scene,pos+'.name','speaker-name',fields.speaker);
   const row=add(scene,pos,'unknown',text,{...(!fields.kind&&{role:'body'}),...fields});
   if(row.kind!=='template')after=row.index;
  }
 }
 return {put,endMenu:flush,finish(){flush();return scene;}};
}
function sourceRows(source,name,describe){
 const scenes=[];
 if(!/^[ \t]*(?:=+\s*[\w.]+|[*+]+\s*[^=]|->\s*[\w.]|(?:VAR|CONST|INCLUDE|LIST|EXTERNAL)\s+)/m.test(source))return scenes;
 function section(key,tokens){
  const out=writer(key,describe);
  function emit(start,end,nesting){
   if(nesting>64)return;
   let line='',glue=false,first,tags=[];
   function flush(){if(line)out.put(first,line,null,tags);line='';glue=false;tags=[];}
   for(let i=start;i<end;){
    const token=tokens[i++];
    if(token.choice){
     flush();
     // Sibling choices form one screen. The text before [ is shared,
     // bracketed text is menu-only, the suffix belongs to the chosen arm.
     const group=[];
     let option=token;
     while(option){
      const from=i;
      while(i<end&&tokens[i].level>token.level)i++;
      if(option.condition!=='false')group.push({option,from,to:i});
      option=i<end&&tokens[i].choice&&tokens[i].level===token.level?tokens[i++]:null;
     }
     for(const {option:o,from,to} of group){
      const next=from<to?tokens[from]:null;
      const target=o.divert||(!next?.choice&&!next?.text&&next?.divert);
      out.put(o.id,o.label,{...(target&&!/^(END|DONE)$/.test(target)&&{target}),
       ...(o.condition&&{conditional:true,condition:o.condition})},o.tags);
     }
     out.endMenu();
     for(const {option:o,from,to} of group){
      if(o.text)out.put(o.id+'.then',o.text,null,o.tags);
      emit(from,to,nesting+1);
     }
     continue;
    }
    let s=token.text;
    if(token.divert)describe?.divert?.(key,token.divert);
    if(!glue&&!s.startsWith('<>'))flush();
    if(!line)first=token.id;
    if(token.tags)tags=tags.concat(token.tags);
    glue=s.endsWith('<>');
    line+=s.replace(/^<>\s*/,'').replace(/\s*<>$/,'');
    if(token.divert)flush();
   }
   flush();
  }
  emit(0,tokens.length,0);
  const model=out.finish();if(model.records.length)scenes.push(model);
 }
 let key=name,tokens=[],helper=false,parent='';
 for(const [id,raw] of source.replace(/\/\*[\s\S]*?\*\//g,s=>s.replace(/[^\n]/g,'')).split(/\r?\n/).entries()){
  let tags;
  let s=raw.trim().replace(/\s+\/\/.*$/,'').trim();
  if(describe){
   const cut=s.search(/(?<![=\\])#/);
   if(cut>=0){tags=s.slice(cut+1).split('#').map(t=>t.trim());s=s.slice(0,cut).trim();}
  }else s=s.replace(/\s+#.*$/,'').trim();
  if(!s||/^(?:\/\/|#|~|VAR\b|CONST\b|INCLUDE\b|LIST\b|EXTERNAL\b)/.test(s))continue;
  const knot=/^=+\s*(?:(function)\s+)?([\w.]+)\s*(?:\([^)]*\)\s*)?=*$/.exec(s);
  if(knot){
   if(describe&&s.startsWith('=='))parent=knot[2]+'.';
   section(key,tokens);tokens=[];key=name+'#'+(describe&&!s.startsWith('==')?parent:'')+knot[2];helper=!!knot[1];continue;
  }
  if(helper||/^(?:=|<-|})/.test(s))continue;
  const divert=/->\s*([\w.]+)\s*$/.exec(s);
  if(divert)s=s.slice(0,divert.index).trim();
  const choice=/^((?:[*+]\s*)+)(?:\([\w.]+\)\s*)?(?:\{([^{}]+)\}\s*)?(.*)$/.exec(s);
  const depth=m=>m[1].replace(/\s/g,'').length;
  const row={id,divert:divert?.[1],tags};
  if(choice){
   // A bare fallback (* ->) has a branch but no visible menu or speech.
   const content=describe&&choice[3]==='->'?'':choice[3];
   const parts=/^([^\[]*)\[([^\]]*)\](.*)$/.exec(content);
   const label=parts?parts[1]+parts[2]:content;
   const text=parts?parts[1]+parts[3]:content;
   tokens.push({...row,choice:true,level:depth(choice),condition:choice[2]?.trim(),label,text});
   continue;
  }
  if(s.startsWith('{')&&!/^\{[A-Za-z_]\w*\}/.test(s))continue;
  const gather=/^((?:-(?!>)\s*)+)(?:\([\w.]+\)\s*)?/.exec(s);
  tokens.push({...row,level:gather?depth(gather):Infinity,text:gather?s.slice(gather[0].length):s});
 }
 section(key,tokens);
 return scenes;
}
function resolve(current,target){
 if(typeof target!=='string'||!target)return;
 if(!target.startsWith('.'))return target;
 // The first parent step leaves the divert/choice object itself.
 const parts=current?current.split('.'):[];
 const path=target.slice(1).split('.');
 if(path[0]==='^')path.shift();
 for(const s of path){
  if(s==='^'){if(!parts.length)return;parts.pop();}
  else parts.push(s);
 }
 return parts.join('.');
}
// A compound choice stores its condition after the final display string.
// Only fold the literal boolean subset. Variables and game calls are unknown.
function visibility(array,i){
 if(array[i-1]!=='/ev')return;
 let start=i-2;
 while(start>=0&&array[start]!=='/str'&&array[start]!=='ev')start--;
 if(start<0)return;
 const stack=[];
 for(let j=start+1;j<i-1;j++){
  const x=array[j];
  if(typeof x==='boolean')stack.push(x);
  else if(x==='!'&&stack.length)stack.push(!stack.pop());
  else if((x==='&&'||x==='||')&&stack.length>=2){
   const b=stack.pop(),a=stack.pop();stack.push(x==='&&'?a&&b:a||b);
  }else return;
 }
 if(stack.length===1)return stack[0];
}
function compiledRows(doc,name,describe){
 if(!Number.isInteger(doc?.inkVersion)||!Array.isArray(doc.root))return [];
 const containers=new Map(),named=new Map(),helpers=new Set(),returns=new Set(),scenes=[];
 const disabled=new Set(),linked=new Set();
 function index(array,path,depth){
  if(depth>96)return;
  containers.set(path,array);
  const prefix=path?path+'.':'';
  for(const [i,e] of array.entries()){
   if(Array.isArray(e))index(e,prefix+i,depth+1);
   else if(e&&typeof e==='object'){
    if(e['f()'])helpers.add(resolve(path,e['f()']));
    if(e['->']&&!e.var)linked.add(resolve(path,e['->']));
    if(e['*']){
     const target=resolve(path,e['*']);
     if(e.flg&1&&visibility(array,i)===false)disabled.add(target);
     else linked.add(target);
    }
    // Newer compilers use a temporary return address instead of f() for
    // text shared by a choice and the branch taken after selecting it.
    if(e.var===true&&e['->']==='$r'&&/(^|\.)s$/.test(path))returns.add(path);
    if(i===array.length-1)for(const [key,child] of Object.entries(e)){
     if(!Array.isArray(child)||key.startsWith('#'))continue;
     named.set(prefix+key,child);
     index(child,prefix+key,depth+1);
    }
   }
  }
 }
 index(doc.root,'',0);
 function scene(root,path){
  const rootName=path?name+'#'+path:name;
  const out=writer(rootName,describe);
  let line='',arg=null,tag=false,evaluation=0,glue=false,newline=false,first='';
  let strings=[],tags=[],tagText='';
  function flush(){if(line)out.put(first,line,null,tags);line='';glue=false;newline=false;tags=[];}
  function text(pos,s,output=false){
   if(evaluation>Number(arg!==null)&&!output)return;
   if(arg!==null){arg+=s;return;}
   if(newline&&!glue)flush();
   if(!line)first=pos;
   line+=glue?s.trimStart():s;
   glue=false;newline=false;
  }
  function walk(array,path,depth,inline=false){
   if(depth>96)return;
   for(const [i,e] of array.entries()){
    const pos=path?path+'.'+i:String(i);
    if(describe&&(e==='#'||typeof e?.['#']==='string')){
     if(newline&&!glue&&line)flush();
     if(e!=='#'){if(!evaluation)tags.push(e['#'].trim());continue;}
     tagText='';
    }
    if(e==='#'){tag=true;continue;}
    if(e==='/#'){
     if(describe&&tag&&!evaluation&&tagText)tags.push(tagText.trim());
     tag=false;continue;
    }
    if(tag){
     if(describe&&tagText!==null)tagText=typeof e==='string'&&e.startsWith('^')?tagText+e.slice(1):null;
     continue;
    }
    if(Array.isArray(e)){walk(e,pos,depth+1,inline);continue;}
    if(e==='ev'){if(!evaluation)strings=[];evaluation++;continue;}
    if(e==='/ev'){if(evaluation>0)evaluation--;if(!evaluation)arg=null;continue;}
    if(e==='str'&&evaluation===1){arg='';continue;}
    if(e==='/str'&&evaluation===1&&arg!==null){strings.push(arg);arg=null;continue;}
    if(e==='<>'){line=line.trimEnd();glue=true;continue;}
    if(e==='\n'){if(!evaluation)newline=true;continue;}
    if(typeof e==='string'&&e.startsWith('^')){text(pos,e.slice(1));continue;}
    if(e==='out'&&evaluation&&array[i-1]?.['VAR?']){
     text(pos,'{'+array[i-1]['VAR?']+'}',true);continue;
    }
    if(e?.['->']&&!e.var&&!inline){
     const target=resolve(path,e['->']);
     if(returns.has(target)){walk(containers.get(target),target,depth+1,true);continue;}
     describe?.divert?.(rootName,target);
    }
    if(inline&&e?.var===true&&e['->']==='$r')return;
    if(e?.['f()']){
     // Choice start content is often factored into a literal helper.
     const body=containers.get(resolve(path,e['f()']));
     if(body?.every(s=>s==null||s==='\n'||typeof s==='string'&&s.startsWith('^')||s?.['#f']!=null))
      text(pos,body.filter(s=>typeof s==='string').map(s=>s.slice(1)).join(''),array[i+1]==='out');
     continue;
    }
    if(typeof e?.['*']==='string'&&Number.isInteger(e.flg)){
     flush();
     const flags=e.flg,n=Number(!!(flags&2))+Number(!!(flags&4));
     if(describe&&flags&8&&(!(flags&1)||visibility(array,i)!==false))describe.divert?.(rootName,resolve(path,e['*']));
     if(n&&strings.length>=n&&!(flags&8)&&(!(flags&1)||visibility(array,i)!==false)){
      const target=resolve(path,e['*']);
      out.put(pos,strings.slice(-n).join(''),{
       ...(target&&{target}),...(flags&1&&{conditional:true}),
      });
     }
     strings=[];
    }
    if(e==='done'||e==='end'||e?.['->'])flush();
   }
  }
  walk(root,path,0);flush();
  const result=out.finish();if(result.records.length)scenes.push(result);
 }
 scene(doc.root,'');
 for(const [path,array] of named){
  if(path==='global decl'||helpers.has(path)||returns.has(path))continue;
  if(disabled.has(path)&&!linked.has(path)&&/(^|\.)c-\d+$/.test(path))continue;
  scene(array,path);
 }
 return scenes;
}
function parse(source,name,describe){
 if(/\.ink$/i.test(name))return sourceRows(source,name,describe);
 let doc;try{doc=JSON.parse(source);}catch{return [];}
 return compiledRows(doc,name,describe);
}
module.exports={parse};
