// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/source-fixture.cjs');
const test = require('node:test'), assert = require('node:assert/strict');
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const { RemoteGames } = require('../services/remote-games/index.cjs');
const { provider } = require('../services/remote-games/providers.cjs');
const connections = require('../services/remote-connections.cjs');
const { zip } = require('./helpers/engine-fixtures.cjs');
const crypt = (op,x) => op === 'seal' ? Buffer.from(x).toString('base64') : Buffer.from(x,'base64').toString();
const fixture = key => fs.readFileSync(path.join(__dirname,'fixtures','remote-games','shinnku-'+key+'.html'));
const address = 'https://www.files-a.invalid/files/galgame0';
const config = { protocol:'site-index',address };
function offline(t,read) {
  t.mock.method(require('node:https'),'request',(url,options,reply)=>{
    const req=new (require('node:events').EventEmitter)();
    req.setTimeout=()=>{};
    req.end=()=>{
      const res=require('node:stream').Readable.from([read(url.href)]);
      res.statusCode=200; res.headers={'content-type':'text/html'}; reply(res);
    };
    return req;
  });
}
function temp(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'acquire-'));
  t.after(() => fs.rmSync(root,{ recursive:true,force:true }));
  return root;
}
async function wait(s) {
  while (s.downloads.running) await s.downloads.running.done;
  return (await s.handle({ operation:'state' })).jobs[0];
}
test('HTTP listing on a known website requests consent before any probes', async t => {
  const s = new RemoteGames(temp(t),{ open:async()=>({ async *list(){ throw connections.error('FORMAT'); } }) });
  await assert.rejects(s.handle({ operation:'test',protocol:'http-index',address }),/HOSTED_CONSENT/);
});
test('recorded directory and native search stay inside the selected subtree, consent gates saved connections', async t => {
  offline(t,url=>fixture(url.includes('/search?')?'results':'root'));
  const calls = [];
  const s = new RemoteGames(temp(t),{ crypt,open:(cfg,signal)=>provider(cfg,signal,{ request:async url=>{
    calls.push(String(url)); return { bytes:fixture(String(url).includes('/search?')?'results':'root') };
  } }) });
  s.sites={ accepted:()=>true };
  const input={...config,name:'真红生肉',protocol:'http-index'};
  assert.deepEqual(await s.handle({operation:'test',...input}),{connected:true,protocol:'site-index'});
  const {id:libraryId}=await s.handle({operation:'save',...input});
  const rows=await s.handle({operation:'browse',libraryId});
  assert.equal(rows.items.length,8);
  assert.equal(rows.items.find(i=>i.name==='README.md').size,84);
  assert.equal(rows.items.find(i=>i.name==='预览图').dir,true);
  const results=await s.handle({operation:'browse',libraryId,query:'README.md'});
  assert.deepEqual(results.items.map(i=>i.path),['/README.md','/readme.md']);
  assert.equal(calls.filter(x=>x.includes('/search?q=README.md')).length,1);
  s.sites.accepted=()=>false;
  await assert.rejects(s.handle({operation:'browse',libraryId}),/HOSTED_CONSENT/);
  await assert.rejects(s.handle({operation:'test',...config}),/HOSTED_CONSENT/);
  /* one of them reads the site root once for its section names (site-index.cjs tags) */
  assert.equal(calls.length,5);
});
test('local zip is installed once, preserves source and uses the archive title',async t=>{
  const root=temp(t), s=new RemoteGames(root);
  const file=path.join(root,'Example [Steam].zip');
  fs.writeFileSync(file,zip({'Story/game.exe':Buffer.alloc(210000),'Story/data.xp3':'story'}));
  const request={operation:'local_archive',path:file};
  const j=await s.handle(request), done=await wait(s);
  assert.equal(done.status,'done',done.reason);
  assert.equal(done.directory,path.join(root,'games','Example'));
  assert.ok(fs.existsSync(file));
  assert.equal((await s.handle(request)).id,j.id);
  const db=require('../services/store.cjs').openStore(root);
  try { assert.equal(db.prepare('select title from games where id=?').get(done.gameId).title,'Example'); }
  finally { db.close(); }
});
test('local import leaves save slots alone and detects same-size edits before reverting',async t=>{
  const jp=require('../core/japanese-import-original.cjs'), root=temp(t);
  const game=path.join(root,'game'), source=path.join(root,'src');
  for(const d of [game,source]){
    fs.mkdirSync(path.join(d,'SaveData01'),{recursive:true});
    fs.writeFileSync(path.join(d,'SaveData01','slot.dat'),d);
    fs.writeFileSync(path.join(d,'script.dat'),d===game?'old':'new');
  }
  await jp.apply(game,source);
  assert.equal(fs.readFileSync(path.join(game,'SaveData01','slot.dat'),'utf8'),game);
  const file=path.join(game,'script.dat'), st=fs.statSync(file);
  fs.writeFileSync(file,'fix'); fs.utimesSync(file,st.atime,st.mtime);
  assert.deepEqual(jp.restore(game).skipped,['script.dat']);
  assert.equal(fs.readFileSync(file,'utf8'),'fix');
});

