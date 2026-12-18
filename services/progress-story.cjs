// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-17 (owner: every game in the library, whatever its release, shows its CG collection and its endings on the 进度 tab) the CG and
   endings progress sources of services/game-progress.cjs. Two ways in, merged:
     1. the game's own system save, read only (services/save-progress.cjs, one reader per engine), with The Seed's story.json where a work
        has one (its endings and their unlock rules, services/story-data.cjs + story-progress.cjs state);
     2. MeguLit's own record of the lines it has shown (data/config/game-read-lines.json) against the script's endings
        (services/script-endings.cjs): an ending counts as read when its closing lines were shown. This never touches a save.
   Endings: the save (story.json rules) decides; the read lines add what the save has no answer for, and such an ending says so
   (basis 'read', shown as 按已读推算). CG: the save's gallery; without one, the CGs the capture DLL saw shown (services/runtime-cg.cjs).
   A total comes only from the game's gallery table, story.json or the script's ending list, else it is null (shown as unknown, never 0).
   Reading saves and archives runs in a worker thread, one game at a time (a KiriKiri gallery list costs seconds the first time); its
   result is kept per game under cache/progress/, which is all the library list's summary() reads. A game the list has no result for yet
   is queued, so the next list shows it. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
/* 'scenes|': CG counted by scene since 2026-12-17, so a brief kept from before (counted by picture) is not reused */
const cacheFile=(root,game)=>path.join(root,'cache','progress',crypto.createHash('sha256').update('scenes|'+String(game.id)+'|'+String(game.executable||'').toLowerCase()).digest('hex').slice(0,24)+'.json');
/* the kept briefs stay in memory as well (none for a game read never): a home or library request does not touch the disk for them */
const briefs=new Map();
const remember=(root,game,value)=>{const file=cacheFile(root,game);briefs.set(file,value);try{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(value));fs.renameSync(file+'.tmp',file);}catch{}};
const recalled=(root,game)=>{const file=cacheFile(root,game);if(briefs.has(file))return briefs.get(file);let value=null;try{value=JSON.parse(fs.readFileSync(file,'utf8'));}catch{}
 briefs.set(file,value);if(briefs.size>4096)briefs.delete(briefs.keys().next().value);return value;};
const label=(value,locale)=>typeof value==='string'?value:String(value?.[locale]||value?.ja||value?.zh||value?.en||'');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

/* ── the file side, in the worker: the save's gallery and endings, and the endings read in MeguLit ── */
function files(root,game){
 const exe=String(game.executable||'');
 const looked=new Set([path.resolve(root,'data','config','game-read-lines.json')]);
 let saved=null;try{saved=require('./save-progress.cjs').read(exe,{root,files:looked});}catch{}
 let cg=null;
 if(saved?.cg){const entries=saved.cg.entries,numbered=saved.cg.total!=null,picture=thumbnails(root,game);
  const listed=entries.filter(e=>numbered||e.done);
  const items=scenes(listed.map((e,i)=>{const icon=e.done?picture(e):null;
   return {id:String(e.id),name:numbered?'CG '+(i+1):String(e.id),done:!!e.done,hidden:!e.done,...(icon?{icon}:{})};}),saved.cg.scenes?null:listed);
  /* counted by scene (the owner, 2026-12-17): the variants of one scene are one; how many pictures it has shows on its cell */
  const cells=[];for(const item of items){const last=cells[cells.length-1];if(item.group&&last&&last[0].group===item.group)last.push(item);else cells.push([item]);}
  cg={done:cells.filter(cell=>cell.some(item=>item.done)).length,total:numbered?saved.cg.total-(items.length-cells.length):null,items};}
 else{let shown=[],open=new Map();try{const runtime=require('./runtime-cg.cjs');shown=runtime.list(exe,{settle:false});if(!safeOnly(root))open=new Map(runtime.sources(exe,{settle:false}).map(s=>[s.id,s]));}catch{}
  if(shown.length)cg={done:shown.length,total:null,items:shown.map((c,i)=>({id:c.crc,name:'CG '+(i+1),done:true,...(open.has('mem:'+c.crc)?{icon:'mem:'+c.crc}:{})}))};}
 let read=null;try{read=require('./script-endings.cjs').read(root,game);}catch{}
 return {cg,saveEndings:saved?.endings||null,readEndings:read,saves:[...looked]};
}
/* 2026-12-17 variants of one scene share a cell on the grid. A gallery whose entries are scenes already (the reader says cg.scenes:
   KiriKiri cglist rows, YU-RIS heads, BGI and CatSystem2 slots, CMVS groups) is left as it is (entries null); a gallery that lists
   picture by picture groups neighbours with the same name but a trailing variant letter (ev101a, ev101b -> ev101), the card wall's
   rule (card-wall variantScene, its only owner). The CG count is of these scenes. */
