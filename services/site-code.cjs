// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 本机签名组件：用户数据目录下 data/site-code/<组件>/ 里的读取代码。应用不附带、不下载、不改写这些文件；没有组件时，
   作品来源只有内置商店和数据清单（site-packs.cjs），按入口写的读取代码一概没有。

   本模块是组件的唯一读取方：校验、编译、启用都在这里，其他模块用 reader(kind, id) / partner() / noise() 拿结果，
   不各自去读组件目录。

   一个组件是一个文件夹：
     manifest.json  { schema:'megulit.site-code', format:1, api:<宿主接口版本>, name, version, main:'index.cjs',
                      files:{ '<相对路径>': { size, sha256 } }, signature:{ alg:'ed25519', keyId, value } }
     其余文件       manifest.files 里列出的每一个，不多不少
   签名沿用适配组件的格式（adapter-packs.cjs 的 canonical / verifySignature），密钥是另一把：只认 services/site-code-keys.json
   里的，签适配组件的密钥签不了读取组件，这里的密钥也签不了适配组件，一把出事不连累另一类。
   对去掉 signature 的 manifest 的规范 JSON 签名，manifest 又写着每个文件的大小和 SHA-256，所以签名覆盖包内每个字节。

   整包拒收（原因写进 stderr 和 current.packProblems，应用照常只用内置商店）：
     OUTSIDE        文件夹或文件实际位置不在 data/site-code 里（链接、联接点）
     JSON / FORMAT  manifest 读不出或字段不对
     UNSIGNED / UNKNOWN_KEY / REVOKED_KEY / BAD_SIGNATURE
     API_VERSION    组件要的宿主接口版本这个应用没有
     BAD_PATH       文件名不是包内的相对路径（..、盘符、反斜杠、绝对路径）
     MISSING_FILE / UNLISTED_FILE / FILE_CHANGED   文件缺了、多了、大小或哈希不符
     ENTRY          入口不按约定导出、启用时出错，或交回的读取器不合格式
     SUPERSEDED     同名组件里比启用的那个版本低的（旧版放在前面也盖不住新版）。同名的从最高版本试起，
                    启用出错的记它自己的原因，再试低一版，所以新版坏了旧版照用
     LIMIT          校验通过的组件超过 16 个，多出来的不用
     FOLDERS        data/site-code 下的文件夹超过 256 个，只看按名字排在前面的 256 个（记在文件夹本身名下，file 是 'site-code'）
   另有不拒收的提示 DUPLICATE：这个组件的某个读取器，排在前面的组件已经提供了，用前面那个。
   校验用的是读进内存的那份字节，编译的也是同一份：校验之后再改磁盘上的文件不影响这次运行。
   所有组件先全部校验完，才开始运行其中任何一个的代码。

   签名是唯一的防线。签过名的组件和应用自己的代码在同一个进程、同一个环境里运行，权限相同，没有沙箱：
   组件的 require 只给包内文件和下面几个 Node 内置模块，要用的能力（联网、后台浏览器、文字处理、打包）从宿主接口拿
   （site-code-host.cjs，按版本号固定），这是给组件作者的约定和稳定接口，不是隔离。格式不合被拒收的组件，
   它的入口代码也已经运行过。所以密钥只签维护者自己审过的代码。

   入口导出 { api, activate(host) }，activate 交回（键是数据清单 data/site-packs/*.json 里条目的 id）：
     books:   { <id>: { browse?, bytes?, images?, link?, print?, sniffImages?, serial?, workId?, traditional?, volumes? } }
              小说漫画来源（novel/source/preset-catalog.cjs 等按这些名字调用）
     indexes: { <id>: { open, base?, fields?:{ needs:[字段], unused:[字段] } } }   可浏览的入口（remote-games/site-index.cjs）
     partner: { id, origin, SITE:{ routes }, create, bookIdOf, chapterUrl, nextPage, parsePage, imageHost?, verify? }
              网文的配对译文来源（novel/webnovel/index.cjs），只认一个。不带问号的每一项应用都会直接用，缺一项整包拒收
     noise:   [正则源码]             导入译文时去掉的站点套话（novel/translation-import.cjs） */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const packs = require('./adapter-packs.cjs');
const nodeRequire = require;

const SCHEMA = 'megulit.site-code';
const MAX_PACKS = 16, MAX_FOLDERS = 256, MAX_FILES = 256, MAX_MANIFEST = 256 * 1024, MAX_FILE = 4 * 1024 * 1024, MAX_TOTAL = 32 * 1024 * 1024;
const BUILTINS = new Set(['node:buffer', 'node:crypto', 'node:path', 'node:querystring', 'node:timers/promises', 'node:url', 'node:util', 'node:zlib']);
const KINDS = ['books', 'indexes'];
const folder = root => path.join(root, 'data', 'site-code');
const defaultKeys = () => require('./site-code-keys.json').keys;

