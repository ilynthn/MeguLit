'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-13 (review of #2210) the library scan runs in a worker thread (services/library-scan-thread.cjs); library.json has one writer,
   the service thread, so a library setting saved in Settings while a scan finishes is kept. Here 「显示成人内容」 (nsfw) and the
   series switch are saved at the scan's last progress step, twenty scans in a row, and each one is still saved after its scan. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');

test('a library setting saved while the scan finishes is still saved after it',{timeout:300000},async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-scan-settings-'));const root=path.join(temp,'root'),games=path.join(temp,'games');
 const previous=process.env.MEGULIT_ROOT;process.env.MEGULIT_ROOT=root;
 t.after(()=>{if(previous===undefined)delete process.env.MEGULIT_ROOT;else process.env.MEGULIT_ROOT=previous;fs.rmSync(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});});
 for(let i=0;i<12;i++){const dir=path.join(games,'作品'+i);fs.mkdirSync(path.join(dir,'data','scenario'),{recursive:true});fs.writeFileSync(path.join(dir,'game'+i+'.exe'),'MZ');fs.writeFileSync(path.join(dir,'index.html'),'<html></html>');}
 fs.mkdirSync(path.join(root,'data','config'),{recursive:true});
 fs.writeFileSync(path.join(root,'data','config','library.json'),JSON.stringify({setupDone:true,steamPath:'',folders:[games],games:[],nsfw:false,autoSeries:true}));
 const {Settings}=require('../services/settings.cjs'),{Library}=require('../core/library.cjs'),{scanLibrary}=require('../services/library-scan-thread.cjs');
 const layout={root,config:path.join(root,'data','config')};
 for(let run=0;run<20;run++){
  const nsfw=run%2===0,autoSeries=run%2!==0,localePath=path.join(temp,'LocaleEmulator'+run,'LEProc.exe');let saved=false,failed;
  const library=new Library(layout);
  await scanLibrary(library,progress=>{if(progress.total&&progress.done===progress.total){try{new Settings(root).save({scope:'library',values:{nsfw,autoSeries}});const own=new Library(layout);own.state.localePath=localePath;assert.ok(own.write(['localePath']),'the Locale Emulator path was written');saved=true;}catch(error){failed=error;}}},{network:false});
  assert.equal(failed?.message,undefined,`scan ${run+1}: saving the setting while the scan finished failed`);assert.ok(saved,'the setting was saved during the scan');
  const now=new Settings(root).read('library');
  assert.equal(now.nsfw,nsfw,`scan ${run+1}: 显示成人内容 saved during the scan`);
  assert.equal(now.autoSeries,autoSeries,`scan ${run+1}: 自动合集 saved during the scan`);
  assert.equal(new Library(layout).state.localePath,localePath,`scan ${run+1}: Locale Emulator path saved during the scan`);
  assert.equal(JSON.parse(fs.readFileSync(path.join(layout.config,'library.json'),'utf8')).folders[0],games,'the scan kept the folders');
 }
});
