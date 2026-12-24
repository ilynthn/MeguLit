// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// E327 Import from a Japanese original the user already has (user 2026-11-10): a folder, its game program, or a
// downloaded archive (zip / 7z / rar, unpacked with Windows' own tar). The folder inside the source that matches this
// game is found by shared file names; then every shared file whose content differs is swapped for the Japanese one,
// files the Japanese release lacks that are known Chinese overrides (patch*.xp3, update*.ypf, archives named cn/chs/
// 汉化) are moved aside, and files only the Japanese release has are added. preview() lists all of it before anything
// is written; apply() moves the replaced files into the backup folder; restore() puts every one back.
const fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {languageHint,launcherLanguage,isLauncher,localLaunchers,preferJapaneseLauncher}=require('./launcher-language.cjs');
const programFiles=require('./game-program-files.cjs');

const BACKUP_DIR='.megulit-japanese-import',STAGING_DIR='.megulit-japanese-staging',ADAPTER='original-files';
const npa=()=>require('./japanese-import-npa.cjs');
const ARCHIVE=/\.(zip|7z|rar)$/i;
const {directory,protectedPath}=require('./save-path.cjs');
const skipDir=name=>directory.test(name)||/^\.megulit/i.test(name);
const targetFile=(root,file)=>require('../services/embedded-japanese.cjs')._internal.target(root,file);
const {space}=require('../services/remote-games/install.cjs');
const SKIP_FILE=/\.(sav|ini|cfg|log|txt|url|lnk|md|html?|pdf)$/i;
/* 2026-11-14 (月姬 Chinese builds): an NScripter script is plain text, 0.txt … 99.txt; it is the one .txt that is game data */
const SCRIPT_TEXT=/^\d{1,2}\.txt$/i;
const skipFile=n=>SKIP_FILE.test(n)&&!SCRIPT_TEXT.test(n);
const DATA=/\.(xp3|ypf|pck|dat|npa|arc|pak|int|dbs|ybn|ks|rpa|rpyc|bin|pac|cpk|afs|lpk|mpk|med|gpk|wad|paz)$/i;
const dataFile=file=>DATA.test(file)||SCRIPT_TEXT.test(path.basename(file));
const OVERRIDE=n=>/^patch\d*\.xp3$/i.test(n)||/^update\d*\.ypf$/i.test(n)||(DATA.test(n)&&(languageHint(n.replace(/\.[^.]+$/,'.exe'))==='zh'||/汉化|漢化|中文|(?:^|[_. -])(?:chs|cht|cn|sc|zh)(?=$|[_. -]|\d)/i.test(n.replace(/\.[^.]+$/,''))));
const MAX_FILES=40000,MAX_ADDED=4*1024**3;

const manifestPath=dir=>path.join(dir,BACKUP_DIR,'manifest.json');
/* #2190: the manifest is there, with every file the import is going to touch, before the first one moves (state 'writing'). An import that
   stops halfway (MeguLit closed during a long copy, a rollback that could not finish) therefore still says what to put back. The hashes
   follow in a journal beside it, appended to because an import can have thousands of files; a line it lost only leaves a file unproven. */
const journalPath=dir=>path.join(dir,BACKUP_DIR,'files.jsonl');
const note=(dir,entry)=>fs.appendFileSync(journalPath(dir),JSON.stringify(entry)+'\n');
function withJournal(dir,files){
 const notes=new Map();let text='';try{text=fs.readFileSync(journalPath(dir),'utf8');}catch{}
 for(const line of text.split('\n')){try{const e=JSON.parse(line);notes.set(e.file,e);}catch{}}
 return files.map(e=>({...e,...notes.get(e.file)}));
}
function writeManifest(dir,manifest){const file=manifestPath(dir),tmp=file+'.megulit-tmp';fs.writeFileSync(tmp,JSON.stringify(manifest,null,1));fs.renameSync(tmp,file);}
function readManifest(dir){try{const m=JSON.parse(fs.readFileSync(manifestPath(dir),'utf8'));return m?.state==='writing'?{...m,files:withJournal(dir,m.files)}:m;}catch{return null;}}
const stat=f=>{try{return fs.statSync(f);}catch{return null;}};

// The original files a backup still holds; a folder that cannot be read is an error, never an empty one.
function originals(dir){const root=path.join(dir,BACKUP_DIR,'files');let list;try{list=fs.readdirSync(root,{recursive:true,withFileTypes:true});}catch(error){if(error.code==='ENOENT')return [];throw error;}
 return list.filter(e=>e.isFile()).map(e=>path.relative(root,path.join(e.parentPath||e.path,e.name)));}

