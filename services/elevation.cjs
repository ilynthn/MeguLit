// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 维护者 11-30 决定：游戏以管理员权限运行时（常见原因是 Steam 设成了以管理员身份运行），MeguLit 也要以管理员身份运行
   才能读取它的文字。平时不提权；碰到这种游戏才弹窗：
   - 以管理员身份重新打开：runas 启动同一个 MeguLit.exe（--take-over），Windows 确认一次，新实例请旧实例退出后接手
   - 勾「以后不再询问」：再确认一次，由一个只运行一次的管理员脚本
       1) 把整个安装目录的所有者改为 Administrators，权限改为 Administrators/SYSTEM 完全控制、Users 只读和执行
          （MeguLit.exe、Node、services、core、native、runtime 里的 Python/AivisSpeech/钩子、cache 里的更新包都在里面，
          普通权限的程序改不了；关掉时恢复继承，旧安装已有的备份仍可还原）
       2) 注册计划任务 \MeguLit\MeguLit-Elevated（桌面用户的 SID、交互式、最高权限、只按需运行，动作是这个 MeguLit.exe --from-task）
       3) 写 elevated-task.json 记下 exe 路径和桌面用户 SID（旧版记的是账户名，只看 exe，照样认），桌面宿主启动时路径一致才走计划任务，不一致（搬家、升级换路径）就照常普通启动
     之后每次打开不再弹确认。
   仍然存在的风险（维护者已知并接受）：以管理员身份运行的 MeguLit 启动的游戏、补丁工具、光盘安装程序在安装目录以外，
   它们也会以管理员身份运行。 */
const {execFile}=require('node:child_process'),path=require('node:path'),fs=require('node:fs');
const TASK='\\MeguLit\\MeguLit-Elevated';
const POWERSHELL=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');

function exePath(root=process.env.MEGULIT_ROOT){
 if(!root)return null;
 const exe=path.join(root,'MeguLit.exe');
 return fs.existsSync(exe)?exe:null;
}
const run=(file,args,options={})=>new Promise(resolve=>execFile(file,args,{cwd:options.cwd,env:options.env,windowsHide:true,timeout:options.timeout||15000},(error,stdout,stderr)=>
 resolve({code:error?(typeof error.code==='number'?error.code:1):0,stdout:String(stdout||''),stderr:String(stderr||'')})));
const encodePowerShell=text=>Buffer.from(text,'utf16le').toString('base64');
/* The administrator scripts work on the folder they stand in, and Windows does not always start them in the one asked for: a program started
   with RunAs begins in System32 whatever -WorkingDirectory says, and PowerShell cannot start in a folder with [ ] in its path and begins in
   its own. Seen 2026-12-31: the settings switch, used without administrator rights, ran icacls on System32 and registered
   C:\WINDOWS\system32\MeguLit.exe. So each script first goes to the installation; the path travels as base64, never as script text. */
const inFolder=(root,script)=>`Set-Location -LiteralPath ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(root,'utf8').toString('base64')}'))) -ErrorAction Stop\n`+script;

/* High (S-1-16-12288) or System (S-1-16-16384) mandatory label in this process's token */
async function elevated(exec=run){
 if(process.platform!=='win32')return false;
 const result=await exec('whoami',['/groups']);
 return /S-1-16-12288|S-1-16-16384/.test(result.stdout);
}
function marker(root){return path.join(root,'elevated-task.json');}
async function silent(root=process.env.MEGULIT_ROOT,exe=exePath(root),exec=run){
 if(!root||!exe)return false;
 let saved=null;try{saved=JSON.parse(fs.readFileSync(marker(root),'utf8').replace(/^﻿/,''));}catch{}
 if(!saved||path.resolve(String(saved.exe||'')).toLowerCase()!==path.resolve(exe).toLowerCase())return false;
 return (await exec('schtasks',['/query','/tn',TASK])).code===0;
}
/* The one-time administrator script. Kept as data so the tests can read exactly what runs with administrator rights. */
const systemTools=[
 "$env:PSModulePath=Join-Path $PSHOME 'Modules'",
 "$icacls=Join-Path $env:SystemRoot 'System32/icacls.exe'",
];
/* 12-06 feedback (extracted release): the grants and the task went to the name whoami prints for the elevated account.
   whoami prints in the console code page, not UTF-8, so a Chinese account name arrived garbled; an account that elevated
   for another user named the wrong one. The lock below then left the browser profiles and data unwritable, the task
   failed to register, and every --take-over start locked the installation again. Grants, task principal and owner now
   use the desktop user's SID, which the desktop host reads from the shell's token (browser_access.rs). */
