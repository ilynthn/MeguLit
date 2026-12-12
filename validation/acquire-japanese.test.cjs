// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto');
const {zip}=require('./helpers/engine-fixtures.cjs');
const hash=data=>createHash('sha256').update(data).digest('hex');
function temp(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'jp-acquire-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  return root;
}
const pack={vndbId:'v123',exeSha256:hash('game'),sha256:hash('data'),format:'zip',kind:'langpack',engine:'nscripter',release:'test',size:4,urls:['https://example.org/test.zip']};
test('absence keeps unknown detections separate from confirmed absence',()=>{
  const {summarize}=require('../core/japanese-absence.cjs');
  for(const reason of ['NO_JAPANESE_TEXT','PAZ_CHINESE_ONLY','WAD_NO_JAPANESE'])
    assert.equal(summarize({restore:{reason}}).absent,true);
  assert.equal(summarize({script:{status:'chinese-only'}}).absent,true);
  assert.equal(summarize({restore:{state:'steam-language-pack'}}).absent,true);
  assert.equal(summarize({script:{status:'failed'}}).absent,null);
  assert.equal(summarize({script:{status:'native-japanese'}}).absent,false);
});
test('R2 catalog validates, caches and falls back offline, local agent gets only work identifiers',async t=>{
  const root=temp(t),catalog=require('../services/japanese-catalog.cjs');
  const data={version:1,packages:[pack]};
  assert.deepEqual(catalog.validate({version:1,packages:[{...pack,file:'other.zip',libraryId:'unexpected'}]}),data);
  const worker=(await import('../site/mirror/src/index.mjs')).default;
  const response=await worker.fetch(new Request(catalog.endpoint),{BUCKET:{get:key=>key==='japanese-data.json'?{body:JSON.stringify(data)}:null}});
  assert.deepEqual(await response.json(),data);
  const network={request:async url=>{assert.equal(url,catalog.endpoint);return {bytes:Buffer.from(JSON.stringify(data))};}};
  assert.equal((await catalog.load(root,network,10)).from,'mirror');
  network.request=async()=>{throw Error('offline');};
  assert.deepEqual((await catalog.load(root,network,100)).packages,[pack]);
  assert.equal((await catalog.load(root,network,86400000)).from,'builtin');
  for(const bad of [{sha256:'short'},{urls:['http://example.org/test.zip']},{size:-1}])
    assert.throws(()=>catalog.validate({...data,packages:[{...pack,...bad}]}),/JP_CATALOG/);
  const dir=path.join(root,'data','config');fs.mkdirSync(dir,{recursive:true});
  const code="process.stdin.on('data',b=>{if(Object.keys(JSON.parse(b)).sort().join(',')==='release,title,vndbId') console.log("+JSON.stringify(JSON.stringify(data))+")})";
  fs.writeFileSync(path.join(dir,'japanese-agent.json'),JSON.stringify({enabled:true,command:process.execPath,args:['-e',code]}));
  assert.deepEqual(await catalog.agent(root,{...pack,title:'game',user:'excluded'}),[pack]);
});
test('Japanese archive job verifies real script contents, asks before deploying and restores exact bytes',async t=>{
  const root=temp(t),dir=path.join(root,'game'); fs.mkdirSync(dir);
  const program=path.join(dir,'game.exe'),file=path.join(dir,'0.txt');
  fs.writeFileSync(program,'game');fs.writeFileSync(path.join(dir,'data.dat'),'same');
  const script=text=>Buffer.from('\ufeff*define\r\ngame\r\n*start\r\n'+(text+'@\r\n').repeat(40));
  const cn=script('今天的天气真好，可以出去玩了'),jp=script('今日はいい天気だから外へ遊びに行こう');
  fs.writeFileSync(file,cn);
  const row={id:'1',executable:program,title:'Game',original:'{}'};
  const {FetchJobs}=require('../services/japanese-fetch.cjs'),jobs=new FetchJobs(root);
  const importer=require('../core/japanese-import-original.cjs');
  const invoke=(action,params={})=>jobs.handle(null,row,{action:'jp_fetch_'+action,...params},(op,source)=>
    op==='jp_import_apply'?importer.apply(dir,source,program,{dataOnly:true}):importer.restore(dir));
  const start=async (raw,fields={})=>{
    const bytes=zip({'0.txt':raw,'SaveData01/progress.dat':'foreign'});
    const file=path.join(root,'data.zip');fs.writeFileSync(file,bytes);
    jobs.options.set('1',[{...pack,source:'catalog',file,candidateId:'sample',size:bytes.length,sha256:hash(bytes),...fields}]);
    await invoke('start',{candidateId:'sample'}); await jobs.jobs.get('1').running;
    return invoke('status');
  };
  assert.equal((await start(jp,{sha256:hash('wrong')})).reasonCode,'corrupt');
  assert.equal((await start(cn)).status,'error'); assert.deepEqual(fs.readFileSync(file),cn);
  assert.equal((await start(jp,{engine:'different'})).status,'error');
  const preview=await start(jp); assert.equal(preview.status,'preview',JSON.stringify(preview));
  assert.deepEqual(fs.readFileSync(file),cn);assert.equal(preview.preview.backupBytes,cn.length);
  await assert.rejects(invoke('apply'),/CONFIRM/);
  const result=await invoke('apply',{confirmed:true});
  assert.equal(result.status,'done',JSON.stringify(result));
  assert.deepEqual(fs.readFileSync(file),jp);assert.equal(fs.existsSync(path.join(dir,'SaveData01')),false);
  assert.deepEqual((await invoke('restore')).skipped,[]);assert.deepEqual(fs.readFileSync(file),cn);
});
test('out of space and interrupted replacements preserve all original bytes',async t=>{
  const root=temp(t),game=path.join(root,'game'),src=path.join(root,'source');
  for(const dir of [game,src]){
    fs.mkdirSync(dir);for(const file of ['a.dat','b.dat'])fs.writeFileSync(path.join(dir,file),dir);
  }
  const importer=require('../core/japanese-import-original.cjs');
  const disk=t.mock.method(fs.promises,'statfs',async()=>({bsize:1,bavail:0}));
  await assert.rejects(importer.apply(game,src),/HOSTED_SPACE/);disk.mock.restore();
  const copy=fs.promises.copyFile;let n=0;
  t.mock.method(fs.promises,'copyFile',async(...args)=>{if(++n===2) throw Error('interrupted'); return copy(...args);});
  await assert.rejects(importer.apply(game,src),/interrupted/);
  for(const file of ['a.dat','b.dat'])assert.equal(fs.readFileSync(path.join(game,file),'utf8'),game);
  assert.equal(importer.readManifest(game),null);
});

