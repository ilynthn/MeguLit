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
   签名沿用适配组件的格式和密钥（adapter-packs.cjs 的 canonical / verifySignature，services/adapt-component-keys.json）：
   对去掉 signature 的 manifest 的规范 JSON 签名，manifest 又写着每个文件的大小和 SHA-256，所以签名覆盖包内每个字节。

   整包拒收（原因写进 stderr 和 current.packProblems，应用照常只用内置商店）：
     OUTSIDE        文件夹或文件实际位置不在 data/site-code 里（链接、联接点）
     JSON / FORMAT  manifest 读不出或字段不对
     UNSIGNED / UNKNOWN_KEY / REVOKED_KEY / BAD_SIGNATURE
     API_VERSION    组件要的宿主接口版本这个应用没有
     BAD_PATH       文件名不是包内的相对路径（..、盘符、反斜杠、绝对路径）
     MISSING_FILE / UNLISTED_FILE / FILE_CHANGED   文件缺了、多了、大小或哈希不符
     ENTRY          入口不按约定导出、启用时出错，或交回的读取器不合格式
   校验用的是读进内存的那份字节，编译的也是同一份：校验之后再改磁盘上的文件不影响这次运行。

   组件代码只能 require 包内文件和下面几个不碰磁盘、不联网的 Node 内置模块；要用的能力（联网、后台浏览器、文字处理、
   打包）一律从宿主接口拿（site-code-host.cjs，按版本号固定）。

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
const MAX_PACKS = 16, MAX_FILES = 256, MAX_MANIFEST = 256 * 1024, MAX_FILE = 4 * 1024 * 1024, MAX_TOTAL = 32 * 1024 * 1024;
const BUILTINS = new Set(['node:buffer', 'node:crypto', 'node:path', 'node:querystring', 'node:timers/promises', 'node:url', 'node:util', 'node:zlib']);
const KINDS = ['books', 'indexes'];
const folder = root => path.join(root, 'data', 'site-code');
const defaultKeys = () => require('./adapt-component-keys.json').keys;

class Refused extends Error {}
const refuse = reason => { throw new Refused(reason); };
const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
// a pack names its files by relative paths of plain segments: no .., no drive, no backslash, no leading slash
const SEGMENT = /^(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/;
const validPath = rel => typeof rel === 'string' && rel.length <= 240 && rel.split('/').every(s => SEGMENT.test(s));
const inside = (base, target) => target === base || target.startsWith(base + path.sep);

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
    const file = path.join(dir, 'manifest.json');
    if (fs.statSync(file).size > MAX_MANIFEST) refuse('FORMAT');
    manifest = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
  } catch (error) { if (error instanceof Refused) throw error; refuse('JSON'); }
  checkManifest(manifest, keys);
  const present = listFiles(dir, fs.realpathSync(dir)).filter(rel => rel !== 'manifest.json');
  for (const rel of present) if (!Object.hasOwn(manifest.files, rel)) refuse('UNLISTED_FILE');
  const files = new Map();
  for (const [rel, entry] of Object.entries(manifest.files)) {
    if (!present.includes(rel)) refuse('MISSING_FILE');
    const bytes = fs.readFileSync(path.join(dir, ...rel.split('/')));
    if (bytes.length !== entry.size || sha256(bytes) !== entry.sha256) refuse('FILE_CHANGED');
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

/* every pack in the user's data folder, in folder name order. A pack that fails is left out whole and named in problems;
   an id an earlier pack already provides is kept from the earlier one. */
function read(root, { keys = defaultKeys() } = {}) {
  const dir = folder(root), loaded = [], problems = [];
  const registry = { books: new Map(), indexes: new Map(), partner: null, noise: [] };
  let names = [];
  try { names = fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory() || e.isSymbolicLink()).map(e => e.name).sort(); }
  catch (error) { if (error.code !== 'ENOENT') problems.push({ file: 'site-code', error: 'SITE_CODE ' + (error.code || 'READ') }); }
  for (const name of names.slice(0, MAX_PACKS)) {
    try {
      const { manifest, files } = verify(path.join(dir, name), keys);
      const readers = activate(name, manifest, files);
      for (const kind of KINDS) for (const [id, reader] of Object.entries(readers[kind] || {})) if (!registry[kind].has(id)) registry[kind].set(id, reader);
      registry.partner ||= readers.partner || null;
      registry.noise.push(...(readers.noise || []));
      loaded.push({ name, title: manifest.name, version: manifest.version, api: manifest.api });
    } catch (error) {
      problems.push({ file: 'site-code/' + name, error: 'SITE_CODE ' + (error instanceof Refused ? error.message : error.code || 'READ') });
    }
  }
  for (const name of names.slice(MAX_PACKS)) problems.push({ file: 'site-code/' + name, error: 'SITE_CODE LIMIT' });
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