test('home and file SSR links use only the configured download origin',async()=>{
  const seen=[];
  const net={request:async url=>({bytes:fixture(url.endsWith('/files')?'dirs':'public')}),
    stream:async (url,opts)=>{
      seen.push([url,opts.credentials]);
      return {status:200,ok:true,headers:new Headers({'content-length':'313'}),body:{destroy(){}}};
    }};
  const source=await provider({...config,address:'https://files-a.invalid/'},null,net);
  const rows=await Array.fromAsync(source.list('/'));
  assert.deepEqual(rows.map(r=>r.name),['shinnku','galgame0']);
  const item={name:'README.md',path:'/shinnku/0/win/VenusBlood FRONTIER/README.md',size:313};
  assert.equal((await source.file(item)).size,313);
  assert.deepEqual(seen,[['https://zd.files-a-cdn.invalid/file/shinnku/0/win/VenusBlood%20FRONTIER/README.md',false]]);
  net.request=async()=>({bytes:Buffer.from('<a href="https://other.invalid/README.md">')});
  await assert.rejects(source.file(item),/HOSTED_FORMAT/);
});
test('automatic detection tries public settings and DAV before IIS, h5ai and file lists',async t=>{
  const http=require('node:http');
  let html,methods=[];
  const server=http.createServer((req,res)=>{
    methods.push(req.method+' '+req.url);
    if (req.url.endsWith('/api/public/settings')) return res.writeHead(404).end();
    if (req.method==='PROPFIND') return res.writeHead(405).end();
    res.end(html);
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r)); t.after(()=>server.close());
  const address='http://127.0.0.1:'+server.address().port+'/games/';
  const s=new RemoteGames(temp(t),{crypt});
  for (html of ['<title>server - /games/</title><pre>123 <a href="A.zip">A</a></pre>',
    '<table id="fallback"><a href="A.zip">A</a></table>','<ul class="file-list"><a href="A.zip">A</a></ul>']) {
    methods=[];
    const lib=await s.handle({operation:'save',address,protocol:'webdav'});
    assert.equal(lib.protocol,'http-index');
    assert.deepEqual(methods,['GET /games/api/public/settings','PROPFIND /games/','GET /games/']);
    assert.equal((await s.handle({operation:'browse',libraryId:lib.id})).items[0].name,'A.zip');
  }
  html='<h1>other</h1>';
  await assert.rejects(s.handle({operation:'test',address}),/HOSTED_WEBSITE/);
});
test('search batches do not wait on a failed source, group matching aliases and resolve all volumes for details',async t=>{
  const root=temp(t),db=require('../services/store.cjs').openStore(root);
  db.prepare('INSERT INTO games(id,title,original) VALUES(?,?,?)').run('sample','Example',JSON.stringify({vndbManual:'v123'})); db.close();
  let unblock;
  const gate=new Promise(r=>{unblock=r;});
  const items=[1,2].map(i=>({path:'/Example [Steam].7z.00'+i,name:'Example [Steam].7z.00'+i,size:i}));
  const s=new RemoteGames(root,{crypt,open:async cfg=>({site:cfg.name,urlFor:key=>address+key,
    async *search(){ if(cfg.name==='bad'){await gate; throw Error('HOSTED_NETWORK');} yield* items; },
    async *list(){yield* items;}
  })});
  s.sites={accepted:()=>true};
  for(const name of ['good','bad']) connections.save(root,{...config,name},crypt);
  const batch=await s.handle({operation:'search',query:'Example'});
  assert.equal(batch.done,false); assert.equal(batch.items.length,1);
  const row=batch.items[0];
  assert.equal(row.vndbId,'v123'); assert.equal(row.version,'Steam');
  unblock();
  const last=await s.handle({operation:'search',cursor:batch.cursor});
  assert.equal(last.done,true); assert.equal(last.errors[0].reasonCode,'network');
  const info=await s.handle({operation:'detail',libraryId:row.libraryId,path:row.path});
  assert.equal(info.files.length,2);assert.equal(info.size,3);
  await assert.rejects(s.handle({operation:'install',libraryId:row.libraryId,path:row.path}),/CONSENT/);
});
test('manual selection is limited to the extracted folder',async t=>{
  const root=temp(t),s=new RemoteGames(root),file=path.join(root,'Notes.zip');
  fs.writeFileSync(file,zip({'hello.txt':'hello'}));
  await s.handle({operation:'local_archive',path:file});
  const j=await wait(s); assert.equal(j.reasonCode,'no_exe');
  const outside=path.join(root,'other.exe'),inside=path.join(j.directory,'selected.exe');
  for (const f of [outside,inside]) fs.writeFileSync(f,Buffer.alloc(210000));
  const select=executable=>s.handle({operation:'select_exe',id:j.id,executable});
  await assert.rejects(select(outside),/HOSTED_PATH/);
  assert.equal((await select(inside)).status,'done');
});
test('volumes require contiguous siblings, and an ending zip for z01',()=>{
  const {ordered}=require('../services/remote-games/volumes.cjs');
  for(const names of [['A.part01.rar','A.part02.rar'],['A.7z.001','A.7z.002'],['A.zip','A.z01','A.z02']]){
    const group=names.map(name=>({name}));
    assert.deepEqual(ordered([...group].reverse()),group);
    assert.throws(()=>ordered(group.slice(1)),/VOLUMES/);
  }
});
test('7-Zip extracts encrypted split fixture, password never stored and retry reuses files',async t=>{
  const {sevenZip}=require('../core/seven-zip.cjs'),command=sevenZip();
  if (!command) return t.skip('requires local 7-Zip');
  const root=temp(t),s=new RemoteGames(root),file=path.join(root,'Sample.7z');
  fs.writeFileSync(path.join(root,'game.exe'),Buffer.alloc(210000));
  fs.writeFileSync(path.join(root,'data.xp3'),'fixture');
  const password='fixture-only';
  require('node:child_process').execFileSync(command,['a','-v128b','-p',file,'game.exe','data.xp3'],{cwd:root,windowsHide:true,input:password+'\n'+password+'\n'});
  assert.ok(fs.existsSync(file+'.002'));
  const job=await s.handle({operation:'local_archive',path:file+'.002'});
  assert.equal((await wait(s)).reasonCode,'password');
  await s.handle({operation:'resume',id:job.id,password});
  const done=await wait(s);
  assert.equal(done.status,'done',done.reason);
  assert.ok(fs.existsSync(file+'.001'));
  assert.ok(!fs.readFileSync(s.downloads.stateFile,'utf8').includes(password));
});
test('download failures have stable reasons and safe localized details',t=>{
  const root=temp(t),{failure}=require('../services/remote-games/failure.cjs');
  for(const [code,reason] of Object.entries({ETIMEDOUT:'network',HOSTED_AUTH:'site_blocked',ENOSPC:'disk_full',
    HOSTED_PASSWORD:'password',HOSTED_VOLUMES:'volumes_missing',CRC:'corrupt',HOSTED_NO_EXE:'no_exe',HOSTED_CANCELLED:'cancelled',
    'Unusual failure https://example.org/x?token=hidden':'unknown'})){
    const result=failure(root,Error(code));
    assert.equal(result.reasonCode,reason); assert.ok(result.detail&&result.details.ja&&result.details.en);
  }
  const log=fs.readFileSync(path.join(root,'logs','game-acquire.log'),'utf8');
  assert.match(log,/Unusual failure/); assert.doesNotMatch(log,/hidden/);
});

