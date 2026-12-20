// SPDX-License-Identifier: GPL-3.0-or-later
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');

const repo = path.resolve(__dirname, '..');
const zip = { name: 'MeguLit-v1.2.3-win-x64.zip', size: 1024, digest: 'sha256:' + 'a'.repeat(64) };
const release = { tag_name: 'v1.2.3', published_at: '2025-02-01T00:00:00Z', assets: [zip], draft: false, prerelease: false };

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'site-build-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const site = path.join(root, 'site');
  const data = path.join(site, 'public/data');
  const adapters = path.join(root, 'services/original-engines');
  fs.mkdirSync(data, { recursive: true });
  fs.mkdirSync(adapters, { recursive: true });
  for (const file of ['wrangler.toml', 'tools/gen-data.mjs', 'mirror/src/release.mjs']) {
    fs.cpSync(path.join(repo, 'site', file), path.join(site, file));
  }
  for (const name of fs.readdirSync(path.join(repo, 'services/original-engines'))) {
    if (name.endsWith('.cjs')) fs.writeFileSync(path.join(adapters, name), '');
  }
  fs.copyFileSync(path.join(repo, 'services/original-engines/scenes.cjs'), path.join(adapters, 'scenes.cjs'));
  fs.writeFileSync(path.join(adapters, 'registry.cjs'), "exports.ENGINES = Array(20).fill({ name: 'test' })");
  const mock = path.join(root, 'stub.mjs');
  fs.writeFileSync(mock, [
    'const pages = JSON.parse(process.env.TEST_PAGES);',
    'globalThis.fetch = async url => {',
    '  const page = Number(new URL(url).searchParams.get("page") || 1);',
    '  const { body, status = 200 } = pages[page - 1];',
    '  const headers = page < pages.length ? { link: "<https://api.github.com/?page=2>; rel=\\"next\\"" } : {};',
    '  return Response.json(body, { status, headers });',
    '};',
  ].join('\n'));
  function run(pages, command = 'node site/tools/gen-data.mjs', cwd = root) {
    const env = { ...process.env, GITHUB_TOKEN: '', TEST_PAGES: JSON.stringify(pages),
      NODE_OPTIONS: '--import=' + pathToFileURL(mock).href };
    return spawnSync(command, { cwd, env, shell: true, windowsHide: true, encoding: 'utf8', timeout: 15000 });
  }
  return { root, site, data, run, read: name => JSON.parse(fs.readFileSync(path.join(data, name), 'utf8')) };
}

test('官网部署从根目录和站点目录启动都更新备用清单与更新记录', t => {
  const { root, site, read, run } = fixture(t);
  const config = fs.readFileSync(path.join(site, 'wrangler.toml'), 'utf8');
  const command = config.split('[build]')[1]?.match(/^command\s*=\s*'''(.+)'''/m)?.[1];
  assert.ok(command, '部署前必须自动生成备用清单');
  const old = { ...release, tag_name: 'v1.2.2', published_at: '2025-01-01T00:00:00Z',
    assets: [{ ...zip, name: 'MeguLit-v1.2.2-win-x64.zip' }] };
  for (const cwd of [root, site]) {
    const candidates = [{ ...release, draft: true }, { ...release, prerelease: true }, { ...release, assets: [] }, old];
    const pages = [{ body: candidates }];
    if (cwd === site) pages.push({ body: [release] });
    const result = run(pages, command, cwd);
    assert.equal(result.status, 0, result.stderr);
    const tags = cwd === site ? [release.tag_name, old.tag_name] : [old.tag_name];
    assert.equal(read('latest.json').tag, tags[0]);
    assert.deepEqual(read('releases.json').map(r => r.tag), tags);
    assert.equal(read('engines.json').detected.length, 20);
  }
});

test('读取发布数据失败或最新文件无效时构建失败并保留已有数据', t => {
  const { data, run } = fixture(t);
  const files = ['latest.json', 'releases.json', 'engines.json'];
  for (const file of files) fs.writeFileSync(path.join(data, file), 'previous');
  for (const pages of [
    [{ body: [release], status: 503 }], [{ body: [release] }, { body: {}, status: 403 }],
    [{ body: [] }], [{ body: {} }], [{ body: [{ ...release, prerelease: true }] }],
    [{ body: [{ ...release, assets: [{ ...zip, digest: null }] }] }],
    [{ body: [{ ...release, published_at: null }] }],
    [{ body: [{ ...release, assets: [zip, { name: 'next-MeguLit-setup.exe' }] }] }],
    [{ body: [{ ...release, assets: [{ ...zip, size: 0 }] }] }],
  ]) {
    const result = run(pages);
    assert.ok(result.status > 0, result.stdout + result.stderr);
    for (const file of files) assert.equal(fs.readFileSync(path.join(data, file), 'utf8'), 'previous');
  }
  assert.equal(run([], 'node site/tools/gen-data.mjs --offline').status, 0);
  for (const file of files.slice(0, 2)) assert.equal(fs.readFileSync(path.join(data, file), 'utf8'), 'previous');
});

test('更新记录无法替换时恢复旧清单', t => {
  const { data, run } = fixture(t);
  fs.mkdirSync(path.join(data, 'releases.json'));
  fs.writeFileSync(path.join(data, 'latest.json'), 'previous');
  assert.ok(run([{ body: [release] }]).status > 0);
  assert.equal(fs.readFileSync(path.join(data, 'latest.json'), 'utf8'), 'previous');
  assert.equal(fs.existsSync(path.join(data, 'engines.json')), false);
});
