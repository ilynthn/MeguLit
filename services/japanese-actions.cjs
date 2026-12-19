// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* jp_ actions of the bridge: automatic Japanese, restore and import of the Japanese original.
   dispatch passes its own require, so a test that swaps a module inside bridge.cjs reaches these actions too. */
/* 2026-11-15 (night test, 死に逝く君 汉化硬盘版): turning a Chinese overlay off keeps the same program, so the record still said
   contentLanguage zh and the launch was refused with JAPANESE_EXECUTABLE_REQUIRED right after 恢复日文 succeeded. A restore that
   changed files marks the program on record as the Japanese original; its undo marks it translated again. */
const changedFiles=r=>!!r&&((r.removed|0)+(r.replaced|0)+(r.added|0)+(r.imported|0))>0;
async function handle(db,root,request,runtime,{require,fs,path,spawn,importedExecutable,scriptActivity,enableRestoredTranslation,pairRestoredTranslation},dataOnly=false) {
    if (String(request.action).startsWith('jp_fetch_')) {
      if (!runtime) throw Error('PERSISTENT_RUNTIME_REQUIRED');
      runtime.jpFetch??=new (require('./japanese-fetch.cjs').FetchJobs)(root);
      if(request.action==='jp_fetch_status' && request.id==null)return runtime.jpFetch.list(db);
      const row=db.prepare('SELECT * FROM games WHERE id=? AND removed_at IS NULL').get(String(request.id));
      if (!row?.executable) throw Error('GAME_NOT_FOUND');
      return runtime.jpFetch.handle(db,row,request,(action,source)=>handle(db,root,{id:row.id,action,source},runtime,
        {require,fs,path,spawn,importedExecutable,scriptActivity,enableRestoredTranslation,pairRestoredTranslation},true));
    }
    switch(request.action) {
      /* E590 automatic Japanese: notices, global and per-game switch, status, undo */
      case 'jp_auto_notices':{const ja=require('../core/japanese-auto.cjs');return ja.takeNotices(root).map(n=>({...n,title:db.prepare('SELECT title FROM games WHERE id=?').get(n.id)?.title||''}));}
      case 'jp_auto_get':return {enabled:require('../core/japanese-auto.cjs').read(root).enabled};
      case 'jp_auto_set':{const ja=require('../core/japanese-auto.cjs');if(request.id!=null){ja.setGameOff(root,String(request.id),request.off===true);return {ok:true};}return ja.setEnabled(root,request.enabled!==false);}
      case 'jp_auto_status':case 'jp_auto_undo':{const id=String(request.id),row=db.prepare('SELECT executable FROM games WHERE id=? AND removed_at IS NULL').get(id);if(!row?.executable)throw Error('GAME_NOT_FOUND');const dir=path.dirname(row.executable),ja=require('../core/japanese-auto.cjs');
       if(request.action==='jp_auto_status')return ja.status(root,id,dir,{executable:row.executable,...require('./japanese-restore-options.cjs').forExecutable(row.executable)});return require('./embedded-japanese-jobs.cjs').runLegacy(id,dir,{operation:'undo',requestId:request.requestId},async()=>{if(require('../core/japanese-restore.cjs')._internal.gameRunning(dir))throw Error('GAME_RUNNING');const result=ja.undo(root,id,dir,{options:require('./japanese-restore-options.cjs').forExecutable(row.executable)});runtime?.reader?.refreshTextSource?.();return result;});}
      case 'jp_restore_scan':case 'jp_restore_scan_status':case 'jp_restore_scan_cancel':{
       const id=String(request.id),row=db.prepare('SELECT executable FROM games WHERE id=? AND removed_at IS NULL').get(id);if(!row?.executable)throw Error('GAME_NOT_FOUND');
       const jobs=require('./embedded-japanese-jobs.cjs');
       const query={jobId:request.jobId?String(request.jobId):undefined,requestId:request.requestId?String(request.requestId):undefined,retireIfMissing:request.retireIfMissing===true,operation:request.operation};
       if(request.action==='jp_restore_scan_status')return jobs.status(id,query);
       if(request.action==='jp_restore_scan_cancel')return jobs.cancel(id,query);
       return jobs.start(id,path.dirname(row.executable),{requestId:String(request.requestId||'')});}
      case 'jp_restore_list':{const fs=require('node:fs'),path=require('node:path');return db.prepare('SELECT id,title,executable FROM games WHERE removed_at IS NULL ORDER BY title').all().map(g=>{const dir=g.executable?path.dirname(g.executable):'';let hint='';try{if(dir&&(fs.existsSync(path.join(dir,'.megulit-japanese'))||fs.existsSync(path.join(dir,'.megulit-japanese-import'))))hint='applied';else if(dir&&require('../core/japanese-import.cjs').translatedOnly(dir,g.executable))hint='translated';else if(dir&&fs.existsSync(path.join(dir,'dat'))&&fs.readdirSync(path.join(dir,'dat')).some(f=>/\.dbs$/i.test(f)))hint='candidate';else if(dir&&fs.readdirSync(dir).some(n=>/^(scene|gameexe)(jp|ja|en|zh|cn|tw)?\.(pck|dat)$/i.test(n)||/_(jp|ja)\.(xp3|pck|arc|dat)$/i.test(n)))hint='unsupported';}catch{}return dir?{id:g.id,title:g.title,hint:hint||'import',dir:dir.toLowerCase()}:null;}).filter(Boolean).filter((g,i,all)=>all.findIndex(o=>o.dir===g.dir)===i).map(({dir,...g})=>g);}
      case 'jp_restore_steam':case 'jp_restore_detect':case 'jp_restore_apply':case 'jp_restore_undo':case 'jp_import_apply':case 'jp_import_preview':case 'jp_import_cancel':case 'jp_import_reveal':{const id=String(request.id),row=db.prepare('SELECT executable FROM games WHERE id=? AND removed_at IS NULL').get(id);if(!row?.executable)throw Error('GAME_NOT_FOUND');const dir=require('node:path').dirname(row.executable),jr=require('../core/japanese-restore.cjs'),ji=require('../core/japanese-import.cjs');
       if(request.action==='jp_restore_apply'&&request.embedded===true)return require('./embedded-japanese-jobs.cjs').start(id,dir,{operation:'restore',requestId:String(request.requestId||''),scanToken:String(request.scanToken||''),onDone:result=>{
        result.patch=false;
        if(result.already)return;
        const provider=require('./embedded-japanese.cjs').provider(dir);
        result.patch=enableRestoredTranslation({hasPairs:provider?.hasLocalPairs?.()===true,embedded:true},runtime);
       }});
       const jobService=require('./embedded-japanese-jobs.cjs'),knownRequest=request.action==='jp_restore_undo'?jobService.known(id,request.requestId):null;
       if(request.action==='jp_restore_undo'&&(require('./embedded-japanese.cjs').manifest(dir)||knownRequest&&!knownRequest.legacy&&knownRequest.operation==='undo'))return jobService.start(id,dir,{operation:'undo',requestId:String(request.requestId||''),onDone:()=>runtime?.reader?.refreshTextSource?.()});
       const requestDb=db;
       const perform=async(report=()=>{},db=requestDb)=>{
       /* E525 Steam store languages (cached by the Chinese-build guide, fetched in the background when missing) */
       const steamApp=require('../core/game-language-switch.cjs')._internal.steamApp(dir),lsOptions={...require('./japanese-restore-options.cjs').forExecutable(row.executable),executable:row.executable};if(steamApp){try{const net=require('./cn-version-guide.cjs').online(root,{appid:steamApp.appid});if(net.state==='done'&&typeof net.steamJapanese==='boolean')lsOptions.steamJapanese=net.steamJapanese;}catch{}}
       if(request.action==='jp_restore_steam'){if(!steamApp)throw Error('NOT_STEAM');const child=spawn('explorer.exe',['steam://nav/games/details/'+steamApp.appid],{windowsHide:true,detached:true,stdio:'ignore'});child.on('error',()=>{});child.unref();return {ok:true,appid:steamApp.appid};}
       /* E280 Chinese-only packages: say so, and import the script archives from a Japanese original the user points at */
       const imported=ji.detect(dir,row.executable),jio=require('../core/japanese-import-original.cjs'),generic=jio.readManifest(dir)?.adapter===jio.ADAPTER;
       /* E328 after the game is switched to Japanese, the files moved aside are the translation patch: build the
          zero-latency translation from them at once and report whether it worked */
       const withPatch=async r=>{report({phase:'pair'});return {...r,patch:await pairRestoredTranslation(id,runtime)};};
       /* E327 import from a Japanese original the user has: folder, program or archive; preview first, then apply */
       if(request.action==='jp_import_preview'){
        if(request.discoverArchive===true)return jio.discoverArchive(dir,row.executable);
        return imported?.state==='importable'&&/\.exe$/i.test(String(request.source||''))?
         ji.preview(dir,row.executable,String(request.source||'')):jio.preview(dir,String(request.source||''),row.executable);
       }
       if(request.action==='jp_import_cancel'){jio.cleanup(dir);return {ok:true};}
       /* E339: show the .iso made from an installer disc in Explorer (selected, not opened) */
       if(request.action==='jp_import_reveal'){const file=require('node:path').resolve(String(request.path||''));if(!/\.iso$/i.test(file)||!fs.existsSync(file))throw Error('IMPORT_SOURCE_MISSING');require('../core/explorer.cjs').reveal(file,spawn);return {ok:true};}
       if(request.action==='jp_import_apply'&&(imported?.state!=='importable'||request.archiveToken||!/\.exe$/i.test(String(request.source||'')))){
        const beforeWrite=()=>{if(jr._internal.gameRunning(dir))throw Error('GAME_RUNNING');};
        beforeWrite();
        return jio.apply(dir,String(request.source||''),row.executable,{archiveToken:request.archiveToken,beforeWrite,dataOnly,onProgress:report}).then(r=>{
         if(r.archive){let patch=false;try{runtime?.reader?.refreshTextSource?.();const paired=jio.localArchive(row.executable);
          patch=scriptActivity({hasPairs:paired?.coverage.paired>0,perGame:true}).active;}catch{}
          return {...r,patch};}
         try{r.sourceHidden=require('./import-source.cjs').link(db,id,String(request.source||'')).length;}catch{}
         if(r.separate){importedExecutable(db,id,r.exe,'ja');return withPatch(r);}
         if(r.exe&&require('node:path').basename(r.exe).toLowerCase()!==require('node:path').basename(row.executable).toLowerCase())importedExecutable(db,id,r.exe,'ja');else if(changedFiles(r))importedExecutable(db,id,row.executable,'ja');return withPatch(r);
        });}
       if(request.action==='jp_restore_undo'&&generic){if(jr._internal.gameRunning(dir))throw Error('GAME_RUNNING');const r=jio.restore(dir);if(!r.archive&&!r.skipped.length)importedExecutable(db,id,r.exe&&r.exe.toLowerCase()!==row.executable.toLowerCase()?r.exe:row.executable,'zh');return r;}
       if(request.action==='jp_restore_detect'){
        const archive=generic&&jio.archiveManifest(dir);
        if(archive)return {state:'imported',archive:true,verified:!!jio.localArchive(row.executable,archive),coverage:archive.coverage};
        const r=jr.detect(dir,lsOptions);if(imported&&(imported.state==='imported'||['none','unsupported'].includes(r.state)))return imported;
        if(r.state==='already'&&r.adapter==='siglus-dbs')return {...r,state:'resources'};
        /* Cached script indexes and reading history cannot establish what the selected launcher loads now. */
        if(['none','unsupported'].includes(r.state)){const tl=require('../core/translated-launcher.cjs').inspect(row.executable);if(tl.translated)return {state:'translated',executable:row.executable,original:tl.original,...(r.uninstallers?{uninstallers:r.uninstallers}:{})};}
        return r;}
       if(request.action==='jp_import_apply'){if(jr._internal.gameRunning(dir))throw Error('GAME_RUNNING');const r=ji.apply(dir,row.executable,request.source);importedExecutable(db,id,r.exe,'ja');try{r.sourceHidden=require('./import-source.cjs').link(db,id,String(request.source||'')).length;}catch{}return withPatch(r);}
       if(request.action==='jp_restore_undo'&&imported?.state==='imported'){if(jr._internal.gameRunning(dir))throw Error('GAME_RUNNING');const r=ji.restore(dir);if(!r.skipped.length)importedExecutable(db,id,r.exe,'zh');return r;}
       /* E595 a Chinese patch over the release: turned off by the import's backed-up remove step (undo = jp_restore_undo) */
       /* 2026-12-19 one launcher per language (core/language-file-sets.cjs): only the library's program changes */
       if(['jp_restore_apply','jp_restore_undo'].includes(request.action)&&jr.detect(dir,lsOptions).adapter==='language-file-set'){if(jr._internal.gameRunning(dir))throw Error('GAME_RUNNING');
        const r=require('../core/language-file-sets.cjs').target(dir,row.executable,request.action==='jp_restore_apply');importedExecutable(db,id,r.exe,r.language==='ja'?'ja':'zh');return r.language==='ja'?withPatch(r):r;}
       if(request.action==='jp_restore_apply'&&jr.detect(dir,lsOptions).adapter==='overlay-patch'){if(jr._internal.gameRunning(dir))throw Error('GAME_RUNNING');return jio.apply(dir,dir,row.executable,{onProgress:report}).then(r=>{if(changedFiles(r))importedExecutable(db,id,r.exe||row.executable,'ja');return withPatch({...r,applied:r.imported,cells:0});});}
       return request.action==='jp_restore_apply'?withPatch(jr.apply(dir,lsOptions)):jr.restore(dir,lsOptions);
       };
       if(!['jp_restore_apply','jp_restore_undo','jp_import_apply'].includes(request.action))return perform();
       /* the request's database closes as soon as dispatch answers (bridge.cjs, E456); a write that goes on in the background
          records the program and language on a connection of its own, closed when the job ends */
       const background=request.background===true&&!dataOnly;
       return jobService.runLegacy(id,dir,{operation:request.action==='jp_restore_undo'?'undo':'restore',requestId:request.requestId,background},async report=>{
        const jobDb=background?require('./store.cjs').openStore(root):requestDb;
        try{const result=await perform(report,jobDb);if(request.action==='jp_restore_undo')runtime?.reader?.refreshTextSource?.();return result;}
        finally{if(jobDb!==requestDb)jobDb.close();}
       });}
      default:throw Error('UNKNOWN_ACTION');
    }
}
module.exports={handle};
