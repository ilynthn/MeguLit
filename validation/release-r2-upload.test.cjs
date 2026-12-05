// SPDX-License-Identifier: GPL-3.0-or-later
const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const fs = require('node:fs');
const path = require('node:path');
const { listen, temp, fixtureFile, receivedAsset, githubView } = require('./helpers/release-upload.cjs');

test('R2 remembers confirmed parts after exit and replays the completed object when GitHub returns 502', { timeout: 20000 }, async t => {
  const { uploadReleaseAssets } = await import('../tools/release-upload.mjs');
  const { releaseStaging } = await import('../site/mirror/src/release-staging.mjs');
  const { PART_SIZE } = await import('../site/mirror/src/release-transfer.mjs');
  const dir = temp(t), checkpointRoot = path.join(dir, 'checkpoints');
  const file = fixtureFile(dir, PART_SIZE * 2 + 17);
  const release = { id: 7, draft: true, tag_name: 'v2.0.0', assets: [] };
  let dropPart = true, object, creates = 0, forwards = 0;
  const put = [], parts = new Map(), auth = [];
  const bucket = {
    async head() { return object && { size: object.length }; },
    async get() { return object && { size: object.length, body: new Blob([object]).stream() }; },
    async delete() { object = null; },
    async createMultipartUpload() { return { uploadId: 'multipart-' + ++creates }; },
    resumeMultipartUpload(_key, id) {
      assert.equal(id, 'multipart-1');
      return {
        async uploadPart(n, stream) {
          const chunk = Buffer.from(await new Response(stream).arrayBuffer());
          put.push(n);
          if (dropPart && n === 2) throw new Error('interrupted');
          parts.set(n, chunk);
          return { partNumber: n, etag: 'etag-' + n };
        },
        async complete(list) {
          assert.deepEqual(list, [1, 2, 3].map(n => ({ partNumber: n, etag: 'etag-' + n })));
          object = Buffer.concat(list.map(p => parts.get(p.partNumber)));
          return { size: object.length };
        },
      };
    },
  };
  const github = await listen(t, async (req, res) => {
    if (req.method === 'GET') return res.end(JSON.stringify(githubView(req, release)));
    if (req.method === 'DELETE' && req.url.endsWith('/assets/11')) {
      release.assets = [];
      return res.writeHead(204).end();
    }
    const asset = await receivedAsset(req, file);
    if (++forwards === 1) {
      release.assets = [{ id: 11, name: file.name, state: 'starter' }];
      return res.writeHead(502).end();
    }
    if (release.assets.length) return res.writeHead(422).end();
    release.assets = [asset];
    res.writeHead(201).end(JSON.stringify(asset));
  });
  // Exercise the actual Worker over loopback HTTP with separate local, staging and upstream credentials.
  const fetchGitHub = (url, init) => {
    auth.push(init.headers.authorization);
    return fetch(github + new URL(url).pathname + new URL(url).search, init);
  };
  const mirror = await listen(t, async (req, res) => {
    const request = new Request('http://mirror.test' + req.url, {
      method: req.method, headers: req.headers, body: Readable.toWeb(req), duplex: 'half',
    });
    const response = await releaseStaging(request, {
      BUCKET: bucket, RELEASE_UPLOAD_TOKEN: 'stage-only', RELEASE_GITHUB_TOKEN: 'mirror-github',
    }, { waitUntil() {} }, fetchGitHub);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(res);
    else res.end();
  });
  const logs = [];
  const run = () => uploadReleaseAssets({ repo: 'example/release', releaseId: 7, files: [file] }, {
    api: github, uploads: github, mirror, checkpointRoot, token: 'local-github', mirrorToken: 'stage-only', log: line => logs.push(line),
  });
  await assert.rejects(run(), /attempt 2\/2 HTTP 502/);
  assert.deepEqual(put, [1, 2, 2]);
  assert.equal(forwards, 0);
  const [checkpoint] = fs.readdirSync(checkpointRoot);
  const saved = JSON.parse(fs.readFileSync(path.join(checkpointRoot, checkpoint)));
  assert.deepEqual(saved.parts, [{ partNumber: 1, etag: 'etag-1' }]);
  dropPart = false;
  await run();
  assert.deepEqual(put, [1, 2, 2, 2, 3]);
  assert.equal(creates, 1);
  assert.equal(forwards, 2);
  assert.equal(release.assets[0].digest, 'sha256:' + file.sha256);
  assert.equal(object, null);
  assert.deepEqual(fs.readdirSync(checkpointRoot), []);
  assert.deepEqual([...new Set(auth)], ['Bearer mirror-github']);
  assert.match(logs.join('\n'), /R2 already has .* bytes/);
  assert.match(logs.join('\n'), /R2 to GitHub waiting for response .* bytes, .* B\/s/);
});

test('private staging does not expose a draft or write to a public final name or a different tag', async () => {
  const worker = (await import('../site/mirror/src/index.mjs')).default;
  const { releaseStaging } = await import('../site/mirror/src/release-staging.mjs');
  const name = 'MeguLit-v2.0.0-win-x64.zip';
  const url = 'https://mirror.test/release-staging/' + 'a'.repeat(64) + '/' + name;
  const env = { RELEASE_UPLOAD_TOKEN: 'stage-only', RELEASE_GITHUB_TOKEN: 'mirror-github' };
  assert.equal((await worker.fetch(new Request(url), env, {})).status, 403);
  const headers = { authorization: 'Bearer stage-only', 'x-release-size': '42' };
  assert.equal((await worker.fetch(new Request(url, { headers }), env, {})).status, 405);
  for (const release of [{ draft: false, tag_name: 'v2.0.0' }, { draft: true, tag_name: 'v2.0.1' }]) {
    const request = new Request(url + '?action=forward', { method: 'POST', headers, body: JSON.stringify({ releaseId: 7, name, label: 'update' }) });
    const result = await releaseStaging(request, env, {}, async (target, init) => {
      assert.equal(target, 'https://api.github.com/repos/ilynthn/MeguLit/releases/7');
      assert.equal(init.method, undefined);
      return Response.json(release);
    });
    assert.equal(result.status, 409);
  }
});
