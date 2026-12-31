// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Opens folders, files, web pages and Steam addresses for the reader. Every function answers when the request has been
   handed over and throws OPEN_FAILED when it could not be, so the page can say so.

   MeguLit usually runs as administrator. An administrator's explorer.exe cannot open anything itself: Windows starts another
   explorer.exe as the desktop user for each request. Measured on Windows 11 (2026-12-31): 0.5 s on one PC, about 16 s every
   time in the log of a reader who saw nothing happen. So the desktop's own Explorer, already running as that user, is asked
   instead (IShellWindows, the desktop's ShellExecute): what it opens is a normal program, never an administrator's. */
const path=require('node:path'),{spawn}=require('node:child_process');
const failed=detail=>Object.assign(Error('OPEN_FAILED'),{detail});
const started=child=>new Promise((resolve,reject)=>{child.on('error',error=>reject(failed(error?.code||'SPAWN')));child.on('spawn',resolve);child.unref();});
/* explorer.exe splits its own command line at spaces, commas and '='. A path or address with one of them opens Documents
   (an address may also be cut short) unless the quotes are around it: Node quotes the whole "/select,<path>" argument, and only for spaces. */
const run=(argument,options,start)=>started(start('explorer.exe',[argument],{...options,windowsVerbatimArguments:true,detached:true,stdio:'ignore'}));

/* file and arguments travel in the environment, never in the script's text. Exit 3: this desktop has no Explorer to ask
   (another shell replaces it, or it is restarting), or the script may not ask it; nothing was opened. Exit 4: a steam: address,
   and no user of this PC has a program for those. Every user's registration counts: the desktop's user may be another account. */
const NO_DESKTOP=3,NO_STEAM=4;
const SCRIPT=[
 "$ErrorActionPreference='Stop'",
 "function Say($m){[Console]::Out.WriteLine($m);[Console]::Out.Flush()}",
 "Say 'ready'",
 "if($env:MEGULIT_OPEN_FILE -like 'steam:*'){$k='steam\\shell\\open\\command';$r=[Microsoft.Win32.Registry];$has=$r::ClassesRoot.OpenSubKey($k);foreach($u in $r::Users.GetSubKeyNames()){if($has){break};try{$has=$r::Users.OpenSubKey($u+'\\Software\\Classes\\'+$k)}catch{}};if(!$has){exit "+NO_STEAM+"}}",
 'try{$h=0;$shell=(New-Object -ComObject Shell.Application).Windows().FindWindowSW([ref]0,[ref]0,8,[ref]$h,1).Document.Application}catch{exit '+NO_DESKTOP+'}',
 'if($null -eq $shell){exit '+NO_DESKTOP+'}',
 "Say 'asked'",
 "try{$shell.ShellExecute($env:MEGULIT_OPEN_FILE,$env:MEGULIT_OPEN_ARGS,'','',1)}catch{exit 1}",
 'exit 0'
].join(';');
/* how long each step may take: PowerShell's own start on a cold PC, finding the desktop (0.2 s; an Explorer that hangs never answers),
   and the request itself. Explorer has it by then: when Windows asks which app to use, the call often does not return until that
   window is closed (6 of 16 times on Windows Server 2025, 2026-12-31), so a call still open is a request handed over, not a failure. */
const STEPS={start:30000,ready:10000,asked:2000};
/* true: handed to the desktop's Explorer; false: there was none to hand it to */
function viaDesktop(file,args,start){
 return new Promise((resolve,reject)=>{
  const system=process.env.SystemRoot||'C:\\Windows';
  const child=start(path.win32.join(system,'System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-Command',SCRIPT],
   {windowsHide:true,stdio:['ignore','pipe','ignore'],env:{...process.env,MEGULIT_OPEN_FILE:file,MEGULIT_OPEN_ARGS:args}});
  let timer,step='';
  const enter=next=>{step=next;clearTimeout(timer);timer=setTimeout(()=>{if(step==='asked'){child.unref();child.stdout.unref?.();return resolve(true);}child.kill();reject(failed('DESKTOP_TIMEOUT_'+step));},STEPS[step]);};
  enter('start');
  let text='';child.stdout.on('data',data=>{text+=data;const now=/^asked/m.test(text)?'asked':/^ready/m.test(text)?'ready':step;if(now!==step)enter(now);});
  child.on('error',()=>{clearTimeout(timer);resolve(false);});
  child.on('exit',code=>{clearTimeout(timer);if(code===0)resolve(true);else if(code===NO_DESKTOP)resolve(false);else reject(code===NO_STEAM?Error('STEAM_MISSING'):failed('DESKTOP_'+code));});
 });
}
let admin;
/* asked once: a process keeps the rights it was started with */
const elevated=()=>admin??=require('../services/elevation.cjs').elevated();
async function hand({file,args='',argument,options={}},start){
 if(await module.exports.elevated()&&await viaDesktop(file,args,start))return;
 await run(argument,options,start);
}
function quoted(file){
 if(String(file).includes('"'))throw Error('INVALID_PATH');/* not possible in a Windows path, and it would end the quotes */
 return '"'+file+'"';
}
/* a path only: "steam://…" or "ms-settings:…" would start a program of its own choice */
function local(file){if(/^[a-z][a-z0-9+.-]+:/i.test(String(file)))throw Error('INVALID_PATH');return quoted(file);}

/* show the file selected in its folder */
async function reveal(file,start=spawn){
 const args='/select,'+local(file);
 await hand({file:path.win32.join(process.env.SystemRoot||'C:\\Windows','explorer.exe'),args,argument:args,options:{windowsHide:true}},start);
}
/* open the folder, or the file with its own program */
async function open(file,start=spawn){const argument=local(file);await hand({file:String(file),argument},start);}
/* open the address in the default browser; href has no quotes (%22) and no spaces */
async function browse(url,start=spawn){
 const {href,protocol}=new URL(url);if(!/^https?:$/.test(protocol))throw Error('INVALID_SOURCE_URL');
 await hand({file:href,argument:quoted(href),options:{windowsHide:true}},start);
}
/* Steam: start an installed game, or show its page in the library */
const steamGame=appid=>'steam://rungameid/'+appid,steamPage=appid=>'steam://nav/games/details/'+appid;
async function steam(url,start=spawn){
 if(!/^steam:\/\/(?:rungameid|nav\/games\/details)\/\d+$/.test(url))throw Error('INVALID_SOURCE_URL');
 await hand({file:url,argument:url,options:{windowsHide:true}},start);
}
module.exports={reveal,open,browse,steam,steamGame,steamPage,elevated};
