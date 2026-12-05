// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs'), fsp = fs.promises, path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const fast = require('../../core/fast-download.cjs');
const { error } = require('../remote-connections.cjs');
const { archive, nameOK, remotePath } = require('./paths.cjs');
const { space, checkedTree, unpack, register } = require('./install.cjs');
const finished = status => ['done','unrecognized'].includes(status);
const hash = value => createHash('sha256').update(String(value)).digest('hex');
const exists = file => fs.existsSync(file);
function saveJSON(file, value) {
  const temp = file + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(value)); fs.renameSync(temp, file);
}
function localDirectory(value) {
  if (typeof value !== 'string' || !path.isAbsolute(value) || value.includes('\0') ||
      process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(value)) throw error('DESTINATION');
  return path.resolve(value);
}
function publicJob(j) {
  const { id, name, status, received, total, reason, final, gameId } = j;
  return { id, name, status, received, total, reason, libraryId:j.source, directory:finished(status) ? final : undefined, gameId };
}
function ownedStage(j) {
  const base = localDirectory(j.base);
  if (typeof j.stage !== 'string' || path.dirname(j.stage) !== base || !/^\.megulit-download-[a-z0-9]{6}$/i.test(path.basename(j.stage))) throw error('DESTINATION');
  const stat = fs.lstatSync(j.stage, { throwIfNoEntry:false });
  if (!stat) return false;
  if (!stat.isDirectory() || stat.isSymbolicLink() || fs.readFileSync(path.join(j.stage,'.owner'),'utf8') !== j.id) throw error('DESTINATION');
  return true;
}
async function findItem(source, key) {
  remotePath(key);
  if (key === '/') throw error('PATH');
  for await (const item of source.list(path.posix.dirname(key))) if (item.path === key) return item;
  throw error('MISSING');
}
async function inventory(source, top, signal) {
  const files = [], directories = [], check = checkedTree();
  let total = 0;
  async function add(item, relative) {
    if (!item.dir && item.size == null) {
      const file = await source.file(item);
      item.size = file.size;
    }
    check(relative, item.dir);
    if (item.dir) directories.push({ key:item.path, relative });
    else { files.push({ item, relative }); total += item.size; }
    if (files.length + directories.length > 100000 || !Number.isSafeInteger(total)) throw error('LIMIT');
  }
  if (!top.dir) await add(top, top.name);
  else {
    const descend = async (key, prefix) => {
      for await (const item of source.list(key)) {
        signal.throwIfAborted();
        await add(item, prefix + item.name);
      }
    };
    await descend(top.path, '');
    for (const dir of directories) await descend(dir.key, dir.relative + '/');
  }
  if (!files.length) throw error('EMPTY');
  return { files, directories, total };
}

