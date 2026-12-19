// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {randomUUID}=require('node:crypto');
const {language}=require('../core/study-languages.cjs');
const {Sites}=require('./remote-games/sites.cjs');
const launch=require('./launch-language.cjs');
const catalog=require('./language-catalog.cjs');
const archive=require('./language-archive.cjs');
const store=require('./language-store.cjs');
const lookup=new WeakMap();
const changed=()=>{throw Error('SOURCE_CHANGED');};

function installed({root,db,id,language,local}){
 try{
  const ctx={root,db,id},game=catalog.work(ctx,local);
  if(!game||!store.languages(root,game).includes(language))return null;
  const source=launch.studySource(ctx);
  if(source?.edition!==local.edition)return null;
  // begin() asks the engine to revalidate the returned table against the
  // current installation. A read-only companion is never a write permit.
  return store.load(root,game,source,language).installed;
 }catch{return null;}
}

function local(ctx,inventory,language,mode){
 const available=mode==='play'?inventory.languages:inventory.scriptLanguages;
 if(catalog.matchesLanguage(language,available)||inventory.current===language)return {status:'local',source:'script'};
 const game=catalog.work(ctx,inventory);
 if(!game)return {status:'unverified',reason:'identity'};
 // Public identity can support an explicit lookup even when this reader
 // cannot prove a script binding. Never issue an offer without that proof.
 if(!inventory.edition)return {status:'unverified',reason:'coverage',game};
 const list=store.languages(ctx.root,game);
 if(!list.includes(language))return {status:'unverified',reason:'not-local',game};
 try{
  const source=launch.studySource(ctx);
  if(source?.edition!==game.edition)changed();
  const {installed,record}=store.load(ctx.root,game,source,language);
  if(mode==='play'&&!launch.validateInstalled({...ctx,language,installed}))return {status:'unverified',reason:'read-only',game};
  return {status:'installed',source:record.source,token:record.id,canDelete:!!record.files.length,game,record};
 }catch{return {status:'unverified',reason:'changed',game};}
}
function publicResult(result){
 const {game,record,...summary}=result;
 return summary;
}
const candidateKey=(game,lang,hit)=>JSON.stringify([game.key,lang,hit.site,hit.key,hit.version]);
function summary(job){
 return {id:job.id,language:job.lang,mode:job.mode,status:job.status,token:job.token,source:job.source,
  received:job.received,total:job.total,step:job.step,...(job.reason&&{reason:job.reason}),canDelete:job.status==='installed'};
}
function reason(error){
 const code=String(error?.code||error?.message||'');
 if(/^(?:SOURCE_|HOSTED_|IMPORT_|LAUNCH_SCRIPT_|RPG_EDITION_)/.test(code)){
  if(/SEVENZIP|PASSWORD/.test(code))return 'archive-reader';
  if(/SPACE/.test(code))return 'disk';
  if(/CHANGED/.test(code))return 'changed';
  return 'coverage';
 }
 return code==='ENOSPC'?'disk':'download';
}

