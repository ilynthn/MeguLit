// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Module = require('node:module');
const {AsyncLocalStorage} = require('node:async_hooks');
const packs = require('./adapter-packs.cjs');
const keyList = require('./adapt-component-keys.json').keys;

const sourceRoot = path.resolve(__dirname, '..');
const engineId = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const appNumber = /^\d{1,8}\.\d{1,8}\.\d{1,8}(?:-[0-9A-Za-z]+(?:\.[0-9A-Za-z]+)*)?$/;
const releaseNumber = v => typeof v === 'string' && (/^[1-9]\d{0,7}$/.test(v) || appNumber.test(v));
const capabilities = Object.freeze(['engine-js']);
const nativePath = /^(?:native\/(?:megulit-engine\.exe|(?:HookBridge|GalWindowBridge)\.exe|(?:megulithook\/MeguLitHook|MeguLitGpu)(?:32|64)\.dll)|runtime\/unity-text\/MeguLitUnityText(?:\.IL2CPP)?\.dll)$/;
// A failed stage counts against a package only when the package ships files that run in that stage.
// Other failures come from the game or its environment and leave the launch without an outcome.
const stageFiles = {
  'hook-connect': rel => rel.startsWith('native/'),
  'plugin-start': rel => rel.startsWith('runtime/unity-text/'),
  'reader-crash': rel => !nativePath.test(rel),
};
const sameRelease = (a, b) => a != null && b != null && packs.semverCompare(a, b) === 0;
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
function reject(reason) { throw Error(reason); }
function validId(id) {
  return typeof id === 'string' && id.length <= 64 && engineId.test(id) &&
    !Object.hasOwn(Object.prototype, id) && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(id);
}

function jsPath(engine, rel) {
  const reader = 'services/original-engines/' + engine;
  return rel === 'core/profiles/engines/' + engine + '.cjs' || rel === reader + '.cjs' ||
    (rel.startsWith(reader + '-') && /^[a-z0-9]+(?:-[a-z0-9]+)*\.cjs$/.test(rel.slice(reader.length + 1)));
}

function regularFile(base, rel, limit) {
  const filename = path.join(base, rel);
  if (path.relative(fs.realpathSync(base), fs.realpathSync(filename)) !== path.normalize(rel)) reject('PATH');
  const fd = fs.openSync(filename, 'r');
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > limit) reject('SIZE');
    const bytes = Buffer.allocUnsafe(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      const count = fs.readSync(fd, bytes, offset, bytes.length - offset, null);
      if (!count) reject('SIZE');
      offset += count;
    }
    if (fs.readSync(fd, Buffer.alloc(1), 0, 1, null)) reject('SIZE');
    return bytes;
  } finally { fs.closeSync(fd); }
}

function verify(dir, engine, version, app, keys) {
  if (!fs.existsSync(path.join(sourceRoot,'core','profiles','engines',engine+'.cjs')) &&
      !Object.values(require('./original-engines/registry.cjs').READERS).some(ids => ids.includes(engine))) reject('ENGINE');
  const prefix = path.join(engine, version);
  const json = rel => JSON.parse(regularFile(dir, path.join(prefix, rel), 1024 * 1024).toString('utf8'));
  const manifest = json('manifest.json');
  if (manifest?.schema !== 'megulit.adapt-component' || manifest.engine !== engine ||
      String(manifest.version) !== version || Object.hasOwn(manifest, 'signature')) reject('MANIFEST');
  const sig = packs.verifySignature({...manifest, signature:json('manifest.sig')},
    keys.filter(k => k.alg === 'ed25519' && !k.revoked));
  if (!sig.ok) reject(sig.error);
  if (![app, manifest.minApp, manifest.maxApp].every(v => typeof v === 'string' && appNumber.test(v)) ||
      !Array.isArray(manifest.requires) || !Array.isArray(manifest.files) || !manifest.files.length) reject('MANIFEST');
  const compatible = packs.compatible(manifest, {app, capabilities});
  if (!compatible.ok) reject(compatible.reason);
  const sources = new Map();
  let total = 0, native = false;
  if (manifest.files.length > 256) reject('SIZE');
  for (const entry of manifest.files) {
    const rel = entry?.path;
    if (typeof rel !== 'string' || (!jsPath(engine, rel) && !nativePath.test(rel)) || sources.has(rel)) reject('PATH');
    if (!Number.isSafeInteger(entry.size) || entry.size < 0 || entry.size > 128 * 1024 * 1024 ||
        (total += entry.size) > 256 * 1024 * 1024) reject('SIZE');
    const bytes = regularFile(dir, path.join(prefix, 'files', rel), entry.size);
    if (bytes.length !== entry.size || hash(bytes) !== entry.sha256) reject('HASH');
    if (nativePath.test(rel)) native = true;
    sources.set(rel, nativePath.test(rel) ? null : bytes.toString('utf8'));
  }
  // A mixed package becomes usable only when its native consumers can verify and pin their files too.
  if (native) reject('NATIVE_NOT_ACTIVE');
  return {engine, version, digest:hash(packs.canonical(manifest)), sources};
}

