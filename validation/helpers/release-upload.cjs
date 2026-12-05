// SPDX-License-Identifier: GPL-3.0-or-later
const http = require('node:http');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

async function listen(t, handler) {
  const server = http.createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch(() => res.destroy());
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  return 'http://127.0.0.1:' + server.address().port;
}

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-upload-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// A deterministic on-disk file larger than the socket buffers, without keeping a copy in memory.
function fixtureFile(dir, size) {
  const name = 'MeguLit-v2.0.0-win-x64.zip', output = path.join(dir, name);
  const hash = createHash('sha256');
  const fd = fs.openSync(output, 'w');
  try {
    const block = Buffer.alloc(64 * 1024);
    for (let i = 0; i < size; i += block.length) {
      block.writeUInt32LE(i, 0);
      const chunk = block.subarray(0, Math.min(block.length, size - i));
      fs.writeSync(fd, chunk);
      hash.update(chunk);
    }
  } finally { fs.closeSync(fd); }
  return { name, label: 'update', size, path: output, sha256: hash.digest('hex') };
}

async function receivedAsset(req, file, delay = 0) {
  const hash = createHash('sha256');
  let size = 0, nextPause = 512 * 1024;
  for await (const block of req) {
    size += block.length;
    hash.update(block);
    if (delay && size >= nextPause) {
      await new Promise(resolve => setTimeout(resolve, delay));
      nextPause += 512 * 1024;
    }
  }
  return { name: file.name, state: 'uploaded', size, digest: 'sha256:' + hash.digest('hex') };
}

function githubView(req, release) {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.endsWith('/assets')) {
    const page = Number(url.searchParams.get('page') || 1);
    return release.assets.slice((page - 1) * 100, page * 100);
  }
  return { ...release, assets: release.assets.filter(asset => asset.state === 'uploaded') };
}

module.exports = { listen, temp, fixtureFile, receivedAsset, githubView };
