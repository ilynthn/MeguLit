// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {DatabaseSync} = require('node:sqlite');
const format = require('../services/adapt-component-format.cjs');
const packs = require('../services/adapter-packs.cjs');
const {zip} = require('../services/diagnostics.cjs');
const repo = path.join(__dirname, '..');
const keyId = 'm1';
const usage = `发布适配组件：node tools/adapt-publish.cjs publish <spec.json> [--confirm <确认码>]
测试组转全部：node tools/adapt-publish.cjs promote <engine> <version>
撤回一个版本：node tools/adapt-publish.cjs revoke <engine> <version>
spec.json 示例：
{"engine":"kirikiri","version":"1","minApp":"1.4.27","maxApp":"1.4.29","files":["core/profiles/engines/kirikiri.cjs"]}
指定作品时加上 "work":{"vndb":"v123","title":"作品名"}，省略时适用于整个引擎
原生文件（native/megulit-engine.exe、runtime/megulithook/MeguLitHook32.dll 等）也写进 files，
再加 "nativeFrom":"<装好 main 构建的 MeguLit 副本目录>"，从那里按相同路径取文件；JS 仍取 GitHub main。
带原生文件的包 minApp 不能低于 ${format.nativeMinApp}，默认只发给设置里加入了「抢先收适配更新」的测试组（"channel":"all" 直接发全部）。
第一次运行只列出每个文件的大小、sha256 和来源并给出确认码，核对无误后带 --confirm <确认码> 再运行才签名上传。
同一引擎的版本号唯一。维护者完成实机验证后运行，本机 m1 签名，通过 Wrangler 已登录的账户发布`;

function build(spec, {readSource, privateKey, origin = () => ''}) {
  const {engine, version, minApp, maxApp, work, files} = spec;
  if (!format.validId(engine) || !format.releaseNumber(version) || version.length > 64 ||
      !Array.isArray(files) || !files.length || files.length > 256 || new Set(files).size !== files.length) throw Error('SPEC');
  format.checkTarget(spec);
  const native = files.some(format.nativePath), channel = spec.channel ?? (native ? 'test' : 'all');
  if (!['test', 'all'].includes(channel)) throw Error('SPEC');
  // Installations before nativeMinApp ignore channels and cannot load native files.
  if ((native || channel === 'test') && format.compareApp(minApp, format.nativeMinApp) < 0) throw Error('MIN_APP');
  const target = {engine, version, minApp, maxApp, ...(work ? {work:{vndb:work.vndb, title:work.title}} : {})};
  const manifest = {schema:'megulit.adapt-component', ...target,
    requires:['engine-js','signed-catalog',...(native ? ['native-components'] : [])], files:[]};
  const members = [], listing = [];
  let size = 0;
  for (const rel of [...files].sort()) {
    if (!format.jsPath(engine, rel) && !format.nativePath(rel)) throw Error('PATH');
    const data = readSource(rel);
    if ((size += data.length) > format.maxArchive) throw Error('SIZE');
    manifest.files.push({path:rel, size:data.length, sha256:format.hash(data)});
    members.push({name:'files/' + rel, data});
    listing.push({path:rel, size:data.length, sha256:format.hash(data), origin:origin(rel)});
  }
  if (files.some(rel => rel.startsWith('runtime/megulithook/'))) {
    const host = readSource(format.hostPath);
    manifest.host = {sha256:format.hash(host)};
    listing.push({path:format.hostPath + '（只核对，不打包）', size:host.length, sha256:manifest.host.sha256, origin:origin(format.hostPath)});
  }
  members.push({name:'manifest.json', data:JSON.stringify(manifest)},
    {name:'manifest.sig', data:JSON.stringify(packs.sign(manifest, privateKey, keyId).signature)});
  if (size + Buffer.byteLength(members.at(-2).data) + Buffer.byteLength(members.at(-1).data) > format.maxArchive) throw Error('SIZE');
  // Stable order and DOS date: retrying an identical release must give it the same object key.
  const archive = zip(members, new Date(2000, 0, 1));
  return {entry:{...target, ...(channel === 'test' ? {channel} : {}), size:archive.length, sha256:format.hash(archive)},
    archive, native, listing};
}

// A native release is signed only after the maintainer saw every file's hash and origin and passed back its code.
function publish(command, spec, {storage, readSource, privateKey, keys = format.keys, origin, confirm, show = () => {}}) {
  const old = storage.getCatalog();
  if (old !== null) format.checkCatalog(old, keys);
  const entries = old ? [...old.entries] : [];
  const index = entries.findIndex(e => e.engine === spec.engine && !packs.semverCompare(e.version, spec.version));
  let release;
  if (command === 'publish') {
    release = build(spec, {readSource, privateKey, origin});
    if (index >= 0) {
      if (packs.canonical({...entries[index], channel:undefined}) !== packs.canonical({...release.entry, channel:undefined}))
        throw Error('VERSION_CONFLICT');
      return {revision:old.revision, changed:false};
    }
    if (release.native && confirm !== release.entry.sha256) {
      show([...release.listing.map(f => [f.path, f.size, f.sha256, f.origin].join('  ')),
        '确认码：' + release.entry.sha256].join('\n'));
      throw Error('CONFIRM_REQUIRED');
    }
    entries.push(release.entry);
  } else if (command === 'promote') {
    if (index < 0 || entries[index].version !== spec.version || entries[index].revoked) throw Error('UNKNOWN_RELEASE');
    if (!entries[index].channel) return {revision:old.revision, changed:false};
    const {channel, ...everyone} = entries[index];
    entries[index] = everyone;
  } else if (command === 'revoke') {
    if (index < 0 || entries[index].version !== spec.version) throw Error('UNKNOWN_RELEASE');
    if (entries[index].revoked) return {revision:old.revision, changed:false};
    entries[index] = {...entries[index], revoked:true};
  } else throw Error('USAGE');
  const revision = (old?.revision || 0) + 1;
  const catalog = packs.sign({schema:'megulit.adapt-component-feed', format:1, revision, entries}, privateKey, keyId);
  format.checkCatalog(catalog, keys); // Includes checking the private key against the shipped active m1 public key.
  const bytes = Buffer.from(JSON.stringify(catalog));
  if (bytes.length > format.maxCatalog) throw Error('SIZE');
  if (release) storage.put(format.objectKey(release.entry), release.archive);
  storage.put(format.catalogName, bytes);
  return {revision, changed:true};
}

