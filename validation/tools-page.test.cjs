// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 (店主: 工具界面也要好好优化…看看我们实际上都有啥工具 可以全部都做进去…包括清理缓存): the Tools page lists the
   maintenance tools MeguLit has (until now two cards, one of them a placeholder), and has a cache cleaner that
   1. measures each kind before anything is deleted,
   2. deletes only after a second confirmation (the service refuses a call without it),
   3. never touches user data: the database, settings, saved scenes and voice, paid translations, offline chapters, Anki
      media, WebView sign-in storage, the hot-update rollback; not even through a link inside a cache folder.
   The cleaner runs on a temporary install folder; the page runs in headless Edge against the real service (skipped
   without Edge). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const ROOT=path.join(__dirname,'..');
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),CI=!!(process.env.CI||process.env.GITHUB_ACTIONS);
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));
const tempRoot=name=>fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-tools-'+name+'-'));

/* every file the user owns, by root-relative path */
const USER_FILES=['data/megulit.sqlite','data/config/preferences.json','data/assets/covers/a.webp','data/sentence-scenes/1.png','data/saved-voice/1.ogg',
 'data/user-dictionaries/mine.json','data/game-memory/g.json','data/novel-translations/book/1.json','data/novel-cache/book/1.json','data/cache/anki-media/clip.mp3',
 'data/original-text/0123456789abcdef/imported.json','data/scene-shots/k/1.png','data/backups/megulit-before-dedupe-1.sqlite','data/ui-state.json',
 'cache/webview-profile/EBWebView/Default/Local Storage/leveldb/000003.log','cache/webview-profile/EBWebView/Default/IndexedDB/x.db',
 'cache/update/hot-rollback/1.4.38/app.js','cache/game-fonts/font.ttf','secrets/key.bin','logs/service-errors.log',
 /* not caches although they look like it: HookBridge's remembered text streams (the first line after a restart is replaced
    from them), the installed voice separation models and pylib, the CG ratings */
 'data/hook-streams/game-123.json','data/vocal-sep/models/htdemucs.th','data/vocal-sep/pylib/torch/__init__.py','data/cg-rating/ratings.json'];
/* what each cache kind holds in this fake install */
const CACHE_FILES={online:['data/cache/avatars/a.webp','data/cache/forum-images/f.webp','cache/vndb-names/v1.json','data/cache/daily-translate.json'],
 cg:['data/cg-cache/0123456789abcdef/1.webp'],voice:['data/voice-cache/clip.ogg'],script:['cache/script-model/m.json','cache/garbro/0123456789abcdef/s.bin'],
 webview:['cache/webview-profile/EBWebView/Default/Cache/Cache_Data/f_000001','cache/webview-profile/EBWebView/GrShaderCache/data_0'],
 downloads:['cache/update/MeguLit-1.4.38.zip','data/cache/anki-installer/anki.exe'],temp:['cache/owner-temp/x.tmp','cache/backup-export-abc/db.sqlite'],
 diagnostics:['data/diagnostics/d.zip']};
const put=(root,rel,bytes)=>{const f=path.join(root,...rel.split('/'));fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,Buffer.alloc(bytes,7));};
function fakeInstall(){
 const root=tempRoot('cache');
 USER_FILES.forEach((rel,i)=>put(root,rel,100+i));
 Object.values(CACHE_FILES).flat().forEach((rel,i)=>put(root,rel,1000+i));
 /* a link inside a cache folder that points at the user's settings: emptying the cache must not follow it */
 const link=path.join(root,'cache','script-model','settings-link');
 fs.symlinkSync(path.join(root,'data','config'),link,'junction');
 return root;
}
const exists=(root,rel)=>fs.existsSync(path.join(root,...rel.split('/')));
const sizeOf=(root,rel)=>fs.statSync(path.join(root,...rel.split('/'))).size;