const SID=/^S-1-\d+(-\d+)+$/;
/* 2026-12-25: Task Scheduler's own default is 7, which starts the program below normal, with low disk and memory priority, and the game and
   every helper it starts inherit that. With a game that keeps the processor busy, MeguLit waited a second and more at every step and its
   lines came minutes late. 4 is what a double click gives. */
const PRIORITY=4;
/* Exit code of the script when everything before the task worked but Task Scheduler refused it */
const TASK_FAILED=3;
/* Folders in the installation whose folders are junctions to a game and whose files share their data and permissions with the
   game's (hard links): core/text-paths-unity.cjs, core/nw-link.cjs, core/text-paths-launch.cjs, core/owner-steam-direct.cjs, services/launch-path.cjs.
   icacls /T goes through the junctions (/L does not stop it), and permissions inherited from the installation reach a
   hard-linked file without /T too, so an ACL change here would rewrite the game's own permissions. The links are taken away
   first; the next start of the game makes them again. Files that exist only here (saves, BepInEx) stay. */
const GAME_LINKS=['data/unity-shadow','cache/unity-shadow','data/nw-shadow','cache/nw-shadow','data/rgss-shadow','data/steam-shadow','cache/game-launch'];
const unlinkGames=[
 /* removes the link, never what it leads to. The read-only flag belongs to the file, not to the name: the game's gets it back */
 "function Remove-GameLink($item){",
 " if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){if($item.PSIsContainer){[IO.Directory]::Delete($item.FullName,$false)}else{[IO.File]::Delete($item.FullName)};return}",
 " if($item.PSIsContainer -or $item.LinkType -ne 'HardLink'){return}",
 " $other=if($item.IsReadOnly){@($item.Target)[0]}else{$null}",
 " if($other){[IO.File]::SetAttributes($item.FullName,($item.Attributes -band (-bnot [IO.FileAttributes]::ReadOnly)))}",
 " try{[IO.File]::Delete($item.FullName)}finally{if($other){[IO.File]::SetAttributes($other,$item.Attributes)}}",
 "}",
 `foreach($name in @(${GAME_LINKS.map(name=>`'${name}'`).join(',')})){`,
 " $dir=Get-Item -LiteralPath (Join-Path $root $name) -Force -ErrorAction SilentlyContinue;if(-not $dir){continue}",
 " Remove-GameLink $dir;if(-not (Test-Path -LiteralPath $dir.FullName)){continue}",
 " foreach($game in @(Get-ChildItem -LiteralPath $dir.FullName -Force)){",
 "  Remove-GameLink $game",
 "  if($game.PSIsContainer -and (Test-Path -LiteralPath $game.FullName)){foreach($entry in @(Get-ChildItem -LiteralPath $game.FullName -Force)){Remove-GameLink $entry}}",
 " }",
 "}",
];
function enableScript({sid}){
 if(!SID.test(String(sid||'')))throw Error('USER_UNKNOWN');
 const modify=`'*${sid}:(OI)(CI)M'`;
 return [
  "$ErrorActionPreference='Stop'",
  ...systemTools,
  "$root=(Get-Location).ProviderPath;$exe=Join-Path $root 'MeguLit.exe'",
  ...unlinkGames,
  "& $icacls $root /setowner '*S-1-5-32-544' /T /C /Q | Out-Null;if($LASTEXITCODE -ne 0){throw 'Installation ACL update failed'}",
  // the installation folder too: a permission somebody gave on it by name stays when only what is inherited is taken away below
  "& $icacls $root /reset /T /C /Q | Out-Null;if($LASTEXITCODE -ne 0){throw 'Installation ACL update failed'}",
  "& $icacls $root /inheritance:r /grant:r '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' /C /Q | Out-Null;if($LASTEXITCODE -ne 0){throw 'Installation ACL update failed'}",
  /* 维护者：锁了也不要影响用户自己调整东西。只放开纯数据（不会被执行）：设置和存档 data、日志 logs、适配配置 The Seed（只按 JSON 读）、
     secrets、根目录的 *.json 数据文件。会被执行的（exe、node、services、core、native、web、runtime、cache 里的更新包）保持只读 */
  // The reset above restored child inheritance; grant at each data directory once.
  `foreach($name in @('data','logs','The Seed','secrets')){$dir=Join-Path $root $name;if(Test-Path -LiteralPath $dir){& $icacls $dir /grant ${modify} /C /Q | Out-Null}}`,
  `Get-ChildItem -LiteralPath $root -File -Filter '*.json' | ForEach-Object {& $icacls $_.FullName /grant '*${sid}:M' /C /Q | Out-Null}`,
  /* 11-30 实测：WebView2 在管理员进程里会自动降回普通权限运行，浏览器数据目录必须该用户可写，否则「We couldn't create the data directory」。
     这些目录只放浏览器缓存和网页存储，不放会执行的东西。cache/webview-recovery 是首页打不开时的备用配置（desktop/src/webview_recovery.rs） */
  "$profiles=Join-Path $root 'cache'",
  `foreach($name in @('webview-profile','webview-profile-admin','smoke-profile','smoke-profile-admin','moji-web-profile','moji-web-profile-admin','kanji-go-profile','kanji-go-profile-admin')){$dir=Join-Path $profiles $name;New-Item -ItemType Directory -Force -Path $dir | Out-Null;& $icacls $dir /grant ${modify} /C /Q | Out-Null}`,
  `$dir=Join-Path $profiles 'webview-recovery';if(Test-Path -LiteralPath $dir -PathType Container){& $icacls $dir /grant ${modify} /C /Q | Out-Null}`,
  "$action=New-ScheduledTaskAction -Execute $exe -Argument '--from-task' -WorkingDirectory $root",
  `$principal=New-ScheduledTaskPrincipal -UserId '${sid}' -LogonType Interactive -RunLevel Highest`,
  "$settings=New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -Priority "+PRIORITY,
  // The HRESULT goes to stderr for the diagnostics: no account name or path in it
  `try{Register-ScheduledTask -TaskPath '\\MeguLit\\' -TaskName 'MeguLit-Elevated' -Action $action -Principal $principal -Settings $settings -Force | Out-Null}catch{[Console]::Error.WriteLine(('0x{0:X8}' -f $_.Exception.HResult));exit ${TASK_FAILED}}`,
  `[IO.File]::WriteAllText((Join-Path $root 'elevated-task.json'),(ConvertTo-Json @{exe=$exe;sid='${sid}';priority=${PRIORITY}}))`,
 ].join('\n');
}
function disableScript({sid}){
 if(!SID.test(String(sid||'')))throw Error('USER_UNKNOWN');
 return [
  "$ErrorActionPreference='Stop'",
  ...systemTools,
  "$root=(Get-Location).ProviderPath",
  "$parent=Split-Path $root -Parent",
  "Get-ScheduledTask | Where-Object {$_.TaskPath -eq '\\MeguLit\\' -and $_.TaskName -eq 'MeguLit-Elevated'} | Unregister-ScheduledTask -Confirm:$false",
  "Remove-Item -LiteralPath (Join-Path $root 'elevated-task.json') -Force -ErrorAction SilentlyContinue",
  ...unlinkGames,
  "$backup=Join-Path $root '.acl-backup'",
  "if(Test-Path -LiteralPath $backup){& $icacls $parent /restore $backup /C /Q | Out-Null}else{& $icacls $root /reset /T /C /Q | Out-Null}",
  "if($LASTEXITCODE -ne 0){throw 'Installation ACL update failed'}",
  `& $icacls $root /setowner '*${sid}' /T /C /Q | Out-Null;if($LASTEXITCODE -ne 0){throw 'Installation ACL update failed'}`,
  // a last command that finds nothing to remove would end the script with exit code 1: "could not restore"
  "if(Test-Path -LiteralPath $backup){Remove-Item -LiteralPath $backup -Force}",
 ].join('\n');
}
// Pass the script itself so the administrator never reads code from a user-writable file.
/* Runs a script once with administrator rights: Windows shows its confirmation; declined → {ok:false} and nothing changes */
async function runElevated(root,script,exec=run,timeout=300000){
 const encoded=encodePowerShell(inFolder(root,script));
 const result=await exec(POWERSHELL,['-NoProfile','-NonInteractive','-Command',
  `$p=Start-Process (Join-Path $PSHOME 'powershell.exe') -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList '-NoProfile','-NonInteractive','-EncodedCommand','${encoded}';exit $p.ExitCode`],{cwd:root,timeout});
 return {ok:result.code===0,code:result.code};
}
/* This process already has administrator rights: run the script directly, no second confirmation */
async function runHere(root,script,exec=run,timeout=300000){
 const result=await exec(POWERSHELL,['-NoProfile','-NonInteractive','-EncodedCommand',encodePowerShell(inFolder(root,script))],{cwd:root,timeout});
 return {ok:result.code===0,code:result.code,hresult:/0x[0-9A-F]{8}/.exec(result.stderr)?.[0]};
}
/* a script of another service, with the rights this process has or after Windows' confirmation */
async function administrator(root,script,timeout,exec=run){return await elevated(exec)?runHere(root,script,exec,timeout):runElevated(root,script,exec,timeout);}
/* 2026-12-26 (#2601): a Unity game started by an elevated MeguLit runs elevated, and so do the loader and plugins in its shadow folder
   (core/text-paths-unity.cjs makeShadow). Under data/ a standard program could swap them between the copy and the start, or rename the
   folder and put another in its place. An elevated MeguLit in a locked installation therefore builds the shadow under it
   (cache/unity-shadow, core/text-paths-launch.cjs) and, before every start, makes MeguLit's own files in it (the loader, BepInEx, the
   .NET runtime, the plugins) the administrators' and checks that nothing from the installation down to them can be changed without
   administrator rights. The game's own files (hard links) and folders (junctions) are never touched: an ACL set on a hard link is the
   game's own file. The elevated game itself still writes its logs, config, interop cache and saves. Paths come in through the
   environment, never into the script's text. Exit 4: a step failed; 5: still writable by someone else. Either way the plugin stays off. */
