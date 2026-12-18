// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'component-feed-'));
process.env.MEGULIT_ROOT = sandbox;
process.env.MEGULIT_WORK = sandbox;
process.env.MEGULIT_RELAY_BASE = 'off';
test.after(() => fs.rmSync(sandbox, {recursive:true, force:true}));
const loader = require('../services/adapt-components.cjs');
const feed = require('../services/adapt-component-feed.cjs');
const format = require('../services/adapt-component-format.cjs');
const publisher = require('../tools/adapt-publish.cjs');
const packs = require('../services/adapter-packs.cjs');
const actions = require('../services/adapter-actions.cjs');
const {zip} = require('../services/diagnostics.cjs');
const unzip = require('../core/zip-extract.cjs');

const engine = 'kirikiri', reader = 'services/original-engines/kirikiri.cjs';
const work = {vndb:'v123', title:'テスト作品'};
function pair() {
  const {privateKey, publicKey} = crypto.generateKeyPairSync('ed25519');
  return {privateKey, keys:[{id:'m1', alg:'ed25519', publicKey:publicKey.export({type:'spki',format:'der'}).toString('base64')}]};
}
// Serve the actual public Worker routes; stand in only for R2 and the edge cache.
async function fixture(t) {
  const root = fs.mkdtempSync(path.join(sandbox, 'install-')), objects = new Map(), writes = [], requests = [];
  const keys = pair(), app = '1.4.27';
  const storage = {
    getCatalog:() => objects.has(format.catalogName) ? JSON.parse(objects.get(format.catalogName)) : null,
    put(key, data) { writes.push(key); objects.set(key, Buffer.from(data)); }
  };
  const bucket = {async get(key, options) {
    const bytes = objects.get(key);
    if (!bytes) return null;
    const obj = {size:bytes.length, httpEtag:'"fixture"', body:bytes, writeHttpMetadata(){}};
    const range = options?.range?.get('range');
    if (range) {
      const [,start,end] = /^bytes=(\d+)-(\d*)$/.exec(range);
      obj.body = bytes.subarray(+start, end ? +end + 1 : bytes.length);
      obj.range = {offset:+start, length:obj.body.length};
    }
    return obj;
  }};
  const worker = (await import('../site/mirror/src/index.mjs')).default;
  const cache = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  Object.defineProperty(globalThis, 'caches', {configurable:true, value:{default:{match:async()=>null, put:async()=>{}}}});
  t.after(() => { if (cache) Object.defineProperty(globalThis, 'caches', cache); else delete globalThis.caches; });
  const server = http.createServer(async (req, res) => {
    requests.push({method:req.method, url:req.url, headers:req.headers});
    try {
      const reply = await worker.fetch(new Request('https://mirror.test' + req.url, {method:req.method, headers:req.headers}),
        {BUCKET:bucket}, {waitUntil(){}});
      res.writeHead(reply.status, Object.fromEntries(reply.headers));
      res.end(Buffer.from(await reply.arrayBuffer()));
    } catch { res.writeHead(500).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const bases = ['http://127.0.0.1:' + server.address().port];
  const close = async () => { if (server.listening) await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }); };
  t.after(close);
  fs.mkdirSync(path.dirname(path.join(root,reader)), {recursive:true});
  fs.writeFileSync(path.join(root,reader), "module.exports='builtin'");
  fs.mkdirSync(path.join(root,'web'));
  fs.writeFileSync(path.join(root,'web','about.js'), "export const VERSION='1.4.27';");
  const spec = {engine, minApp:app, maxApp:'1.5.0', files:[reader]};
  function publish(version, edit = {}, text = version) {
    return publisher.publish('publish', {...spec, version, ...edit}, {...keys, storage, readSource:()=>Buffer.from('module.exports='+JSON.stringify(text))});
  }
  const revoke = version => publisher.publish('revoke', {engine,version}, {...keys, storage});
  const sync = (opts = {}) => feed.sync(root, {keys:keys.keys, bases, ...opts});
  const begin = (vndb, opts = {}) => loader.beginGame(root, engine, {keys:keys.keys, install:root, vndb, ...opts});
  const status = () => loader.status(root, {keys:keys.keys});
  const store = path.join(root,'data','adapt-components');
  function signCatalog(catalog) { storage.put(format.catalogName, JSON.stringify(packs.sign(catalog,keys.privateKey,'m1'))); }
  return {root, objects, storage, requests, writes, publish, revoke, sync, begin, status, close, store, signCatalog, keys, spec, bases};
}

test('publication reaches the ordinary loader via the mirror; work matching and settings stay local', async t => {
  const f = await fixture(t);
  f.publish('1'); f.publish('2',{work});
  assert.equal(f.writes[1],format.catalogName);
  assert.match(f.writes[0],/^files\/[a-f0-9]{64}\/megulit-adapt\.zip$/);
  assert.deepEqual(await f.sync(), {state:'ok',installed:[engine+'/1',engine+'/2'],skipped:[]});
  assert.ok(f.status().every(p => p.state==='ready' && p.source==='official'));
  const common = f.begin('v999'); common.finish(); assert.equal(common.requireAdapt(reader),'1');
  const running = f.begin('v123'); running.finish(); assert.equal(running.requireAdapt(reader),'2');
  assert.deepEqual(f.status().find(p=>p.work), {engine,version:'2',work,source:'official',state:'applied'});
  await actions.handle(null,f.root,{action:'adapter_component_enable',engine,vndb:work.vndb,enabled:false});
  f.publish('3',{work}); await f.sync();
  assert.equal(running.requireAdapt(reader),'2');
  assert.equal(f.begin('v123').requireAdapt(reader),'builtin');
  assert.equal(f.status().find(p=>p.work).state,'disabled');
  await actions.handle(null,f.root,{action:'adapter_component_enable',engine,vndb:work.vndb,enabled:true});
  assert.equal(f.begin('v123').requireAdapt(reader),'3');
  f.publish('4');await f.sync();
  assert.equal(f.begin().requireAdapt(reader),'4');
  assert.equal(f.begin('v123').requireAdapt(reader),'3');
  for (const {method,url,headers} of f.requests) {
    assert.equal(method,'GET');
    assert.match(url,/^(?:\/adapt-components\.json\?app=1\.4\.27|\/files\/[a-f0-9]{64}\/megulit-adapt\.zip)$/);
    assert.equal(headers.cookie,undefined); assert.equal(headers.authorization,undefined);
    assert.doesNotMatch(JSON.stringify(headers),/v123|kirikiri/i);
  }
});

test('a bad catalog signature cannot withdraw an installed version or start a download',async t=>{
  const f=await fixture(t); f.publish('1'); await f.sync();
  f.begin().finish(); const old=f.storage.getCatalog(); old.entries[0].revoked=true;
  f.storage.put(format.catalogName,JSON.stringify(old)); f.requests.length=0;
  assert.deepEqual(await f.sync(),{state:'error',reason:'BAD_SIGNATURE'});
  assert.equal(f.requests.length,1);
  assert.equal(f.begin().requireAdapt(reader),'1');
});
test('archive hash mismatch leaves the previous reader and the install directory intact',async t=>{
  const f=await fixture(t);f.publish('1');await f.sync();f.begin().finish();
  f.publish('2');const two=f.storage.getCatalog().entries[1], object=f.objects.get(format.objectKey(two));object[0]^=1;
  assert.equal((await f.sync()).skipped[0].reason,'HASH_MISMATCH');
  assert.equal(fs.existsSync(path.join(f.store,engine,'2')),false);
  assert.equal(f.begin().requireAdapt(reader),'1');
  assert.ok(fs.readdirSync(f.store).every(n=>!n.startsWith('.incoming-')));
});
test('a new game can start from a previous download while offline',async t=>{
  const f=await fixture(t);f.publish('1');await f.sync();f.begin().finish();
  await f.close();
  const checking=f.sync();
  assert.equal(f.begin().requireAdapt(reader),'1');
  assert.equal((await checking).state,'error');
  assert.equal(f.begin().requireAdapt(reader),'1');
});
test('a complete directory from an interrupted install stays inactive until its receipt commits',async t=>{
  const f=await fixture(t);f.publish('1');await f.sync();f.begin().finish();
  const state=fs.readFileSync(path.join(f.store,'state.json'));
  f.publish('2');await f.sync();
  fs.writeFileSync(path.join(f.store,'state.json'),state);
  assert.equal(f.begin().requireAdapt(reader),'1');
  await f.sync();assert.equal(f.begin().requireAdapt(reader),'2');
});

for (const [name, change, reason] of [
  ['invalid package signature', (files)=>{files.get('manifest.sig').value='AAAA';}, 'BAD_SIGNATURE'],
  ['altered member', (files)=>{files.get('files/'+reader)[0]^=1;}, 'HASH'],
  ['unexpected ZIP path', (files)=>files.set('../outside.cjs',Buffer.from('sample')), 'PATH'],
  ['inconsistent catalog work', (_files,entry)=>{entry.work=work;}, 'CATALOG_MISMATCH']
]) test('a signed catalog cannot activate a package with '+name, async t=>{
  const f=await fixture(t); f.publish('1'); await f.sync(); f.publish('2');
  const catalog=f.storage.getCatalog(), entry=catalog.entries[1], bytes=f.objects.get(format.objectKey(entry)), files=new Map();
  for(const member of await unzip.entries(bytes)){
    const data=await unzip.readMember(bytes,member,format.maxArchive);files.set(member.name,member.name==='manifest.sig'?JSON.parse(data):data);
  }
  change(files,entry);
  const bad=zip([...files].map(([name,data])=>({name,data:Buffer.isBuffer(data)?data:JSON.stringify(data)})));
  entry.sha256=format.hash(bad);entry.size=bad.length;f.objects.set(format.objectKey(entry),bad);f.signCatalog(catalog);
  const result=await f.sync();assert.equal(result.skipped[0].reason,reason);
  assert.equal(f.begin().requireAdapt(reader),'1');
  assert.equal(fs.existsSync(path.join(f.store,engine,'2')),false);
});
test('revocation restores the working version, uninstalls the ZIP contents, and survives a stale mirror',async t=>{
  const f=await fixture(t);f.publish('1');await f.sync();f.begin().finish();
  f.publish('2');await f.sync();const pinned=f.begin();const old=f.objects.get(format.catalogName);
  f.revoke('2');assert.deepEqual((await f.sync()).skipped,[]);pinned.finish();
  assert.equal(pinned.requireAdapt(reader),'2');
  assert.equal(fs.existsSync(path.join(f.store,engine,'2')),false);
  assert.equal(f.status()[0].version,'1');
  f.objects.set(format.catalogName,old);assert.deepEqual(await f.sync(),{state:'error',reason:'STALE_CATALOG'});
  assert.equal(f.begin().requireAdapt(reader),'1');
});
test('a download overtaken by a withdrawal cannot commit its older catalog',async t=>{
  const f=await fixture(t);f.publish('1');
  const reached=Promise.withResolvers(), resume=Promise.withResolvers();
  const pending=f.sync({fetcher:async(url,init)=>{
    if(new URL(url).pathname.startsWith('/files/')){reached.resolve();await resume.promise;}
    return fetch(url,init);
  }});
  try{await reached.promise;f.revoke('1');await f.sync();}finally{resume.resolve();}
  assert.equal((await pending).skipped[0].reason,'STALE_CATALOG');
  assert.equal(f.begin().requireAdapt(reader),'builtin');
  assert.equal(fs.existsSync(path.join(f.store,engine,'1')),false);
});
test('two failed game launches roll back a delivered release and the next sync respects that decision',async t=>{
  const f=await fixture(t);f.publish('1');await f.sync();f.begin().finish();
  f.publish('2');await f.sync();
  for(let i=0;i<2;i++){const s=f.begin();assert.equal(s.requireAdapt(reader),'2');s.finish('reader-crash');}
  assert.deepEqual((await f.sync()).installed,[]);assert.equal(f.begin().requireAdapt(reader),'1');
  f.publish('3');await f.sync();assert.equal(f.begin().requireAdapt(reader),'3');
});
test('only compatible versions are downloaded, including lettered MeguLit releases',async t=>{
  const f=await fixture(t);
  f.publish('1',{minApp:'1.4.27a',maxApp:'1.4.27b'});
  f.publish('2',{minApp:'1.4.28',maxApp:'1.4.29'});
  assert.deepEqual((await f.sync()).installed,[]);
  assert.equal(f.requests.length,1);assert.equal(f.begin().requireAdapt(reader),'builtin');
  assert.deepEqual((await f.sync({app:'1.4.27a'})).installed,[engine+'/1']);
  assert.equal(f.begin(null,{app:'1.4.27b'}).requireAdapt(reader),'1');
  assert.equal(f.begin(null,{app:'1.4.27c'}).requireAdapt(reader),'builtin');
});
test('publishing is retryable and cannot overwrite a release or advance the catalog after an upload error',async t=>{
  const f=await fixture(t);
  f.publish('1');assert.equal(f.publish('1').changed,false);assert.equal(f.writes.length,2);
  assert.throws(()=>f.publish('1',{},'changed'),/VERSION_CONFLICT/);
  const previous=f.objects.get(format.catalogName);
  const opts={...f.keys,storage:{...f.storage,put(){throw Error('R2_PUT_FAILED');}},readSource:()=>Buffer.from('example')};
  assert.throws(()=>publisher.publish('publish',{...f.spec,version:'2'},opts),/R2_PUT_FAILED/);
  assert.deepEqual(f.objects.get(format.catalogName),previous);
  assert.throws(()=>publisher.publish('publish',{...f.spec,version:'2'},{...opts,privateKey:pair().privateKey}),/BAD_SIGNATURE/);
  f.revoke('1');assert.equal(f.revoke('1').changed,false);assert.throws(()=>f.publish('1'),/VERSION_CONFLICT/);
});

test('a published native package downloads, declares native-components and loads from the installation', async t => {
  const f = await fixture(t), hook = 'runtime/megulithook/MeguLitHook32.dll';
  const bytes = {[reader]:Buffer.from("module.exports='native'"), [hook]:Buffer.from('MZ pack hook')};
  publisher.publish('publish', {...f.spec, version:'1', files:[reader,hook]}, {...f.keys, storage:f.storage, readSource:rel => bytes[rel]});
  assert.deepEqual(await f.sync(), {state:'ok', installed:[engine+'/1'], skipped:[]});
  const manifest = JSON.parse(fs.readFileSync(path.join(f.store,engine,'1','manifest.json'),'utf8'));
  assert.deepEqual(manifest.requires, ['engine-js','signed-catalog','native-components']);
  const run = f.begin();
  assert.equal(run.requireAdapt(reader), 'native');
  const file = loader.nativeFile(run, hook);
  assert.equal(path.relative(path.join(f.root,'adapt-native'), file).startsWith('..'), false, file);
  assert.deepEqual(fs.readFileSync(file), bytes[hook]);
  assert.throws(() => publisher.build({...f.spec, version:'2', files:['native/HookBridge.exe']},
    {readSource:() => Buffer.from('x'), privateKey:f.keys.privateKey}), /PATH/, 'only the per-launch native files can ship');
});
