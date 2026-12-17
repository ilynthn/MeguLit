// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {Downloads}=require('../services/remote-games/downloads.cjs');
const {openStore}=require('../services/store.cjs');
function temp(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'acquire-panel-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:3}));
  return root;
}
async function finish(jobs) {
  await jobs.running.done;
  return jobs.state().jobs[0];
}
test('unfinished jobs keep staging directories out of legacy labels and diagnostics',async t=>{
  const root=temp(t);
  const jobs=new Downloads(root,async()=>{throw Error('unexpected error in '+jobs.jobs[0].stage);});
  jobs.start('example','/Story.zip');
  const job=await finish(jobs);
  assert.equal(job.step,'download');
  const stage=jobs.jobs[0].stage;
  assert.equal(fs.readFileSync(path.join(stage,'.owner'),'utf8'),job.id);
  assert.equal(job.directory,undefined);
  const line=fs.readFileSync(path.join(root,'logs','game-acquire.log'),'utf8');
  assert.ok(!line.includes(root)&&!line.includes(path.basename(stage)));
});
test('legacy storage panel keeps polling with a named, active download during SHA verification',async t=>{
  const root=temp(t),fast=require('../core/fast-download.cjs');
  const jobs=new Downloads(root,async()=>({
    async *list(){yield {name:'Story.zip',path:'/Story.zip',size:5};},
    async file(){return {size:5,url:'https://example.org/file'};}
  }));
  let state;
  t.mock.method(fast,'download',async options=>{
    options.onVerify();
    state=jobs.state();
    throw Error('HASH_MISMATCH');
  });
  jobs.start('example','/Story.zip');
  await finish(jobs);
  assert.equal(state.jobs[0].step,'verify');
  const edge=[process.env.MEGULIT_EDGE,...['ProgramFiles(x86)','ProgramFiles'].map(v=>path.join(process.env[v]||'','Microsoft/Edge/Application/msedge.exe'))];
  if(edge.some(p=>p&&fs.existsSync(p))){
    const {startEdge,startWeb}=require('./library-views-perf.cjs');
    const web=await startWeb();
    let browser;
    try {
      browser=await startEdge(path.join(root,'edge'));
      await browser.send('Page.navigate',{url:'http://127.0.0.1:'+web.address().port+'/remote-games.js'});
      const view=await browser.evaluate(`(async()=>{
        const {openRemoteGames}=await import('/remote-games.js');
        const state=${JSON.stringify(state)};
        let polls=0, polled;
        const again=new Promise(resolve=>{polled=resolve;});
        const d=await openRemoteGames({locale:'zh',api:async(_,req)=>{
          if(req.operation==='list')return {libraries:[]};
          if(++polls===2)polled();
          return state;
        }});
        const row=d.querySelector('.rg-job');
        const label=row.querySelector('p').firstChild.textContent;
        const buttons=[...row.querySelectorAll('button')].map(b=>b.textContent);
        await Promise.race([again,new Promise(resolve=>setTimeout(resolve,2500))]);
        d.close();
        return JSON.stringify({label,buttons,polling:polls>1});
      })()`);
      assert.deepEqual(JSON.parse(view),{label:'下载中',buttons:['暂停','取消'],polling:true});
    } finally {await browser?.stop();web.close();}
  }
  assert.equal(state.jobs[0].status,'downloading');
  assert.equal(state.jobs[0].directory,undefined);
});
test('7-Zip progress with a password-like filename cannot override an extraction error',()=>{
  const {archiveError}=require('../core/seven-zip.cjs');
  const stdout='  35% 1 - encrypted password.txt\r';
  assert.equal(archiveError({stdout,stderr:'ERROR: CRC Failed'}).message,'HOSTED_FORMAT');
  assert.equal(archiveError({stdout,stderr:'ERROR: Wrong password'}).message,'HOSTED_PASSWORD');
});
test('verification, extraction and library failures retain their step',async t=>{
  const root=temp(t);
  const jobs=new Downloads(root,async()=>({
    async *list(){yield {name:'Story.zip',path:'/Story.zip',size:5};},
    async file(){return {size:5,url:'https://example.org/file',sha256:'0'.repeat(64),
      fetch:async()=>new Response('hello',{headers:{'content-length':'5'}})};}
  }));
  jobs.start('example','/Story.zip');
  assert.equal((await finish(jobs)).step,'verify');
  const file=path.join(root,'Test.zip');fs.writeFileSync(file,'broken');
  jobs.local(file);assert.equal((await finish(jobs)).step,'extract');
  const notes=path.join(root,'Notes.zip');
  fs.writeFileSync(notes,require('./helpers/engine-fixtures.cjs').zip({'note.txt':'hello'}));
  jobs.local(notes);
  const job=await finish(jobs);
  assert.equal(job.step,'deploy');assert.equal(job.reasonCode,'no_exe');
  assert.equal(job.directory,path.join(root,'games','Notes'));
});
test('the bridge opens only the job directory and rejects caller paths, missing owners and links',async t=>{
  const root=temp(t),opened=[];
  t.mock.method(require('../core/explorer.cjs'),'open',file=>opened.push(file));
  const {dispatch}=require('../services/bridge.cjs');
  const jobs=new Downloads(root,async()=>{throw Error('HOSTED_NETWORK');});
  jobs.start('example','/Story.zip');
  const {id}=await finish(jobs),stage=jobs.jobs[0].stage;
  const open=extra=>dispatch({action:'remote_game_open_directory',id,...extra},{remoteGames:{downloads:jobs}});
  await open();assert.deepEqual(opened,[fs.realpathSync(stage)]);
  await assert.rejects(open({path:root}),/HOSTED_PATH/);
  await assert.rejects(open({id:'other'}),/HOSTED_MISSING/);
  fs.writeFileSync(path.join(stage,'.owner'),'someone else');
  await assert.rejects(open(),/HOSTED_DESTINATION/);
  const source=path.join(root,'Notes.zip');
  fs.writeFileSync(source,require('./helpers/engine-fixtures.cjs').zip({'note.txt':'hello'}));
  jobs.local(source);const done=await finish(jobs);
  await open({id:done.id});assert.equal(opened.at(-1),fs.realpathSync(done.directory));
  const original=path.join(root,'original');
  fs.renameSync(done.directory,original);
  fs.symlinkSync(original,done.directory,process.platform==='win32'?'junction':'dir');
  await assert.rejects(open({id:done.id}),/HOSTED_DESTINATION/);
  assert.equal(opened.length,2);
});
test('split progress follows size boundaries and stays within the archive',()=>{
  const {volumeAt}=require('../services/remote-games/volumes.cjs');
  assert.deepEqual([0,39,40,79,80,99,100].map(percent=>volumeAt([40,40,20],percent)),[1,1,2,2,3,3,3]);
});
test('Japanese status without id lists active and persisted tasks only, without returning candidate secrets',async t=>{
  const root=temp(t),db=openStore(root);
  const {FetchJobs}=require('../services/japanese-fetch.cjs'),runtime={jpFetch:new FetchJobs(root)};
  const dispatch=require('../services/japanese-actions.cjs').handle;
  const call=extra=>dispatch(db,root,{action:'jp_fetch_status',...extra},runtime,{require:require('node:module').createRequire(require.resolve('../services/japanese-actions.cjs'))});
  const insert=db.prepare('INSERT INTO games(id,title,executable) VALUES(?,?,?)');
  for(const id of ['g1','g2','g3'])insert.run(id,'Title '+id,path.join(root,id+'.exe'));
  runtime.jpFetch.jobs.set('g1',{candidate:{source:'local',candidateId:'c1',file:'secret'},state:{status:'downloading',speed:10}});
  const key=require('node:crypto').createHash('sha256').update('g2').digest('hex');
  const dir=path.join(root,'cache','jp-fetch',key);fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,'job.json'),JSON.stringify({source:'local',candidateId:'c2',file:'secret'}));
  try {
    const {jobs}=await call();
    assert.deepEqual(jobs.map(j=>[j.id,j.title,j.status]).sort(),[['g1','Title g1','downloading'],['g2','Title g2','paused']]);
    assert.equal(JSON.stringify(jobs).includes('secret'),false);
    assert.equal((await call({id:'g1'})).speed,10);
    assert.equal((await call({id:'g3'})).status,'idle');
  } finally { db.close(); }
});
test('novel download reports bytes per second and seconds remaining only while measurable',async t=>{
  const root=temp(t),ctx={root},queue=require('../services/novel/source/downloads.cjs');
  const book=require('../services/novel/source/book-site.cjs');
  t.mock.method(book,'configForOrigin',()=>({origin:'https://example.org'}));
  t.mock.method(book,'bookRef',()=>({id:'fixture',hash:'1'}));
  let report,ready;
  const started=new Promise(r=>{ready=r;});
  t.mock.method(book,'download',async(_,options,send)=>{
    report=send;ready();
    await new Promise(r=>options.signal.addEventListener('abort',r,{once:true}));
    throw Error('stopped');
  });
  t.after(()=>queue.forget(root));
  const {id}=queue.start({id:'fixture'},ctx);
  await started;
  let now=Date.now();t.mock.method(Date,'now',()=>now);
  report({phase:'downloading',received:0,total:0});now+=1000;
  report({phase:'downloading',received:20,total:0});
  assert.equal(queue.list(ctx).tasks[0].eta,null);
  now+=1000;report({phase:'downloading',received:40,total:101});
  const task=queue.list(ctx).tasks[0];assert.equal(task.speed,20);assert.equal(task.eta,4);
  const paused=queue.dispatch({operation:'pause',id},ctx).tasks[0];
  assert.equal(paused.speed,0);assert.equal(paused.eta,null);
});
test('reader forwards the bound game title through the desktop event channel',async t=>{
  const root=temp(t),db=openStore(root);
  try{db.prepare('INSERT INTO games(id,title) VALUES(?,?)').run('g1','Example');}finally{db.close();}
  const events=[],reader=new (require('../services/reader.cjs').Reader)({root,folder:root,libraryOnly:()=>false,emit:(event,data)=>events.push({event,data})});
  reader.gameId='g1';
  await reader.message({type:'requestAdaptation',gameId:'other',title:'spoofed'});
  assert.deepEqual(events,[{event:'adaptation-request',data:{gameId:'g1',title:'Example'}}]);
  const broker=fs.readFileSync(path.join(__dirname,'../desktop/src/broker.rs'),'utf8');
  /* every service event goes to the webview under its own name with its data (since #2549 through deliver, which sends an event the webview did not take again before the next one) */
  assert.match(broker,/if let Some\(event\)=value\["event"\]\.as_str\(\)[\s\S]*?deliver\([^;]*?,event,value\["data"\]\.clone\(\),\|e,d\|app\.emit\(e,d\)/);
  assert.doesNotMatch(broker,/event\s*==\s*"adaptation-request"/);
});
test('split extraction publishes estimated volume and total and remembers a failure after restart',async t=>{
  const root=temp(t),jobs=new Downloads(root);
  for(const [suffix,size] of [['001',40],['002',40],['003',20]])fs.writeFileSync(path.join(root,'Game.7z.'+suffix),Buffer.alloc(size));
  t.mock.method(require('../core/seven-zip.cjs'),'sevenZip',()=> 'fixture');
  t.mock.method(require('../core/seven-zip.cjs'),'unpack',async(_,file,out,{onProgress})=>{
    onProgress(65);
    const state=jobs.state().jobs[0];
    assert.equal(state.volume,2);assert.equal(state.volumes,3);
    assert.equal(state.volumeEstimated,true);
    throw Error('HOSTED_PASSWORD');
  });
  jobs.local(path.join(root,'Game.7z.001'));
  const result=await finish(jobs);
  assert.equal(result.reasonCode,'password');
  const reloaded=new Downloads(root).state().jobs[0];
  assert.equal(reloaded.step,'extract');assert.equal(reloaded.volume,2);
  assert.equal(reloaded.directory,result.directory);
});
test('hosted books expose real byte counters, clearing estimates on import',async t=>{
  const root=temp(t),ctx={root},queue=require('../services/novel/source/downloads.cjs');
  const hosted=require('../services/novel/hosted/index.cjs');
  let ready,finish;
  const started=new Promise(r=>{ready=r;});
  t.mock.method(hosted,'dispatch',async(_,context)=>{
    ready(context);
    return new Promise(resolve=>{finish=()=>resolve({id:'book'});});
  });
  queue.dispatch({operation:'start',task:{kind:'hosted',libraryId:'fixture',ref:'file'}},ctx);
  const transfer=await started;
  try {
    const now=Date.now();t.mock.method(Date,'now',()=>now+1000);
    transfer.onDownloadProgress(50,150);
    const status=queue.list(ctx).tasks[0];
    assert.ok(status.speed>0);
    assert.equal(status.eta,Math.ceil(100/status.speed));
    transfer.onDownloadImport();
    assert.equal(queue.list(ctx).tasks[0].eta,null);
  } finally { finish();await new Promise(r=>setImmediate(r));queue.forget(root); }
});
test('7-Zip emits live progress when extracting a split archive',async t=>{
  const seven=require('../core/seven-zip.cjs'),command=seven.sevenZip();
  if(!command)return t.skip('7-Zip unavailable');
  const root=temp(t),out=path.join(root,'out'),file=path.join(root,'Sample.7z');
  fs.mkdirSync(out);fs.writeFileSync(path.join(root,'data.bin'),Buffer.alloc(8192));
  require('node:child_process').execFileSync(command,['a','-mx=0','-v4096b',file,'data.bin'],{cwd:root,windowsHide:true});
  const seen=[];
  await seven.unpack(command,file+'.001',out,{check(){},space(){},onProgress:n=>seen.push(n)});
  assert.ok(seen.some(n=>n>=0&&n<100),'live progress must be enabled before completion');
  assert.equal(seen.at(-1),100);
  assert.equal(fs.statSync(path.join(out,'data.bin')).size,8192);
});
