// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const kit=require('../services/original-engines/kit.cjs');/* E580 shared engine kit */
// E237 Japanese restore: a game that ships its Japanese text can be switched back to it, per engine adapter.
// Explicit restore actions and verified launch choices keep a backup and a manifest
// (original and patched SHA-256), and restore only puts back files that still hold our patched bytes.
// Adapters:
//   siglus-dbs  Siglus multi-language tables (dat/*.dbs, one string column per language). The Japanese column is
//               copied into every other filled language column; X_xx.dbs locale twins take the base table's strings.
// detect() also reports locale file sets (Scene*.pck / Gameexe*.dat, *_jp archives) that other adapters will use.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');

const DBS_KEY=Buffer.from([0x2D,0x62,0xF4,0x89]);
const D3_KEYS=[Buffer.from([0x0E,0xC7,0x90,0x71]),Buffer.from([0x35,0xF1,0x9B,0x49])];
// Which of the two keys each 4-byte group uses; an 80-step cycle from the engine's table cipher.
const D3_ROUTE=[0,1,1,0,0,0,1,1,0,0,0,1,1,0,0,0,1,1,0,0,1,1,1,0,0,1,1,1,0,0,1,1,0,0,0,1,0,0,0,0,1,0,0,0,0,1,0,0,1,1,0,1,1,1,1,0,1,1,1,1,0,1,1,1,1,1,1,0,0,1,1,1,0,0,1,1,1,0,0,1];
const BACKUP_DIR='.megulit-japanese',KANA=/[぀-ヿ]/,HAN_ONLY_CN=/[一-鿿]/;

const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
/* the engine XORs whole dwords only; a 1-3 byte tail stays plain (SiglusSceneScriptUtility dbs.py _xor32_inplace) */
function xorKey(buf,offset){const out=Buffer.from(buf.subarray(offset)),n=out.length&~3;for(let i=0;i<n;i++)out[i]^=DBS_KEY[i%4];return out;}
function route(data){const out=Buffer.alloc(data.length);for(let i=0;i<data.length;i++)out[i]=data[i]^D3_KEYS[D3_ROUTE[(i>>2)%D3_ROUTE.length]][i%4];return out;}
/* E580 the distance-back LZ shared with Siglus scenes and Interheart (kit.lzDistance) */
function lzss(src,maxOutputLength=Infinity){
 const end=src.readUInt32LE(0),size=src.readUInt32LE(4);if(end<8||end>src.length||size<=0)throw Error('DBS_COMPRESSION');
 if(size>maxOutputLength)throw Error('EMBEDDED_BYTE_BUDGET');
 try{return kit.lzDistance(src.subarray(0,end),size,{at:8,strict:true});}catch(e){throw Error(e.message==='LZ_SHORT'?'DBS_TRUNCATED':'DBS_LZ');}}
function literal(data){ // stored as literal runs; the engine reads it with the same decoder
 const flagBytes=Math.ceil(data.length/8),out=Buffer.alloc(8+data.length+flagBytes);out.writeUInt32LE(out.length,0);out.writeUInt32LE(data.length,4);
 let s=0,d=8;while(s<data.length){const n=Math.min(8,data.length-s);out[d++]=(1<<n)-1;data.copy(out,d,s,s+n);s+=n;d+=n;}return out;}
function decrypt(file,{maxOutputLength}={}){if(file.length<12)throw Error('DBS_SHORT');return {marker:file.readUInt32LE(0),raw:route(lzss(xorKey(file,4),maxOutputLength))};}
function encrypt(marker,raw){const packed=literal(route(raw)),out=Buffer.alloc(packed.length+4);out.writeUInt32LE(marker,0);packed.copy(out,4);for(let i=0,n=packed.length&~3;i<n;i++)out[i+4]^=DBS_KEY[i%4];return out;}

