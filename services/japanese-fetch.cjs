// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),fsp=fs.promises,path=require('node:path'),crypto=require('node:crypto');
const {space,unpack}=require('./remote-games/install.cjs');
const {failure}=require('./remote-games/failure.cjs');
const {archive}=require('./remote-games/paths.cjs');
const connections=require('./remote-connections.cjs');
const catalog=require('./japanese-catalog.cjs');
const fast=require('../core/fast-download.cjs');
const importer=require('../core/japanese-import-original.cjs');
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
async function hash(file) {
  const h=crypto.createHash('sha256');
  for await (const b of fs.createReadStream(file)) h.update(b);
  return h.digest('hex');
}
async function validateSource(row,source,candidate) {
  const dir=path.dirname(row.executable),base=path.parse(row.executable).name;
  if (await hash(row.executable)!==candidate.exeSha256) throw Error('JP_RELEASE_CHANGED');
  const script=require('./original-text.cjs');
  const root=importer._internal.matchRoot(source,dir,1);
  if (!root) throw Error('JP_RELEASE_MISMATCH');
  const here=script.locate(dir,base,row.executable),there=script.locate(root,base);
  if (!there || !here || here.engine!==there.engine || candidate.engine && here.engine!==candidate.engine) throw Error('JP_ENGINE_MISMATCH');
  const incoming=script.readScript(there);
  const lines=incoming.lines.filter(x=>x?.trim().length>=4);
  if (lines.length<3 || lines.filter(script.japaneseLine).length<lines.length/2) throw Error('JP_NO_JAPANESE');
  // A local command cannot establish a release match by echoing the supplied identity.
  if (candidate.source!=='catalog' && !script.align(script.readScript(here),incoming).reliable) throw Error('JP_RELEASE_MISMATCH');
  const preview=await importer.preview(dir,root,row.executable,{dataOnly:true});
  if (preview.state!=='preview'||!preview.changes||preview.remove.length) throw Error('JP_UNSAFE_DATA');
  const checks=[];
  for (const r of [...preview.add,...preview.replace]) checks.push([r.file,await hash(path.join(root,r.file))]);
  for (const r of [...preview.remove,...preview.replace]) checks.push([r.file,await hash(path.join(dir,r.file))]);
  const {root:unused,...summary}=preview;
  return {root,summary,stamp:digest(JSON.stringify([summary,checks]))};
}
/* 2026-12-14 一键换成日文原版: the sites the site file index reads (source-config.cjs: indexes from the user's local packs). A game site (a patch
   site is not one) is searched with the work's names, Japanese-script names first; a row counts only when the site files it
   under a section it marks as the Japanese original (the row's tags, from the index reader), and only a single-file archive, since one file is downloaded.
   Searched only when the user asked for this in the window (request.sites) after the third-party notice; whether the archive
   really is this release in Japanese is decided by validateSource after the download, as for every other source. */