test('Moyu homepage, public resource search, patch details and allowlisted ZIP are replayed offline',async t=>{
  offline(t,()=>fs.readFileSync(path.join(__dirname,'fixtures','remote-games','moyu-home.html')));
  const root=temp(t),requests=[];
  const s=new RemoteGames(root,{crypt,open:(cfg,signal)=>provider(cfg,signal,{
    async request(url) {
      const u=new URL(url); requests.push(u);
      const name=u.pathname==='/'?'home.html':u.pathname==='/resource/6824'?'detail.html':'search.json';
      return {bytes:fs.readFileSync(path.join(__dirname,'fixtures','remote-games','moyu-'+name))};
    }
  })});
  s.sites={accepted:()=>true};
  const {id:libraryId}=await s.handle({operation:'save',protocol:'http-index',address:'https://files-d.invalid/'});
  assert.equal((await s.handle({operation:'browse',libraryId})).items[0].path,'/35838');
  const result=await s.handle({operation:'search',query:'心跳文学部'});
  assert.equal(result.items[0].vndbId,'v21905'); assert.equal(result.items[0].language,'zh-Hans');
  assert.match(result.items[0].version,/patch/); assert.ok(result.items[0].cover.startsWith('https://image.board-c.cover-d.invalid/'));
  assert.equal(requests.at(-1).searchParams.get('content_limit'),'sfw');
  const info=await s.handle({operation:'detail',libraryId,path:result.items[0].path});
  assert.equal(info.sourceUrl,'https://www.files-d.invalid/resource/6824');
  assert.match(info.files[0].name,/\.zip$/);
  assert.ok(!JSON.stringify(info).includes('dl.cdn-d.invalid'));
});