class LanguageSource {
 constructor(root,runtime,{catalogs,open}={}){
  this.root=root;this.runtime=runtime;this.sites=new Sites(root);this.catalogs=catalogs;
  this.open=open||(()=>require('./store.cjs').openStore(root));
  this.searches=new Map();this.candidates=new Map();this.rejected=new Set();this.jobs=new Map();
 }
 emit(job){
  this.runtime?.emit?.('language-source',summary(job));
 }
 async search(ctx,base,current){
  const {id,language:lang,mode}=base;
  const state=local(ctx,await launch.query(ctx),lang,mode);
  if(!current())return {...base,status:'unverified',reason:'changed'};
  if(state.status!=='unverified'||!state.game)return {...base,...publicResult(state)};
  if(!this.sites.accepted())return {...base,status:'consent'};
  const game=state.game;
  this.runtime?.emit?.('language-source',{...base,status:'checking'});
  const {candidates,errors,rejected}=await catalog.search(game,lang,this.catalogs,()=>current()&&this.sites.accepted());
  if(!current())return {...base,status:'unverified',reason:'changed'};
  if(!this.sites.accepted())return {...base,status:'consent'};
  const eligible=candidates.filter(hit=>!this.rejected.has(candidateKey(game,lang,hit)));
  if(!eligible.length)return {...base,status:errors?'failed':'no-match',
   reason:errors?'catalog':rejected||candidates.length?'not-verified':'no-result'};
  const source=launch.studySource(ctx);
  if(!source||!game.edition||source.edition!==game.edition||mode==='play'&&!launch.sourceBinding(ctx))
   return {...base,status:'unverified',reason:mode==='play'?'read-only':'coverage'};
  const proof=store.binding(source),now=Date.now();
  // Only offer a complete edition after compatible patches have been exhausted.
  const offered=eligible.filter(hit=>hit.source===eligible[0].source).map(hit=>{
   const token=randomUUID();
   this.candidates.set(token,{hit,game,id,lang,mode,proof,expires:now+30*60*1000});
   const {title,language,site,size,source}=hit;
   return {title,language,site,size,source,token,verified:false};
  });
  return {...base,status:'available',candidates:offered,partial:!!errors};
 }
 async request(db,request){
  const id=String(request.id||''),lang=language(request.language),{operation='resolve',mode='learn',token}=request;
  const base={id,language:lang,mode};
  if(!id||!lang||!['play','learn'].includes(mode))throw Error('SOURCE_INVALID');
  const ctx={id,root:this.root,db};
  if(['status','cancel'].includes(operation)){
   const job=this.jobs.get(token);
   if(job){
    if(job.id!==id||job.lang!==lang||job.mode!==mode)return {...base,status:'unverified',reason:'changed'};
    if(operation==='cancel')job.controller.abort();
    return summary(job);
   }
   if(operation==='cancel')return {...base,status:'unverified',reason:'changed'};
  }
  if(operation==='search'){
   // A new lookup supersedes this exact scope before either disk or site I/O.
   // An empty result or a slower reply must never revive an earlier offer.
   const scope=JSON.stringify([id,lang,mode]),now=Date.now();
   for(const [key,item] of this.candidates)if(item.expires<=now||item.id===id&&item.lang===lang&&item.mode===mode)this.candidates.delete(key);
   this.searches.set(scope,base);
   const current=()=>this.searches.get(scope)===base;
   try{return await this.search(ctx,base,current);}
   finally{if(current())this.searches.delete(scope);}
  }
  if(!['resolve','status','download','delete'].includes(operation))throw Error('SOURCE_INVALID');
  const inventory=await launch.query(ctx);
  const state=local(ctx,inventory,lang,mode);
  if(operation==='delete'){
   if(!store.token(token)||state.record?.id!==token||!state.canDelete)return {...base,status:'kept',reason:'changed'};
   if(request.confirmed!==true)return {...base,...publicResult(state),status:'kept',reason:'confirmation'};
   try{
    await store.cleanup(this.root,state.game,state.record,()=>{
     const latest=launch.inventory(ctx),verified=local(ctx,latest,lang,mode);
     return verified.record;
    });
   }catch{return {...base,status:'kept',reason:'changed'};}
   this.jobs.delete(token);
   return {...base,status:'cleaned',source:state.source,canDelete:false};
  }
  if(operation==='resolve'||operation==='status'||state.status!=='unverified'||!state.game)
   return {...base,...publicResult(state)};
  if(!this.sites.accepted())return {...base,status:'consent'};
  const game=state.game;
  const item=this.candidates.get(token);
  if(!item||item.expires<=Date.now()||item.id!==id||item.lang!==lang||item.mode!==mode||item.game.key!==game.key)
   return {...base,status:'unverified',reason:'changed'};
  if(request.confirmed!==true)return {...base,status:'available',reason:'confirmation'};
  if([...this.jobs.values()].some(job=>job.id===id&&['downloading','verifying'].includes(job.status)))
   return {...base,status:'failed',reason:'busy'};
  const source=launch.studySource(ctx);
  if(!source||source.edition!==game.edition||store.binding(source)!==item.proof)return {...base,status:'unverified',reason:'changed'};
  this.candidates.delete(token);
  const job={id,lang,mode,token:randomUUID(),status:'downloading',step:'download',source:item.hit.source,
   received:0,total:item.hit.size,controller:new AbortController()};
  this.jobs.set(job.token,job);
  job.work=this.run(job,item);
  return summary(job);
 }
 async run(job,{hit,game,proof}){
  const {id,lang,mode,controller:{signal}}=job;
  try{
   const stage=store.stage(this.root,job.token,true);
   const files=await archive.download(hit,stage,signal,(received,total)=>{
    job.received=received;job.total=total;this.emit(job);
   });
   signal.throwIfAborted();
   // The page shows each stage; a failure keeps the stage it stopped at.
   const step=name=>{job.step=name;this.emit(job);};
   job.status='verifying';step('unpack');
   const members=await archive.read(stage,files,hit,game,signal);
   signal.throwIfAborted();
   const db=this.open(),ctx={id,root:this.root,db};
   try{
    const source=launch.studySource(ctx);
    if(source?.edition!==game.edition||catalog.work(ctx,source)?.key!==game.key||store.binding(source)!==proof)changed();
    step('extract');
    const lines=source.extract(members,lang,hit.source);
    step('verify');
    const installed={edition:source.edition,language:lang,lines};
    if(mode==='play'&&!launch.validateInstalled({...ctx,language:lang,installed}))changed();
    step('write');
    store.save(this.root,game,source,lang,lines,{id:job.token,source:hit.source,files});
    job.status='installed';
    const active=this.runtime?.launchChoice;
    if(active?.id===id&&active.mode==='learn'&&active.inventory?.edition===source.edition&&
      active.languages?.includes(lang)&&attach(ctx,active,source)){
     // Closing the reader during delivery cannot undo a verified install.
     try{require('./study-dialogue.cjs').installed(this.runtime.reader,active);}catch{}
    }
   }finally{db.close();}
  }catch(error){
   const failed=reason(error);
   if(!signal.aborted&&job.status==='verifying'&&failed==='coverage')this.rejected.add(candidateKey(game,lang,hit));
   job.status=signal.aborted?'kept':'failed';job.reason=signal.aborted?'cancelled':failed;
  }
  this.emit(job);
 }
 async stop(){
  this.searches.clear();this.candidates.clear();
  const jobs=[...this.jobs.values()];
  for(const job of jobs)job.controller.abort();
  await Promise.allSettled(jobs.map(job=>job.work));
 }
}

