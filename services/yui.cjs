// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Yui: anonymous failure statistics. Two sources feed it:
   - the desktop session logs, logs/yui/<session>.log ("<ms> <stage>" lines from desktop/src/yui.rs and core/yui-journal.cjs);
   - the fault journal, logs/yui-faults.jsonl (record() below): game launch failures and crashes, hook failures, a game that
     never showed a line, download failures. Each journal line keeps the local context (reason code, site, stage, the raw error,
     the game), scrubbed, for this PC's log packages and the feedback window; none of that leaves the PC by itself.
   What is sent (flush) is only {id, stage, previous, ms}: the failure type, the stage before it, the time since start and an
   anonymous id (HMAC with a key that never leaves this PC), the same four fields as before.
   2026-12-12 (maintainer: yui自动发送故障类型不用显示 默认开启) on by default: no choice on record means on; a reader who turned it
   off ({enabled:false}, from the old feedback checkbox or the settings switch) stays off. The relay groups reports with
   group() (the same function as relay/src/yui.js) into one GitHub issue per group. On this PC: one report per group per
   session, at most PER_GROUP_DAY per group and TOTAL_DAY in all per day; a report that cannot be delivered stays queued and is
   retried with a growing delay, and one the relay refuses never blocks the ones behind it. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const relay=require('./relay-config.cjs');
/* the game-acquire reason codes (services/remote-games/failure.cjs reasonCodes), written with - as in the other stage names */
const DOWNLOAD_REASONS=require('./remote-games/failure.cjs').reasonCodes.map(c=>c.replace(/_/g,'-'));
const LAUNCH_STEPS=['preflight','background-stop','launcher-start','locale-start','process-check','process-start','steam-launcher-wait','steam-restart-wait','window-wait','windows-features','windows-launch','other'];
const DOWNLOAD_STEPS=['checking','downloading','extracting','importing','other'];
const faults=new Set(['instance-failed','runtime-unavailable','hot-reload-failed','desktop-failed','webview-failed','service-failed','service-timeout','service-disconnected','startup-failed','route-failed','frontend-error','frontend-rejection','frontend-rejection-service','frontend-rejection-abort','native-panic','document-timeout','reveal-timeout','game-hook-failed','game-hook-stopped','hook-components-missing',
 'game-launch-failed','game-launch-blocked','game-window-timeout','game-crashed','game-no-text',...DOWNLOAD_REASONS.map(r=>'download-'+r)]);
const stages=new Set([...faults,'native-entry','process-start','runtime-ready','splash-start','webview-build-start','webview-built','service-start','service-replied','document','home-ready','content-painted','notice-open','notice-painted','notice-closed','hot-reload','first-window-ready','window-revealed','closed','service-home-start','service-home-done',
 'game-running',...LAUNCH_STEPS.map(s=>'launch-'+s),...DOWNLOAD_STEPS.map(s=>'download-'+s)]);
/* the stage before a startup fault, coarsened: a frontend error after the home page painted is one problem whatever the
   page was doing, and a different one from an error while the page was still loading */
const PHASE={'native-entry':'boot','process-start':'boot','runtime-ready':'boot','splash-start':'boot','webview-build-start':'webview','webview-built':'webview','document':'webview',
 'service-start':'service','service-replied':'service','service-home-start':'service','service-home-done':'service','home-ready':'page','content-painted':'page','first-window-ready':'page','window-revealed':'page',
 'notice-open':'page','notice-painted':'page','notice-closed':'page','hot-reload':'page','closed':'closed','game-running':'game'};
/* the dedupe key: one GitHub issue per key. Game and hook faults are one problem whatever the launcher was showing (their
   previous stage is the desktop's, noise for them); a launch or download failure is split by the step it stopped at; the
   other faults by the coarse phase of their previous stage. Mirrored in relay/src/yui.js (validation/yui.test.cjs checks). */
