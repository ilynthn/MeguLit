// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const Claim=require('../core/lock-claim.cjs');
const engine=require('./original-engines/utage-embedded.cjs');
const {inspectFolder}=require('./original-engines/folder-diagnostic.cjs');
const ADAPTER='utage-embedded',BACKUP='.megulit-japanese',MAX_FILE=128<<20;
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const folder=dir=>path.join(dir,BACKUP),manifestFile=dir=>path.join(folder(dir),'manifest.json');
const lockFolder=dir=>path.join(dir,'.megulit-embedded-lock');
const key=text=>String(text||'').replace(/[\s　]+/g,'');
function read(file,max=MAX_FILE){if(fs.statSync(file).size>max)throw Error('EMBEDDED_BYTE_BUDGET');return fs.readFileSync(file);}
function atomic(file,bytes){const tmp=file+'.megulit-tmp';try{fs.writeFileSync(tmp,bytes);fs.renameSync(tmp,file);}catch(error){try{fs.rmSync(tmp,{force:true});}catch{}throw error;}}
function lockState(dir){
 const lock=lockFolder(dir);if(!fs.existsSync(lock))return 'none';
 try{if(fs.lstatSync(lock).isSymbolicLink())return 'unknown';const owner=path.join(lock,'owner.json');if(fs.lstatSync(owner).isSymbolicLink())return 'unknown';const data=JSON.parse(read(owner,4096));if(!Number.isSafeInteger(data.pid)||data.pid<=0)return 'unknown';try{process.kill(data.pid,0);return 'live';}catch(error){return error.code==='ESRCH'?'stale':'unknown';}}catch{return 'unknown';}
}
function acquireLock(dir,recover=false,operation=''){
 const lock=lockFolder(dir),owner=path.join(lock,'owner.json');
 const token=crypto.randomBytes(16).toString('hex'),staged=lock+'-'+token,claim=path.join(staged,'owner.json');
 // Publish and release the owner and its directory together. A crash must
 // never leave the shared lock visible without a PID for stale-owner recovery.
 function remove(){
  if(fs.readdirSync(lock).length!==1)throw Error('EMBEDDED_LOCK_CHANGED');
  fs.renameSync(lock,staged);fs.rmSync(claim);fs.rmdirSync(staged);
 }
 /* a dead owner's lock: two undo calls that both see it stale remove it once (the claim on that owner file, core/lock-claim.cjs), never
    the lock the first of them made right after */
 if(recover&&lockState(dir)==='stale'){const seen=Claim.snapshot(owner),current=()=>Claim.snapshot(owner)?.id;
  if(seen)Claim.withClaim(lock,seen.id,()=>{if(current()!==seen.id||lockState(dir)!=='stale')return;remove();},{current});}
 fs.mkdirSync(staged);
 try{
  fs.writeFileSync(claim,JSON.stringify({pid:process.pid,token,operation}),{flag:'wx',flush:true});
  fs.renameSync(staged,lock);
 }catch(error){try{fs.rmSync(claim,{force:true});fs.rmdirSync(staged);}catch{}throw error;}
 return ()=>{const current=JSON.parse(read(owner,4096));if(current.pid!==process.pid||current.token!==token)throw Error('EMBEDDED_LOCK_CHANGED');remove();};
}
function backupManifest(dir){
 try{
  if(!fs.lstatSync(folder(dir)).isDirectory()||!fs.lstatSync(manifestFile(dir)).isFile())return null;
  return JSON.parse(read(manifestFile(dir),1<<20));
 }catch{return null;}
}
function manifest(dir){const m=backupManifest(dir);return m?.adapter===ADAPTER?m:null;}
function target(dir,relative){
 if(typeof relative!=='string'||path.isAbsolute(relative))throw Error('EMBEDDED_MANIFEST_PATH');
 const file=path.resolve(dir,relative),prefix=path.resolve(dir)+path.sep;
 if(!file.toLowerCase().startsWith(prefix.toLowerCase()))throw Error('EMBEDDED_MANIFEST_PATH');
 let current=file;while(current.toLowerCase()!==path.resolve(dir).toLowerCase()){if(fs.existsSync(current)&&fs.lstatSync(current).isSymbolicLink())throw Error('EMBEDDED_SYMLINK');current=path.dirname(current);}
 return file;
}
function valid(dir,m){
 try{return snapshotValid(dir,m)&&m.sources.every(s=>sha(read(target(dir,s.file)))===s.sha256)&&sha(read(path.join(folder(dir),'embedded-pairs.json'),16<<20))===m.indexSha256;}catch{return false;}
}
function snapshot(file){const s=fs.statSync(file);return {bytes:s.size,mtimeMs:s.mtimeMs,ctimeMs:s.ctimeMs,ino:s.ino};}
function sameSnapshot(a,b){return a?.bytes===b?.bytes&&a?.mtimeMs===b?.mtimeMs&&a?.ctimeMs===b?.ctimeMs&&a?.ino===b?.ino;}
function dataRoots(dir){return fs.readdirSync(dir,{withFileTypes:true}).filter(e=>e.isDirectory()&&/_Data$/i.test(e.name)).map(e=>e.name).sort().join('|');}
function watchSnapshot(dir,m){return [dataRoots(dir),...(m.watch?.directories||[]).map(d=>[d.file,snapshot(target(dir,d.file))])];}
function snapshotValid(dir,m){
 try{return m?.phase==='applied'&&m.sources.length<=128&&m.sources.every(source=>sameSnapshot(source.snapshot,snapshot(target(dir,source.file))))&&sameSnapshot(m.indexSnapshot,snapshot(path.join(folder(dir),'embedded-pairs.json')))&&m.watch?.dataRoots===dataRoots(dir)&&m.watch.directories.every(d=>sameSnapshot(d.snapshot,snapshot(target(dir,d.file))));}catch{return false;}
}
function coverage(plan){
 const rows=plan.pairs,byText=new Map();for(const row of rows){const k=key(row.japanese);if(!byText.has(k))byText.set(k,new Set());byText.get(k).add(row.chinese);}
 return {tables:plan.tables,rows:rows.length,japaneseLines:rows.length,kanaLines:rows.filter(r=>/[ぁ-ゖァ-ヺ]/.test(r.japanese)).length,localTranslations:rows.filter(r=>r.chinese).length,missingTranslations:rows.filter(r=>!r.chinese).length,voicedLines:rows.filter(r=>r.voice).length,ambiguousJapaneseKeys:[...byText.values()].filter(values=>values.size>1).length};
}
function summary(plan){const counts=coverage(plan);return {state:'restorable',adapter:ADAPTER,engine:'Unity (Utage)',scanToken:plan.token,canRestore:plan.writes.length>0,sources:plan.sources,coverage:counts,warnings:counts.missingTranslations?['MISSING_LOCAL_TRANSLATIONS']:[],readBytes:plan.readBytes};}
/* 2026-12-14 the scan agrees with the quick check: when no script could be restored from the folder's own data but a
   patch kept the Japanese files beside the game (core/overlay-patch.cjs), the result names them */