const SHADOW_OURS=['winhttp.dll','doorstop_config.ini','.doorstop_version','BepInEx','dotnet','MeguLit','megulit-shadow.json','steam_appid.txt'];
const SHADOW_UNSAFE=5;
const weakFunction=[
 "$trusted=@('S-1-5-32-544','S-1-5-18','S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464')",
 // write data, append, extended attributes, delete child, attributes, delete, change permissions, take ownership, generic all / write
 "$writes=0x500D0156",
 "function Weak($p){$acl=Get-Acl -LiteralPath $p;if($trusted -notcontains $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value){return $true}",
 " foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){$sid=$rule.IdentityReference.Value",
 "  if($rule.AccessControlType -ne 'Allow' -or $trusted -contains $sid -or $sid -eq 'S-1-3-0'){continue}",
 "  if(([int64]$rule.FileSystemRights -band $writes) -ne 0){return $true}}",
 " return $false}",
];
/* 'locked': only administrators can change the installation folder (enableScript above did that); 'open': others can; 'unknown': the
   question itself failed. Reads only */
const LOCK_CHECK=["$ErrorActionPreference='Stop'",...systemTools,...weakFunction,"if(Weak (Get-Location).ProviderPath){exit "+SHADOW_UNSAFE+"};exit 0"].join('\n');
async function installationLock(root,exec=run){
 const result=await exec(POWERSHELL,['-NoProfile','-NonInteractive','-EncodedCommand',encodePowerShell(inFolder(root,LOCK_CHECK))],{cwd:root,timeout:60000});
 return result.code===0?'locked':result.code===SHADOW_UNSAFE?'open':'unknown';
}
function shadowLockScript(){
 const grant=flags=>`'*S-1-5-32-544:${flags}F' '*S-1-5-18:${flags}F' '*S-1-5-32-545:${flags}RX'`;
 return [
  "$ErrorActionPreference='Stop'",
  ...systemTools,
  "$sep=[IO.Path]::DirectorySeparatorChar;$root=(Get-Location).ProviderPath.TrimEnd($sep);$shadow=[IO.Path]::GetFullPath([string]$env:MEGULIT_UNITY_SHADOW).TrimEnd($sep)",
  "if(-not $shadow.StartsWith($root+$sep,[StringComparison]::OrdinalIgnoreCase)){exit 4}",
  ...weakFunction,
  "function Linked($p){([IO.File]::GetAttributes($p) -band [IO.FileAttributes]::ReparsePoint) -ne 0}",
  "$ours=@("+SHADOW_OURS.map(n=>`'${n}'`).join(',')+")|ForEach-Object{Join-Path $shadow $_}|Where-Object{Test-Path -LiteralPath $_}",
  // everything of ours, never through a link (Windows PowerShell's -Recurse can follow junctions); a link in there stops before any change
  "function Walk($p){$p;if((Test-Path -LiteralPath $p -PathType Container) -and -not (Linked $p)){foreach($c in Get-ChildItem -LiteralPath $p -Force){Walk $c.FullName}}}",
  "$entries=@(foreach($item in $ours){Walk $item})",
  "foreach($entry in $entries){if(Linked $entry){exit 4}}",
  // a folder on the way that leads elsewhere (cache moved to another drive) has parents this does not check
  "$dir=$shadow;while($dir -and $dir -ine $root){if(Linked $dir){exit 4};$dir=Split-Path $dir -Parent}",
  /* the folders below the installation down to the shadow only get their owner: no /T, no inheritance change, nothing reaches the
     game's files (an administrator's new folder can belong to the user where policy says so) */
  "$dir=$shadow;while($dir -and $dir -ine $root){& $icacls $dir /setowner '*S-1-5-32-544' /C /Q | Out-Null;if($LASTEXITCODE -ne 0){exit 4};$dir=Split-Path $dir -Parent}",
  "foreach($item in $ours){",
  " & $icacls $item /setowner '*S-1-5-32-544' /T /C /Q | Out-Null;if($LASTEXITCODE -ne 0){exit 4}",
  " if(Test-Path -LiteralPath $item -PathType Container){",
  "  if(Get-ChildItem -LiteralPath $item -Force){& $icacls (Join-Path $item '*') /reset /T /C /Q | Out-Null;if($LASTEXITCODE -ne 0){exit 4}}",
  `  & $icacls $item /inheritance:r /grant:r ${grant('(OI)(CI)')} /C /Q | Out-Null}else{& $icacls $item /inheritance:r /grant:r ${grant('')} /C /Q | Out-Null}`,
  " if($LASTEXITCODE -ne 0){exit 4}}",
  // every folder from the installation down to the shadow (renaming one would put another shadow in its place), then all of ours
  "$dir=$shadow;while($true){if(Weak $dir){exit "+SHADOW_UNSAFE+"};if($dir -ieq $root){break};$dir=Split-Path $dir -Parent;if(-not $dir){exit 4}}",
  "foreach($entry in @(foreach($item in $ours){Walk $item})){if((Linked $entry) -or (Weak $entry)){exit "+SHADOW_UNSAFE+"}}",
  "exit 0",
 ].join('\n');
}
/* A second name of a file shares its permissions: one of ours that is also a file elsewhere (the game's) is never touched */
function sharedFile(p){
 let t;try{t=fs.lstatSync(p);}catch(e){if(e.code==='ENOENT')return false;throw e;}
 return t.isSymbolicLink()||(t.isDirectory()?fs.readdirSync(p).some(n=>sharedFile(path.join(p,n))):t.nlink>1);
}
/* Only for an elevated MeguLit in a locked installation (the caller checks): runs here, no confirmation. {ok:false} keeps the plugin off */
async function lockShadow(root,shadow,exec=run){
 try{if(SHADOW_OURS.some(n=>sharedFile(path.join(shadow,n))))return {ok:false,code:4};}catch{return {ok:false,code:4};}
 const result=await exec(POWERSHELL,['-NoProfile','-NonInteractive','-EncodedCommand',encodePowerShell(inFolder(root,shadowLockScript()))],
  {cwd:root,env:{...process.env,MEGULIT_UNITY_SHADOW:shadow},timeout:60000});
 return {ok:result.code===0,code:result.code};
}
/* The desktop host's MEGULIT_DESKTOP_USER_SID; a service started without it uses its own account's SID.
   whoami prints names in the console code page, not UTF-8: only the ASCII SID is read from it */
