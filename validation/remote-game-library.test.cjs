// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), http = require('node:http');
const { randomBytes } = require('node:crypto');
const { RemoteGames } = require('../services/remote-games/index.cjs');
const { smb } = require('../services/remote-games/providers.cjs');
const { webdav, directoryIndex } = require('../services/remote-games/catalogs.cjs');
const { space, unpack } = require('../services/remote-games/install.cjs');
const { zip } = require('./helpers/engine-fixtures.cjs');
// Recorded from AList Local storage, WsgiDAV and Python http.server. Absolute paths, signatures and private IDs were removed.
const fixture = name => fs.readFileSync(path.join(__dirname,'fixtures','remote-games',name),'utf8');
const recorded = name => JSON.parse(fixture('alist-'+name+'.json'));
const crypt = (action, value) => action === 'seal' ? Buffer.from(value).toString('base64') : Buffer.from(value,'base64').toString();
const bytes = Buffer.alloc(210000);
const gameZip = () => zip({ 'Fixture/game.exe':bytes, 'Fixture/data.xp3':'fixture' });
function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'remote-library-'));
  t.after(() => fs.rmSync(dir,{ recursive:true,force:true })); return dir;
}
async function serve(t,handler) {
  const server = http.createServer((req,res) => { Promise.resolve(handler(req,res)).catch(() => res.destroy()); });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  return 'http://127.0.0.1:'+server.address().port;
}
async function result(service,id) {
  while (service.downloads.running) await service.downloads.running.done;
  return (await service.handle({ operation:'state' })).jobs.find(j => j.id === id);
}
function binary(req,res,data,version) {
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
  const start = range ? Number(range[1]) : 0, end = range?.[2] ? Math.min(data.length-1,Number(range[2])) : data.length-1;
  res.writeHead(range ? 206 : 200,{ ETag:version, 'Content-Type':'application/octet-stream', 'Content-Length':end-start+1,
    ...(range ? { 'Content-Range':'bytes '+start+'-'+end+'/'+data.length } : {}) });
  return { start,end };
}

