'use strict';
/* SPDX-License-Identifier: GPL-3.0-or-later
   Updates from GitHub Releases. On every start MeguLit checks the latest release; a newer one is downloaded in the
   background with real progress, verified (size, zip header, GitHub's sha256 digest) and kept in cache/update until the
   user restarts. A detached PowerShell script then waits for MeguLit to exit, copies the program files over the old ones
   and reopens it. data / logs / cache / runtime / models / Anki are never touched. */
const fs=require('fs'),path=require('path'),crypto=require('crypto'),{spawn}=require('child_process');
const REPO='https://api.github.com/repos/ilynthn/MeguLit/releases';
const ASSET=/^MeguLit-v(\d+)\.(\d+)\.(\d+)([a-z]?)-win-x64\.zip$/i;
const HOSTS=new Set(['github.com','objects.githubusercontent.com','release-assets.githubusercontent.com']);
/* User report (2026-11-09, mainland China): "restart and update" said download failed. GitHub downloads are often
   unreachable there, so the package also comes through the same relays the runtime installer uses. A relay only
   passes GitHub's own file along; the package must still match GitHub's sha256 digest, and without a digest no
   relay is used. China-looking systems (time zone / language) try the relays first. */
/* E289 (user report 2026-11-10, Henan: the download failed right at the end): ghfast.top added as a third relay; relays
   get the package digest as a query so a cached copy from before a same-version hotfix is never served. */
/* E??? (user report 2026-11-13: "更新显示下载失败"): the site's own R2 mirror (dl.megulit.com, what the
   download buttons on megulit.com use) is tried as well. It serves GitHub's own package by file name, supports Range
   requests and is reachable in mainland China when GitHub and the gh proxies are not; the sha256 digest still decides. */
/* 2026-11-20: the GitHub relays come from setup/runtime.json (core/download-sources.cjs), the list setup uses too */
const MIRRORS=(()=>{try{const r=require('../core/download-sources.cjs').relays().map(m=>m.url);if(r.length)return r;}catch{}return ['https://gh-proxy.com/{url}','https://ghproxy.net/{url}','https://ghfast.top/{url}'];})();
const DL_MIRRORS=['https://dl.megulit.com/','https://cn-dl.megulit.com/'];
const MIRROR_HOSTS=new Set([...MIRRORS.map(m=>new URL(m.replace('{url}','')).hostname),...DL_MIRRORS.map(u=>new URL(u).hostname)]);
const inChina=()=>{try{const o=Intl.DateTimeFormat().resolvedOptions();return o.timeZone==='Asia/Shanghai'||o.timeZone==='Asia/Urumqi'||/^zh-CN/i.test(o.locale||'');}catch{return false;}};
function sources(rel,china=inChina()){const direct=[rel.url];if(!rel.digest)return direct;const fresh=rel.url+(rel.url.includes('?')?'&':'?')+'v='+String(rel.digest).slice(0,12);const relayed=MIRRORS.map(m=>m.replace('{url}',fresh));
 /* the R2 mirror only holds the full packages (MeguLit-v*-win-x64.zip), never the small hot-update ones */
 /* content-addressed (files/<sha256>/<name>): exactly this package, never the mirror's "latest" (a by-name request is
    redirected to whatever the mirror synced last), and cn-dl serves it itself instead of redirecting to dl */
 /* mainland China: the China entry (cn-dl) first, Cloudflare's dl second */
 const dl=ASSET.test(String(rel.name||''))&&/^[a-f0-9]{64}$/.test(String(rel.digest))?(china?[...DL_MIRRORS].reverse():DL_MIRRORS).map(m=>m+'files/'+rel.digest+'/'+rel.name):[];
 return china?[...dl,...relayed,...direct]:[...direct,...dl,...relayed];}
function downloadGroups(rel,china=inChina(),required=false){
 const urls=sources(rel,china);if(!china||!required)return [urls];
 return [urls.filter(url=>DL_MIRRORS.some(base=>url.startsWith(base))),urls.filter(url=>!DL_MIRRORS.some(base=>url.startsWith(base))&&url!==rel.url),[rel.url]].filter(group=>group.length);
}
const updateLog=(root,line)=>{try{fs.mkdirSync(path.join(root,'logs'),{recursive:true});fs.appendFileSync(path.join(root,'logs','update.log'),new Date().toISOString()+' '+line+'\n');}catch{}};
const HEADERS={'User-Agent':'MeguLit-Updater','Accept':'application/vnd.github+json'};
/* E461 (user: players in mainland China, update_check "fetch failed"): api.github.com is often unreachable there, so the
   release JSON also comes from MeguLit's relay (api.megulit.com/api/release/..., GitHub's own answer cached 5 minutes);
   China-looking systems ask the relay first. The package itself is still checked against GitHub's sha256 digest. */
