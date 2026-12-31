// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* #2601 (1225 row 38 A): an elevated MeguLit starts a Unity game elevated, and with it Doorstop (winhttp.dll), BepInEx and the
   MeguLit plugin from the game's shadow folder. Under data/unity-shadow a standard program could swap them after the copy, or rename
   the folder and put another in its place, and have them run as administrator. Elevated in a locked installation: the shadow is built
   under it (cache/unity-shadow) and services/elevation.cjs lockShadow makes MeguLit's own files in it the administrators' and checks
   the whole chain before the start; when that fails the game starts without the plugin and the page says why. Standard, or an
   installation anyone can change: as before. What the game wrote in its old shadow comes along; the old folder is only read. The game's own files (hard links, junctions) are never given another ACL. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const U=require('../core/text-paths-unity.cjs'),E=require('../services/elevation.cjs');
const tmp=()=>fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-2601-'));
const LEGACY='Assets.Scripts.Core.TextWindow\0TextController\0TextArea\0BurikoTextModes\0TextMeshPro\0';
function game(root){
 const dir=path.join(root,'game'),exe=path.join(dir,'Game.exe'),b=Buffer.alloc(512);
 fs.mkdirSync(path.join(dir,'Game_Data','Managed'),{recursive:true});
 b.write('MZ');b.writeUInt32LE(0x80,0x3c);b.write('PE\0\0',0x80,'latin1');b.writeUInt16LE(0x14c,0x84);fs.writeFileSync(exe,b);
 fs.writeFileSync(path.join(dir,'Game_Data','Managed','Assembly-CSharp.dll'),LEGACY);fs.writeFileSync(path.join(dir,'UnityPlayer.dll'),'up');
 const header=Buffer.alloc(128);header.writeUInt32BE(108,0);header.writeUInt32BE(128,4);header.writeUInt32BE(15,8);header.writeUInt32BE(128,12);header.write('5.4.0f1',20,'ascii');
 fs.writeFileSync(path.join(dir,'Game_Data','mainData'),header);
 const pack=path.join(root,'runtime','unity-text');
 for(const a of ['x86','x64']){fs.mkdirSync(path.join(pack,a,'BepInEx','core'),{recursive:true});fs.writeFileSync(path.join(pack,a,'winhttp.dll'),'doorstop '+a);
  fs.writeFileSync(path.join(pack,a,'doorstop_config.ini'),'[General]\nenabled = true\n');fs.writeFileSync(path.join(pack,a,'BepInEx','core','BepInEx.dll'),'b');}
 fs.writeFileSync(path.join(pack,'MeguLitUnityText.dll'),'plugin');
 return {dir,exe,pack};
}
const unjunction=base=>{for(const b of ['data','cache'].map(d=>path.join(base,d,'unity-shadow'))){if(!fs.existsSync(b))continue;for(const s of fs.readdirSync(b))for(const n of fs.readdirSync(path.join(b,s))){const q=path.join(b,s,n);if(fs.lstatSync(q).isSymbolicLink())(process.platform==='win32'?fs.rmdirSync:fs.unlinkSync)(q);}}};
const elevation=(admin,locked,lock='locked')=>{const calls=[];return {calls,elevated:async()=>admin,installationLock:async()=>{if(!admin)throw Error('asked for a standard MeguLit');return lock;},lockShadow:async(root,shadow)=>{calls.push([root,shadow]);if(!locked)throw Error('not elevated: never called');return locked;}};};

test('standard MeguLit: the shadow stays under data/unity-shadow and nothing is locked',async()=>{
 const root=tmp(),{exe}=game(root),el=elevation(false,null);let prepared;
 try{
  prepared=await require('../core/text-paths-launch.cjs').prepare({root,exe,profile:{engine:'unity'},elevation:el});
  assert.equal(prepared?.path,'unity');
  assert.equal(path.dirname(prepared.cwd),path.join(root,'data','unity-shadow'));
  assert.deepEqual(el.calls,[]);
 }finally{await prepared?.session.stop();unjunction(root);fs.rmSync(root,{recursive:true,force:true});}
});