test('website installation transfers the selected archive only, cleans up and remembers a dismissed success',async t=>{
  const root=temp(t),payload=zip({'game.exe':Buffer.alloc(210000),'data.xp3':'story'});
  const html=fixture('root').toString().replaceAll('README.md','Example.zip').replace('":84','":'+payload.length);
  const link='https://galgame-1.s3.us-west-004.backblazeb2.com/test/Example.zip?X-Amz-Signature=a';
  let requests=0;
  const s=new RemoteGames(root,{crypt,open:(cfg,signal)=>provider(cfg,signal,{
    async request(url) { return {bytes:Buffer.from(url===address?html:'<a href="'+link+'">Download</a>')}; },
    async stream(url,opts) {
      assert.equal(opts.credentials,false);
      if (url==='https://www.files-a.invalid/api/r2/download-url/galgame0/Example.zip') return {status:302,ok:false,headers:new Headers({location:link}),body:{destroy(){}}};
      assert.equal(url,link);
      if (opts.method!=='HEAD') requests++;
      const range=/bytes=(\d+)-(\d*)/.exec(opts.headers?.Range);
      const a=Number(range?.[1]||0),b=Math.min(Number(range?.[2]||payload.length-1),payload.length-1);
      const headers=new Headers({'content-length':String(b-a+1),etag:'"v1"','content-range':'bytes '+a+'-'+b+'/'+payload.length});
      return {status:range?206:200,ok:true,headers,body:require('node:stream').Readable.from([payload.subarray(a,b+1)])};
    }
  })});
  s.sites={accepted:()=>true};
  const {id:libraryId}=connections.save(root,{...config,name:'Test'},crypt);
  const request={operation:'install',confirmed:true,libraryId,path:'/Example.zip'};
  const job=await s.handle(request),done=await wait(s);
  assert.equal(done.status,'done',JSON.stringify(done)); assert.ok(done.gameId);
  assert.equal(done.received,payload.length); assert.ok(requests);
  assert.deepEqual(fs.readdirSync(path.join(root,'games')),['Example']);
  await s.handle({operation:'dismiss',id:job.id});
  assert.equal((await s.handle(request)).id,job.id);
  assert.equal(s.downloads.running,null);
});

test('an incomplete local set is a retryable job and keeps its volumes',async t=>{
  const root=temp(t),s=new RemoteGames(root),file=path.join(root,'Story.part2.rar');
  fs.writeFileSync(file,'second');
  await s.handle({operation:'local_archive',path:file});
  const state=await wait(s);
  assert.equal(state.reasonCode,'volumes_missing');
  assert.equal(fs.readFileSync(file,'utf8'),'second');
});
test('connection errors distinguish failed requests, access control, missing pages and ordinary sites',async t=>{
  const service=new RemoteGames(temp(t),{open:async cfg=>({async *list(){
    throw connections.error(new URL(cfg.address).pathname.slice(1));
  }})});
  for(const [error,reason] of [['NETWORK','NETWORK'],['AUTH','AUTH'],['RESPONSE','ADDRESS'],['FORMAT','WEBSITE']])
    await assert.rejects(service.handle({operation:'test',address:'https://example.org/'+error}),{message:'HOSTED_'+reason});
});

