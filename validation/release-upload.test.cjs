// SPDX-License-Identifier: GPL-3.0-or-later
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { listen, temp, fixtureFile, receivedAsset, githubView } = require('./helpers/release-upload.cjs');

const root = path.join(__dirname, '..');
const digest = bytes => 'sha256:' + createHash('sha256').update(bytes).digest('hex');

test('the HTTP transport uses the proxy selected for its destination', async t => {
  const { releaseHttp } = await import('../tools/release-http.mjs');
  let observed;
  const proxy = await listen(t, (req, res) => { observed = req.url; res.end('through proxy'); });
  const target = 'http://release.invalid/metadata';
  const response = await releaseHttp({ 'release.invalid': proxy })(target, { signal: AbortSignal.timeout(3000) });
  assert.equal(await response.text(), 'through proxy');
  assert.equal(observed, target);
});

test('a draft absent from the tag endpoint selects just its own ID before upload in Windows PowerShell', {
  skip: process.platform !== 'win32',
}, async t => {
  const dir = temp(t);
  const drafts = [{ id: 10, tag_name: 'v2.0.1' }, { id: 8, tag_name: 'v2.0.0' }, { id: 7, tag_name: 'v1.9.0' }];
  const origin = await listen(t, (req, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.url.startsWith('/releases/tags/')) return res.writeHead(404).end('{}');
    res.end(JSON.stringify(drafts));
  });
  fs.copyFileSync(path.join(root, 'tools/publish-signed-release.ps1'), path.join(dir, 'publish.ps1'));
  fs.writeFileSync(path.join(dir, 'lookup.ps1'), [
    "$ErrorActionPreference='Stop'", '. ./publish.ps1',
    'function Api($method,$route) { Invoke-RestMethod -UseBasicParsing -TimeoutSec 5 -Uri ($env:FIXTURE_ORIGIN + $route) }',
    '(Find-ReleaseByTag v2.0.0).id', 'if (Find-ReleaseByTag v3.0.0) { throw "Found a nonexistent draft" }',
  ].join('\n'));
  const env = { ...process.env, TEMP: dir, MEGULIT_ROOT: dir, MEGULIT_WORK: dir, FIXTURE_ORIGIN: origin };
  delete env.PSModulePath;
  const { stdout } = await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy',
    'Bypass', '-File', 'lookup.ps1'], { cwd: dir, env, windowsHide: true, timeout: 12000 });
  assert.deepEqual(stdout.trim().split(/\r?\n/), ['8'], 'only the requested draft may receive the assets');
});