test('an installation path in Chinese: BepInEx arrives in the shadow, not in a folder with a garbled name',async()=>{
 const base=tmp(),root=path.join(base,'安装 目录'),{exe}=game(root);let prepared;
 try{
  prepared=await require('../core/text-paths-launch.cjs').prepare({root,exe,profile:{engine:'unity'},elevation:elevation(false,null)});
  assert.ok(fs.existsSync(path.join(prepared.cwd,'BepInEx','core','BepInEx.dll')));assert.deepEqual(fs.readdirSync(base),['安装 目录']);
 }finally{await prepared?.session.stop();unjunction(root);fs.rmSync(base,{recursive:true,force:true});}
});

test('elevated MeguLit in an installation anyone can change: as before; one it cannot judge: no plugin',async()=>{
 const root=tmp(),{exe}=game(root),el=elevation(true,null,'open');let prepared;
 try{
  prepared=await require('../core/text-paths-launch.cjs').prepare({root,exe,profile:{engine:'unity'},elevation:el});
  assert.equal(prepared?.path,'unity');assert.equal(path.dirname(prepared.cwd),path.join(root,'data','unity-shadow'));assert.deepEqual(el.calls,[]);
  const traces=[];
  assert.equal(await require('../core/text-paths-launch.cjs').prepare({root,exe,profile:{engine:'unity'},elevation:elevation(true,null,'unknown'),trace:(k,v)=>traces.push(v.error)}),null);
  assert.ok(traces.includes('UNITY_SHADOW_UNSAFE'));
 }finally{await prepared?.session.stop();unjunction(root);fs.rmSync(root,{recursive:true,force:true});}
 for(const [code,want] of [[0,'locked'],[5,'open'],[1,'unknown']])assert.equal(await E.installationLock('C:\\MeguLit',async()=>({code,stdout:'',stderr:''})),want);
});

/* the old shadow as a game, and a program out to plant something, left it */
function oldShadow(root,exe,pack){
 const old=U.makeShadow({exe,shadowRoot:path.join(root,'data','unity-shadow'),pack,port:1,legacy:true}).shadow,put=(n,x)=>{fs.mkdirSync(path.dirname(path.join(old,n)),{recursive:true});fs.writeFileSync(path.join(old,n),x);};
 put('save.dat','slot 1');put('Saves/a/1.sav','deep');put('BepInEx/config/mod.cfg','volume = 3');
 put('version.dll','evil');put('Saves/run.exe','evil');put('BepInEx/plugins/evil.dll','evil');put('BepInEx/config/BepInEx.cfg','evil');
 const outside=path.join(root,'outside');fs.mkdirSync(outside);fs.writeFileSync(path.join(outside,'secret.txt'),'secret');
 fs.symlinkSync(outside,path.join(old,'Linked'),'junction');
 return old;
}
const listing=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{const p=path.join(dir,e.name);return e.isDirectory()?listing(p):[p+(e.isSymbolicLink()?' link':' '+fs.readFileSync(p,'latin1')+' '+fs.statSync(p).mtimeMs)];}).sort();

