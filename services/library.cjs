// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {openStore}=require('./store.cjs');
const normalize=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu,'');
const currentSignature=(stat,saved)=>saved?.size===stat.size&&saved.mtime===stat.mtimeMs&&saved.ctime===stat.ctimeMs;
const signed=(stat,hash)=>({size:stat.size,mtime:stat.mtimeMs,ctime:stat.ctimeMs,hash:hash.digest('hex')});
function signature(file,saved){
 try{
  const stat=fs.statSync(file);
  if(!stat.isFile())return null;
  if(currentSignature(stat,saved))return saved;
  const prepared=memo?.get('s:'+file);
  if(currentSignature(stat,prepared))return prepared;
  const hash=crypto.createHash('sha256'),chunk=Buffer.alloc(1024*1024),fd=fs.openSync(file,'r');
  try{let length;while((length=fs.readSync(fd,chunk,0,chunk.length,null)))hash.update(chunk.subarray(0,length));}
  finally{fs.closeSync(fd);}
  return signed(stat,hash);
 }catch{return saved||null;}
}
async function prepareSignatures(db,items,cache,signal){
 const saved=new Map();
 for(const row of db.prepare("SELECT executable,original FROM games WHERE executable!='' AND json_valid(original)").all()){
  const library=JSON.parse(row.original)?.library;
  if(library?.executableSignature)saved.set(String(library.exe||row.executable).toLowerCase(),library.executableSignature);
 }
 for(const item of items){
  signal?.throwIfAborted();
  if(!item.exe||item.missing||item.steamRejected)continue;
  try{
   const stat=await fs.promises.stat(item.exe),prior=cache.get('s:'+item.exe)||saved.get(item.exe.toLowerCase());
   if(!stat.isFile())continue;
   if(currentSignature(stat,prior)){cache.set('s:'+item.exe,prior);continue;}
   const hash=crypto.createHash('sha256');
   for await(const chunk of fs.createReadStream(item.exe,{highWaterMark:1024*1024,signal}))hash.update(chunk);
   cache.set('s:'+item.exe,signed(stat,hash));
  }catch{signal?.throwIfAborted();/* signature handles missing or unreadable programs when applying the scan. */}
 }
}
/* 2026-11-28 (owner: 1.4.26 游戏库刷新要等特别久) a reconcile resolves each path once: matchGame compares every scanned game with
   every row, and resolving a real path walks the disk (60 new games took 7 s, nearly all of it lstat). Outside a reconcile the
   disk is asked each time, as before. */