test('recorded AList login/list/search/get downloads only from the configured host and registers the extracted game', async t => {
  const root = temp(t), data = gameZip(), ticket = randomBytes(18).toString('hex'), password = randomBytes(16).toString('hex');
  let anonymousGets = 0, dropIndex = false;
  const address = await serve(t,async (req,res) => {
    if (req.url.startsWith('/p/')) {
      if (req.headers.authorization) return res.writeHead(403).end();
      anonymousGets++;
      const { start,end } = binary(req,res,data,'"fixture"');
      return res.end(req.method === 'HEAD' ? undefined : data.subarray(start,end+1));
    }
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks));
    const json = v => res.end(JSON.stringify(v));
    if (req.url === '/api/auth/login') return json(body.password === password && body.username === 'reader' ? { code:200,data:{ token:ticket } } : { code:401 });
    if (req.headers.authorization !== ticket) return json({ code:401 });
    if (req.url === '/api/fs/list') {
      if (body.path === '/') return json({ code:200,data:{ content:[{ name:'Games',is_dir:true }],total:1 } });
      if (body.path !== '/Games') return json({ code:200,data:{ content:[],total:0 } });
      const value = recorded('list'); value.data.content.find(x => !x.is_dir).size = data.length; return json(value);
    }
    if (req.url === '/api/fs/search') return json(dropIndex ? { code:500,message:'search not available' } : recorded('search'));
    if (req.url === '/api/fs/get') {
      const value = recorded('get'); value.data.size = data.length;
      value.data.raw_url = 'https://example.invalid/driver-link'; return json(value);
    }
    res.writeHead(404).end();
  });
  const service = new RemoteGames(root,{ crypt });
  const config = { protocol:'alist',address,name:'Test NAS',auth:'basic',username:'reader',secret:password };
  const call = (operation,params = {}) => service.handle({ operation,...params });
  await assert.rejects(call('test',{ ...config,secret:'incorrect' }),/HOSTED_AUTH/);
  assert.deepEqual(await call('test',config),{ connected:true,protocol:'alist' });
  const { id:libraryId } = await call('save',config);
  for (dropIndex of [false,true]) {
    const matches = await call('browse',{ libraryId,query:'Fixture.zip' });
    assert.deepEqual(matches.items.map(x => [x.path,x.kind]),[['/Games/Fixture.zip','archive']]);
  }
  const listed = await call('browse',{ libraryId,path:'/Games' });
  assert.deepEqual(listed.items.map(x => [x.name,x.modified]),[['Fixture',Date.parse('2026-12-04T19:38:06.2181644+09:00')],['Fixture.zip',Date.parse('2026-12-04T19:38:06.2472147+09:00')]]);
  const dest = path.join(root,'custom');
  fs.mkdirSync(path.join(dest,'Fixture'),{ recursive:true }); fs.writeFileSync(path.join(dest,'Fixture','save.dat'),'keep');
  await call('destination',{ directory:dest });
  const j = await call('download',{ libraryId,path:'/Games/Fixture.zip' });
  const done = await result(service,j.id);
  assert.equal(done.status,'done',done.reason); assert(anonymousGets >= 2);
  assert.equal(done.directory,path.join(dest,'Fixture (2)'));
  assert.equal(fs.readFileSync(path.join(dest,'Fixture','save.dat'),'utf8'),'keep');
  const db = require('../services/store.cjs').openStore(root);
  try {
    const row = db.prepare('SELECT title,executable,original FROM games WHERE id=?').get(done.gameId);
    assert.equal(row.title,'Fixture'); assert.equal(JSON.parse(row.original).library.engine,'KiriKiri');
    assert.deepEqual(fs.readFileSync(row.executable),bytes);
  } finally { db.close(); }
  const state = JSON.stringify(await call('state'));
  const diagnostics = JSON.stringify(require('../services/diagnostics.cjs').collectAll(root,null));
  for (const secret of [address,ticket,password]) { assert(!state.includes(secret)); assert(!diagnostics.includes(secret)); }
  await call('remove',{ libraryId }); assert.equal((await call('list')).libraries.length,0);
  await call('dismiss',{ id:j.id }); assert(fs.existsSync(done.directory));
});

test('recorded DAV multistatus and generic directory indexes only expose immediate child files and folders', () => {
  const base = new URL('http://example.invalid/Games/'), parent = '/Games';
  const expected = [['Fixture',true],['Fixture.zip',false]];
  const rows = [
    webdav(Buffer.from(fixture('webdav.xml')),base,parent),
    directoryIndex(Buffer.from(fixture('http-index.html')),'text/html',base,parent),
    directoryIndex(Buffer.from('<title>Index of /Games/</title><pre><a href="../">Up</a><a href="Fixture/">one</a><a href="Fixture.zip">two</a><a href="https://example.org/file">external</a><a href="%2E%2E%2Fother">up</a></pre>'),'text/html',base,parent),
    directoryIndex(Buffer.from('<h1>Index of /Games/</h1><table><tr><th><a href="?C=N;O=D">Name</a></th></tr><tr><td><a href="Fixture/">Fixture/</a></td><td><a href="Fixture.zip">Fixture.zip</a></td></tr></table>'),'text/html',base,parent),
    directoryIndex(Buffer.from('<div class="breadcrumbs">Folder Path</div><div id="summary"></div><div class="listing"><table><a href="./Fixture/">one</a><a href="./Fixture.zip">two</a></table></div>'),'text/html',base,parent),
    directoryIndex(Buffer.from('[{"name":"Fixture","type":"directory"},{"name":"Fixture.zip","type":"file","size":758,"mtime":"2026-11-30T08:00:00Z"}]'),'application/json',base,parent),
    directoryIndex(Buffer.from('[{"name":"Fixture/","is_dir":true},{"name":"Fixture.zip","is_dir":false,"size":758}]'),'application/json',base,parent)
  ];
  for (const items of rows) assert.deepEqual(items.map(x => [x.name,x.dir]),expected);
  assert.equal(rows[0][1].size,758); assert.equal(rows[5][1].size,758);
  // The listed modification time is shown in the browser; the download keeps comparing the ETag.
  assert.equal(rows[0][1].time,Date.parse('Fri, 04 Dec 2026 10:38:06 GMT')); assert.equal(rows[0][1].modified,'fixture-revision');
  assert.equal(rows[5][1].time,Date.parse('2026-11-30T08:00:00Z')); assert.equal(rows[2][1].time,null);
  assert.throws(() => directoryIndex(Buffer.from('<h1>Shop</h1><a href="Fixture.zip">Buy</a>'),'text/html',base,parent),/HOSTED_FORMAT/);
  assert.throws(() => directoryIndex(Buffer.from('<div class="listing"><a href="product">Buy</a></div>'),'text/html',base,parent),/HOSTED_FORMAT/);
  assert.throws(() => directoryIndex(Buffer.from('[{"name":"product"}]'),'application/json',base,parent),/HOSTED_FORMAT/);
  assert.throws(() => webdav(Buffer.from('<!DOCTYPE html><html/>'),base,parent),/HOSTED_FORMAT/);
});