async function desktopSid(exec=run){
 const passed=String(process.env.MEGULIT_DESKTOP_USER_SID||'');
 if(SID.test(passed))return passed;
 return /S-1-\d+(-\d+)+/.exec((await exec('whoami',['/user','/fo','csv','/nh'])).stdout)?.[0]||'';
}
/* 维护者 12-01：MeguLit 默认以管理员身份运行。用户在设置里关掉「总是以管理员身份打开」才记下 data/elevation-off.json，
   桌面宿主看到它就照常普通启动（desktop/src/single_instance.rs relaunch_elevated_default） */
const optOutFile=root=>path.join(root,'data','elevation-off.json');
function optedOut(root=process.env.MEGULIT_ROOT){return !!root&&fs.existsSync(optOutFile(root));}
function setOptOut(root,off){
 const file=optOutFile(root);
 if(!off){fs.rmSync(file,{force:true});return;}
 fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify({at:Date.now()}));
}
/* 12-01 评审：\MeguLit\MeguLit-Elevated 全机只有一个，只由正式安装位置（卸载项 InstallLocation，services/uninstall.cjs）的实例登记。
   side-by-side 的测试版和副本（MEGULIT_SIDE_BY_SIDE=1 或 MEGULIT_TEST_BUILD）登记会把任务改指向自己、把自己的目录锁成只有管理员可写 */
