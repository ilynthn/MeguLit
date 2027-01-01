// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The disc a library game wants in a drive while it runs. A boxed game installed from an image (services/disc-install.cjs), or one the
   player gave an image in 启动选项, gets it mounted before the start and taken out after the game has ended. Only a disc mounted here is
   taken out. The choice is kept in launch-options.json ("discs"); a game without one starts exactly as before.
   Mounting itself belongs to core/disc-runtime.cjs. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const options=()=>require('./launch-options.cjs');
const tools=root=>require('../core/disc-runtime.cjs').create(root);
const selectImage=file=>require('../core/disc-install.cjs').selectImage([file]).image;

function read(root,id,all=options().read(root)){
 const disc=all.discs&&Object.hasOwn(all.discs,id)?all.discs[id]:null;
 return typeof disc?.image==='string'&&path.isAbsolute(disc.image)?{image:disc.image,letter:/^[D-Z]$/.test(disc.letter)?disc.letter:''}:null;
}
/* what 启动选项 shows */
function state(root,id,all){const disc=read(root,id,all);return disc&&{image:disc.image,name:path.basename(disc.image),missing:!fs.existsSync(disc.image)};}
/* image '' forgets the disc. mountRoot: the drive it was installed from */
function save(root,id,image,mountRoot=''){
 const all=options().read(root),discs={...all.discs};
 if(image)discs[id]={image:selectImage(image),letter:/^[D-Z]:/i.test(mountRoot)?mountRoot[0].toUpperCase():read(root,id,all)?.letter||''};
 else delete discs[id];
 const next={...all,discs};if(!Object.keys(discs).length)delete next.discs;
 options().write(root,next);
 return state(root,id,next);
}

/* Discs put in here and not taken out yet, kept in a file: a game may outlive MeguLit, and the next MeguLit takes its disc out. */
const ledger=root=>path.join(root,'data','config','launch-disc.json');
function held(root){try{const list=JSON.parse(fs.readFileSync(ledger(root),'utf8')).mounts;return Array.isArray(list)?list.filter(m=>m?.owned&&m.image&&m.mountRoot&&m.deviceId&&Array.isArray(m.exes)):[];}catch{return [];}}
function keep(root,mounts){
 const target=ledger(root);if(!mounts.length)return fs.rmSync(target,{force:true});
 const tmp=target+'.'+crypto.randomUUID()+'.tmp';fs.mkdirSync(path.dirname(target),{recursive:true});
 try{fs.writeFileSync(tmp,JSON.stringify({mounts}),{flag:'wx',flush:true});fs.renameSync(tmp,target);}finally{fs.rmSync(tmp,{force:true});}
}
const same=(a,b)=>a.toLowerCase()===b.toLowerCase();

const PROBLEMS={DISC_IMAGE_MISSING:'DISC_LAUNCH_IMAGE',DISC_PAIR_MISSING:'DISC_LAUNCH_IMAGE',DISC_UNSAFE_PATH:'DISC_LAUNCH_IMAGE',DISC_IMAGE_TYPE:'DISC_LAUNCH_IMAGE',
 DISC_STANDARD_DRIVER_REQUIRED:'DISC_LAUNCH_TOOL',DISC_TOOLS_MISSING:'DISC_LAUNCH_TOOL',DISC_DRIVER_REQUIRED:'DISC_LAUNCH_TOOL'};
/* Before the start. null: no disc belongs to this game. {mount}: put in here. {code}: it could not be put in; the game starts all the same. */
async function insert(root,id,exe,trace=()=>{}){
 const disc=read(root,id);if(!disc)return null;
 try{
  const image=selectImage(disc.image),provider=tools(root),mine=held(root).find(m=>same(m.image,image));
  if(await provider.inserted(image)){
   /* still in from the last start: its end now waits for this game too */
   if(mine&&await provider.verifyMount(mine).catch(()=>false)){const mount={...mine,exes:[...new Set([...mine.exes,exe])]};claim(root,mount);return {mount};}
   trace('disc-already-in');return {};
  }
  const status=await provider.status();if(!status.driverReady)throw Object.assign(Error(),{code:status.reason||'DISC_STANDARD_DRIVER_REQUIRED'});
  const mount={...await provider.mount(image,{letter:disc.letter}),exes:[exe]};
  claim(root,mount);if(!disc.letter)save(root,id,image,mount.mountRoot);/* the same drive next time: games remember it */
  trace('disc-inserted',{drive:mount.mountRoot.slice(0,2)});return {mount};
 }catch(error){trace('disc-not-inserted',{error:String(error.code||error.message).slice(0,80)});return {code:PROBLEMS[error.code]||'DISC_LAUNCH_MOUNT'};}
}
const watching=new Map();
function claim(root,mount){watching.delete(mount.image.toLowerCase());keep(root,[...held(root).filter(m=>!same(m.image,mount.image)),mount]);}