class Downloads {
  constructor(root, openSource, onAdded = () => {}) {
    this.root = root; this.openSource = openSource; this.onAdded = onAdded;
    this.folder = path.join(root, 'data', 'remote-game-downloads');
    fs.mkdirSync(this.folder, { recursive:true });
    this.stateFile = path.join(this.folder, 'jobs.json');
    const state = exists(this.stateFile) ? JSON.parse(fs.readFileSync(this.stateFile,'utf8')) : {};
    this.destination = localDirectory(state.destination || path.join(root, 'downloads','games'));
    this.jobs = state.jobs || [];
    for (const j of this.jobs) if (!finished(j.status) && !['paused','error'].includes(j.status)) j.status = 'paused';
    this.running = null; this.stopping = false;
  }
  save() { saveJSON(this.stateFile, { destination:this.destination, jobs:this.jobs }); }
  state() { return { destination:this.destination, jobs:this.jobs.map(publicJob) }; }
  setDestination(value) { this.destination = localDirectory(value); this.save(); return this.state(); }
  start(source, key) {
    key = remotePath(key);
    if (key === '/') throw error('PATH');
    const existing = this.jobs.find(j => j.source === source && j.key === key && j.base === this.destination && (!finished(j.status) || exists(j.final)));
    if (existing) return publicJob(existing);
    const j = { id:randomUUID(), source, key, name:path.posix.basename(key), base:this.destination, status:'queued', received:0, total:0 };
    this.jobs.unshift(j); this.save(); this.pump(); return publicJob(j);
  }
  pump() {
    if (this.running || this.stopping) return;
    const j = this.jobs.findLast(j => j.status === 'queued');
    if (!j) return;
    const ac = new AbortController();
    j.status = 'checking'; j.reason = '';
    const done = this.run(j, ac.signal).catch(e => {
      if (finished(j.status)) return;
      j.status = ac.signal.aborted ? 'paused' : 'error';
      const code = [e.message,e.last?.message,e.code].find(v => /^HOSTED_[A-Z]+$/.test(v));
      j.reason = ac.signal.aborted ? '' : code || (e.code === 'ENOSPC' ? 'HOSTED_SPACE' : 'HOSTED_TRANSFER');
    }).finally(() => { this.running = null; this.save(); this.pump(); });
    this.running = { j, ac, done };
  }
  async action(id, op) {
    const j = this.jobs.find(x => x.id === id);
    if (!j) throw error('MISSING');
    if (op === 'pause') {
      if (this.running?.j === j) { this.running.ac.abort(); await this.running?.done; }
      else if (j.status === 'queued') j.status = 'paused';
    } else if (op === 'resume' && ['paused','error'].includes(j.status)) {
      j.status = 'queued'; this.pump();
    } else if (op === 'dismiss' && (finished(j.status) || ['paused','error'].includes(j.status))) {
      if (j.stage && ownedStage(j)) await fsp.rm(j.stage, { recursive:true, force:true });
      this.jobs = this.jobs.filter(x => x !== j);
    }
    this.save(); return this.state();
  }
  async stop() {
    this.stopping = true;
    for (const j of this.jobs) if (j.status === 'queued') j.status = 'paused';
    const active = this.running;
    if (active) { active.ac.abort(); await active.done; }
    this.save();
  }
  async run(j, signal) {
    const title = j.name.replace(/\.(?:7z|zip|rar|exe)$/i,'');
    const stem = nameOK(title) ? title : j.name;
    const marker = '.megulit-' + j.id;
    // The marker travels with the directory through the rename. After a crash, repeat just the library transaction.
    if (!j.final || !exists(path.join(j.final,marker))) {
      await fsp.mkdir(j.base, { recursive:true });
      localDirectory(await fsp.realpath(j.base));
      if (!j.stage || !ownedStage(j)) {
        j.stage = await fsp.mkdtemp(path.join(j.base,'.megulit-download-'));
        await fsp.writeFile(path.join(j.stage,'.owner'),j.id,{ flag:'wx' }); this.save();
      }
      const source = await this.openSource(j.source, signal);
      const top = await findItem(source, j.key);
      if (!top.dir && !archive(top.name) && !/\.exe$/i.test(top.name)) throw error('FORMAT');
      const plan = await inventory(source, top, signal);
      const packed = !top.dir && archive(top.name);
      const out = path.join(j.stage,'files'), parts = path.join(j.stage,'parts');
      const fingerprint = hash(JSON.stringify([plan.directories.map(d => d.relative).sort(),
        plan.files.map(f => [f.relative,f.item.size,f.item.modified]).sort((a,b) => a[0].localeCompare(b[0]))]));
      if (fingerprint !== j.fingerprint) {
        await fsp.rm(out, { force:true, recursive:true }); await fsp.rm(parts, { force:true, recursive:true });
        j.fingerprint = fingerprint; j.received = 0; this.save();
      }
      await fsp.mkdir(out, { recursive:true }); await fsp.mkdir(parts, { recursive:true });
      for (const d of plan.directories) await fsp.mkdir(path.join(out,d.relative), { recursive:true });
      j.total = plan.total;
      let allocated = 0;
      for (const file of plan.files) {
        const key = hash(file.item.path);
        file.dest = packed ? path.join(parts,'archive') : path.join(out,file.relative);
        file.part = path.join(parts, key + '.part'); file.receipt = path.join(parts, key + '.version');
        const complete = fs.statSync(file.dest,{ throwIfNoEntry:false });
        if (complete?.isFile() && complete.size === file.item.size) allocated += complete.size;
        else allocated += fast.savedBytes(file.part,file.item.size);
      }
      await space(j.stage, Math.max(0,j.total - allocated));
      let completed = 0;
      j.status = 'downloading';
      for (const file of plan.files) {
        signal.throwIfAborted();
        const remote = await source.file(file.item);
        if (remote.size !== file.item.size) throw error('CHANGED');
        const version = remote.sha256 || (remote.version && hash(remote.version + '/' + remote.size));
        const previous = exists(file.receipt) ? fs.readFileSync(file.receipt,'utf8') : '';
        const existing = fs.statSync(file.dest,{ throwIfNoEntry:false });
        if (!version || previous !== version || existing && existing.size !== remote.size) {
          for (const own of [file.part,file.part+'.json',file.dest]) await fsp.rm(own, { force:true });
          fs.writeFileSync(file.receipt,version || '');
        }
        if (!exists(file.dest)) {
          if (!remote.size) await fsp.writeFile(file.dest, Buffer.alloc(0), { flag:'wx' });
          else await fast.download({ urls:[remote.url], dest:file.dest, part:file.part, size:remote.size,
            sha256:remote.sha256, fetch:remote.fetch, signal, china:false,
            onProgress:({received}) => { j.received = completed + received; } });
        }
        completed += remote.size; j.received = completed;
      }
      signal.throwIfAborted();
      if (packed) {
        j.status = 'extracting';
        await fsp.rm(out, { recursive:true, force:true }); await fsp.mkdir(out);
        await unpack(plan.files[0].dest, top.name, out, signal);
      }
      signal.throwIfAborted();
      await fsp.writeFile(path.join(out,marker), '', { flag:'wx' }).catch(e => { if (e.code !== 'EEXIST') throw e; });
      let n = 1;
      do {
        j.final = path.join(j.base, n === 1 ? stem : stem+' ('+n+')'); n++;
      } while (exists(j.final));
      this.save();
      await fsp.rename(out, j.final);
    }
    j.status = 'importing';
    j.gameId = await register(this.root, j.final, stem);
    if (j.stage && ownedStage(j)) await fsp.rm(j.stage,{ recursive:true, force:true });
    delete j.stage;
    j.status = j.gameId ? 'done' : 'unrecognized'; this.save();
    await fsp.rm(path.join(j.final,marker),{ force:true });
    if (j.gameId) this.onAdded(j.gameId);
  }
}
module.exports = { Downloads, findItem, inventory, publicJob };