function withKept(dir,result){
 const found=require('../core/overlay-patch.cjs').detect(dir),kept=[...found.backups.map(b=>b.from),...found.packs.map(p=>p.archive)];
 return kept.length?{...result,kept:kept.slice(0,64),keptTotal:kept.length}:result;
}
function scan(dir,options={}){
 dir=fs.realpathSync(dir);const m=backupManifest(dir),hasBackup=fs.existsSync(folder(dir));
 if(m?.adapter===ADAPTER){const ok=valid(dir,m);return {state:ok?'applied':'stale',adapter:ADAPTER,engine:'Unity (Utage)',scanToken:m.scanToken,canRestore:false,sources:m.sources.map(s=>({path:target(dir,s.file),bytes:s.bytes,sha256:s.sha256})),coverage:m.coverage,warnings:ok?[]:['SOURCE_CHANGED']};}
 if(hasBackup&&!['siglus-dbs','yuris-update'].includes(m?.adapter))return {state:'unsupported',adapter:ADAPTER,canRestore:false,scanToken:'',sources:[],coverage:{tables:0,rows:0,japaneseLines:0,localTranslations:0,missingTranslations:0},warnings:['EMBEDDED_CONFLICT']};
 const folderScan=inspectFolder(dir,options);
 if(hasBackup||!folderScan.tryUtage)return withKept(dir,folderScan.diagnose());
 try{return summary(engine.plan(dir,{...options,budgetMs:folderScan.remainingMs()}));}
 catch(error){return withKept(dir,folderScan.diagnose(/^EMBEDDED_[A-Z_]+$/.test(error.message)?error.message:'EMBEDDED_SOURCE_UNREADABLE'));}
}
function io(){
 const j=require('../core/japanese-restore.cjs')._internal,check=()=>{const pid=Number(process.env.MEGULIT_EMBEDDED_OWNER_PID||0);if(pid>0)try{process.kill(pid,0);}catch{throw Error('EMBEDDED_OWNER_GONE');}};
 return {running(dir){check();const result=j.gameRunning(dir);check();return result;},atomic:j.writeAtomic};
}
function apply(dir,{scanToken,progress=()=>{},_io=io()}={}){
 dir=path.resolve(dir);if(_io.running(dir))throw Error('GAME_RUNNING');
 const prior=manifest(dir);
 if(prior){if(prior.scanToken===scanToken&&valid(dir,prior))return {applied:0,cells:prior.coverage.rows,already:true,patch:true,localIndex:true,coverage:prior.coverage};throw Error('EMBEDDED_CONFLICT');}
 if(fs.existsSync(folder(dir)))throw Error('EMBEDDED_CONFLICT');
 const plan=engine.plan(dir,{progress});if(!scanToken||plan.token!==scanToken)throw Error('SCAN_STALE');
 if(!plan.writes.length)throw Error('NOTHING_TO_RESTORE');
 if(_io.running(dir))throw Error('GAME_RUNNING');
 const release=acquireLock(dir);
 const written=[];let saved=false;
 try{
  fs.mkdirSync(folder(dir));
  const pairs=plan.pairs.map(({id,book,sheet,rowIndex,speaker,voice,japanese,chinese,choice})=>({id:book+':'+id,book,sheet,rowIndex,speaker,voice,japanese,chinese,choice}));
  const ids=new Set(pairs.map(pair=>pair.id));if(ids.size!==pairs.length)throw Error('EMBEDDED_DUPLICATE_ROW_ID');
  const index=Buffer.from(JSON.stringify({schema:1,adapter:ADAPTER,scanToken,pairs}));
  if(index.length>16<<20)throw Error('EMBEDDED_INDEX_BUDGET');
  const files=plan.writes.map((write,i)=>({file:path.relative(dir,write.file),backup:'embedded-'+i+'.bak',originalSha256:write.originalSha256,patchedSha256:write.patchedSha256}));
  const changed=new Map(plan.writes.map(w=>[w.file,w]));
  const sources=plan.sources.map(s=>({file:path.relative(dir,s.path),bytes:changed.get(s.path)?.next.length||s.bytes,sha256:changed.get(s.path)?.patchedSha256||s.sha256}));
  const m={version:1,adapter:ADAPTER,phase:'prepared',at:new Date().toISOString(),scanToken,coverage:coverage(plan),indexSha256:sha(index),sources,files};
  for(let i=0;i<files.length;i++){_io.atomic(path.join(folder(dir),files[i].backup),plan.writes[i].original);if(sha(read(path.join(folder(dir),files[i].backup)))!==files[i].originalSha256)throw Error('EMBEDDED_BACKUP_VERIFY');}
  _io.atomic(path.join(folder(dir),'embedded-pairs.json'),index);
  _io.atomic(manifestFile(dir),Buffer.from(JSON.stringify(m)));saved=true;
  for(const write of plan.writes){
   progress({phase:'writing',file:write.file,cancellable:false});
   if(_io.running(dir))throw Error('GAME_RUNNING');
   if(sha(read(write.file))!==write.originalSha256)throw Error('SCAN_STALE');
   _io.atomic(write.file,write.next);written.push(write);
   if(sha(read(write.file))!==write.patchedSha256)throw Error('EMBEDDED_WRITE_VERIFY');
  }
  for(const source of m.sources){const file=target(dir,source.file),before=snapshot(file);if(sha(read(file))!==source.sha256||!sameSnapshot(before,snapshot(file)))throw Error('SCAN_STALE');source.snapshot=before;}
  m.indexSnapshot=snapshot(path.join(folder(dir),'embedded-pairs.json'));
  m.watch={dataRoots:dataRoots(dir),directories:plan.directories.filter(d=>path.resolve(d)!==dir).map(d=>({file:path.relative(dir,d),snapshot:snapshot(d)}))};
  m.phase='applied';_io.atomic(manifestFile(dir),Buffer.from(JSON.stringify(m)));
  return {applied:plan.writes.length,cells:plan.pairs.length,patch:true,localIndex:true,coverage:m.coverage};
 }catch(error){
  let clean=true;
  for(const write of written.reverse())try{if(sha(read(write.file))!==write.patchedSha256){clean=false;continue;}_io.atomic(write.file,write.original);}catch{clean=false;}
  if(clean)fs.rmSync(folder(dir),{recursive:true,force:true});
  else if(!saved)error.message='EMBEDDED_ROLLBACK_INCOMPLETE';
  if(!clean)error.rollbackIncomplete=true;
  throw error;
 }finally{release();}
}
function undo(dir,{_io=io()}={}){
 dir=path.resolve(dir);if(_io.running(dir))throw Error('GAME_RUNNING');const m=manifest(dir);if(!m)throw Error('NOT_APPLIED');
 const release=acquireLock(dir,true);const skipped=[];let restored=0;
 try{
  for(const entry of m.files){
   const file=target(dir,entry.file);if(!/^embedded-\d+\.bak$/.test(entry.backup))throw Error('EMBEDDED_MANIFEST_PATH');
   const backup=path.join(folder(dir),entry.backup),original=read(backup);
   if(sha(original)!==entry.originalSha256){skipped.push(entry.file);continue;}
   const current=sha(read(file));if(current===entry.originalSha256){restored++;continue;}
   if(current!==entry.patchedSha256){skipped.push(entry.file);continue;}
   if(_io.running(dir))throw Error('GAME_RUNNING');_io.atomic(file,original);restored++;
  }
  if(!skipped.length)fs.rmSync(folder(dir),{recursive:true,force:true});
  return {restored,skipped};
 }finally{release();}
}
function stamp(dir){
 const m=manifest(dir);if(!m)return '';
 try{return sha(Buffer.from(JSON.stringify([m.indexSha256,...m.sources.map(s=>[s.file,snapshot(target(dir,s.file))]),watchSnapshot(dir,m),snapshot(path.join(folder(dir),'embedded-pairs.json')),snapshot(manifestFile(dir))])));}catch{return 'stale';}
}
function provider(dir){
 dir=path.resolve(dir);const m=manifest(dir);if(!m||!snapshotValid(dir,m))return null;
 const bytes=read(path.join(folder(dir),'embedded-pairs.json'),16<<20);if(sha(bytes)!==m.indexSha256)return null;
 const index=JSON.parse(bytes);if(index.schema!==1||index.scanToken!==m.scanToken||!Array.isArray(index.pairs))return null;
 const pairs=index.pairs,byText=new Map();let position=-1;const initial=stamp(dir);
 pairs.forEach((pair,i)=>{const k=key(pair.japanese);if(!byText.has(k))byText.set(k,[]);byText.get(k).push(i);});
 const contextual=candidates=>{
  if(position<0)return undefined;
  if(candidates.includes(position)&&!candidates.includes(position+1)&&!candidates.includes(position-1))return position;
  if(candidates.includes(position+1)&&!candidates.includes(position+2))return position+1;
  return undefined;
 };
 return {kind:'patch',embedded:true,hasLocalPairs:()=>pairs.some(pair=>key(pair.japanese)&&key(pair.chinese)&&!require('./original-text.cjs').japaneseLine(pair.chinese)&&/[\u3400-\u9fff]/.test(pair.chinese)),position:()=>position,save:()=>position,load:value=>{position=Number.isSafeInteger(value)?value:-1;},cacheKey(text){
  if(stamp(dir)!==initial)return '';
  const k=key(text),candidates=byText.get(k)||[];if(!candidates.length)return '';
  if(new Set(candidates.map(i=>pairs[i].chinese)).size===1)return m.indexSha256+'|text|'+k;
  const at=contextual(candidates);return at===undefined?'':m.indexSha256+'|row|'+pairs[at].id;
 },resolve(text){
  if(stamp(dir)!==initial)return {status:'none',method:'source-changed'};
  const candidates=byText.get(key(text))||[];if(!candidates.length)return {status:'none',method:'not-found'};
  const translations=new Set(candidates.map(i=>pairs[i].chinese));let at;
  if(translations.size===1)at=candidates.length===1?candidates[0]:contextual(candidates)??candidates[0];
  else at=contextual(candidates);
  if(at===undefined)return {status:'none',method:'ambiguous'};
  const shared=translations.size===1&&candidates.length>1&&contextual(candidates)===undefined;
  if(!shared)position=at;const pair=pairs[at];if(!pair.chinese)return {status:'none',method:'untranslated',indices:[at],rowId:pair.id};
  return {status:'exact',method:shared?'same-text':translations.size===1?'unique':'position',indices:[at],translation:pair.chinese,rowId:pair.id,speaker:pair.speaker,source:'embedded-local'};
 }};
}
/* Read copies through the same compiler and record checks as restore. Snapshots
   include file ids and change on a copied installation, so prove all source hashes,
   recompile the backup, and compare every generated patch before accepting it. */
