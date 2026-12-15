// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'study-catalog-'));
process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
const catalog=require('../services/language-catalog.cjs');
const archive=require('../services/language-archive.cjs');
const {zip}=require('./helpers/engine-fixtures.cjs');
test.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:4}));
const game={query:'The River',appid:'31234',vndbId:'v999',edition:'siglus:'+'a'.repeat(64),engine:'siglus'};
const patch={name:'Steam Windows 简中补丁 v1.2',dir:true,path:'/421',platform:['win'],language:'zh-Hans',vndbId:'v999'};
const full={name:'[Steam 31234] The River [win64] 简体中文.zip',size:10,path:'/a.zip'};
test('a matching title alone, a different work, platform, edition or language never produces a usable offer',()=>{
 const match=(entry,lang='zh-Hans')=>catalog.evidence(game,lang,{...patch,...entry},true);
 assert.equal(match({}).source,'patch');
 assert.equal(catalog.evidence(game,'zh-Hans',full,false).source,'edition');
 for(const bad of [
  {vndbId:null},{vndbId:'v998'},{appid:'31235'},{name:'Windows 简中补丁'},{platform:['Switch','Windows']},
  {name:'Steam 本篇 外传'},{title:'The River Side Story'},{name:'Steam DLC Windows'},{name:'Steam Windows 体験版'},
  {edition:'siglus:'+'b'.repeat(64)},{engine:'rpgmaker'},{name:'Steam RPG Maker Windows'},
  {tags:[{group:'type',code:'machine_polishing'}]},{tags:[{group:'type',code:'ai'}]},
  {name:'Steam Windows 繁體中文'},{language:'en'},{name:'Steam windows',language:'und'}
 ])assert.equal(match(bad),null,JSON.stringify(bad));
 assert.equal(match({},'zh-Hant'),null);
 assert.equal(match({name:'Steam Windows',language:'pt-BR'},'pt-BR').language,'pt-BR');
 assert.equal(match({name:'Steam Windows',language:'pt-BR'},'pt-PT'),null);
 assert.equal(catalog.evidence({...game,release:'r12'},'zh-Hans',{...patch,releaseId:'r123'},true),null);
 assert.equal(catalog.evidence(game,'ja',{...full,name:'Windows Steam 31234 raw.zip'},false),null);
});
test('search keeps only candidates from existing sites and ranks a matching patch above a smaller complete edition',async()=>{
 const args=[];
 const site=(id,rows,patch=false)=>({id,open:()=>({patch,async *search(...a){args.push(a);yield*rows;}})});
 const result=await catalog.search(game,'zh-Hans',[site('games',[full,full,{...full,name:'Windows 简体中文.zip'}]),site('patches',[patch],true)]);
 assert.deepEqual(args,[['/','The River'],['/','The River']]);
 assert.deepEqual(result.candidates.map(r=>r.site),['patches','games']);
 assert.equal(result.rejected,1);
 assert.equal(result.errors,0);
});
test('a changed patch behind the same resource number cannot consume the earlier download confirmation',async()=>{
 let current={...patch},listed=false;
 const site={id:'patches',open:()=>({patch:true,async *search(){yield current;},
   async *list(){listed=true;yield {name:'game.zip',path:'/421/game.zip',dir:false,size:1024};}})};
 const {candidates}=await catalog.search(game,'zh-Hans',[site]);
 for(const fields of [{language:'en'},{size:200},{vndbId:'v123'},{name:'Steam Windows 简中补丁 v1.3'}]){
  current={...patch,...fields};
  await assert.rejects(catalog.files(candidates[0],new AbortController().signal),/SOURCE_CHANGED/);
  assert.equal(listed,false);
 }
});
function read(files,source=game){
 const file='payload.zip';
 fs.writeFileSync(path.join(root,file),zip(files));
 return archive.read(root,[{name:file}],{site:'offline'},source,new AbortController().signal);
}
test('a script archive supplies no executable, save, URL, media, or unrequested file on disk',async()=>{
 const files={'Demo/Setup.exe':'never run','Demo/save/old.sav':'never copy','Demo/dat/text01.dbs':'script','Demo/SceneEN.pck':'edition','Demo/steam_appid.txt':'31234'};
 const result=await read(files);
 assert.deepEqual([...result.keys()],['text01.dbs','SceneEN.pck']);
 assert.equal(result.get('text01.dbs').toString(),'script');
 assert.equal(fs.existsSync(path.join(root,'Demo')),false);
 for(const entry of [
  {'Demo/steam_appid.txt':'41234'},{'Demo/dat/TEXT01.dbs':'duplicate'},{'Other/dat/text99.dbs':'another tree'},
  {'Demo/../unsafe':'bad'},{'Demo/con.txt':'bad'},{'Demo/data/Map001.json':'{}'},{'Demo/file:stream':'bad'}
 ])await assert.rejects(read({...files,...entry}));
 await assert.rejects(read({'Only/Setup.exe':'never run'}));
 assert.equal(archive.diskName('material.part02.rar'),'payload.part02.rar');
 assert.equal(archive.diskName('material.7z.001'),'payload.7z.001');
});

const seven=require('../core/seven-zip.cjs');
test('split and encrypted 7z packages stream only the checked members, never the program',{skip:!seven.sevenZip()},async()=>{
 const command=seven.sevenZip(),run=require('node:util').promisify(require('node:child_process').execFile);
 const source=path.join(root,'bundle'),dir=path.join(source,'dat');
 fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(dir,'text01.dbs'),'script');
 fs.writeFileSync(path.join(dir,'text02.dbs'),'option');
 fs.writeFileSync(path.join(source,'SceneEN.pck'),'engine');
 fs.writeFileSync(path.join(source,'entry.exe'),require('node:crypto').randomBytes(3000));
 const file=path.join(root,'payload.7z');
 await run(command,['a','-t7z','-v1k','-pfixture','-mhe=on',file,'bundle'],{cwd:root,windowsHide:true});
 const first=file+'.001';
 assert.ok(fs.existsSync(file+'.002'));
 const {selectMembers}=require('../core/system-archive.cjs');
 const check=require('../services/remote-games/install.cjs').checkedTree;
 const select=entries=>entries.filter(e=>e.name.endsWith('.dbs'));
 const result=await seven.unpack(command,first,null,{password:'fixture',check:check(),select});
 assert.deepEqual([...result].map(([r,b])=>[r.name,b.toString()]).sort(),[['bundle/dat/text01.dbs','script'],['bundle/dat/text02.dbs','option']]);
 const plain=path.join(root,'plain.7z');
 await run(command,['a','-t7z',plain,'bundle'],{cwd:root,windowsHide:true});
 const tar=await selectMembers(plain,new AbortController().signal,check(),select);
 assert.deepEqual([...tar.values()].map(b=>b.toString()).sort(),['option','script']);
 const entries=await archive.read(root,[{name:'plain.7z'}],{site:'offline'},game,new AbortController().signal);
 assert.deepEqual([...entries.keys()].sort(),['SceneEN.pck','text01.dbs','text02.dbs']);
});