let memo=null;
const remember=(key,get)=>{if(!memo)return get();if(!memo.has(key))memo.set(key,get());return memo.get(key);};
const canonical=file=>file?remember('c:'+file,()=>require('./launch-path.cjs').canonical(file).toLowerCase()):'';
const exists=file=>remember('e:'+file,()=>fs.existsSync(file));
function knownPrograms(row,lib){
 return [row.executable,lib.languageLaunch?.exe,...Object.values(lib.languageExecutables||{}),...(lib.variants||[]).map(v=>v.exe)].filter(file=>typeof file==='string'&&file);
}
function matchGame(db,item,{manual=false}={}){
 if(item.mediaId!=null){const row=db.prepare('SELECT * FROM games WHERE legacy_id=?').get(item.mediaId);if(row)return row;}
 if(!item.exe)return null;
 const target=canonical(item.exe),exact=db.prepare("SELECT * FROM games WHERE lower(executable)=lower(?) AND executable!=''").all(item.exe).filter(row=>!JSON.parse(row.original||'{}').mergedInto);
 if(exact.length===1)return exact[0];
 /* 2026-12-19 a Japanese original imported into another edition leaves two rows on one program (import-source.cjs): the
    edition that now starts it, and the original's folder row. The scanned folder's own row (its scanner key and folder) is
    the match; returning none added a new row on every scan, which the dedupe pass then folded away again */
 if(exact.length>1){
  const own=exact.filter(row=>{const lib=JSON.parse(row.original||'{}').library||{};return item.key&&lib.key===item.key&&canonical(lib.dir)===canonical(item.dir||path.dirname(item.exe));});
  return own.find(row=>row.removed_at==null)||own[0]||null;
 }
 const names=new Set([item.title,...item.names||[]].map(normalize).filter(Boolean));
 let sig;
 const matches=db.prepare('SELECT * FROM games').all().filter(row=>{
  if(item.mediaId!=null&&row.legacy_id!=null&&item.mediaId!==row.legacy_id)return false;
  const original=JSON.parse(row.original||'{}');if(original.mergedInto)return false;
  const lib=original.library||{};
  if(knownPrograms(row,lib).some(file=>canonical(file)===target))return true;
  if(!item.missing&&row.executable&&canonical(lib.dir)===canonical(item.dir)&&(item.variants||[]).some(variant=>canonical(variant.exe)===canonical(row.executable)))return true;
  // The scanner keys a work by its install folder; another program in that same folder (crack/original/launcher
  // swap) is the same work, never a second library entry.
  if(item.key&&lib.key===item.key&&!(item.vndbId&&lib.vndbId&&item.vndbId!==lib.vndbId)&&!(item.appid&&lib.appid&&String(item.appid)!==String(lib.appid))&&canonical(lib.dir)===canonical(item.dir||path.dirname(item.exe)))return true;
  if(item.missing||(!row.removed_at&&exists(row.executable)))return false;
  if(item.appid&&lib.appid)return String(item.appid)===String(lib.appid);
  if(item.vndbId&&lib.vndbId)return item.vndbId===lib.vndbId;
  if(![row.title,...lib.names||[]].some(name=>names.has(normalize(name))))return false;
  /* 从 Bangumi 收藏加进库、还没有程序的条目：同名的游戏装上后就接在它上面 */
  if(row.source==='wish'&&!row.executable&&row.removed_at==null)return true;
  const dir=item.dir||path.dirname(item.exe),oldDir=lib.dir||(row.executable&&path.dirname(row.executable));
  if(oldDir&&canonical(oldDir)===canonical(dir)&&(manual||item.engine&&item.engine===lib.engine))return true;
  if(!lib.executableSignature?.hash)return false;
  sig??=signature(item.exe)||{};
  return lib.executableSignature.hash===sig.hash;
 });
 // Legacy duplicates of one folder key: keep updating one row instead of adding a third.
 if(matches.length>1&&item.key&&matches.every(row=>JSON.parse(row.original||'{}').library?.key===item.key))return matches.find(row=>canonical(row.executable)===target&&row.removed_at==null)||matches.find(row=>row.removed_at==null)||matches[0];
 return matches.length===1?matches[0]:null;
}
function activeGameForProgram(db,exe){
 if(!exe)return null;
 const row=rowOfProgram(db,exe);if(row)return row;
 /* the game a launcher on record started (core/game-handoff.cjs) */
 const launcher=require('../core/game-handoff.cjs').entryOf('',exe);return launcher?rowOfProgram(db,launcher):null;
}
function rowOfProgram(db,exe){
 const target=canonical(exe),rows=db.prepare('SELECT * FROM games WHERE removed_at IS NULL').all();
 const exact=rows.filter(row=>canonical(row.executable)===target);
 /* an emulator runs many games: the row of the game it shows now (services/emulator-games.cjs) */
 const emulator=require('./emulator-games.cjs');if(exact.length&&emulator.emulatorOf(exe))return emulator.pickRow(exe,exact);
 if(exact.length)return exact.length===1?exact[0]:null;
 const variants=rows.filter(row=>knownPrograms(row,JSON.parse(row.original||'{}').library||{}).some(file=>canonical(file)===target));
 if(variants.length||path.basename(target)!=='fata.exe')return variants.length===1?variants[0]:null;
 const {launchTarget}=require('./original-engines/krkr-lang.cjs');
 const launchers=rows.filter(row=>canonical(launchTarget(row.executable)?.executable)===target);
 return launchers.length===1?launchers[0]:null;
}
/* The user picked `executable` for this game. What an earlier start worked out for the previous program (the launcher, the
   program put in place of a protected one) no longer applies. Picking the protected program again after it was replaced means
   it runs on this computer: it is started as it is (drmKept). */
