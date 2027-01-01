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
const {language:normalizeLanguage}=require('../core/study-languages.cjs');
/* Both the one-off override and the saved choice use display order. A missing list preserves existing behavior. */
function choice({mode,languages,edition}){
 if(!modes.includes(mode))throw Error('LAUNCH_MODE_INVALID');
 if(mode==='ask'||languages==null)return {mode};
 if(!Array.isArray(languages)||languages.length!==(mode==='play'?1:2))throw Error('LAUNCH_MODE_INVALID');
 const codes=Array.from(languages,normalizeLanguage);
 if(codes.includes('')||new Set(codes).size!==codes.length)throw Error('LAUNCH_MODE_INVALID');
 if(edition!=null&&!/^[a-z][a-z0-9-]{0,30}:[a-f0-9]{64}$/.test(edition))throw Error('LAUNCH_MODE_INVALID');
 return {mode,languages:codes,...(edition?{edition}:{})};
}
function game(db,id){
 const row=db.prepare('SELECT id,title,executable,original FROM games WHERE id=? AND removed_at IS NULL').get(id);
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
 const mode=!state.learningMode||saved?.mode==='play'?'play':'learn';
 const assistLanguage=new (require('./settings.cjs').Settings)(root).read('translation').learnerLanguage;
 return {...state,title:row.title,japanese:require('./locale-launch.cjs').mode(JSON.parse(row.original||'{}')?.library||{})==='japanese',mode,saved,disc:require('./launch-disc.cjs').state(root,id,options),assistLanguage,studyTools:require('./study-learning.cjs').supported,ask:state.learningMode&&!legacy&&(!saved||saved.mode==='ask')};
}
const inspected=new WeakMap();
async function details(db,root,runtime,id){
 const state=get(db,root,id);
 const inventory=await require('./language-source.cjs').inventory({root,db,id});
 if(runtime)inspected.set(runtime,{id,inventory});
 return {...state,inventory};
}
function save(db,root,id,request,runtime){
 game(db,id);
 const options=read(root);
 if(request.mode==='learn'&&libraryOnly(root))throw Error('LIBRARY_ONLY');
 const selected=choice(request),last=inspected.get(runtime);
 if(selected.mode==='play'&&selected.languages&&!selected.edition&&last?.id===id&&last.inventory.edition)selected.edition=last.inventory.edition;
 options.games={...options.games,[id]:selected};
 write(root,options);
 return get(db,root,id);
}
/* The switch is the player's: turned on while a game runs, that game is read at once, without starting it again from the library.
   runtime.playing: the game MeguLit started (bridge.cjs bindReady) or was reading when the switch went off. */