function report(root, event) {
  try {
    const logs = path.join(root, 'logs');
    fs.mkdirSync(logs, {recursive:true});
    fs.appendFileSync(path.join(logs, 'adapt-components.log'), JSON.stringify({at:new Date().toISOString(), ...event}) + '\n');
  } catch { /* A log write cannot prevent a game from starting. */ }
}

// SQLite supplies a process-owned file lock, released by the OS on crash. state.json is the only state record.
function updateState(dir, edit) {
  const {DatabaseSync} = require('node:sqlite');
  const guard = new DatabaseSync(path.join(dir, '.state-lock'));
  try {
    guard.exec('PRAGMA busy_timeout=1500; BEGIN IMMEDIATE');
    const name = path.join(dir, 'state.json');
    let state = {};
    try { state = JSON.parse(fs.readFileSync(name, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (!state || typeof state !== 'object' || Array.isArray(state)) reject('STATE');
    const before = JSON.stringify(state);
    const result = edit(state);
    const after = JSON.stringify(state);
    if (after !== before) {
      const temp = name + '.' + crypto.randomUUID() + '.tmp';
      try { fs.writeFileSync(temp, after + '\n', {flag:'wx'}); fs.renameSync(temp, name); }
      finally { fs.rmSync(temp, {force:true}); }
    }
    return result;
  } finally { guard.close(); }
}

// The parent hands this snapshot to its reader worker. Only verified UTF-8 sources cross that boundary.
// Compile against installed filenames so relative dependencies and __dirname still refer to shipped resources.
function moduleScope(snapshot, install = sourceRoot) {
  const sources = snapshot?.sources;
  const cache = new Map();
  function load(rel) {
    const file = path.join(install, rel);
    if (!sources?.size) return require(file);
    if (cache.has(file)) return cache.get(file).exports;
    // No parent: a session's modules must not hang on this long-lived module's children after the session ends.
    const mod = new Module(file, null);
    mod.filename = file;
    mod.adaptDigest = snapshot.digest;
    mod.adaptSnapshot = snapshot;
    mod.paths = Module._nodeModulePaths(path.dirname(file));
    const installedRequire = mod.require.bind(mod);
    mod.require = request => {
      if (request.startsWith('.') || path.isAbsolute(request)) {
        const name = path.relative(install, path.resolve(path.dirname(file), request)).split(path.sep).join('/');
        if (sources.has(name) || /^(?:services\/original-engines|core\/profiles\/engines)\/[\w-]+\.cjs$/.test(name)) return load(name);
      }
      return installedRequire(request);
    };
    cache.set(file, mod);
    try {
      mod._compile(sources.get(rel) ?? fs.readFileSync(file, 'utf8'), file);
      mod.loaded = true;
      return mod.exports;
    } catch (error) { cache.delete(file); throw error; }
  }
  return {requireAdapt:load};
}

function beginGame(root, engine, options = {}) {
  const fallback = {snapshot:null, ...moduleScope(null, options.install), finish() {}};
  if (!validId(engine)) return fallback;
  const dir = path.join(root, 'data', 'adapt-components');
  const log = options.log || (event => report(root, event));
  let versions;
  try { versions = fs.readdirSync(path.join(dir, engine)).filter(releaseNumber).sort((a,b) => packs.semverCompare(b,a) || b.length-a.length || b.localeCompare(a,'en')); }
  catch (error) { if (error.code !== 'ENOENT') log({event:'skip',engine,reason:error.code}); return fallback; }
  if (!versions.length) return fallback;
  const app = options.app ?? packs.appVersion(root), keys = options.keys ?? keyList;
  try {
    if (path.relative(fs.realpathSync(root), fs.realpathSync(dir)) !== path.join('data','adapt-components')) reject('PATH');
    for (const name of ['.state-lock', 'state.json']) {
      const stat = fs.lstatSync(path.join(dir, name), {throwIfNoEntry:false});
      if (stat && !stat.isFile()) reject('PATH');
    }
    const token = crypto.randomUUID();
    const snapshot = updateState(dir, state => {
      const row = state[engine] || {};
      if (!Array.isArray(row.working)) row.working = [];
      for (const version of versions) {
        if (row.blocked && packs.semverCompare(version, row.blocked) <= 0 && !row.working.some(v => sameRelease(v, version))) continue;
        let pack;
        try { pack = verify(dir, engine, version, app, keys); }
        catch (error) {
          const reason = error instanceof SyntaxError ? 'JSON' : error.code || error.message;
          log({event:'skip',engine,version,reason}); continue;
        }
        if (row.attempt) row.failure = null; // The preceding launch never reported an outcome.
        if (!sameRelease(row.current, version)) {
          row.previous = row.working.find(v => !sameRelease(v, version)) || null;
          row.failure = null;
        }
        row.current = version;
        row.attempt = token;
        state[engine] = row;
        return pack;
      }
      if (state[engine]) { row.current = null; row.attempt = null; row.failure = null; }
      return null;
    });
    if (!snapshot) return fallback;
    let finished = false;
    function finish(stage = 'ok') {
      if (finished || (stage !== 'ok' && ![...snapshot.sources.keys()].some(rel => stageFiles[stage]?.(rel)))) return;
      try {
        updateState(dir, state => {
          const row = state[engine];
          if (row?.attempt !== token) return;
          row.attempt = null;
          if (stage === 'ok') {
            row.working = [row.current, ...row.working.filter(v => !sameRelease(v, row.current))].slice(0,2);
            row.previous = row.working[1] || null;
            row.failure = null;
            return;
          }
          if (row.failure !== stage) { row.failure = stage; return; }
          if (!row.blocked || packs.semverCompare(snapshot.version,row.blocked) > 0) row.blocked = snapshot.version;
          row.working = row.working.filter(v => !sameRelease(v, snapshot.version));
          row.current = row.working[0] || null;
          row.previous = row.working[1] || null;
          row.failure = null;
          log({event:'rollback',engine,version:snapshot.version,to:row.current,stage});
        });
        finished = true;
      } catch (error) { log({event:'state-error',engine,reason:error.code || 'STATE'}); }
    }
    const hasReader = [...snapshot.sources.keys()].some(rel => rel.startsWith('services/original-engines/'));
    return {snapshot, hasReader, ...moduleScope(snapshot, options.install), finish};
  } catch (error) {
    log({event:'state-error',engine,reason:error.code || 'STATE'});
    return fallback;
  }
}

const games = new Map();
function exeKey(exe) {
  const file = require('./launch-path.cjs').canonical(exe);
  return process.platform === 'win32' ? file.toLowerCase() : file;
}
function forGame(exe) { return exe && games.size ? games.get(exeKey(exe)) : undefined; }
function originalTextFor(exe) {
  const session = forGame(exe);
  return session?.hasReader ? session.requireAdapt('services/original-text.cjs') : require('./original-text.cjs');
}
function bindAlias(exe, session) {
  if (exe && session?.snapshot) games.set(exeKey(exe),session);
}

function start(root, exe, label, options) {
  // Library labels include aliases (e.g. "Unity (Utage)" and "BGI / Ethornell").
  end(forGame(exe));
  if (!fs.existsSync(path.join(root,'data','adapt-components'))) return undefined;
  let name = String(label || '').toLowerCase().trim();
  if (!name || name === 'unity') {
    try { name = require('../core/library.cjs').engineOf(path.dirname(exe))?.name.toLowerCase() || name; }
    catch { /* Use the game library label when its folder cannot be inspected. */ }
  }
  const profiles = require('../core/profiles/index.cjs');
  // A Unity scenario framework the library does not name (Higurashi) is found the way the profile finds it.
  let engine = /^unity\s*\(([a-z0-9-]+)\)$/.exec(name)?.[1] || profiles.engineId(name);
  if (!engine || engine === 'unity') engine = profiles.unityFramework(exe) || engine;
  // A package is named by its reader id, which can differ from the profile id (TyranoScript reads with tyrano).
  const {READERS} = require('./original-engines/registry.cjs');
  const readers = Object.entries(READERS).find(([label]) => label.toLowerCase() === name)?.[1] || [];
  engine = [engine, ...readers].find(id => validId(id) && fs.existsSync(path.join(root,'data','adapt-components',id))) || engine;
  const session = beginGame(root, engine, options);
  bindAlias(exe,session);
  return session;
}

function end(session) {
  if (session) for (const [key,active] of games) if (active === session) games.delete(key);
}

const profileSession = new AsyncLocalStorage();
function profileFor(input) {
  const profiles = require('../core/profiles/index.cjs');
  const session = forGame(input?.exe);
  return session ? profileSession.run(session, () => profiles.profileFor(input)) : profiles.profileFor(input);
}
function engineProfile(id) {
  const session = profileSession.getStore();
  if (!session || session.snapshot.engine !== id) return undefined;
  const rel = 'core/profiles/engines/' + id + '.cjs';
  if (!session.snapshot.sources.has(rel) && !fs.existsSync(path.join(sourceRoot,rel))) return undefined;
  return session.requireAdapt(rel);
}

module.exports = {beginGame, moduleScope, start, end, forGame, bindAlias, originalTextFor, profileFor, engineProfile};