// All files under root as relative paths (save folders and MeguLit's own folders skipped).
function walk(root,limit=MAX_FILES){const out=[],stack=[''];
 while(stack.length){const rel=stack.pop();let list;try{list=fs.readdirSync(path.join(root,rel),{withFileTypes:true});}catch{continue;}
  for(const e of list){const r=rel?path.join(rel,e.name):e.name;
   if(e.isDirectory()){if(!skipDir(e.name))stack.push(r);}
   else if(e.isFile()&&!protectedPath(r)&&!skipFile(e.name)){out.push(r);if(out.length>limit)throw Error('IMPORT_TOO_MANY_FILES');}}}
 return out;}

// The folder inside the source that is this game: the one sharing the most top-level names with the game folder.
function matchRoot(source,gameDir,minimum=2){
 const own=new Set(fs.readdirSync(gameDir).map(n=>n.toLowerCase()).filter(n=>!n.startsWith('.megulit')));
 let best={dir:'',score:0};const stack=[{dir:source,depth:0}];
 while(stack.length){const {dir,depth}=stack.pop();let list;try{list=fs.readdirSync(dir,{withFileTypes:true});}catch{continue;}
  const score=list.filter(e=>own.has(e.name.toLowerCase())&&(e.isDirectory()||DATA.test(e.name)||SCRIPT_TEXT.test(e.name)||/\.exe$/i.test(e.name))).length;
  if(score>best.score)best={dir,score};
  if(depth<4)for(const e of list)if(e.isDirectory()&&!skipDir(e.name))stack.push({dir:path.join(dir,e.name),depth:depth+1});}
 return best.score>=minimum?best.dir:'';}

function hashSync(file){
 const h=crypto.createHash('sha256'),fd=fs.openSync(file,'r'),chunk=Buffer.alloc(1<<20);
 try{for(let n;(n=fs.readSync(fd,chunk,0,chunk.length,null))>0;)h.update(chunk.subarray(0,n));return h.digest('hex');}
 finally{fs.closeSync(fd);}
}
async function hashFile(file,onBytes){const h=crypto.createHash('sha256');for await(const chunk of fs.createReadStream(file,{highWaterMark:1<<20})){h.update(chunk);onBytes?.(chunk.length);}return h.digest('hex');}
async function same(a,b){const x=stat(a),y=stat(b);if(!x||!y||x.size!==y.size)return false;return (await hashFile(a))===(await hashFile(b));}

// Archives unpack into a staging folder next to the game (same drive, so apply only renames). A second preview or
// the apply that follows reuses it while the archive is unchanged.
async function unpack(gameDir,archive){
 const s=stat(archive);if(!s)throw Error('IMPORT_SOURCE_MISSING');
 const staging=path.join(gameDir,STAGING_DIR),stamp=path.join(staging,'.source.json'),key=JSON.stringify({archive:path.resolve(archive).toLowerCase(),size:s.size,mtime:s.mtimeMs});
 try{if(fs.readFileSync(stamp,'utf8')===key)return path.join(staging,'files');}catch{}
 await fsp.rm(staging,{recursive:true,force:true});await fsp.mkdir(path.join(staging,'files'),{recursive:true});
 /* 2026-12-14 a patch's restore program that is a self-extracting archive: the archive appended to it is copied out
    and unpacked; the program itself is never started (core/patch-pack.cjs) */
 let pack=archive;
 try{
  if(/\.exe$/i.test(archive)){const found=require('./patch-pack.cjs').embedded(archive);if(!found)throw Error('IMPORT_EXTRACT_FAILED');
   pack=path.join(staging,'pack.'+found.ext);await require('node:stream/promises').pipeline(fs.createReadStream(archive,{start:found.at}),fs.createWriteStream(pack,{flags:'wx'}));}
  await require('../services/remote-games/install.cjs').unpack(pack,path.basename(pack),path.join(staging,'files'));
  if(pack!==archive)await fsp.rm(pack,{force:true});}
 catch(error){await fsp.rm(staging,{recursive:true,force:true});throw /^(IMPORT_|HOSTED_SPACE)/.test(error?.message)?error:Object.assign(Error('IMPORT_EXTRACT_FAILED'),{detail:String(error?.message||error).slice(0,300)});}
 await fsp.writeFile(stamp,key);return path.join(staging,'files');}