test('a directory imported over the SMB file provider keeps nested and empty folders, and a non-game stays on disk', async t => {
  const root = temp(t), share = path.join(root,'fixture-share');
  fs.mkdirSync(path.join(share,'Fixture','savedata'),{ recursive:true }); fs.mkdirSync(path.join(share,'Notes'));
  fs.writeFileSync(path.join(share,'Fixture','data.xp3'),'fixture'); fs.writeFileSync(path.join(share,'Fixture','game.exe'),bytes);
  fs.writeFileSync(path.join(share,'Notes','readme.txt'),'test');
  const service = new RemoteGames(root,{ crypt,open:async config => smb({ ...config,address:share }) });
  const saved = await service.handle({ operation:'save',protocol:'smb',address:'\\\\nas\\Games' });
  const call = (operation,params) => service.handle({ operation,libraryId:saved.id,...params });
  assert.equal((await call('browse',{ query:'game.exe' })).items[0].path,'/Fixture/game.exe');
  for (const [key,expected] of [['/Fixture','done'],['/Notes','unrecognized']]) {
    const j = await call('download',{ path:key }); const done = await result(service,j.id);
    assert.equal(done.status,expected,done.reason);
    assert(fs.existsSync(path.join(done.directory,key === '/Notes' ? 'readme.txt' : 'savedata')));
  }
  await assert.rejects(call('download',{ path:'/../other' }),/HOSTED_PATH/);
});

test('WebDAV uses Depth 1 and Basic auth for the listing and a server without Range support still imports the ZIP', async t => {
  const root = temp(t), data = gameZip(), secret = randomBytes(16).toString('hex');
  const basic = 'Basic '+Buffer.from('reader:'+secret).toString('base64');
  const address = await serve(t,(req,res) => {
    if (req.headers.authorization !== basic) return res.writeHead(401).end();
    if (req.method === 'PROPFIND') {
      if (req.headers.depth !== '1' || req.url !== '/Games/') return res.writeHead(400).end();
      return res.writeHead(207,{'Content-Type':'application/xml'}).end(fixture('webdav.xml').replace('>758<','>'+data.length+'<'));
    }
    if (req.url !== '/Games/Fixture.zip') return res.writeHead(404).end();
    res.writeHead(200,{'Content-Type':'application/zip','Content-Length':data.length,ETag:'"fixture"'});
    res.end(req.method === 'HEAD' ? undefined : data);
  });
  const service = new RemoteGames(root,{ crypt }), config = { protocol:'webdav',address:address+'/Games/',auth:'basic',username:'reader',secret };
  await assert.rejects(service.handle({ operation:'save',...config,secret:'incorrect' }),/HOSTED_AUTH/);
  const { id:libraryId } = await service.handle({ operation:'save',...config });
  const { items } = await service.handle({ operation:'browse',libraryId });
  assert.deepEqual(items.map(x=>x.path),['/Fixture','/Fixture.zip']);
  const { id } = await service.handle({ operation:'download',libraryId,path:'/Fixture.zip' });
  const done = await result(service,id);
  assert.equal(done.status,'done',done.reason);
  assert.deepEqual(fs.readFileSync(path.join(done.directory,'Fixture','game.exe')),bytes);
});