test('raw file signs its link again once and stops at a second 403',async t=>{
  const called=[];
  const source=await provider(config,null,{
    request:async()=>{ throw Error('the raw file page is not needed'); },
    stream:async(url,opts)=>{
      called.push(new URL(url).hostname);
      assert.equal(opts.credentials,false);
      if (url.includes('/api/r2/download-url/')) return {status:302,ok:false,headers:new Headers({location:'https://galgame-1.s3.us-west-004.backblazeb2.com/README.md?X-Amz-Signature=a'}),body:{destroy(){}}};
      return {status:403,ok:false,headers:new Headers(),body:require('node:stream').Readable.from(['denied'])};
    }
  });
  const item={path:'/README.md',name:'README.md',size:84};
  await assert.rejects(source.file(item),err=>{
    assert.equal(err.message,'HOSTED_REFUSED');
    assert.equal(require('../services/remote-games/failure.cjs').failure(temp(t),err).reasonCode,'site_blocked');
    return true;
  });
  assert.deepEqual(called,['www.files-a.invalid','galgame-1.s3.us-west-004.backblazeb2.com','www.files-a.invalid','galgame-1.s3.us-west-004.backblazeb2.com']);
});
test('CLI lists without transfer and resolves all volumes before extracting to --out with 7-Zip',async t=>{
  const {run}=require('../tools/site-index-fetch.cjs'),seven=require('../core/seven-zip.cjs').sevenZip();
  if (!seven) return t.skip('requires local 7-Zip');
  const root=temp(t),out=path.join(root,'out'),zipFile=path.join(root,'Story.7z');
  fs.writeFileSync(path.join(root,'story.txt'),Buffer.alloc(5000,65));
  require('node:child_process').execFileSync(seven,['a','-v96b',zipFile,'story.txt'],{cwd:root,windowsHide:true});
  const parts=fs.readdirSync(root).filter(f=>f.startsWith('Story.7z.')).map(name=>({
    name,path:'/galgame0/'+name,size:fs.statSync(path.join(root,name)).size,tags:[{kind:'raw'},{text:'生肉硬盘集合'}]
  }));
  assert.ok(parts.length>1);
  const transferred=[];
  const open=async()=>({site:'shinnku',singleFile:true,urlFor:key=>address+key,
    async *search(){ yield {...parts[0],path:'/shinnku/zd/Story.7z.001',tags:[{kind:'translated'},{text:'新win汉化'}]}; yield* parts; },
    async *list(){yield* parts;},
    async file(row){
      const data=fs.readFileSync(path.join(root,row.name));
      return {size:data.length,url:'https://example.org/'+row.name,version:'v1',fetch:async()=>{
        transferred.push(row.name);
        return new Response(data,{headers:{'Content-Length':String(data.length)}});
      }};
    }
  });
  const args=['Story','--raw','--out',out,'--accept-disclaimer'];
  const list=await run(args,open);
  assert.equal(list.items.length,1);assert.equal(list.items[0].raw,true);assert.deepEqual(transferred,[]);
  const result=await run([...args,'--pick','1'],open);
  assert.equal(result.ok,true,JSON.stringify(result));
  assert.deepEqual([...new Set(transferred)],parts.map(p=>p.name));
  assert.deepEqual(fs.readdirSync(result.directory),['story.txt']);
  assert.deepEqual(fs.readdirSync(out).sort(),['.megulit-shinnku','Story']);
});

