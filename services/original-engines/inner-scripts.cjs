// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const kit=require('./kit.cjs');
// Container names say nothing about the language or role of their contents.
// Dispatch only script resources, leaving SC3/DRV3 archives to their own readers.
function eligible(e){
 const n=e.name.replace(/\\/g,'/');
 if(!n||n.includes('\0')||/(?:^|\/)\.\.(?:\/|$)/.test(n))return false;
 if(!Number.isSafeInteger(e.size)||e.size<=0||e.size>=16<<20||e.extract>=16<<20||e.stored>=16<<20)return false;
 if(/(?:^|\/)(?:readme|license|credits|help|ui|gui|menu|system|sys|config|settings?|title|options?|fonts?|audio|sound|voice|movies?|images?)(?:[./_-]|$)/i.test(n))return false;
 return true;
}
function accepts(e){
 if(!eligible(e))return false;
 const n=e.name.replace(/\\/g,'/');
 return /\.(?:ks|rpy|lsb|dtl|was)$/i.test(n)||/\.txt$/i.test(n)&&(!n.includes('/')||/(?:^|\/)(?:scenario|story|dialog(?:ue)?|script|text)s?\//i.test(n));
}
function parse(bytes,name='',translated=false){
 switch(name.split('.').pop().toLowerCase()){
  case 'ks':return require('./scenes.cjs').parseKs(bytes);
  case 'rpy':return require('./scenes.cjs').parseRpy(bytes);
  case 'lsb':return require('./livemaker-reader.cjs').parse(bytes);
  case 'dtl':return require('./godot-dialogic.cjs').parse(bytes);
  case 'was':return require('./air-was.cjs').parse(bytes);
  default:{
   const text=kit.decodeText(bytes);
   if(/[\x00-\x08\x0e-\x1f\ufffd]/.test(text))return {lines:[],anchors:[]};
   const lines=text.split(/\r?\n/).map(t=>t.trim()).filter(t=>(kit.hasKana(t)||translated&&/\p{Script=Han}/u.test(t))&&!/^[@#;[/<]|^[\w.-]+\s*[:=]/.test(t));
   return {lines,anchors:[]};
  }
 }
}
function engine({id,hint,name,magic,subs,list,read}){
 const directory=select=>kit.engine({id,hint,archives:{name,magic,subs,keepPath:true,read,list(file){
  const entries=list(file)?.filter(select);
  if(entries?.length>4096||entries?.reduce((n,e)=>n+Math.max(e.size||0,e.extract||0,e.stored||0),0)>64<<20)return null;
  return entries?.length?entries:null;
 }},parse});
 const base=directory(accepts);
 // The patch can be a bare buffer. Use the original member's name to select
 // the grammar even if the replacement contains no Japanese text at all.
 const bind=s=>({...s,parse:()=>parse(s.read(),s.name),parseReplacement:bytes=>parse(bytes,s.name,true)});
 const scenes=dir=>base.scenes(dir).map(bind);
 function archiveEntries(file){
  if(magic&&kit.head(file,magic.length).toString('latin1')!==magic)return null;
  return base.archiveEntries(file)?.map(bind)??null;
 }
 const reader={...base,scenes,archives:scenes,archiveEntries,archiveName:n=>name.test(n)};
 if(id==='cpk'||id==='evbox'){
  const inner=require('./inner-scenario-rows.cjs');
  Object.assign(reader,inner.reader(directory(e=>eligible(e)&&inner.accepts(e.name))));
 }
 return reader;
}
module.exports={engine,eligible};
