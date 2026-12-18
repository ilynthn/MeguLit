// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Module = require('node:module');
const {AsyncLocalStorage} = require('node:async_hooks');
const packs = require('./adapter-packs.cjs');
const format = require('./adapt-component-format.cjs');
const {keys:keyList, hash, validId, releaseNumber, jsPath, nativePath, hostPath} = format;

const sourceRoot = path.resolve(__dirname, '..');
const capabilities = Object.freeze(['engine-js', 'signed-catalog', 'native-components']);
// A failed stage counts against a package only when this launch really ran the package's files in that stage: the hook
// bridge reported injecting its DLL (hookLoaded), the Unity shadow copied its plugin (useNative). JS and the engine program
// always run in the reader. Other failures come from the game or its environment and leave the launch without an outcome.
const stageFiles = {
  'hook-connect': (rel, used) => rel.startsWith('runtime/megulithook/') && used.has(rel),
  'plugin-start': (rel, used) => rel.startsWith('runtime/unity-text/') && used.has(rel),
  'reader-crash': rel => !rel.startsWith('runtime/'),
};
const fontLoader = 'runtime/megulithook/LunaTmpFontLoader.dll';
const readerFile = rel => rel.startsWith('services/original-engines/') || rel === 'native/megulit-engine.exe';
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

function readManifest(dir, engine, version, app, keys, supported = capabilities) {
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
  // Older clients skip a native package on this capability instead of half-applying it.
  if (manifest.files.some(entry => nativePath(entry?.path)) && !manifest.requires.includes('native-components')) reject('MANIFEST');
  const compatible = packs.compatible(manifest, {capabilities:supported});
  if (!compatible.ok) reject(compatible.reason);
  return manifest;
}
// sources: verified JS text by installed path. native: verified native bytes by installed path, until materialize().
function verify(dir, engine, version, app, keys, manifest = readManifest(dir, engine, version, app, keys)) {
  const prefix = path.join(engine, version);
  const sources = new Map(), native = new Map();
  let total = 0;
  if (manifest.files.length > 256) reject('SIZE');
  for (const entry of manifest.files) {
    const rel = entry?.path;
    if (typeof rel !== 'string' || (!jsPath(engine, rel) && !nativePath(rel)) || sources.has(rel) || native.has(rel)) reject('PATH');
    if (!Number.isSafeInteger(entry.size) || entry.size < 0 || entry.size > 128 * 1024 * 1024 ||
        (total += entry.size) > 256 * 1024 * 1024) reject('SIZE');
    const bytes = regularFile(dir, path.join(prefix, 'files', rel), entry.size);
    if (bytes.length !== entry.size || hash(bytes) !== entry.sha256) reject('HASH');
    if (nativePath(rel)) native.set(rel, bytes);
    else sources.set(rel, bytes.toString('utf8'));
  }
  // A hook DLL talks to the installed MeguLitHost64.dll; the manifest names the host build it was made with.
  const hook = [...native.keys()].some(rel => rel.startsWith('runtime/megulithook/'));
  if (hook ? !/^[a-f0-9]{64}$/.test(manifest.host?.sha256 ?? '') : manifest.host !== undefined) reject('MANIFEST');
  return {engine, version, digest:hash(packs.canonical(manifest)), sources, native, host:manifest.host, work:manifest.work};
}