for (const [code,reason] of Object.entries({
  STALLED:'network',SHORT:'network',NO_ANSWER:'network',HTTP_404:'network',HTTP_500:'network',HTTP_503:'network',
  HTTP_451:'needs_proxy',HTTP_410:'no_content',HTTP_416:'network',
  HTML:'site_blocked',HTTP_403:'site_blocked',EBUSY:'busy',HOSTED_CANCELLED:'cancelled',HOSTED_FORMAT:'corrupt',
  'information received':'unknown',aborted:'network',ERR_CANCEL:'unknown'
})) test('acquisition failure classifies '+code+' as '+reason,t=>{
  const {failure}=require('../services/remote-games/failure.cjs');
  const last=Object.assign(Error(code.startsWith('HTTP_')?'HTTP '+code.slice(5):code),{code});
  assert.equal(failure(temp(t),Object.assign(Error('DOWNLOAD_FAILED'),{last})).reasonCode,reason);
});
for (const [code,folder,expected] of [
  ['ENOENT','Authentic Love','missing'],['EPERM','Login','unsafe_path'],['ENOENT','Network Games','missing']
]) test('filesystem error ignores keywords in '+folder,()=>{
  const {reasonOf}=require('../services/remote-games/failure.cjs');
  const file=path.win32.join('Games',folder,'a.zip');
  const message=code+": open '"+file+"'";
  assert.equal(reasonOf(Object.assign(Error(message),{code})),expected);
  assert.equal(reasonOf(Error(message)),expected);
  assert.equal(reasonOf({code:'DOWNLOAD_FAILED',last:{code,message:'open '+file}}),expected);
});
test('structured errors take priority and quoted paths alone cannot identify a failure',()=>{
  const {reasonOf}=require('../services/remote-games/failure.cjs');
  assert.equal(reasonOf({code:'HTTP_451',message:'Login unavailable'}),'needs_proxy');
  assert.equal(reasonOf({code:'HOSTED_MISSING',message:'Network Games'}),'missing');
  assert.equal(reasonOf(Error('HOSTED_MISSING: Network Games')),'missing');
  assert.equal(reasonOf(Error("Could not open 'Games/Authentic Love/a.zip'")),'unknown');
  assert.equal(reasonOf({error:'BOOK_HTTP_451'}),'needs_proxy');
});
test('timeouts take priority over a wrapped abort while user aborts are cancelled',async t=>{
  const {failure}=require('../services/remote-games/failure.cjs'),root=temp(t);
  const signal=AbortSignal.timeout(1);
  await new Promise(r=>setTimeout(r,10));
  const abort=AbortSignal.abort().reason;
  assert.equal(failure(root,signal.reason).reasonCode,'network');
  assert.equal(failure(root,abort).reasonCode,'cancelled');
  assert.equal(failure(root,Object.assign(Error('aborted'),{name:'AbortError',cause:signal.reason})).reasonCode,'network');
});
test('shared failure vocabulary covers novel sources and rotates the scrubbed diagnostic log',t=>{
  const {reasonOf,reasonCodes,failure}=require('../services/remote-games/failure.cjs'),root=temp(t);
  for (const [error,expected] of [['BOOK_HTTP_403','site_blocked'],['BOOK_HTTP_503','network'],['BOOK_CHALLENGE','site_blocked'],
    ['BOOK_PROXY','needs_proxy'],['BOOK_NOT_FOUND','no_content'],['BOOK_PARSE_FAILED','corrupt'],['SQLITE_FULL','disk_full']]){
    assert.ok(reasonCodes.includes(expected));assert.equal(reasonOf({error}),expected);
  }
  const log=path.join(root,'logs','game-acquire.log');
  fs.mkdirSync(path.dirname(log));fs.writeFileSync(log,Buffer.alloc(256*1024));
  failure(root,Error('unexpected token=hidden'));
  assert.equal(fs.statSync(log+'.previous').size,256*1024);
  assert.doesNotMatch(fs.readFileSync(log,'utf8'),/hidden/);
});
test('7-Zip distinguishes a full destination from archive damage',()=>{
  const {archiveError}=require('../core/seven-zip.cjs');
  assert.equal(archiveError({stderr:'System ERROR: There is not enough space on the disk.'}).message,'HOSTED_SPACE');
  assert.equal(archiveError({stderr:'CRC Failed'}).message,'HOSTED_FORMAT');
});
test('blocked job keeps the public source page without exposing a download URL',async t=>{
  const root=temp(t),s=new RemoteGames(root,{crypt,open:async()=>({site:'shinnku',urlFor:key=>address+key,
    async *list(){throw Error('HOSTED_AUTH');}})});
  s.sites={accepted:()=>true};
  const {id:libraryId}=connections.save(root,{...config,name:'Test'},crypt);
  await s.handle({operation:'install',confirmed:true,libraryId,path:'/Game.zip'});
  const job=await wait(s);
  assert.equal(job.reasonCode,'site_blocked');assert.equal(job.sourceUrl,address+'/Game.zip');
  assert.equal(new RemoteGames(root).downloads.state().jobs[0].sourceUrl,job.sourceUrl);
});
test('CLI extracts a plain ZIP with no 7-Zip installation',async t=>{
  const {run}=require('../tools/site-index-fetch.cjs');
  t.mock.method(require('../core/seven-zip.cjs'),'sevenZip',()=>'');
  const out=temp(t),data=zip({'story.txt':'plain'}),row={name:'Example.zip',path:'/galgame0/Example.zip',size:data.length};
  const open=async()=>({site:'shinnku',singleFile:true,urlFor:key=>address+key,
    async *search(){yield row;},async *list(){yield row;},
    async file(){return {size:data.length,url:'https://example.org/Example.zip',version:'v1',
      fetch:async()=>new Response(data,{headers:{'Content-Length':String(data.length)}})};}
  });
  const result=await run(['Example','--out',out,'--pick','1','--accept-disclaimer'],open);
  assert.equal(result.ok,true,JSON.stringify(result));
  assert.equal(fs.readFileSync(path.join(result.directory,'story.txt'),'utf8'),'plain');
});
test('CLI resumes a transfer that was interrupted before the tool was renamed',async t=>{
  const {run}=require('../tools/site-index-fetch.cjs'),{Downloads}=require('../services/remote-games/downloads.cjs');
  t.mock.method(require('../core/seven-zip.cjs'),'sevenZip',()=>'');
  const out=temp(t),data=zip({'story.txt':'plain'}),row={name:'Example.zip',path:'/galgame0/Example.zip',size:data.length};
  let offline=true;
  const open=async()=>({site:'shinnku',singleFile:true,urlFor:key=>address+key,
    async *search(){yield row;},async *list(){yield row;},
    async file(){ if (offline) throw Error('HOSTED_AUTH');
      return {size:data.length,url:'https://example.org/Example.zip',version:'v1',
        fetch:async()=>new Response(data,{headers:{'Content-Length':String(data.length)}})}; }
  });
  /* the earlier tool's run: same --out, its state folder, stopped by a failure */
  const earlier=new Downloads(path.join(out,'.megulit-shinnku'),(_,signal)=>open(),undefined,{extractOnly:true});
  earlier.setDestination(out);
  const job=earlier.start('shinnku',row.path);
  while (earlier.running) await earlier.running.done;
  assert.equal(earlier.state().jobs[0].status,'error');
  offline=false;
  const result=await run(['Example','--out',out,'--pick','1','--accept-disclaimer'],open);
  assert.equal(result.ok,true,JSON.stringify(result));
  assert.equal(result.id,job.id,'the interrupted transfer is picked up, not started over beside it');
  assert.equal(fs.readFileSync(path.join(result.directory,'story.txt'),'utf8'),'plain');
});