function scenes(items,entries){
 if(!entries)return items;
 const {variantScene}=require('./card-wall.cjs'),key=e=>variantScene(String(e.id).toLowerCase());
 for(let i=0;i<items.length;){let j=i+1;const k=key(entries[i]);while(k&&j<items.length&&key(entries[j])===k)j++;if(j-i>1)for(let x=i;x<j;x++)items[x].group='s'+i;i=j;}
 return items;
}
/* ── CG thumbnails: the 回想 page's pipeline (services/card-wall.cjs memoriesThumb / memoriesQueue, its cache under data/cards/thumbs and
   its background thumbnailer), never a second one. A gallery slot shows a picture only when the save CGs the card wall and 回想 offer
   (explicit unlock marks, services/card-wall.cjs sources) include one of its images; else the pictures MeguLit's capture kept (runtime-cg),
   which the R18 filter leaves out as the card wall does. Adult or not is 回想's rule (services/story-content-rating.cjs pictureRating):
   story.json's content rating of the picture, else the game's VNDB age rating, else adult; web/nsfw.js veils a picture tagged #r18 while
   the NSFW switch is off. ── */
const safeOnly=root=>{try{return JSON.parse(fs.readFileSync(path.join(root,'data','config','native-preferences.json'),'utf8')).safe_cg===true;}catch{return false;}};
function thumbnails(root,game){
 let open=new Set();try{open=new Set(require('./card-wall.cjs').sources(root,game,{safe:false,settle:false}).filter(s=>s.source==='save'&&s.kind==='cg').map(s=>String(s.name).toLowerCase()));}catch{}
 const base=n=>String(n).replace(/\\/g,'/').replace(/^.*\//,'').replace(/\.[^.]+$/,'').toLowerCase();
 return entry=>{if(!open.size)return null;const name=[...(Array.isArray(entry.images)?entry.images:[]),entry.id].map(base).find(n=>open.has(n));return name?'save:'+name:null;};
}
/* the worker's job. KiriKiri CGs that story.json composes from PIMG layers (its pimgRecipes) are listed only once their recipes are
   installed (services/game-cg.cjs setRecipes); a new worker has none, so it takes the ones the story data installed on the main thread
   (Codex #2521) */
function work({root,game,recipes=[]}){
 if(recipes.length)require('./game-cg.cjs').setRecipes(game.executable,recipes);
 return files(root,game);
}
if(!isMainThread&&workerData?.job==='progress-story'){
 parentPort.on('message',job=>{let value=null;try{value=work(job);}catch{}parentPort.postMessage(value);});
}

/* One worker reads the queue, one game at a time, and ends once the queue is empty; a game asked for twice waits on the same job.
   2026-12-18 (perf): a new worker per game paid its own start and module loading, about 70 ms each. A first listing of 100 games
   (a new library, or every brief dropped when the cache key changed) took 7 s of CPU in the seconds after start. */
const jobs=new Map(),queue=[];let reader=null;
function fileSide(root,game,recipes=[]){
 const key=path.resolve(root)+'|'+game.id+'|'+game.executable;if(jobs.has(key))return jobs.get(key);
 const job=new Promise(resolve=>queue.push({root,game,recipes,resolve}));jobs.set(key,job);job.finally(()=>jobs.delete(key));pump();return job;
}
function readerThread(){
 if(reader)return reader;
 const r={job:null,timer:null,worker:new Worker(__filename,{workerData:{job:'progress-story'},resourceLimits:{maxOldGenerationSizeMb:256}})};
 const gone=()=>{if(reader===r)reader=null;settle(r,null);};
 r.worker.on('message',value=>settle(r,value));r.worker.once('error',gone);r.worker.once('exit',gone);
 return reader=r;
}
function settle(r,value){
 const job=r.job;if(!job)return;r.job=null;clearTimeout(r.timer);job.resolve(value);pump();
}
function pump(){
 if(reader?.job)return;
 if(!queue.length){const idle=reader;reader=null;try{idle?.worker.terminate();}catch{}return;}
 const job=queue.shift();let r;
 try{r=readerThread();}catch{job.resolve(null);pump();return;}
 /* a game that hangs the reader: its job gives up, the worker goes and the next game gets a new one */
 r.job=job;r.timer=setTimeout(()=>{if(reader===r)reader=null;try{r.worker.terminate();}catch{}settle(r,null);},120000);r.timer.unref?.();
 const {game}=job;
 try{r.worker.postMessage({root:job.root,recipes:job.recipes,game:{id:game.id,title:game.title,executable:game.executable,original:game.original}});}catch{settle(r,null);}
}

/* story.json endings judged on the save's flags (services/story-progress.cjs state). The identity check runs in story-analysis's own
   worker, so the first ask may wait a little for it. */
async function storyFound(game){
 const data=require('./story-data.cjs');let found=data.find(game);
 for(let i=0;i<20&&found.status==='preparing';i++){await sleep(250);found=data.find(game);}
 return found;
}
async function storyEndings(game,found){
 found=found||await storyFound(game);
 if(found.status!=='ready'||!found.data?.endings?.length)return null;
 let flags={state:'unknown',flags:new Map()};try{flags=require('./game-cg.cjs').storyProgress(game.executable);}catch{}
 const {state}=require('./story-progress.cjs'),states=new Map(found.data.endings.map(e=>[e.id,state(e.unlock,flags)]));
 for(const e of found.data.endings)if(e.requires?.some(id=>states.get(id)==='locked'))states.set(e.id,'locked');
 return {complete:!!found.data.endingsComplete,entries:found.data.endings.map(e=>({id:e.id,label:e.label,state:states.get(e.id)}))};
}

/* the two ways merged into the tracks' shape; labels stay {ja,zh,en} until a page asks in its language */
function merge({cg=null,saveEndings=null,readEndings=null}={},story=null){
 /* a story.json none of whose endings the save can answer (千恋＊万花's catalogue today) tells nothing reached: it is no "0 of N" */
 if(story&&!story.entries.some(e=>e.state!=='unknown'))story=null;
 /* a catalogue not declared complete yields to the game's own ending list when that has a total (ファタモルガーナの館 endinglist.ks) */
 if(story&&!story.complete&&saveEndings?.total!=null)story=null;
 const endings=new Map();let total=null;
 if(story){for(const e of story.entries)endings.set(e.id,{id:e.id,label:e.label,done:e.state==='done',basis:'save'});total=story.complete?story.entries.length:null;}
 else if(saveEndings){for(const e of saveEndings.entries)endings.set(e.id,{id:e.id,label:e.name,done:!!e.done,basis:'save'});total=saveEndings.total;}
 for(const e of readEndings?.entries||[]){const own=endings.get(e.id);
  if(own){if(!own.done&&e.done){own.done=true;own.basis='read';}continue;}
  if(!story&&!saveEndings)endings.set(e.id,{id:e.id,label:e.label,done:!!e.done,basis:'read'});}
 if(!story&&!saveEndings&&readEndings)total=readEndings.total??null;
 let ending=null;
 if(endings.size){const list=[...endings.values()];
  /* an ending the game names only in a picture (CatSystem2's ending list) goes by its place in the list: 结局 2. An ending not reached keeps
     its name, hidden: the page folds it away until the reader asks (web/detail-progress.js reveal) */
  const named=(e,i)=>label(e.label,'ja')?e.label:{zh:'结局 '+(i+1),en:'Ending '+(i+1),ja:'エンディング '+(i+1)};
  ending={done:list.filter(e=>e.done).length,total,items:list.map((e,i)=>({id:e.id,label:named(e,i),done:e.done,hidden:!e.done,basis:e.basis})).filter(e=>e.done||total!=null)};}
 return {cg,endings:ending};
}
/* the kept result: the counts the library list shows; the save paths they were read from with their identity then (a changed save or a new
   one, or new lines read, makes the list read the game again); the thumbnail keys this reading found unlocked (icons() serves no other) */
const brief=(value,saves)=>({cg:value.cg&&{done:value.cg.done,total:value.cg.total},endings:value.endings&&{done:value.endings.done,total:value.endings.total},
 saves,stamp:require('./save-progress.cjs').stampOf(saves),icons:(value.cg?.items||[]).map(item=>item.icon).filter(Boolean)});
async function collect(root,game){
 /* the story data first: its identity check installs its PIMG recipes on this thread, and the worker needs them */
 const found=await storyFound(game).catch(()=>null);let recipes=[];try{recipes=found?.status==='ready'?require('./game-cg.cjs')._recipes(game.executable):[];}catch{}
 const [side,story]=await Promise.all([fileSide(root,game,recipes),storyEndings(game,found).catch(()=>null)]);
 const value=merge(side||{},story);remember(root,game,brief(value,side?.saves||[]));return value;
}
/* the two sources of one page request share one reading */
const recent=new Map();
function once(root,game){const key=path.resolve(root)+'|'+game.id+'|'+game.executable,hit=recent.get(key);if(hit&&Date.now()-hit.at<5000)return hit.value;
 const value=collect(root,game);recent.set(key,{at:Date.now(),value});if(recent.size>16)recent.delete(recent.keys().next().value);return value;}

const WORDS={read:{zh:'按已读推算',en:'Counted from lines read',ja:'既読から推定'}};
function localized(track,locale){
 if(!track)return null;
 return {...track,items:track.items.map(({label:name,basis,...item})=>{
  const out=name===undefined?item:{...item,name:name?label(name,locale):''};
  if(basis==='read'&&item.done)out.desc=label(WORDS.read,locale);
  return out;})};
}
/* the list asks for every game: answer from the kept result, and queue a game that has none yet (the next list shows it) */
const queued=new Set();
/* The library card's counts: the kept brief, nothing read from the disk on the request (#2519 CI: a home request may ask the disk only a
   few times per game). None yet: read in the background. Whether the saves changed is checked after the request, in small batches,
   at most every CHECK per game; opening the game's page reads it afresh anyway (track). */
let CHECK=10*6e4;const checked=new Map(),due=new Map();let checking=false;
function summaryOf(root,game,key){
 const kept=recalled(root,game);
 if(!kept){reread(root,game,'');return null;}
 const id=path.resolve(root)+'|'+game.id;
 if(Date.now()-(checked.get(id)??-Infinity)>=CHECK){checked.set(id,Date.now());if(checked.size>4096)checked.delete(checked.keys().next().value);due.set(id,{root,game});if(!checking){checking=true;setImmediate(checkSaves);}}
 return kept[key]||null;
}
function checkSaves(){
 const {stampOf}=require('./save-progress.cjs');
 for(const [id,{root,game}] of [...due].slice(0,16)){due.delete(id);const kept=recalled(root,game);if(!kept)continue;const stamp=Array.isArray(kept.saves)?stampOf(kept.saves):null;if(stamp!==kept.stamp)reread(root,game,stamp??'');}
 if(due.size)setImmediate(checkSaves);else checking=false;
}
/* read again in the background, once per state of the saves */
function reread(root,game,stamp){
 const id=path.resolve(root)+'|'+game.id+'|'+stamp;
 if(!queued.has(id)&&game.executable){queued.add(id);if(queued.size>4096)queued.delete(queued.values().next().value);collect(root,game).catch(()=>{});}
}
const source=(id,kind,rank,title,key)=>({id,kind,rank,title,
 summary(root,game){return summaryOf(root,game,key);},
 async track(root,game,locale){return localized((await once(root,game))[key],locale);}});
const tag=(src,adult)=>String(src).replace(/(?:#r18)+$/g,'')+(adult?'#r18':'');
async function icons(root,game,keys){
 const exe=String(game.executable||''),allowed=new Set(recalled(root,game)?.icons||[]),wanted=[...new Set(keys.map(String))].filter(k=>allowed.has(k));
 if(!exe||!wanted.length)return {icons:{},pending:0};
 const cards=require('./card-wall.cjs'),rating=require('./story-content-rating.cjs'),gameRated=rating.gameRating(root,game);let ratings=new Map(),runtime=new Map();
 try{const found=require('./story-data.cjs').find(game);ratings=new Map((found.data?.contentRatings||[]).map(v=>[String(v.name).toLowerCase(),v]));}catch{}
 if(wanted.some(k=>k.startsWith('mem:'))&&!safeOnly(root)){try{runtime=new Map(require('./runtime-cg.cjs').sources(exe,{settle:false}).map(s=>[s.id,s]));}catch{}}
 const out={},missing=[];
 for(const key of wanted){const save=key.startsWith('save:'),item=save?key.slice(5):runtime.get(key)?{file:runtime.get(key).file}:null;if(!item)continue;
  let t=null;try{t=cards.memoriesThumb(root,exe,item);}catch{}
  if(t)out[key]=tag(t.src,rating.pictureRating(save?ratings.get(item):null,gameRated).adult);else missing.push(item);}
 let pending=0;if(missing.length){try{pending=cards.memoriesQueue(root,exe,missing).pending||0;}catch{}}
 /* the game's age rating not in yet: the pictures are tagged adult for now, and the page asks again */
 return {icons:out,pending,...(rating.gameRatingSettled(root,game)?{}:{checking:true})};
}
const SOURCES=[
 source('game-endings','endings',20,{zh:'结局',en:'Endings',ja:'エンディング'},'endings'),
 {...source('game-cg','cg',30,{zh:'CG',en:'CG',ja:'CG'},'cg'),icons}];
module.exports={SOURCES,merge,_internal:{files,work,collect,cacheFile,storyEndings,thumbnails,icons,scenes,checkEvery:ms=>{CHECK=ms;checked.clear();}}};