class Refused extends Error {}
const refuse = reason => { throw new Refused(reason); };
const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
// a pack names its files by relative paths of plain segments: no .., no drive, no backslash, no leading slash
const SEGMENT = /^(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/;
const validPath = rel => typeof rel === 'string' && rel.length <= 240 && rel.split('/').every(s => SEGMENT.test(s));
const inside = (base, target) => target === base || target.startsWith(base + path.sep);
/* a regular file's bytes when it is no longer than max, otherwise null: the size is known before anything is read, and no
   more than max + 1 bytes are ever read */
function readUpTo(file, max) {
  const fd = fs.openSync(file, 'r');
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > max) return null;
    const buffer = Buffer.alloc(max + 1);
    let length = 0, got;
    while (length <= max && (got = fs.readSync(fd, buffer, length, max + 1 - length, null)) > 0) length += got;
    return length > max ? null : buffer.subarray(0, length);
  } finally { fs.closeSync(fd); }
}
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };

function checkManifest(manifest, keys) {
  if (!plain(manifest)) refuse('FORMAT');
  const signature = manifest.signature;
  if (!plain(signature) || signature.alg !== 'ed25519' || typeof signature.keyId !== 'string' || typeof signature.value !== 'string') refuse('UNSIGNED');
  if (keys.some(k => k.id === signature.keyId && k.revoked)) refuse('REVOKED_KEY');
  const verdict = packs.verifySignature(manifest, keys.filter(k => k.alg === 'ed25519' && !k.revoked));
  if (!verdict.ok) refuse(verdict.error);
  if (manifest.schema !== SCHEMA || manifest.format !== 1 || typeof manifest.name !== 'string' || !manifest.name.trim() ||
      manifest.name.length > 100 || typeof manifest.version !== 'string' || !/^\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(manifest.version) ||
      !plain(manifest.files) || !Number.isSafeInteger(manifest.api)) refuse('FORMAT');
  if (!require('./site-code-host.cjs').VERSIONS.includes(manifest.api)) refuse('API_VERSION');
  const names = Object.keys(manifest.files);
  if (!names.length || names.length > MAX_FILES) refuse('FORMAT');
  for (const rel of names) {
    if (!validPath(rel) || rel === 'manifest.json') refuse('BAD_PATH');
    const entry = manifest.files[rel];
    if (!plain(entry) || !Number.isSafeInteger(entry.size) || entry.size < 0 || entry.size > MAX_FILE ||
        typeof entry.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(entry.sha256)) refuse('FORMAT');
  }
  if (!validPath(manifest.main)) refuse('BAD_PATH');
  if (!Object.hasOwn(manifest.files, manifest.main) || !manifest.main.endsWith('.cjs')) refuse('FORMAT');
  if (names.reduce((sum, rel) => sum + manifest.files[rel].size, 0) > MAX_TOTAL) refuse('FORMAT');
}

/* every file on disk under the pack folder, as relative paths; a link or junction anywhere is refused */
function listFiles(dir, base) {
  const out = [];
  const walk = (at, prefix) => {
    for (const entry of fs.readdirSync(at, { withFileTypes: true })) {
      const rel = prefix ? prefix + '/' + entry.name : entry.name;
      if (entry.isSymbolicLink()) refuse('OUTSIDE');
      if (!inside(base, fs.realpathSync(path.join(at, entry.name)))) refuse('OUTSIDE');
      if (entry.isDirectory()) walk(path.join(at, entry.name), rel);
      else if (entry.isFile()) out.push(rel);
      else refuse('UNLISTED_FILE');
      if (out.length > MAX_FILES + 1) refuse('UNLISTED_FILE');
    }
  };
  walk(dir, '');
  return out;
}

