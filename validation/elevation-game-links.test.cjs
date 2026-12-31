// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Locking and unlocking the installation (services/elevation.cjs) rewrote the permissions of games: MeguLit's shadow folders
   hold junctions to a game's folders and hard links to its files, and icacls followed them. Here the scripts run with the
   real icacls on temporary folders, with links made by the code that makes them for a real start. The scheduled task
   cmdlets are replaced: the task of this PC is never touched. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync,spawnSync}=require('node:child_process');
const E=require('../services/elevation.cjs'),U=require('../core/text-paths-unity.cjs');
const windows=process.platform==='win32',ADMINS='S-1-5-32-544';
const SYSTEM=path.join(process.env.SystemRoot||'C:\\Windows','System32'),POWERSHELL=path.join(SYSTEM,'WindowsPowerShell','v1.0','powershell.exe');
const powershell=(cwd,script,env={})=>spawnSync(POWERSHELL,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{cwd,env:{...process.env,...env},encoding:'utf8',windowsHide:true,timeout:60000});
const NO_TASKS=['Get-ScheduledTask','Unregister-ScheduledTask','Register-ScheduledTask','New-ScheduledTaskAction','New-ScheduledTaskPrincipal','New-ScheduledTaskSettingsSet'].map(name=>`function ${name}{}`).join('\n')+'\n';
const MODULES="$env:PSModulePath=Join-Path $PSHOME 'Modules'\n";
const whoami=(...args)=>execFileSync(path.join(SYSTEM,'whoami.exe'),args,{encoding:'utf8',windowsHide:true});
const write=(file,text='x')=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,text);};

/* owner and permissions of a folder and everything in it, junctions not followed: {relative path: SDDL} */
function acls(dir){
 const r=powershell(SYSTEM,MODULES+`[Console]::OutputEncoding=[Text.Encoding]::UTF8
function Show($item,$name){$a=if($item.PSIsContainer){[IO.Directory]::GetAccessControl($item.FullName)}else{[IO.File]::GetAccessControl($item.FullName)}
 $name+'|'+$a.GetSecurityDescriptorSddlForm('Owner,Group,Access')+'|'+$item.IsReadOnly
 if($item.PSIsContainer -and -not ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){foreach($child in Get-ChildItem -LiteralPath $item.FullName -Force){Show $child ($name+'/'+$child.Name)}}}
Show (Get-Item -LiteralPath $env:MEGULIT_ACL_DIR) '.'`,{MEGULIT_ACL_DIR:dir});
 assert.equal(r.status,0,r.stderr);
 return Object.fromEntries(r.stdout.split(/\r?\n/).filter(Boolean).map(line=>[line.slice(0,line.indexOf('|')),line.slice(line.indexOf('|')+1)]));
}

for(const [label,script] of [['locking the installation',E.enableScript],['unlocking the installation',E.disableScript]])
test(label+' leaves the owner and permissions of the games in its shadow folders exactly as they were',{skip:!windows&&'Windows permissions'},t=>{
 const sid=/S-1-\d+(-\d+)+/.exec(whoami('/user','/fo','csv','/nh'))[0],admin=/S-1-16-(12288|16384)/.test(whoami('/groups'));
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-links-'));t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 const game=path.join(base,'ゲーム'),exe=path.join(game,'game.exe');
 for(const name of ['game.exe','read-only.dat','game_Data/level0','セーブ/save1.dat'])write(path.join(game,name));
 /* permissions of its own: whatever reaches the game shows */
 execFileSync(path.join(SYSTEM,'icacls.exe'),[game,'/inheritance:r','/grant:r',`*${sid}:(OI)(CI)F`,'*S-1-1-0:(OI)(CI)RX','/Q'],{windowsHide:true,stdio:'ignore'});
 execFileSync(path.join(SYSTEM,'icacls.exe'),[path.join(game,'セーブ','save1.dat'),'/grant','*S-1-1-0:M','/Q'],{windowsHide:true,stdio:'ignore'});
 fs.chmodSync(path.join(game,'read-only.dat'),0o444);
 const install=name=>{const root=path.join(base,name);
  for(const file of ['MeguLit.exe','settings.json','services/a.cjs','runtime/node.exe','data/words.json','cache/update/x.bin'])write(path.join(root,file));
  for(const dir of ['data/unity-shadow','cache/unity-shadow','data/nw-shadow','cache/nw-shadow','data/rgss-shadow/rgss-1','data/steam-shadow/session-1','cache/game-launch'])fs.mkdirSync(path.join(root,dir),{recursive:true});
  return root;};
 const root=install('MeguLit'),plain=install('plain');
 const links=['data/unity-shadow/game','cache/unity-shadow/game','data/nw-shadow/game','cache/nw-shadow/game'].map(name=>path.join(root,name));
 for(const shadow of links){U.mirror(game,shadow);write(path.join(shadow,'BepInEx','config','mod.cfg'));write(path.join(shadow,'own-save.dat'));}
 fs.copyFileSync(exe,path.join(root,'data/rgss-shadow/rgss-1/game.exe'));
 fs.symlinkSync(path.join(game,'game_Data'),path.join(root,'data/steam-shadow/session-1/game_Data'),'junction');
 const alias=require('../services/launch-path.cjs').compatiblePath(root,exe);assert.notEqual(alias,exe);
 assert.equal(fs.statSync(exe).nlink,5);

 /* without administrator rights nothing can be given to Administrators: this account stands in for them */
 const text=NO_TASKS+(admin?script({sid}):script({sid}).replaceAll(ADMINS,sid)),before=acls(game);
 for(const cwd of [root,plain]){const r=powershell(cwd,text);assert.equal(r.status,0,r.stderr);}

 assert.deepEqual(acls(game),before,'the game');
 assert.equal(fs.readFileSync(path.join(game,'セーブ','save1.dat'),'utf8'),'x');assert.ok(fs.existsSync(path.join(game,'game_Data','level0')));
 /* the installation itself gets the same permissions as one that never started a game */
 const now=acls(root),expected=acls(plain);
 for(const [name,acl] of Object.entries(expected))assert.equal(now[name],acl,name);
 if(script===E.enableScript)assert.match(now['./services/a.cjs'],/\(A;ID;0x1200a9;;;BU\)/,'code is read-only for users');
 /* what exists only in the shadow stays, and the next start puts the links back */
 for(const shadow of links){assert.ok(fs.existsSync(path.join(shadow,'own-save.dat')));assert.ok(fs.existsSync(path.join(shadow,'BepInEx','config','mod.cfg')));
  U.mirror(game,shadow);assert.equal(fs.readFileSync(path.join(shadow,'game_Data','level0'),'utf8'),'x');}
 assert.ok(fs.existsSync(path.join(root,'data/rgss-shadow/rgss-1/game.exe')));
 assert.equal(fs.readFileSync(require('../services/launch-path.cjs').compatiblePath(root,exe),'utf8'),'x');
});