function companions(ctx,inventory,local){
 if(!inventory?.edition)return null;
 const game=catalog.work(ctx,inventory),names=game?store.languages(ctx.root,game):[];
 if(!names.length&&!(inventory.edition.startsWith('siglus:')&&inventory.scriptLanguages.length>1))return null;
 const source=local||launch.studySource(ctx);
 if(source?.edition!==inventory.edition)return null;
 const proof=store.binding(source),tables=new Map();
 for(const tag of names){
  // Launch details also include playable companions. Only a native track
  // takes precedence over a companion on a subsequent learning launch.
  if(source.inventory.languages.includes(tag))continue;
  // A damaged or stale companion must not displace another valid track.
  try{tables.set(tag,store.load(ctx.root,game,source,tag,proof).installed);}catch{}
 }
 return {source,tables};
}
// 2026-12-19 (owner, 沙耶の唄: the launch window said the folder had neither a Japanese nor a Chinese script while the
// game page showed 内嵌已适配 and 零延迟翻译 on): launch-language only reads the script tracks of the engines it can
// switch (RPG Maker, Siglus, Unity, Ren'Py), so every other engine came back empty and both languages were called
// missing. With no engine track, the languages come from the owners the game page uses: japanese-presence for the
// Japanese script, the zero-latency pairing (text-source-worker localPairs) for the learner's language. They only
// say what can be read; no switchable track or edition is made up.
async function shared(ctx,local){
 if(local.edition||local.scriptLanguages.length)return local;
 const {root,db,id}=ctx,add=tag=>{if(tag&&!local.scriptLanguages.includes(tag))local.scriptLanguages.push(tag);};
 const exe=db.prepare('SELECT executable FROM games WHERE id=? AND removed_at IS NULL').get(id)?.executable;
 if(!exe)return local;
 const japanese=require('./japanese-presence.cjs').verdict(root,db,id,{executable:exe}).japanese;
 const learner=language(new (require('./settings.cjs').Settings)(root).read('translation').learnerLanguage||'zh');
 if(japanese===true){add('ja');local.current||='ja';}
 else if(japanese===false&&learner!=='ja'){add(learner);local.current||=learner;}
 if(japanese===true&&learner&&learner!=='ja'&&learner!=='en'){
  const pairing=await require('./text-source-worker.cjs').run(root,'localPairs',[id]).catch(()=>null);
  if(pairing?.hasPairs)add(learner);
 }
 return local;
}
async function inventory(ctx){
 const local=await launch.query(ctx);
 if(!local.edition)return shared(ctx,local);
 try{
  const set=companions(ctx,local);
  if(!set)return local;
  for(const [tag,installed] of set.tables){
   if(!local.scriptLanguages.includes(tag))local.scriptLanguages.push(tag);
   if(set.source.playable(installed)&&!local.languages.includes(tag))local.languages.push(tag);
  }
 }catch{} // Keep the engine's own summary on a stale companion.
 return local;
}
const branch=row=>JSON.stringify([row.kind,row.choiceGroup,row.targetKind,row.target]);
const textKey=(role,value)=>role+'\0'+String(value).normalize('NFC').trim();
function projection(source,tables){
 const rpg=source.edition.startsWith('rpgmaker:'),byId=new Map(),byText=new Map();
 for(const [i,line] of source.lines.entries()){
  const key=JSON.stringify([line.branch,line.id]);
  byId.set(key,i);
  if(!rpg){
   const name=textKey(line.role,line.source);
   byText.set(name,byText.has(name)?-1:i);
  }
 }
 function merge(row,i){
  if(!(i>=0))return row;
  const line=source.lines[i];
  const langs={...line.tracks,...row?.langs};
  for(const [language,table] of tables){
   if(!langs[language])langs[language]=table.lines[i].text;
  }
  return {...row,id:row?.id??line.id,kind:row?.kind||(line.role==='c'?'choice':'dialogue'),
   text:row?.text||line.source,lang:row?.lang||line.language,langs};
 }
 return {
  row(row){
   if(!rpg)return row;
   const i=byId.get(JSON.stringify([branch(row),row.id]));
   if(i==null||source.lines[i].source!==row.text)return row;
   return merge(row,i);
  },
  siglus(text,role,fields){
   if(rpg)return null;
   const code=role==='choice'?'c':'b',key=textKey(code,text);
   const supplied=[fields?.id,fields?.serial,fields?.messageSerial].filter(v=>v!=null&&v!=='unknown').map(String);
   if(new Set(supplied).size>1)return null;
   const serial=supplied[0],branch=fields?.branch;
   const i=branch&&serial!=null?byId.get(JSON.stringify([branch,serial])):byText.get(key);
   if(!(i>=0))return null;
   const line=source.lines[i];
   if(textKey(line.role,line.source)!==key||branch&&branch!==line.branch||serial!=null&&serial!==line.id||
     fields?.speaker&&fields.speaker!=='unknown'&&require('../core/launch-script-transaction.cjs').sha(fields.speaker)!==line.speakerHash)return null;
   return merge(null,i);
  }
 };
}
function detach(selected){lookup.delete(selected);}
function attach(ctx,selected,local){
 if(!selected||selected.id!==ctx.id||selected.mode!=='learn'||!selected.languages)return;
 detach(selected);
 try{
  const set=companions(ctx,selected.inventory,local);
  if(!set)return;
  const {source,tables}=set;
  for(const tag of tables.keys())if(!selected.inventory.scriptLanguages.includes(tag))selected.inventory.scriptLanguages.push(tag);
  lookup.set(selected,projection(source,tables));
  return true;
 }catch{} // Never fall back to an earlier game's projection.
}
function languageRow(reader,text,role,fields){
 const selected=reader.runtime?.launchChoice,sync=reader.gal?.hooks?.scriptSync||reader.studyScript;
 const project=selected?.id===reader.gameId&&lookup.get(selected);
 const row=sync?.languageRow?.(text,role,fields?.id,fields,project?.row);
 if(row)return row;
 return project?.siglus?.(text,role,fields)||null;
}

function handle(root,db,runtime,request){
 if(!runtime)throw Error('RUNTIME_REQUIRED');
 return (runtime.languageSource??=new LanguageSource(root,runtime)).request(db,request);
}
module.exports={LanguageSource,handle,installed,inventory,attach,detach,languageRow};