/* one pack folder: its manifest and the verified bytes of each file, or Refused */
function verify(dir, keys) {
  const base = fs.realpathSync(path.dirname(dir));
  if (fs.lstatSync(dir).isSymbolicLink() || !inside(base, fs.realpathSync(dir))) refuse('OUTSIDE');
  let manifest;
  try {
    const bytes = readUpTo(path.join(dir, 'manifest.json'), MAX_MANIFEST);
    if (!bytes) refuse('FORMAT');
    manifest = JSON.parse(bytes.toString('utf8').replace(/^﻿/, ''));
  } catch (error) { if (error instanceof Refused) throw error; refuse('JSON'); }
  checkManifest(manifest, keys);
  const present = listFiles(dir, fs.realpathSync(dir)).filter(rel => rel !== 'manifest.json');
  for (const rel of present) if (!Object.hasOwn(manifest.files, rel)) refuse('UNLISTED_FILE');
  const files = new Map();
  for (const [rel, entry] of Object.entries(manifest.files)) {
    if (!present.includes(rel)) refuse('MISSING_FILE');
    const bytes = readUpTo(path.join(dir, ...rel.split('/')), entry.size);
    if (!bytes || bytes.length !== entry.size || sha256(bytes) !== entry.sha256) refuse('FILE_CHANGED');
    files.set(rel, bytes);
  }
  return { manifest, files };
}