function parse(raw,marker,{maxCells=Infinity,maxStringBytes=Infinity}={}){
 const u=o=>raw.readUInt32LE(o),[size,rows,cols,,fmt,data,text]=[0,4,8,12,16,20,24].map(u);
 if(text<28||text>size||size>raw.length||data+rows*cols*4>text)throw Error('DBS_LAYOUT');
 if(rows>maxCells||cols>maxCells||rows*cols>maxCells)throw Error('EMBEDDED_ROW_BUDGET');
 const columns=[...Array(cols)].map((_,i)=>({id:u(fmt+i*8),type:u(fmt+i*8+4)})),unicode=marker!==0;
 let remaining=maxStringBytes;
 const str=off=>{
  const s=text+off;let e=s;
  if(unicode)while(e+1<raw.length&&!(raw[e]===0&&raw[e+1]===0)){e+=2;if(e-s>remaining)throw Error('EMBEDDED_BYTE_BUDGET');}
  else while(e<raw.length&&raw[e]){e++;if(e-s>remaining)throw Error('EMBEDDED_BYTE_BUDGET');}
  remaining-=e-s;
  return unicode?raw.subarray(s,e).toString('utf16le'):new TextDecoder('shift_jis').decode(raw.subarray(s,e));
 };
 const cells=[...Array(rows)].map((_,r)=>columns.map((c,ci)=>{const v=u(data+(r*cols+ci)*4);return c.type===0x53?str(v):v;}));
 return {rows,cols,columns,cells,data,text,unicode};
}
function rebuild(raw,marker,table,cells){ // keep the header, index and column table; rewrite the string pool
 if(!table.unicode)throw Error('DBS_NOT_UNICODE');
 // Like the engine's own tables: one string per cell in row order (no shared offsets) and the
 // decoded table zero-padded to 32 bytes; a deduplicated pool crashed CLANNAD (0xC0000005).
 const head=Buffer.from(raw.subarray(0,table.text)),pool=[];let size=0;
 cells.forEach((row,r)=>row.forEach((v,c)=>{if(table.columns[c].type!==0x53)return;const b=Buffer.from(v+'\0','utf16le');head.writeUInt32LE(size,table.data+(r*table.cols+c)*4);pool.push(b);size+=b.length;}));
 const body=Buffer.concat([head,...pool]),out=Buffer.alloc(Math.ceil(body.length/32)*32);body.copy(out);out.writeUInt32LE(body.length,0);return out;
}

function languageColumns(table){ // per string column: share of non-empty cells holding kana / CJK
 return table.columns.map((c,i)=>{if(c.type!==0x53)return null;let filled=0,kana=0,han=0;for(const row of table.cells){const v=row[i];if(!v)continue;filled++;if(KANA.test(v))kana++;else if(HAN_ONLY_CN.test(v))han++;}return {index:i,filled,kana:filled?kana/filled:0,han:filled?han/filled:0};}).filter(Boolean);
}
// A target must read as a translation of the Japanese column: filled on most rows where Japanese is filled, not
// identifiers or file names (letters/digits without spaces), and with no kana of its own (a reading column is not one).
// E373 (Summer Pockets chara_name/namae_all, 2026-11-13): a one-word English name (Shiroha, Umi) is a translation,
// not an identifier; only a token with a digit or a path/key character (BGM01, bg_01.png, a:b) counts as one.
const IDENT=/^[A-Za-z0-9_.\\/:#@-]*$/,IDENT_MARK=/[0-9_.\\/:#@]/;
const isIdent=v=>IDENT.test(v)&&IDENT_MARK.test(v);
function nameColumn(options){
 const id=options?.siglusDbsNameColumn;
 if(id===undefined||id===null)return null;
 if(!Number.isSafeInteger(id)||id<0||id>0x7fffffff)throw Error('SIGLUS_DBS_COLUMN_INVALID');
 return id;
}
function translationColumns(table,langs,jp,nameId=null){
 const rowsJp=table.cells.filter(r=>r[jp]);if(!rowsJp.length)return [];
 return langs.filter(c=>{if(c.index===jp||!c.filled||c.kana>.1||table.columns[c.index].id===nameId)return false;
  let paired=0,ident=0,distinct=new Set();for(const r of rowsJp){const v=r[c.index];if(!v)continue;paired++;distinct.add(v);if(isIdent(v))ident++;}
  return paired/rowsJp.length>=.6&&ident/Math.max(1,paired)<.3&&distinct.size>=Math.min(5,rowsJp.length*.5);});
}
// E373: name tables key a speaker as 「うみ／うみ４歳」 (shown name／variant note) and the translations hold the shown
// name only. When the translated cell has no slash of its own, only the part before 「／」 is what the game shows.
function shownJapanese(jp,old){const i=jp.indexOf('／');return i>0&&!/[\/／]/.test(String(old||''))?jp.slice(0,i):jp;}
function datDir(gameDir){const d=path.join(gameDir,'dat');return fs.existsSync(d)&&fs.readdirSync(d).some(f=>/\.dbs$/i.test(f))?d:'';}

function safeFile(root,...parts){
 if(require('./save-path.cjs').protectedPath(path.join(...parts)))throw Error('SIGLUS_BACKUP_CONFLICT');
 const file=require('../services/embedded-japanese.cjs')._internal.target(root,path.join(...parts));
 if(fs.existsSync(file)&&!fs.lstatSync(file).isFile())throw Error('SIGLUS_BACKUP_CONFLICT');
 return file;
}
function checkedEntry(entry){
 if(!entry||typeof entry.file!=='string'||!/^([^\\/:]+)\.dbs$/i.test(entry.file)||
    ![entry.originalSha256,entry.patchedSha256].every(h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h)))throw Error('SIGLUS_BACKUP_CONFLICT');
 return entry;
}
function chineseStory(gameDir,manifest){
 const dat=datDir(gameDir);
 if(!dat||!fs.existsSync(path.join(gameDir,'SceneZH.pck')))return null;
 const names=fs.readdirSync(dat).filter(f=>/^text\d+\.dbs$/i.test(f));
 if(!names.length)return null;
 const engine=require('../services/original-engines/scenes.cjs').ENGINES.siglus,tables=[],digests=new Map();
 for(const name of names){
  const old=manifest?.files?.find(e=>e.file===name);
  const file=old?safeFile(gameDir,BACKUP_DIR,'dat',name):safeFile(gameDir,'dat',name);
  if(!fs.existsSync(file))throw Error('SIGLUS_BACKUP_CONFLICT');
  const bytes=fs.readFileSync(file),hash=sha(bytes);
  if(old&&checkedEntry(old).originalSha256!==hash)throw Error('SIGLUS_BACKUP_CONFLICT');
  digests.set(name,hash);tables.push({name,...engine.readDbs(bytes,name)});
 }
 const proof=engine.storyProof(gameDir,tables);
 return {...proof,files:proof.files.map(file=>({file,sha256:digests.get(file)}))};
}