const RELAY_RELEASE='https://api.megulit.com/api/release/';
const CN_RELAY_RELEASE='https://cn-api.megulit.com/api/release/';
/* the relay host that answered fastest (api.megulit.com or its EdgeOne copy cn-api.megulit.com, see relay-config.cjs) */
function relayReleaseBase(){try{const base=require('./relay-config.cjs').relayBase(null);return base?base+'/api/release/':RELAY_RELEASE;}catch{return RELAY_RELEASE;}}
async function releaseFetch(fetcher,which,timeout,china=inChina(),fresh=false){
 /* 2026-11-13 fake-mainland test: with api.megulit.com (Cloudflare) unreachable the check failed, because the race for
    the fastest relay had not finished and only api.megulit.com was asked. The China entry cn-api is always on the list. */
 const relayed=[...new Set(china?[CN_RELAY_RELEASE,relayReleaseBase(),RELAY_RELEASE]:[relayReleaseBase(),RELAY_RELEASE,CN_RELAY_RELEASE])].map(u=>u+which);const urls=china?[...relayed,REPO+'/'+which]:[REPO+'/'+which,...relayed];let last;
 for(const url of urls){try{const r=await fetcher(url,{headers:fresh?{...HEADERS,'cache-control':'no-cache'}:HEADERS,cache:fresh?'no-store':'default',signal:AbortSignal.timeout(timeout)});if(r.ok||r.status===404)return r;last=r;}catch(e){last=e;}}
 if(last instanceof Error)throw last;return last;}
/* Hotfix letters (user 2026-11-10: 1.2.8a, 1.2.8b ...) are a display label only: the GitHub tag and the package name stay
   numeric (v1.2.8, MeguLit-v1.2.8-win-x64.zip) so every installed updater keeps working; a lettered hotfix is found by the
   package digest like any hotfix. The letter is dropped before comparing. */
const {base,newer,valid}=require('../core/app-version.cjs');
const stableVersion=v=>valid(v)&&!/-beta\./i.test(v);
/* E350 (user 2026-11-10: "修改以后的自动更新识别规则"): versions compare as major.minor.patch plus the hotfix letter
   (1.2.8 < 1.2.8a < 1.2.8b < 1.2.9), and a package named MeguLit-v1.2.8b-win-x64.zip is accepted, so later releases
   may carry the letter in the tag itself. */
/* Beta builds (user 2026-11-13: 1.4.9-beta.1 on branch beta, GitHub prereleases) sort below their stable release and
   above the one before it, so the stable 1.4.9 replaces a beta and 1.4.8 never pulls a beta user back. */
/* Version ordering lives in core/app-version.cjs and is also used by the relay */

async function policy(fetcher=fetch,root=''){
 for(const url of require('./relay-config.cjs').endpoints(root,'/api/update/policy')){
  try{const r=await fetcher(url,{signal:AbortSignal.timeout(5000)});if(!r.ok)continue;const p=await r.json();
   if(p&&(!p.minVersion||valid(p.minVersion))&&stableVersion(p.latest))return {latest:p.latest,minVersion:p.minVersion||null,message:p.message||''};
  }catch{}
 }
 return null;
}