test('what the game wrote in the old shadow comes along once and survives later starts; nothing that could run does, and the old folder is unchanged',async()=>{
 const root=tmp(),{exe,pack}=game(root),old=oldShadow(root,exe,pack),before=listing(old);
 const start=async()=>{const p=await require('../core/text-paths-launch.cjs').prepare({root,exe,profile:{engine:'unity'},elevation:elevation(true,{ok:true,code:0})});await p.session.stop();return p.cwd;};
 try{
  const at=await start(),read=n=>fs.readFileSync(path.join(at,n),'utf8');
  assert.equal(path.dirname(at),path.join(root,'cache','unity-shadow'));
  assert.deepEqual([read('save.dat'),read('Saves/a/1.sav'),read('BepInEx/config/mod.cfg')],['slot 1','deep','volume = 3']);
  for(const n of ['version.dll','Saves/run.exe','BepInEx/plugins/evil.dll','Linked'])assert.equal(fs.existsSync(path.join(at,n)),false,n);
  assert.doesNotMatch(read('BepInEx/config/BepInEx.cfg'),/evil/);
  assert.deepEqual(listing(old),before);
  fs.writeFileSync(path.join(at,'save.dat'),'slot 2');fs.writeFileSync(path.join(at,'new.log'),'n');
  assert.equal(await start(),at);
  assert.deepEqual([read('save.dat'),read('new.log')],['slot 2','n'],'the next start neither removes them nor brings the old save back');
  assert.deepEqual(listing(old),before);
 }finally{unjunction(root);fs.rmSync(root,{recursive:true,force:true});}
});

test('a move that fails: no plugin, no half-filled new folder, the old one unchanged; the next start tries again',async()=>{
 const root=tmp(),{exe,pack}=game(root),old=oldShadow(root,exe,pack),before=listing(old),traces=[],rename=fs.renameSync;
 const prepare=()=>require('../core/text-paths-launch.cjs').prepare({root,exe,profile:{engine:'unity'},elevation:elevation(true,{ok:true,code:0}),trace:(k,v)=>traces.push(v.error)});
 try{
  fs.renameSync=(a,b)=>{if(String(a).endsWith('.moving'))throw Object.assign(Error('busy'),{code:'EPERM'});return rename(a,b);};
  try{assert.equal(await prepare(),null);}finally{fs.renameSync=rename;}
  assert.ok(traces.includes('UNITY_SHADOW_MOVE_FAILED'));
  assert.deepEqual(fs.readdirSync(path.join(root,'cache','unity-shadow')),[]);assert.deepEqual(listing(old),before);
  const again=await prepare();await again.session.stop();assert.equal(fs.readFileSync(path.join(again.cwd,'save.dat'),'utf8'),'slot 1');
 }finally{unjunction(root);fs.rmSync(root,{recursive:true,force:true});}
});

