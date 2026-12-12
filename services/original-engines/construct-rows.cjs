// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path').posix;

// Construct 3 project scripts may pass an explicitly loaded Ink project to
// inkjs. Limit the binding to a direct initializer and its adjacent use.
// Ordinary Text/SpriteFont setters can just as easily be UI, so ignore them.
function stories(code){
 const names=new Set(),t=[];
 require('./webbundle.cjs').jsStrings(code,t);
 function match(i,seq){return seq.every((part,n)=>t[i+n]===part);}
 const imported=t.some((v,i)=>v==='import'&&match(i,['import','{','Story','}','from'])&&
  /(?:^|\/)(?:inkjs|ink(?:-es6)?\.js)$/i.test(t[i+5]?.text));
 function construct(i){
  if(match(i,['new','inkjs','.','Story','(']))return i+5;
  if(imported&&match(i,['new','Story','(']))return i+3;
 }
 const declared=i=>['const','let','var'].includes(t[i])&&typeof t[i+1]==='string'&&t[i+2]==='=';
 for(let i=0;i<t.length;i++){
  if(!match(i,['await','runtime','.','assets','.'])||t[i+6]!=='('||t[i+8]!==')')continue;
  const op=t[i+5],file=t[i+7]?.text?.replace(/^\.\//,'');
  if(!file||!/\.json$/i.test(file)||/(?:^|\/)\.\.(?:\/|$)|[:\\$]/.test(file))continue;
  if(op==='fetchJson'&&t[i+9]===')'&&(construct(i-5)===i||construct(i-3)===i)){
   names.add(file);continue;
  }
  if(!declared(i-3)||t[i+9]!==';')continue;
  let j=i+10,value=t[i-2];
  if(op==='getProjectFileUrl'){
   if(!declared(j)||!match(j+3,['await','fetch','(',value,')',';']))continue;
   const response=t[j+1];
   j+=9;
   if(!declared(j)||!match(j+3,['await',response,'.'])||!['text','json'].includes(t[j+6])||!match(j+7,['(',')',';']))continue;
   value=t[j+1];j+=10;
  }else if(op!=='fetchJson')continue;
  if(declared(j))j+=3;
  else if(typeof t[j]==='string'&&t[j+1]==='=')j+=2;
  const arg=construct(j);
  if(arg!=null&&match(arg,[value,')']))names.add(file);
 }
 return names;
}
// The editor indexes files by folder. A stray script copied into scripts/
// is not part of a project unless the project manifest lists it.
function listed(folder,prefix='',depth=0,files=[]){
 if(depth>32||!Array.isArray(folder?.items))return files;
 const valid=n=>typeof n==='string'&&n!==''&&n!=='.'&&n!=='..'&&!/[\/\\:]/.test(n);
 for(const f of folder.items)if(valid(f?.name))files.push(prefix+f.name);
 if(Array.isArray(folder.subfolders))for(const sub of folder.subfolders)
  if(valid(sub?.name))listed(sub,prefix+sub.name+'/',depth+1,files);
 return files;
}
function files(_dir,es){
 const used=new Map(),byName=new Map(es.map(e=>[e.name,e]));
 function bind(entry,script,lookup){
  if(!script)return;
  let names;try{names=stories(script.read().toString('utf8'));}catch{return;}
  for(const name of names){
   const data=lookup(name);
   if(!data)continue;
   used.set(entry.name,{...entry,dependency:true});
   used.set(script.name,{...script,dependency:true});
   used.set(data.name,data);
  }
 }
 const runtime=byName.get('scripts/c3runtime.js')||byName.get('c3runtime.js');
 if(runtime)for(const e of es){
  if(e!==runtime&&/^scripts\/.*\.js$/i.test(e.name))bind(runtime,e,name=>byName.get(name));
 }
 for(const e of es){
  if(!/(?:^|\/)project\.c3proj$/i.test(e.name))continue;
  let doc;try{doc=JSON.parse(e.read().toString('utf8').trim());}catch{continue;}
  if(doc?.runtime!=='c3'||!Number.isInteger(doc.projectFormatVersion)||!doc.rootFileFolders)continue;
  const root=path.dirname(e.name),folders=doc.rootFileFolders;
  const assets=new Set(listed(folders.general));
  for(const file of listed(folders.script)){
   if(!/\.js$/i.test(file))continue;
   bind(e,byName.get(path.join(root,'scripts',file)),name=>assets.has(name)&&byName.get(path.join(root,'files',name)));
  }
 }
 return [...used.values()];
}
module.exports={files,parse:(source,name)=>require('./ink-rows.cjs').parse(source,name)};
