// SPDX-License-Identifier: GPL-3.0-or-later
// Website download mirror, Worker routes and the site's download source order.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const { createHash } = require('node:crypto');
const load=p=>import(pathToFileURL(path.join(__dirname,'..',p)).href);
const SHA_A='59d34289bca48ceb07687c49b4360880db494c5cd22ad5fd5c6bc942e94e68e3',SHA_B='a'.repeat(64);
test('漏译检查仅镜像指定摘要下的模型和分词器，支持断点续传', async t => {
 const previous = globalThis.caches;
 globalThis.caches = { default: null };
 t.after(() => { if (previous) globalThis.caches = previous; else delete globalThis.caches; });
 const worker = (await load('site/mirror/src/index.mjs')).default;
 const { files } = require('../services/novel/translation-screen.cjs');
 const env = { BUCKET: { get: async key => ({
  httpEtag: '"test"', size: 10, range: { offset: 2, length: 3 }, body: key, writeHttpMetadata() {}
 }) } };
 const get = url => worker.fetch(new Request(url, { headers: { range: 'bytes=2-4' } }), env, {});
 for (const { urls, sha256, name } of files) {
  const res = await get(urls[0]);
  assert.equal(res.status, 206);
  assert.equal(await res.text(), 'files/' + sha256 + '/' + name);
  assert.equal((await get(urls[0].replace(sha256, SHA_B))).status, 404);
  assert.equal((await get(urls[0] + '.tmp')).status, 404);
 }
});
const NOTES='> **[⬇ 下载 MeguLit v1.2.8 安装包](https://github.com/ilynthn/MeguLit/releases/download/v1.2.8/MeguLit-v1.2.8-win-x64.zip)**\n\n## MeguLit v1.2.8\n\n<details>\n<summary><b>中文</b></summary>\n\n### 新功能\n- 中文一\n\n</details>\n\n---\n\n<details>\n<summary><b>English</b></summary>\n\n### New\n- English one\n\n</details>\n';
function release(over={}){return {name:'MeguLit v1.2.8',tag_name:'v1.2.8',draft:false,prerelease:false,published_at:'2026-11-10T00:07:35Z',html_url:'https://github.com/ilynthn/MeguLit/releases/tag/v1.2.8',body:NOTES,
 assets:[{name:'MeguLit-v1.2.8-win-x64.zip',size:21023572,digest:'sha256:'+SHA_A.toUpperCase(),browser_download_url:'https://github.com/ilynthn/MeguLit/releases/download/v1.2.8/MeguLit-v1.2.8-win-x64.zip'}],...over};}

test('picks the installer zip and reads its digest',async()=>{
 const m=await load('site/mirror/src/release.mjs');
 const r=release({assets:[{name:'runtime.zip',digest:'sha256:'+SHA_B},...release().assets]});
 assert.equal(m.pickAsset(r).name,'MeguLit-v1.2.8-win-x64.zip');
 assert.equal(m.assetSha256(m.pickAsset(r)),SHA_A);
 assert.equal(m.pickAsset({...r,draft:true}),null);
 assert.equal(m.pickAsset({name:'MeguLit 运行组件 runtime-v1.0.0',assets:[{name:'runtime-pack.zip'}]}),null);
 assert.equal(m.assetSha256({digest:'md5:abc'}),null);
});

test('version label comes from the release title so hotfix letters survive',async()=>{
 const m=await load('site/mirror/src/release.mjs');
 assert.equal(m.versionLabel(release({name:'MeguLit v1.2.8d'})),'1.2.8d');
 assert.equal(m.versionLabel(release()),'1.2.8');
 assert.equal(m.versionLabel(release({name:'Some title'})),'1.2.8');
});

