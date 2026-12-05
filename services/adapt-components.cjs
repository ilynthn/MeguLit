// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Module = require('node:module');
const {AsyncLocalStorage} = require('node:async_hooks');
const packs = require('./adapter-packs.cjs');
const format = require('./adapt-component-format.cjs');
const {keys:keyList, hash, validId, releaseNumber, jsPath} = format;

const sourceRoot = path.resolve(__dirname, '..');
const capabilities = Object.freeze(['engine-js', 'signed-catalog']);
const nativePath = /^(?:native\/(?:megulit-engine\.exe|(?:HookBridge|GalWindowBridge)\.exe|(?:megulithook\/MeguLitHook|MeguLitGpu)(?:32|64)\.dll)|runtime\/unity-text\/MeguLitUnityText(?:\.IL2CPP)?\.dll)$/;
// A failed stage counts against a package only when the package ships files that run in that stage.
// Other failures come from the game or its environment and leave the launch without an outcome.
const stageFiles = {
  'hook-connect': rel => rel.startsWith('native/'),
  'plugin-start': rel => rel.startsWith('runtime/unity-text/'),
  'reader-crash': rel => !nativePath.test(rel),
};
const sameRelease = (a, b) => a != null && b != null && packs.semverCompare(a, b) === 0;
function reject(reason) { throw Error(reason); }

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

function readManifest(dir, engine, version, app, keys) {
  if (!fs.existsSync(path.join(sourceRoot,'core','profiles','engines',engine+'.cjs')) &&
      !Object.values(require('./original-engines/registry.cjs').READERS).some(ids => ids.includes(engine))) reject('ENGINE');
  const prefix = path.join(engine, version);
  const json = rel => JSON.parse(regularFile(dir, path.join(prefix, rel), 1024 * 1024).toString('utf8'));
  const manifest = json('manifest.json');
  if (manifest?.schema !== 'megulit.adapt-component' || manifest.engine !== engine ||
      String(manifest.version) !== version || Object.hasOwn(manifest, 'signature')) reject('MANIFEST');
  format.checkSignature({...manifest, signature:json('manifest.sig')}, keys);
  format.checkTarget(manifest);
  format.checkApp(manifest, app);
  if (!Array.isArray(manifest.requires) || !Array.isArray(manifest.files) || !manifest.files.length) reject('MANIFEST');
  const compatible = packs.compatible(manifest, {capabilities});
  if (!compatible.ok) reject(compatible.reason);
  return manifest;
}
function verify(dir, engine, version, app, keys, manifest = readManifest(dir, engine, version, app, keys)) {
  const prefix = path.join(engine, version);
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
  return {engine, version, digest:hash(packs.canonical(manifest)), sources, work:manifest.work};
}

function report(root, event) {
  try {
    const logs = path.join(root, 'logs');
    fs.mkdirSync(logs, {recursive:true});
    fs.appendFileSync(path.join(logs, 'adapt-components.log'), JSON.stringify({at:new Date().toISOString(), ...event}) + '\n');
  } catch { /* A log write cannot prevent a game from starting. */ }
}

// Check every existing parent before creating a child. A junction must never redirect installation or withdrawal.
function directory(parent, name, create = false) {
  const dir = path.join(parent, name);
  if (create) {
    try { fs.mkdirSync(dir); } catch (error) { if (error.code !== 'EEXIST') throw error; }
  }
  const st = fs.lstatSync(dir, {throwIfNoEntry:false});
  if (!st) return null;
  if (!st.isDirectory() || path.relative(fs.realpathSync(parent),fs.realpathSync(dir)) !== name) reject('PATH');
  return dir;
}
function storeDir(root, create = false) {
  const data = directory(root, 'data', create);
  return data && directory(data, 'adapt-components', create);
}

