// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');

test('preparing a normal build keeps the maintained reader when a legacy snapshot is present',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-reader-source-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,'tools','prepare-reader.cjs'),snapshot=path.join(root,'migration','original-overlay-20261104','app');
 const reader=path.join(root,'web','reader'),modules=path.join(reader,'modules');
 for(const dir of [path.dirname(file),modules,snapshot])fs.mkdirSync(dir,{recursive:true});
 fs.copyFileSync(path.join(__dirname,'../tools/prepare-reader.cjs'),file);
 const manifest=JSON.stringify(['game-style-sync-ui','hook-panel','text-position','local-font']);
 fs.writeFileSync(path.join(reader,'modules.json'),manifest);
 for(const module of JSON.parse(manifest))fs.writeFileSync(path.join(modules,module+'.js'),'// maintained '+module);
 const checkReads=`
  const fs=require('node:fs'),read=fs.readFileSync;
  fs.readFileSync=function(file,...options){
   if(String(file).startsWith(process.argv[2]))throw Error('Normal build read the legacy reader snapshot');
   return read.call(this,file,...options);
  };
  require(process.argv[1]);
 `;
 const result=spawnSync(process.execPath,['-e',checkReads,file,snapshot],{cwd:root,encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
 assert.equal(JSON.parse(result.stdout).source,'committed');
 const retired=spawnSync(process.execPath,[file,'--import-legacy'],{cwd:root,encoding:'utf8',windowsHide:true});
 assert.notEqual(retired.status,0);
 assert.match(retired.stderr,/Legacy snapshot import was retired/);
 assert.equal(fs.readFileSync(path.join(reader,'modules.json'),'utf8'),manifest);
 for(const module of JSON.parse(manifest))assert.equal(fs.readFileSync(path.join(modules,module+'.js'),'utf8'),'// maintained '+module);
});