function group(stage,previous){
 stage=String(stage||'');previous=String(previous||'');
 if(/^(?:game-(?:hook-failed|hook-stopped|no-text)|hook-components-missing)$/.test(stage))return stage;
 if(/^game-/.test(stage))return stage+':'+(/^launch-/.test(previous)?previous:'launch-other');
 if(/^download-/.test(stage))return stage+':'+(/^download-(?:checking|downloading|extracting|importing)$/.test(previous)?previous:'download-other');
 return stage+':'+(faults.has(previous)?'after-fault':PHASE[previous]||'other');
}
const sessionPattern=/^\d{13}-\d{1,10}$/;
const PER_GROUP_DAY=3,TOTAL_DAY=30,QUEUE_MAX=500,SEEN_MAX=4096,DAY=86400000,JOURNAL='logs/yui-faults.jsonl',JOURNAL_BYTES=256*1024,JOURNAL_KEEP=200;
const stateFile=root=>path.join(root,'data/config/yui.json');
const queueFile=root=>path.join(root,'logs/yui-outbox.json');
const journalFile=root=>path.join(root,JOURNAL);
function read(file){
 try{
  if(fs.statSync(file).size>512*1024)return {};
  const value=JSON.parse(fs.readFileSync(file,'utf8'));
  return value && typeof value==='object' && !Array.isArray(value)?value:{};
 }catch{return {};}
}
function save(file,value){fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=file+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,JSON.stringify(value));fs.renameSync(tmp,file);}
const validGrant=v=>v.enabled===true && /^[a-f0-9]{64}$/.test(v.key) && Number.isSafeInteger(v.since);
/* the reader's choice: false when they turned it off, otherwise on (a missing or half-written file is no choice) */
function choice(root){const v=read(stateFile(root));return v.enabled===false?'off':validGrant(v)&&v.auto!==true?'on':'default';}
function consent(root,now=Date.now()){
 const v=read(stateFile(root));
 if(v.enabled===false)return null;
 if(validGrant(v))return v;
 const grant={enabled:true,since:now,key:crypto.randomBytes(32).toString('hex'),auto:true};
 try{save(stateFile(root),grant);}catch{return null;}
 return grant;
}
const active=new Map();
function setEnabled(root,on){
 if(typeof on!=='boolean')throw Error('INVALID_CHOICE');
 if(on){const v=read(stateFile(root));save(stateFile(root),validGrant(v)?{enabled:true,since:v.since,key:v.key}:{enabled:true,since:Date.now(),key:crypto.randomBytes(32).toString('hex')});}
 if(!on){save(stateFile(root),{enabled:false});active.get(root)?.abort();fs.rmSync(queueFile(root),{force:true});}
 return {enabled:on};
}
function sessions(root,current=process.env.MEGULIT_YUI_SESSION){
 const dir=path.join(root,'logs/yui');let names;try{names=fs.readdirSync(dir);}catch{return [];}
 return names.filter(n=>n.endsWith('.log')&&sessionPattern.test(n.slice(0,-4))).sort().slice(-12).flatMap(name=>{
  const session=name.slice(0,-4),file=path.join(dir,name);let data;
  try{if(fs.statSync(file).size>65536)return [];data=fs.readFileSync(file,'utf8');}catch{return [];}
  /* 2026-11-26 "<ms> ~<stage> <detail>" (desktop yui_detail): the local cause of a frontend fault, for this PC's diagnostics only; flush() reads events, never details */
  const details=data.split('\n').flatMap(line=>{const m=/^(\d{1,12}) ~([a-z-]+) (.{0,240})$/.exec(line.replace(/\r$/,''));return m&&faults.has(m[2])?[{ms:Number(m[1]),stage:m[2],detail:m[3]}]:[];}).slice(0,64);
  const events=data.split('\n').flatMap(line=>{const m=/^(\d{1,12}) ([a-z-]+)$/.exec(line.replace(/\r$/,''));return m && stages.has(m[2])?[{ms:Number(m[1]),stage:m[2]}]:[];}).slice(0,256);
  if(!events.length)return [];
  const terminal=events.at(-1).stage,state=terminal==='closed'?'closed':['desktop-failed','webview-failed','runtime-unavailable','instance-failed','native-panic'].includes(terminal)?'failed':session===current?'running':'interrupted';
  const firstPaint=events.find(e=>e.stage==='content-painted');
  const notice=events.find(e=>e.stage==='notice-open'),noticePaint=events.find(e=>e.stage==='notice-painted');
  const reveal=events.find(e=>e.stage==='window-revealed');
  const slow=!!(firstPaint && firstPaint.ms>=10000 || reveal && reveal.ms>=10000 || notice && noticePaint && noticePaint.ms-notice.ms>=2000);
  return [{session,state,slow,events,...(details.length?{details}:{})}];
 });
}