async function sourceRoot(gameDir,source,dataOnly){
 source=path.resolve(String(source||''));const s=stat(source);if(!s)throw Error('IMPORT_SOURCE_MISSING');
 const disc=require('./disc-image.cjs');
 let base=s.isDirectory()?source:ARCHIVE.test(source)?await unpack(gameDir,source):disc.IMAGE.test(source)?await discUnpack(gameDir,source):/\.exe$/i.test(source)?path.dirname(source):'';
 if(!base)throw Error('IMPORT_SOURCE_TYPE');
 /* E595 the same folder is the Japanese release when a Chinese patch only lies over it (patch.xp3 beside data.xp3):
    importing it means turning that patch off */
 if(path.resolve(base).toLowerCase()===path.resolve(gameDir).toLowerCase()){const ov=require('./overlay-patch.cjs').detect(gameDir);if(ov.translated)return {root:null,base,image:'',staged:false,overlay:ov};throw Error('IMPORT_SOURCE_SAME_FOLDER');}
 // A verified language pack can consist of a single matching script. Never treat one as an installer.
 if(dataOnly){const root=matchRoot(base,gameDir,1);if(!root)throw Error('IMPORT_SOURCE_MISMATCH');return {root,base,staged:false};}
 let root=matchRoot(base,gameDir),image='';
 /* E339: an archive holding a disc image (bin/cue, iso, img): read the disc and look again inside its files */
 if(!root&&!separateLauncher(base)){image=findImage(base);if(image){base=await discUnpack(gameDir,image);root=matchRoot(base,gameDir);}}
 return {root,base,image,staged:base.toLowerCase().startsWith(path.join(gameDir,STAGING_DIR).toLowerCase())};}

function findImage(dir){const stack=[[dir,2]];while(stack.length){const [d,depth]=stack.pop();let list;try{list=fs.readdirSync(d,{withFileTypes:true});}catch{continue;}
  const cue=list.find(e=>e.isFile()&&/\.cue$/i.test(e.name));if(cue)return path.join(d,cue.name);
  const img=list.find(e=>e.isFile()&&/\.(iso|img|bin)$/i.test(e.name)&&(stat(path.join(d,e.name))?.size||0)>50e6);if(img)return path.join(d,img.name);
  for(const e of list)if(e.isDirectory()&&depth>0&&!e.name.startsWith('.'))stack.push([path.join(d,e.name),depth-1]);}
 return '';}
// The disc's files go to a staging folder next to the game; reused while the image is unchanged.
async function discUnpack(gameDir,image){
 const disc=require('./disc-image.cjs'),data=disc.imageOf(path.resolve(image)),s=stat(data);if(!s)throw Error('IMPORT_SOURCE_MISSING');
 const dir=path.join(gameDir,STAGING_DIR,'disc'),stamp=path.join(dir,'.source.json'),key=JSON.stringify({image:data.toLowerCase(),size:s.size,mtime:s.mtimeMs});
 try{if(fs.readFileSync(stamp,'utf8')===key)return path.join(dir,'files');}catch{}
 await fsp.rm(dir,{recursive:true,force:true});await fsp.mkdir(path.join(dir,'files'),{recursive:true});
 try{await disc.extract(data,path.join(dir,'files'));}catch(error){await fsp.rm(dir,{recursive:true,force:true});throw /^IMPORT_/.test(error?.message)?error:Object.assign(Error('IMPORT_DISC_UNREADABLE'),{detail:String(error?.message||error).slice(0,300)});}
 await fsp.writeFile(stamp,key);return path.join(dir,'files');}

/* E338 (user 2026-11-10, The Song of Saya: the Steam build is Saya_Steam.exe + *.npk, the 2003 Japanese release is saya.exe
   + *.pak): a Japanese release of another build shares no files with this one, so nothing can be swapped. It is set up
   as its own copy instead: an archive is unpacked next to itself (a folder or program is used where it is), and its
   game program becomes this game's Japanese program. */
function separateLauncher(base){
 const found=[];const scan=(dir,depth)=>{let list;try{list=fs.readdirSync(dir,{withFileTypes:true});}catch{return;}
  for(const e of list){const f=path.join(dir,e.name);if(e.isFile()&&isLauncher(e.name))found.push(f);else if(e.isDirectory()&&depth>0&&!skipDir(e.name)&&!/(?:bak|backup|patch|补丁|備份|备份)/i.test(e.name))scan(f,depth-1);}};
 scan(base,3);
 const launchers=found.filter(f=>(stat(f)?.size||0)>=20000).sort((a,b)=>a.split(path.sep).length-b.split(path.sep).length||(stat(b)?.size||0)-(stat(a)?.size||0));
 return preferJapaneseLauncher(launchers,found);}
