// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (群友: yuzu 模拟器里的 NS 游戏只能进一个「yuzu」条目): MeguLit knew the program, so every game in yuzu (and its
   forks) shared one library row. This module is the one owner of "which Switch game is this emulator running":
   - the game comes from the emulator's window title (「yuzu 1734 | ゲーム名 | 1.0.0 | …」) and, when the emulator keeps its game
     list cache, the title ID (user/cache/game_list/<ID>.appname.txt);
   - the game file for `-g` comes from the emulator's own config (recent files, game folders), by title ID or by name;
   - each game is its own library row (executable = the emulator, library.emulator = the game), and the program → row lookup
     (services/library.cjs activeGameForProgram) asks current() which of those rows is running.
   The hook still runs on the emulator process (LunaHook's yuzu engine); nothing here touches the game or the emulator. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const FAMILY=['yuzu','suyu','sudachi','sumi','citron','eden'];
const GAME_FILE=/\.(nsp|xci|nsz|xcz|nca|nro|nso)$/i;
const normalize=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu,'');
const canonical=file=>file?path.win32.normalize(String(file)).toLowerCase():'';

function emulatorOf(exe){const name=path.win32.basename(String(exe||'')).toLowerCase().replace(/\.exe$/,'');return FAMILY.includes(name)?name:null;}

/* 「yuzu 1734 | 千恋＊万花 | 1.0.0 | 64-bit | Vulkan | NVIDIA」→ 千恋＊万花. Forks put more of their own build first (live Eden v0.2.1:
   idle 「Eden | v0.2.1 | Clang 22.1.4」, with a game 「Eden | v0.2.1 | Clang 22.1.4 | OZMAFIA!! VIVACE (64-bit) | 1.0.0 | Nvidia」;
   yuzu dev builds 「yuzu | master-abc123 | Game | 1.0.0」). The game is the part marked (64-bit)/(32-bit), else the part before the
   game's version; a title with neither (the idle title) names no game. The mark is translated with the emulator's interface
   (Chinese 「(64 位)」, 「(64 位元)」, Russian 「(64-бит)」), so any 32/64 mark in brackets at the end counts (#2822). */
const BITS=/\s*[(（]\s*(?:32|64)[\s-]*\p{L}+\s*[)）]$/iu;
function gameFromCaption(caption,emulator){
 const parts=String(caption||'').split('|').map(s=>s.trim()).filter(Boolean);
 if(parts.length<2||!new RegExp('^'+(emulator||FAMILY.join('|')),'i').test(parts[0]))return null;
 const build=p=>/^v?\d+(\.\d+)+\b|^(clang|msvc|gcc|mingw)\b|^[\w.]+-[0-9a-f]{6,}$/i.test(p);
 const marked=parts.findIndex((p,i)=>i>0&&BITS.test(p));
 const version=parts.findIndex((p,i)=>i>1&&/^v?\d+(\.\d+)+$/i.test(p)&&!build(parts[i-1]));
 const at=marked>0?marked:version>1?version-1:-1;
 const name=at>0?parts[at].replace(BITS,'').trim():'';
 return name&&!build(name)?{name}:null;
}

/* the emulator's user folder: portable (user\ beside the program) or %APPDATA%\<emulator> */
function userDir(exe,env=process.env){
 const portable=path.join(path.dirname(exe),'user');if(fs.existsSync(portable))return portable;
 return env.APPDATA?path.join(env.APPDATA,emulatorOf(exe)||'yuzu'):'';
}
/* the game list cache: <TITLE ID>.appname.txt holds the game's name as the emulator shows it */
function cachedTitleId(dir,name){
 const want=normalize(name);if(!dir||!want)return '';
 let files=[];try{files=fs.readdirSync(path.join(dir,'cache','game_list'));}catch{return '';}
 for(const file of files){const m=/^([0-9a-f]{16})\.appname\.txt$/i.exec(file);if(!m)continue;
  try{if(normalize(fs.readFileSync(path.join(dir,'cache','game_list',file),'utf8'))===want)return m[1].toUpperCase();}catch{}}
 return '';
}
/* the game just booted (live Eden v0.2.1: a -g start fills no game list cache, but cache/launched.json gets the title ID with the
   boot time): the newest entry, when it is from the last few minutes */
