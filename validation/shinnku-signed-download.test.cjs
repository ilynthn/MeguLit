// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// shinnku.com 生肉（galgame0）下载：网页上的链接只带占位签名，存储端回 403 missing_sig；
// 要先经站点的签名路由拿到 4 小时有效的预签名链接，过期后重新签。公开站被拒时不能说「账号或密码不对」。
const test = require('node:test'), assert = require('node:assert/strict');
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const { Readable } = require('node:stream');
const { RemoteGames } = require('../services/remote-games/index.cjs');
const { provider, _timing } = require('../services/remote-games/providers.cjs');
const connections = require('../services/remote-connections.cjs');
const { zip } = require('./helpers/engine-fixtures.cjs');

const crypt = (op,x) => op === 'seal' ? Buffer.from(x).toString('base64') : Buffer.from(x,'base64').toString();
const address = 'https://www.shinnku.com/files/galgame0';
const name = '[031226][Nitro+] 沙耶の唄 (bin+cue).zip';
const storage = 'galgame-1.s3.us-west-004.backblazeb2.com';
const listing = fs.readFileSync(path.join(__dirname,'fixtures','remote-games','shinnku-root.html'),'utf8');

function temp(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'shinnku-signed-'));
  t.after(() => fs.rmSync(root,{ recursive:true,force:true }));
  return root;
}
async function wait(s) {
  while (s.downloads.running) await s.downloads.running.done;
  return (await s.handle({ operation:'state' })).jobs[0];
}
const reply = (status,headers,body='') => ({ status,ok:status>=200&&status<300,headers:new Headers(headers),body:Readable.from([Buffer.from(body)]) });

// The site as it answers today: the file page links galgamedownload.date with the placeholder X-Amz-Signature=1,
// the firewall there answers 403 missing_sig, and /api/r2/download-url/<path> redirects to a presigned B2 link.
function site({ payload, uses = Infinity, signing = 302, current = false, busy = new Set() }) {
  const log = [], live = new Map();
  let issued = 0, asked = 0;
  const page = '<a class="text-primary" target="_blank" href="https://galgamedownload.date/%60%E3%80%90%E5%90%88%E9%9B%86%E7%B3%BB%E5%88%97%E3%80%91/'+
    encodeURIComponent(name)+'?X-Amz-Signature=1">点击此处下载</a>';
  return { log, transport:{
    async request(url) {
      log.push('GET '+url);
      return { bytes:Buffer.from(url===address ? listing.replaceAll('README.md',name).replace('":84','":'+payload.length) : page) };
    },
    async stream(url,opts={}) {
      const u = new URL(url), method = opts.method || 'GET';
      log.push(method+' '+u.hostname+u.pathname.slice(0,24)+(u.searchParams.has('X-Amz-Signature') ? '?sig='+u.searchParams.get('X-Amz-Signature') : ''));
      assert.equal(opts.credentials,false);
      if (u.hostname === 'www.shinnku.com' && u.pathname.startsWith('/api/download/faust/')) {
        assert.equal(opts.follow,false);
        assert.equal(decodeURIComponent(u.pathname),'/api/download/faust/'+name);
        if (!current) return reply(404,{});
        const k = 's'+(++issued); live.set(k,uses);
        return reply(302,{location:'https://cdn.galgame.download/blobs/80/sample?e=123&k='+k+'&f='+encodeURIComponent(name)});
      }
      if (current && u.hostname === 'www.shinnku.com') return reply(404,{});
      if (u.hostname === 'www.shinnku.com' && u.pathname.startsWith('/api/r2/download-url/')) {
        assert.equal(opts.follow,false);
        assert.equal(decodeURIComponent(u.pathname.slice('/api/r2/download-url/'.length)),'galgame0/'+name);
        if (signing !== 302) return reply(signing,{'content-type':'text/plain'},'Access denied');
        const sig = 's'+(++issued); live.set(sig,uses);
        return reply(302,{ location:'https://'+storage+'/%60%E3%80%90%E5%90%88%E9%9B%86%E7%B3%BB%E5%88%97%E3%80%91/'+
          encodeURIComponent(name).replace(/\(/g,'%28').replace(/\)/g,'%29')+'?X-Amz-Expires=14400&X-Amz-Signature='+sig });
      }
      const sig = u.searchParams.get(current?'k':'X-Amz-Signature');
      if (u.hostname === 'galgamedownload.date') return reply(403,{'content-type':'text/plain','x-auth-reason':'missing_sig'},'missing_sig');
      assert.equal(u.hostname,current?'cdn.galgame.download':storage);
      // B2 when the account every shinnku visitor shares is over its request rate
      if (busy.has(++asked)) return reply(503,{'content-type':'application/xml'},'<Error><Code>SlowDown</Code><Message>Your account has made too many requests; try again later.</Message></Error>');
      // A presigned GET does not cover HEAD; an expired signature is a 403 like a missing one.
      if (method !== 'GET' || !live.get(sig)) return reply(403,{'content-type':'application/xml'},'<Error><Code>AccessDenied</Code></Error>');
      live.set(sig,live.get(sig)-1);
      const range = /bytes=(\d+)-(\d*)/.exec(opts.headers?.Range || '');
      const a = Number(range?.[1] || 0), b = Math.min(range?.[2] ? Number(range[2]) : payload.length-1, payload.length-1);
      return reply(range ? 206 : 200,{ 'content-type':'application/zip','content-length':String(b-a+1),etag:'"v1"',
        'content-range':'bytes '+a+'-'+b+'/'+payload.length },payload.subarray(a,b+1));
    }
  } };
}
async function install(t,options) {
  const root = temp(t), payload = options.payload || zip({ 'game.exe':Buffer.alloc(210000),'data.xp3':'story' }), stub = site({ payload,...options });
  const s = new RemoteGames(root,{ crypt,open:(cfg,signal)=>provider(cfg,signal,stub.transport) });
  s.sites = { accepted:()=>true };
  const { id:libraryId } = connections.save(root,{ protocol:'site-index',address,name:'shinnku' },crypt);
  await s.handle({ operation:'install',confirmed:true,libraryId,path:'/'+name });
  return { root,payload,stub,job:await wait(s) };
}
async function shown(reason,locale) {
  const src = fs.readFileSync(path.join(__dirname,'..','web','remote-connections.js'),'utf8');
  const ui = await import('data:text/javascript,'+encodeURIComponent(src));
  return ui.connectionError(reason,ui.connectionWords(locale));
}