function r2(temp) {
  const bucket = 'megulit-downloads/';
  const file = path.join(temp, 'object');
  const version = require('../relay/package-lock.json').packages['node_modules/wrangler'].version;
  const cli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npx-cli.js');
  function run(args) {
    const windows = process.platform === 'win32';
    return spawnSync(windows ? process.execPath : 'npx', [...(windows ? [cli] : []), '--yes', 'wrangler@' + version,
      'r2', 'object', ...args, '--file', file, '--remote', '--config',path.join(repo,'site','mirror','wrangler.toml')], {
      cwd:path.join(repo,'relay'), encoding:'utf8', windowsHide:true, stdio:['ignore','pipe','pipe']
    });
  }
  return {
    getCatalog() {
      const result = run(['get', bucket + format.catalogName]);
      if (result.status === 0) return JSON.parse(fs.readFileSync(file, 'utf8'));
      if (result.status === 1 && /The specified key does not exist\./.test(result.stderr + result.stdout)) return null;
      throw Error('R2_GET_FAILED');
    },
    put(key, bytes) {
      fs.writeFileSync(file, bytes);
      const catalog = key === format.catalogName;
      const result = run(['put', bucket + key, '--content-type', catalog ? 'application/json' : 'application/zip',
        '--cache-control', catalog ? 'no-store' : 'public, max-age=31536000, immutable']);
      if (result.status !== 0) throw Error('R2_PUT_FAILED');
    }
  };
}
// Built native files are not in git. They come from a MeguLit copy that runs the main build being published.
function nativeFile(from, rel) {
  if (typeof from !== 'string' || !from) throw Error('NATIVE_FROM');
  const file = path.join(from, rel);
  if (!fs.statSync(file, {throwIfNoEntry:false})?.isFile()) throw Error('NATIVE_MISSING');
  return fs.readFileSync(file);
}
function git(args) {
  const r = spawnSync('git', args, {cwd:repo, maxBuffer:format.maxArchive, windowsHide:true, stdio:['ignore','pipe','pipe']});
  if (r.status !== 0) throw Error('GIT_SOURCE_FAILED');
  return r.stdout;
}
function main(args) {
  if (args.length === 1 && args[0] === '--help') { console.log(usage); return; }
  let confirm;
  const at = args.indexOf('--confirm');
  if (at >= 0) [, confirm] = args.splice(at, 2);
  const [command, input, version] = args;
  let spec, readSource, origin;
  if (command === 'publish' && args.length === 2) {
    spec = JSON.parse(fs.readFileSync(input,'utf8'));
    const ref = 'refs/megulit/component-publish-main';
    git(['fetch','--no-tags','https://github.com/ilynthn/MeguLit.git','refs/heads/main:' + ref]);
    const commit = git(['rev-parse',ref + '^{commit}']).toString().trim();
    const built = rel => format.nativePath(rel) || rel === format.hostPath;
    readSource = rel => built(rel) ? nativeFile(spec.nativeFrom, rel) : git(['cat-file','blob',commit + ':' + rel]);
    origin = rel => built(rel) ? path.resolve(spec.nativeFrom, rel) : 'main ' + commit;
  } else if ((command === 'revoke' || command === 'promote') && args.length === 3) {
    spec = {engine:input, version};
  } else throw Error('USAGE');
  const signing = path.join(os.homedir(), '.megulit-keys');
  const privateKey = require('node:crypto').createPrivateKey(fs.readFileSync(path.join(signing, 'megulit-component-m1.pem')));
  // All worktrees on the one signing PC serialize read/modify/write against the authoritative R2 object.
  const lock = new DatabaseSync(path.join(signing, 'component-publish.lock'));
  try {
    lock.exec('BEGIN IMMEDIATE');
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'adapt-publish-'));
    try { console.log(JSON.stringify(publish(command, spec, {storage:r2(temp), privateKey, readSource, origin, confirm, show:console.log}))); }
    finally { fs.rmSync(temp, {recursive:true, force:true}); }
  } finally { lock.close(); }
}
if (require.main === module) {
  try { main(process.argv.slice(2)); } catch (error) {
    console.error(/^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : 'PUBLISH_FAILED');
    process.exitCode = 1;
  }
}
module.exports = {publish, build};
