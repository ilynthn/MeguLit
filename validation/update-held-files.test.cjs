// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFile,spawn,execFileSync}=require('node:child_process');
const execute=require('node:util').promisify(execFile);
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const update=require('../services/update.cjs');
const {capture}=require('./helpers/update-launch-command.cjs');

async function fixture(t,language='zh'){
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-updater-'));
 const root=path.join(work,'installed side’s copy'),cache=path.join(root,'cache','update');
 fs.mkdirSync(cache,{recursive:true});
 fs.mkdirSync(path.join(root,'data'));
 fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language}));
 const src=path.join(work,'MeguLit');
 fs.mkdirSync(src);
 for(const [dir,version] of [[root,'old'],[src,'new release']]){
  fs.writeFileSync(path.join(dir,'MeguLit.exe'),version);
  fs.writeFileSync(path.join(dir,'helper.dll'),version);
 }
 const name='MeguLit-v9.0.0-win-x64.zip',zip=path.join(cache,name);
 const env={...process.env,fixtureSource:src,fixtureZip:zip};
 execFileSync('powershell.exe',['-NoProfile','-Command','Compress-Archive -LiteralPath $env:fixtureSource -DestinationPath $env:fixtureZip'],{env,windowsHide:true});
 const bytes=fs.readFileSync(zip),digest=require('node:crypto').createHash('sha256').update(bytes).digest('hex');
 const release={tag_name:'v9.0.0',assets:[{name,size:bytes.length,digest:'sha256:'+digest,browser_download_url:'https://github.com/ilynthn/MeguLit/releases/download/v9.0.0/'+name}]};
 update.reset();
 await update.start(root,'1.4.19',async()=>({ok:true,json:async()=>release}));
 const invocation=await capture(update,root);
 const wrapper=path.join(work,'exercise.ps1');
 fs.writeFileSync(wrapper,`param($Command,$ArgumentData,[switch]$HoldFile,[switch]$FailRollback)
$ErrorActionPreference='Stop'
$Root=([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($ArgumentData)) | ConvertFrom-Json).root
# Record which executable would reopen without starting any GUI on the user's desktop.
function Start-Process {param($FilePath,$WorkingDirectory,[switch]$PassThru)
 if($FilePath -like 'https://*'){[IO.File]::WriteAllText((Join-Path $Root 'download.txt'),$FilePath);return}
 if($WorkingDirectory -ne $Root -or $FilePath -ne (Join-Path $Root 'MeguLit.exe') -or $args){throw 'unexpected restart command'}
 Add-Content -LiteralPath (Join-Path $Root 'starts.txt') -Value ([IO.File]::ReadAllText($FilePath))
 if($FailRollback -and $PassThru){
  $script:handle=[IO.File]::Open($FilePath,'Open','Read','Read')
  return [pscustomobject]@{HasExited=$true;ExitCode=1}
 }
 [pscustomobject]@{HasExited=$false}
}
function Start-Sleep {param($Seconds,$Milliseconds)
 if($Seconds -ne 20){Microsoft.PowerShell.Utility\\Start-Sleep -Milliseconds $(if($Milliseconds){$Milliseconds}else{1000*$Seconds})}
}
function Join-Path {
 param($Path,$ChildPath,[switch]$Resolve)
 if($Path -eq $env:SystemRoot -and $ChildPath.EndsWith('ie4uinit.exe')){return 'ie4uinit.exe'}
 if($Path -eq [Environment]::GetFolderPath('ProgramFiles') -and $ChildPath.StartsWith('MeguLit-update-')){
  return [IO.Path]::Combine($Root,'cache','update',$ChildPath)
 }
 Microsoft.PowerShell.Management\\Join-Path @PSBoundParameters
}
function New-Object {
 param($ComObject)
 if($ComObject -ne 'WScript.Shell'){throw 'unexpected COM object'}
 $shell=[pscustomobject]@{}
 $shell | Add-Member ScriptMethod Popup {param($message) [IO.File]::WriteAllText((Join-Path $Root 'dialog.txt'),$message);return 6}
 return $shell
}
function ie4uinit.exe {}
if($HoldFile){$handle=[IO.File]::Open((Join-Path $Root 'helper.dll'),'Open','Read','Read')}
try {& ([scriptblock]::Create([Text.Encoding]::Unicode.GetString([Convert]::FromBase64String($Command)))) $ArgumentData}
finally {if($handle){$handle.Dispose()}}
`);
 fs.writeFileSync(path.join(root,'data','update-installed.json'),JSON.stringify({version:'1.4.19',digest:'old digest'}));
 const run=(mark,...args)=>{
  const arg=Buffer.from(JSON.stringify({...invocation.data,mark}),'utf8').toString('base64');
  return execute('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',wrapper,invocation.encoded,arg,...args],{windowsHide:true,timeout:95000});
 };
 const log=()=>fs.readFileSync(path.join(root,'logs','update.log'),'utf8');
 t.after(()=>{update.reset();fs.rmSync(work,{recursive:true,force:true,maxRetries:5,retryDelay:100})});
 return {root,cache,run,log,release,invocation,zip};
}