for (const orphan of [false, true]) test(orphan
  ? 'resume an apparently empty draft whose starter would reject the first POST with 422'
  : 'draft publication retries a 502, removes only the starter, and uploads both files concurrently', {
  skip: process.platform !== 'win32',
}, async t => {
  const dir = temp(t);
  const release = { id: 7, draft: true, assets: orphan ? [{ id: 9, name: 'setup.exe', state: 'starter', digest: null }] : [] };
  const deleted = [], attempts = new Map(), labels = new Set();
  let active = 0, peak = 0;
  const url = await listen(t, async (req, res) => {
    const route = new URL(req.url, 'http://localhost');
    const send = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
    const name = route.searchParams.get('name');
    if (req.method === 'POST' && name) {
      labels.add(route.searchParams.get('label'));
      attempts.set(name, (attempts.get(name) || 0) + 1);
      active++;
      peak = Math.max(peak, active);
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      // Hold the first response until both uploads have reached the server (bounded for serial clients).
      const deadline = Date.now() + 1500;
      while (peak < 2 && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20));
      active--;
      if (release.assets.some(a => a.name === name)) return send(422, {});
      if (name === 'setup.exe' && attempts.get(name) === 1) {
        release.assets.push({ name, id: 11, state: 'starter' });
        return send(502, {});
      }
      const bytes = Buffer.concat(chunks);
      const asset = { name, id: name === 'setup.exe' ? 12 : 13, size: bytes.length, state: 'uploaded', digest: digest(bytes) };
      release.assets.push(asset);
      return send(201, asset);
    }
    if (req.method === 'DELETE' && /\/assets\/(9|11)$/.test(route.pathname)) {
      const id = Number(route.pathname.split('/').pop());
      release.assets = release.assets.filter(a => a.id !== id);
      deleted.push(id);
      return send(204);
    }
    if (req.method === 'GET' && route.pathname.includes('/releases/7')) return send(200, githubView(req, release));
    if (route.pathname.endsWith('/releases/7')) {
      if (req.method === 'PATCH') release.draft = false;
      return send(200, release);
    }
    send(404, {});
  });
  // Redirect just the network origins in a private copy of the real release entry point, including on the PR base.
  for (const name of ['tools/release-assets.ps1', 'tools/release-upload.mjs', 'tools/release-r2.mjs', 'tools/release-http.mjs',
    'site/mirror/src/release-transfer.mjs']) {
    if (!fs.existsSync(path.join(root, name))) continue;
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), fs.readFileSync(path.join(root, name), 'utf8')
      .replaceAll('https://uploads.github.com', url).replaceAll('https://api.github.com', url));
  }
  fs.writeFileSync(path.join(dir, 'run.ps1'), `$ErrorActionPreference='Stop'
. ./tools/release-assets.ps1
$Repo='example/release'
$Token=$env:GH_TOKEN
function Api($method,$route,$body) {
  $argsApi = @{Method=$method; Uri=('${url}' + $route); TimeoutSec=5}
  if ($body) { $argsApi.Body=$body | ConvertTo-Json; $argsApi.ContentType='application/json' }
  Invoke-RestMethod @argsApi
}
$files = foreach ($name in 'setup.exe','update.zip') {
  $p = Join-Path $PWD $name
  [IO.File]::WriteAllText($p,$name)
  @{name=$name;path=$p;sha256=(Get-FileHash $p).Hash.ToLowerInvariant();size=(Get-Item $p).Length;label=([string][char]0x5305 + ' / package')}
}
$null = Complete-DraftRelease (Api GET '/releases/7') $files`);
  const env = { ...process.env, TEMP: dir, GH_TOKEN: 'fixture', MEGULIT_ROOT: dir, MEGULIT_WORK: dir,
    MEGULIT_RELEASE_UPLOAD_TOKEN: '', NO_PROXY: '127.0.0.1,localhost' };
  delete env.PSModulePath;
  const { stdout } = await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy',
    'Bypass', '-File', 'run.ps1'], { cwd: dir, env, windowsHide: true, timeout: 20000 });
  assert.equal(release.draft, false);
  assert.equal(peak, 2);
  assert.deepEqual(deleted, orphan ? [9, 11] : [11]);
  assert.deepEqual([...labels], ['包 / package']);
  assert.equal(attempts.get('setup.exe'), 2);
  assert.equal(attempts.get('update.zip'), 1);
  assert.match(stdout, /bytes.*\/s/);
});

// 1.4.33: the release console used code page 65001. Windows PowerShell 5.1 then prefixes whatever it pipes to a native
// command with a UTF-8 BOM, and the uploader stopped with "Unexpected token ... is not valid JSON" before any upload.
test('Windows PowerShell on a UTF-8 console hands Chinese labels and paths to the uploader intact', {
  skip: process.platform !== 'win32',
}, async t => {
  const dir = temp(t);
  const release = { id: 7, draft: true, assets: [] };
  const received = [];
  const url = await listen(t, async (req, res) => {
    const route = new URL(req.url, 'http://localhost');
    const send = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
    if (req.method === 'POST' && route.pathname === '/repos/example/release/releases/7/assets') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      const name = route.searchParams.get('name'), label = route.searchParams.get('label');
      received.push({ name, label, size: bytes.length, digest: digest(bytes) });
      const asset = { id: 20 + received.length, name, label, size: bytes.length, state: 'uploaded', digest: digest(bytes) };
      release.assets.push(asset);
      return send(201, asset);
    }
    if (req.method === 'GET' && route.pathname.startsWith('/repos/example/release/releases/7')) return send(200, githubView(req, release));
    send(404, {});
  });
  for (const name of ['tools/release-assets.ps1', 'tools/release-upload.mjs', 'tools/release-r2.mjs', 'tools/release-http.mjs',
    'site/mirror/src/release-transfer.mjs']) {
    if (!fs.existsSync(path.join(root, name))) continue;
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), fs.readFileSync(path.join(root, name), 'utf8')
      .replaceAll('https://uploads.github.com', url).replaceAll('https://api.github.com', url));
  }
  const assets = path.join(dir, '发版 资源 v2.0.0');
  fs.mkdirSync(assets);
  const expected = [
    ['MeguLit-v2.0.0-win-x64-setup.exe', 'Windows 安装程序 / Windows installer', Buffer.from('installer 安装 bytes')],
    ['MeguLit-v2.0.0-win-x64.zip', '应用内自动更新用，不用下载 / In-app updates only', Buffer.alloc(70000, 0x5a)],
  ].map(([name, label, bytes]) => {
    fs.writeFileSync(path.join(assets, name), bytes);
    return { name, label, size: bytes.length, digest: digest(bytes) };
  });
  // The labels are literals in a UTF-8 (BOM) script, as in tools/publish-signed-release.ps1.
  fs.writeFileSync(path.join(dir, 'run.ps1'), '﻿' + `$ErrorActionPreference='Stop'
[Console]::InputEncoding = [Text.Encoding]::UTF8
. ./tools/release-assets.ps1
$Repo='example/release'
$dir = Join-Path $PWD '发版 资源 v2.0.0'
$labels = @{'MeguLit-v2.0.0-win-x64-setup.exe'='Windows 安装程序 / Windows installer'; 'MeguLit-v2.0.0-win-x64.zip'='应用内自动更新用，不用下载 / In-app updates only'}
$files = foreach ($name in 'MeguLit-v2.0.0-win-x64-setup.exe','MeguLit-v2.0.0-win-x64.zip') {
  $p = Join-Path $dir $name
  @{name=$name;path=$p;sha256=(Get-FileHash -LiteralPath $p).Hash.ToLowerInvariant();size=(Get-Item -LiteralPath $p).Length;label=$labels[$name]}
}
Upload-ReleaseAssets @{id=7; assets=@()} $files
'uploaded'`);
  const env = { ...process.env, TEMP: dir, TMP: dir, GH_TOKEN: 'fixture', MEGULIT_ROOT: dir, MEGULIT_WORK: dir,
    MEGULIT_RELEASE_UPLOAD_TOKEN: '', NO_PROXY: '127.0.0.1,localhost' };
  delete env.PSModulePath;
  const run = await new Promise(resolve => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy',
    'Bypass', '-File', 'run.ps1'], { cwd: dir, env, windowsHide: true, timeout: 20000 },
  (error, stdout, stderr) => resolve({ code: error ? error.code : 0, output: stdout + stderr })));
  assert.equal(run.code, 0, run.output);
  assert.match(run.output, /uploaded\s*$/);
  assert.deepEqual(received.sort((a, b) => a.name.localeCompare(b.name)), expected);
});