/* the stage before events[index], skipping repeats of the same fault: ten frontend errors in a row are one problem with one
   previous stage, not one plus nine "after a fault" */
function before(events,index){const stage=events[index].stage;for(let i=index-1;i>=0;i--)if(events[i].stage!==stage)return events[i].stage;return 'native-entry';}
/* ---- the fault journal ---- */
const scrub=text=>{try{return require('./diagnostics.cjs').scrub(String(text??''));}catch{return '';}};
/* a game title is no log line: this PC's user name alone is not replaced in it (services/diagnostics.cjs scrubUser) */
const scrubUser=text=>{try{return require('./diagnostics.cjs').scrubUser(String(text??''));}catch{return '';}};
/* game-acquire's rule for a raw error (no URL, path, share, user@host or credentials): one rule for both */
const redact=text=>{try{return require('./remote-games/failure.cjs').redact(text);}catch{return '';}};
const code=v=>/^[A-Za-z0-9_.:-]{1,80}$/.test(String(v||''))?String(v):'';
/* the site a download failed on, as it may go into a report: the host of a public download site game-acquire knows
   (services/remote-games/site-index.json: the site and its download hosts) or a protocol name; anything else (a NAS, a PC
   on the LAN, a personal DDNS name, an address the user typed) is 'private' */