function freeFolder(dir){let out=dir,n=2;while(fs.existsSync(out))out=dir+' ('+(n++)+')';return out;}
function separatePlan(gameDir,source,info){
 const exe=separateLauncher(info.base);
 /* A disc image (bin/cue, iso, mdf, ccd) holds the installer, not the game: it has to be mounted and installed first. */
 /* E348: an InstallShield setup (data1.hdr + dataN.cab) is unpacked directly into a folder next to the archive or image;
    the setup program never runs. Anything else that only installs (msi, other setups) still becomes a mountable .iso. */
 if(!exe){const hdr=require('./installshield.cjs').findHeader(info.base);if(hdr){let files=[];try{files=require('./installshield.cjs').gameFiles(hdr);}catch{}
  const launcher=preferJapaneseLauncher(files.filter(f=>isLauncher(f.name)).sort((a,b)=>b.size-a.size)
   .map(f=>path.join(f.dir.replace(/^[\\/]+/,''),f.name)));
  if(launcher){const name=path.basename(source).replace(/\.(zip|7z|rar|iso|cue|bin|img)$/i,'').replace(/\s*\((?:bin|iso|img)[^)]*\)\s*$/i,'').replace(/[<>:"|?*]/g,'').trim()||'Japanese';
   return {root:path.dirname(hdr),cab:hdr,exe:launcher,target:freeFolder(path.join(path.dirname(path.resolve(source)),name)),move:true};}}}
 if(!exe&&info.image){const installer=fs.readdirSync(info.base).some(n=>/^(setup|install|autorun)\.(exe|inf)$/i.test(n))||walk(info.base,5000).some(r=>/\.(cab|msi)$/i.test(r));
  if(installer)return {installer:true,image:info.image};}
 if(!exe){const disc=(()=>{const stack=[[info.base,2]];while(stack.length){const [d,depth]=stack.pop();let list;try{list=fs.readdirSync(d,{withFileTypes:true});}catch{continue;}for(const e of list){if(e.isFile()&&/\.(bin|cue|iso|mdf|mds|ccd|img|nrg)$/i.test(e.name)&&(e.name.match(/\.(cue|iso|mds|ccd|nrg)$/i)||(stat(path.join(d,e.name))?.size||0)>50e6))return true;if(e.isDirectory()&&depth>0)stack.push([path.join(d,e.name),depth-1]);}}return false;})();throw Error(disc?'IMPORT_DISC_IMAGE':'IMPORT_SOURCE_NO_MATCH');}
 const root=path.dirname(exe);
 const target=info.staged?freeFolder(path.join(path.dirname(path.resolve(source)),path.basename(source).replace(/\.(zip|7z|rar)$/i,'').replace(/[<>:"|?*]/g,'').trim()||'Japanese')):root;
 return {root,exe:path.relative(root,exe),target,move:info.staged};}

async function plan(gameDir,source,executable,{archiveOnly=false,dataOnly=false,onProgress}={}){
 gameDir=path.resolve(String(gameDir||''));if(readManifest(gameDir))throw Error('ALREADY_IMPORTED');
 if(/\.(?:npa|zip)$/i.test(String(source||''))){
  const archive=await npa().plan(fs.realpathSync(gameDir),path.resolve(source),executable);
  if(archive)return {gameDir,archive};
 }
 if(archiveOnly)throw Error('IMPORT_NPA_CONFIRM');
 const info=await sourceRoot(gameDir,source,dataOnly),{root,staged}=info;
 if(info.overlay){
  const exe=launcherLanguage(executable)==='en'?preferJapaneseLauncher([executable],localLaunchers(path.dirname(executable))):'';
  /* 2026-12-14 the Japanese files the patch kept beside the game are copied over the ones in use (the patch's own
     backup stays); a restore pack is unpacked first and only its files that differ are taken */
  const replace=info.overlay.backups.map(b=>({file:b.file,from:path.join(gameDir,b.from),size:b.size})),taken=new Set(replace.map(r=>r.file.toLowerCase()));
  for(const pack of info.overlay.packs){
   const base=await unpack(gameDir,path.join(gameDir,pack.archive)),from=matchRoot(base,gameDir,1);if(!from)continue;
   const mine=new Map(walk(gameDir).map(r=>[r.toLowerCase(),r]));
   for(const rel of walk(from)){const target=mine.get(rel.toLowerCase()),file=path.join(from,rel);
    if(target&&!taken.has(target.toLowerCase())&&!(await same(file,path.join(gameDir,target)))){taken.add(target.toLowerCase());replace.push({file:target,from:file,size:stat(file).size,staged:true});}}
   break;}
  const remove=info.overlay.overlays.map(o=>({file:o.file,size:o.size}));
  /* 2026-12-19 a launcher that loads the patch at start (its import table names it, core/launcher-imports.cjs) cannot start
     once the patch is moved aside (サノバウィッチ: SabbatOfTheWitch_crack.exe and patch4.xp3, 0xC0000135) */
  const needed=require('./launcher-imports.cjs').needs(exe||executable,remove.map(r=>r.file));
  if(needed.length)throw Object.assign(Error('RESTORE_LAUNCHER_NEEDS_FILE'),{detail:needed.join(',')});
  return {gameDir,root:gameDir,staged:false,replace,add:[],remove,
   exe:exe?path.relative(gameDir,exe):'',overlay:true};}
 /* E409: Steam Saya + the 2003 Japanese script.pak: port the Japanese script into this build's script.npk instead */
 const saya=!dataOnly&&require('./saya-script-port.cjs').detect(gameDir,info.base);if(saya)return {gameDir,port:saya};
 /* E409 (user 2026-11-11): Steam Saya is never switched to the old saya.exe; only the script port is offered */
 if(!root&&require('./saya-script-port.cjs').steamArchive(gameDir))throw Error('IMPORT_SAYA_NEEDS_PAK');
 if(!root)return {separate:separatePlan(gameDir,source,info)};const theirs=walk(root),ours=walk(gameDir);
 const mine=new Map(ours.map(r=>[r.toLowerCase(),r])),them=new Set(theirs.map(r=>r.toLowerCase()));
 const replace=[],add=[],remove=[];let addedBytes=0,checked=0;
 for(const rel of theirs){const target=mine.get(rel.toLowerCase()),from=path.join(root,rel);onProgress?.({phase:'check',done:checked++,total:theirs.length});
  if(target){if(!(await same(from,path.join(gameDir,target))))replace.push({file:target,from,size:stat(from).size});}
  else{const size=stat(from)?.size||0;addedBytes+=size;add.push({file:rel,from,size});}}
 if(!dataOnly)for(const rel of ours)if(!them.has(rel.toLowerCase())&&OVERRIDE(path.basename(rel)))remove.push({file:rel,size:stat(path.join(gameDir,rel))?.size||0});
 /* 2026-12-10 恶性 (Fate/stay night REMASTERED): a release whose program or DLL needs Steam (or another licence) the
    player's copy does not need is never laid over the player's programs; it is set up as its own copy, as for another build (E338) */
 if(dataOnly&&[...replace,...add].some(r=>!dataFile(r.file)))throw Error('JP_UNSAFE_DATA');
 if([...replace,...add].some(r=>programFiles.addsLicence(r.from,path.join(gameDir,r.file))))return {separate:separatePlan(gameDir,source,info)};
 if(addedBytes>MAX_ADDED)throw Error('IMPORT_TOO_LARGE');
 const launchers=theirs.filter(r=>!r.includes(path.sep)&&isLauncher(r)).sort((a,b)=>(stat(path.join(root,b))?.size||0)-(stat(path.join(root,a))?.size||0));
 const installed=[...new Set([...launchers,...ours.filter(r=>!r.includes(path.sep)&&isLauncher(r))])];
 return {gameDir,root,staged,replace,add,remove,exe:dataOnly?'':preferJapaneseLauncher(launchers,installed)};}

async function preview(gameDir,source,executable,options){
 const p=await plan(gameDir,source,executable,options),list=a=>a.map(({file,size})=>({file,size}));
 if(p.archive)return archivePreview({...p.archive,size:p.archive.bytes.length});
 if(p.separate?.installer)return {state:'installer',image:p.separate.image};
 if(p.port){const r=require('./saya-script-port.cjs').build(fs.readFileSync(p.port.steam),fs.readFileSync(p.port.pak)).report;return {state:'port',textLines:r.textLines,matched:r.matched,rate:r.rate,joined:r.joined,cut:r.originalUnused.length,unmatched:r.unmatched.slice(0,50)};}
 if(p.separate)return {state:'separate',exe:p.separate.exe,target:p.separate.target,copy:p.separate.move};
 return {state:'preview',backupBytes:[...p.replace,...p.remove].reduce((sum,r)=>sum+(stat(path.join(p.gameDir,r.file))?.size||0),0),root:p.root,replace:list(p.replace),add:list(p.add),remove:list(p.remove),exe:p.exe,changes:p.replace.length+p.add.length+p.remove.length};}
function archivePreview(a){
 return {state:'preview',archive:true,archiveToken:a.token,coverage:a.coverage,replace:[{file:a.file,size:a.size}],add:[],remove:[],exe:'',changes:1};
}
async function discoverArchive(gameDir,executable){
 const dir=fs.realpathSync(gameDir);
 if(fs.existsSync(path.join(dir,BACKUP_DIR)))throw Error('ALREADY_IMPORTED');
 const {source,archive}=await npa().discover(dir,executable);
 return {...archivePreview(archive),source};
}

async function place(from,to,staged){await fsp.mkdir(path.dirname(to),{recursive:true});if(staged){try{await fsp.rename(from,to);return;}catch{}}await fsp.copyFile(from,to);}

async function apply(gameDir,source,previousExe='',{archiveToken,beforeWrite,dataOnly=false,onProgress}={}){
 onProgress?.({phase:'check'});
 const p=await plan(gameDir,source,previousExe,{archiveOnly:archiveToken!==undefined,dataOnly,onProgress});
 if(p.archive)return npa().apply(p.archive,path.join(p.archive.gameDir,BACKUP_DIR),ADAPTER,archiveToken,beforeWrite);
 if(p.separate?.installer)throw Error('IMPORT_DISC_INSTALLER');
 if(p.port)return applyPort(p.gameDir,p.port,previousExe);
 if(p.separate){const s=p.separate;
  if(s.cab){await fsp.mkdir(s.target,{recursive:true});try{await require('./installshield.cjs').extract(s.cab,s.target);}catch(error){await fsp.rm(s.target,{recursive:true,force:true});throw /^IMPORT_/.test(error?.message)?error:Object.assign(Error('IMPORT_INSTALLER_UNSUPPORTED'),{detail:String(error?.message||error).slice(0,300)});}await fsp.rm(path.join(path.resolve(gameDir),STAGING_DIR),{recursive:true,force:true});}
  else if(s.move){try{await fsp.rename(s.root,s.target);}catch{await fsp.cp(s.root,s.target,{recursive:true});}await fsp.rm(path.join(path.resolve(gameDir),STAGING_DIR),{recursive:true,force:true});}
  return {separate:true,installed:s.target,exe:path.join(s.target,s.exe),imported:0,replaced:0,added:0,removed:0};}
 if(!p.replace.length&&!p.add.length&&!p.remove.length){if(p.overlay)cleanup(p.gameDir);throw Error(p.overlay?'NOTHING_TO_RESTORE':'NOTHING_TO_IMPORT');}
 const changes=[...p.replace,...p.remove,...p.add];
 for(const r of changes){
  if(protectedPath(r.file))throw Error('IMPORT_UNSAFE_PATH');
  targetFile(p.gameDir,r.file);targetFile(p.gameDir,path.join(BACKUP_DIR,'files',r.file));
 }
 await space(p.gameDir,changes.reduce((sum,r)=>sum+r.size,0));
 const backup=path.join(p.gameDir,BACKUP_DIR,'files'),part=path.join(p.gameDir,BACKUP_DIR,'part'),done=[];
 /* real work for the progress bar: each file in use is hashed before it moves aside, each new file is copied and hashed */
 const work=r=>(r.kind!=='add'?stat(path.join(p.gameDir,r.file))?.size||0:0)+(r.kind!=='remove'?2*(r.size||0):0);
 const todo=[['replace',p.replace],['remove',p.remove],['add',p.add]].flatMap(([kind,list])=>list.map(r=>({...r,kind})));
 const totalBytes=todo.reduce((sum,r)=>sum+work(r),0);let bytes=0,files=0;
 const tell=()=>onProgress?.({phase:'copy',done:files,total:todo.length,bytes:Math.min(bytes,totalBytes),totalBytes});
 let told=0;const counted=n=>{bytes+=n;if(bytes-told>=8<<20){told=bytes;tell();}};
 tell();
 beforeWrite?.();
 // an import closed before its first file moved leaves empty folders behind (rmdir takes nothing else)
 if(!readManifest(p.gameDir)){fs.rmSync(manifestPath(p.gameDir)+'.megulit-tmp',{force:true});for(const d of ['files',''])try{fs.rmdirSync(path.join(p.gameDir,BACKUP_DIR,d));}catch{}}
 await fsp.mkdir(path.join(p.gameDir,BACKUP_DIR));
 const manifest={version:1,adapter:ADAPTER,at:new Date().toISOString(),exe:p.exe,previousExe:path.basename(String(previousExe||''))};
 try{
  // files leave the unpacked archive from here on: it is not taken for whole again after a failure
  for(const d of ['','disc'])await fsp.rm(path.join(p.gameDir,STAGING_DIR,d,'.source.json'),{force:true});
  await fsp.mkdir(backup);
  writeManifest(p.gameDir,{...manifest,state:'writing',files:todo.map(({file,kind})=>({file,kind}))});
  for(const [kind,rows] of [['replace',p.replace],['remove',p.remove],['add',p.add]]){
   for(const r of rows){
    const target=path.join(p.gameDir,r.file),keep=path.join(backup,r.file),entry={file:r.file,kind};
    if(kind!=='add'){
     await fsp.mkdir(path.dirname(keep),{recursive:true});
     entry.originalSha256=await hashFile(target,counted);
    }
    done.push(entry);
    if(kind!=='remove'){
     /* made ready beside the backup, so the game folder never holds a half copied file */
     await place(r.from,part,r.staged??p.staged);counted(r.size||0);
     const current=await fsp.stat(part);
     Object.assign(entry,{size:current.size,mtime:current.mtimeMs,patchedSha256:await hashFile(part,counted)});
    }
    note(p.gameDir,entry);
    if(kind!=='add'){await fsp.rename(target,keep);entry.moved=true;}
    if(kind!=='remove'){entry.placed=!stat(target);await place(part,target,true);}
    files++;tell();
   }
  }
  await fsp.rm(part,{force:true});
  writeManifest(p.gameDir,{...manifest,files:done.map(({moved,placed,...e})=>e)});
 }catch(error){
  // Undo what was already done so a failed import never leaves the game half replaced. What cannot be put back now stays in the
  // manifest, so restore() can finish it later.
  let failed=false;
  for(const e of done.reverse()){const target=path.join(p.gameDir,e.file),keep=path.join(backup,e.file);try{if(e.placed)fs.rmSync(target,{force:true});if(e.moved)fs.renameSync(keep,target);}catch{failed=true;}}
  if(failed)throw Error('IMPORT_ROLLBACK_INCOMPLETE');
  fs.rmSync(path.join(p.gameDir,BACKUP_DIR),{recursive:true,force:true});throw error;}
 await fsp.rm(path.join(p.gameDir,STAGING_DIR),{recursive:true,force:true});
 return {imported:done.length,replaced:p.replace.length,added:p.add.length,removed:p.remove.length,exe:p.exe?path.join(p.gameDir,p.exe):''};}

/* E409 The new script.npk is built in memory and checked before anything moves; the old one goes to the backup folder
   (the same manifest as other imports, so restore() puts it back), with the alignment report beside it. */
async function applyPort(gameDir,port,previousExe){
 const original=fs.readFileSync(port.steam),originalSha=crypto.createHash('sha256').update(original).digest('hex');
 const built=require('./saya-script-port.cjs').build(original,fs.readFileSync(port.pak));
 const file=path.relative(gameDir,port.steam),backup=path.join(gameDir,BACKUP_DIR,'files'),keep=path.join(backup,file),tmp=port.steam+'.megulit-new';
 await fsp.mkdir(path.dirname(keep),{recursive:true});
 /* the backup must hold the exact original before the game file is touched */
 try{await fsp.writeFile(tmp,built.buffer);await fsp.copyFile(port.steam,keep+'.check');try{if(await hashFile(keep+'.check')!==originalSha)throw Error('IMPORT_BACKUP_MISMATCH');}finally{await fsp.rm(keep+'.check',{force:true});}}
 catch(error){await fsp.rm(tmp,{force:true});throw error;}
 const manifest={version:1,adapter:ADAPTER,kind:'saya-port',at:new Date().toISOString(),exe:'',previousExe:path.basename(String(previousExe||''))};
 const entry={file,kind:'replace',size:built.buffer.length,originalSha256:originalSha,patchedSha256:crypto.createHash('sha256').update(built.buffer).digest('hex')};
 let away=false;
 try{writeManifest(gameDir,{...manifest,state:'writing',files:[entry]});
  await fsp.rename(port.steam,keep);away=true;try{await fsp.rename(tmp,port.steam);}catch(error){await fsp.rename(keep,port.steam);away=false;throw error;}}
 catch(error){
  if(away)throw Error('IMPORT_ROLLBACK_INCOMPLETE'); // the backup holds the only original: restore() puts it back
  await fsp.rm(tmp,{force:true});await fsp.rm(path.join(gameDir,BACKUP_DIR),{recursive:true,force:true});throw error;}
 const s=stat(port.steam),{unmatched,originalUnused,...summary}=built.report;
 fs.writeFileSync(path.join(gameDir,BACKUP_DIR,'saya-port-report.json'),JSON.stringify({...summary,unmatched,originalUnused},null,1));
 writeManifest(gameDir,{...manifest,files:[{...entry,mtime:s.mtimeMs}]});
 await fsp.rm(path.join(gameDir,STAGING_DIR),{recursive:true,force:true});
 return {port:true,imported:1,replaced:1,added:0,removed:0,exe:'',rate:summary.rate,textLines:summary.textLines,matched:summary.matched,cut:originalUnused.length};}

// Files changed after the import (a game update, another tool) are left alone and reported.
function restore(gameDir){
 gameDir=path.resolve(String(gameDir||''));const m=readManifest(gameDir);if(!m||m.adapter!==ADAPTER)throw Error('NOT_APPLIED');
 if(m.kind==='single-npa'){const resolved=fs.realpathSync(gameDir);return {...npa().restore(resolved,path.join(resolved,BACKUP_DIR),m),archive:true};}
 const skipped=[],cut=m.state==='writing';let restored=0; // cut: the import itself never finished, so its list may name files it did not reach
 const hash=hashSync;
 // Check every backup before moving any files, so a damaged backup leaves the installation intact.
 for(const e of m.files){
  if(!e.originalSha256||protectedPath(e.file))continue;
  const keep=targetFile(gameDir,path.join(BACKUP_DIR,'files',e.file));
  if(m.state&&!stat(keep))continue; // never moved, or already put back
  if(!stat(keep)||hash(keep)!==e.originalSha256)throw Error('RESTORE_HASH_MISMATCH');
 }
 if(!m.state)try{writeManifest(gameDir,{...m,state:'undoing'});}catch{} // an undo that is cut off can be finished as well; a full disk does not stop it
 if(m.kind==='saya-port')for(const e of m.files)fs.rmSync(targetFile(gameDir,e.file+'.megulit-new'),{force:true});
 for(const e of [...m.files].reverse()){
  if(protectedPath(e.file)){skipped.push(e.file);continue;}
  const target=targetFile(gameDir,e.file),keep=targetFile(gameDir,path.join(BACKUP_DIR,'files',e.file)),s=stat(target);
  if(s&&!s.isFile()){skipped.push(e.file);continue;} // a folder of the player's has that name now
  const ours=e.kind==='remove'?!s:s&&s.size===e.size&&(e.patchedSha256?hash(target)===e.patchedSha256:Math.abs(s.mtimeMs-e.mtime)<2);
  if(e.kind==='add'&&!s)continue; // already gone
  if(e.kind!=='add'&&m.state&&!stat(keep)){if(ours&&!e.originalSha256)skipped.push(e.file);continue;} // cut off before it moved, or already put back; without a hash the backup was never checked, and ours is still there
  if(!s&&stat(keep)){ // nothing in its place: cut off there, or the player deleted ours, maybe with its folder
   try{fs.mkdirSync(path.dirname(target),{recursive:true});}catch{skipped.push(e.file);continue;} // a file has the folder's name now
   fs.renameSync(keep,target);restored++;continue;}
  if(m.state&&e.originalSha256&&hash(target)===e.originalSha256){if(e.kind!=='add')fs.rmSync(keep);restored++;continue;} // the player put it back
  if(!ours||(e.kind!=='add'&&!stat(keep))){skipped.push(e.file);continue;}
  if(e.kind!=='remove')fs.rmSync(target,{force:true});
  if(e.kind!=='add')fs.renameSync(keep,target);
  /* E409: a file whose original hash was recorded must come back byte for byte */
  if(e.originalSha256&&hash(target)!==e.originalSha256)throw Error('RESTORE_HASH_MISMATCH');
  restored++;}
 /* cut off: done when the backup holds no original, whatever the list says; a new file that is not known as ours stays in the game */
 if(cut){const left=originals(gameDir);skipped.splice(0,skipped.length,...left.length?new Set([...skipped,...left]):[]);}
 if(!skipped.length){fs.rmSync(path.join(gameDir,BACKUP_DIR),{recursive:true,force:true});if(cut)cleanup(gameDir);}
 else if(restored||!cut)writeManifest(gameDir,{...m,...(cut?{}:{state:undefined}),files:m.files.filter(e=>skipped.includes(e.file))});
 return {restored,skipped,exe:m.previousExe?path.join(gameDir,m.previousExe):''};}

function cleanup(gameDir){fs.rmSync(path.join(path.resolve(String(gameDir||'')),STAGING_DIR),{recursive:true,force:true});}

function archiveManifest(dir){const m=readManifest(dir);return m?.adapter===ADAPTER&&m.kind==='single-npa'?m:null;}
function localArchive(executable,manifest=archiveManifest(path.dirname(executable))){
 if(!manifest)return null;
 try{const dir=fs.realpathSync(path.dirname(executable));return npa().local(path.join(dir,path.basename(executable)),path.join(dir,BACKUP_DIR),manifest);}
 catch{return null;}
}
function archiveStamp(executable,manifest){
 try{
  const dir=path.dirname(executable),file=manifest.files[0]?.file;
  if(!file||path.basename(file)!==file)return 'stale';
  const stamp=npa().snapshot;
  return JSON.stringify([manifest.indexSha256,stamp(executable),stamp(path.join(dir,file)),stamp(path.join(dir,BACKUP_DIR,'pairs.json'))]);
 }catch{return 'stale';}
}
module.exports={separateLauncher,preview,discoverArchive,apply,restore,cleanup,readManifest,archiveManifest,localArchive,archiveStamp,ADAPTER,BACKUP_DIR,_internal:{matchRoot,walk,OVERRIDE,skipDir,skipFile,protectedPath}};
