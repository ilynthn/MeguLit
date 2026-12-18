// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The Seed's packaged index (core/profiles/seed.cjs, tools/seed-index.cjs): a start reads one file instead of every seed, and the
   games the program knows are exactly those it knows from the seed files; any difference between index and folder reads the files. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const repo=path.join(__dirname,'..');
const seed=require('../core/profiles/seed.cjs');
const {write}=require('../tools/seed-index.cjs');

function copyTree(from,to){fs.mkdirSync(to,{recursive:true});for(const e of fs.readdirSync(from,{withFileTypes:true})){const a=path.join(from,e.name),b=path.join(to,e.name);if(e.isDirectory())copyTree(a,b);else fs.copyFileSync(a,b);}}
function packaged(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-seed-index-')),dir=path.join(root,'The Seed');
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));copyTree(seed.SEED_DIR,dir);write(dir);return dir;}
/* the seed files load() opened (the rule sources it hashes live outside the folder) */
function opened(dir,fn){const real=fs.readFileSync,seen=[];
 fs.readFileSync=function(file,...rest){const rel=path.relative(dir,String(file));if(!rel.startsWith('..')&&!path.isAbsolute(rel))seen.push(rel.split(path.sep).join('/'));return real.call(this,file,...rest);};
 try{return {result:fn(),seen};}finally{fs.readFileSync=real;}}
function fromFiles(dir){const index=path.join(dir,seed.INDEX),off=index+'.off';fs.renameSync(index,off);try{return seed.load(dir);}finally{fs.renameSync(off,index);}}
const names=s=>s.games.map(g=>g.key);

test('a packaged The Seed starts from its index alone and knows exactly the games its seed files give',t=>{
 const dir=packaged(t),files=fromFiles(dir);
 assert.ok(files.games.length>100&&files.versions.size>50,'the repository seeds were read');
 const {result,seen}=opened(dir,()=>seed.load(dir));
 assert.deepEqual(seen,[seed.INDEX],'only the index is read at start');
 assert.deepStrictEqual(result,files);
 // the same objects stay shared (a game's prints and its match prints), as when read from the files
 assert.ok(result.games.every((g,i)=>(g.match.prints===g.prints)===(files.games[i].match.prints===files.games[i].prints)));
 assert.ok(result.games.some(g=>'steamAppId' in g.match&&g.match.steamAppId===undefined),'keys left undefined are kept');
 for(const g of result.games.slice(0,5))assert.equal(seed.versionFor({exeSha256:g.match.exeSha256[0]},result)?.doc.key,g.match.exeSha256[0]);
});

test('an index that does not match its folder is not used: the seed files are read and give the same games',async t=>{
 const check=(label,change)=>t.test(label,tt=>{const dir=packaged(tt);const expected=change(dir);const truth=fromFiles(dir);
  const {result,seen}=opened(dir,()=>seed.load(dir));
  assert.ok(seen.length>100,label+': the seed files were read');
  assert.deepStrictEqual(result,truth);if(expected)expected(result);});
 const first=dir=>{const engine=fs.readdirSync(dir,{withFileTypes:true}).find(d=>d.isDirectory()&&d.name!=='history').name;return {engine,slug:fs.readdirSync(path.join(dir,engine))[0]};};
 await check('a game added',dir=>{const {engine,slug}=first(dir),to=path.join(dir,engine,'zz-added-game');fs.mkdirSync(to);
  const g=JSON.parse(fs.readFileSync(path.join(dir,engine,slug,'game.json'),'utf8'));fs.writeFileSync(path.join(to,'game.json'),JSON.stringify({...g,slug:'zz-added-game',builds:[]}));
  return r=>assert.ok(names(r).includes('zz-added-game'));});
 await check('a game removed',dir=>{const {engine,slug}=first(dir);fs.rmSync(path.join(dir,engine,slug),{recursive:true});return r=>assert.ok(!names(r).includes(slug));});
 await check('a seed edited (other size)',dir=>{const {engine,slug}=first(dir),file=path.join(dir,engine,slug,'game.json'),g=JSON.parse(fs.readFileSync(file,'utf8'));
  fs.writeFileSync(file,JSON.stringify({...g,match:{...g.match,titles:[...(g.match?.titles||[]),'索引测试的新标题']}}));
  return r=>assert.ok(r.games.find(x=>x.key===slug).match.titles.includes('索引测试的新标题'));});
 await check('a version file added',dir=>{const {engine,slug}=first(dir),versions=path.join(dir,engine,slug,'versions');const other=seed.load(dir).versions.values().next().value;
  fs.mkdirSync(versions,{recursive:true});const key='f'.repeat(64);const {slug:_s,game:_g,...doc}=other;fs.writeFileSync(path.join(versions,key+'.json'),JSON.stringify({...doc,key,prints:{exe:key}}));
  return r=>assert.ok(r.versions.has(key));});
 await check('the index damaged',dir=>{fs.writeFileSync(path.join(dir,seed.INDEX),'{"format":1,');});
 await check('an index of another format',dir=>{const f=path.join(dir,seed.INDEX),x=JSON.parse(fs.readFileSync(f,'utf8'));fs.writeFileSync(f,JSON.stringify({...x,format:99}));});
 await check('an index made by other rules',dir=>{const f=path.join(dir,seed.INDEX),x=JSON.parse(fs.readFileSync(f,'utf8'));fs.writeFileSync(f,JSON.stringify({...x,rules:'0'.repeat(64),games:[]}));});
});

test('no index (a checkout, the tests own seeds): the seed files are read as before',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-seed-noindex-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'The Seed');copyTree(seed.SEED_DIR,dir);
 const {result,seen}=opened(dir,()=>seed.load(dir));
 assert.ok(seen.filter(f=>f!==seed.INDEX).length>100);assert.equal(result.errors.length,0);
});

test('the index names every module parse() runs, so new rules never read an old index',()=>{
 /* Only what loading the seeds brings in: modules preloaded through NODE_OPTIONS (CI's no-live-relay / no-real-anki guards)
    are already in require.cache before seed.cjs is required and are not seed code. */
 const code=`const before=new Set(Object.keys(require.cache));
  const seed=require(${JSON.stringify(path.join(repo,'core/profiles/seed.cjs'))});const s=seed.load(process.argv[1]);if(s.errors.length)throw Error(s.errors[0]);
  console.log(JSON.stringify(Object.keys(require.cache).filter(f=>!before.has(f))));`;
 const r=spawnSync(process.execPath,['-e',code,seed.SEED_DIR],{encoding:'utf8',windowsHide:true});
 assert.equal(r.status,0,r.stderr);
 const used=JSON.parse(r.stdout).map(f=>path.relative(path.join(repo,'core'),f).split(path.sep).join('/')).sort();
 assert.deepEqual(used.filter(f=>!seed.RULES.includes(f)),[],'parse() runs code the index stamp does not cover');
 assert.ok(used.includes('profiles/domains.cjs'));
});