// data/ stays writable for the desktop user even when the installation is locked to administrators (services/elevation.cjs),
// and an elevated MeguLit loads these files into games. The bytes verified in memory are therefore written next to the
// installed binaries, under adapt-native/<engine>/<all|vndb>/<version>-<digest>/, and inherit the installation's protection.
// They are never read back from data/. A hook DLL also gets the installed LunaTmpFontLoader.dll beside it (MeguLitHook
// loads it from its own folder for Unity Mono TMP fonts) and runs only against the host build it was made for.
function materialize(root, pack, active = activeDirs()) {
  if (!pack.native.size) return pack;
  const files = new Map(pack.native);
  if (pack.host) {
    const installed = path.join(root, ...hostPath.split('/'));
    if (!fs.existsSync(installed) || hash(fs.readFileSync(installed)) !== pack.host.sha256) reject('HOST_ABI');
    const font = path.join(root, ...fontLoader.split('/'));
    if (fs.existsSync(font)) files.set(fontLoader, fs.readFileSync(font));
  }
  const scopeDir = directory(directory(directory(root, 'adapt-native', true), pack.engine, true), pack.work?.vndb || 'all', true);
  const name = pack.version + '-' + pack.digest.slice(0, 16), base = directory(scopeDir, name, true);
  const native = new Map(), hashes = new Map();
  for (const [rel, bytes] of files) {
    const parts = rel.split('/');
    const file = path.join(parts.slice(0, -1).reduce((dir, part) => directory(dir, part, true), base), parts.at(-1));
    const stat = fs.lstatSync(file, {throwIfNoEntry:false});
    if (!stat?.isFile() || stat.size !== bytes.length || hash(fs.readFileSync(file)) !== hash(bytes)) {
      const temp = file + '.' + crypto.randomUUID() + '.tmp';
      try { fs.writeFileSync(temp, bytes, {flag:'wx'}); fs.renameSync(temp, file); }
      finally { fs.rmSync(temp, {force:true}); }
    }
    native.set(rel, file);
    hashes.set(rel, hash(bytes));
  }
  // Older versions of the same scope go, unless a running game's session still uses them.
  for (const other of fs.readdirSync(scopeDir)) {
    const dir = path.join(scopeDir, other);
    if (other !== name && !active.has(dir)) try { fs.rmSync(dir, {recursive:true}); } catch { /* still loaded */ }
  }
  return {...pack, native, hashes, nativeDir:base};
}

