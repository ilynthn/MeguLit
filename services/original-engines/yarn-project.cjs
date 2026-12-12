// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {attach}=require('./yarn-voices.cjs');

// Release players often omit TypeTree. Read only ordered, size-bounded
// ScriptableObject fields and follow local PPtrs; there is no string scan.
function cursor(buf,p,end){
 function take(size){
  if(size>end-p)throw Error('YARN_BOUNDS');
  const at=p;p+=size;return at;
 }
 function int(){return buf.readUInt32LE(take(4));}
 function ptr(){return {m_FileID:int(),m_PathID:Number(buf.readBigInt64LE(take(8)))};}
 function bytes(){
  const n=int(),at=take(Math.ceil(n/4)*4);
  return buf.subarray(at,at+n);
 }
 function str(){
  const value=bytes().toString('utf8');
  if(value.includes('\ufffd')||value.includes('\0'))throw Error('YARN_STRING');
  return value;
 }
 function list(read,max=500000){
  const n=int();
  if(n>max||n*4>end-p)throw Error('YARN_ARRAY');
  return Array.from({length:n},()=>read());
 }
 function flags(){
  // Two serialized bools aligned to four bytes, no trailing schema fields.
  if(end-p!==8)throw Error('YARN_FLAGS');
  const contains=int(),addressable=int();
  if(contains>1||addressable>1)throw Error('YARN_FLAGS');
  return {_containsLocalizedAssets:contains,_usesAddressableAssets:addressable};
 }
 return {int,ptr,bytes,str,list,flags,copy:()=>cursor(buf,p,end)};
}
function rawObject(buf,o){
 if(!o||o.offset<0||o.size<36||o.offset+o.size>buf.length)return;
 const r=cursor(buf,o.offset,o.offset+o.size);
 const owner=r.ptr();
 if(owner.m_FileID||owner.m_PathID||r.int()!==1||!r.ptr().m_PathID)return;
 if(r.bytes().length>4096)return; // m_Name is not the locale or project key.
 return r;
}
function rawVoices(buf,start,end,loc,clip){
 try{
  const r=cursor(buf,start,end);
  const keys=r.list(r.str),values=r.list(r.ptr);
  const flags=r.flags();
  if(flags._containsLocalizedAssets&&!flags._usesAddressableAssets)attach(loc,{keys,values},clip);
 }catch{} // Absent or unknown asset layouts do not invalidate the string table.
}
function rawEntries(buf,obj){
 const r=rawObject(buf,obj);
 if(!r)return;
 const m_keys=r.list(r.str);
 if(!m_keys.some(k=>/^(?:line|shadow):/.test(k)))return;
 const m_values=r.list(()=>({localizedString:r.str(),localizedAsset:r.ptr()}));
 if(m_keys.length!==m_values.length)return;
 return {entries:{m_keys,m_values},...r.flags()};
}
function rawProject(buf,obj,localePattern){
 const r=rawObject(buf,obj);
 if(!r)return;
 const compiledYarnProgram=r.bytes();
 if(![10,18,26,32].includes(compiledYarnProgram[0]))return;
 const baseLocalization=r.ptr();
 // 2.x serializes a list of Localization references, 3.x a dictionary
 // of locale codes followed by the list of references.
 let localizations,lineMetadata;
 const dict=r.copy();
 try{
  const m_keys=dict.list(dict.str,1024);
  if(m_keys.length&&m_keys.every(k=>localePattern.test(k)))
   localizations={m_keys,m_values:dict.list(dict.ptr,1024)};
 }catch{}
 // In 3.x, LineMetadata follows the localization dictionary. Some earlier
 // layouts end at that dictionary. Never discard a valid project on account
 // of missing or corrupt optional metadata.
 if(localizations)try{
  const m_keys=dict.list(dict.str),m_values=dict.list(dict.str);
  if(m_keys.length===m_values.length)lineMetadata={_lineMetadata:{m_keys,m_values}};
 }catch{}
 localizations??=r.list(r.ptr,1024);
 return {compiledYarnProgram,baseLocalization,localizations,lineMetadata};
}

// GetShadowLineSource resolves an instruction's own ID through its metadata.
// No title, line text or generated ID alone establishes this relationship.
function shadowSources(project){
 const result=new Map(),seen=new Set();
 const table=project.lineMetadata?._lineMetadata;
 const keys=table?.m_keys,values=table?.m_values;
 if(!Array.isArray(keys)||!Array.isArray(values)||keys.length!==values.length)return result;
 for(const [i,key] of keys.entries()){
  if(seen.has(key)){result.set(key,null);continue;}
  seen.add(key);
  if(typeof values[i]!=='string')continue;
  const tags=values[i].split(' ').filter(t=>t.startsWith('shadow:'));
  if(!tags.length)continue;
  result.set(key,tags.length===1&&tags[0].length>7?'line:'+tags[0].slice(7):null);
 }
 for(const [key,target] of result)if(result.has(target))result.set(key,null);
 return result;
}

function tablesFor(project,objects,byId,readEntries,localePattern){
 const tables=[],dict=project.localizations;
 if(Array.isArray(dict)){
  for(const ref of [...dict,project.baseLocalization]){
   const loc=ref?.m_FileID===0&&byId.get(ref.m_PathID);
   if(loc&&objects.object(ref,114)&&!tables.includes(loc))tables.push(loc);
  }
 }else if(Array.isArray(dict?.m_keys)&&dict.m_keys.length===dict.m_values?.length){
  for(const [i,locale] of dict.m_keys.entries()){
   if(typeof locale!=='string'||!localePattern.test(locale))continue;
   const obj=readEntries(dict.m_values[i]),entries=obj?.entries;
   const keys=entries?.m_keys,values=entries?.m_values;
   if(!Array.isArray(keys)||!Array.isArray(values)||keys.length!==values.length)continue;
   const loc={locale,keys,values:values.map(v=>typeof v?.localizedString==='string'?v.localizedString:'')};
   if(!obj._usesAddressableAssets)attach(loc,{keys,values:values.map(v=>v?.localizedAsset)},objects.clip);
   tables.push(loc);
  }
 }
 return tables;
}
function collect(buf,parsed,objects,byId,projects,localePattern){
 const raw=!parsed.typeTree;
 if(raw&&(parsed.version<14||!parsed.little))return;
 const entries=ref=>raw?rawEntries(buf,objects.object(ref,114)):objects.read(ref);
 for(const obj of parsed.objects){
  if(obj.type!==114||!raw&&!obj.tree?.some(n=>n.name==='compiledYarnProgram'))continue;
  try{
   const ref={m_FileID:0,m_PathID:obj.id};
   const project=raw?rawProject(buf,objects.object(ref,114),localePattern):objects.read(ref);
   if(!Buffer.isBuffer(project?.compiledYarnProgram))continue;
   const tables=tablesFor(project,objects,byId,entries,localePattern);
   if(tables.length)projects.push({program:Buffer.from(project.compiledYarnProgram),tables,shadows:shadowSources(project)});
  }catch{} // Unsupported project layout; keep the default language-pair index.
 }
}
module.exports={collect,rawVoices};
