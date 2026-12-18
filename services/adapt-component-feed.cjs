// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {Worker, isMainThread, parentPort, workerData} = require('node:worker_threads');
const fast = require('../core/fast-download.cjs');
const zip = require('../core/zip-extract.cjs');
const packs = require('./adapter-packs.cjs');
const loader = require('./adapt-components.cjs');
const format = require('./adapt-component-format.cjs');

const mirrors = ['https://dl.megulit.com', 'https://cn-dl.megulit.com'];
const errorCode = error => {
  const code = error?.code || error?.message;
  return typeof code === 'string' && /^[A-Z][A-Z0-9_]{0,47}$/.test(code) ? code : 'COMPONENT_UPDATE_FAILED';
};

async function fetchCatalog(url, fetcher, signal) {
  const res = await fetcher(url, {signal, redirect:'error', cache:'no-store', credentials:'omit'});
  if (!res.ok || Number(res.headers.get('content-length')) > format.maxCatalog) {
    await res.body?.cancel();
    throw Error(res.ok ? 'SIZE' : 'HTTP_' + res.status);
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    if ((size += chunk.length) > format.maxCatalog) throw Error('SIZE');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
}

// Remember withdrawals before deleting anything, even for app ranges this installation no longer matches.
function acceptCatalog(dir, catalog) {
  const digest = packs.digest(catalog);
  loader.updateState(dir, state => {
    const feed = state.$feed ||= {files:{}, revoked:{}};
    if (feed.revision > catalog.revision || (feed.revision === catalog.revision && feed.digest !== digest)) throw Error('STALE_CATALOG');
    feed.revision = catalog.revision;
    feed.digest = digest;
    for (const entry of catalog.entries.filter(e => e.revoked)) {
      const versions = feed.revoked[entry.engine] ||= [];
      if (!versions.includes(entry.version)) versions.push(entry.version);
      delete feed.files[format.tag(entry)];
    }
    for (const [scope, row] of Object.entries(state)) {
      if (scope === '$feed') continue;
      const engine = scope.split(':')[0];
      if (!feed.revoked[engine]) continue;
      const revoked = v => v != null && loader.withdrawn(state, engine, v);
      row.working = (row.working || []).filter(v => !revoked(v));
      if (revoked(row.current)) {
        row.current = row.working[0] || null;
        row.attempt = null;
        row.failure = null;
      }
      if (revoked(row.previous) || row.previous === row.current) row.previous = row.working.find(v => v !== row.current) || null;
    }
  });
}
function removeWithdrawn(root, dir, keys) {
  loader.updateState(dir, state => {
    for (const [engine, versions] of Object.entries(state.$feed.revoked)) {
      if (!format.validId(engine)) throw Error('PATH');
      const parent = loader.directory(dir, engine);
      if (!parent) continue;
      for (const version of versions) {
        if (!format.releaseNumber(version)) throw Error('PATH');
        const folder = loader.directory(parent, version);
        if (folder) fs.rmSync(folder, {recursive:true});
      }
    }
  });
  // Their native copies too. One a running game still holds goes on a later sync.
  const store = loader.directory(root, 'adapt-native');
  for (const engine of store ? fs.readdirSync(store).filter(format.validId) : []) {
    const versions = loader.trustedCatalog(root, keys)?.entries.filter(e => e.engine === engine && e.revoked).map(e => e.version) || [];
    const engineDir = loader.directory(store, engine);
    for (const scope of versions.length ? fs.readdirSync(engineDir) : []) {
      const scopeDir = loader.directory(engineDir, scope);
      for (const name of fs.readdirSync(scopeDir)) {
        if (versions.some(v => name.startsWith(v + '-'))) try { fs.rmSync(path.join(scopeDir, name), {recursive:true}); } catch { /* in use */ }
      }
    }
  }
}

// Extract the allowed JS and native paths only, under a private staging directory on the target volume.
// readMember bounds inflation and checks the local ZIP header and CRC. The loader verifies the signed file list.
async function unpack(archive, stage, entry, app, keys, supported) {
  const members = await zip.entries(archive, {maxEntries:258, maxIndex:format.maxCatalog});
  const prefix = path.join(stage, entry.engine, entry.version);
  let total = 0;
  for (const member of members) {
    const name = member.name;
    const meta = name === 'manifest.json' || name === 'manifest.sig';
    const rel = name.slice(6);
    if (!meta && !(name.startsWith('files/') && (format.jsPath(entry.engine, rel) || format.nativePath(rel)))) throw Error('PATH');
    if ((total += member.usize) > format.maxArchive) throw Error('SIZE');
    const data = await zip.readMember(archive, member, meta ? format.maxCatalog : format.maxArchive);
    const out = path.join(prefix, name);
    fs.mkdirSync(path.dirname(out), {recursive:true});
    fs.writeFileSync(out, data, {flag:'wx'});
  }
  const manifest = loader.readManifest(stage, entry.engine, entry.version, app, keys, supported);
  if (!manifest.requires.includes('signed-catalog') || members.length !== manifest.files.length + 2 ||
      manifest.minApp !== entry.minApp || manifest.maxApp !== entry.maxApp ||
      packs.canonical(entry.work) !== packs.canonical(manifest.work)) throw Error('CATALOG_MISMATCH');
  return loader.verify(stage, entry.engine, entry.version, app, keys, manifest).digest;
}
function current(state, revision, entry) {
  if (state.$feed.revision !== revision || loader.withdrawn(state, entry.engine, entry.version)) throw Error('STALE_CATALOG');
  const receipt = state.$feed.files[format.tag(entry)];
  if (receipt && receipt.sha256 !== entry.sha256) throw Error('VERSION_CONFLICT');
  return receipt;
}

async function install(dir, revision, entry, {app, keys, bases, fetcher, signal, capabilities}) {
  const {engine, version} = entry;
  const receipt = loader.updateState(dir, state => current(state, revision, entry));
  if (receipt) {
    try { if (loader.verify(dir, engine, version, app, keys).digest === receipt.digest) return false; }
    catch { /* Repair a missing or damaged download. */ }
  }

  const stage = fs.mkdtempSync(path.join(dir, '.incoming-'));
  try {
    const archive = path.join(stage, 'download.zip');
    await fast.download({dest:archive, urls:bases.map(base => base + '/' + format.objectKey(entry)),
      size:entry.size, sha256:entry.sha256, signal:AbortSignal.any([signal, AbortSignal.timeout(120000)]),
      fetch:(url, init) => fetcher(url, {...init, redirect:'error', credentials:'omit'})});
    const bytes = loader.regularFile(stage, 'download.zip', entry.size);
    if (bytes.length !== entry.size || format.hash(bytes) !== entry.sha256) throw Error('HASH_MISMATCH');
    const digest = await unpack(bytes, stage, entry, app, keys, capabilities);
    signal.throwIfAborted();
    loader.updateState(dir, state => {
      current(state, revision, entry);
      const parent = loader.directory(dir, engine, true), dest = path.join(parent, version);
      const existing = loader.directory(parent, version);
      let previous;
      if (existing) {
        try { previous = loader.verify(dir, engine, version, app, keys).digest; } catch { /* Repair a damaged copy. */ }
        if (previous && previous !== digest) throw Error('VERSION_CONFLICT');
      }
      if (!previous) {
        const bad = path.join(stage, '.damaged');
        if (existing) fs.renameSync(dest, bad);
        try { fs.renameSync(path.join(stage, engine, version), dest); }
        catch (error) { if (existing) fs.renameSync(bad, dest); throw error; }
      }
      state.$feed.files[format.tag(entry)] = {sha256:entry.sha256, digest};
    });
    return true;
  } finally { fs.rmSync(stage, {recursive:true, force:true}); }
}

// capabilities: only tests narrow it, to stand in for an older MeguLit.
async function sync(root, {app = format.appVersion(root), keys = format.keys, bases = mirrors, fetcher = fetch,
                           signal = new AbortController().signal, capabilities} = {}) {
  if (!format.validApp(app)) return {state:'skipped', reason:'APP_VERSION'};
  let dir, catalog, lastError;
  // No library lookup. Every client on the same app version receives the same set of compatible releases.
  for (const base of fast.orderSources(bases)) {
    signal.throwIfAborted();
    try {
      const value = await fetchCatalog(base + '/' + format.catalogName + '?app=' + encodeURIComponent(app), fetcher,
        AbortSignal.any([signal, AbortSignal.timeout(12000)]));
      format.checkCatalog(value, keys);
      dir = loader.storeDir(root, true);
      acceptCatalog(dir, value);
      catalog = value;
      break;
    } catch (error) { lastError = error; }
  }
  if (!catalog) return {state:'error', reason:errorCode(lastError)};
  const selected = new Map(), early = loader.channel(root).test;
  for (const entry of catalog.entries) {
    if (entry.revoked || format.compareApp(app, entry.minApp) < 0 || format.compareApp(app, entry.maxApp) > 0) continue;
    if (entry.channel === 'test' && !early) continue;
    const scope = format.scope(entry), prev = selected.get(scope);
    if (!prev || packs.semverCompare(entry.version, prev.version) > 0) selected.set(scope, entry);
  }
  const installed = [], skipped = [];
  // Launches judge withdrawals and channels by this protected copy (adapt-components.cjs trustedCatalog).
  try { loader.keepCatalog(root, catalog, keys); } catch { skipped.push({reason:'CATALOG_STORE'}); }
  try { removeWithdrawn(root, dir, keys); } catch (error) { skipped.push({reason:errorCode(error)}); }
  for (const entry of selected.values()) {
    signal.throwIfAborted();
    try { if (await install(dir, catalog.revision, entry, {app, keys, bases, fetcher, signal, capabilities})) installed.push(format.tag(entry)); }
    catch (error) { skipped.push({package:format.tag(entry), reason:errorCode(error)}); }
  }
  return {state:'ok', installed, skipped};
}

// The Seed owns the wake-ups. Unpacking must not stall game launch on the service thread.
function refresh(root, signal) {
  if (signal.aborted || require('../core/owner-tests.cjs').privateMode(root)) return Promise.resolve();
  return new Promise(resolve => {
    const worker = new Worker(__filename, {workerData:{job:'adapt-component-feed', root}});
    const stop = () => worker.postMessage('stop');
    signal.addEventListener('abort', stop, {once:true});
    worker.on('error', () => loader.report(root, {event:'sync', reason:'WORKER'}));
    worker.once('exit', () => { signal.removeEventListener('abort', stop); resolve(); });
    worker.unref();
  });
}
if (!isMainThread && workerData?.job === 'adapt-component-feed') {
  const owner = new AbortController(), root = workerData.root;
  parentPort.on('message', () => owner.abort());
  sync(root, {signal:owner.signal}).then(result => {
    if (result.state === 'error') loader.report(root, {event:'sync', reason:result.reason});
    for (const skip of result.skipped || []) loader.report(root, {event:'skip', ...skip});
  }).catch(error => { if (!owner.signal.aborted) loader.report(root, {event:'sync', reason:errorCode(error)}); })
    .finally(() => parentPort.close());
}
module.exports = {sync, refresh};