test('pausing preserves the Japanese download while cancelling removes only that job and its cache',async t=>{
  const root=temp(t),{FetchJobs}=require('../services/japanese-fetch.cjs'),jobs=new FetchJobs(root),row={id:'test'};
  const invoke=op=>jobs.handle(null,row,{action:'jp_fetch_'+op,candidateId:'chosen'});
  jobs.options.set('test',[{...pack,candidateId:'chosen',source:'catalog'}]);
  let ready;
  const started=new Promise(resolve=>{ready=resolve;});
  t.mock.method(require('../core/fast-download.cjs'),'download',async({signal,part})=>{
    fs.writeFileSync(part,'abc');ready();
    await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));
    signal.throwIfAborted();
  });
  await invoke('start');await started;
  const dir=jobs.jobs.get('test').dir,other=path.join(path.dirname(dir),'other');
  fs.writeFileSync(other,'other');
  await invoke('pause');assert.ok(fs.existsSync(path.join(dir,'job.json')));
  assert.ok(fs.readdirSync(dir).some(n=>n.endsWith('.part')));
  const again=new Promise(resolve=>{ready=resolve;});
  await invoke('resume');await again;
  const result=await invoke('cancel');
  assert.equal(result.reasonCode,'cancelled');assert.equal(fs.existsSync(dir),false);
  assert.equal(fs.readFileSync(other,'utf8'),'other');
  assert.equal((await new FetchJobs(root).handle(null,row,{action:'jp_fetch_status'})).status,'idle');
  await assert.rejects(invoke('resume'),/JP_JOB_MISSING/);
});
for(const prefix of ['data','story']) test('KiriKiri language settings switch and restore without touching slots, prefix '+prefix,t=>{
  const game=temp(t),ls=require('../core/game-language-switch.cjs');
  const env={home:game,steamRunning:()=>false,registry:{query:()=>[]}};
  fs.writeFileSync(path.join(game,'data.xp3'),'XP3');
  const data=Buffer.from('\ufeff%[ "textLanguageType" => 2 ]','utf16le'),systems=[],slots=[];
  for(const [folder,suffix] of [['savedata','su.ksd'],['SteamEmu/Saves','sc.ksd'],['savedata','_anchor.ksd'],['savedata','su.kdt']]){
    const dir=path.join(game,folder);fs.mkdirSync(dir,{recursive:true});
    systems.push(path.join(dir,prefix+suffix));slots.push(path.join(dir,prefix+'1.ksd'));
  }
  for(const file of [...systems,...slots])fs.writeFileSync(file,data);
  assert.equal(ls.detect(game,env).state,'restorable');ls.apply(game,env);
  for(const file of systems)assert.match(fs.readFileSync(file,'utf16le'),/=> 0/);
  for(const file of slots)assert.deepEqual(fs.readFileSync(file),data);
  assert.deepEqual(ls.restore(game,env).skipped,[]);
  for(const file of [...systems,...slots])assert.deepEqual(fs.readFileSync(file),data);
});