function rememberPlaying(runtime){
 const reader=runtime.reader;
 if(reader?.gamePid)runtime.playing={id:reader.gameId||'',executable:reader.gameExe||'',pid:Number(reader.gamePid),started:reader.gameBirth};
 if(runtime.playing&&runtime.launchChoice?.id===runtime.playing.id&&runtime.launchChoice.mode==='learn')runtime.playing.choice=runtime.launchChoice;
}
const alive=pid=>{try{process.kill(pid,0);return true;}catch(error){return error.code==='EPERM';}};
async function reconnect(root,runtime,db){
 const game=runtime.playing;
 if(!game)return;
 if(!alive(game.pid)){runtime.playing=null;return;}
 if(game.choice)runtime.launchChoice=game.choice;
 else if(db&&game.id&&db.prepare('SELECT 1 FROM games WHERE id=?').get(game.id)){
  const selected=resolve(db,root,game.id,{});
  if(selected.mode==='play')return;
  await study(db,root,runtime,game.id,selected);
 }
 if(game.executable)runtime.prepareGame(game.executable);
 /* the start time goes along: a program that got the number of an ended game is not bound */
 runtime.bindLaunched(game.pid,game.started);
}
async function setDefault(root,runtime,enabled,db){
 if(typeof enabled!=='boolean')throw Error('LAUNCH_MODE_INVALID');
 if(enabled&&libraryOnly(root))throw Error('LIBRARY_ONLY');
 if(runtime?.launchBusy)throw Error('LAUNCH_BUSY');
 const options=read(root);
 if(!enabled&&db){
  const {restoreLaunchScripts}=require('./embedded-japanese-jobs.cjs');
  const dirs=new Set();
  for(const {executable} of db.prepare("SELECT DISTINCT executable FROM games WHERE executable<>''").all()){
   if(path.isAbsolute(executable))dirs.add(path.dirname(executable));
  }
  for(const dir of dirs)restoreLaunchScripts(dir);
 }
 write(root,{...options,learningMode:enabled});
 if(runtime){
  if(!enabled)rememberPlaying(runtime);
  const wasOff=enabled&&runtime.libraryOnly();
  runtime.defaultLearning=enabled;
  await runtime.setLaunchMode(null);
  if(wasOff)await reconnect(root,runtime,db);
  if(!enabled)await require('./background-games.cjs').foreground();
 }
 return defaults(root);
}
function resolve(db,root,id,request){
 const state=get(db,root,id);
 const selected=request.mode===undefined?(state.saved?.mode===state.mode?state.saved:{mode:state.mode}):choice(request);
 if(selected.mode==='ask')throw Error('LAUNCH_MODE_INVALID');
 return state.learningMode?selected:{mode:'play'};
}
async function refreshStudy(db,root,runtime,id){
 const selected=runtime?.launchChoice;
 if(selected?.id!==id||selected.mode!=='learn'||!selected.languages)return;
 const sources=require('./language-source.cjs');
 delete selected.inventory;
 sources.detach(selected);
 const current=await sources.inventory({root,db,id});
 if(runtime.launchChoice===selected&&current?.scriptLanguages?.length){
  selected.inventory=current;
  sources.attach({root,db,id},selected);
 }
}
/* the languages chosen for this game go with what the reader shows */
async function study(db,root,runtime,id,selected,inventory){
 if(selected.languages&&!inventory)inventory=await require('./language-source.cjs').inventory({root,db,id});
 if(runtime)runtime.launchChoice={id,...selected,...(inventory?.scriptLanguages.length?{inventory}:{})};
 if(runtime&&selected.languages)require('./language-source.cjs').attach({root,db,id},runtime.launchChoice);
 return inventory;
}
/* the game's disc goes in before the start and comes out after the game (launch-disc.cjs) */
async function withDisc(db,root,runtime,id,start){
 const discs=require('./launch-disc.cjs'),trace=(stage,extra={})=>{try{fs.appendFileSync(path.join(root,'logs','game-launch.log'),JSON.stringify({at:new Date().toISOString(),gameId:id,stage,...extra})+'\n');}catch{}};
 const program=()=>db.prepare('SELECT executable,original FROM games WHERE id=?').get(id)||{};
 const disc=await discs.insert(root,id,program().executable||'',trace);
 try{
  const result=await start(),{executable,original}=program();
  if(disc?.mount){if(executable&&!disc.mount.exes.includes(executable))disc.mount.exes.push(executable);void discs.release(root,disc.mount,result?.pid,{trace});}
  if(disc?.code)return {...result,disc:disc.code};
  if(result?.action==='launched'&&executable){
   let source='';try{source=JSON.parse(original||'{}').library?.source||'';}catch{}
   void discs.question(executable,result.pid,!!disc,{steam:source==='steam'}).then(code=>{if(code){trace('game-asks-for-disc',{code});runtime?.emit?.('launch-disc',{id,code});}},()=>{});
  }
  return result;
 }catch(error){
  if(disc?.mount)void discs.release(root,disc.mount,0,{trace});
  if(disc?.code&&['GAME_PROCESS_EXITED','GAME_WINDOW_NOT_READY','GAME_DISC_REQUIRED'].includes(error.message))throw Object.assign(Error(disc.code),{detail:error.message});
  if(error.message==='GAME_DISC_REQUIRED'&&disc)throw Object.assign(Error('GAME_DISC_REJECTED'),{detail:error.detail});
  throw error;
 }
}
/* the last start and how it ended, for a main window that was loaded again while the start still waits */
const starts=new Map();
const running=runtime=>({...starts.get(runtime)||{id:'',mode:'',running:false,action:'',error:''}});
async function run(db,root,runtime,id,request,launch){
 if(runtime?.launchBusy)throw Error('LAUNCH_BUSY');
 if(runtime){runtime.launchBusy=true;runtime.launchCancelled=false;}
 const start={id,mode:'play',running:true,action:'',error:''};starts.set(runtime,start);
 let transaction;
 try{
  const selected=resolve(db,root,id,request);
  start.mode=selected.mode;
  await runtime?.setLaunchMode?.(selected.mode);
  const last=inspected.get(runtime),playOnly=selected.mode==='play';
  let inventory=last?.id===id?last.inventory:null;
  if(!playOnly)inventory=await study(db,root,runtime,id,selected,inventory);
  else if(runtime)runtime.launchChoice={id,...selected,...(inventory?.scriptLanguages.length?{inventory}:{})};
  const prepareScripts=playOnly&&selected.languages?async dir=>{
   const language=selected.languages[0],edition=selected.edition||inventory?.edition;
   transaction=await require('./launch-language.cjs').begin({root,db,id,language,edition,source:require('./language-source.cjs')},dir);
  }:undefined;
  const result=await withDisc(db,root,runtime,id,()=>launch(db,id,runtime,request.windowsLaunch===true,{playOnly,prepareScripts}));
  if(transaction&&result?.action==='launched'){
   transaction.commit();
   if(runtime?.launchChoice)runtime.launchChoice.inventory=transaction.inventory;
  }else transaction?.rollback();
  start.action=result?.action||'';
  return result;
 }catch(error){
  if(runtime)runtime.launchChoice=null;
  transaction?.rollback();
  start.error=error.message;
  throw error;
 }finally{start.running=false;if(runtime){inspected.delete(runtime);runtime.launchBusy=false;}}
}
module.exports={read,write,defaults,mayStudy,normalizeLanguage,get,details,save,setDefault,resolve,refreshStudy,run,running};