const separateCopy=(env=process.env)=>env.MEGULIT_SIDE_BY_SIDE==='1'||!!String(env.MEGULIT_TEST_BUILD||'').trim();
async function installedHere(root,exec=run){
 if(!root||separateCopy())return false;
 const result=await exec('reg',['query',require('./uninstall.cjs').UNINSTALL_KEY,'/v','InstallLocation']);
 const location=/^\s*InstallLocation\s+REG_SZ\s+(.+?)\s*$/im.exec(result.stdout)?.[1];
 return result.code===0&&!!location&&path.resolve(location).toLowerCase()===path.resolve(root).toLowerCase();
}
/* 维护者 12-07：A task that was not set up (Task Scheduler refused it, or the desktop user is no administrator) is
   remembered for this exe and version. The automatic registration (ensureDefault) does not lock the installation again on
   every start of that version and tries once more after an update; the settings switch still tries again. The reason
   goes to logs/elevation.log, which the diagnostics package collects, without account names or paths */
const failedFile=root=>path.join(root,'data','elevation-task-failed.json');
const appVersion=root=>require('./adapt-component-format.cjs').appVersion(root);
const sameExe=(a,b)=>!!a&&!!b&&path.resolve(String(a)).toLowerCase()===path.resolve(String(b)).toLowerCase();
function failedBefore(root,exe){
 try{const saved=JSON.parse(fs.readFileSync(failedFile(root),'utf8'));return sameExe(saved.exe,exe)&&saved.version===appVersion(root);}catch{return false;}
}
function recordFailure(root,exe,reason){
 try{
  fs.mkdirSync(path.join(root,'logs'),{recursive:true});
  fs.appendFileSync(path.join(root,'logs','elevation.log'),`${new Date().toISOString()} ${reason}\n`);
  fs.mkdirSync(path.dirname(failedFile(root)),{recursive:true});
  fs.writeFileSync(failedFile(root),JSON.stringify({exe,version:appVersion(root),at:Date.now(),reason}));
 }catch{}
}
/* 维护者 12-07：a standard user who typed an administrator's password elevates as another account. A task for the desktop
   user only gets their standard token at RunLevel Highest, so no task is set up and each start asks Windows as before.
   The same account as this one is an administrator already; another one is looked up in the local Administrators group */