function siglusPlan(gameDir,options={}){
 const nameId=nameColumn(options);
 const dir=datDir(gameDir);if(!dir)return null;
 const storyFor=fs.existsSync(path.join(gameDir,'SceneZH.pck'))?
  require('../services/original-engines/scenes.cjs').ENGINES.siglus.storyRestorePlanner(gameDir,nameId):null;
 const files=fs.readdirSync(dir).filter(f=>/\.dbs$/i.test(f)),changes=[];let japanese=null,targets=new Set(),cells=0,japaneseTables=0;
 for(const name of files){
  const twin=name.match(/^(.*)_(en|eng|zh|cn|ch|chs|cht|sc|tc|tw|ko|kr|ru)\.dbs$/i); /* E373: Summer Pockets ships sfight_*_ch.dbs */
  let file,decoded,table;try{file=fs.readFileSync(path.join(dir,name));decoded=decrypt(file);table=parse(decoded.raw,decoded.marker);}catch{continue;}
  if(twin){const base=files.find(f=>f.toLowerCase()===(twin[1]+'.dbs').toLowerCase());if(!base)continue;
   try{const b=decrypt(fs.readFileSync(path.join(dir,base))),bt=parse(b.raw,b.marker);if(bt.rows!==table.rows||bt.cols!==table.cols)continue;
    if(!languageColumns(bt).some(c=>c.kana>.3))continue;
    const next=table.cells.map((row,r)=>row.map((v,c)=>table.columns[c].type===0x53&&bt.cells[r][c]?bt.cells[r][c]:v));
    let n=0;next.forEach((row,r)=>row.forEach((v,c)=>{if(v!==table.cells[r][c])n++;}));if(n)changes.push({name,file,decoded,table,next,changed:n,kind:'twin',from:base});cells+=n;}catch{}continue;}
  /* E373: a table with locale twins (X_en.dbs, X_ch.dbs) is the Japanese base itself, never a multi-language table */
  {const stem=name.replace(/\.dbs$/i,'').toLowerCase();if(files.some(f=>f.toLowerCase().startsWith(stem+'_')&&/^(.*)_(en|eng|zh|cn|ch|chs|cht|sc|tc|tw|ko|kr|ru)\.dbs$/i.test(f)))continue;}
  const langs=languageColumns(table),jp=langs.filter(c=>c.filled).sort((a,b)=>b.kana-a.kana)[0];
  if(jp&&jp.kana>=.3)japaneseTables++;
  const story=storyFor?.(name,table);
  const guess=jp?.kana>=.3&&langs.filter(c=>c.filled).length>=2;
  if(!guess&&!story)continue;
  const from=story?.from??jp.index;
  if(japanese==null)japanese=from;
  const tgt=new Set(guess?translationColumns(table,langs,jp.index,nameId).map(c=>c.index):[]);
  if(story){
   tgt.delete(from);
   // Keep other legacy language targets. On disagreement, verify each active Chinese row.
   if(jp?.index!==from)tgt.delete(story.to);
  }
  const next=table.cells.map(row=>row.map((v,c)=>tgt.has(c)&&row[jp.index]?shownJapanese(row[jp.index],v):v));
  if(story){
   for(const r of story.rows)next[r][story.to]=table.cells[r][from];
   tgt.add(story.to);
  }
  tgt.forEach(c=>targets.add(c));
  let n=0;next.forEach((row,r)=>row.forEach((v,c)=>{if(v!==table.cells[r][c])n++;}));
  if(n)changes.push({name,file,decoded,table,next,changed:n,kind:'column',from,to:[...tgt]});cells+=n;
 }
 return {adapter:'siglus-dbs',dir,japaneseColumn:japanese,targetColumns:[...targets],changes,cells,japaneseTables};
}

/* E326 YU-RIS (user 2026-11-10, 女装山脈 with the 1.1 Chinese patch had no Japanese): the Japanese scripts stay in
   ysbin.ypf; a Chinese patch adds update*.ypf next to the exe, which the engine loads over ysbin. Restoring moves the
   script-carrying update archives into the backup folder; undo moves them back. Only when the folder shows a Chinese
   patch (an exe or folder named cn/chs/汉化/中文), so an official update archive is never touched. */
