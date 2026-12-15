// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {libraryOnly}=require('../core/library-mode.cjs');
const file=root=>path.join(root,'data','config','launch-options.json');
const modes=['learn','play','ask'];
function read(root){
 try{
  const value=JSON.parse(fs.readFileSync(file(root),'utf8'));
  if(!value||!value.games||typeof value.games!=='object'||Array.isArray(value.games)||
    'learningMode' in value&&typeof value.learningMode!=='boolean')throw Error();
  return value;
 }catch(error){
  if(error.code==='ENOENT')return {games:{}};
  throw Error('LAUNCH_OPTIONS_UNAVAILABLE');
 }
}
function write(root,value){
 const target=file(root),tmp=target+'.'+crypto.randomUUID()+'.tmp';
 fs.mkdirSync(path.dirname(target),{recursive:true});
 try{fs.writeFileSync(tmp,JSON.stringify(value),{flag:'wx',flush:true});fs.renameSync(tmp,target);}
 finally{fs.rmSync(tmp,{force:true});}
}
function defaults(root,options=read(root)){
 const locked=libraryOnly(root);
 return {learningMode:!locked&&options.learningMode!==false,locked};
}
function mayStudy(root,id,options=read(root)){
 return defaults(root,options).learningMode&&options.games[id]?.mode!=='play';
}
// Preserve regional and script variants. An unspecified language is never a launch choice.
function normalizeLanguage(input){
 if(typeof input!=='string'||input.length>63)return '';
 const tag=input.trim().replaceAll('_','-');
 if(!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(tag))return '';
 try{
  const locale=new Intl.Locale(tag);
  return !locale.language||['und','mul','zxx','mis'].includes(locale.language)?'':locale.baseName;
 }catch{return '';}
}
/* Both the one-off override and the saved choice use display order. A missing list preserves existing behavior. */
function choice({mode,languages}){
 if(!modes.includes(mode))throw Error('LAUNCH_MODE_INVALID');
 if(mode==='ask'||languages==null)return {mode};
 if(!Array.isArray(languages)||languages.length!==(mode==='play'?1:2))throw Error('LAUNCH_MODE_INVALID');
 const codes=Array.from(languages,normalizeLanguage);
 if(codes.includes('')||new Set(codes).size!==codes.length)throw Error('LAUNCH_MODE_INVALID');
 return {mode,languages:codes};
}
function game(db,id){
 const row=db.prepare('SELECT id,title,executable FROM games WHERE id=? AND removed_at IS NULL').get(id);
 if(!row)throw Error('GAME_NOT_FOUND');
 return row;
}
function get(db,root,id){
 const row=game(db,id),options=read(root),state=defaults(root,options);
 const saved=Object.hasOwn(options.games,id)?choice(options.games[id]):null;
 /* Games already in the library keep one-click launch until the player touches launch options. */
 const legacy=!saved&&!Object.hasOwn(options,'learningMode')&&!!db.prepare(
  "SELECT 1 FROM meta,json_each(meta.value) AS item WHERE meta.key='launch-existing-games' AND item.value=?"
 ).get(id);
 const mode=state.locked?'play':saved&&saved.mode!=='ask'?saved.mode:state.learningMode?'learn':'play';
 return {...state,title:row.title,mode,saved,ask:!state.locked&&!legacy&&(!saved||saved.mode==='ask')};
}
function save(db,root,id,request){
 game(db,id);
 const options=read(root);
 if(request.mode==='learn'&&libraryOnly(root))throw Error('LIBRARY_ONLY');
 options.games={...options.games,[id]:choice(request)};
 write(root,options);
 return get(db,root,id);
}
async function setDefault(root,runtime,enabled){
 if(typeof enabled!=='boolean')throw Error('LAUNCH_MODE_INVALID');
 if(enabled&&libraryOnly(root))throw Error('LIBRARY_ONLY');
 if(runtime?.launchBusy)throw Error('LAUNCH_BUSY');
 const options=read(root);
 write(root,{...options,learningMode:enabled});
 if(runtime){
  runtime.defaultLearning=enabled;
  await runtime.setLaunchMode(null);
  if(!enabled)await require('./background-games.cjs').foreground();
 }
 return defaults(root);
}
function resolve(db,root,id,request){
 const state=get(db,root,id);
 const selected=request.mode===undefined?(state.saved?.mode===state.mode?state.saved:{mode:state.mode}):choice(request);
 if(selected.mode==='ask')throw Error('LAUNCH_MODE_INVALID');
 return state.locked?{mode:'play'}:selected;
}
async function run(db,root,runtime,id,request,launch){
 if(runtime?.launchBusy)throw Error('LAUNCH_BUSY');
 if(runtime)runtime.launchBusy=true;
 try{
  const selected=resolve(db,root,id,request);
  await runtime?.setLaunchMode?.(selected.mode);
  if(runtime)runtime.launchChoice={id,...selected};
  return await launch(db,id,runtime,request.windowsLaunch===true,{playOnly:selected.mode==='play'});
 }catch(error){
  if(runtime)runtime.launchChoice=null;
  throw error;
 }finally{if(runtime)runtime.launchBusy=false;}
}
module.exports={read,defaults,mayStudy,normalizeLanguage,get,save,setDefault,resolve,run};