async function desktopAdmin(sid,exec=run){
 if(/S-1-\d+(-\d+)+/.exec((await exec('whoami',['/user','/fo','csv','/nh'])).stdout)?.[0]===sid)return true;
 const query="$env:PSModulePath=Join-Path $PSHOME 'Modules';Get-LocalGroupMember -SID 'S-1-5-32-544' | ForEach-Object {$_.SID.Value}";
 const result=await exec(POWERSHELL,['-NoProfile','-NonInteractive','-Command',query]);
 return result.code===0&&result.stdout.split(/\r?\n/).map(line=>line.trim()).includes(sid);
}
async function enableSilent(root=process.env.MEGULIT_ROOT,exe=exePath(root),exec=run){
 if(!root||!exe)throw Error('EXE_NOT_FOUND');
 if(!await installedHere(root,exec))return {silent:false};
 const sid=await desktopSid(exec),script=enableScript({sid});
 if(!await desktopAdmin(sid,exec)){recordFailure(root,exe,'task-skipped desktop-user-not-admin');return {silent:false};}
 const done=await elevated(exec)?await runHere(root,script,exec):await runElevated(root,script,exec);
 if(done.ok){setOptOut(root,false);fs.rmSync(failedFile(root),{force:true});}
 else if(done.code===TASK_FAILED)recordFailure(root,exe,`task-register-failed exit=${done.code}${done.hresult?' hresult='+done.hresult:''}`);
 return {silent:done.ok&&await silent(root,exe,exec)};
}
async function disableSilent(root=process.env.MEGULIT_ROOT,exec=run){
 if(!root)throw Error('EXE_NOT_FOUND');
 const exe=exePath(root),wasSilent=await silent(root,exe,exec);
 const script=disableScript({sid:await desktopSid(exec)});
 const done=await elevated(exec)?await runHere(root,script,exec):await runElevated(root,script,exec);
 const active=await silent(root,exe,exec);
 const taskRemoved=wasSilent&&!active;
 if(done.ok||taskRemoved)setOptOut(root,true);
 if(taskRemoved&&!done.ok)throw Error('ELEVATION_ACL_RESTORE_FAILED');
 return {silent:active};
}
/* The administrator instance the desktop host opened by default registers the task once, so later starts need no confirmation */
/* Only the instance the desktop host reopened by default (--take-over / --from-task) registers it: an elevated
   --headless-ui-check or a separate test installation never rewrites the user's task */