function yurisPlan(gameDir){
 const names=fs.readdirSync(gameDir),ysbin=[path.join(gameDir,'ysbin.ypf'),path.join(gameDir,'pac','ysbin.ypf')].find(f=>fs.existsSync(f));if(!ysbin)return null;
 const chinese=names.some(n=>/(cn\d|chs|汉化|中文|簡體|简体)/i.test(n));
 const updates=names.filter(n=>/^update\d*\.ypf$/i.test(n)).filter(n=>{try{const fd=fs.openSync(path.join(gameDir,n),'r'),b=Buffer.alloc(Math.min(fs.fstatSync(fd).size,1<<20));fs.readSync(fd,b,0,b.length,0);fs.closeSync(fd);return b.slice(0,3).toString('latin1')==='YPF'&&(b.includes(Buffer.from('ysbin\\','latin1'))||b.includes(Buffer.from('ysbin\\','latin1').map(x=>x^0xFF)));}catch{return false;}});
 return {adapter:'yuris-update',ysbin,chinese,updates:chinese?updates:[]};
}
function yurisApply(gameDir,plan){
 const backup=path.join(gameDir,BACKUP_DIR,'yuris');fs.mkdirSync(backup,{recursive:true});const files=[];
 for(const n of plan.updates){const from=path.join(gameDir,n),buf=fs.readFileSync(from);fs.renameSync(from,path.join(backup,n));files.push({file:n,originalSha256:sha(buf),kind:'moved'});}
 writeAtomic(manifestPath(gameDir),Buffer.from(JSON.stringify({version:1,adapter:'yuris-update',at:new Date().toISOString(),files},null,1)));
 return {applied:files.length,cells:0};
}
function yurisRestore(gameDir,manifest){
 const backup=path.join(gameDir,BACKUP_DIR,'yuris'),skipped=[];let restored=0;
 for(const e of manifest.files){if(!/^update\d*\.ypf$/i.test(e.file)||require('./save-path.cjs').protectedPath(e.file)){skipped.push(e.file);continue;}const keep=safeFile(backup,e.file),target=safeFile(gameDir,e.file);
  if(!fs.existsSync(keep)||fs.existsSync(target)){skipped.push(e.file);continue;}fs.renameSync(keep,target);restored++;}
 if(!skipped.length)fs.rmSync(path.join(gameDir,BACKUP_DIR),{recursive:true,force:true});
 return {restored,skipped};
}

function manifestPath(gameDir){return path.join(gameDir,BACKUP_DIR,'manifest.json');}
function readManifest(gameDir){try{return JSON.parse(fs.readFileSync(manifestPath(gameDir),'utf8'));}catch{return null;}}