test('archive password is scoped to its site and sent over stdin without enabling an adapter',t=>{
  const {archivePassword}=require('../core/seven-zip.cjs');
  const password=archivePassword('otoame');
  assert.ok(password);assert.equal(archivePassword('shinnku'),'');assert.equal(archivePassword(undefined),'');
  assert.equal(connections.siteSupported('https://board-e.invalid/'),true,'otoame is browsed through the browser-driven provider');
  const {unpack}=require('../tools/megulit-adapter/auto-install.cjs');
  const result=unpack('fixture.7z',temp(t),{site:'otoame',seven:'7z',run:(_,args,opts)=>{
    assert.ok(!args.some(arg=>arg.startsWith('-p')||arg.includes(password)));
    assert.equal(opts.input,password+'\n');return {status:0};
  }});
  assert.deepEqual(result,{ok:true,how:'7z'});
});
test('encrypted 7-Zip headers and split data accept the configured site password over stdin',async t=>{
  const {sevenZip,archivePassword}=require('../core/seven-zip.cjs'),command=sevenZip();
  if (!command) return t.skip('requires local 7-Zip');
  const root=temp(t),archive=path.join(root,'Title.7z'),password=archivePassword('otoame');
  fs.writeFileSync(path.join(root,'story.txt'),'fixture');
  require('node:child_process').execFileSync(command,['a','-v96b','-p','-mhe=on',archive,'story.txt'],{
    cwd:root,windowsHide:true,input:password+'\n'+password+'\n'
  });
  const {unpack}=require('../services/remote-games/install.cjs');
  const out=path.join(root,'out');fs.mkdirSync(out);
  await assert.rejects(unpack(archive+'.001','Title.7z.001',out,undefined,{split:true,site:'shinnku'}),/HOSTED_PASSWORD/);
  await unpack(archive+'.001','Title.7z.001',out,undefined,{split:true,site:'otoame'});
  assert.equal(fs.readFileSync(path.join(out,'story.txt'),'utf8'),'fixture');
});