/* The program file the registered task starts, '' when there is none. Passed as UTF-8 base64: the console code page
   would garble a Chinese path */
async function taskExe(exec=run){
 const query="$env:PSModulePath=Join-Path $PSHOME 'Modules';$t=Get-ScheduledTask -TaskPath '\\MeguLit\\' -TaskName 'MeguLit-Elevated' -ErrorAction SilentlyContinue;if($t){[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$t.Actions[0].Execute))}";
 const result=await exec(POWERSHELL,['-NoProfile','-NonInteractive','-Command',query]);
 return result.code===0?Buffer.from(result.stdout.trim(),'base64').toString('utf8'):'';
}
/* The administrator script runs again only when the task is missing or starts another exe. A task already there for this
   exe (elevated-task.json lost) only gets its marker back; a registration that failed for this exe is not retried on
   every start */
/* A task registered before it had a priority is given one, once: the marker remembers it. This process has the rights already */
async function normalPriority(root,exec=run){
 let saved=null;try{saved=JSON.parse(fs.readFileSync(marker(root),'utf8').replace(/^\uFEFF/,''));}catch{}
 if(!saved||saved.priority===PRIORITY)return;
 const done=await runHere(root,[
  "$ErrorActionPreference='Stop'",
  ...systemTools,
  "$task=Get-ScheduledTask -TaskPath '\\MeguLit\\' -TaskName 'MeguLit-Elevated'",
  `$task.Settings.Priority=${PRIORITY}`,
  "Set-ScheduledTask -InputObject $task | Out-Null",
 ].join('\n'),exec);
 if(done.ok)try{fs.writeFileSync(marker(root),JSON.stringify({...saved,priority:PRIORITY}));}catch{}
}
async function ensureDefault(root=process.env.MEGULIT_ROOT,exe=exePath(root),exec=run,isDefault=takeoverHost){
 if(!root||!exe||optedOut(root)||!await elevated(exec))return {silent:await silent(root,exe,exec)};
 if(await silent(root,exe,exec)){if(await isDefault())await normalPriority(root,exec);return {silent:true};}
 if(!await isDefault())return {silent:false};
 if(!await installedHere(root,exec))return {silent:false};
 if(sameExe(await taskExe(exec),exe)){
  try{fs.writeFileSync(marker(root),JSON.stringify({exe,sid:await desktopSid(exec)}));}catch{}
  return {silent:await silent(root,exe,exec)};
 }
 if(failedBefore(root,exe))return {silent:false};
 return enableSilent(root,exe,exec);
}
/* Reopen with administrator rights: through the task when it is set up (no confirmation), otherwise runas (Windows confirms) */
async function relaunch(root=process.env.MEGULIT_ROOT,exe=exePath(root),exec=run){
 if(!exe)throw Error('EXE_NOT_FOUND');
 if(await silent(root,exe,exec)){const result=await exec('schtasks',['/run','/tn',TASK]);if(result.code===0)return {started:true};}
 /* runas carries no environment: a side-by-side test build or copy says so in its arguments (desktop host copy_environment),
    or the administrator instance takes itself for the installation and closes the other MeguLit */
 const label=String(process.env.MEGULIT_TEST_BUILD||'').trim().replace(/"/g,'');
 const args=[...(process.env.MEGULIT_SIDE_BY_SIDE==='1'?['--side-by-side']:[]),...(label?['--test-build='+label]:[]),'--take-over'];
 const env={...process.env,MEGULIT_ELEVATION_EXE:exe,MEGULIT_ELEVATION_ARGS:JSON.stringify(args.map(arg=>/\s/.test(arg)?'"'+arg.replace(/\\+$/,'$&$&')+'"':arg))};
 const result=await exec(POWERSHELL,['-NoProfile','-NonInteractive','-Command',
  'Start-Process -FilePath $env:MEGULIT_ELEVATION_EXE -Verb RunAs -ArgumentList (ConvertFrom-Json $env:MEGULIT_ELEVATION_ARGS)'],{env,timeout:180000});
 return {started:result.code===0};
}
/* Carry reader preferences, never a process, executable, or command to start or bind. */
const handoffFile=root=>path.join(root,'data','pending-attach.json');
function rememberAttach(root,gameId,at=Date.now(),choice){
 if(typeof gameId!=='string'||!gameId||gameId.length>200)return;
 const file=handoffFile(root),tmp=file+'.'+require('node:crypto').randomUUID();
 const learning=choice?.id===gameId&&choice.mode==='learn'?{mode:'learn',languages:choice.languages}:{};
 try{fs.writeFileSync(tmp,JSON.stringify({gameId,at,...learning}),{flag:'wx'});fs.renameSync(tmp,file);}
 finally{fs.rmSync(tmp,{force:true});}
}
async function relaunchForGame(root,gameId,launch=relaunch,choice){
 const at=Date.now();
 try{rememberAttach(root,gameId,at,choice);}catch{} // A missing data directory must not prevent the normal restart.
 let started=false;
 try{const result=await launch(root);started=result.started;return result;}
 finally{if(!started&&gameId)try{
  const file=handoffFile(root),saved=JSON.parse(fs.readFileSync(file,'utf8'));
  if(saved.at===at&&saved.gameId===gameId)fs.unlinkSync(file);
 }catch{}}
}
async function takeoverHost(){
 if(!await elevated())return false;
 // The desktop host starts this service directly. Query only when a handoff exists.
 const query=`$env:PSModulePath=Join-Path $PSHOME 'Modules';$cmd=(Get-CimInstance Win32_Process -Filter ('ProcessId = '+[int]$env:MEGULIT_ELEVATION_HOST_PID)).CommandLine;if($cmd -match '\\s"?(--from-task|--take-over)"?\\s*\\z'){Write-Output 'takeover'}`;
 const result=await run(POWERSHELL,['-NoProfile','-NonInteractive','-Command',query],{env:{...process.env,MEGULIT_ELEVATION_HOST_PID:String(process.ppid)}});
 return result.code===0&&result.stdout.trim()==='takeover';
}
async function takePendingAttach(root,isTakeover=takeoverHost,now=Date.now){
 const file=handoffFile(root);
 if(!fs.existsSync(file)||!await isTakeover())return null;
 const claim=file+'.'+require('node:crypto').randomUUID();
 try{fs.renameSync(file,claim);}catch{return null;}
 try{
  const stat=fs.lstatSync(claim);
  if(!stat.isFile()||stat.size>2048)return null;
  const {gameId,at,mode,languages}=JSON.parse(fs.readFileSync(claim,'utf8')),age=now()-at;
  if(typeof gameId!=='string'||!gameId||gameId.length>200||!Number.isSafeInteger(at)||age<0||age>=120000)return null;
  return mode==='learn'?{gameId,at,mode,...(languages===undefined?{}:{languages})}:{gameId,at};
 }catch{return null;}finally{fs.rmSync(claim,{force:true});}
}
module.exports={administrator,shadowLockScript,lockShadow,installationLock,SHADOW_OURS,relaunchForGame,rememberAttach,takePendingAttach,TASK,exePath,elevated,silent,enableScript,disableScript,enableSilent,disableSilent,relaunch,ensureDefault,optedOut,installedHere};