/* E525 multi-language releases (KiriKiri / Unity / Steam language): switch the game's own language setting */
const langSwitch=()=>require('./game-language-switch.cjs'),artemis=()=>require('./artemis-language.cjs');
function detect(gameDir,options={}){
 gameDir=path.resolve(String(gameDir||''));if(!fs.existsSync(gameDir))return {state:'missing'};
 const manifest=readManifest(gameDir);
 if(manifest?.adapter==='utage-embedded')return {state:'applied',adapter:'utage-embedded',files:manifest.files.length,cells:manifest.coverage?.rows||0,pending:0,coverage:manifest.coverage};
 if(manifest?.adapter==='language-switch')return langSwitch().detect(gameDir,options);
 if(manifest?.adapter==='artemis-pfs')return artemis().detect(gameDir);
 if(manifest?.adapter==='yuris-update')return {state:'applied',adapter:'yuris-update',files:manifest.files.length,cells:0,pending:0,manifest:{at:manifest.at,files:manifest.files.length}};
 const yuris=yurisPlan(gameDir);if(yuris&&yuris.updates.length)return {state:'restorable',adapter:'yuris-update',files:yuris.updates.length,cells:0,pending:yuris.updates.length,manifest:null};
 const siglus=siglusPlan(gameDir,options);
 let chinese;
 if(!manifest&&!siglus?.japaneseTables&&!siglus?.changes.length&&require('../services/original-engines/siglus-pck.cjs').onlyChinesePacks(gameDir)){
  const steam=langSwitch()._internal.steamApp(gameDir);
  if(steam)return {state:'steam-language-pack',current:steam.current,steamJapanese:options.steamJapanese};
 }
 if(siglus){
  try{chinese=chineseStory(gameDir,manifest);}catch{chinese={conflict:true};}
  if(chinese&&(chinese.conflict||!chinese.body))return {state:manifest?'applied':'resources',adapter:'siglus-dbs',chinese,files:manifest?.files?.length||0,cells:0,pending:0};
 }
 /* E373: a third-party Japanese patch (a JapanesePatch folder with its own backups) may already have rewritten some
    tables; MeguLit then backs up those patched files, so undo returns to that patch, not to the Steam original. */
 const externalPatch=['JapanesePatch'].find(n=>fs.existsSync(path.join(gameDir,n,'backup')))||'';
 if(siglus&&(siglus.changes.length||manifest))return {state:manifest?'applied':'restorable',adapter:'siglus-dbs',chinese,externalPatch,files:siglus.changes.length,cells:siglus.cells,japaneseColumn:siglus.japaneseColumn,targetColumns:siglus.targetColumns,pending:siglus.changes.length,manifest:manifest&&{at:manifest.at,files:manifest.files.length}};
 /* E294 (user report 2026-11-10: a friend's Steam CLANNAD stayed Chinese after the restore): the Steam release's tables hold
    English and Chinese only; the Japanese text comes from a separate Japanese patch. No Japanese column anywhere means
    there is nothing to restore, not "already Japanese". */
 if(siglus&&!siglus.japaneseTables)return {state:'none',adapter:'siglus-dbs',reason:'NO_JAPANESE_TEXT'};
 if(siglus)return {state:'already',adapter:'siglus-dbs'};
 /* E595 a Chinese patch over the Japanese release in this folder: not "already Japanese" (core/overlay-patch.cjs) */
 const ov=require('./overlay-patch.cjs').detect(gameDir),n=ov.overlays.length+ov.backups.length+ov.packs.length;
 /* 2026-12-14 the patch's uninstall program that cannot be read as an archive: named in every answer from here on,
    so the dialog can say MeguLit will not run it */
 const noted=r=>ov.uninstallers.length?{...r,uninstallers:ov.uninstallers}:r;
 /* 2026-12-14 the work the restore does, in bytes, so the window can say about how long it takes before it starts:
    a file in use is hashed before it moves aside; a kept Japanese file is copied and hashed; a restore pack is unpacked too */
 const size=rel=>{try{return fs.statSync(path.join(gameDir,rel)).size;}catch{return 0;}};
 const work=()=>ov.backups.reduce((sum,b)=>sum+size(b.file)+2*size(b.from),0)+ov.overlays.reduce((sum,o)=>sum+(o.size||0),0)+ov.packs.reduce((sum,p)=>sum+3*size(p.archive),0);
 /* 2026-12-19 the launcher loads the patch itself at start: moving it aside would leave a program that cannot start
    (core/launcher-imports.cjs); the Japanese original has to come from elsewhere */
 if(ov.translated&&options.executable){const needed=require('./launcher-imports.cjs').needs(options.executable,ov.overlays.map(o=>o.file));if(needed.length)return noted({state:'launcher-needs-patch',adapter:'overlay-patch',files:needed,executable:options.executable});}
 if(ov.translated)return noted({state:'restorable',adapter:'overlay-patch',files:n,overlays:ov.overlays.map(o=>o.file),backups:ov.backups.map(b=>({file:b.file,from:b.from})),packs:ov.packs.map(p=>p.archive),evidence:ov.evidence,cells:0,pending:n,bytes:work(),manifest:null});
 {const ls=langSwitch().detect(gameDir,options);if(ls.state!=='none')return noted(ls);}
 /* E591 Artemis multi-language: an added archive picks the Japanese text (core/artemis-language.cjs) */
 {const ar=artemis().detect(gameDir);if(ar.state!=='none')return noted(ar);}
 /* 2026-12-19 KiriKiri releases with one launcher and one archive set per language (ファタモルガーナの館): the selected launcher
    says which language starts; switching picks the other launcher and writes nothing (core/language-file-sets.cjs) */
 if(options.executable){const set=require('./language-file-sets.cjs').detect(gameDir,options.executable);if(set)return noted(set);}
 const names=fs.readdirSync(gameDir);
 const localeSets=names.filter(n=>/^(scene|gameexe)(jp|ja|en|zh|cn|tw)?\.(pck|dat)$/i.test(n)||/_(jp|ja)\.(xp3|pck|arc|dat)$/i.test(n));
 if(localeSets.length)return noted({state:'unsupported',reason:'LOCALE_FILE_SET',files:localeSets});
 return noted({state:'none'});
}

/* Native first (the same GameProcess.exe launch and patch-swap use): a cold PowerShell start under build or render load
   ran past 40 s twice and the check gave up with PROCESS_QUERY_FAILED. Each .exe in the folder (and one level down) is
   asked by name and full path. An unavailable helper falls back to the PowerShell scan, while denied access must stop a write. */