test('a connection that never completes TLS exits after two bounded attempts', { timeout: 12000 }, async t => {
  const { uploadReleaseAssets } = await import('../tools/release-upload.mjs');
  const file = fixtureFile(temp(t), 1024);
  const sockets = new Set();
  let handshakes = 0;
  const silent = net.createServer(socket => {
    sockets.add(socket);
    socket.once('data', () => { handshakes++; }); // ClientHello with no answer
    socket.on('error', () => {});
  });
  await new Promise(resolve => silent.listen(0, '127.0.0.1', resolve));
  t.after(() => { for (const s of sockets) s.destroy(); return new Promise(resolve => silent.close(resolve)); });
  const api = await listen(t, (req, res) => res.end(JSON.stringify(githubView(req, { draft: true, assets: [] }))));
  await assert.rejects(uploadReleaseAssets({ repo: 'example/release', releaseId: 1, files: [file] }, {
    api, uploads: 'https://127.0.0.1:' + silent.address().port, token: 'fixture', mirrorToken: '',
    idleMs: 500, reportMs: 50, log() {},
  }), /attempt 2\/2 no progress.*connecting, 0\/1024 bytes/);
  assert.equal(handshakes, 2);
});

test('a stopped receiver is aborted mid-file; the retry tolerates slow, continuous progress', { timeout: 25000 }, async t => {
  const { uploadReleaseAssets } = await import('../tools/release-upload.mjs');
  const file = fixtureFile(temp(t), 48 * 1024 * 1024);
  let attempts = 0, partialSize = 0;
  const log = [];
  const origin = await listen(t, async (req, res) => {
    if (req.method === 'GET') return res.end(JSON.stringify(githubView(req, { draft: true, assets: [] })));
    if (++attempts === 1) {
      req.once('data', chunk => { partialSize = chunk.length; req.pause(); });
      return;
    }
    res.end(JSON.stringify(await receivedAsset(req, file, 25)));
  });
  await uploadReleaseAssets({ repo: 'example/release', releaseId: 1, files: [file] }, {
    api: origin, uploads: origin, token: 'fixture', mirrorToken: '', idleMs: 1300, reportMs: 100, log: line => log.push(line),
  });
  assert.equal(attempts, 2);
  assert.ok(partialSize > 0 && partialSize < file.size);
  assert.match(log.join('\n'), /no progress.*sending/);
  assert.ok(log.filter(line => line.includes('attempt 2/2 GitHub sending')).length > 2);
  assert.match(log.at(-1), /GitHub verified/);
});