test('change detection: first run, hotfix digest, renamed asset, metadata-only and unchanged',async()=>{
 const m=await load('site/mirror/src/release.mjs');
 const r=release(),asset=m.pickAsset(r);
 assert.equal(m.syncDecision(null,r).reason,'first');
 const prev=m.shapeLatest(r,asset,SHA_A);
 assert.deepEqual(m.syncDecision(prev,r),{sync:false,reason:'same'});
 // Hotfix: same file name, new digest, title gains a letter.
 const hot=release({name:'MeguLit v1.2.8d',assets:[{...asset,digest:'sha256:'+SHA_B}]});
 const d=m.syncDecision(prev,hot);assert.equal(d.sync,true);assert.equal(d.reason,'digest');assert.equal(d.sha256,SHA_B);assert.equal(d.label,'1.2.8d');
 // New version.
 const next=release({name:'MeguLit v1.2.9',tag_name:'v1.2.9',assets:[{...asset,name:'MeguLit-v1.2.9-win-x64.zip',digest:'sha256:'+SHA_B}]});
 assert.equal(m.syncDecision(prev,next).reason,'asset');
 // Title or notes edited, same bytes: refresh metadata, do not download again.
 const meta=m.syncDecision(prev,release({name:'MeguLit v1.2.8a'}));assert.equal(meta.sync,false);assert.equal(meta.metaOnly,true);
 assert.equal(m.syncDecision(prev,release({body:NOTES+'\n- edited'})).metaOnly,true);
 // A release without a usable digest is never mirrored (nothing to verify against).
 assert.deepEqual(m.syncDecision(prev,release({assets:[{...asset,digest:null}]})),{sync:false,reason:'no-digest'});
 assert.equal(m.syncDecision(prev,release({assets:[]})).reason,'no-asset');
});