function nativeRunning(gameDir){
 const tool=path.join(__dirname,'..','native','GameProcess.exe');if(!fs.existsSync(tool))return null;
 const exes=[];const add=d=>{let names=[];try{names=fs.readdirSync(d,{withFileTypes:true});}catch(error){if(['EACCES','EPERM'].includes(error.code))throw Error('PROCESS_QUERY_FAILED');return [];}for(const e of names)if(e.isFile()&&/\.exe$/i.test(e.name))exes.push(path.join(d,e.name));return names;};
 for(const e of add(gameDir))if(e.isDirectory()&&!e.name.startsWith('.megulit-')&&!require('./save-path.cjs').protectedPath(e.name))add(path.join(gameDir,e.name));
 if(!exes.length||exes.length>40)return null;
 for(const exe of exes){let out;try{out=require('node:child_process').execFileSync(tool,['--patch-check',exe],{encoding:'utf8',windowsHide:true,timeout:15000}).trim();}catch(error){if(['EACCES','EPERM'].includes(error.code))throw Error('PROCESS_QUERY_FAILED');return null;}
  if(out==='running')return true;if(out!=='absent')throw Error('PROCESS_QUERY_FAILED');}
 return false;
}
function gameRunning(gameDir){
 try{gameDir=fs.realpathSync.native(path.resolve(gameDir));}catch{}
 {const quick=nativeRunning(gameDir);if(quick!==null)return quick;}
 // PowerShell prints in the console code page unless told otherwise; Japanese and Chinese paths must come back as UTF-8.
 // A cold PowerShell start can take well over 15 s on a busy machine; a timeout used to read as "not running",
 // so the check now waits longer and asks a second time before giving up.
 const dir=path.resolve(gameDir).toLowerCase()+path.sep;
 for(let attempt=0;attempt<2;attempt++){
  try{const out=require('node:child_process').execFileSync('powershell.exe',['-NoProfile','-Command',"[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; Get-Process | Where-Object { $_.Path } | ForEach-Object { $_.Path }"],{encoding:'utf8',windowsHide:true,timeout:40000});
   const seen=new Set();
   return out.replace(/^﻿/,'').split(/\r?\n/).some(p=>{
    if(p.toLowerCase().startsWith(dir))return true;
    const folder=path.dirname(p);
    if(!p||seen.has(folder)||!path.isAbsolute(folder))return false;
    seen.add(folder);
    try{return (fs.realpathSync.native(folder).toLowerCase()+path.sep).startsWith(dir);}catch{return false;}
   });}catch{}
 }
 /* both checks failed: writing over files the game may hold open is not safe, so say so instead of "not running" */
 throw Error('PROCESS_QUERY_FAILED');
}
/* E590 a rename can fail for a moment on Windows (antivirus / indexer holding the file, EPERM/EBUSY): wait and retry;
   on a final failure the temp file is removed so nothing half-written stays in the game folder */
function writeAtomic(file,data,beforeRename){
 const tmp=path.join(path.dirname(file),crypto.randomUUID()+'.'+path.basename(file)+'.megulit-tmp');
 let created=false;
 try{
  const fd=fs.openSync(tmp,'wx');created=true;
  try{fs.writeFileSync(fd,data);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  for(let i=0;;i++){
   beforeRename?.();
   try{fs.renameSync(tmp,file);created=false;return;}
   catch(error){
    if(i>=8||!['EPERM','EBUSY','EACCES'].includes(error.code))throw error;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,150*(i+1));
   }
  }
 }finally{if(created)try{fs.unlinkSync(tmp);}catch{}}
}