test('a search cursor continues a server page without losing matches and cannot be spent on another connection', async t => {
  const root=temp(t), rows=Array.from({length:102},(_,i)=>({name:'Fixture '+i,type:'directory'}));
  const address=await serve(t,(_,res)=>res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(rows)));
  const service=new RemoteGames(root,{crypt});
  const config={protocol:'http-index',address};
  const {id:libraryId}=await service.handle({operation:'save',...config});
  const {id:other}=await service.handle({operation:'save',...config});
  const first=await service.handle({operation:'browse',libraryId});
  assert.equal(first.items.length,100);
  await assert.rejects(service.handle({operation:'browse',libraryId:other,cursor:first.cursor}),/HOSTED_EXPIRED/);
  const second=await service.handle({operation:'browse',libraryId,cursor:first.cursor});
  assert.deepEqual(second.items.map(x=>x.name),['Fixture 100','Fixture 101']); assert.equal(second.cursor,null);
});

for (const replace of [false,true]) test('restart of a paused multipart transfer '+(replace ? 'discards old ranges when the same-size file changed' : 'resumes from completed ranges and registers just once'), async t => {
  const root = temp(t), payload = randomBytes(9*1024**2), starts = [], pending = new Set();
  let paused = false, service, cutoff, reach;
  const ready = new Promise(resolve => { reach = resolve; });
  const address = await serve(t,(req,res) => {
    if (req.url === '/') { res.setHeader('Content-Type','application/json'); return res.end(JSON.stringify([{ name:'Fixture.exe',type:'file',size:payload.length }])); }
    const { start,end } = binary(req,res,payload,paused && replace ? '"second"' : '"first"');
    if (req.method === 'HEAD') return res.end();
    starts.push([start,end]);
    // The first bounded range supplies some bytes, then waits for pause. Other ranges also stay open until aborted.
    if (!paused && end-start+1 !== payload.length) {
      if (!start) { cutoff=256*1024; res.write(payload.subarray(0,cutoff)); }
      pending.add(res); res.on('close',() => pending.delete(res)); reach(); return;
    }
    res.end(payload.subarray(start,end+1));
  });
  t.after(() => { for (const res of pending) res.destroy(); });
  service = new RemoteGames(root,{ crypt });
  const saved = await service.handle({ operation:'save',protocol:'http-index',address });
  const j = await service.handle({ operation:'download',libraryId:saved.id,path:'/Fixture.exe' });
  await ready;
  const deadline=Date.now()+5000;
  while (!service.downloads.jobs[0].received && Date.now()<deadline) await new Promise(r=>setTimeout(r,10));
  await service.handle({ operation:'pause',id:j.id });
  const part = service.downloads.jobs[0]; assert.equal(part.status,'paused');
  assert(part.received>0 && part.received<=cutoff);
  const covered = part.received;
  paused = true;
  if (replace) payload.fill(7);
  await service.downloads.stop(); starts.length=0;
  if (!replace) t.mock.method(fs.promises,'statfs',async () => ({ bsize:1,bavail:payload.length-covered }));
  service = new RemoteGames(root,{ crypt });
  await service.handle({ operation:'resume',id:j.id });
  const done = await result(service,j.id);
  assert.equal(done.status,'done',done.reason);
  if (replace) assert(starts.some(([s])=>s===0));
  else { assert(starts.some(([s])=>s===covered)); assert(starts.every(([s])=>s>=covered)); }
  assert.deepEqual(fs.readFileSync(path.join(done.directory,'Fixture.exe')),payload);
  const again = await service.handle({ operation:'download',libraryId:saved.id,path:'/Fixture.exe' }); assert.equal(again.id,j.id);
});