function starts(root){
 const file=path.join(root,'starts.txt');
 return fs.existsSync(file)?fs.readFileSync(file,'utf8').trim():'';
}

async function startupNotices(root){
 const {showUpdateFailure}=await import('../web/update-notice.js');
 const shown=[];
 await showUpdateFailure(action=>{
  assert.equal(action,'update_take_failure');
  return update.takeFailure(root);
 },message=>shown.push(message));
 return shown;
}

test('a failed rollback offers the full installer without starting the damaged copy',{skip:process.platform!=='win32',timeout:110000},async t=>{
 const {root,run,log}=await fixture(t,'ja');
 await run('mark','-FailRollback').catch(()=>{});
 assert.match(log(),/rollback copy failed/);
 assert.equal(starts(root),'new release','only the new-version health check ran');
 const dialog=path.join(root,'dialog.txt');
 assert.ok(fs.existsSync(dialog),'the updater displayed recovery instructions');
 assert.match(fs.readFileSync(dialog,'utf8'),/復元.*インストーラー.*ダウンロード/s);
 assert.equal(fs.readFileSync(path.join(root,'download.txt'),'utf8'),'https://github.com/ilynthn/MeguLit/releases/latest');
});

test('Anki and runtime processes can stay open during a full update',{skip:process.platform!=='win32',timeout:110000},async t=>{
 const {root,run}=await fixture(t);
 const children=[];
 try{
  for(const name of ['Anki','runtime']){
   const dir=path.join(root,name),helper=path.join(dir,'child.exe');
   fs.mkdirSync(dir,{recursive:true});
   fs.copyFileSync(path.join(process.env.SystemRoot,'System32','ping.exe'),helper);
   children.push(spawn(helper,['-t','127.0.0.1'],{windowsHide:true,stdio:'ignore'}));
  }
  await run('mark');
  assert.equal(starts(root),'new release');
 }finally{await Promise.all(children.map(child=>new Promise(resolve=>{child.once('exit',resolve);child.kill();})));}
});

test('two updater scripts wait for the installed helper and replace the app once',{skip:process.platform!=='win32',timeout:110000},async t=>{
 const {cache,root,run,log,release}=await fixture(t);
 const helper=path.join(root,'child.exe');
 fs.copyFileSync(path.join(process.env.SystemRoot,'System32','ping.exe'),helper);
 const child=spawn(helper,['-t','127.0.0.1'],{windowsHide:true,stdio:'ignore'});
 const first=run('first');
 let second;
 try{
  for(let i=0;i<150&&!fs.existsSync(path.join(cache,'first'));i++)await delay(100);
  assert.ok(fs.existsSync(path.join(cache,'first')));
  second=run('second');
  await delay(2300);
  assert.equal(fs.existsSync(path.join(cache,'second')),false,'second application script acquired the installation');
  assert.equal(fs.existsSync(path.join(root,'migration','update-rollback')),false,'copy began with the installed helper running');
 }finally{child.kill();await Promise.allSettled([first,second]);}
 await first;
 assert.match(log(),/already running/i);
 assert.equal(fs.readFileSync(path.join(root,'starts.txt'),'utf8').trim(),'new release');
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'data','update-installed.json'),'utf8')),{version:'9.0.0',digest:release.assets[0].digest.slice(7)});
});