function apply(gameDir,options={}){
 gameDir=path.resolve(String(gameDir||''));if(gameRunning(gameDir))throw Error('GAME_RUNNING');
 if(Object.hasOwn(options,'embeddedScanToken'))return require('../services/embedded-japanese.cjs').apply(gameDir,{scanToken:options.embeddedScanToken,progress:options.embeddedProgress});
 const prior=readManifest(gameDir);
 if(fs.existsSync(manifestPath(gameDir))&&!prior)throw Error('SIGLUS_BACKUP_CONFLICT');
 const chinese=chineseStory(gameDir,prior);
 if(chinese&&!chinese.body)throw Error('SIGLUS_CHINESE_STORY_MISSING');
 const repaired=repairNameColumns(gameDir,options);if(repaired.repaired)return {applied:repaired.applied,cells:repaired.cells||0,repaired:true};
 {const y=readManifest(gameDir)?null:yurisPlan(gameDir);if(y&&y.updates.length)return yurisApply(gameDir,y);}
 const plan=siglusPlan(gameDir,options);if(!plan||!plan.changes.length){if(!readManifest(gameDir)&&langSwitch().detect(gameDir,options).state==='restorable')return langSwitch().apply(gameDir,options);if(!readManifest(gameDir)&&artemis().detect(gameDir).state==='restorable')return artemis().apply(gameDir,{bilingual:options.bilingual});throw Error('NOTHING_TO_RESTORE');}
 const release=require('../services/embedded-japanese.cjs')._internal.acquireLock(gameDir,true);
 try{return applyTables(gameDir,plan,prior,chinese);}finally{release();}
}
function encodeTable(decoded,table,next){
 const raw=rebuild(decoded.raw,decoded.marker,table,next),enc=encrypt(decoded.marker,raw),back=decrypt(enc),check=parse(back.raw,back.marker);
 if(back.marker!==decoded.marker||!back.raw.equals(raw)||check.rows!==table.rows||check.cols!==table.cols||
   check.cells.some((row,i)=>row.some((value,j)=>value!==next[i][j])))throw Error('ROUNDTRIP_FAILED');
 return enc;
}
function applyTables(gameDir,plan,prior,chinese){
 const journal=safeFile(gameDir,BACKUP_DIR,'manifest.json');
 if(JSON.stringify(readManifest(gameDir))!==JSON.stringify(prior)||prior&&prior.adapter!=='siglus-dbs')throw Error('SIGLUS_BACKUP_CONFLICT');
 const entries=(prior?.files||[]).map(e=>({...checkedEntry(e)})),built=[];
 const byName=new Map(entries.map(e=>[e.file,e]));
 if(byName.size!==entries.length)throw Error('SIGLUS_BACKUP_CONFLICT');
 for(const e of entries){
  const keep=safeFile(gameDir,BACKUP_DIR,'dat',e.file);
  if(!fs.existsSync(keep)||sha(fs.readFileSync(keep))!==e.originalSha256)throw Error('SIGLUS_BACKUP_CONFLICT');
 }
 for(const c of plan.changes){
  const enc=encodeTable(c.decoded,c.table,c.next);
  built.push({name:c.name,before:c.file,after:enc,kind:c.kind,changed:c.changed});
 }
 // A partly translated table may have no writable language column. Preserve those verified rows too.
 for(const f of chinese?.files||[]){
  const item=built.find(c=>c.name===f.file),old=byName.get(f.file);
  if(old){if(old.originalSha256!==f.sha256)throw Error('SIGLUS_BACKUP_CONFLICT');continue;}
  const bytes=item?.before||fs.readFileSync(safeFile(gameDir,'dat',f.file));
  if(sha(bytes)!==f.sha256)throw Error('SIGLUS_BACKUP_CONFLICT');
  if(!item)built.push({name:f.file,before:bytes,after:null,kind:'chinese-source',changed:0});
 }
 for(const item of built){
  const old=byName.get(item.name),before=sha(item.before);
  item.target=safeFile(gameDir,'dat',item.name);item.keep=safeFile(gameDir,BACKUP_DIR,'dat',item.name);
  if(sha(fs.readFileSync(item.target))!==before||old&&![old.originalSha256,old.patchedSha256,old.previousPatchedSha256].includes(before))throw Error('SIGLUS_BACKUP_CONFLICT');
  item.original=old?.originalSha256||before;item.patched=item.after?sha(item.after):before;
  const exists=fs.existsSync(item.keep);
  if(exists&&sha(fs.readFileSync(item.keep))!==item.original)throw Error('SIGLUS_BACKUP_CONFLICT');
  const entry={...old,file:item.name,kind:item.kind,changed:item.changed,originalSha256:item.original,patchedSha256:item.patched};
  if(old&&before!==item.original&&before!==item.patched)entry.previousPatchedSha256=before;
  if(exists&&!old)entry.keepBackup=true;
  byName.set(item.name,entry);
 }
 fs.mkdirSync(path.join(gameDir,BACKUP_DIR,'dat'),{recursive:true});
 for(const item of built){
  if(!fs.existsSync(item.keep)){if(sha(item.before)!==item.original)throw Error('SIGLUS_BACKUP_CONFLICT');fs.writeFileSync(item.keep,item.before,{flag:'wx'});}
  if(sha(fs.readFileSync(item.keep))!==item.original)throw Error('SIGLUS_BACKUP_CONFLICT');
 }
 // Publish the verified undo journal before replacing the first table. After interruption either digest is recoverable.
 const next={...prior,version:1,adapter:'siglus-dbs',at:new Date().toISOString(),japaneseColumn:plan.japaneseColumn,targetColumns:plan.targetColumns,chinese,files:[...byName.values()]};
 writeAtomic(journal,Buffer.from(JSON.stringify(next,null,1)));
 const written=[];
 try{
  for(const item of built){
   if(!item.after)continue;
   if(!fs.readFileSync(item.target).equals(item.before)||sha(fs.readFileSync(item.keep))!==item.original)throw Error('SIGLUS_BACKUP_CONFLICT');
   writeAtomic(item.target,item.after);written.push(item);
   if(sha(fs.readFileSync(item.target))!==item.patched)throw Error('SIGLUS_WRITE_VERIFY');
  }
 }catch(error){
  for(const item of written.reverse())if(sha(fs.readFileSync(item.target))===item.patched)writeAtomic(item.target,item.before);
  if(!prior&&built.every(item=>fs.readFileSync(item.target).equals(item.before)))undoTables(gameDir,next);
  throw error;
 }
 return {applied:written.length,cells:plan.cells,chinese};
}