/* runs the pack's verified modules: require reaches only the pack's own .cjs/.json files and a few builtins */
function compile(name, manifest, files) {
  const cache = new Map();
  const load = rel => {
    if (cache.has(rel)) return cache.get(rel).exports;
    if (!files.has(rel)) throw Error('SITE_CODE_REQUIRE ' + rel);
    const source = files.get(rel).toString('utf8');
    const module = { exports: {} };
    cache.set(rel, module);
    if (rel.endsWith('.json')) { module.exports = JSON.parse(source); return module.exports; }
    if (!rel.endsWith('.cjs')) throw Error('SITE_CODE_REQUIRE ' + rel);
    const dir = path.posix.dirname(rel);
    const require = spec => {
      if (BUILTINS.has(spec)) return nodeRequire(spec);
      if (typeof spec !== 'string' || !/^\.{1,2}\//.test(spec)) throw Error('SITE_CODE_REQUIRE ' + spec);
      const target = path.posix.normalize(path.posix.join(dir, spec));
      if (target.startsWith('../') || !validPath(target)) throw Error('SITE_CODE_REQUIRE ' + spec);
      return load(files.has(target) ? target : files.has(target + '.cjs') ? target + '.cjs' : target);
    };
    const run = vm.compileFunction(source, ['exports', 'require', 'module', '__filename', '__dirname'],
      { filename: 'site-code/' + name + '/' + rel });
    run.call(module.exports, module.exports, require, module, 'site-code/' + name + '/' + rel, 'site-code/' + name + '/' + dir);
    return module.exports;
  };
  return load(manifest.main);
}

/* what activate() hands back: { books:{ id: reader }, indexes:{ id: reader }, partner?, noise? } */
function checkReaders(out) {
  if (!plain(out)) refuse('ENTRY');
  for (const key of Object.keys(out)) if (![...KINDS, 'partner', 'noise'].includes(key)) refuse('ENTRY');
  for (const kind of KINDS) {
    if (out[kind] === undefined) continue;
    if (!plain(out[kind])) refuse('ENTRY');
    for (const [id, reader] of Object.entries(out[kind])) {
      if (!/^[a-z0-9-]{1,64}$/.test(id) || !plain(reader) || !Object.values(reader).some(v => typeof v === 'function')) refuse('ENTRY');
      if (reader.fields !== undefined && !(plain(reader.fields) && ['needs', 'unused'].every(k => Array.isArray(reader.fields[k]) &&
        reader.fields[k].every(f => typeof f === 'string' && /^[A-Za-z]{1,32}$/.test(f))))) refuse('ENTRY');
    }
  }
  /* the paired source: everything novel/webnovel/index.cjs calls without asking is checked here, once, so a component that
     leaves one out is refused whole instead of failing in the middle of a page. origin may be '' until the user sets an address. */
  if (out.partner !== undefined) {
    const p = out.partner;
    if (!plain(p) || !/^[a-z0-9-]{1,64}$/.test(p.id) || typeof p.origin !== 'string') refuse('ENTRY');
    if (!plain(p.SITE) || !Array.isArray(p.SITE.routes) || !p.SITE.routes.length || p.SITE.routes.some(r => typeof r !== 'string' || !/^[a-z]{1,16}$/.test(r))) refuse('ENTRY');
    if (['create', 'bookIdOf', 'chapterUrl', 'nextPage', 'parsePage'].some(name => typeof p[name] !== 'function')) refuse('ENTRY');
    if (p.verify !== undefined && !(plain(p.verify) && ['profile', 'title'].every(k => typeof p.verify[k] === 'string'))) refuse('ENTRY');
  }
  if (out.noise !== undefined && (!Array.isArray(out.noise) || out.noise.length > 32 || out.noise.some(s => typeof s !== 'string' || s.length > 500))) refuse('ENTRY');
  for (const source of out.noise || []) { try { new RegExp(source, 'i'); } catch { refuse('ENTRY'); } }
  return out;
}

function activate(name, manifest, files) {
  try {
    const entry = compile(name, manifest, files);
    if (!plain(entry) || entry.api !== manifest.api || typeof entry.activate !== 'function') refuse('ENTRY');
    return checkReaders(entry.activate(require('./site-code-host.cjs').create(manifest.api)));
  } catch (error) {
    if (error instanceof Refused) throw error;
    console.warn('[site-code] ' + name + ': ' + String(error?.message || error).slice(0, 200));
    refuse('ENTRY');
  }
}

/* every pack in the user's data folder. All of them are verified before the code of any one runs, so nothing a pack does
   can touch the check of another. Then, name by name in the folder order of each name's highest version: of packs with
   the same name the highest version that starts is used (one that fails to start is named in problems and the next lower
   one is tried), and an id an earlier pack already provides is kept from the earlier one and named in problems. A pack
   that fails is left out whole and named in problems; a folder without a manifest takes no place among the MAX_PACKS.
   Only the first MAX_FOLDERS folders are looked at; when there are more, problems says so under the folder itself. */
function read(root, { keys = defaultKeys() } = {}) {
  const dir = folder(root), loaded = [], problems = [], verified = [];
  const registry = { books: new Map(), indexes: new Map(), partner: null, noise: [] };
  const problem = (name, reason) => problems.push({ file: 'site-code/' + name, error: 'SITE_CODE ' + reason });
  const failed = (name, error) => problem(name, error instanceof Refused ? error.message : error.code || 'READ');
  let names = [];
  try { names = fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory() || e.isSymbolicLink()).map(e => e.name).sort(); }
  catch (error) { if (error.code !== 'ENOENT') problems.push({ file: 'site-code', error: 'SITE_CODE ' + (error.code || 'READ') }); }
  if (names.length > MAX_FOLDERS) { problems.push({ file: 'site-code', error: 'SITE_CODE FOLDERS' }); names = names.slice(0, MAX_FOLDERS); }
  for (const name of names) {
    try { verified.push({ name, ...verify(path.join(dir, name), keys) }); } catch (error) { failed(name, error); }
  }
  /* the packs of one name, highest version first (the same version twice: folder order, the sort is stable) */
  const sameName = new Map();
  for (const pack of verified) sameName.set(pack.manifest.name, [...(sameName.get(pack.manifest.name) || []), pack]);
  const lists = [...sameName.values()].map(list => list.sort((a, b) => newer(b.manifest.version, a.manifest.version)))
    .sort((a, b) => a[0].name < b[0].name ? -1 : 1);
  for (const [first, ...lower] of lists.slice(MAX_PACKS)) { problem(first.name, 'LIMIT'); for (const pack of lower) problem(pack.name, 'SUPERSEDED'); }
  for (const list of lists.slice(0, MAX_PACKS)) {
    let used = false;
    for (const { name, manifest, files } of list) {
      if (used) { problem(name, 'SUPERSEDED'); continue; }
      try {
        const readers = activate(name, manifest, files);
        let taken = Boolean(readers.partner && registry.partner);
        for (const kind of KINDS) for (const [id, reader] of Object.entries(readers[kind] || {})) {
          if (registry[kind].has(id)) taken = true; else registry[kind].set(id, reader);
        }
        registry.partner ||= readers.partner || null;
        registry.noise.push(...(readers.noise || []));
        loaded.push({ name, title: manifest.name, version: manifest.version, api: manifest.api });
        if (taken) problem(name, 'DUPLICATE');
        used = true;
      } catch (error) { failed(name, error); }
    }
  }
  problems.sort((a, b) => a.file < b.file ? -1 : a.file > b.file ? 1 : 0);
  for (const p of problems) console.warn('[site-code] ignored ' + p.file + ': ' + p.error);
  return { loaded, problems, registry };
}

const empty = { loaded: [], problems: [], registry: { books: new Map(), indexes: new Map(), partner: null, noise: [] } };
const current = () => require('./source-config.cjs').current.code || empty;
/* the reader a pack provides for a book source or a browsable index, or null */
const reader = (kind, id) => current().registry[kind]?.get(id) || null;
/* the source that supplies a paired translation for web novels, or null */
const partner = () => current().registry.partner;
/* extra patterns for lines that are not part of a text (an imported translation's site notices) */
const noise = () => current().registry.noise;

module.exports = { read, reader, partner, noise, folder, SCHEMA, BUILTINS };