const PROTOCOLS=new Set(['smb','webdav','alist','http-index','opds','lanraragi','site-index','komga','ftp','sftp','local']);
let publicHosts=null;
function knownHosts(){
 if(publicHosts)return publicHosts;publicHosts=new Set();
 try{for(const s of require('./remote-games/site-index.json'))for(const h of [...(s.hosts||[]),...Object.values(s.downloads||{}).map(u=>{try{return new URL(u).hostname;}catch{return '';}})])if(h)publicHosts.add(h.toLowerCase().replace(/^www\./,''));}catch{}
 return publicHosts;
}
function site(value){
 let host=String(value||'').trim().toLowerCase();if(!host)return '';
 if(PROTOCOLS.has(host))return host;
 if(/^[a-z][a-z0-9+.-]*:\/\//.test(host)){try{host=new URL(host).hostname;}catch{return 'private';}}
 host=host.replace(/^www\./,'').replace(/:\d+$/,'');
 for(const known of knownHosts())if(host===known||host.endsWith('.'+known))return host;
 return 'private';
}
/* the download failure reason: a game-acquire reason code (disk_full) as it is, anything else (HOSTED_SPACE, ENOSPC …) classified
   by game-acquire itself (services/remote-games/failure.cjs reasonOf), never by a table of its own */
function downloadReason(value){
 const raw=String(value||'').trim();if(!raw)return 'unknown';
 const plain=raw.toLowerCase().replace(/_/g,'-');if(DOWNLOAD_REASONS.includes(plain))return plain;
 return require('./remote-games/failure.cjs').reasonOf(Error(raw)).replace(/_/g,'-');
}
/* the launch error (services/bridge.cjs launch) → the fault type; a game that needs the disc, Steam, a licence or a Windows
   feature is blocked, not broken */
function launchFault(message){
 const m=String(message||'');
 if(m==='GAME_PROCESS_EXITED')return 'game-crashed';
 if(m==='GAME_WINDOW_NOT_READY')return 'game-window-timeout';
 if(/^(?:GAME_DISC_REQUIRED|GAME_STEAM_REQUIRED|GAME_DRM_|DIRECTPLAY_REQUIRED|WINDOWS_FEATURE_REQUIRED|STEAM_CONFIRM_ARGS|STEAM_WAITING_USER|STEAM_LAUNCHER_START|RESTART_FROM_OWNER|LAUNCH_BUSY|GAME_ALREADY_RUNNING)/.test(m))return 'game-launch-blocked';
 return 'game-launch-failed';
}
const recent=new Map();
let kick=null,started=new Set();
/* one fault into the journal; → the entry, or null (an unknown type, or the same type and reason within DEBOUNCE_MS) */
const DEBOUNCE_MS=30000;
function record(root,fault={},{now=Date.now()}={}){
 try{
  const type=String(fault.type||'');if(!faults.has(type))return null;
  const reasonCode=code(fault.reasonCode),key=root+'|'+type+'|'+reasonCode;
  if(now-(recent.get(key)||0)<DEBOUNCE_MS)return null;recent.set(key,now);if(recent.size>200)recent.delete(recent.keys().next().value);
  const previous=stages.has(fault.previous)?String(fault.previous):type.startsWith('download-')?'download-other':type.startsWith('game-launch')||['game-crashed','game-window-timeout'].includes(type)?'launch-other':'game-running';
  const game=fault.game&&typeof fault.game==='object'?{title:scrubUser(String(fault.game.title||'').slice(0,120)),engine:code(fault.game.engine)}:null;
  const entry={at:new Date(now).toISOString(),type,previous,ms:Math.max(0,Math.min(86400000,Math.round(Number(fault.ms)||0))),reasonCode,
   site:site(fault.site),stage:String(fault.stage||'').replace(/[^a-z0-9_.-]/gi,'').slice(0,40),rawError:redact(scrub(String(fault.rawError??'').replace(/[\r\n]+/g,' '))).slice(0,400),
   ...(game&&game.title?{game}:{}),session:String(process.env.MEGULIT_YUI_SESSION||'p'+process.pid+'-'+PROCESS_START)};
  const file=journalFile(root);fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.appendFileSync(file,JSON.stringify(entry)+'\n');
  try{if(fs.statSync(file).size>JOURNAL_BYTES){const lines=fs.readFileSync(file,'utf8').split('\n').filter(Boolean).slice(-JOURNAL_KEEP);fs.writeFileSync(file,lines.join('\n')+'\n');}}catch{}
  if(started.has(root)&&!kick){kick=setTimeout(()=>{kick=null;flush(root).catch(()=>{});},2000);kick.unref?.();}
  return entry;
 }catch{return null;}
}
const PROCESS_START=Date.now();
function journal(root,limit=JOURNAL_KEEP){
 let text='';try{if(fs.statSync(journalFile(root)).size>JOURNAL_BYTES*2)return [];text=fs.readFileSync(journalFile(root),'utf8');}catch{return [];}
 return text.split('\n').flatMap(line=>{try{const v=JSON.parse(line);return v&&faults.has(v.type)&&typeof v.at==='string'?[v]:[];}catch{return [];}}).slice(-limit);
}
/* a download failure from any download path (remote games, Japanese data …), for the journal */
function downloadFailure(root,{reasonCode,site:where,stage,rawError,game,ms}={},options){
 const reason=downloadReason(reasonCode||rawError);if(reason==='cancelled')return null;
 const step=String(stage||'').toLowerCase();
 const previous='download-'+(DOWNLOAD_STEPS.includes(step)?step:/check|search|list|plan/.test(step)?'checking':/transfer|fetch|download/.test(step)?'downloading':/extract|unpack|unzip/.test(step)?'extracting':/import|install|register|deploy/.test(step)?'importing':'other');
 return record(root,{type:'download-'+reason,previous,ms,reasonCode:reasonCode||reason,site:where,stage:stage||previous.slice(9),rawError,game},options);
}
/* the latest fault on this PC within maxAge, from the journal or the session logs: what the feedback window says it will attach */
function latest(root,{now=Date.now(),maxAge=3*DAY}={}){
 const own=journal(root,40).at(-1);
 let best=own&&now-Date.parse(own.at)<=maxAge?own:null;
 for(const s of sessions(root))for(const [index,e] of s.events.entries()){
  if(!faults.has(e.stage))continue;const at=Number(s.session.split('-')[0])+e.ms;
  if(now-at>maxAge||best&&Date.parse(best.at)>=at)continue;
  const detail=s.details?.find(d=>d.stage===e.stage&&d.ms===e.ms)?.detail||'';
  best={at:new Date(at).toISOString(),type:e.stage,previous:before(s.events,index),ms:e.ms,reasonCode:'',site:'',stage:'',rawError:scrub(detail).slice(0,400)};
 }
 return best;
}
/* the standard file in every log package (diagnostics.cjs collectAll): what QQ bot reads (reasonCode, siteId, stage, rawError,
   time; see validation/fixtures/qqbot-download-parser.cjs). Download failures only under "downloads", the other faults under
   "faults", so the bot never takes a launch failure for a download one. */
function packageFile(root,{now=Date.now()}={}){
 const entries=journal(root),fromSessions=[];
 for(const s of sessions(root))for(const [index,e] of s.events.entries())if(faults.has(e.stage)){const at=Number(s.session.split('-')[0])+e.ms;if(now-at<=7*DAY)fromSessions.push({time:new Date(at).toISOString(),type:e.stage,previous:before(s.events,index),ms:e.ms,group:group(e.stage,before(s.events,index)),source:'session'});}
 const downloads=entries.filter(e=>e.type.startsWith('download-')).map(e=>({kind:'download-failure',status:'failed',time:e.at,reasonCode:e.reasonCode||e.type.slice(9),siteId:e.site||'',stage:e.stage||e.previous.slice(9),rawError:e.rawError||'',type:e.type,group:group(e.type,e.previous),...(e.game?{game:e.game}:{})}));
 const others=entries.filter(e=>!e.type.startsWith('download-')).map(e=>({time:e.at,type:e.type,previous:e.previous,ms:e.ms,group:group(e.type,e.previous),reasonCode:e.reasonCode,stage:e.stage,rawError:e.rawError,...(e.game?{game:e.game}:{}),source:'journal'}));
 const pick=choice(root);
 return {name:'yui/faults.json',data:JSON.stringify({schema:1,generatedAt:new Date(now).toISOString(),yui:{enabled:pick!=='off',choice:pick},faults:[...fromSessions,...others].sort((a,b)=>a.time<b.time?-1:1).slice(-80),downloads:downloads.slice(-40)},null,2)};
}

/* ---- sending ---- */
const backoff=tries=>Math.min(6*3600000,60000*2**Math.min(tries,9));
function candidates(root,grant,now){
 const out=[];
 for(const {session,events} of sessions(root))for(const [index,e] of events.entries()){
  if(!faults.has(e.stage)||Number(session.split('-')[0])+e.ms<grant.since)continue;
  const previous=before(events,index);
  out.push({id:crypto.createHmac('sha256',grant.key).update(session+'/'+index+'/'+e.stage).digest('hex'),stage:e.stage,previous,ms:Math.min(e.ms,86400000),session,at:Number(session.split('-')[0])+e.ms});
 }
 for(const e of journal(root)){const at=Date.parse(e.at);if(!(at>=grant.since)||now-at>7*DAY)continue;
  out.push({id:crypto.createHmac('sha256',grant.key).update('j/'+e.at+'/'+e.type+'/'+e.session).digest('hex'),stage:e.type,previous:e.previous,ms:e.ms,session:e.session,at});}
 return out.sort((a,b)=>a.at-b.at);
}
async function flush(root,{fetcher=globalThis.fetch,urls,now=Date.now()}={}){
 const grant=consent(root,now);if(!grant || active.has(root))return;
 const controller=new AbortController();active.set(root,controller);
 try{
  const saved=read(queueFile(root)),previous=saved.since===grant.since?saved:{};
  const seen=new Set(Array.isArray(previous.seen)?previous.seen.slice(-SEEN_MAX):[]);
  const sent=Array.isArray(previous.sent)?previous.sent.filter(s=>s&&typeof s.group==='string'&&Number.isSafeInteger(s.at)&&now-s.at<DAY):[];
  const sessionsSeen=new Set(Array.isArray(previous.sessions)?previous.sessions.slice(-2048):[]);
  const pending=new Map();
  const valid=v=>v && /^[a-f0-9]{64}$/.test(v.id)&&faults.has(v.stage)&&stages.has(v.previous)&&Number.isSafeInteger(v.ms)&&v.ms>=0&&v.ms<=86400000;
  for(const v of Array.isArray(previous.pending)?previous.pending.slice(-QUEUE_MAX):[])if(valid(v))pending.set(v.id,{id:v.id,stage:v.stage,previous:v.previous,ms:v.ms,tries:Number.isSafeInteger(v.tries)?v.tries:0,retryAt:Number.isSafeInteger(v.retryAt)?v.retryAt:0});
  let suppressed=Number.isSafeInteger(previous.suppressed)?previous.suppressed:0;
  for(const c of candidates(root,grant,now)){
   if(seen.has(c.id)||!valid(c))continue;seen.add(c.id);
   const key=group(c.stage,c.previous),once=c.session+'|'+key;
   /* rate limit: one per group per session, PER_GROUP_DAY per group and TOTAL_DAY in all per day */
   if(sessionsSeen.has(once)||sent.filter(s=>s.group===key).length>=PER_GROUP_DAY||sent.length>=TOTAL_DAY){suppressed++;continue;}
   sessionsSeen.add(once);sent.push({group:key,at:now});
   pending.set(c.id,{id:c.id,stage:c.stage,previous:c.previous,ms:c.ms,tries:0,retryAt:0});
  }
  const records=[...pending.values()].slice(-QUEUE_MAX);
  const persist=()=>save(queueFile(root),{since:grant.since,pending:records,seen:[...seen].slice(-SEEN_MAX),sent,sessions:[...sessionsSeen].slice(-2048),suppressed});
  persist();
  if(!records.length)return;
  const targets=urls??relay.endpoints(root,'/api/yui');
  for(const r of [...records]){
   if(controller.signal.aborted||consent(root)?.key!==grant.key)break;
   if(r.retryAt>now)continue;
   /* answered: a relay said yes or no to this report (2xx, or a 4xx refusal); a 5xx or no answer tries the next relay */
   let ok=false,answered=false,limited=false;
   for(const url of targets){
    try{const res=await fetcher(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:r.id,stage:r.stage,previous:r.previous,ms:r.ms}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])});
     let body={};try{body=await res.json();}catch{}if(res.ok&&body.ok===true){ok=true;answered=true;break;}
     /* rate limited: this round ends here, so it never spends the IP's quota on a burst */
     if(res.status===429){limited=true;break;}
     if(res.status<500)answered=true;}catch{}
    if(controller.signal.aborted)break;
   }
   if(controller.signal.aborted||consent(root)?.key!==grant.key)break;
   if(ok){records.splice(records.indexOf(r),1);persist();continue;}
   r.tries++;r.retryAt=now+backoff(r.tries);persist();
   /* rate limited, or every relay failing or out of reach: the rest waits for the next round */
   if(limited||!answered)break;
  }
 }finally{active.delete(root);}
}
function start(root){started.add(root);const run=()=>flush(root).catch(()=>{});setTimeout(run,1000).unref();setInterval(run,60000).unref();}
/* the feedback window and the settings switch: on/off and the latest fault */
function status(root){const pick=choice(root);return {enabled:pick!=='off',choice:pick,latest:latest(root)};}
module.exports={sessions,setEnabled,enabled:root=>choice(root)!=='off',status,choice,flush,start,faults,stages,group,record,downloadFailure,downloadReason,launchFault,latest,journal,packageFile,site,DOWNLOAD_REASONS,PER_GROUP_DAY,TOTAL_DAY,_reset:()=>{recent.clear();started.clear();}};