function launchPlan(dir,{originals,active}){
 const tx=require('../core/launch-script-transaction.cjs'),m=manifest(dir),inputs=new Map(originals);
 const invalid=()=>{throw Error('EMBEDDED_CONFLICT');};
 const rel=file=>path.relative(dir,file).split(path.sep).join('/');
 const files=engine._internal.sourceFiles(dir,()=>{},[]);
 if(!m&&!files.some(f=>/\.scenarios\.asset$/i.test(f)))return null;
 const expectations=new Map();
 if(m){
  if(m.phase!=='applied'||m.version!==1||!m.files?.length||m.files.length>files.length||
     m.sources?.length!==files.length||!fs.lstatSync(folder(dir)).isDirectory())invalid();
  const index=target(dir,path.join(BACKUP,'embedded-pairs.json'));
  if(sha(read(index,16<<20))!==m.indexSha256)invalid();
  for(const e of m.files){
   if(!/^embedded-\d+\.bak$/.test(e.backup))invalid();
   const file=tx.target(dir,e.file.split(path.sep).join('/'));
   if(!files.includes(file)||expectations.has(file))invalid();
   const bytes=read(target(dir,path.join(BACKUP,e.backup)));
   if(sha(bytes)!==e.originalSha256)invalid();
   inputs.set(file,bytes);expectations.set(file,e);
  }
 }
 const plan=engine.plan(dir,{originals:inputs,launch:true});
 if(m){
  if(plan.writes.length!==expectations.size)invalid();
  for(const write of plan.writes){
   const e=expectations.get(write.file);
   if(!e||write.originalSha256!==e.originalSha256||write.patchedSha256!==e.patchedSha256)invalid();
  }
  for(const s of plan.sources){
   const saved=m.sources.find(v=>v.file===path.relative(dir,s.path)),changed=expectations.get(s.path);
   if(!saved||saved.sha256!==(changed?.patchedSha256||s.sha256))invalid();
   if(changed&&sha(originals.get(s.path)||read(s.path))!==saved.sha256)invalid();
  }
 }
 const edition='utage:'+sha(Buffer.from(JSON.stringify(plan.sources.map(s=>[rel(s.path),s.sha256]))));
 const {scriptLanguages}=plan;
 const languages=plan.complete&&scriptLanguages.length>1&&plan.pairs.some(row=>!row.choice)?scriptLanguages:[];
 const restorePair=scriptLanguages.length===2&&scriptLanguages.includes('zh');
 const current=active?.language||(m&&restorePair?'ja':'');
 const build=code=>{
  if(!languages.includes(code))invalid();
  const selected=code==='ja'&&restorePair?plan:engine.plan(dir,{originals:inputs,language:code});
  if(selected.token!==plan.token||!selected.complete)invalid();
  return selected.writes.map(w=>({file:rel(w.file),next:w.next,originalSha256:expectations.get(w.file)?.patchedSha256||w.originalSha256}));
 };
 const anchors=plan.sources.filter(s=>!plan.scriptFiles.has(s.path)).map(s=>({file:rel(s.path),sha256:s.sha256}));
 return {edition,languages,scriptLanguages,current,build,anchors};
}
// Restore the fast snapshot only after the original, independently verified bytes are back.
function refreshAfterLaunch(dir){
 const m=manifest(dir);
 if(!m||m.phase!=='applied')return;
 const dirs=[],files=engine._internal.sourceFiles(dir,()=>{},dirs);
 if(files.length!==m.sources.length)return;
 for(const s of m.sources){
  const file=target(dir,s.file);
  if(!files.includes(file)||sha(read(file))!==s.sha256)return;
  s.snapshot=snapshot(file);
 }
 const index=target(dir,path.join(BACKUP,'embedded-pairs.json'));
 if(sha(read(index,16<<20))!==m.indexSha256)return;
 m.indexSnapshot=snapshot(index);
 m.watch={dataRoots:dataRoots(dir),directories:dirs.filter(d=>d!==dir).map(d=>({file:path.relative(dir,d),snapshot:snapshot(d)}))};
 require('../core/japanese-restore.cjs')._internal.writeAtomic(manifestFile(dir),Buffer.from(JSON.stringify(m)));
}
module.exports={scan,apply,undo,provider,stamp,manifest,lockState,ADAPTER,launchPlan,refreshAfterLaunch,_internal:{atomic,valid,snapshotValid,target,summary,coverage,key,acquireLock}};