test('unpacking checks disk space, Windows filename collisions, traversal and corrupt member data before registration', async t => {
  const dir=temp(t), archive=path.join(dir,'file.zip'), output=path.join(dir,'install');
  fs.mkdirSync(output);
  await assert.rejects(space(dir,6,async()=>({ bsize:1,bavail:5 })),/HOSTED_SPACE/);
  for (const files of [{ '../escape':'x' },{ 'NUL.txt':'x' },{ 'data.xp3:foo':'x' },{ 'Title/Game':'a','Title/game':'b' }]) {
    fs.writeFileSync(archive,zip(files)); await assert.rejects(unpack(archive,'game.zip',output),/HOSTED_PATH/);
    assert.deepEqual(fs.readdirSync(output),[]);
  }
  const bad=gameZip(), central=bad.indexOf(Buffer.from('504b0102','hex')); bad.writeUInt32LE(0,central+16);
  fs.writeFileSync(archive,bad); await assert.rejects(unpack(archive,'game.zip',output),/IMPORT_EXTRACT_FAILED/);
});

test('restoring a backup reloads remote storage, expires old pages and allows a new destination in the same runtime', async t => {
  const root = temp(t), previousRoot = process.env.MEGULIT_ROOT;
  process.env.MEGULIT_ROOT = root;
  t.after(() => {
    if (previousRoot === undefined) delete process.env.MEGULIT_ROOT;
    else process.env.MEGULIT_ROOT = previousRoot;
  });
  const { dispatch } = require('../services/bridge.cjs');
  const runtime = new (require('../services/runtime.cjs').Runtime)(root);
  const call = (action, params) => dispatch({ action, ...params }, runtime);
  const storage = (operation, params) => call('remote_game_library', { operation, ...params });
  const settings = new (require('../services/settings.cjs').Settings)(root);
  const { destination } = await storage('state');
  runtime.remoteGames.crypt = crypt; // Isolate the fixture connection from the system key vault.
  settings.save({ scope:'library', values:{ libraryOnly:true } });
  const backup = path.join(root,'fixture.megulitbak');
  await call('backup_export',{ path:backup });
  const preview = await call('backup_preview',{ path:backup });

  settings.save({ scope:'library', values:{ libraryOnly:false } });
  assert.equal(!!(await call('reader_status')).libraryOnly,false);
  const listing = Array.from({ length:201 }, (_,i) => ({ name:'Folder '+i, type:'directory' }));
  const address = await serve(t,(req,res) => res.writeHead(200,{ 'Content-Type':'application/json' }).end(JSON.stringify(req.url === '/' ? listing : [])));
  const { id:libraryId } = await storage('save',{ protocol:'http-index',address });
  const { cursor } = await storage('browse',{ libraryId });
  await storage('destination',{ directory:path.join(root,'previous') });
  const job = await storage('download',{ libraryId,path:'/Folder 0' });
  assert.equal((await storage('pause',{ id:job.id })).jobs[0].status,'paused');
  await assert.rejects(call('backup_apply',{ id:'invalid' }),/INVALID_BACKUP_ID/);
  const next = await storage('browse',{ libraryId,cursor });
  assert.equal(next.items[0].name,'Folder 100');
  assert.ok(next.cursor);

  await call('backup_apply',{ id:preview.id });
  const restored = await storage('state');
  const newDirectory = path.join(root,'new');
  assert.equal((await storage('destination',{ directory:newDirectory })).destination,newDirectory);
  const { free, ...rest } = restored;
  assert.deepEqual(rest,{ destination,jobs:[] });
  assert.equal(typeof free,'number','the panel shows the free space where downloads go');
  assert.deepEqual(await storage('list'),{ libraries:[] });
  await assert.rejects(storage('browse',{ libraryId,cursor:next.cursor }),/HOSTED_EXPIRED/);
  assert.equal((await call('reader_status')).libraryOnly,true);
  await runtime.stop();
});