test('cache cleaner: sizes first, deletes only the caches, never user data (also not through a link)',()=>{
 const cache=require('../services/tools-cache.cjs');const root=fakeInstall();
 try{
  const scan=cache.scan(root);
  const ids=scan.kinds.map(k=>k.id);
  assert.deepEqual(ids,['online','cg','voice','script','webview','downloads','temp','diagnostics'],'every cache kind is measured');
  for(const [id,files] of Object.entries(CACHE_FILES)){
   const want=files.reduce((n,rel)=>n+sizeOf(root,rel),0);
   assert.equal(scan.kinds.find(k=>k.id===id).bytes,want,id+': size is the sum of its files, before anything is deleted');}
  assert.ok(scan.userData>0,'the user data size is reported, so the page can say it is kept');
  for(const rel of [...USER_FILES,...Object.values(CACHE_FILES).flat()])assert.ok(exists(root,rel),'scan deletes nothing: '+rel);

  const result=cache.clear(root,{ids,confirmed:true});
  for(const rel of Object.values(CACHE_FILES).flat())assert.equal(exists(root,rel),false,'cleared: '+rel);
  for(const rel of USER_FILES)assert.ok(exists(root,rel),'user data kept: '+rel);
  assert.ok(exists(root,'data/config/preferences.json'),'the settings behind the link are still there');
  assert.equal(result.freed,Object.values(CACHE_FILES).flat().reduce((n,rel,i)=>n+1000+i,0),'freed space is what was deleted');
  assert.ok(exists(root,'data/cache/avatars'),'the cache folders themselves stay, so the code that fills them keeps working');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('cache cleaner: refuses without the second confirmation, and keeps the caches of a running game or update',()=>{
 const cache=require('../services/tools-cache.cjs');const root=fakeInstall();
 try{
  assert.throws(()=>cache.clear(root,{ids:['online','script']}),/CONFIRM_REQUIRED/);
  assert.throws(()=>cache.clear(root,{ids:['online'],confirmed:'yes'}),/CONFIRM_REQUIRED/);
  for(const rel of Object.values(CACHE_FILES).flat())assert.ok(exists(root,rel),'nothing deleted without confirmation: '+rel);
  assert.throws(()=>cache.clear(root,{ids:['data'],confirmed:true}),/UNKNOWN_CACHE_KIND/);
  const result=cache.clear(root,{ids:['script','downloads','online'],confirmed:true,busy:{game:true,update:true}});
  assert.equal(result.results.find(r=>r.id==='script').skipped,'GAME_RUNNING');
  assert.equal(result.results.find(r=>r.id==='downloads').skipped,'UPDATE_BUSY');
  assert.ok(exists(root,'cache/script-model/m.json')&&exists(root,'cache/update/MeguLit-1.4.38.zip'),'busy kinds untouched');
  assert.equal(exists(root,'data/cache/avatars/a.webp'),false,'the other kinds are still cleared');
  for(const rel of cache.PROTECTED)for(const kind of cache.KINDS)for(const t of cache.targets(root,kind)){
   const p=path.join(root,...rel.split('/'));assert.ok(!path.resolve(t.path).toLowerCase().startsWith(path.resolve(p).toLowerCase()),kind.id+' never targets '+rel);}
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('cache cleaner: 旧诊断包 and 游戏语音缓存 keep the hook streams and the voice separation component',()=>{
 const cache=require('../services/tools-cache.cjs');const root=fakeInstall();
 try{
  cache.clear(root,{ids:['diagnostics','voice'],confirmed:true});
  assert.equal(exists(root,'data/diagnostics/d.zip'),false,'old diagnostic packages are cleared');
  assert.ok(exists(root,'data/hook-streams/game-123.json'),'the remembered text stream stays, so the first line after a restart is still replaced');
  assert.ok(exists(root,'data/vocal-sep/models/htdemucs.th')&&exists(root,'data/vocal-sep/pylib/torch/__init__.py'),'the installed voice separation component stays');
  assert.ok(!cache.KINDS.some(k=>(k.dirs||[]).some(d=>/hook-streams|vocal-sep|cg-rating/.test(d))),'no cache kind lists them');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('cache cleaner: a one-click Anki install that is downloading keeps its .msi.part',()=>{
 const cache=require('../services/tools-cache.cjs');const root=fakeInstall();
 try{
  put(root,'data/cache/anki-installer/anki-25.02-windows.msi.part',4096);
  const idle={phase:'idle'};
  for(const phase of ['downloading','installing','connecting']){
   const busy=cache.busyState({update:()=>idle,anki:()=>({phase})});
   assert.equal(busy.update,true,'Anki install '+phase+': downloads are busy');
   const result=cache.clear(root,{ids:['downloads'],confirmed:true,busy});
   assert.equal(result.results[0].skipped,'UPDATE_BUSY');
   assert.ok(exists(root,'data/cache/anki-installer/anki-25.02-windows.msi.part'),'the half-downloaded installer stays while Anki is '+phase);}
  for(const phase of ['idle','done','error'])assert.equal(cache.busyState({update:()=>idle,anki:()=>({phase})}).update,false,'Anki install '+phase+': not busy');
  assert.equal(cache.busyState({update:()=>({phase:'downloading'}),anki:()=>idle}).update,true,'an app update downloading is still busy');
  assert.equal(cache.busyState({gamePid:4242,update:()=>idle,anki:()=>idle}).game,true,'a running game is busy');
  cache.clear(root,{ids:['downloads'],confirmed:true,busy:cache.busyState({update:()=>idle,anki:()=>({phase:'done'})})});
  assert.equal(exists(root,'data/cache/anki-installer/anki-25.02-windows.msi.part'),false,'cleared once the install is done');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('tools page lists every existing maintenance tool, in Chinese, English and Japanese',async()=>{
 const page=await import(pathToFileURL(path.join(ROOT,'web','tools-page.js')).href);
 const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
 /* the inventory in the PR: tools that exist somewhere in MeguLit and get a card here */
 const INVENTORY=['jp-restore','rescan','library','cache','packs','adaptation','feedback','anki','update','backup','reset','uninstall'];
 for(const locale of ['zh','en','ja']){
  const html=page.toolsPageHTML(locale,esc),w=page.toolsWords(locale);
  for(const id of INVENTORY){
   assert.match(html,new RegExp('data-tool-id="'+id+'"'),locale+': card for '+id);
   for(const k of ['name','what','when','touches','undo','go'])assert.ok(String(w.tools[id]?.[k]||'').trim(),locale+': '+id+'.'+k+' is written');}
  for(const id of page.CACHE_KINDS)assert.equal(w.cache.kinds[id]?.length,3,locale+': cache kind '+id+' has a name, what it is and what happens after');
  assert.doesNotMatch(w.cache.kinds.voice.join(' '),/人声分离|separation|分離/,locale+': the voice cache does not claim to hold the voice separation component');
  assert.doesNotMatch(w.cache.kinds.diagnostics.join(' '),/读取记录|read log|読み取り記録/,locale+': 旧诊断包 does not claim the hook streams');
  assert.doesNotMatch(html,/data-tool="1"|toolPending/,locale+': no placeholder card without a backend');
  for(const [,target] of w.faqs)assert.ok(INVENTORY.includes(target),locale+': common problem points at a card');
 }
 const bridge=fs.readFileSync(path.join(ROOT,'services','bridge.cjs'),'utf8');
 for(const action of ['tools_cache_scan','tools_cache_clear'])assert.match(bridge,new RegExp("case '"+action+"'"),'the service answers '+action);
});

test('tools page: cache clearing and forced Anki repair ask first; cancelling sends nothing',{skip:!hasEdge&&'Edge not installed',timeout:CI?400000:180000},async()=>{
 const {openAppPage}=require('./helpers/edge-page-ready.cjs');
 const {startService,startWeb,startEdge}=require('./library-views-perf.cjs');
 const temp=tempRoot('page'),root=path.join(temp,'root');fs.mkdirSync(root);
 put(root,'cache/script-model/m.json',3*1024*1024);put(root,'data/cache/avatars/a.webp',2*1024*1024);
 const service=startService(root);let web,cdp;const asked=[];
 try{
  web=await startWeb({warm:service.warm,call:request=>{asked.push(request);if(request.action==='anki_repair')return {running:true,repaired:true};return service.call(request);}});
  cdp=await startEdge(path.join(temp,'edge'));
  await service.call({action:'settings_save',scope:'anki',values:{ankiUrl:'http://127.0.0.1:9/',ankiAutoStart:false,ankiPath:''}}).catch(()=>{});
  await openAppPage(cdp,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);
  await cdp.evaluate(`(async()=>{document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});await window.__megulitTest.navigate('tools');return 1;})()`);
  await cdp.evaluate(`new Promise((resolve,reject)=>{const t=Date.now();(function wait(){if(document.querySelector('[data-cache-kind=script]'))return resolve(1);if(Date.now()-t>20000)return reject(Error('no cache rows'));setTimeout(wait,100);})();})`);
  const cards=await cdp.evaluate(`[...document.querySelectorAll('.tk-card')].map(c=>c.dataset.toolId)`);
  for(const id of ['jp-restore','rescan','cache','anki','backup','feedback','adaptation'])assert.ok(cards.includes(id),'card on the page: '+id);
  const size=await cdp.evaluate(`document.querySelector('[data-kind=script] .tk-row-size b').textContent`);
  assert.match(size,/^3 MB$/,'the size is shown before clearing: '+size);

  const dialogOpen=`!!document.querySelector('dialog.tk-dialog[open]')`;
  await cdp.evaluate(`(()=>{const i=document.querySelector('[data-cache-kind=script]');i.checked=true;i.dispatchEvent(new Event('change'));document.querySelector('[data-cache-clear]').click();return 1;})()`);
  await sleep(300);
  assert.equal(await cdp.evaluate(dialogOpen),true,'清理 opens a confirmation');
  assert.ok(!asked.some(r=>r.action==='tools_cache_clear'),'nothing is cleared while the confirmation is open');
  await cdp.evaluate(`(()=>{document.querySelector('dialog.tk-dialog [data-x=cancel]').click();return 1;})()`);await sleep(300);
  assert.ok(!asked.some(r=>r.action==='tools_cache_clear'),'cancel clears nothing');
  assert.ok(fs.existsSync(path.join(root,'cache','script-model','m.json')));

  await cdp.evaluate(`(()=>{document.querySelector('[data-cache-clear]').click();return 1;})()`);await sleep(300);
  await cdp.evaluate(`(()=>{document.querySelector('dialog.tk-dialog [data-x=ok]').click();return 1;})()`);
  await cdp.evaluate(`new Promise((resolve,reject)=>{const t=Date.now();(function wait(){if(/3(\\.0+)? MB/.test(document.querySelector('[data-cache-result]')?.textContent||''))return resolve(1);if(Date.now()-t>20000)return reject(Error('no result: '+document.querySelector('[data-tool-id=cache]').textContent.slice(0,300)));setTimeout(wait,100);})();})`);
  const sent=asked.filter(r=>r.action==='tools_cache_clear');
  assert.equal(sent.length,1);assert.deepEqual(sent[0].ids,['script']);assert.equal(sent[0].confirmed,true);
  assert.equal(fs.existsSync(path.join(root,'cache','script-model','m.json')),false,'confirmed: the ticked cache is gone');
  assert.ok(fs.existsSync(path.join(root,'data','cache','avatars','a.webp')),'the unticked cache stays');

  await cdp.evaluate(`(()=>{document.querySelector('[data-run=anki-repair]').click();return 1;})()`);await sleep(300);
  assert.equal(await cdp.evaluate(dialogOpen),true,'强制修复 opens a confirmation');
  await cdp.evaluate(`(()=>{document.querySelector('dialog.tk-dialog [data-x=cancel]').click();return 1;})()`);await sleep(300);
  assert.ok(!asked.some(r=>r.action==='anki_repair'),'cancel does not touch Anki');

  await cdp.evaluate(`(()=>{const i=document.querySelector('[data-tools-search]');i.value='anki';i.dispatchEvent(new Event('input'));return 1;})()`);
  const shown=await cdp.evaluate(`[...document.querySelectorAll('.tk-card')].filter(c=>!c.hidden).map(c=>c.dataset.toolId)`);
  assert.deepEqual(shown,['anki'],'search narrows the page to the matching tool');
 }finally{await cdp?.stop();web?.close();await service.stop();await sleep(400);try{fs.rmSync(temp,{recursive:true,force:true});}catch{}}
});