test('latest.json shape: content-addressed key, bilingual notes, GitHub fallback url',async()=>{
 const m=await load('site/mirror/src/release.mjs');
 const r=release({name:'MeguLit v1.2.8d'}),l=m.shapeLatest(r,m.pickAsset(r),SHA_A,{syncedAt:'2026-11-10T01:00:00Z'});
 assert.equal(l.label,'1.2.8d');assert.equal(l.version,'1.2.8');assert.equal(l.tag,'v1.2.8');
 assert.equal(l.size,21023572);assert.equal(l.sha256,SHA_A);
 assert.equal(l.key,`files/${SHA_A}/MeguLit-v1.2.8-win-x64.zip`);
 assert.equal(l.url,'https://dl.megulit.com/latest');
 assert.match(l.github,/^https:\/\/github\.com\/ilynthn\/MeguLit\/releases\/download\/v1\.2\.8\//);
 assert.match(l.notes.zh,/^### 新功能\n- 中文一$/);assert.match(l.notes.en,/^### New\n- English one$/);
 assert.doesNotMatch(l.notes.zh,/details|下载 MeguLit/);
 assert.throws(()=>m.objectKey('nothex','MeguLit-v1.2.8-win-x64.zip'));
 assert.throws(()=>m.objectKey(SHA_A,'../evil.zip'));
});

test('notes without language blocks go to both languages; releases.json skips runtime packs and drafts',async()=>{
 const m=await load('site/mirror/src/release.mjs');
 const plain=m.splitNotes('## MeguLit v1.0.1\n\n- fix one');assert.equal(plain.zh,'- fix one');assert.equal(plain.en,'- fix one');
 const list=m.shapeReleases([release({tag_name:'v1.2.7',name:'MeguLit v1.2.7',published_at:'2026-11-09T23:07:20Z'}),release(),{name:'runtime',tag_name:'runtime-v1.0.0',assets:[{name:'pack.zip'}]},release({tag_name:'v9',draft:true})]);
 assert.deepEqual(list.map(x=>x.tag),['v1.2.8','v1.2.7']);assert.equal(list[0].sha256,SHA_A);
});

test('site download order: R2 mirror, gh-proxy mirrors, then GitHub',async()=>{
 const m=await load('site/mirror/src/release.mjs'),site=await load('site/public/assets/js/core.mjs');
 const r=release(),l=m.shapeLatest(r,m.pickAsset(r),SHA_A);
 const s=site.downloadSources(l);
 assert.deepEqual(s.map(x=>x.id),['mirror','proxy','proxy','github']);
 assert.equal(s[0].url,`https://dl.megulit.com/files/${SHA_A}/MeguLit-v1.2.8-win-x64.zip`);
 assert.equal(s[1].url,'https://gh-proxy.com/'+l.github);assert.equal(s[2].url,'https://ghproxy.net/'+l.github);assert.equal(s[3].url,l.github);
 assert.deepEqual(site.downloadSources({}),[]);
});

test('site helpers: language pick and safe Markdown',async()=>{
 const site=await load('site/public/assets/js/core.mjs');
 assert.equal(site.pickLang(null,['ja-JP']),'ja');assert.equal(site.pickLang(null,['en-US']),'en');assert.equal(site.pickLang(null,['fr']),'zh');assert.equal(site.pickLang('en',['ja']),'en');
 const html=site.renderMarkdown('### New\n- **bold** <script>x</script> [ok](https://a.b) [bad](javascript:alert(1))');
 assert.match(html,/<h4>New<\/h4><ul><li><strong>bold<\/strong> &lt;script&gt;/);
 assert.match(html,/<a href="https:\/\/a\.b"/);assert.doesNotMatch(html,/href="javascript/);
});


test('mutable mirror metadata and latest redirects cannot be stored by downstream CDNs',async()=>{
 const worker=(await load('site/mirror/src/index.mjs')).default;
 const latest={key:'files/'+SHA_A+'/MeguLit-v1.2.8-win-x64.zip'};
 const env={BUCKET:{get:async()=>({body:JSON.stringify(latest),httpEtag:'"metadata"',json:async()=>latest})}};
 for(const route of ['/latest.json','/latest.json/','/releases.json','/latest','/MeguLit-v1.2.8-win-x64.zip']){
  const response=await worker.fetch(new Request('https://dl.megulit.com'+route),env,{});
  assert.match(response.headers.get('cache-control'),/no-store/,route);
  assert.equal(response.status,route.includes('.json')?200:302,route);
 }
});

test('mirrors the verified EXE alongside the ZIP and routes each download to its own digest', async () => {
 const m = await load('site/mirror/src/release.mjs');
 const worker = (await load('site/mirror/src/index.mjs')).default;
 const name = 'MeguLit-v1.2.8-win-x64-setup.exe';
 const setup = { name, size: 30, digest: 'sha256:' + SHA_B, browser_download_url: 'https://github.com/ilynthn/MeguLit/releases/download/v1.2.8/' + name };
 const stable = release({ assets: [...release().assets, setup] });
 const old = m.shapeLatest(release(), m.pickAsset(release()), SHA_A);
 const decision = m.syncDecision(old, stable);
 assert.equal(decision.setup.sync, true, 'an unchanged ZIP still requires mirroring a new installer');
 assert.equal(decision.setup.sha256, SHA_B);
 const metadata = m.shapeLatest(stable, m.pickAsset(stable), SHA_A);
 assert.equal(metadata.setup.key, `files/${SHA_B}/${name}`);
 assert.equal(m.shapeLatest({ ...stable, assets: [...release().assets, { ...setup, digest: null }] }, m.pickAsset(stable), SHA_A).setup, undefined);
 const env = { BUCKET: { get: async () => ({ json: async () => metadata }) } };
 for (const [route, key] of [['/latest', metadata.key], ['/' + metadata.name, metadata.key],
   ['/latest-setup', metadata.setup.key], ['/' + name, metadata.setup.key]]) {
  const response = await worker.fetch(new Request('https://dl.megulit.com' + route), env, {});
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), 'https://dl.megulit.com/' + key);
  assert.match(response.headers.get('cache-control'), /no-store/);
 }
});

test('the generated website snapshot and live data select the EXE without borrowing ZIP metadata', async () => {
 const m = await load('site/mirror/src/release.mjs');
 const site = await load('site/public/assets/js/core.mjs');
 const name = 'MeguLit-v1.2.8-win-x64-setup.exe';
 const github = 'https://github.com/ilynthn/MeguLit/releases/download/v1.2.8/' + name;
 const old = release();
 const stable = release({ assets: [...old.assets, { name, size: 30, digest: 'sha256:' + SHA_B, browser_download_url: github }] });
 const snap = m.shapeSiteLatest(old, { syncedAt: '2026-11-10T01:00:00Z' });
 assert.equal(site.installerDownload(snap), null, 'a pre-EXE release cannot advertise a ZIP as the installer');
 const latest = m.shapeLatest(stable, m.pickAsset(stable), SHA_A);
 const snapshot = m.shapeSiteLatest(stable);
 const fromGitHub = site.mergeGithub(snap, stable);
 for (const r of [latest, snapshot, fromGitHub]) {
  const download = site.installerDownload(r);
  assert.deepEqual([download.name, download.size, download.sha256, download.github], [name, 30, SHA_B, github]);
 }
 assert.equal(site.downloadSources(site.installerDownload(latest))[0].url, `https://dl.megulit.com/files/${SHA_B}/${name}`);
 assert.equal(site.downloadSources(site.installerDownload(snapshot))[0].id, 'proxy');
});

const macNames = ['MeguLit-macOS-ARM64.zip', 'MeguLit-macOS-Intel.zip', 'MeguLit-macOS-Install.md', 'SHA256SUMS-macOS.txt'];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const macAssets = () => macNames.map(name => ({
 name, size: name.length, digest: 'sha256:' + sha(name),
 browser_download_url: 'https://github.com/ilynthn/MeguLit/releases/download/v1.2.8/' + name,
}));

test('latest.json adds verified Mac links without changing Windows fields or download sources', async () => {
 const m = await load('site/mirror/src/release.mjs');
 const site = await load('site/public/assets/js/core.mjs');
 const win = release().assets[0], mac = macAssets();
 const shape = assets => m.shapeLatest(release({assets: [...assets, win]}), win, SHA_A);
 const old = shape([]);
 assert.ok(!('macos' in old));
 assert.deepEqual(shape(mac.slice(0, 1)), old);
 assert.deepEqual(shape([{...mac[0], digest:null}, ...mac.slice(1)]), old);
 const mixed = JSON.parse(JSON.stringify(shape(mac)));
 const {macos, ...unchanged} = mixed;
 assert.deepEqual(unchanged, old);
 assert.deepEqual(site.downloadSources(mixed), site.downloadSources(old));
 const link = name => 'https://dl.megulit.com/files/' + sha(name) + '/' + name;
 const zip = name => ({name, size:name.length, sha256:sha(name), url:link(name)});
 assert.deepEqual(macos, {arm64:zip(macNames[0]), intel:zip(macNames[1]), install:{url:link(macNames[2])}});
 const stable = release({assets:[win,...mac]});
 assert.equal(m.syncDecision(old, stable).metaOnly, true);
 assert.equal(m.syncDecision(mixed, stable).reason, 'same');
 assert.equal(m.syncDecision(mixed, release()).metaOnly, true);
 assert.equal(m.syncDecision(mixed, release({assets:[win, ...mac.map(a => a === mac[2] ? {...a,digest:'sha256:'+SHA_B} : a)]})).metaOnly, true);
});

async function mirrorFixture(t) {
 const worker = (await load('site/mirror/src/index.mjs')).default;
 const zipBytes = 'update ZIP';
 const setupBytes = 'setup EXE';
 const r = release();
 r.assets[0] = { ...r.assets[0], size: zipBytes.length, digest: 'sha256:' + sha(zipBytes) };
 const name = 'MeguLit-v1.2.8-win-x64-setup.exe';
 const url = 'https://github.com/ilynthn/MeguLit/releases/download/v1.2.8/' + name;
 r.assets.push({ name, size: setupBytes.length, digest: 'sha256:' + sha(setupBytes), browser_download_url: url });
 const privateFile = `files/${SHA_B}/MeguLit-macOS-Intel.zip`;
 const objects = new Map([[privateFile, 'private ZIP']]);
 const metadata = new Map();
 const bucket = {
  get: async (key, options) => {
   const value = objects.get(key);
   if (value === undefined) return null;
   if (!key.startsWith('files/')) return { json: async () => JSON.parse(value) };
   const range = options?.range?.get('range') === 'bytes=0-4' ? { offset: 0, length: 5 } : undefined;
   return {
    body: range ? value.slice(0, range.length) : value, size: value.length, range, httpEtag: '"file"',
    customMetadata: metadata.get(key)?.customMetadata,
    writeHttpMetadata: headers => headers.set('content-type', metadata.get(key)?.httpMetadata.contentType),
   };
  },
  head: async key => objects.has(key) ? { size: objects.get(key).length, httpEtag: '"file"', customMetadata:metadata.get(key)?.customMetadata } : null,
  put: async (key, value, options) => {
   if (typeof value !== 'string') {
    value = await new Response(value).text();
    if (sha(value) !== options.sha256) throw new Error('R2 SHA mismatch');
   }
   metadata.set(key, options);
   objects.set(key, value);
  },
  list: async () => ({ objects: [...objects.keys()].filter(k => k.startsWith('files/')).map(key => ({ key })) }),
  delete: async keys => [].concat(keys).forEach(key => objects.delete(key)),
 };
 const restore = { fetch: global.fetch, FixedLengthStream: global.FixedLengthStream, caches: global.caches };
 t.after(() => Object.assign(global, restore));
 const downloads = new Map([[r.assets[0].browser_download_url, zipBytes], [url, setupBytes]]);
 global.FixedLengthStream = class { constructor() { return new TransformStream(); } };
 const cached = new Map();
 global.caches = { default: {
  match: async req => cached.get(req.url)?.clone(),
  put: async (req,res) => cached.set(req.url,res),
  delete: async req => cached.delete(req.url),
 } };
 global.fetch = async (target,init) => {
  if (target.endsWith('/latest')) {
   const etag = sha(JSON.stringify(r));
   if (init.headers['if-none-match'] === etag) return new Response(null,{status:304});
   return Response.json(r,{headers:{etag}});
  }
  if (target.endsWith('per_page=60')) return Response.json([r]);
  if (downloads.has(target)) return new Response(downloads.get(target));
  throw new Error('Unexpected fetch ' + target);
 };
 const env = { BUCKET: bucket, VERIFY_IN_WORKER: '0', SYNC_TOKEN: 'fixture' };
 const sync = () => worker.fetch(new Request('https://dl.megulit.com/sync', {
  method: 'POST', headers: { authorization: 'Bearer fixture' },
 }), env, {});
 return {r, worker, env, sync, objects, downloads, cached, url, setupBytes, zipBytes, privateFile, name};
}

test('cached packages follow object availability for GET, HEAD and Range', async t => {
 const {worker,env,sync,objects,cached,setupBytes,zipBytes} = await mirrorFixture(t);
 assert.equal((await sync()).status,200);
 const latest = JSON.parse(objects.get('latest.json'));
 const macKey = 'files/' + SHA_A + '/' + macNames[0];
 await env.BUCKET.put(macKey,'Mac ZIP',{customMetadata:{macosRelease:'1'},httpMetadata:{contentType:'application/zip'}});
 for (const [key,bytes] of [[latest.key,zipBytes],[latest.setup.key,setupBytes],[macKey,'Mac ZIP']]) {
  const url = 'https://mirror.invalid/' + key;
  const read = init => worker.fetch(new Request(url,init),env,{waitUntil(){}});
  assert.equal(await (await read()).text(),bytes);
  assert.ok(cached.has(url));
  const get = t.mock.method(env.BUCKET,'get');
  assert.equal(await (await read()).text(),bytes);
  assert.equal(get.mock.callCount(),0,'matching ETag reuses the cached body');
  get.mock.restore();
  await env.BUCKET.delete(key);
  assert.equal((await read({method:'HEAD'})).status,404);
  assert.equal((await read({headers:{range:'bytes=0-4'}})).status,404);
  const missing = await read();
  assert.equal(missing.status,404);
  assert.match(missing.headers.get('cache-control'),/no-store/);
  assert.equal(cached.has(url),false);
 }
});

test('a stale ETag refreshes the cached response and private Mac files stay private', async t => {
 const {worker,env,sync,objects,cached,zipBytes,privateFile} = await mirrorFixture(t);
 assert.equal((await sync()).status,200);
 const latest = JSON.parse(objects.get('latest.json'));
 const read = async (key,etag) => {
  const url = 'https://mirror.invalid/' + key;
  cached.set(url,new Response('old',{headers:{etag}}));
  return worker.fetch(new Request(url),env,{waitUntil(){}});
 };
 const fresh = await read(latest.key,'"stale"');
 assert.equal(await fresh.text(),zipBytes);
 assert.equal(await cached.get('https://mirror.invalid/'+latest.key).text(),zipBytes);
 const privateResponse = await read(privateFile,'"file"');
 assert.equal(privateResponse.headers.get('cache-control'),'private, no-store');
 assert.equal(await privateResponse.text(),objects.get(privateFile));
});

test('manual components retain their direct cache path', async t => {
 const {worker,env,cached} = await mirrorFixture(t);
 const url = 'https://mirror.invalid/files/' + SHA_A + '/megulit-adapt.zip';
 cached.set(url,new Response('component'));
 const head = t.mock.method(env.BUCKET,'head');
 assert.equal(await (await worker.fetch(new Request(url),env,{})).text(),'component');
 assert.equal(head.mock.callCount(),0);
});

test('the mirror leaves latest.json alone when the EXE bytes do not match GitHub’s SHA-256', async t => {
 const {worker,env,sync,objects,downloads,url,setupBytes,zipBytes,privateFile,name} = await mirrorFixture(t);
 downloads.set(url, setupBytes.replace('EXE', 'exe'));
 const rejected = await sync();
 assert.equal(rejected.status, 500);
 assert.match(await rejected.text(), /R2 SHA mismatch/);
 assert.equal(objects.has('latest.json'), false);
 downloads.set(url, setupBytes);
 const synced = await sync();
 assert.equal(synced.status, 200, await synced.text());
 const latest = JSON.parse(objects.get('latest.json'));
 assert.equal(latest.setup.sha256, sha(setupBytes));
 assert.equal(objects.get(latest.setup.key), setupBytes);
 assert.equal(objects.get(latest.key), zipBytes);
 assert.equal(objects.get(privateFile), 'private ZIP');
 for (const manifest of ['latest.json', 'releases.json']) {
  assert.doesNotMatch(objects.get(manifest), /MeguLit-macOS|SHA256SUMS/);
 }
 const file = 'https://dl.megulit.com/' + latest.setup.key;
 const head = await worker.fetch(new Request(file, { method: 'HEAD' }), env, {});
 assert.equal(head.status, 200);
 assert.equal(head.headers.get('content-disposition'), 'attachment; filename="' + name + '"');
 assert.equal(head.headers.get('cache-control'), 'public, max-age=31536000, immutable');
 assert.equal(head.headers.get('content-length'), String(setupBytes.length));
 const partial = await worker.fetch(new Request(file, { headers: { range: 'bytes=0-4' } }), env, {});
 assert.equal(partial.status, 206);
 assert.equal(await partial.text(), 'setup');
});

test('a broken Mac download cannot stall Windows hotfixes or make the next cron skip a retry', async t => {
 const {r,env,sync,objects,downloads} = await mirrorFixture(t);
 assert.equal((await sync()).status,200);
 const bytes='Windows hotfix';
 Object.assign(r.assets[0],{digest:'sha256:' + sha(bytes),size:bytes.length});
 r.name='MeguLit v1.2.8a';
 r.body='hotfix notes';
 downloads.set(r.assets[0].browser_download_url,bytes);
 const mac=macAssets();
 r.assets.push(...mac);
 for(const a of mac) downloads.set(a.browser_download_url,a.name);
 downloads.set(mac[0].browser_download_url,'bad');
 const errors=t.mock.method(console,'error',()=>{});
 const put=env.BUCKET.put;
 env.BUCKET.put=async (key,...args)=>{
  if(key.endsWith(mac[0].name)) assert.equal(JSON.parse(objects.get('latest.json')).sha256,sha(bytes));
  return put(key,...args);
 };
 const result=await sync();
 assert.equal(result.status,200);
 const latest=JSON.parse(objects.get('latest.json'));
 assert.equal(latest.label,'1.2.8a');
 assert.equal(latest.notes.en,'hotfix notes');
 assert.equal(objects.get(latest.key),bytes);
 assert.ok(!('macos' in latest));
 assert.match(errors.mock.calls.flatMap(c=>c.arguments).join(' '),/R2 SHA mismatch/);
 downloads.set(mac[0].browser_download_url,mac[0].name);
 assert.equal((await sync()).status,200);
 assert.equal(objects.get('files/' + sha(mac[0].name) + '/' + mac[0].name),mac[0].name);
});

test('Mac downloads larger than the Cache API limit stream from R2 without a cache write', async t => {
 const {worker,env,cached} = await mirrorFixture(t);
 const url='https://dl.megulit.com/files/' + SHA_A + '/' + macNames[0];
 for (const size of [465 * 1024 * 1024, 513 * 1024 * 1024]) {
  cached.clear();
  env.BUCKET.get=async()=>({size,body:'fixture',customMetadata:{macosRelease:'1'},writeHttpMetadata(){},httpEtag:'"large"'});
  const response=await worker.fetch(new Request(url),env,{waitUntil(){}});
  assert.equal(response.status,200);
  assert.equal(await response.text(),'fixture');
  assert.equal(cached.has(url),size===465*1024*1024);
 }
});

test('late Mac uploads are checked before publication, cached publicly and kept separate from private builds', async t => {
 const {r,worker,env,sync,objects,downloads,cached,privateFile} = await mirrorFixture(t);
 assert.equal((await sync()).status, 200);
 downloads.clear();
 const mac = macAssets();
 r.assets.push(...mac);
 for (const asset of mac) downloads.set(asset.browser_download_url,asset.name);
 const put=t.mock.method(env.BUCKET,'put');
 for (let count=1;count<=mac.length;count++) {
  const response=await sync();
  assert.equal(response.status,200);
  assert.equal((await response.json()).macosPending,count<mac.length);
  assert.equal(mac.filter(a=>objects.has('files/'+sha(a.name)+'/'+a.name)).length,count);
  if(count<mac.length) assert.ok(!('macos' in JSON.parse(objects.get('latest.json'))));
 }
 assert.equal(put.mock.calls.filter(c=>c.arguments[0]==='latest.json').length,1);
 const latest = JSON.parse(objects.get('latest.json'));
 assert.ok(latest.macos);
 const read = (url,init) => worker.fetch(new Request(url,init),env,{waitUntil() {}});
 for (const name of macNames) {
  const url = 'https://dl.megulit.com/files/' + sha(name) + '/' + name;
  const response = await read(url);
  assert.equal(response.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.equal(response.headers.get('content-type').split(';')[0], name.endsWith('.zip') ? 'application/zip' : name.endsWith('.md') ? 'text/markdown' : 'text/plain');
  assert.equal(await response.text(), name);
  assert.ok(cached.has(url));
 }
 const range = await read(latest.macos.arm64.url,{headers:{range:'bytes=0-4'}});
 assert.equal(range.status,206);
 assert.equal(await range.text(),'MeguL');
 assert.equal((await read('https://dl.megulit.com/' + privateFile)).headers.get('cache-control'),'private, no-store');
 assert.equal((await (await sync()).json()).changed,false);
 // A checksum-only replacement must sync even though it has no latest.json field.
 // Three newer sets expire the original checksum, while shared ZIPs and private files survive.
 for (const bytes of ['sums-1','sums-2','sums-3']) {
  Object.assign(mac[3], {digest:'sha256:' + sha(bytes), size:bytes.length});
  downloads.set(mac[3].browser_download_url,bytes);
  assert.equal((await (await sync()).json()).changed,true);
  assert.equal(objects.get('files/' + sha(bytes) + '/' + macNames[3]),bytes);
 }
 assert.equal(objects.has('files/' + sha(macNames[3]) + '/' + macNames[3]),false);
 assert.equal(objects.get(new URL(latest.macos.arm64.url).pathname.slice(1)),macNames[0]);
 r.assets.splice(2);
 assert.equal((await sync()).status,200);
 assert.ok(!('macos' in JSON.parse(objects.get('latest.json'))));
 assert.equal(objects.get(privateFile),'private ZIP');
});

test('Mac testers can read the four named files and resume downloads until the objects are removed', async t => {
 const previous = global.caches;
 t.after(() => { global.caches = previous; });
 global.caches = { default: { match:async () => undefined } };
 const worker = (await load('site/mirror/src/index.mjs')).default;
 const names = ['MeguLit-macOS-ARM64.zip', 'MeguLit-macOS-Intel.zip', 'MeguLit-macOS-Install.md', 'SHA256SUMS.txt'];
 const prefix = 'files/' + SHA_B + '/';
 const files = new Map(names.map(name => [prefix + name, 'fixture-' + name]));
 const env = { BUCKET: { async get(key, { range, onlyIf }) {
  const bytes = files.get(key);
  if (!bytes) return null;
  const obj = { size: bytes.length, httpEtag: '"test"', writeHttpMetadata(headers) {
   headers.set('cache-control', 'public, max-age=31536000, immutable');
  } };
  if (onlyIf.get('if-none-match') === obj.httpEtag) return obj;
  if (range.get('range') === 'bytes=2-4') return { ...obj, range: { offset: 2, length: 3 }, body: bytes.slice(2, 5) };
  return { ...obj, body: bytes };
 } } };
 const read = (name, init) => {
  const request = new Request('https://dl.megulit.com/' + prefix + name, init);
  return worker.fetch(request, env, {});
 };
 for (const name of names) {
  const response = await read(name);
  assert.equal(response.status, 200, name);
  assert.equal(await response.text(), files.get(prefix + name));
  assert.equal(response.headers.get('content-disposition'), 'attachment; filename="' + name + '"');
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.match(response.headers.get('x-robots-tag'), /noindex/);
 }
 const name = names[0];
 const head = await read(name, { method: 'HEAD' });
 assert.equal(head.status, 200);
 assert.equal(head.headers.get('content-length'), String(files.get(prefix + name).length));
 assert.equal(await head.text(), '');
 const partial = await read(name, { headers: { range: 'bytes=2-4' } });
 assert.equal(partial.status, 206);
 assert.equal(await partial.text(), 'xtu');
 assert.equal(partial.headers.get('content-range'), 'bytes 2-4/' + files.get(prefix + name).length);
 const unchanged = await read(name, { headers: { 'if-none-match': '"test"' } });
 assert.equal(unchanged.status, 304);
 assert.equal(unchanged.headers.get('cache-control'), 'private, no-store');
 files.delete(prefix + name);
 const removed = await read(name);
 assert.equal(removed.status, 404);
 assert.equal(removed.headers.get('cache-control'), 'private, no-store');
});

test('Mac test downloads reject other names, directory listings and write methods before reading storage', async () => {
 const worker = (await load('site/mirror/src/index.mjs')).default;
 const origin = 'https://dl.megulit.com/files/';
 const name = 'MeguLit-macOS-ARM64.zip';
 const fetchFile = (path, method = 'GET') => worker.fetch(new Request(origin + path, { method }), {}, {});
 for (const path of [SHA_B + '/', SHA_B + '/other.zip', SHA_B + '/nested/' + name,
  SHA_B + '/' + name + '/', SHA_B.slice(1) + '/' + name, SHA_B.toUpperCase() + '/' + name]) {
  assert.equal((await fetchFile(path)).status, 404, path);
 }
 for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
  assert.equal((await fetchFile(SHA_B + '/' + name, method)).status, 405, method);
 }
});

test('R2 verifies each download without buffering a second copy with tee()', async t => {
 const {sync,objects,downloads,url,setupBytes,zipBytes} = await mirrorFixture(t);
 // The runtime fails a tee() of a big body when one branch lags (v1.4.44 macOS ZIPs, 470 MB): any tee() is a failure here.
 const oldTee = ReadableStream.prototype.tee;
 ReadableStream.prototype.tee = () => { throw new Error('ReadableStream.tee() buffer limit exceeded'); };
 t.after(() => { ReadableStream.prototype.tee = oldTee; });
 downloads.set(url, setupBytes.replace('EXE', 'exe'));
 const rejected = await sync();
 assert.equal(rejected.status, 500, 'wrong bytes are still refused');
 assert.equal(objects.has('latest.json'), false);
 downloads.set(url, setupBytes);
 const synced = await sync();
 assert.equal(synced.status, 200, await synced.text());
 const latest = JSON.parse(objects.get('latest.json'));
 assert.equal(objects.get(latest.key), zipBytes);
 assert.equal(objects.get(latest.setup.key), setupBytes);
});

test('late macOS ZIPs reach both website links when a second hash exceeds the cron CPU budget', async t => {
 const {r,worker,env,sync,objects,downloads} = await mirrorFixture(t);
 const {macDownloads} = await load('site/public/assets/js/core.mjs');
 assert.equal((await sync()).status, 200);
 const windows = JSON.parse(objects.get('latest.json'));
 const mac = macAssets();
 r.assets.push(...mac);
 for (const a of mac) downloads.set(a.browser_download_url, a.name);
 // Simulate the v1.4.45 limit on hashing a 470 MB ZIP in the Worker. The bucket still checks every byte.
 env.VERIFY_IN_WORKER = '1';
 const original = crypto.DigestStream;
 crypto.DigestStream = class { constructor() { throw new Error('exceededResources'); } };
 t.after(() => { if (original) crypto.DigestStream = original; else delete crypto.DigestStream; });
 for (const _ of mac) assert.equal((await sync()).status, 200);
 const latest = JSON.parse(objects.get('latest.json'));
 assert.equal(latest.key, windows.key);
 const links = macDownloads(latest);
 for (const [kind, asset] of [['arm64', mac[0]], ['intel', mac[1]]]) {
  const url = 'https://dl.megulit.com/files/' + sha(asset.name) + '/' + asset.name;
  const response = await worker.fetch(new Request(url, { method: 'HEAD' }), env, {});
  assert.equal(response.status, 200, asset.name);
  assert.equal(links[kind]?.url, url);
 }
});