test('a galgame0 file downloads through a presigned link instead of the placeholder link that answers 403 missing_sig',async t=>{
  const { root,payload,stub,job } = await install(t,{});
  assert.equal(job.status,'done',JSON.stringify(job));
  assert.equal(job.received,payload.length);
  assert.ok(job.gameId);
  assert.ok(fs.existsSync(path.join(job.directory,'game.exe')),job.directory);
  assert.equal(path.dirname(job.directory),path.join(root,'games'));
  assert.ok(!stub.log.some(line=>line.includes('galgamedownload.date')),stub.log.join('\n'));
  assert.ok(!stub.log.some(line=>line.startsWith('HEAD '+storage)),'a presigned GET link is never probed with HEAD');
});

test('an expired signature is signed again and the download completes',async t=>{
  // Each signature serves one request: the size probe uses s1, every later request finds its link expired and signs again.
  const { payload,stub,job } = await install(t,{ uses:1 });
  assert.equal(job.status,'done',JSON.stringify(job));
  assert.equal(job.received,payload.length);
  const signed = stub.log.filter(line=>line.startsWith('GET '+storage)).map(line=>line.split('?sig=')[1]);
  assert.equal(signed[0],'s1');
  assert.ok(new Set(signed).size>1,signed.join(' '));
});

test('a public download site that refuses says so in every language, never "wrong username or password"',async t=>{
  const { job } = await install(t,{ signing:403 });
  assert.equal(job.status,'error');
  assert.equal(job.reasonCode,'site_blocked');
  const zh = await shown(job.reason,'zh'), en = await shown(job.reason,'en'), ja = await shown(job.reason,'ja');
  assert.equal(zh,'下载站拒绝了这次下载');
  assert.equal(en,'The download site refused the download');
  assert.equal(ja,'ダウンロードサイトに拒否されました');
  // The same status from a NAS that the user signs in to is still a credentials problem.
  assert.equal(await shown('HOSTED_AUTH','zh'),'账号或密码不对');
});

test('a busy public site (429 / 503 SlowDown) is reported as busy, not as a login problem',async t=>{
  for (const status of [429,503]) {
    const { job } = await install(t,{ signing:status });
    assert.equal(job.status,'error');
    assert.equal(await shown(job.reason,'zh'),'下载站暂时繁忙',String(status));
    assert.equal(await shown(job.reason,'en'),'The download site is busy');
    assert.equal(await shown(job.reason,'ja'),'ダウンロードサイトが混み合っています');
  }
});

/* 2026-12-14, live: the storage behind galgame0 answered 503 SlowDown to 17 of 23 requests for a 50 MB file, in runs of up to
   six. The size probe failed the job on its first 503, and the single connection asked for the file 4 MiB at a time, so a
   bigger file met more 503s until the source was dropped. */
test('storage that answers 503 SlowDown in runs is asked again, and one connection fetches the file in one request',async t=>{
  const timing = _timing || {}, waits = timing.busyWaits;
  timing.busyWaits = [1,1,1,1,1,1];
  t.after(() => { timing.busyWaits = waits; });
  const payload = zip({ 'game.exe':require('node:crypto').randomBytes(9*1024*1024),'data.xp3':'story' });
  // the size probe twice, then the downloader's first request three times
  const { stub,job } = await install(t,{ payload,busy:new Set([1,2,4,5,6]) });
  assert.equal(job.status,'done',JSON.stringify(job));
  assert.equal(job.received,payload.length);
  const asked = stub.log.filter(line=>line.startsWith('GET '+storage)).length;
  // size probe 3, the downloader's probe 4, the file 1: not one request per 4 MiB
  assert.ok(asked<=8,asked+' storage requests:\n'+stub.log.join('\n'));
});

test('the signing route may only redirect to the configured storage host with a signature for the same file',async t=>{
  for (const location of [
    'https://cdn.galgame.download/blobs/80/sample?e=123&k=a&f=other.zip',
    'https://cdn.galgame.download/blobs/80/sample?e=123&f='+encodeURIComponent(name),'https://evil.example/'+encodeURIComponent(name)+'?X-Amz-Signature=a',
    'https://'+storage+'/'+encodeURIComponent(name),
    'https://'+storage+'/other.rar?X-Amz-Signature=a',
    'http://'+storage+'/'+encodeURIComponent(name)+'?X-Amz-Signature=a']) {
    const source = await provider({ protocol:'site-index',address },null,{
      request:async()=>{ throw Error('no page fetch'); },
      stream:async()=>reply(302,{ location })
    });
    await assert.rejects(source.file({ path:'/'+name,name,size:10 }),/HOSTED_FORMAT/,location);
  }
});

test('真红当前文件入口能取得同名文件并在链接失效后继续传输',async t=>{
  const {payload,job}=await install(t,{current:true,uses:1});
  assert.equal(job.status,'done',job.reason);
  assert.equal(job.received,payload.length);
});