// The latest signed catalog, kept by the feed where only the installation's owner can write (see materialize).
// Withdrawals, channels and the set of releases a native package must belong to are read from it, never from data/.
function trustedCatalog(root, keys = keyList) {
  try {
    const store = directory(root, 'adapt-native');
    return store && format.checkCatalog(JSON.parse(regularFile(store, 'catalog.json', format.maxCatalog).toString('utf8')), keys);
  } catch { return null; }
}
function keepCatalog(root, catalog, keys = keyList) {
  format.checkCatalog(catalog, keys);
  if ((trustedCatalog(root, keys)?.revision || 0) >= catalog.revision) return false;
  const file = path.join(directory(root, 'adapt-native', true), 'catalog.json');
  const temp = file + '.' + crypto.randomUUID() + '.tmp';
  try { fs.writeFileSync(temp, JSON.stringify(catalog), {flag:'wx'}); fs.renameSync(temp, file); }
  finally { fs.rmSync(temp, {force:true}); }
  return true;
}
const shipsNative = manifest => manifest.files.some(entry => nativePath(entry?.path));
function catalogRefusal(catalog, state, manifest) {
  const entry = catalog?.entries.find(e => e.engine === manifest.engine && sameRelease(e.version, String(manifest.version)));
  if (entry?.revoked) return 'REVOKED';
  if (!entry) return shipsNative(manifest) ? 'NATIVE_CATALOG' : null; // A local signed JS package needs no catalog.
  if (entry.minApp !== manifest.minApp || entry.maxApp !== manifest.maxApp ||
      packs.canonical(entry.work) !== packs.canonical(manifest.work)) return 'CATALOG_MISMATCH';
  return entry.channel === 'test' && state.$channel !== 'test' ? 'CHANNEL' : null;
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
    // A package with only the engine program still compiles the session's readers, so rust-reader.cjs sees that program.
    if (!sources?.size && !snapshot?.native?.has('native/megulit-engine.exe')) return require(file);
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
function launchCandidates(dir, engine, state, app, keys, catalog, workId, log, supported) {
  const specific = [], common = [];
  for (const version of versionsIn(path.join(dir, engine))) {
    if (withdrawn(state, engine, version)) continue;
    try {
      const manifest = readManifest(dir, engine, version, app, keys, supported);
      if (!admitted(state, manifest)) continue;
      const refused = catalogRefusal(catalog, state, manifest);
      if (refused) reject(refused);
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
    const token = crypto.randomUUID(), catalog = trustedCatalog(root, keys);
    const snapshot = updateState(dir, state => {
      for (const manifest of launchCandidates(dir, engine, state, app, keys, catalog, resolveWork, skip, options.capabilities)) {
        const version = String(manifest.version), scope = format.scope(manifest), row = state[scope] || {};
        if (row.disabled) {
          if (manifest.work) return null; // A work-specific opt-out also skips the generic reader for that work.
          continue;
        }
        if (blocked(row, version)) continue;
        let pack;
        try { pack = materialize(root, verify(dir, engine, version, app, keys, manifest)); }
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
    const used = new Set();
    function finish(stage = 'ok') {
      if (finished || (stage !== 'ok' && ![...snapshot.sources.keys(), ...snapshot.native.keys()].some(rel => stageFiles[stage]?.(rel, used)))) return;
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
    const files = [...snapshot.sources.keys(), ...snapshot.native.keys()];
    const hasReader = files.some(readerFile);
    return {snapshot, hasReader, used, ...moduleScope(snapshot, options.install), finish};
  } catch (error) {
    log({event:'state-error',engine,reason:error.code || 'STATE'});
    return fallback;
  }
}

// Settings also lists verified packages awaiting their first launch. Reading this view never creates a launch attempt.
function status(root, {app = format.appVersion(root), keys = keyList} = {}) {
  const dir = storeDir(root);
  if (!dir) return [];
  const catalog = trustedCatalog(root, keys);
  return updateState(dir, state => {
    const visible = new Map();
    for (const engine of fs.readdirSync(dir).filter(validId)) {
      const engineDir = directory(dir, engine);
      for (const version of versionsIn(engineDir)) {
        if (withdrawn(state, engine, version)) continue;
        let manifest;
        try { manifest = readManifest(dir, engine, version, app, keys); } catch { continue; }
        if (!admitted(state, manifest) || catalogRefusal(catalog, state, manifest)) continue;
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

// Early adaptation updates (maintainer 12-01): test-channel releases reach only installations that joined in settings.
function channel(root, {test} = {}) {
  if (test !== undefined && typeof test !== 'boolean') reject('COMPONENT_CHANNEL');
  const dir = storeDir(root, test !== undefined);
  if (!dir) return {test:false};
  return updateState(dir, state => {
    if (test === true) state.$channel = 'test';
    if (test === false) delete state.$channel;
    return {test:state.$channel === 'test'};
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
// The package's copy of an installed native file for this launch, or undefined: the caller keeps the installed one.
function nativeFile(session, rel) {
  return session?.snapshot?.native?.get(rel);
}
// The same, for a caller that is about to run the file: a failure of its stage now counts against the package.
function useNative(session, rel) {
  const file = nativeFile(session, rel);
  if (file) session.used.add(rel);
  return file;
}
function activeDirs() {
  return new Set([...games.values()].map(session => session.snapshot.nativeDir).filter(Boolean));
}
// HookBridge knows the bound game by its process name (no extension). Two launched games with that name: use neither.
function sessionForProcess(processName) {
  const name = String(processName || '').toLowerCase(), sessions = new Set();
  for (const [key, session] of games) if (path.parse(key).name.toLowerCase() === name) sessions.add(session);
  return sessions.size === 1 ? [...sessions][0] : undefined;
}
const hookFiles = ['MeguLitHook32.dll', 'MeguLitHook64.dll', 'LunaTmpFontLoader.dll'].map(name => 'runtime/megulithook/' + name);
// The keys are always set, so values inherited from MeguLit's own environment never reach the bridge. The bridge
// checks each file's place under adapt-native/ and its hash again while it holds the file (HookBridge.cs AdaptHook).
function hookEnv(processName) {
  const session = sessionForProcess(processName);
  const files = hookFiles.filter(rel => nativeFile(session, rel) && rel !== fontLoader);
  if (!files.length) return {MEGULIT_ADAPT_HOOK:'', MEGULIT_ADAPT_HOOK_SHA256:''};
  return {MEGULIT_ADAPT_HOOK:path.dirname(nativeFile(session, files[0])),
    MEGULIT_ADAPT_HOOK_SHA256:hookFiles.filter(rel => nativeFile(session, rel))
      .map(rel => path.posix.basename(rel) + '=' + session.snapshot.hashes.get(rel)).join(';')};
}
// HookBridge injected the package's DLL into this process: hook connection failures now count against the package.
function hookLoaded(processName, file) {
  const rel = 'runtime/megulithook/' + file;
  if (hookFiles.includes(rel) && rel !== fontLoader) useNative(sessionForProcess(processName), rel);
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

module.exports = {beginGame, moduleScope, start, end, forGame, bindAlias, nativeFile, useNative, hookEnv, hookLoaded, channel,
  trustedCatalog, keepCatalog, originalTextFor, profileFor, engineProfile, readManifest, verify, materialize, regularFile, directory, storeDir, updateState, withdrawn, status, setEnabled, report};