test('a file of ours that is also a file of the game is never given another ACL',async()=>{
 const root=tmp(),shadow=path.join(root,'cache','unity-shadow','Game.exe-1');let ran=0;const exec=async()=>{ran++;return {code:0,stdout:'',stderr:''};};
 try{
  fs.mkdirSync(path.join(shadow,'BepInEx','core'),{recursive:true});fs.writeFileSync(path.join(shadow,'BepInEx','core','a.dll'),'a');
  assert.equal((await E.lockShadow(root,shadow,exec)).ok,true);assert.equal(ran,1);
  fs.writeFileSync(path.join(root,'game.dll'),'g');fs.linkSync(path.join(root,'game.dll'),path.join(shadow,'BepInEx','core','b.dll'));
  assert.deepEqual(await E.lockShadow(root,shadow,exec),{ok:false,code:4});assert.equal(ran,1,'stopped before the script');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

/* The real thing: Windows' own icacls and Get-Acl on folders of this test. Needs administrator rights, as CI's Windows runners have */
const admin=process.platform==='win32'&&/S-1-16-(12288|16384)/.test(spawnSync('whoami',['/groups'],{encoding:'utf8',windowsHide:true}).stdout||'');
test('real permissions: locked for users, the game files keep theirs, saves can be written, a weak folder keeps the plugin off',{skip:!admin&&'needs administrator rights on Windows'},async()=>{
 const base=tmp(),root=path.join(base,'安装 目录'),gameRoot=path.join(base,'g');fs.mkdirSync(root);
 const {dir,exe}=game(gameRoot),L=require('../core/text-paths-launch.cjs');game(path.join(base,'pack'));fs.renameSync(path.join(base,'pack','runtime'),path.join(root,'runtime'));
 const icacls=(...a)=>{const r=spawnSync('icacls',a,{encoding:'utf8',windowsHide:true});assert.equal(r.status,0,r.stdout+r.stderr);};
 const sddl=p=>{const r=spawnSync('powershell',['-NoProfile','-NonInteractive','-Command','$env:PSModulePath=Join-Path $PSHOME "Modules";(Get-Acl -LiteralPath $env:P).Sddl'],{encoding:'utf8',windowsHide:true,env:{...process.env,P:p}});assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
 const gameFiles=[exe,path.join(dir,'UnityPlayer.dll'),path.join(dir,'Game_Data'),path.join(dir,'Game_Data','mainData')];
 const traces=[],start=async()=>{const p=await L.prepare({root,exe,profile:{engine:'unity'},trace:(k,v)=>traces.push(v)});await p?.session.stop();return p;};
 const unlink=at=>{for(const n of fs.readdirSync(at)){const p=path.join(at,n),t=fs.lstatSync(p);if(t.isSymbolicLink())fs.rmdirSync(p);else if(t.nlink>1)fs.unlinkSync(p);}};
 const last=()=>traces.filter(v=>v.error).at(-1);
 try{
  icacls(root,'/grant','*S-1-5-32-545:(OI)(CI)M');
  const open=await start();assert.equal(path.dirname(open.cwd),path.join(root,'data','unity-shadow'),'an installation users can change');
  fs.writeFileSync(path.join(open.cwd,'save.dat'),'slot 1');
  /* links into the game are taken down first: locking the folder above them would reach the game */
  unlink(open.cwd);
  /* locked by the script of the settings switch itself; this account has a permission of its own on the folder, as on CI's runners.
     The scheduled task cmdlets are replaced: the task of this PC is never touched */
  const sid=/S-1-\d+(-\d+)+/.exec(spawnSync(path.join(process.env.SystemRoot,'System32','whoami.exe'),['/user','/fo','csv','/nh'],{encoding:'utf8',windowsHide:true}).stdout)[0];
  icacls(root,'/grant','*'+sid+':(OI)(CI)F');
  const noTasks=['Get-ScheduledTask','Unregister-ScheduledTask','Register-ScheduledTask','New-ScheduledTaskAction','New-ScheduledTaskPrincipal','New-ScheduledTaskSettingsSet'].map(name=>`function ${name}{}\n`).join('');
  const lock=spawnSync('powershell',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(noTasks+E.enableScript({sid}),'utf16le').toString('base64')],{cwd:root,encoding:'utf8',windowsHide:true});assert.equal(lock.status,0,lock.stderr);
  assert.equal(await E.installationLock(root),'locked');
  const before=gameFiles.map(sddl),safe=await start();
  assert.ok(safe,JSON.stringify(last()));assert.equal(path.dirname(safe.cwd),path.join(root,'cache','unity-shadow'));
  assert.equal(fs.readFileSync(path.join(safe.cwd,'save.dat'),'utf8'),'slot 1');
  for(const n of ['winhttp.dll','doorstop_config.ini','BepInEx','BepInEx/plugins/MeguLit/MeguLitUnityText.dll'])assert.match(sddl(path.join(safe.cwd,n)),/^O:BA/,n);
  assert.deepEqual(gameFiles.map(sddl),before,'the game keeps its permissions');
  fs.writeFileSync(path.join(safe.cwd,'save.dat'),'slot 2');fs.writeFileSync(path.join(safe.cwd,'BepInEx','LogOutput.log'),'log');
  /* the plugin made writable again is locked again */
  const plugin=path.join(safe.cwd,'BepInEx','plugins','MeguLit','MeguLitUnityText.dll');icacls(plugin,'/grant','*S-1-5-32-545:M');
  const relocked=await start();assert.ok(relocked,JSON.stringify(last()));assert.doesNotMatch(sddl(plugin),/0x1301bf;;;BU/);
  assert.equal(fs.readFileSync(path.join(relocked.cwd,'save.dat'),'utf8'),'slot 2');
  /* a folder above it others can change: they could put another shadow there */
  unlink(relocked.cwd);icacls(path.join(root,'cache'),'/grant','*S-1-5-32-545:M');
  assert.equal(await start(),null);assert.deepEqual([last().error,last().code],['UNITY_SHADOW_UNSAFE',5]);
  assert.deepEqual(gameFiles.map(sddl),before);
 }finally{unjunction(root);fs.rmSync(base,{recursive:true,force:true});}
});

test('elevated MeguLit: the shadow is built in the locked installation and locked before the start',async()=>{
 const root=tmp(),{exe}=game(root),el=elevation(true,{ok:true,code:0});let prepared;
 try{
  prepared=await require('../core/text-paths-launch.cjs').prepare({root,exe,profile:{engine:'unity'},elevation:el});
  assert.equal(prepared?.path,'unity','the plugin starts once its files are locked');
  assert.equal(path.dirname(prepared.cwd),path.join(root,'cache','unity-shadow'),'not under data/, which the desktop user can write and rename');
  assert.deepEqual(el.calls,[[root,prepared.cwd]],'locked and checked for this start, also when the shadow was there before');
  assert.ok(fs.existsSync(path.join(prepared.cwd,'BepInEx','plugins','MeguLit','MeguLitUnityText.dll')));
  assert.equal(U.existingLegacyShadow(exe,path.join(root,'cache','unity-shadow')),prepared.exe,'a second click finds the running copy there');
 }finally{await prepared?.session.stop();unjunction(root);fs.rmSync(root,{recursive:true,force:true});}
});

test('elevated MeguLit whose shadow cannot be locked: no plugin, and the page is told why',async()=>{
 const root=tmp(),{exe}=game(root),el=elevation(true,{ok:false,code:5}),traces=[];
 try{
  const prepared=await require('../core/text-paths-launch.cjs').prepare({root,exe,profile:{engine:'unity'},elevation:el,trace:(k,v)=>traces.push([k,v])});
  await prepared?.session.stop();
  assert.equal(prepared,null,'never started with weak permissions');
  assert.ok(traces.some(([k,v])=>k==='text-paths-unity-skipped'&&v.error==='UNITY_SHADOW_UNSAFE'&&v.code===5));
  const {launchReason}=await import('../web/launch-feedback.js');
  for(const code of ['UNITY_SHADOW_UNSAFE','UNITY_SHADOW_MOVE_FAILED']){const words=['zh','en','ja'].map(l=>launchReason(code,l));
   assert.ok(words.every(Boolean)&&new Set(words).size===3,code+' in Chinese, English and Japanese');}
 }finally{unjunction(root);fs.rmSync(root,{recursive:true,force:true});}
});

test('the lock covers everything MeguLit adds to a shadow, and only that',()=>{
 const base=tmp(),{dir,exe,pack}=game(base),gameEntries=new Set(fs.readdirSync(dir).map(n=>n.toLowerCase()));
 try{
  for(const options of [{loader:'doorstop',legacy:true,steamAppId:'42'},{loader:'hook',legacy:true,steamAppId:'42'}]){
   const sh=U.makeShadow({exe,shadowRoot:path.join(base,'shadow-'+options.loader),pack,port:1,...options});
   const added=fs.readdirSync(sh.shadow).filter(n=>!gameEntries.has(n.toLowerCase()));
   assert.ok(added.length>1);
   for(const n of added)assert.ok(E.SHADOW_OURS.map(x=>x.toLowerCase()).includes(n.toLowerCase()),options.loader+': '+n+' is locked');
  }
  const script=E.shadowLockScript();
  /* the shadow folder and the folders above it only get an owner: an inheritance change there would reach the game's own files */
  for(const line of script.split('\n').filter(l=>/\$icacls \$(shadow|dir) /.test(l)))assert.match(line,/\/setowner '\*S-1-5-32-544' \/C \/Q/,line);
  assert.doesNotMatch(script,/\$icacls \$(shadow|dir|root)\b[^\n]*\/(T|reset|inheritance|grant)/);
  assert.match(script,/MEGULIT_UNITY_SHADOW/,'the path comes in through the environment');
  assert.doesNotMatch(script,/[A-Z]:\\\\|unity-shadow/,'no path in the text of the script');
 }finally{for(const l of ['doorstop','hook'])unjunction(base);fs.rmSync(base,{recursive:true,force:true});}
});

test('lockShadow runs the script here with the shadow in its environment; only exit 0 lets the plugin start',async()=>{
 for(const [code,ok] of [[0,true],[4,false],[5,false]]){
  const seen=[];
  const r=await E.lockShadow('C:\\Program Files\\MeguLit','C:\\Program Files\\MeguLit\\cache\\unity-shadow\\Game.exe-512',async(file,args,options)=>{seen.push({file,args,options});return {code,stdout:'',stderr:''};});
  assert.deepEqual(r,{ok,code});
  assert.equal(seen.length,1);assert.match(seen[0].file,/powershell\.exe$/i);
  assert.equal(seen[0].options.cwd,'C:\\Program Files\\MeguLit');
  assert.equal(seen[0].options.env.MEGULIT_UNITY_SHADOW,'C:\\Program Files\\MeguLit\\cache\\unity-shadow\\Game.exe-512');
  /* after going to the installation (elevation-game-links.test.cjs) */
  const script=Buffer.from(seen[0].args[seen[0].args.indexOf('-EncodedCommand')+1],'base64').toString('utf16le');assert.equal(script.slice(script.indexOf('\n')+1),E.shadowLockScript());
 }
});

/* The script itself under PowerShell, with icacls and Get-Acl answered by stubs (MEGULIT_PWSH or pwsh on PATH; Linux links) */
const pwsh=process.env.MEGULIT_PWSH||(spawnSync('pwsh',['-NoProfile','-Command','1'],{encoding:'utf8',windowsHide:true}).status===0?'pwsh':'');
test('the lock script: owners only above, our files locked, links and weak permissions stop it',{skip:!pwsh||process.platform==='win32'?'PowerShell 7 on Linux not found':false},()=>{
 const base=tmp(),root=path.join(base,'root'),shadow=path.join(root,'cache','unity-shadow','Game.exe-1'),gameDir=path.join(base,'game');
 fs.mkdirSync(path.join(shadow,'BepInEx','plugins','MeguLit'),{recursive:true});fs.mkdirSync(path.join(gameDir,'Game_Data'),{recursive:true});
 fs.writeFileSync(path.join(gameDir,'Game.exe'),'x');fs.linkSync(path.join(gameDir,'Game.exe'),path.join(shadow,'Game.exe'));
 fs.symlinkSync(path.join(gameDir,'Game_Data'),path.join(shadow,'Game_Data'));
 for(const f of ['winhttp.dll','doorstop_config.ini','megulit-shadow.json'])fs.writeFileSync(path.join(shadow,f),'o');
 fs.writeFileSync(path.join(shadow,'BepInEx','plugins','MeguLit','MeguLitUnityText.dll'),'p');
 const stub=`
$aclMap=Get-Content -Raw $env:TEST_ACL | ConvertFrom-Json
function Get-Acl{param([string]$LiteralPath)
 $key=$LiteralPath.Substring($env:TEST_ROOT.Length);if(-not $key){$key='/'};$e=$aclMap.PSObject.Properties[$key];if(-not $e){$e=$aclMap.PSObject.Properties['*']}
 $v=$e.Value;$o=[pscustomobject]@{owner=$v.owner;rules=@($v.rules|ForEach-Object{[pscustomobject]@{IdentityReference=[pscustomobject]@{Value=$_.sid};AccessControlType=$_.type;FileSystemRights=[int64]$_.rights}})}
 $o|Add-Member ScriptMethod GetOwner {param($t) [pscustomobject]@{Value=$this.owner}};$o|Add-Member ScriptMethod GetAccessRules {param($a,$b,$t) $this.rules};$o}`;
 const script=E.shadowLockScript().replace("$icacls=Join-Path $env:SystemRoot 'System32/icacls.exe'","$icacls={Add-Content -LiteralPath $env:TEST_LOG -Value ($args -join ' | ');$global:LASTEXITCODE=[int]$env:TEST_ICACLS}")
  .replace("$ErrorActionPreference='Stop'","$ErrorActionPreference='Stop'"+stub);
 const file=path.join(base,'lock.ps1');fs.writeFileSync(file,script);
 const locked={owner:'S-1-5-32-544',rules:[{sid:'S-1-5-32-544',type:'Allow',rights:2032127},{sid:'S-1-5-18',type:'Allow',rights:2032127},{sid:'S-1-5-32-545',type:'Allow',rights:1179817}]};
 const user='S-1-5-21-1-2-3-1001';
 let n=0;
 const run=(acl,{icacls=0,target=shadow}={})=>{const log=path.join(base,'log'+(++n)),aclFile=path.join(base,'acl'+n+'.json');fs.writeFileSync(log,'');fs.writeFileSync(aclFile,JSON.stringify(acl));
  const r=spawnSync(pwsh,['-NoProfile','-NonInteractive','-File',file],{cwd:root,encoding:'utf8',windowsHide:true,env:{...process.env,TEST_ROOT:root,TEST_ACL:aclFile,TEST_LOG:log,TEST_ICACLS:String(icacls),MEGULIT_UNITY_SHADOW:target}});
  return {code:r.status,calls:fs.readFileSync(log,'utf8').split('\n').filter(Boolean).map(l=>l.replace(root,'<root>'))};};
 try{
  const good=run({'*':locked});
  assert.equal(good.code,0);
  assert.ok(good.calls.every(c=>!/Game\.exe \||Game_Data/.test(c)),'the game\'s hard link and junction are never given an ACL');
  assert.deepEqual(good.calls.filter(c=>!/\/setowner/.test(c)).map(c=>c.split(' | ')[0].replace('<root>/cache/unity-shadow/Game.exe-1/','')).sort(),['BepInEx','BepInEx/*','doorstop_config.ini','megulit-shadow.json','winhttp.dll']);
  for(const c of good.calls.filter(c=>/^<root>\/cache(\/unity-shadow(\/Game\.exe-1)?)? \|/.test(c)))assert.equal(c.split(' | ').slice(1).join(' '),'/setowner *S-1-5-32-544 /C /Q');
  assert.equal(run({'*':locked,'/':{owner:user,rules:[{sid:user,type:'Allow',rights:2032127}]}}).code,5,'an installation the user can change');
  assert.equal(run({'*':locked,'/cache/unity-shadow/Game.exe-1/BepInEx/plugins/MeguLit/MeguLitUnityText.dll':{owner:'S-1-5-32-544',rules:[{sid:user,type:'Allow',rights:1245631}]}}).code,5,'a plugin the user can still write');
  assert.equal(run({'*':locked},{icacls:5}).code,4,'icacls failed');
  assert.equal(run({'*':locked},{target:path.join(base,'elsewhere')}).code,4,'a shadow outside the installation');
  fs.symlinkSync(base,path.join(shadow,'BepInEx','plugins','MeguLit','link'));
  const linked=run({'*':locked});assert.equal(linked.code,4);assert.deepEqual(linked.calls,[],'a link among our files stops it before any change');
 }finally{fs.rmSync(base,{recursive:true,force:true});}
});