function asset(rel){
 const a=(rel.assets||[]).find(a=>ASSET.test(a.name));if(!a)throw Error('UPDATE_ASSET_MISSING');
 const url=new URL(a.browser_download_url);if(url.protocol!=='https:'||!HOSTS.has(url.hostname))throw Error('UPDATE_URL_REJECTED');
 return a;
}
async function latest(fetcher=fetch,fresh=false){
 const r=await releaseFetch(fetcher,'latest',15000,inChina(),fresh);
 if(!r.ok)throw Error('UPDATE_CHECK_FAILED');
 const rel=await r.json(),tag=rel.tag_name;
 if(rel.draft||rel.prerelease||typeof tag!=='string'||tag!==tag.trim()||!stableVersion(tag))throw Error('UPDATE_VERSION_REJECTED');
 const a=asset(rel);
 return {version:tag.replace(/^v/i,''),name:a.name,size:a.size,url:a.browser_download_url,digest:/^sha256:[a-f0-9]{64}$/i.test(a.digest||'')?a.digest.slice(7).toLowerCase():'',hot:require('./hot-update.cjs').asset(rel),notes:String(rel.body||'').replace(/^> \*\*\[⬇[^\n]*\n*/m,'').slice(0,60000),page:rel.html_url,published:rel.published_at||''};
}
/* Size of the package the user is running, for "bigger / smaller than now". Unknown is fine. */
async function installedSize(current,fetcher=fetch){
 try{let r=await releaseFetch(fetcher,'tags/v'+String(current).replace(/^v/,''),10000);if(!r.ok&&base(current)!==String(current).replace(/^v/,''))r=await releaseFetch(fetcher,'tags/v'+base(current),10000);if(!r.ok)return 0;return asset(await r.json()).size||0;}catch{return 0;}
}

let state={phase:'idle'},job=null,found=null,announced='',pendingForced=null,launching=null,hotInstall=null;
const status=()=>pendingForced?{phase:'downloading',received:0,total:0,hot:false}:{...state};

/* v1.1.8 hotfixes: a release can be replaced in place under the same version. The package this install came from is
   remembered by GitHub's digest; the same version with a different digest online is offered as an update. A manual
   install has no record yet, so the first check simply records what is online. */
function installedFile(root){return root?path.join(root,'data','update-installed.json'):'';}
function readInstalled(root){try{return JSON.parse(fs.readFileSync(installedFile(root),'utf8'));}catch{return null;}}
function writeInstalled(root,value){if(!root)return;try{fs.mkdirSync(path.dirname(installedFile(root)),{recursive:true});fs.writeFileSync(installedFile(root),JSON.stringify(value));}catch{}}
function isHotfix(root,rel,current){/* a lettered app (1.2.8a) under a numeric tag (v1.2.8) is still that release: only a real lettered tag older than the app is skipped */if(base(rel.version)!==base(current)||/[a-z]$/i.test(String(rel.version))&&newer(current,rel.version))return false;current=String(rel.version);
 if(!root||!rel.digest||String(rel.version)!==String(current).replace(/^v/,''))return false;
 const mine=readInstalled(root);if(!mine||mine.version!==rel.version){writeInstalled(root,{version:rel.version,digest:rel.digest});return false;}
 return !!mine.digest&&mine.digest!==rel.digest;
}
/* Silent hot updates (user 2026-11-15: 自动静默，要用户点的只包含热更新无法的内容): a small package that fits is
   downloaded, verified and applied by the page without a card. When it fails, the files are put back
   (hot-update.cjs), the reason goes to logs/update.log and data/update-hot-failed.json, and from then on that version
   is offered as the full package with the usual card, so a broken small package is never tried again in a loop. */
function hotFailedFile(root){return root?path.join(root,'data','update-hot-failed.json'):'';}
function hotFailed(root,version){if(!root)return '';try{const r=JSON.parse(fs.readFileSync(hotFailedFile(root),'utf8'));return r&&r.version===String(version)?String(r.reason||'HOT_FAILED'):'';}catch{return '';}}
function markHotFailed(root,version,reason){if(!root)return;updateLog(root,'hot update failed '+version+' '+reason+'; the full package is offered next time');try{fs.mkdirSync(path.dirname(hotFailedFile(root)),{recursive:true});fs.writeFileSync(hotFailedFile(root),JSON.stringify({version:String(version),reason:String(reason),at:new Date().toISOString()}));}catch{}}
// Updates made by an older version left MeguLit.rollback-update.exe next to MeguLit.exe; it moves into the rollback
// folder so the MeguLit folder holds a single program to start (user, 2026-11-09).
function tidyRollback(root){if(!root)return false;const old=path.join(root,'MeguLit.rollback-update.exe');try{if(!fs.existsSync(old))return false;const dir=path.join(root,'migration','update-rollback');fs.mkdirSync(dir,{recursive:true});const dest=path.join(dir,'MeguLit.exe');if(!fs.existsSync(dest))fs.renameSync(old,dest);else fs.rmSync(old,{force:true});return true;}catch{return false;}}
// A new version may bring a new icon; Windows keeps showing the old one from its icon cache until that is refreshed.
// Done once per installed version, also when the update itself was run by an older version's script.
function refreshIcons(root,current,run=(file,args)=>{const c=require('node:child_process').spawn(file,args,{detached:true,stdio:'ignore',windowsHide:true});c.on('error',()=>{});c.unref();}){
 if(!root||!current)return false;const mark=path.join(root,'data','icon-refresh.json');let seen='';try{seen=JSON.parse(fs.readFileSync(mark,'utf8')).version||'';}catch{}
 if(seen===String(current))return false;try{run(path.join(process.env.SystemRoot||'C:\\Windows','System32','ie4uinit.exe'),['-show']);fs.mkdirSync(path.dirname(mark),{recursive:true});fs.writeFileSync(mark,JSON.stringify({version:String(current)}));return true;}catch{return false;}
}
/* 2026-11-27 test builds (owner: 测试版不能触发更新): MEGULIT_TEST_BUILD=<label> (set by tools/megulit-adapter/test-start.cjs for a
   side-by-side test copy) turns the updater off whole: nothing is checked, downloaded, installed or restarted. Unset: as before */
const testBuild=()=>String(process.env.MEGULIT_TEST_BUILD||'').trim();
async function check(current,fetcher=fetch,root=''){current=String(current||'').trim().replace(/^v/,'');
 // Both the install receipt and hot deltas describe the Windows ZIP. Do not even seed a receipt on another OS.
 if(process.platform!=='win32')return {current,newer:false,required:false,hot:false,silent:true,page:'https://github.com/ilynthn/MeguLit/releases/latest'};
 if(testBuild())return {current,latest:current,newer:false,required:false,hot:false,silent:true,notes:'',testBuild:testBuild()};
 tidyRollback(root);refreshIcons(root,current);try{require('./uninstall.cjs').registerSoon(root,current);}catch{}
 const [releaseResult,p]=await Promise.all([latest(fetcher).then(value=>({value}),error=>({error})),policy(fetcher,root)]);
 const required=!!(p?.minVersion&&newer(p.minVersion,current));
 // The live policy can already name the new stable release while the package mirror still has the previous one.
 if(p&&newer(p.latest,current)&&(!releaseResult.value||newer(p.latest,releaseResult.value.version))){
  found=null;announced=p.latest;
  return {current,latest:p.latest,newer:true,required,policy:p,hot:false,silent:false,notes:'',page:'https://github.com/ilynthn/MeguLit/releases/latest'};
 }
 if(releaseResult.error)throw releaseResult.error;
 announced='';const rel=releaseResult.value,hotfix=isHotfix(root,rel,current),isNewer=newer(rel.version,current)||hotfix;
 /* a small package of only the changed files, when this install is exactly the one it was made from (hot-update.cjs) */
 const failed=isNewer?hotFailed(root,rel.version):'';
 const hot=isNewer&&!required&&root&&!failed&&require('./hot-update.cjs').fits(rel.hot,current,readInstalled(root))?rel.hot:null;
 found=isNewer?{...rel,hotfix,useHot:!!hot}:null;
 const previous=isNewer&&!hot?await installedSize(current,fetcher):0;
 if(isNewer&&!['downloading','ready'].includes(state.phase))state={phase:'available',version:rel.version,total:hot?hot.size:rel.size,received:0,hot:!!hot};
 return {current,latest:rel.version,newer:isNewer,required,policy:p,hotfix,hot:!!hot,silent:!!hot,hotFailed:failed,hotSize:hot?hot.size:0,size:rel.size,previousSize:previous,delta:previous?rel.size-previous:null,notes:rel.notes,page:rel.page,published:rel.published,phase:state.phase};
}

/* Fetches one package through core/fast-download.cjs and returns its bytes.
   E289 kept: a connection that drops keeps what arrived (cache/update/<name>.part + .part.json) and the next try asks only
   for the missing ranges. 2026-11-19 (hundreds of mainland players, downloads crawled on dl.megulit.com): every source is
   measured at once and the fast ones are pulled in parallel Range pieces; a slow or silent connection moves to another
   source. Only GitHub and the known mirrors may answer (a redirect elsewhere is refused); size, zip header and the sha256
   digest still decide. */
async function download(urls,rel,fetcher,zip,root){
 const accept=(r,url)=>{const final=new URL(r.url||url);if(final.protocol!=='https:'||!(HOSTS.has(final.hostname)||MIRROR_HOSTS.has(final.hostname)))throw Error('UPDATE_URL_REJECTED');};
 let verified;
 try{
  verified=await require('../core/fast-download.cjs').download({urls,china:inChina(),dest:zip,size:rel.size||0,sha256:rel.digest||'',fetch:fetcher,accept,userAgent:'MeguLit-Updater',
   onProgress:p=>{state.received=p.received;if(p.total)state.total=p.total;},log:line=>updateLog(root,'download '+line)});
 }catch(error){
  if(error.code==='HASH_MISMATCH')throw Error('UPDATE_HASH_MISMATCH');if(error.code==='SIZE_MISMATCH')throw Error('UPDATE_SIZE_MISMATCH');
  if(/UPDATE_URL_REJECTED/.test(String(error.message)))throw Error('UPDATE_URL_REJECTED');
  if(/STALLED/.test(String(error.last&&error.last.code)))throw Error('STALLED');
  throw Error('UPDATE_DOWNLOAD_FAILED');
 }
 const data=fs.readFileSync(zip);
 if(data.subarray(0,2).toString('latin1')!=='PK'){fs.rmSync(zip,{force:true});throw Error('UPDATE_NOT_ZIP');}
 if(crypto.createHash('sha256').update(data).digest('hex')!==verified.sha256){fs.rmSync(zip,{force:true});throw Error('UPDATE_HASH_MISMATCH');}
 return {size:data.length,sha256:verified.sha256};
}
function start(root,current,fetcher=fetch,{forceLatest=false}={}){current=String(current||'').trim().replace(/^v/,'');
 if(process.platform!=='win32'||testBuild())return Promise.resolve(status());
 if(forceLatest&&pendingForced)return pendingForced;
 /* A manual/silent download already in flight must finish before the forced full-package job starts. Never
    expose that earlier package as ready to the forced dialog, and never write two downloads to the same cache */
 const busy=launching||(job&&!['ready','error','installed','applied'].includes(state.phase)?job:null);
 if(forceLatest&&busy){
  pendingForced=busy.catch(()=>{}).then(()=>{pendingForced=null;job=null;return start(root,current,fetcher,{forceLatest:true});});
  pendingForced.catch(()=>{});
  return pendingForced;
 }
 if(hotInstall)return launching;
 if(forceLatest){job=null;found=null;state={phase:'downloading',received:0,total:0,hot:false};}
 if(job)return job;
 job=(async()=>{
  try{
   const checked=!forceLatest&&found&&(newer(found.version,current)||found.hotfix);let rel=checked?found:await latest(fetcher,forceLatest);
   // Without a release from the last check (forced, or the check announced only the policy version while the mirror
   // lagged) the package must be the announced version: a stale mirror would install an older one than the notice said.
   const expected=forceLatest?(await policy(fetcher,root))?.latest:checked?'':announced;
   if(expected&&newer(expected,rel.version))throw Error('UPDATE_CHECK_FAILED');
   if(!newer(rel.version,current)&&!rel.hotfix)throw Error('ALREADY_LATEST');
   const dir=path.join(root,'cache','update');fs.mkdirSync(dir,{recursive:true});
   const full=rel.digest;if(rel.useHot&&rel.hot)rel={...rel.hot,version:rel.version,isHot:true};
   const zip=path.join(dir,rel.name);
   state={phase:'downloading',version:rel.version,total:rel.size||0,received:0,hot:!!rel.isHot};
   let data=null;
   /* A package downloaded earlier (user chose "later") is reused when it still verifies. */
   if(rel.digest&&fs.existsSync(zip)){const old=fs.readFileSync(zip);if((!rel.size||old.length===rel.size)&&crypto.createHash('sha256').update(old).digest('hex')===rel.digest)data={size:old.length,sha256:rel.digest};}
   /* All sources together (core/fast-download.cjs); a size or digest mismatch on every source usually means the release
      was replaced meanwhile (hotfix), so the release is read again once and the download repeated. */
   let pick=rel;
   for(let round=0;!data&&round<2;round++){
    if(round&&pick.isHot)break;
    if(round){try{const fresh=await latest(fetcher);if(fresh.digest===pick.digest&&fresh.size===pick.size)break;pick=fresh;state.total=fresh.size||0;}catch{break;}}
    try{let last;for(const urls of downloadGroups(pick,inChina(),forceLatest)){try{data=await download(urls,pick,fetcher,zip,root);break;}catch(error){last=error;updateLog(root,'source group failed '+error.message);}}if(!data)throw last||Error('UPDATE_DOWNLOAD_FAILED');}
    catch(error){updateLog(root,'download failed '+error.message+' ('+(pick.size||0)+' bytes)');if(!/^UPDATE_(HASH|SIZE)_MISMATCH$|^UPDATE_NOT_ZIP$/.test(error.message))break;}
   }
   if(!data)throw Error('UPDATE_DOWNLOAD_FAILED');
   rel=pick;
   if(rel.isHot){state={phase:'ready',version:rel.version,total:data.size,received:data.size,sha256:full,hotDigest:data.sha256,zip,hot:true};return status();}
   state={phase:'ready',version:rel.version,total:data.size,received:data.size,sha256:data.sha256,zip};
   return status();
  }catch(error){const code=/^[A-Z_]+$/.test(error.message)?error.message:'UPDATE_DOWNLOAD_FAILED';if(found?.useHot){markHotFailed(root,found.version,'download '+code);found.useHot=false;}/* a failed hot download falls back to the full package on retry */state={...state,phase:'error',error:/^[A-Z_]+$/.test(error.message)?error.message:'UPDATE_DOWNLOAD_FAILED'};job=null;throw Error(state.error);}
 })();
 job.catch(()=>{});
 return job;
}

const failureMessages={
 zh:{
  title:'更新失败',
  busy:'程序文件仍在使用中，请关闭相关程序后重试',
  archive:'无法读取或解压更新包，请重新下载',
  digest:'更新包校验失败，请重新下载',
  backup:'无法备份旧版，请检查磁盘空间和文件权限后重试',
  copy:'无法替换程序文件，请关闭占用文件的程序后重试',
  startup:'新版未能正常启动，请查看 logs/update.log 后重试',
  failed:'请查看 logs/update.log 并重新检查更新',
  repair:'无法恢复旧版 MeguLit。请重新下载完整安装包并安装。现在打开下载页吗？'
 },
 en:{
  title:'Update failed',
  busy:'Program files are still in use. Close the programs using them and retry.',
  archive:'The update package could not be opened or extracted. Download it again.',
  digest:'Package verification failed. Download the update again.',
  backup:'The backup failed. Check free disk space and file permissions, then retry.',
  copy:'Program files could not be replaced. Close programs using them and retry.',
  startup:'The new version could not start. Check logs/update.log and retry.',
  failed:'Check logs/update.log and check for updates again.',
  repair:'MeguLit could not restore the previous version. Download and run the full installer. Open the download page now?'
 },
 ja:{
  title:'更新に失敗しました',
  busy:'プログラムファイルを使用中です。使用中のアプリを閉じて再試行してください',
  archive:'更新パッケージを読み込みまたは展開できませんでした。もう一度ダウンロードしてください',
  digest:'更新パッケージの検証に失敗しました。もう一度ダウンロードしてください',
  backup:'旧版をバックアップできませんでした。空き容量とアクセス権を確認して再試行してください',
  copy:'プログラムファイルを置き換えられませんでした。使用中のアプリを閉じて再試行してください',
  startup:'新版を起動できませんでした。logs/update.log を確認して再試行してください',
  failed:'logs/update.log を確認し、もう一度更新を確認してください',
  repair:'旧版の MeguLit を復元できませんでした。完全版インストーラーをダウンロードしてインストールしてください。ダウンロードページを開きますか？'
 }
};
function failureWords(root){return failureMessages[require('./store.cjs').publicPreferences(root).language];}
function takeFailure(root){
 const file=path.join(root,'data','update-apply-failed');
 let reason;
 try{reason=fs.readFileSync(file,'utf8');fs.unlinkSync(file);}
 catch(error){if(error.code==='ENOENT')return false;throw error;}
 const words=failureWords(root);
 return words.title+' · '+(['busy','archive','digest','backup','copy','startup'].includes(reason)?words[reason]:words.failed);
}

/* Hands the verified package to the script; the caller then quits MeguLit.
   v1.1.2 (user, 2026-11-09: "restart and update" reopened the same version, logs/update.log never appeared): a detached
   powershell.exe started from MeguLit's service exits at once without running anything, and a plain child dies with
   MeguLit. The script is therefore started by Windows itself through WMI (Win32_Process.Create), outside MeguLit's
   process tree, and the launcher's return code is checked before MeguLit is allowed to quit. */
/* v1.4.25 (player, v1.4.19 -> v1.4.25: "下载失败 · UPDATE_LAUNCH_FAILED", the button did nothing, quitting and reopening
   MeguLit fixed it): the launcher was given up after a fixed 20 s, but the WMI call alone takes 6-11 s on a warm machine
   and longer while WmiPrvSE is still cold, so a slow but working launch was reported as failed. The launcher was not
   stopped and could still start the script late, which then closed MeguLit by itself; each retry started another one.
   Success is now the script itself saying it started (it writes the mark file first), checked for up to 90 s; a launcher
   that is still running then is stopped so no late script appears, and one install runs at a time. */
const LAUNCH={total:90000,afterExit:30000,poll:250};
const encodePowerShell=text=>Buffer.from(text,'utf16le').toString('base64');
const systemModules="$env:PSModulePath=[IO.Path]::Combine($PSHOME,'Modules');";
const preservedDirs=['data','logs','cache','runtime','models','migration','Anki'];
const inlineUpdate=encodePowerShell(`${systemModules}
$inputData=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($args[0])) | ConvertFrom-Json
$cache=[IO.Path]::Combine([string]$inputData.root,'cache','update')
& {
${script()}
} -Root $inputData.root -Zip (Join-Path $cache $inputData.zip) -Mark (Join-Path $cache $inputData.mark) -Receipt $inputData.receipt -Repair $inputData.repair
`);
function encodeUpdateArgs(payload){
 const data=Buffer.from(JSON.stringify(payload),'utf8').toString('base64');
 /* Windows PowerShell accepts a CLIXML object array for -EncodedArguments. */
 return encodePowerShell(`<Objs Version="1.1.0.1" xmlns="http://schemas.microsoft.com/powershell/2004/04"><Obj RefId="0"><TN RefId="0"><T>System.Object[]</T><T>System.Array</T><T>System.Object</T></TN><LST><S>${data}</S></LST></Obj></Objs>`);
}
function launchScript(root,{run=spawn,limits=LAUNCH}={}){
 const marker='launched-'+crypto.randomBytes(6).toString('hex');
 const mark=path.join(root,'cache','update',marker);
 /* v1.1.4: Windows 11 hands console programs to Windows Terminal, which ignores -WindowStyle Hidden and showed the
    script's progress window. conhost --headless runs it with no window at all; the startup info also asks for SW_HIDE. */
 const receipt=Buffer.from(JSON.stringify({version:state.version,digest:state.sha256}),'utf8').toString('base64');
 const args=encodeUpdateArgs({root,zip:path.basename(state.zip||''),mark:marker,receipt,repair:failureWords(root).repair});
 const system=process.env.SystemRoot?path.join(process.env.SystemRoot,'System32'):'';
 const shell=system?path.join(system,'WindowsPowerShell','v1.0','powershell.exe'):'powershell.exe';
 const consoleHost=path.join(system,'conhost.exe');
 const line=`"${consoleHost}" --headless "${shell}" -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand ${inlineUpdate} -EncodedArguments ${args}`;
 if(line.length>=32767)throw Error('UPDATE_PATH_REJECTED');
 const create=systemModules+'$s=New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ShowWindow=[uint16]0};$r=Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine=$env:MEGULIT_UPDATE_COMMAND;ProcessStartupInformation=$s};exit [int]$r.ReturnValue';
 const began=Date.now();
 return new Promise(resolve=>{
  let child=null,ended=null,done=false,poll=null;const timers=[];
  const started=()=>{try{return fs.existsSync(mark);}catch{return false;}};
  const finish=(ok,why)=>{if(done)return;done=true;timers.forEach(clearTimeout);clearInterval(poll);
   if(!ok&&ended===null&&child){try{child.kill();}catch{}if(started()){ok=true;why+=', script started';}}
   try{fs.rmSync(mark,{force:true});}catch{}
   updateLog(root,'launch '+(ok?'ok':'failed')+' ('+why+', '+(Date.now()-began)+' ms)');resolve(ok);};
  try{child=run(shell,['-NoProfile','-ExecutionPolicy','Bypass','-Command',create],{stdio:'ignore',windowsHide:true,env:{...process.env,MEGULIT_UPDATE_COMMAND:line}});}catch(error){finish(false,'spawn '+(error?.code||error?.message||error));return;}
  poll=setInterval(()=>{if(started())finish(true,'script started');},limits.poll);
  timers.push(setTimeout(()=>finish(false,ended===null?'launcher still running':'script never started'),limits.total));
  child.on('error',error=>finish(false,'launcher '+(error?.code||error?.message||error)));
  child.on('exit',code=>{ended=code;if(started())return finish(true,'script started');if(code!==0)return finish(false,'launcher exit '+code);
   timers.push(setTimeout(()=>{const ok=started();finish(ok,ok?'script started':'launcher exit 0, script never started');},limits.afterExit));});
 });
}
/* the page could not finish a silent hot update (hot_reload refused or failed after the files were written) */
function hotFail(root,reason){const version=state.version||found?.version||'';if(!version)return {recorded:false};markHotFailed(root,version,String(reason||'HOT_FAILED').slice(0,200));if(found)found.useHot=false;
 if(hotInstall){hotInstall.abort();return {recorded:true,version};}
 /* a hot package downloaded but refused before it was applied (hot_reload dry run) is dropped with its finished job:
    start() returned that job again and the card got the same small package instead of downloading the full one */
 if(state.hot&&state.phase==='ready'){try{if(state.zip)fs.rmSync(state.zip,{force:true});}catch{}job=null;state={phase:'available',version,total:found?.size||0,received:0,hot:false};}
 return {recorded:true,version};}
async function install(root,options={}){
 if(process.platform!=='win32')throw Error('UPDATE_NOT_READY');
 if(testBuild())throw Error('TEST_BUILD_NO_UPDATE');
 if(pendingForced)throw Error('UPDATE_NOT_READY');
 if(launching)return launching;
 if(state.phase!=='ready'||!state.zip||!fs.existsSync(state.zip))throw Error('UPDATE_NOT_READY');
 /* a second click while the first launch is still waiting gets the same answer instead of a second script */
 launching=(async()=>{
  if(state.hot){
   /* A failed hot install leaves the old files and offers the full package. */
   const {zip,version,hotDigest,sha256}=state;
   const applying=hotInstall=new AbortController();
   try{await require('./hot-update.cjs').apply(root,zip,{...options,digest:hotDigest,signal:applying.signal});}catch(error){
    if(!applying.signal.aborted)markHotFailed(root,version,'apply '+error.message);
    if(found)found.useHot=false;
    job=null;state={...state,phase:'error',hot:false,error:/^[A-Z_]+$/.test(error.message)?error.message:'HOT_APPLY_FAILED'};throw Error(state.error);
   }
   writeInstalled(root,{version,digest:sha256||''});updateLog(root,'hot update applied '+version);try{fs.rmSync(hotFailedFile(root),{force:true});}catch{}
   try{fs.rmSync(zip,{force:true});}catch{}
   state={...state,phase:'installed'};job=null;return {...state};
  }
  fs.mkdirSync(path.join(root,'logs'),{recursive:true});
  if(!await launchScript(root,options))throw Error('UPDATE_LAUNCH_FAILED');
  state={...state,phase:'installing'};return {...state};
 })().finally(()=>{hotInstall=null;launching=null;});
 return launching;
}
async function apply(root,current,fetcher=fetch){
 if(process.platform!=='win32')return {...status(),staged:false};
 await start(root,current,fetcher);return {...await install(root),staged:true};
}

/* Runs after MeguLit has exited: only files that exist in the zip are copied. */
function script(){return `param([string]$Root,[string]$Zip,[string]$Mark,[string]$Receipt,[string]$Repair)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$robocopy=Join-Path ([Environment]::SystemDirectory) 'robocopy.exe'
$log=Join-Path $Root 'logs/update.log'
New-Item -ItemType Directory -Force (Split-Path $log) | Out-Null
function Log($m){Add-Content -LiteralPath $log -Value ((Get-Date -Format o)+' '+$m) -Encoding utf8 -ErrorAction SilentlyContinue}
$lockPath=Join-Path $Root 'cache/update/apply.lock'
try {
 $lock=[IO.File]::Open($lockPath,'OpenOrCreate','ReadWrite','None')
} catch [IO.IOException] {
 if(($_.Exception.HResult -band 65535) -ne 32){throw}
 Log 'update already running'
 return
}
try {
if($Mark){[IO.File]::WriteAllText($Mark,[string]$PID)}
$prefix=[IO.Path]::GetFullPath($Root).TrimEnd([IO.Path]::DirectorySeparatorChar)+[IO.Path]::DirectorySeparatorChar
$excludedDir='(?:^|[\\\\/])(?:${preservedDirs.join('|')})[\\\\/]'
function Wait-InstalledProcesses {
 $deadline=[DateTime]::UtcNow.AddSeconds(35)
 while($true){
  $busy=@(Get-Process | Where-Object {$_.Path -and $_.Path.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase) -and
   $_.Path.Substring($prefix.Length) -notmatch $excludedDir})
  if(-not $busy.Count){return}
  if([DateTime]::UtcNow -ge $deadline){throw 'installed program files are still in use'}
  Start-Sleep -Milliseconds 500
 }
}
$failure=Join-Path $Root 'data/update-apply-failed'
$installed=Join-Path $Root 'data/update-installed.json'
$copyStarted=$false
$exe=Join-Path $Root 'MeguLit.exe'
function Open-MeguLit {Start-Process -FilePath $exe -WorkingDirectory $Root -PassThru}
$reason='backup'
$stage=$null
try{
 Log "start $Zip"
 $previousReceipt=if([IO.File]::Exists($installed)){[IO.File]::ReadAllText($installed)}
 $reason='busy'
 Wait-InstalledProcesses
 $reason='archive'
 $receiptText=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Receipt))
 $expected=($receiptText | ConvertFrom-Json).digest
 if($expected -cnotmatch '^[a-f0-9]{64}$'){$reason='digest';throw 'update archive digest missing'}
 Add-Type -AssemblyName System.IO.Compression,System.IO.Compression.FileSystem
 $stream=[IO.File]::Open($Zip,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
 try{
  $hasher=[Security.Cryptography.SHA256]::Create()
  try{$actual=[BitConverter]::ToString($hasher.ComputeHash($stream)).Replace('-','').ToLowerInvariant()}
  finally{$hasher.Dispose()}
  if($actual -cne $expected){$reason='digest';throw 'update archive digest mismatch'}
  $stream.Position=0
  $runId=[Guid]::NewGuid().ToString('N')
  $principal=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
  if($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){
    $stage=Join-Path ([Environment]::GetFolderPath('ProgramFiles')) ('MeguLit-update-'+$runId)
  }else{$stage=Join-Path $Root ('cache\\update\\stage-'+$runId)}
  $archive=[IO.Compression.ZipArchive]::new($stream,[IO.Compression.ZipArchiveMode]::Read,$true)
  try{[IO.Compression.ZipFileExtensions]::ExtractToDirectory($archive,$stage)}finally{$archive.Dispose()}
 }finally{$stream.Dispose()}
 $src=Join-Path $stage 'MeguLit'
 if(-not [IO.File]::Exists((Join-Path $src 'MeguLit.exe'))){throw 'zip has no MeguLit\\MeguLit.exe'}
 # The previous version is kept in migration\\update-rollback (user, 2026-11-09: a second exe next to MeguLit.exe
 # confused people about which one to start). The whole program is kept, not only the exe, so a rollback is complete.
 $reason='backup'
 $bak=Join-Path $Root 'migration\\update-rollback'
 New-Item -ItemType Directory -Force $bak | Out-Null
 & $robocopy $Root $bak /MIR /R:2 /W:1 /NFL /NDL /NJH /NJS /XD ${preservedDirs.join(' ')} /XF MeguLit.rollback-update.exe | Out-Null
 if($LASTEXITCODE -ge 8){throw "backup failed $LASTEXITCODE"}
 Remove-Item -LiteralPath (Join-Path $Root 'MeguLit.rollback-update.exe') -Force -ErrorAction SilentlyContinue
 Log 'backed up previous version'
 $added=@(Get-ChildItem -LiteralPath $src -File -Recurse | ForEach-Object {
  $relative=$_.FullName.Substring($src.Length+1)
  if($relative -notmatch $excludedDir){
   $dest=Join-Path $Root $relative
   if(-not (Test-Path -LiteralPath $dest)){ $dest }
  }
 })
 $reason='copy'
 $copyStarted=$true
 & $robocopy $src $Root /E /R:5 /W:1 /NFL /NDL /NJH /NJS /XD ${preservedDirs.join(' ')} | Out-Null
 if($LASTEXITCODE -ge 8){throw "robocopy failed $LASTEXITCODE"}
 Log 'copied'
 Remove-Item -LiteralPath $Zip -Force -ErrorAction SilentlyContinue
 New-Item -ItemType Directory -Force (Split-Path $installed) | Out-Null
 [IO.File]::WriteAllText($installed,$receiptText)
 Remove-Item -LiteralPath $failure -Force -ErrorAction SilentlyContinue
 try{ & (Join-Path $env:SystemRoot 'System32\\ie4uinit.exe') -show; Log 'icon cache refreshed' }catch{}
 $reason='startup'
 $started=Open-MeguLit
 Log 'restarted'
 Start-Sleep -Seconds 20
 if($started.HasExited -and $started.ExitCode -ne 0){
  throw "new version exited with $($started.ExitCode)"
 }
}catch{
 Log ('failed: '+$_)
 if($copyStarted){
  try{
   Log 'rolling back'
   Wait-InstalledProcesses
   & $robocopy $bak $Root /E /R:2 /W:1 /NFL /NDL /NJH /NJS /XD ${preservedDirs.join(' ')} | Out-Null
   if($LASTEXITCODE -ge 8){throw "rollback copy failed $LASTEXITCODE"}
   foreach($dest in $added){[IO.File]::Delete($dest)}
   if($null -ne $previousReceipt){[IO.File]::WriteAllText($installed,$previousReceipt)}
   else{[IO.File]::Delete($installed)}
   Log 'rolled back'
  }catch{
   Log ('rollback failed: '+$_)
   $url='https://github.com/ilynthn/MeguLit/releases/latest'
   $answer=(New-Object -ComObject WScript.Shell).Popup(($Repair+[Environment]::NewLine+$url),0,'MeguLit',20)
   if($answer -eq 6){Start-Process -FilePath $url}
   throw
  }
 }
 try{
  New-Item -ItemType Directory -Force (Split-Path $failure) | Out-Null
  [IO.File]::WriteAllText($failure,$reason)
 }catch{Log ('could not record update failure: '+$_)}
 Open-MeguLit | Out-Null
}
}catch{Log ('update stopped: '+$_);throw}finally{
 if($stage){Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue}
 $lock.Dispose()
}
`;}
function reset(){state={phase:'idle'};job=null;found=null;announced='';pendingForced=null;launching=null;hotInstall=null;}
module.exports={takeFailure,hotFail,hotFailed,refreshIcons,tidyRollback,sources,check,start,status,install,apply,newer,latest,installedSize,reset,launchScript,policy,downloadGroups};