async function siteRows(root,row,original,signal) {
  if (!new (require('./remote-games/sites.cjs').Sites)(root).accepted()) throw connections.error('CONSENT');
  const {provider}=require('./remote-games/providers.cjs'),{searchSource}=require('./remote-games/search.cjs'),{volume}=require('./remote-games/volumes.cjs');
  const japanese=s=>/[぀-ヿ]/.test(s)?1:0;
  const names=[...new Set([original.vndbTitle,row.title,...(Array.isArray(original.titleAliases)?original.titleAliases:[])]
    .map(s=>String(s||'').trim()).filter(s=>s.length>=2))].sort((a,b)=>japanese(b)-japanese(a)).slice(0,3);
  const rows=[];
  for (const site of require('./source-config.cjs').current.indexes.filter(s=>!s.driver)) {
    const address='https://'+site.hosts[0]+site.root,source=await provider({protocol:'site-index',address,auth:'none'},signal);
    if (source.patch) continue;
    for (const name of names) {
      const found=(await searchSource(source,site.id,name)).filter(r=>{
        const file=r.path.slice(r.path.lastIndexOf('/')+1),v=volume(file);
        return r.tags.some(t=>t.kind==='original') && (!v||v.end);
      });
      for (const r of found.slice(0,10)) rows.push({site:site.id,address,path:r.path,name:r.path.slice(r.path.lastIndexOf('/')+1),size:r.size,release:r.version});
      if (found.length) break;
    }
  }
  return rows;
}
async function find(root,row,db,options={}) {
  const original=JSON.parse(row.original||'{}'),dir=path.dirname(row.executable);
  const vndbId=require('./game-metadata.cjs').workId(root,row,original);
  const exeSha256=await hash(row.executable);
  const info=require('../core/japanese-absence.cjs').inspect(root,db,row);
  const candidates=[],sources=[];
  const add=entry=>candidates.push({...entry,exeSha256,candidateId:crypto.randomUUID()});
  const collect=async (source,read)=>{
    try {
      const rows=await read();
      for (const entry of rows) add({...entry,source,trust:['agent','sites'].includes(source)?'unverified':'high'});
      sources.push({source,count:rows.length,...(!rows.length?{reasonCode:'no_match'}:{})});
    } catch(e) { sources.push({source,...failure(root,e)}); }
  };
  const local=require('./cn-version-guide.cjs').scanRestore(dir,row.executable).found;
  await collect('local',()=>local.filter(f=>['package','nearby','backup-folder'].includes(f.kind)&&f.path).map(f=>({kind:f.kind,file:f.dir||f.path,name:path.basename(f.dir||f.path)})));
  if (info.evidence.includes('steam-language-pack')) sources.push({source:'steam',action:'jp_restore_steam'});
  const pending=[];
  if (vndbId) {
    const matching=list=>list.filter(p=>p.vndbId===vndbId && p.exeSha256===exeSha256);
    pending.push(collect('catalog',async()=>matching((await catalog.load(root,options.network)).packages)));
    pending.push(collect('agent',async()=>matching(await catalog.agent(root,{title:row.title,vndbId,release:info.release}))));
  }
  for (const lib of connections.list(root,['alist','webdav','http-index','smb'])) {
    pending.push(collect(lib.id,async()=>{
      const source=await require('./remote-games/providers.cjs').provider(connections.load(root,lib.id),AbortSignal.timeout(10000));
      const rows=[],stream=source.search?source.search('/',row.title):source.list('/');
      for await (const item of stream) {
        if (!item.dir && archive(item.name) && item.name.toLowerCase().includes(row.title.toLowerCase())) rows.push({libraryId:lib.id,path:item.path,name:item.name,size:item.size});
        if (rows.length===20) break;
      }
      return rows;
    }));
  }
  if (options.sites) pending.push(collect('sites',()=>siteRows(root,row,original,AbortSignal.timeout(30000))));
  await Promise.all(pending);
  /* a trusted source wins; with none, a single Japanese original archive from the list entries is preselected (checked after the download) */
  const trusted=candidates.filter(c=>c.trust==='high'),pick=trusted.length?trusted:candidates.filter(c=>c.source==='sites');
  return {candidates,sources,info,local,selectedId:pick.length===1?pick[0].candidateId:null};
}
async function prepare(root,row,job,signal) {
  const c=job.candidate,dir=job.dir;
  await fsp.mkdir(dir,{recursive:true});
  let file=c.file;
  if (!file) {
    let remote;
    if (c.libraryId || c.address) {
      if (c.address && !new (require('./remote-games/sites.cjs').Sites)(root).accepted()) throw connections.error('CONSENT');
      const config=c.libraryId?connections.load(root,c.libraryId):{protocol:'site-index',address:c.address,auth:'none'};
      const source=await require('./remote-games/providers.cjs').provider(config,signal);
      remote=await source.file(await require('./remote-games/downloads.cjs').findItem(source,c.path));
    }
    const dest=path.join(dir,digest(c.sha256||(c.libraryId||c.address)+c.path)+'.'+(c.format||path.extname(c.name).slice(1)));
    const size=remote?.size??c.size;
    const part=dest+'.part';
    await space(dir,size-fast.savedBytes(part,size));
    job.state={status:'downloading',total:size,received:0,speed:0,eta:null};
    const start=Date.now(),offset=fast.savedBytes(part,size);
    const fetch=remote?.fetch||((url,opts)=>connections.client({address:url,auth:'none',publicOnly:true}).stream(url,opts));
    if (!c.sha256 || !fs.existsSync(dest) || await hash(dest)!==c.sha256) {
      await fast.download({urls:remote?[remote.url]:c.urls,size,sha256:c.sha256||remote?.sha256,part,dest,signal,fetch,
        connections:1,maxConnections:1,endgame:false,onProgress:({received})=>{
          const speed=Math.max(0,Math.round((received-offset)*1000/Math.max(1,Date.now()-start)));
          Object.assign(job.state,{received,speed,eta:speed?Math.ceil((size-received)/speed):null});
        }});
    }
    file=dest;
  }
  signal.throwIfAborted();
  job.state={status:'verifying'};
  if (c.sha256 && await hash(file)!==c.sha256) throw Error('HASH_MISMATCH');
  if (!(await fsp.stat(file)).isDirectory()) {
    job.state={status:'extracting'};
    const out=path.join(dir,'files');
    await fsp.rm(out,{recursive:true,force:true}); await fsp.mkdir(out);
    await unpack(file,path.basename(file),out,signal);
    file=out;
  }
  signal.throwIfAborted();
  job.state={status:'verifying'};
  const {root:source,summary,stamp}=await validateSource(row,file,c);
  signal.throwIfAborted();
  Object.assign(job,{source,stamp,state:{status:'preview',preview:summary}});
}
function state(job) {
  return job?{...job.state,source:job.candidate.source,candidateId:job.candidate.candidateId}:{status:'idle'};
}
class FetchJobs {
  constructor(root) { this.root=root; this.jobs=new Map(); this.options=new Map(); }
  async stop() {
    for (const j of this.jobs.values()) j.ac?.abort();
    await Promise.allSettled([...this.jobs.values()].map(j=>j.running));
  }
  async list(db) {
    const jobs=[],cache=path.join(this.root,'cache','jp-fetch');
    const saved=new Set(fs.existsSync(cache)?fs.readdirSync(cache):[]);
    if (!saved.size&&!this.jobs.size) return {jobs};
    for (const row of db.prepare('SELECT id,title FROM games WHERE removed_at IS NULL').all()) {
      const id=String(row.id);
      if (!this.jobs.has(id)&&!saved.has(digest(id))) continue;
      try {
        const status=await this.handle(db,row,{action:'jp_fetch_status'});
        if (status.status!=='idle'&&status.status!=='cancelled') jobs.push({...status,id,gameId:id,title:row.title});
      } catch(e) {
        jobs.push({id,gameId:id,title:row.title,status:'error',...failure(this.root,e)});
      }
    }
    return {jobs};
  }
  async handle(db,row,request,dispatch) {
    const root=this.root,id=String(row.id),op=request.action.slice('jp_fetch_'.length);
    const dir=path.join(root,'cache','jp-fetch',digest(id)),save=path.join(dir,'job.json');
    if (op==='absence') return require('../core/japanese-absence.cjs').inspect(root,db,row);
    if (op==='find') {
      const result=await find(root,row,db,{sites:request.sites===true});
      this.options.set(id,result.candidates);
      return {...result,candidates:result.candidates.map(({urls,file,...publicInfo})=>publicInfo)};
    }
    let job=this.jobs.get(id);
    if (!job && fs.existsSync(save)) {
      const candidate=JSON.parse(fs.readFileSync(save,'utf8'));
      if (candidate.urls) catalog.validate({version:1,packages:[candidate]});
      job={dir,candidate,state:{status:'paused'}};
      this.jobs.set(id,job);
    }
    if (op==='status') return state(job);
    if (job?.cancelling || job?.state.status==='deploying') throw Error('JP_BUSY');
    if (op==='pause'||op==='cancel') {
      if (job?.state.status==='done') return state(job);
      if (!job) return state(job);
      job.cancelling=op==='cancel';
      try {
        job.ac?.abort();
        await job.running;
        if (job.cancelling) {
          // Only the hashed per-game cache is owned here. A selected local archive may live elsewhere.
          await fsp.rm(dir,{recursive:true,force:true,maxRetries:3});
          job.state={status:'cancelled',...failure(root,Error('HOSTED_CANCELLED'))};
        }
      } catch(e) { job.state={status:'error',...failure(root,e)}; }
      finally { job.cancelling=false; }
      return state(job);
    }
    if (job?.running) throw Error('JP_BUSY');
    if (op==='restore') { const restored=await dispatch('jp_restore_undo'); this.jobs.delete(id); return restored; }
    if (op==='start') {
      const candidate=this.options.get(id)?.find(c=>c.candidateId===request.candidateId);
      if (!candidate) throw Error('JP_CANDIDATE_MISSING');
      job={dir,candidate,state:{status:'checking'}};
      this.jobs.set(id,job);
      fs.mkdirSync(dir,{recursive:true});
      fs.writeFileSync(save,JSON.stringify(candidate));
    }
    if (!job || job.state.status==='cancelled') throw Error('JP_JOB_MISSING');
    if (op==='start'||op==='resume') {
      const ac=new AbortController(); job.ac=ac;
      /* paused keeps the partial download to resume; a failure removes what was downloaded and unpacked (the per-game cache only:
         a local archive the user chose lives elsewhere), so nothing half done stays behind. Trying again starts from the beginning. */
      job.running=prepare(root,row,job,ac.signal).catch(async e=>{
        if (ac.signal.aborted) { job.state={status:'paused'}; return; }
        job.state={status:'error',...failure(root,e)};
        /* a file still held (a virus scan) stays for the next try; the failure above is what the player is told, and nobody waits here */
        await fsp.rm(dir,{recursive:true,force:true,maxRetries:3}).catch(error=>console.warn('japanese fetch cleanup',error.code));
      }).finally(()=>{job.running=null; job.ac=null;});
      return state(job);
    }
    if (op==='apply' && request.confirmed===true && job.state.status==='preview') {
      job.state={status:'deploying'};
      try {
        const check=await validateSource(row,job.source,job.candidate);
        if (job.stamp!==check.stamp) throw Error('JP_SOURCE_CHANGED');
        const result=await dispatch('jp_import_apply',job.source);
        job.state={status:'done',result};
      } catch(e) { job.state={status:'error',...failure(root,e)}; }
      /* the Japanese files are now in the game folder and the originals in its .megulit-japanese-import backup, which is all undo
         needs: the downloaded archive and its unpacked copy go either way (after a failure the game files were rolled back) */
      await fsp.rm(dir,{recursive:true,force:true,maxRetries:3});
      return state(job);
    }
    throw Error('JP_CONFIRM_REQUIRED');
  }
}
module.exports={FetchJobs,find,validateSource,prepare};