const alive=pid=>{try{process.kill(pid,0);return true;}catch(error){return error.code==='EPERM';}};
const pause=ms=>new Promise(resolve=>{setTimeout(resolve,ms).unref?.();});
/* Take the disc out once no program of the game runs. A game may restart itself or hand over to another copy: gone twice, 8 s apart. */
async function release(root,mount,pid=0,{trace=()=>{},sleep=pause}={}){
 const key=mount.image.toLowerCase(),token={};watching.set(key,token);const current=()=>watching.get(key)===token;
 for(let gone=0;gone<2;){
  while(pid&&alive(pid)){await sleep(3000);if(!current())return;}
  pid=0;let rows;try{rows=(await Promise.all(mount.exes.map(exe=>require('./game-process.cjs').gameProcesses(root,exe)))).flat();}catch{rows=null;}
  if(!current())return;
  if(rows?.length){pid=rows[0].pid;gone=0;if(pid)continue;}
  else if(rows)gone++;
  if(gone<2){await sleep(8000);if(!current())return;}
 }
 try{await tools(root).unmount(mount);trace('disc-ejected',{drive:mount.mountRoot.slice(0,2)});}
 catch(error){trace('disc-eject-skipped',{error:String(error.code||error.message).slice(0,80)});}/* changed or gone: it is no longer ours */
 if(current()){watching.delete(key);keep(root,held(root).filter(m=>m.deviceId!==mount.deviceId));}
}
/* at MeguLit's start: discs an earlier run left in */
function resume(root){for(const mount of held(root))void release(root,mount);}

/* 「請插入光盤」: the words of the message box the game stands at. Only for a 32-bit program built before 2016 and not from Steam, a moment
   after its window came. ディスク as a Chinese Windows shows it in a program that is not Unicode: its Shift-JIS bytes read as GBK. */
const garbled=new TextDecoder('gbk').decode(Uint8Array.from([0x83,0x66,0x83,0x42,0x83,0x58,0x83,0x4e]));
function asksForDisc(text){
 return text.includes(garbled)||/(?:ディスク|ＤＶＤ|ＣＤ|DVD|CD-?ROM|\bdis[ck]\b)/i.test(text)&&/(?:入れ|挿入|セット|オリジナル|見つかりません|ありません|insert|original|required)/i.test(text);
}
function boxed(exe){
 let fd;try{fd=fs.openSync(exe,'r');const b=Buffer.alloc(4096),n=fs.readSync(fd,b,0,4096,0),pe=b.readUInt32LE(60);
  return pe+12<=n&&b.toString('latin1',pe,pe+2)==='PE'&&b.readUInt16LE(pe+4)===0x14c&&b.readUInt32LE(pe+8)<Date.UTC(2016)/1000;
 }catch{return false;}finally{if(fd!==undefined)fs.closeSync(fd);}
}
const BOX=`$ErrorActionPreference='Stop';[Console]::OutputEncoding=[Text.Encoding]::UTF8
Add-Type @'
using System;using System.Text;using System.Runtime.InteropServices;
public static class MeguLitGameBox{public delegate bool P(IntPtr h,IntPtr l);
[DllImport("user32.dll")]static extern bool EnumWindows(P p,IntPtr l);[DllImport("user32.dll")]static extern bool EnumChildWindows(IntPtr h,P p,IntPtr l);
[DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int GetWindowText(IntPtr h,StringBuilder s,int n);[DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int GetClassName(IntPtr h,StringBuilder s,int n);
[DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);[DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr h);
public static string Read(uint pid){var all=new StringBuilder();EnumWindows((h,l)=>{uint p;GetWindowThreadProcessId(h,out p);if(p!=pid||!IsWindowVisible(h))return true;var s=new StringBuilder(512);GetClassName(h,s,64);if(s.ToString()!="#32770")return true;
EnumChildWindows(h,(c,m)=>{s.Clear();GetWindowText(c,s,512);all.AppendLine(s.ToString());return true;},IntPtr.Zero);return true;},IntPtr.Zero);return all.ToString();}}
'@
$id=[int]$env:MEGULIT_GAME_PID
for($i=0;$i -lt 30;$i++){$text=[MeguLitGameBox]::Read([uint32]$id);if($text){$text;break};if(-not(Get-Process -Id $id -ErrorAction SilentlyContinue)){break};Start-Sleep -Milliseconds 500}`;/* a slow start: the box may come up to 15 s after the window */
function boxText(pid){
 return new Promise(resolve=>require('node:child_process').execFile(path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe'),
  ['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(BOX,'utf16le').toString('base64')],{windowsHide:true,timeout:30000,encoding:'utf8',env:{...process.env,MEGULIT_GAME_PID:String(pid)}},(error,out)=>resolve(error?'':out)));
}
/* the game's own question for its disc: '' or what to tell the player */
async function question(exe,pid,inserted,{steam=false,read:text=boxText,sleep=pause}={}){
 if(steam||!pid||!boxed(exe))return '';
 await sleep(1500);if(!alive(pid))return '';
 return asksForDisc(await text(pid))?inserted?'GAME_DISC_REJECTED':'GAME_DISC_REQUIRED':'';
}
/* VisualArt's games (RealLive, SiglusEngine) have the publisher's own page on discs that are not accepted. From the folder: a game that
   never got past its disc has no engine in the library yet. */
const support=exe=>/^(?:RealLive|SiglusEngine)$/.test(exe&&require('../core/library.cjs').engineOf(path.dirname(exe))?.name||'');
/* 「安装挂载工具」 */
async function install(root){
 const provider=tools(root);await provider.ensureTools();
 if(!(await provider.status()).driverReady)await provider.installDriver();
 const status=await provider.status();if(!status.driverReady)throw Error(status.reason||'DISC_STANDARD_DRIVER_REQUIRED');
 return {ready:true};
}
module.exports={read,state,save,check:selectImage,insert,release,resume,question,asksForDisc,boxed,boxText,support,install,held};
