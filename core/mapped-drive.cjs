// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A network folder given a drive letter (Z:) belongs to the sign-in that mapped it. MeguLit running as administrator has a
   sign-in of its own and does not see the letter: a game there is not gone, only out of sight. Windows keeps the mappings that
   come back at sign-in under HKCU\Network, read here for the user of the desktop (that is another account when a standard user
   typed an administrator's password). Nothing is mapped or changed. */
const fs=require('node:fs'),path=require('node:path');
const {runProbe,readyLine}=require('./powershell-probe.cjs');
const SCRIPT=[
 '[Console]::OutputEncoding=[Text.Encoding]::UTF8',readyLine,
 '$sid=$null',
 "try{$own=(Get-Process -Id $PID).SessionId;$shell=Get-CimInstance Win32_Process -Filter \"Name='explorer.exe' AND SessionId=$own\"|Select-Object -First 1;if($shell){$sid=($shell|Invoke-CimMethod -MethodName GetOwnerSid).Sid}}catch{}",
 "$hive=if($sid){[Microsoft.Win32.Registry]::Users.OpenSubKey($sid+'\\Network')}else{[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Network')}",
 "if($hive){foreach($n in $hive.GetSubKeyNames()){$k=$hive.OpenSubKey($n);if($k){[Console]::Out.WriteLine($n+\"`t\"+$k.GetValue('RemotePath'))}}}"
].join(';');
/* {Z:'\\\\server\\share'} */
async function mappings(exec=runProbe){
 const out=await exec(['-NoProfile','-NonInteractive','-Command',SCRIPT],{timeout:10000}),found={};
 for(const line of String(out||'').replace(/^\uFEFF/,'').split(/\r?\n/)){
  const m=/^([A-Za-z])\t(\\\\[^\\]+\\.+?)\\*$/.exec(line.trim());if(m)found[m[1].toUpperCase()]=m[2];
 }
 return found;
}
const letterOf=file=>/^([A-Za-z]):[\\/]/.exec(String(file||''))?.[1].toUpperCase()||'';
/* a finder for one piece of work (a scan, a start): file -> {drive,network} when its drive is a mapped one this process cannot
   see, otherwise null. The registry is asked once, and only when a drive is not there. */
function finder({exists=fs.existsSync,exec,platform=process.platform}={}){
 let known;const seen=new Map();
 return async file=>{
  const letter=letterOf(file);if(platform!=='win32'||!letter)return null;
  if(!seen.has(letter))seen.set(letter,exists(letter+':\\'));
  if(seen.get(letter))return null;
  const remote=(await (known??=module.exports.mappings(exec)))[letter];
  return remote?{drive:letter+':',network:remote+path.win32.normalize(file).slice(2)}:null;
 };
}
/* without asking the registry (lists): the last scan found the game on such a drive and the drive is still out of sight */
function outOfSight(library,file,stat){
 const letter=letterOf(file);return !!letter&&library?.networkDrive===letter+':'&&!stat(letter+':\\');
}
module.exports={finder,mappings,outOfSight};
