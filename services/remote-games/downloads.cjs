// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs'), fsp = fs.promises, path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const {failure}=require('./failure.cjs');
const volumes = require('./volumes.cjs');
const fast = require('../../core/fast-download.cjs');
const { error } = require('../remote-connections.cjs');
const { archive, remotePath, nameOK } = require('./paths.cjs');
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
function localVolumes(file) {
  const name=path.basename(file);
  if (!volumes.volume(name)) return [];
  return fs.readdirSync(path.dirname(file),{withFileTypes:true})
    .filter(e=>e.isFile() && volumes.siblings(e.name,name)).map(e=>({name:e.name}));
}
function extractionProgress(j,sizes) {
  j.volume=1; j.volumes=sizes.length;
  if (sizes.length<2) return;
  // ZIP's central directory (.zip) opens first, but its bytes follow .z01, .z02, ...
  if (/\.zip$/i.test(j.name)) sizes.push(sizes.shift());
  return percent=>{ j.volume=Math.max(j.volume,volumes.volumeAt(sizes,percent)); };
}
/* free bytes on the drive the downloads go to (the folder may not exist yet: its nearest existing parent) */
function freeBytes(directory) {
  try {
    let at=directory;
    while (!exists(at)&&path.dirname(at)!==at) at=path.dirname(at);
    const s=fs.statfsSync(at); return Number(s.bavail)*Number(s.bsize);
  } catch { return null; }
}
function jobDirectory(j) {
  return finished(j.status)||j.step==='deploy'&&j.final&&exists(j.final) ? j.final : j.stage;
}
function publicJob(j) {
  const { id, name, status, received, total, reason, gameId } = j;
  const speed=status==='downloading'?Math.round(j.rate||0):0;
  return { ...j.failure,speed,eta:speed?Math.ceil(Math.max(0,total-received)/speed):null,id, name, status, received, total, reason, libraryId:j.source, sourceUrl:j.sourceUrl||null,
    directory:finished(status)?j.final:undefined, step:j.step, volume:j.volume||0, volumes:j.volumes||0, volumeEstimated:j.volumes>1, gameId, cover:j.cover||'', work:j.work||'' };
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
async function inventory(source, top, signal, group=[top]) {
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
  if (!top.dir) { for (const item of group) await add(item,item.name); }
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

/* a browser download lands in the browser's folder; the job takes it into its own stage (another drive: copy, then delete) */
async function move(from,to) {
  try { await fsp.rename(from,to); }
  catch (e) { if (e.code!=='EXDEV') throw e; await fsp.copyFile(from,to); await fsp.rm(from,{force:true}); }
}

/* a re-download back into the game's own folder: what is missing is filled in, what is still there stays as it is (saves and the
   user's own files are never overwritten); the rest of the new copy goes away with the stage */
function installationFolder(job,dir) {
  const base=localDirectory(job.base),stem=volumes.title(job.name),name=path.basename(dir);
  if (path.dirname(dir)!==base || (name!==stem && (!name.startsWith(stem) || !/^ \(\d+\)$/.test(name.slice(stem.length))))) throw error('DESTINATION');
  const stat=fs.lstatSync(dir,{throwIfNoEntry:false});
  if (stat && (!stat.isDirectory() || stat.isSymbolicLink() || path.dirname(fs.realpathSync(dir))!==fs.realpathSync(base))) throw error('DESTINATION');
}
async function fillIn(from,to) {
  await fsp.mkdir(to,{recursive:true});
  const folder=await fsp.lstat(to);
  if (!folder.isDirectory() || folder.isSymbolicLink()) throw error('DESTINATION');
  for (const entry of await fsp.readdir(from,{withFileTypes:true})) {
    const src=path.join(from,entry.name), dst=path.join(to,entry.name), there=fs.lstatSync(dst,{throwIfNoEntry:false});
    if (there?.isSymbolicLink() || entry.isSymbolicLink()) throw error('DESTINATION');
    if (entry.isDirectory()) {
      if (there && !there.isDirectory()) throw error('DESTINATION');
      await fillIn(src,dst);
    } else if (!there && entry.isFile()) {
      await fsp.copyFile(src,dst,fs.constants.COPYFILE_EXCL);
    }
  }
}

class Downloads {
  constructor(root, openSource, onAdded = () => {}, {extractOnly=false,siteOf=()=>'',follow=null}={}) {
    this.extractOnly=extractOnly; this.follow=follow;
    /* downloads begun in the built-in window (site-browser.cjs) and the archive password a site writes next to a resource:
       memory only, like typed passwords */
    this.adopted=new Map(); this.hints=new Map();
    this.root = root; this.openSource = openSource; this.onAdded = onAdded; this.siteOf = siteOf;
    this.folder = path.join(root, 'data', 'remote-game-downloads');
    fs.mkdirSync(this.folder, { recursive:true });
    this.stateFile = path.join(this.folder, 'jobs.json');
    const state = exists(this.stateFile) ? JSON.parse(fs.readFileSync(this.stateFile,'utf8')) : {};
    this.destination = localDirectory(state.destination || path.join(root,'games'));
    this.jobs = state.jobs || [];
    this.completed = state.completed || {};
    for (const j of this.jobs) if (!finished(j.status) && !['paused','error'].includes(j.status)) j.status = 'paused';
    this.passwords = new Map();
    this.running = null; this.stopping = false;
  }
  save() { saveJSON(this.stateFile, { destination:this.destination, jobs:this.jobs, completed:this.completed }); }
  state() { return { destination:this.destination, free:freeBytes(this.destination), jobs:this.jobs.map(publicJob) }; }
  /* the queue runs oldest first (pump takes the last queued job): 'up' runs a queued job one earlier, 'down' one later, 'first' next */
  move(id,to) {
    const j=this.jobs.find(x=>x.id===id&&x.status==='queued');
    if (!j) throw error('MISSING');
    const queued=this.jobs.filter(x=>x.status==='queued'), i=queued.indexOf(j);
    const k={ up:i+1, down:i-1, first:queued.length-1 }[to];
    if (k===undefined) throw error('FORMAT');
    const target=queued[k];
    if (!target||target===j) return this.state();
    this.jobs.splice(this.jobs.indexOf(j),1);
    const at=this.jobs.indexOf(target);
    this.jobs.splice(k>i?at+1:at,0,j);
    this.save(); return this.state();
  }
  async openDirectory(id) {
    const job=this.jobs.find(j=>j.id===id);
    if (!job) throw error('MISSING');
    const dir=jobDirectory(job);
    if (!dir) throw error('MISSING');
    try {
      const base=localDirectory(job.base);
      if (dir===job.stage) {
        if (!ownedStage(job)) throw error('MISSING');
      } else {
        if (dir!==job.final) throw error('DESTINATION');
        installationFolder(job,dir);
      }
      const stat=fs.lstatSync(dir),real=fs.realpathSync(dir);
      if (!stat.isDirectory()||stat.isSymbolicLink()||path.dirname(real)!==fs.realpathSync(base)) throw error('DESTINATION');
      await require('../../core/explorer.cjs').open(real);
      return {opened:true};
    } catch(e) { if (e.message==='OPEN_FAILED') throw e; throw error(e.code==='ENOENT'||e.message==='HOSTED_MISSING'?'MISSING':'DESTINATION'); }
  }
  setDestination(value) { this.destination = localDirectory(value); this.save(); return this.state(); }
  local(file,password,site) {
    const archivePath=localDirectory(file);
    const name=path.basename(archivePath);
    if ((!archive(name)&&!volumes.volume(name)) || !fs.statSync(archivePath,{throwIfNoEntry:false})?.isFile()) throw error('FORMAT');
    const files=localVolumes(archivePath);
    const first=files.find(f=>volumes.visible(f))?.name||name;
    return this.start('local','/'+first,{local:path.join(path.dirname(archivePath),first),password,site});
  }
  async select(id,executable) {
    const j=this.jobs.find(x=>x.id===id&&x.status==='unrecognized');
    if (!j || typeof executable!=='string' || !/\.exe$/i.test(executable)) throw error('MISSING');
    const real=await fsp.realpath(localDirectory(executable)), rel=path.relative(await fsp.realpath(j.final),real);
    if (path.isAbsolute(rel)||rel.startsWith('..'+path.sep)||!(await fsp.stat(real)).isFile()) throw error('PATH');
    j.gameId=await register(this.root,j.final,volumes.title(j.name),real);
    if (!j.gameId) throw error('MISSING');
    if (j.stage && ownedStage(j)) await fsp.rm(j.stage,{recursive:true,force:true});
    delete j.stage; delete j.failure; j.step='done'; j.status='done'; this.save(); this.onAdded(j.gameId); return publicJob(j);
  }
  existing(source,key,local) {
    const job=this.jobs.find(j=>j.source===source && j.key===key && j.local===local && (!finished(j.status)||exists(j.final)));
    if (job) return job;
    const prior=this.completed[hash(JSON.stringify([source,key,local]))];
    return prior && exists(prior.final)?prior:null;
  }
  /* the finished download a game came from (the 下载 panel may have let it go: completed keeps it) */
  origin(gameId) {
    if (!gameId) return null;
    return [...this.jobs,...Object.values(this.completed)].find(j=>j.gameId===gameId && j.status==='done' && j.final && j.source && j.source!=='browser' && !j.local) || null;
  }
  /* 2026-12-19 店主：游戏文件丢了，用原来的下载来源重新下载，装回原位置。The same source and file as before, into the folder the
     game was installed in, for the same game (no new library entry) */
  redownload(gameId,exe) {
    const o=this.origin(gameId);
    if (!o) throw error('MISSING');
    installationFolder(o,o.final);
    const busy=this.jobs.find(j=>j.into===o.final && !finished(j.status));
    if (busy) return publicJob(busy);
    const j={ id:randomUUID(), source:o.source, key:o.key, site:o.site, name:o.name, base:o.base, status:'queued', received:0, total:0, into:o.final, relink:gameId, program:path.relative(o.final,exe) };
    if (o.cover) j.cover=o.cover;
    if (o.work) j.work=o.work;
    this.jobs.unshift(j); this.save(); this.pump(); return publicJob(j);
  }
  start(source, key, {local,password,site,install=false,cover,work}={}) {
    key = remotePath(key);
    if (key === '/') throw error('PATH');
    const existing = this.existing(source,key,local);
    if (existing) return publicJob(existing);
    const j = { id:randomUUID(), source, key, local, site, name:path.posix.basename(key), base:install?path.join(this.root,'games'):this.destination, status:'queued', received:0, total:0 };
    /* the work the user picked, so the 下载 panel shows its cover and name instead of a file name (only a web image is kept) */
    if (/^https?:\/\//i.test(String(cover||''))) j.cover=String(cover).slice(0,2048);
    if (typeof work==='string' && work.trim()) j.work=work.trim().slice(0,200);
    if (password) this.passwords.set(j.id,password);
    this.jobs.unshift(j); this.save(); this.pump(); return publicJob(j);
  }
  /* a download the user started in the built-in window with no job waiting for it: a job of its own, same steps as any other */
  adopt(capture) {
    const name=nameOK(capture.name)?capture.name:'download';
    const j={ id:randomUUID(), source:'browser', key:'/'+name, name, base:this.destination, status:'queued', received:0, total:0 };
    this.adopted.set(j.id,capture);
    this.jobs.unshift(j); this.save(); this.pump(); return publicJob(j);
  }
  pump() {
    if (this.running || this.stopping) return;
    const j = this.jobs.findLast(j => j.status === 'queued');
    if (!j) return;
    const ac = new AbortController();
    delete j.failure; j.step=j.local?'extract':'download'; j.volume=j.volumes=0; j.status = 'checking'; j.reason = '';
    const done = this.run(j, ac.signal).catch(e => {
      if (finished(j.status)) return;
      const step = j.status;
      j.status = ac.signal.aborted ? 'paused' : 'error';
      if (!ac.signal.aborted) j.failure=failure(this.root,e,[j.stage,j.final,j.base]);
      const code = [e.message,e.last?.message,e.code].find(v => /^HOSTED_[A-Z]+$/.test(v));
      j.reason = ac.signal.aborted ? '' : code || (e.code === 'ENOSPC' ? 'HOSTED_SPACE' : 'HOSTED_TRANSFER');
      // Yui's fault journal: the reason, the step it stopped at, the source and the raw error, for the log package (services/yui.cjs)
      if (!ac.signal.aborted) { let site = ''; try { site = this.siteOf(j.source); } catch {} require('../yui.cjs').downloadFailure(this.root, { reasonCode:j.failure?.reasonCode, stage:step, site, rawError:[j.reason,e.code,e.last?.message,e.message].filter(Boolean).join(' '), game:{ title:j.name } }); }
    }).finally(() => { this.passwords.delete(j.id); this.running = null;
      /* the drive the download filled is often this one too: the queue goes on in memory and is written at its next change */
      try { this.save(); } catch (e) { console.warn('download queue not saved', e.code); }
      this.pump(); });
    this.running = { j, ac, done };
  }
  async action(id, op, password) {
    const j = this.jobs.find(x => x.id === id);
    if (!j) throw error('MISSING');
    if (op==='cancel'&&!finished(j.status)) {
      await this.action(id,'pause'); if (finished(j.status)) return this.state(); j.status='error'; j.reason='HOSTED_CANCELLED'; j.failure=failure(this.root,Error(j.reason));
    } else if (op === 'pause') {
      if (this.running?.j === j) { this.running.ac.abort(); await this.running?.done; }
      else if (j.status === 'queued') j.status = 'paused';
    } else if (op === 'resume' && ['paused','error'].includes(j.status)) {
      if (password) this.passwords.set(j.id,password);
      j.status = 'queued'; this.pump();
    } else if (op === 'dismiss' && (finished(j.status) || ['paused','error'].includes(j.status))) {
      if (j.stage && ownedStage(j)) await fsp.rm(j.stage, { recursive:true, force:true });
      this.passwords.delete(j.id);
      if (j.status==='done' && exists(j.final)) this.completed[hash(JSON.stringify([j.source,j.key,j.local]))]=j;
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
    let stem = volumes.title(j.name);
    const marker = '.megulit-' + j.id;
    // The marker travels with the directory through the rename. After a crash, repeat just the library transaction.
    if (j.into) installationFolder(j,j.into);
    if (j.into || !j.final || !exists(path.join(j.final,marker))) {
      await fsp.mkdir(j.base, { recursive:true });
      localDirectory(await fsp.realpath(j.base));
      if (!j.stage || !ownedStage(j)) {
        j.stage = await fsp.mkdtemp(path.join(j.base,'.megulit-download-'));
        await fsp.writeFile(path.join(j.stage,'.owner'),j.id,{ flag:'wx' }); this.save();
      }
      if (j.local) {
        const out=path.join(j.stage,'files');
        await fsp.rm(out,{recursive:true,force:true}); await fsp.mkdir(out);
        j.status='extracting';
        const files=localVolumes(j.local);
        const ordered=files.length?volumes.ordered(files):[{name:j.name}];
        const first=ordered[0].name;
        const onProgress=extractionProgress(j,ordered.map(f=>fs.statSync(path.join(path.dirname(j.local),f.name)).size));
        const split=files.length>1 || /\.001$/i.test(first);
        await unpack(path.join(path.dirname(j.local),first),first,out,signal,{split,onProgress,site:j.site,password:this.passwords.get(j.id)});
      } else await this.transfer(j,signal);
      stem = volumes.title(j.name);
      const out=path.join(j.stage,'files');
      signal.throwIfAborted();
      if (!j.into) await fsp.writeFile(path.join(out,marker), '', { flag:'wx' }).catch(e => { if (e.code !== 'EEXIST') throw e; });
      if (j.into) {
        installationFolder(j,j.into);
        if (!j.program || path.isAbsolute(j.program) || j.program.split(path.sep).includes('..') || !fs.lstatSync(path.join(out,j.program),{throwIfNoEntry:false})?.isFile()) throw error('NO_EXE');
        await fillIn(out,j.into); j.final=j.into; this.save();
      }
      else {
        let n = 1;
        do {
          j.final = path.join(j.base, n === 1 ? stem : stem+' ('+n+')'); n++;
        } while (exists(j.final));
        this.save();
        await fsp.rename(out, j.final);
      }
    }
    j.status='importing'; j.step='deploy';
    /* a re-download belongs to the game it was for: the files are back where its program is, no new library entry */
    j.gameId=j.relink||(this.extractOnly||j.patch?null:await register(this.root,j.final,stem));
    if (j.gameId || this.extractOnly || j.patch || j.local) {
      if (j.stage && ownedStage(j)) await fsp.rm(j.stage,{recursive:true,force:true});
      delete j.stage;
    }
    if (!j.gameId && !this.extractOnly) j.failure=failure(this.root,Error('HOSTED_NO_EXE'));
    j.status=j.gameId||this.extractOnly?'done':'unrecognized';
    if (j.status==='done') j.step='done';
    this.save();
    if (!j.into) await fsp.rm(path.join(j.final,marker),{force:true});
    if (j.gameId) this.onAdded(j.gameId);
  }
  /* a site read through the built-in browser (site-rules.cjs fetch), or a download the user began in its window (adopt): the
     browser downloads, the job shows its progress, then takes the file and extracts it like any other archive */
  async viaBrowser(j,source,signal) {
    const out=path.join(j.stage,'files'), parts=path.join(j.stage,'parts');
    await fsp.rm(out,{recursive:true,force:true}); await fsp.mkdir(out,{recursive:true}); await fsp.mkdir(parts,{recursive:true});
    if (source?.urlFor) j.sourceUrl=source.urlFor(j.key);
    let got=j.fetched && exists(j.fetched.file) ? j.fetched : null;
    if (!got) {
      j.status='downloading'; j.step='download'; j.received=0; j.total=0; j.rate=0;
      const since=Date.now();
      const onProgress=c=>{
        j.status='downloading'; j.step='download'; j.received=c.received||0; j.total=c.total||c.received||0;
        j.rate=j.received*1000/Math.max(1,Date.now()-since);
        if (nameOK(c.name)) j.name=c.name;
      };
      let taken;
      if (source) taken=await source.fetch(j.key,{signal,onProgress});
      else {
        const capture=this.adopted.get(j.id);
        if (!capture || !this.follow) throw error('EXPIRED');
        taken=await this.follow(capture,{signal,onProgress});
      }
      if (taken.password) this.hints.set(j.id,taken.password);
      const name=nameOK(taken.name)?taken.name:'download', file=path.join(parts,name);
      await move(taken.file,file);
      this.adopted.delete(j.id);
      got=j.fetched={file,name}; j.name=name; this.save();
    }
    signal.throwIfAborted();
    if (archive(got.name)) {
      j.status='extracting'; j.step='extract';
      const onProgress=extractionProgress(j,[fs.statSync(got.file).size]);
      await unpack(got.file,got.name,out,signal,{site:source?.site,onProgress,password:this.passwords.get(j.id)||this.hints.get(j.id)});
    } else await move(got.file,path.join(out,got.name));
  }
  async transfer(j,signal) {
    if (j.source==='browser') return this.viaBrowser(j,null,signal);
    const source = await this.openSource(j.source, signal);
    if (source.browser) return this.viaBrowser(j,source,signal);
    j.patch=!!source.patch;
    if (source.site && source.urlFor) j.sourceUrl=source.urlFor(j.key);
    const group=await volumes.selection(source,j.key), top=group[0];
    if (!top.dir && !archive(top.name) && !/\.exe$/i.test(top.name)) throw error('FORMAT');
    const plan = await inventory(source, top, signal,group);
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
    if (packed) await fsp.mkdir(path.join(parts,'archive'),{recursive:true});
    let allocated = 0;
    for (const file of plan.files) {
      const key = hash(file.item.path);
      file.dest = packed ? path.join(parts,'archive',file.relative) : path.join(out,file.relative);
      file.part = path.join(parts, key + '.part'); file.receipt = path.join(parts, key + '.version');
      const complete = fs.statSync(file.dest,{ throwIfNoEntry:false });
      if (complete?.isFile() && complete.size === file.item.size) allocated += complete.size;
      else allocated += fast.savedBytes(file.part,file.item.size);
    }
    await space(j.stage, Math.max(0,j.total - allocated));
    let completed = 0;
    j.status = 'downloading'; j.rate=0;
    for (const file of plan.files) {
      signal.throwIfAborted();
      j.status='downloading'; j.step='download';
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
        else {
          const since=Date.now(), offset=fast.savedBytes(file.part,remote.size);
          /* a site that takes one connection gets the rest of the file in one request, not one per 4 MiB piece: each request
             is another chance at the shared storage's 503 SlowDown (storage shared by every visitor, 2026-12-14) */
          await fast.download({ ...(source.singleFile?{connections:1,maxConnections:1,endgame:false,segment:Infinity}:{}), urls:[remote.url], dest:file.dest, part:file.part, size:remote.size,
          sha256:remote.sha256, fetch:remote.fetch, signal, china:false,
          onVerify:()=>{ j.step='verify'; },
          onProgress:({received}) => { j.status='downloading'; j.step='download'; j.received = completed + received; j.rate=Math.max(0,received-offset)*1000/Math.max(1,Date.now()-since); } });
        }
      }
      completed += remote.size; j.received = completed;
    }
    signal.throwIfAborted();
    if (packed) {
      j.status = 'extracting'; j.step='extract';
      const onProgress=extractionProgress(j,plan.files.map(f=>f.item.size));
      await fsp.rm(out, { recursive:true, force:true }); await fsp.mkdir(out);
      await unpack(plan.files[0].dest,top.name,out,signal,{site:source.site,onProgress,split:group.length>1||/\.001$/i.test(top.name),password:this.passwords.get(j.id)});
    }
  }
}
module.exports = { Downloads, findItem, inventory, publicJob };