function bootedTitleId(dir,now=Date.now()){
 let launched;try{launched=JSON.parse(fs.readFileSync(path.join(dir,'cache','launched.json'),'utf8'));}catch{return '';}
 const newest=Object.entries(launched||{}).filter(([id,v])=>/^[0-9a-f]{16}$/i.test(id)&&Number.isFinite(v?.timestamp)).sort((a,b)=>b[1].timestamp-a[1].timestamp)[0];
 return newest&&now/1000-newest[1].timestamp<=300?newest[0].toUpperCase():'';
}
/* qt-config.ini [UI]: Paths\recentFiles=a, b and Paths\gamedirs\N\path / deep_scan (Qt writes '/' and quotes values with commas) */
function config(dir){
 let text='';try{text=fs.readFileSync(path.join(dir,'config','qt-config.ini'),'utf8');}catch{return {recent:[],dirs:[]};}
 const values=new Map();for(const line of text.split(/\r?\n/)){const m=/^([^=;#[][^=]*)=(.*)$/.exec(line);if(m)values.set(m[1].trim().replace(/\\\\/g,'\\'),m[2].trim());}
 const list=value=>{const out=[];const re=/\s*("((?:[^"\\]|\\.)*)"|[^,]+)\s*(?:,|$)/g;let m;while((m=re.exec(value||''))&&m[0]){out.push((m[2]!==undefined?m[2].replace(/\\(.)/g,'$1'):m[1]).trim());}return out;};
 const absolute=p=>path.win32.isAbsolute(p)?path.win32.normalize(p):'';
 const recent=list(values.get('Paths\\recentFiles')).map(absolute).filter(Boolean);
 const dirs=[];for(const [key,value] of values){const m=/^Paths\\gamedirs\\(\d+)\\path$/.exec(key);const dirPath=m&&absolute(value.replace(/^"|"$/g,''));if(dirPath)dirs.push({path:dirPath,deep:values.get('Paths\\gamedirs\\'+m[1]+'\\deep_scan')==='true'});}
 return {recent,dirs};
}
/* a file's title ID: from its name (「… [0100ABCD12340000][v0].nsp」) or, in an NSP, from its ticket's name (<title id><key gen>.tik) */
function titleIdOf(file){
 const named=/(?:^|[^0-9a-f])(01[0-9a-f]{14})(?:[^0-9a-f]|$)/i.exec(path.win32.basename(file));if(named)return named[1].toUpperCase();
 if(!/\.nsp$/i.test(file))return '';
 let fd;try{fd=fs.openSync(file,'r');const head=Buffer.alloc(16);if(fs.readSync(fd,head,0,16,0)<16||head.toString('latin1',0,4)!=='PFS0')return '';
  const count=head.readUInt32LE(4),strings=head.readUInt32LE(8);if(count>4096||strings>1<<20)return '';
  const table=Buffer.alloc(count*24+strings);fs.readSync(fd,table,0,table.length,16);
  const names=table.toString('latin1',count*24).split('\0');
  const ticket=names.map(n=>/^(01[0-9a-f]{14})[0-9a-f]{16}\.tik$/i.exec(n)).find(Boolean);
  return ticket?ticket[1].toUpperCase():'';
 }catch{return '';}finally{if(fd!==undefined)try{fs.closeSync(fd);}catch{}}
}
function listGames(dir,deep,out,depth=0){
 let entries=[];try{entries=fs.readdirSync(dir,{withFileTypes:true});}catch{return;}
 for(const e of entries){if(out.length>=4000)return;const full=path.join(dir,e.name);
  if(e.isFile()&&GAME_FILE.test(e.name))out.push(full);else if(deep&&e.isDirectory()&&depth<6)listGames(full,deep,out,depth+1);}
}
/* the file `-g` starts: the title ID decides when it is known, else the game's name in the file name; recent files first */
function gameFile(exe,{name,titleId},{env=process.env}={}){
 const dir=userDir(exe,env),{recent,dirs}=config(dir),candidates=[...recent];
 for(const d of dirs)listGames(d.path,d.deep,candidates);
 const want=normalize(name),files=[...new Set(candidates)].filter(f=>GAME_FILE.test(f)&&fs.existsSync(f));
 if(titleId){const hit=files.find(f=>titleIdOf(f)===titleId);if(hit)return hit;}
 /* by name only a file whose own title ID (if it shows one) is this game's, or with no ID known a base game's (…000): an update
    (…800) or DLC package never stands in for the game */
 const own=f=>{const id=titleIdOf(f);return !id||(titleId?id===titleId:/000$/.test(id));};
 return (want&&files.find(f=>normalize(path.win32.basename(f).replace(GAME_FILE,'')).includes(want)&&own(f)))||'';
}
/* what the emulator runs, from its window title: {emulator,name,titleId,file,key}; null when no game is loaded */
function identify(exe,caption,options={}){
 const emulator=emulatorOf(exe);if(!emulator)return null;
 const game=gameFromCaption(caption,emulator);if(!game)return null;
 const dir=userDir(exe,options.env||process.env),titleId=cachedTitleId(dir,game.name)||bootedTitleId(dir,options.now);
 return {emulator,name:game.name,titleId,file:gameFile(exe,{name:game.name,titleId},options),key:titleId?'nx:'+titleId:'nx:'+normalize(game.name)};
}

/* the game each running emulator program shows now (service memory; set by the reader's caption watch and by a launch) */
const running=new Map();
const current=exe=>running.get(canonical(exe))||null;
function setCurrent(exe,identity){if(identity)running.set(canonical(exe),identity);else running.delete(canonical(exe));}
const gameOf=row=>{try{return JSON.parse(row.original||'{}').library?.emulator||null;}catch{return null;}};
/* one game: the same key, title ID or name (a game first seen without its title ID is keyed by name, later by its ID) */
function sameGame(a,b){
 if(!a||!b)return false;if(a.key&&a.key===b.key)return true;
 if(a.titleId&&b.titleId)return a.titleId===b.titleId;
 /* a row saved before a translated 「(64 位)」 was known still has it in the name */
 const bare=g=>normalize(String(g.name||'').replace(BITS,''));
 return !!bare(a)&&bare(a)===bare(b);
}
/* activeGameForProgram for an emulator: among the rows of this program, the running game's row; with no game known, the
   emulator's own row (one added by hand before this) */
function pickRow(exe,rows){
 const now=current(exe);
 const pick=now?rows.filter(row=>sameGame(gameOf(row),now)):rows.filter(row=>!gameOf(row));
 return pick.length===1?pick[0]:null;
}
/* dedupe's install key: each game in one emulator is its own install */
function installKey(row,o){const game=o?.library?.emulator;return game?.key&&row.executable?'emu:'+canonical(row.executable)+'|'+game.key:'';}

/* the library row of an identified game: found by its key (the program may have moved), else added */
function ensureEntry(db,exe,identity){
 const rows=db.prepare("SELECT * FROM games WHERE removed_at IS NULL AND json_valid(original)").all().filter(row=>sameGame(gameOf(row),identity));
 const row=rows.find(r=>canonical(r.executable)===canonical(exe))||rows[0];
 const game={kind:identity.emulator,key:identity.key,name:identity.name,titleId:identity.titleId||'',file:identity.file||''};
 if(row){
  const original=JSON.parse(row.original),saved=original.library.emulator,titleId=game.titleId||saved.titleId||'';
  const next={...saved,...game,file:game.file||saved.file||'',titleId,key:titleId?'nx:'+titleId:saved.key};
  if(JSON.stringify(next)===JSON.stringify(saved)&&canonical(row.executable)===canonical(exe))return {row,added:false};
  original.library={...original.library,exe,dir:path.dirname(exe),emulator:next};
  const title=row.title===saved.name?game.name:row.title;
  db.prepare('UPDATE games SET title=?,executable=?,original=? WHERE id=?').run(title,exe,JSON.stringify(original),row.id);
  return {row:db.prepare('SELECT * FROM games WHERE id=?').get(row.id),added:false};
 }
 const id='game-'+crypto.randomUUID(),original={titleSource:'scan',library:{source:'emulator',exe,dir:path.dirname(exe),emulator:game}};
 db.prepare('INSERT INTO games(id,title,executable,source,original) VALUES (?,?,?,?,?)').run(id,identity.name,exe,'manual',JSON.stringify(original));
 return {row:db.prepare('SELECT * FROM games WHERE id=?').get(id),added:true};
}

/* launch: the emulator's arguments for this row (null: not an emulator game); missing: no game file known */
function launchPlan(row,library,options={}){
 const game=library?.emulator;if(!game?.key||!emulatorOf(row.executable))return null;
 const file=game.file&&fs.existsSync(game.file)?game.file:gameFile(row.executable,game,options);
 return file?{args:['-g',file],file,identity:{emulator:game.kind,name:game.name,titleId:game.titleId,file,key:game.key}}:{missing:true};
}

/* the emulator's window title (UTF-8 through PowerShell: Japanese titles stay readable) */
function windowCaption(pid){
 /* a PowerShell Windows cannot start right now throws here; the title is unknown then, as after any other failure */
 return new Promise(resolve=>require('node:child_process').execFile('powershell.exe',['-NoProfile','-NonInteractive','-Command',
  '[Console]::OutputEncoding=[Text.Encoding]::UTF8;(Get-Process -Id '+Number(pid)+' -ErrorAction SilentlyContinue).MainWindowTitle'],
  {windowsHide:true,encoding:'utf8',timeout:8000},(error,out)=>resolve(error?null:String(out||'').trim()))).catch(()=>null);
}
/* follow the running game while alive() holds: current() follows it and onGame(identity|null) runs when it changes. The game a
   launch named (setCurrent before the start) stands while the emulator still shows its idle title; once a game was shown,
   the idle title means none. When the emulator ends, the game this watch set is forgotten. */
function watch({exe,pid,alive,onGame,caption=windowCaption,interval=4000,options={}}){
 let mine=current(exe),last=mine?.key,seen=false,stopped=false,timer=null,lastText,lastIdentity;
 const end=()=>{stopped=true;clearTimeout(timer);if(mine&&current(exe)===mine)setCurrent(exe,null);};
 const tick=async()=>{if(stopped)return;if(!alive())return end();
  const text=await caption(pid);if(stopped)return;if(!alive())return end();
  /* the folders are read once per title: the same title keeps the identity it got when it appeared */
  if(text!==null&&text!==lastText){lastText=text;lastIdentity=identify(exe,text,options);}
  const identity=text===null?undefined:lastIdentity;
  if(identity||identity===null&&seen){seen||=!!identity;const key=identity?.key||'';
   if(key!==last){last=key;mine=identity;setCurrent(exe,identity);try{await onGame(identity);}catch{}}}
  if(!stopped){timer=setTimeout(tick,interval);timer.unref?.();}};
 tick();
 return end;
}
// Look up only the title ID for engine options. Game images and their paths
// remain in the library, outside the settings response.
function forOptions(db,game){
 if(!emulatorOf(game?.executable))return game;
 const row=db.prepare('SELECT original FROM games WHERE id=?').get(game.id);
 return {...game,emulatorTitleId:gameOf(row)?.titleId||''};
}
module.exports={forOptions,emulatorOf,gameFromCaption,userDir,cachedTitleId,bootedTitleId,sameGame,config,titleIdOf,gameFile,identify,current,setCurrent,pickRow,installKey,ensureEntry,launchPlan,windowCaption,watch};