// SQLite supplies a process-owned file lock, released by the OS on crash. state.json is the only state record.
function updateState(dir, edit) {
  for (const name of ['.state-lock', 'state.json']) {
    const stat = fs.lstatSync(path.join(dir, name), {throwIfNoEntry:false});
    if (stat && !stat.isFile()) reject('PATH');
  }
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

function versionsIn(dir) {
  return fs.readdirSync(dir).filter(releaseNumber).sort((a,b) =>
    packs.semverCompare(b,a) || b.length-a.length || b.localeCompare(a,'en'));
}
function withdrawn(state, engine, version) {
  return state.$feed?.revoked?.[engine]?.some(v => sameRelease(v, version));
}
function blocked(row, version) {
  return row.blocked && packs.semverCompare(version, row.blocked) <= 0 && !row.working?.some(v => sameRelease(v, version));
}
function admitted(state, manifest) {
  // The directory rename precedes the state commit. An interrupted install stays invisible until a verified retry.
  return !manifest.requires.includes('signed-catalog') ||
    state.$feed?.files?.[format.tag(manifest)]?.digest === hash(packs.canonical(manifest));
}
function launchCandidates(dir, engine, state, app, keys, workId, log) {
  const specific = [], common = [];
  for (const version of versionsIn(path.join(dir, engine))) {
    if (withdrawn(state, engine, version)) continue;
    try {
      const manifest = readManifest(dir, engine, version, app, keys);
      if (!admitted(state, manifest)) continue;
      if (!manifest.work) common.push(manifest);
      else if (manifest.work.vndb === workId()) specific.push(manifest);
    } catch (error) { log(version, error); }
  }
  return [...specific, ...common];
}
function beginGame(root, engine, options = {}) {
  const fallback = {snapshot:null, ...moduleScope(null, options.install), finish() {}};
  if (!validId(engine)) return fallback;
  const log = options.log || (event => report(root, event));
  try {
    const dir = storeDir(root), engineDir = dir && directory(dir, engine);
    if (!engineDir) return fallback;
    const app = options.app ?? format.appVersion(root), keys = options.keys ?? keyList;
    let workId = options.vndb;
    const resolveWork = () => workId ??= options.resolveWork?.() || '';
    const skip = (version, error) => log({event:'skip',engine,version,
      reason:error instanceof SyntaxError ? 'JSON' : error.code || error.message});
    const token = crypto.randomUUID();
    const snapshot = updateState(dir, state => {
      for (const manifest of launchCandidates(dir, engine, state, app, keys, resolveWork, skip)) {
        const version = String(manifest.version), scope = format.scope(manifest), row = state[scope] || {};
        if (row.disabled) {
          if (manifest.work) return null; // A work-specific opt-out also skips the generic reader for that work.
          continue;
        }
        if (blocked(row, version)) continue;
        let pack;
        try { pack = verify(dir, engine, version, app, keys, manifest); }
        catch (error) { skip(version, error); continue; }
        if (!Array.isArray(row.working)) row.working = [];
        if (row.attempt) row.failure = null; // The preceding launch never reported an outcome.
        if (!sameRelease(row.current, version)) {
          row.previous = row.working.find(v => !sameRelease(v, version)) || null;
          row.failure = null;
        }
        row.current = version;
        row.attempt = token;
        state[scope] = row;
        return pack;
      }
      for (const scope of [engine, engine + ':' + workId]) {
        const row = state[scope];
        if (row) { row.current = null; row.attempt = null; row.failure = null; }
      }
      return null;
    });
    if (!snapshot) return fallback;
    let finished = false;
    function finish(stage = 'ok') {
      if (finished || (stage !== 'ok' && ![...snapshot.sources.keys()].some(rel => stageFiles[stage]?.(rel)))) return;
      try {
        updateState(dir, state => {
          const row = state[format.scope(snapshot)];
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

// Settings also lists verified packages awaiting their first launch. Reading this view never creates a launch attempt.
function status(root, {app = format.appVersion(root), keys = keyList} = {}) {
  const dir = storeDir(root);
  if (!dir) return [];
  return updateState(dir, state => {
    const visible = new Map();
    for (const engine of fs.readdirSync(dir).filter(validId)) {
      const engineDir = directory(dir, engine);
      for (const version of versionsIn(engineDir)) {
        if (withdrawn(state, engine, version)) continue;
        let manifest;
        try { manifest = readManifest(dir, engine, version, app, keys); } catch { continue; }
        if (!admitted(state, manifest)) continue;
        const scope = format.scope(manifest), row = state[scope] || {};
        const current = row.current === version, retired = !!blocked(row, version);
        const rank = current ? 3 : retired ? 1 : 2;
        if ((visible.get(scope)?.rank || 0) >= rank) continue;
        const receipt = state.$feed?.files?.[format.tag({engine,version})];
        visible.set(scope, {rank, item:{engine, version, work:manifest.work,
          source:receipt?.digest === hash(packs.canonical(manifest)) ? 'official' : 'local',
          state:row.disabled ? 'disabled' : retired ? 'rolled-back' : current ? 'applied' : 'ready'}});
      }
    }
    return Array.from(visible.values(), x => x.item);
  });
}
function setEnabled(root, {engine, vndb, enabled}) {
  if (!validId(engine) || (vndb && (typeof vndb !== 'string' || !/^v[1-9]\d{0,7}$/.test(vndb))) ||
      typeof enabled !== 'boolean') reject('COMPONENT_SCOPE');
  const dir = storeDir(root);
  if (!dir) reject('COMPONENT_MISSING');
  const scope = format.scope({engine, work:vndb && {vndb}});
  return updateState(dir, state => {
    const row = state[scope] ||= {};
    row.disabled = !enabled;
    row.current = null;
    row.attempt = null;
    row.failure = null;
    return {enabled};
  });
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

module.exports = {beginGame, moduleScope, start, end, forGame, bindAlias, originalTextFor, profileFor, engineProfile,
  readManifest, verify, regularFile, directory, storeDir, updateState, withdrawn, status, setEnabled, report};