function restore(gameDir,options={}){
 gameDir=path.resolve(String(gameDir||''));if(gameRunning(gameDir))throw Error('GAME_RUNNING');
 repairNameColumns(gameDir,options);
 const manifest=readManifest(gameDir);if(!manifest)throw Error('NOT_APPLIED');if(manifest.adapter==='yuris-update')return yurisRestore(gameDir,manifest);if(manifest.adapter==='language-switch')return langSwitch().restore(gameDir,options);if(manifest.adapter==='artemis-pfs')return artemis().restore(gameDir);
 if(manifest.adapter==='utage-embedded')return require('../services/embedded-japanese.cjs').undo(gameDir);
 if(manifest.adapter!=='siglus-dbs')throw Error('SIGLUS_BACKUP_CONFLICT');
 const release=require('../services/embedded-japanese.cjs')._internal.acquireLock(gameDir,true);
 try{return undoTables(gameDir,manifest);}finally{release();}
}
function undoTables(gameDir,manifest){
 const journal=safeFile(gameDir,BACKUP_DIR,'manifest.json'),skipped=[];
 if(JSON.stringify(readManifest(gameDir))!==JSON.stringify(manifest))throw Error('SIGLUS_BACKUP_CONFLICT');
 let restored=0;
 const entries=manifest.files.map(checkedEntry);
 if(new Set(entries.map(e=>e.file.toLowerCase())).size!==entries.length)throw Error('SIGLUS_BACKUP_CONFLICT');
 for(const e of entries){
  const target=safeFile(gameDir,'dat',e.file),keep=safeFile(gameDir,BACKUP_DIR,'dat',e.file);
  const bytes=fs.existsSync(keep)&&fs.readFileSync(keep);
  if(!bytes||sha(bytes)!==e.originalSha256){skipped.push(e.file);continue;}
  const now=fs.existsSync(target)&&sha(fs.readFileSync(target));
  if(now!==e.originalSha256){
   if(!now||now!==e.patchedSha256&&now!==e.previousPatchedSha256){skipped.push(e.file);continue;}
   writeAtomic(target,bytes);
   if(sha(fs.readFileSync(target))!==e.originalSha256)throw Error('SIGLUS_WRITE_VERIFY');
  }
  restored++;
 }
 if(!skipped.length){
  for(const e of entries){if(sha(fs.readFileSync(safeFile(gameDir,BACKUP_DIR,'dat',e.file)))!==e.originalSha256)throw Error('SIGLUS_BACKUP_CONFLICT');}
  for(const e of entries)if(!e.keepBackup)fs.unlinkSync(safeFile(gameDir,BACKUP_DIR,'dat',e.file));
  fs.unlinkSync(journal);
  for(const dir of [path.join(gameDir,BACKUP_DIR,'dat'),path.join(gameDir,BACKUP_DIR)])if(!fs.readdirSync(dir).length)fs.rmdirSync(dir);
 }
 return {restored,skipped};
}

// Files written by versions before 1.2.2 shared one string between equal cells, which Siglus cannot read: CLANNAD and
// Summer Pockets crashed on start (0xC0000005, user 2026-11-09). Before a launch, a table MeguLit itself wrote that
// still has shared strings is rewritten: restore the kept original, then apply again with the current writer.
function sharedPool(file){const {marker,raw}=decrypt(fs.readFileSync(file)),t=parse(raw,marker),offs=[];for(let r=0;r<t.rows;r++)for(let c=0;c<t.cols;c++)if(t.columns[c].type===0x53)offs.push(raw.readUInt32LE(t.data+(r*t.cols+c)*4));return new Set(offs).size<offs.length;}
function repairNameColumns(gameDir,options={}){
 gameDir=path.resolve(String(gameDir||''));const column=nameColumn(options);
 if(column===null&&!fs.existsSync(path.join(gameDir,BACKUP_DIR,'name-column-transaction.json')))return {repaired:false};
 return require('./siglus-dbs-name-repair.cjs').repair(gameDir,column,{decrypt,encrypt,parse,rebuild,shownJapanese,languageColumns,gameRunning,writeAtomic});
}
function repairShared(gameDir,options={}){
 const repaired=repairNameColumns(gameDir,options);if(repaired.repaired)return repaired;
 gameDir=path.resolve(String(gameDir||''));const manifest=readManifest(gameDir);if(!manifest||manifest.adapter!=='siglus-dbs')return {repaired:false};
 const dat=path.join(gameDir,'dat'),ours=manifest.files.find(e=>{if(e.kind==='chinese-source')return false;try{return sha(fs.readFileSync(path.join(dat,e.file)))===e.patchedSha256;}catch{return false;}});
 if(!ours||!sharedPool(path.join(dat,ours.file)))return {repaired:false};
 const chinese=chineseStory(gameDir,manifest);if(chinese&&!chinese.body)return {repaired:false};
 const undone=restore(gameDir,options);if(undone.skipped.length)return {repaired:false,skipped:undone.skipped};
 const done=apply(gameDir,options);return {repaired:true,applied:done.applied};
}
module.exports={repairShared,repairNameColumns,detect,apply,restore,_internal:{safeFile,checkedEntry,encodeTable,sharedPool,readManifest,siglusPlan,shownJapanese,isIdent,nameColumn,yurisPlan,gameRunning,nativeRunning,writeAtomic,decrypt,encrypt,parse,rebuild,lzss,literal,languageColumns}};