test('a lost response reuses a verified upload; repeated silent responses stop after two attempts', { timeout: 15000 }, async t => {
  const { uploadReleaseAssets } = await import('../tools/release-upload.mjs');
  const file = fixtureFile(temp(t), 50000);
  let attempts = 0, assets = [], keepAsset = true;
  const origin = await listen(t, async (req, res) => {
    if (req.method === 'GET') return res.end(JSON.stringify(githubView(req, { draft: true, assets })));
    attempts++;
    const asset = await receivedAsset(req, file);
    if (keepAsset) assets = [asset];
    // Keep the connection open without response headers.
  });
  const run = () => uploadReleaseAssets({ repo: 'example/release', releaseId: 1, files: [file] }, {
    api: origin, uploads: origin, token: 'fixture', mirrorToken: '', idleMs: 400, reportMs: 50, log() {},
  });
  await run();
  assert.equal(attempts, 1);
  attempts = 0;
  assets = [];
  keepAsset = false;
  await assert.rejects(run(), /attempt 2\/2 no progress.*waiting for response, 50000\/50000 bytes/);
  assert.equal(attempts, 2);
});

test('a permanent HTTP error and a conflicting completed asset are reported without replacement', async t => {
  const { uploadReleaseAssets } = await import('../tools/release-upload.mjs');
  const file = fixtureFile(temp(t), 1000);
  let assets = [];
  const writes = [];
  const origin = await listen(t, (req, res) => {
    if (req.method === 'GET') return res.end(JSON.stringify(githubView(req, { draft: true, assets })));
    writes.push(req.method);
    res.writeHead(403).end();
  });
  const run = () => uploadReleaseAssets({ repo: 'example/release', releaseId: 1, files: [file] }, {
    api: origin, uploads: origin, token: 'fixture', mirrorToken: '', log() {},
  });
  await assert.rejects(run(), /attempt 1\/2 HTTP 403/);
  assets = [{ name: file.name, state: 'uploaded', size: 1 }];
  await assert.rejects(run(), /digest or size differs/);
  assert.deepEqual(writes, ['POST']);
});

test('persistent GitHub 503 responses leave no starter and never retry a third time', async t => {
  const { uploadReleaseAssets } = await import('../tools/release-upload.mjs');
  const file = fixtureFile(temp(t), 512);
  const other = { id: 7, name: 'another.zip', state: 'starter' };
  let assets = [other], posts = 0, deletes = 0;
  const origin = await listen(t, async (req, res) => {
    if (req.method === 'GET') return res.end(JSON.stringify(githubView(req, { assets, draft: true })));
    if (req.method === 'DELETE' && req.url.endsWith('/assets/' + (10 + posts))) {
      deletes++;
      assets = [other];
      return res.writeHead(204).end();
    }
    await receivedAsset(req, file);
    assets.push({ id: 10 + ++posts, name: file.name, state: 'starter' });
    res.writeHead(503).end();
  });
  await assert.rejects(uploadReleaseAssets({ repo: 'example/release', releaseId: 1, files: [file] }, {
    api: origin, uploads: origin, token: 'fixture', mirrorToken: '', log() {},
  }), /attempt 2\/2 HTTP 503/);
  assert.deepEqual([posts, deletes], [2, 2]);
  assert.deepEqual(assets, [other]);
});

test('a previous starter hidden from the release detail is removed before the first POST, even on page two', async t => {
  const { uploadReleaseAssets } = await import('../tools/release-upload.mjs');
  const file = fixtureFile(temp(t), 800);
  const assets = Array.from({ length: 100 }, (_, i) => ({ name: 'other-' + i, state: 'uploaded' }));
  assets.push({ name: file.name, id: 101, size: file.size, digest: null, state: 'starter' });
  const writes = [];
  const origin = await listen(t, async (req, res) => {
    if (req.method === 'GET') return res.end(JSON.stringify(githubView(req, { draft: true, assets })));
    if (req.method === 'DELETE' && req.url.endsWith('/assets/101')) {
      writes.push('delete starter');
      assets.pop();
      return res.writeHead(204).end();
    }
    writes.push('post');
    if (assets.some(a => a.name === file.name)) return res.writeHead(422).end();
    res.writeHead(201).end(JSON.stringify(await receivedAsset(req, file)));
  });
  await uploadReleaseAssets({ repo: 'example/release', releaseId: 1, files: [file] }, {
    api: origin, uploads: origin, token: 'fixture', mirrorToken: '', log() {},
  });
  assert.deepEqual(writes, ['delete starter', 'post']);
});
