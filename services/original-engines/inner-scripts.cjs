// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const kit=require('./kit.cjs');
// Container names say nothing about the language or role of their contents.
// Dispatch only script resources, leaving SC3/DRV3 archives to their own readers.
function accepts(e){
 const n=e.name.replace(/\\/g,'/');
 if(!n||n.includes('\0')||/(?:^|\/)\.\.(?:\/|$)/.test(n))return false;
 if(!Number.isSafeInteger(e.size)||e.size<=0||e.size>=16<<20||e.extract>=16<<20||e.stored>=16<<20)return false;
 if(/(?:^|\/)(?:readme|license|credits|help|ui|gui|menu|system|sys|config|settings?|title|options?|fonts?|audio|sound|voice|movies?|images?)(?:[./_-]|$)/i.test(n))return false;
 return /\.(?:ks|rpy|lsb|dtl|was)$/i.test(n)||/\.txt$/i.test(n)&&(!n.includes('/')||/(?:^|\/)(?:scenario|story|dialog(?:ue)?|script|text)s?\//i.test(n));
}
function parse(bytes,name){
 switch(name.split('.').pop().toLowerCase()){
  case 'ks':return require('./scenes.cjs').parseKs(bytes);
  case 'rpy':return require('./scenes.cjs').parseRpy(bytes);
  case 'lsb':return require('./livemaker-reader.cjs').parse(bytes);
  case 'dtl':return require('./godot-dialogic.cjs').parse(bytes);
  case 'was':return require('./air-was.cjs').parse(bytes);
  default:{
   const text=kit.decodeText(bytes);
   if(/[\x00-\x08\x0e-\x1f\ufffd]/.test(text))return {lines:[],anchors:[]};
   const lines=text.split(/\r?\n/).map(t=>t.trim()).filter(t=>kit.hasKana(t)&&!/^[@#;[/<]|^[\w.-]+\s*[:=]/.test(t));
   return {lines,anchors:[]};
  }
 }
}
function engine({id,hint,name,magic,subs,list,read}){
 const base=kit.engine({id,hint,archives:{name,magic,subs,keepPath:true,read,list(file){
  const entries=list(file)?.filter(accepts);
  if(entries?.length>4096||entries?.reduce((n,e)=>n+Math.max(e.size||0,e.extract||0,e.stored||0),0)>64<<20)return null;
  return entries?.length?entries:null;
 }},parse:()=>({lines:[],anchors:[]}),overlay:false});
 const scenes=dir=>base.scenes(dir).map(s=>({...s,parse:()=>parse(s.read(),s.name)}));
 return {...base,scenes};
}
module.exports={engine};