test('locking the installation takes away what others were given on the installation folder itself',{skip:!windows&&'Windows permissions'},t=>{
 const sid=/S-1-\d+(-\d+)+/.exec(whoami('/user','/fo','csv','/nh'))[0],admin=/S-1-16-(12288|16384)/.test(whoami('/groups'));
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-root-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 for(const file of ['MeguLit.exe','services/a.cjs','runtime/node.exe','data/words.json','cache/update/x.bin'])write(path.join(root,file));
 execFileSync(path.join(SYSTEM,'icacls.exe'),[root,'/grant','*S-1-1-0:(OI)(CI)F','/Q'],{windowsHide:true,stdio:'ignore'});
 assert.match(acls(root)['./services/a.cjs'],/;;;WD\)/,'everyone can change the code before');
 const text=NO_TASKS+(admin?E.enableScript({sid}):E.enableScript({sid}).replaceAll(ADMINS,sid)),r=powershell(root,text);assert.equal(r.status,0,r.stderr);
 const now=acls(root);for(const name of ['.','./MeguLit.exe','./services','./services/a.cjs','./runtime/node.exe'])assert.doesNotMatch(now[name],/;;;WD\)/,name);
});

/* 2026-12-31, seen on a real Windows 11: a program started with RunAs begins in System32, and PowerShell cannot start in a folder with [ ]
   in its path and begins in its own. The administrator scripts then locked and registered that folder. Another folder stands in for it here. */
for(const administrator of [false,true])
test('the settings switch, used '+(administrator?'by an administrator MeguLit':'without administrator rights')+', changes the installation and nothing in the folder Windows starts the script in',{skip:!windows&&'Windows permissions'},async t=>{
 const sid=/S-1-\d+(-\d+)+/.exec(whoami('/user','/fo','csv','/nh'))[0],admin=/S-1-16-(12288|16384)/.test(whoami('/groups'));
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-runas-'));t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 const root=path.join(base,"メグ's [1]"),system=path.join(base,'system32'),marker=path.join(root,'elevated-task.json');
 for(const dir of [root,system])for(const file of ['services/a.cjs','data/words.json'])write(path.join(dir,file));
 write(path.join(root,'MeguLit.exe'));
 const passed=process.env.MEGULIT_DESKTOP_USER_SID;process.env.MEGULIT_DESKTOP_USER_SID=sid;
 t.after(()=>{if(passed===undefined)delete process.env.MEGULIT_DESKTOP_USER_SID;else process.env.MEGULIT_DESKTOP_USER_SID=passed;});
 let ran=0;
 const exec=async(file,args)=>{
  if(file==='reg')return {code:0,stdout:`    InstallLocation    REG_SZ    ${root}\r\n`,stderr:''};
  if(file==='whoami')return {code:0,stdout:args.includes('/user')?`"pc\\p","${sid}"`:administrator?'S-1-16-12288':'S-1-16-8192',stderr:''};
  const encoded=administrator?args.at(-2)==='-EncodedCommand'&&args.at(-1):/-Verb RunAs .*'-EncodedCommand','([A-Za-z0-9+/=]+)'/.exec(args.at(-1))?.[1];
  if(!encoded)return {code:0,stdout:'',stderr:''};
  const text=NO_TASKS+Buffer.from(encoded,'base64').toString('utf16le'),r=powershell(system,admin?text:text.replaceAll(ADMINS,sid));ran++;
  return {code:r.status,stdout:r.stdout,stderr:r.stderr};
 };
 const before=acls(system);
 await E.enableSilent(root,path.join(root,'MeguLit.exe'),exec);
 assert.equal(ran,1);assert.deepEqual(acls(system),before,'turning it on: the folder the script starts in');
 assert.match(acls(root)['./services/a.cjs'],/\(A;ID;0x1200a9;;;BU\)/,'the code of the installation is read-only for users');
 assert.equal(JSON.parse(fs.readFileSync(marker,'utf8').replace(/^\uFEFF/,'')).exe,path.join(root,'MeguLit.exe'),'the task starts this MeguLit');
 await E.disableSilent(root,exec);
 assert.equal(ran,2);assert.deepEqual(acls(system),before,'turning it off: the folder the script starts in');
 assert.doesNotMatch(acls(root)['.'],/D:P/,'the installation inherits its permissions again');assert.equal(fs.existsSync(marker),false);
});
