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
   (another shell replaces it, or it is restarting), or the script may not ask it; nothing was opened */
const NO_DESKTOP=3,WAIT=30000;
const SCRIPT=[
 "$ErrorActionPreference='Stop'",
 'try{$h=0;$shell=(New-Object -ComObject Shell.Application).Windows().FindWindowSW([ref]0,[ref]0,8,[ref]$h,1).Document.Application}catch{exit '+NO_DESKTOP+'}',
 'if($null -eq $shell){exit '+NO_DESKTOP+'}',
 "try{$shell.ShellExecute($env:MEGULIT_OPEN_FILE,$env:MEGULIT_OPEN_ARGS,'','',1)}catch{exit 1}",
 'exit 0'
].join(';');
/* true: handed to the desktop's Explorer; false: there was none to hand it to */
function viaDesktop(file,args,start){
 return new Promise((resolve,reject)=>{
  const system=process.env.SystemRoot||'C:\\Windows';
  const child=start(path.win32.join(system,'System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-Command',SCRIPT],
   {windowsHide:true,stdio:'ignore',env:{...process.env,MEGULIT_OPEN_FILE:file,MEGULIT_OPEN_ARGS:args}});
  /* an Explorer that hangs never answers: the reader is told, not left waiting */
  const timer=setTimeout(()=>{child.kill();reject(failed('DESKTOP_TIMEOUT'));},WAIT);
  child.on('error',()=>{clearTimeout(timer);resolve(false);});
  child.on('exit',code=>{clearTimeout(timer);if(code===0)resolve(true);else if(code===NO_DESKTOP)resolve(false);else reject(failed('DESKTOP_'+code));});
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