test('a locked program file rolls back and reports the failed full update at startup',{skip:process.platform!=='win32',timeout:110000},async t=>{
 const {root,run,log}=await fixture(t);
 await run('mark','-HoldFile').catch(()=>{});
 assert.equal(fs.readFileSync(path.join(root,'MeguLit.exe'),'utf8'),'old');
 assert.equal(fs.readFileSync(path.join(root,'helper.dll'),'utf8'),'old');
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'data','update-installed.json'),'utf8')),{version:'1.4.19',digest:'old digest'});
 assert.equal(starts(root),'old');
 assert.match(log(),/robocopy failed/);
 assert.match((await startupNotices(root))[0],/更新失败.*替换.*关闭.*重试/);
 assert.deepEqual(await startupNotices(root),[]);
});

test('a failed notice write cannot skip rollback after a partial copy',{skip:process.platform!=='win32',timeout:110000},async t=>{
 const {root,run,log}=await fixture(t);
 const notice=path.join(root,'data','update-apply-failed');
 fs.mkdirSync(notice);
 await run('mark','-HoldFile').catch(()=>{});
 assert.match(log(),/robocopy failed/);
 assert.equal(fs.readFileSync(path.join(root,'MeguLit.exe'),'utf8'),'old');
 assert.equal(fs.readFileSync(path.join(root,'helper.dll'),'utf8'),'old');
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'data','update-installed.json'),'utf8')),{version:'1.4.19',digest:'old digest'});
 assert.equal(starts(root),'old');
 assert.match(log(),/rolled back/);
});

test('a release tag with a curly quote cannot change the inline PowerShell source',{skip:process.platform!=='win32'},async t=>{
 const {root,release,invocation}=await fixture(t);
 update.reset();
 const response={...release,tag_name:'v9.0.0’ preview'};
 const result=await update.start(root,'1.4.19',async()=>({ok:true,json:async()=>response})).catch(error=>error.message);
 const after=await capture(update,root);
 const errors=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
  '$tokens=$null;$errors=$null;[void][System.Management.Automation.Language.Parser]::ParseInput($env:fixtureUpdateScript,[ref]$tokens,[ref]$errors);@($errors).Count'],
  {env:{...process.env,fixtureUpdateScript:after.source},windowsHide:true,encoding:'utf8'});
 assert.equal(errors.trim(),'0','the inline script still parses');
 assert.equal(result,'UPDATE_VERSION_REJECTED');
 assert.equal(after.encoded,invocation.encoded);
});

test('a changed cached full package never reaches the installed files',{skip:process.platform!=='win32',timeout:110000},async t=>{
 const {root,run,log,zip}=await fixture(t,'en');
 fs.appendFileSync(zip,'changed after the download was checked');
 await run('mark');
 assert.match(log(),/update archive digest mismatch/);
 assert.equal(fs.readFileSync(path.join(root,'MeguLit.exe'),'utf8'),'old');
 assert.equal(fs.readFileSync(path.join(root,'helper.dll'),'utf8'),'old');
 assert.equal(starts(root),'old');
 assert.match((await startupNotices(root))[0],/Update failed.*verification.*download/i);
 assert.equal(fs.readdirSync(path.dirname(zip)).some(name=>name.startsWith('stage-')),false);
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'data','update-installed.json'),'utf8')),{version:'1.4.19',digest:'old digest'});
});

test('Windows PowerShell reads the encoded install arguments before checking the ZIP',{skip:process.platform!=='win32'},async t=>{
 const {root,log,invocation,zip}=await fixture(t);
 fs.unlinkSync(zip);
 // Exercise Windows' argument decoding without letting the recovery path launch a real process.
 const encoded=Buffer.from('function Start-Process {}\n'+invocation.source,'utf16le').toString('base64');
 await execute('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',encoded,
  '-EncodedArguments',invocation.encodedArguments],{windowsHide:true,timeout:20000});
 assert.ok(fs.existsSync(invocation.mark));
 assert.ok(log().includes('start '+zip));
 assert.equal(fs.readFileSync(path.join(root,'MeguLit.exe'),'utf8'),'old');
});