function choose(library,before,executable){
 require('../core/launcher-language.cjs').pickProgram(executable);
 const next={...library,executableChosen:true};
 if(before&&canonical(before)===canonical(executable))return next;
 const again=!!next.drm?.wrapped&&!next.launchVia&&canonical(next.drm.wrapped)===canonical(executable);
 delete next.drm;delete next.launchVia;delete next.drmKept;
 if(again)next.drmKept=true;
 return next;
}
/* the programs picked in earlier runs, once per run of MeguLit */
let pickedRead=false;
function readPicked(db){
 if(pickedRead)return;pickedRead=true;const {pickProgram}=require('../core/launcher-language.cjs');
 for(const row of db.prepare("SELECT executable FROM games WHERE original LIKE '%\"executableChosen\":true%'").all())pickProgram(row.executable);
}
function* reconcileGames(db,root,items,{restoreRemoved=false,confirmedFolderMatches},importedLocales){
 let added=0,updated=0;
 if(restoreRemoved){const revive=db.prepare('UPDATE games SET removed_at=NULL WHERE id=?');for(const row of db.prepare('SELECT id,executable,original FROM games WHERE removed_at IS NOT NULL').all()){
  yield;
  if(!JSON.parse(row.original||'{}').mergedInto&&row.executable&&fs.statSync(row.executable,{throwIfNoEntry:false})?.isFile())revive.run(row.id);
 }}
 for(const item of items){
 yield;
 const existing=matchGame(db,item);
 if(item.steamRejected){
  if(existing&&existing.source!=='manual'){
   const original=JSON.parse(existing.original||'{}');
   if(!original.vndbManual){
    original.library={...original.library,...item};
    db.prepare('UPDATE games SET removed_at=COALESCE(removed_at,?),original=? WHERE id=?').run(Math.floor(Date.now()/1000),JSON.stringify(original),existing.id);
    updated++;
   }
  }
  continue;
 }
 // Passive scans leave a removed installation hidden until its executable changes.
 if(existing?.removed_at!=null){if(item.missing||!item.exe||String(existing.executable||'').toLowerCase()===String(item.exe).toLowerCase()||!fs.existsSync(item.exe))continue;db.prepare('UPDATE games SET removed_at=NULL WHERE id=?').run(existing.id);existing.removed_at=null;}
 if(item.missing&&existing?.executable&&existing.executable.toLowerCase()!==String(item.exe||'').toLowerCase()&&fs.existsSync(existing.executable))continue;
 const cover=path.win32.basename(item.cover||''),original=existing?JSON.parse(existing.original):{},saved=original.library||{};
 const sameProgram=!!item.exe&&canonical(saved.exe||existing?.executable)===canonical(item.exe);
 original.library=require('./library-dedupe.cjs').keepMergedEditions(saved,{...saved,...item,executableSignature:signature(item.exe,sameProgram?saved.executableSignature:null)});if(saved.localeMode)original.library.localeMode=saved.localeMode;
 // The folder scanner's cache predates metadata fetched from the details page.
 // Keep that match for the same installation unless the scan identifies a different work.
 const next=original.library;
 if(sameProgram&&saved.hook==='verified')next.hook='verified';
 if((item.source==='folder'||item.source==='manual')&&saved.source===item.source&&item.dir&&canonical(saved.dir)===canonical(item.dir)
    &&sameProgram&&saved.vndbId&&!item.appid&&(!item.vndbId||item.vndbId===saved.vndbId||confirmedFolderMatches?.has(item.dir)===false)
    &&(!saved.executableSignature||saved.executableSignature.hash===next.executableSignature?.hash)){
  next.vndbId=saved.vndbId;
  if(saved.appid&&(saved.vndbSteamAppid===saved.appid||original.vndbManual===saved.vndbId))next.appid=saved.appid;
 }
 /* the work's other titles came from its online records (game-enrichment.cjs: every VNDB title, the Chinese ones too);
    the scanner knows only the folder title and VNDB's main title, so a rescan of the same work adds to them.
    A scan that names another work (another VNDB id or Steam appid) starts its titles over */
 const vnOf=v=>String(v||'').replace(/^v/,''),differs=(a,b)=>!!a&&!!b&&String(a)!==String(b);
 if(Array.isArray(saved.names)&&!differs(vnOf(saved.vndbId),vnOf(next.vndbId))&&!differs(saved.appid,next.appid))next.names=[...new Set([...(Array.isArray(next.names)?next.names:[]),...saved.names].filter(Boolean))];
 const selected=existing&&saved.contentLanguage&&saved.languageExecutables?.[saved.contentLanguage];
 /* the program the user picked in 编辑游戏 (executableChosen) is what 启动游戏 starts: the old folder's versions still match the
    scan to this game, and the scanned program does not replace it while it exists */
 /* A program chosen on a disc or drive that is not connected now is still the choice for this same folder. */
 const chosen=saved.originalExecutableVerified||saved.executableChosen,away=chosen&&!!existing.executable&&canonical(saved.dir)===canonical(item.dir)&&!fs.existsSync(path.parse(existing.executable).root);
 const preserve=existing&&(chosen&&(away||fs.existsSync(existing.executable))||selected&&canonical(saved.dir)===canonical(item.dir));
 const executable=preserve?existing.executable:item.exe||existing?.executable||'';
 if(preserve){original.library.dir=saved.dir;original.library.exe=executable;original.library.contentLanguage=saved.contentLanguage;}
 if(!item.missing&&executable&&item.source!=='steam'&&fs.existsSync(path.parse(executable).root)/* a network drive out of sight (core/mapped-drive.cjs): nothing to inspect */){
  const patch=require('./patch-swap.cjs'),dir=patch.gameDirectory(root,existing?.id||'',executable,item.dir);
  const check=patch.status(root,existing?.id||'',dir,executable,item.engine);
  if(check.issue&&check.issue!==saved.patchIssue)patch.diagnostic(root,existing?.id||item.key||'','patch-scan',check.issue);
  original.library.patchIssue=check.issue||'';
 }
 const coverChanged=item.source==='steam'&&saved.vndbId!==item.vndbId&&!original.coverCustom&&!original.vndbManual;
 /* 2026-11-28 a game first listed by the quick pass under its folder name takes the VNDB name the network pass found, by the
    library's title rule (core/library-title.cjs: a name the user typed stays, a scan's name never replaces the work's, and a
    folder name the scanner still holds, like 「1」 for <library>\1\<game>\game.exe, is no better than the folder) */
 let title=existing?.title||item.title;
 if(existing&&item.vndbId&&item.title&&item.source!=='steam'){const T=require('../core/library-title.cjs'),up=T.upgrade({title,executable,original},item.title,T.scanned(item.title,executable));if(up){title=up.title;Object.assign(original,up.original);}}
 if(existing){db.prepare("UPDATE games SET title=?,executable=?,cover=CASE WHEN ? THEN ? WHEN cover='' AND ?!='' THEN ? ELSE cover END,source=?,original=? WHERE id=?").run(title,executable,Number(coverChanged),cover,cover,cover,existing.source==='manual'?'manual':item.source||existing.source,JSON.stringify(original),existing.id);
  /* 2026-12-19 a rescan that found every game as it was counts none as updated: the network pass then queued every game's
     online details again and asked each window to reload the library, on every start */
  const now=db.prepare('SELECT title,executable,cover,source,original FROM games WHERE id=?').get(existing.id);
  if(['title','executable','cover','source','original'].some(k=>now[k]!==existing[k]))updated++;}
 else if(!item.missing&&!require('./test-copies.cjs').refused(executable)){
  /* E370: a newly added game picks up a matching shared adaptation record (stream memory, locale mode; the layout waits for its first launch) */
  if(importedLocales?.has(item)){if(!original.library.localeMode)original.library.localeMode=importedLocales.get(item);}
  else if(executable&&fs.existsSync(executable))try{
   const imported=require('./shared-adaptation.cjs').importFor(root,{executable,engine:item.engine||'',library:original.library,cheap:true});
   if(imported.applied.includes('locale'))importedLocales?.set(item,original.library.localeMode);
  }catch{}
  const legacy=Number.isSafeInteger(item.mediaId)?item.mediaId:null,preferred=legacy==null?'':'game-'+legacy;
  const id=preferred&&!db.prepare('SELECT 1 FROM games WHERE id=?').get(preferred)?preferred:'game-'+crypto.randomUUID();
  /* the title a scan found, or the program name; core/library-title.cjs tells a folder or program name from a work's */
  const title=item.title||path.win32.basename(item.exe||'');original.titleSource=require('../core/library-title.cjs').scanned(title,executable);
  db.prepare('INSERT INTO games(id,legacy_id,title,executable,cover,source,original) VALUES(?,?,?,?,?,?,?)').run(id,legacy,title,executable,cover,item.source||'scan',JSON.stringify(original));added++;
 }
 }
 return {added,updated};
}
function reconcile(root,items,options={}){
 const db=openStore(root);
 function batch(steps,budget,cache){
  const deadline=performance.now()+budget;
  memo=cache;
  try{
   let step;
   do{step=steps.next();}while(!step.done&&performance.now()<deadline);
   return step;
  }finally{memo=null;}
 }
 function transaction(work){
  db.exec('BEGIN IMMEDIATE');
  try{const result=work();db.exec('COMMIT');return result;}
  catch(error){db.exec('ROLLBACK');throw error;}
 }
 function finish(result,known=null){
  if(result.added)try{require('./library-dedupe.cjs').dedupe(db,root);}catch(error){console.warn('library dedupe',error.message);}
  require('./series.cjs').autoGroup(db,root,known);
  return result;
 }
 async function scan(){
  const {setImmediate:nextTurn}=require('node:timers/promises');
  const signatures=new Map();
  await prepareSignatures(db,items,signatures,options.signal);
  // Match against a connection-local working copy. Later games see earlier matches, while
  // the service can still read and write the live library until the single final commit.
  const columns='id,legacy_id,title,executable,cover,source,original,removed_at';
  const importedLocales=new Map();
  for(;;){
   db.exec(`CREATE TEMP TABLE scan_base AS SELECT ${columns} FROM main.games;
    CREATE TEMP TABLE games AS SELECT * FROM scan_base;
    CREATE UNIQUE INDEX temp.scan_ids ON games(id);
    CREATE UNIQUE INDEX temp.scan_legacy ON games(legacy_id);`);
   try{
    const steps=reconcileGames(db,root,items,options,importedLocales),cache=new Map(signatures);
    let step;
    do{
     options.signal?.throwIfAborted();
     step=batch(steps,24,cache);
     if(!step.done)await nextTurn();
    }while(!step.done);
    const applied=transaction(()=>{
     // A game may have been edited or added during the scan. Re-match against the
     // new rows in that case. Writes to vocabulary or reading history need no retry.
     if(db.prepare(`SELECT EXISTS(SELECT ${columns} FROM main.games EXCEPT SELECT * FROM scan_base)
       OR EXISTS(SELECT * FROM scan_base EXCEPT SELECT ${columns} FROM main.games) AS changed`).get().changed)return false;
     db.exec(`INSERT INTO main.games(${columns})
      SELECT * FROM (SELECT * FROM temp.games EXCEPT SELECT * FROM scan_base) WHERE true
      ON CONFLICT(id) DO UPDATE SET title=excluded.title,executable=excluded.executable,cover=excluded.cover,
        source=excluded.source,original=excluded.original,removed_at=excluded.removed_at`);
     return true;
    });
    if(applied)return step.value;
   }finally{db.exec('DROP TABLE temp.games; DROP TABLE temp.scan_base');}
  }
 }
 /* the games' work ids for the 合集 are judged a slice at a time first (series.cjs gameWorks), not in finish's one pass */
 if(options.responsive)return scan().then(async result=>finish(result,await require('./series.cjs').gameWorks(root,db))).finally(()=>db.close());
 try{return finish(transaction(()=>batch(reconcileGames(db,root,items,options),Infinity,new Map()).value));}finally{db.close();}
}
module.exports={reconcile,choose,readPicked,matchGame,activeGameForProgram,signature};
