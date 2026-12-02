// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFile,spawn,execFileSync}=require('node:child_process');
const execute=require('node:util').promisify(execFile);
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const update=require('../services/update.cjs');

async function fixture(t){
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-updater-'));
 const root=path.join(work,'installed'),cache=path.join(root,'cache','update');
 fs.mkdirSync(cache,{recursive:true});
 fs.mkdirSync(path.join(root,'data'));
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
 const {ps1,version,sha256}=await update.start(root,'1.4.19',async()=>({ok:true,json:async()=>release}));
 const receipt=Buffer.from(JSON.stringify({version,digest:sha256}),'utf8').toString('base64');
 const wrapper=path.join(work,'exercise.ps1');
 fs.writeFileSync(wrapper,`param($Script,$Root,$Zip,$Mark,$Receipt,[switch]$HoldFile)
$ErrorActionPreference='Stop'
# Record which executable would reopen without starting any GUI on the user's desktop.
function Start-Process {param($FilePath,$WorkingDirectory,[switch]$PassThru)
 Add-Content -LiteralPath (Join-Path $Root 'starts.txt') -Value ([IO.File]::ReadAllText($FilePath))
 [pscustomobject]@{HasExited=$false}
}
function Start-Sleep {param($Seconds,$Milliseconds)
 if($Seconds -ne 20){Microsoft.PowerShell.Utility\\Start-Sleep -Milliseconds $(if($Milliseconds){$Milliseconds}else{1000*$Seconds})}
}
function Join-Path {
 param($Path,$ChildPath,[switch]$Resolve)
 if($Path -eq $env:SystemRoot -and $ChildPath.EndsWith('ie4uinit.exe')){return 'ie4uinit.exe'}
 Microsoft.PowerShell.Management\\Join-Path @PSBoundParameters
}
function ie4uinit.exe {}
if($HoldFile){$handle=[IO.File]::Open((Join-Path $Root 'helper.dll'),'Open','Read','Read')}
try {& $Script -Root $Root -Zip $Zip -Mark $Mark -Receipt $Receipt} finally {if($handle){$handle.Dispose()}}
`);
 fs.writeFileSync(path.join(root,'data','update-installed.json'),JSON.stringify({version:'1.4.19',digest:'old digest'}));
 const run=(mark,...args)=>execute('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',wrapper,ps1,root,zip,path.join(work,mark),receipt,...args],{windowsHide:true,timeout:95000});
 const log=()=>fs.readFileSync(path.join(root,'logs','update.log'),'utf8');
 t.after(()=>{update.reset();fs.rmSync(work,{recursive:true,force:true,maxRetries:5,retryDelay:100})});
 return {work,root,run,log,release,ps1};
}

test('two updater scripts wait for the installed helper and replace the app once',{skip:process.platform!=='win32',timeout:110000},async t=>{
 const {work,root,run,log,release}=await fixture(t);
 const helper=path.join(root,'child.exe');
 fs.copyFileSync(path.join(process.env.SystemRoot,'System32','ping.exe'),helper);
 const child=spawn(helper,['-t','127.0.0.1'],{windowsHide:true,stdio:'ignore'});
 const first=run('first');
 let second;
 try{
  for(let i=0;i<150&&!fs.existsSync(path.join(work,'first'));i++)await delay(100);
  assert.ok(fs.existsSync(path.join(work,'first')));
  second=run('second');
  await delay(2300);
  assert.equal(fs.existsSync(path.join(work,'second')),false,'second application script acquired the installation');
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
 assert.equal(fs.existsSync(path.join(root,'starts.txt')),false,'a copy failure must not start the mixed installation');
 assert.match(log(),/robocopy failed/);
 assert.ok(fs.existsSync(path.join(root,'data','update-apply-failed')));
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
 assert.equal(fs.existsSync(path.join(root,'starts.txt')),false);
 assert.match(log(),/rolled back/);
});

test('a release tag with a curly quote cannot change the cached PowerShell script',{skip:process.platform!=='win32'},async t=>{
 const {root,release,ps1}=await fixture(t);
 const initial=fs.readFileSync(ps1,'utf8');
 update.reset();
 const response={...release,tag_name:'v9.0.0’ preview'};
 const result=await update.start(root,'1.4.19',async()=>({ok:true,json:async()=>response})).catch(error=>error.message);
 const errors=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
  '$tokens=$null;$errors=$null;[void][System.Management.Automation.Language.Parser]::ParseFile($env:fixtureUpdateScript,[ref]$tokens,[ref]$errors);@($errors).Count'],
  {env:{...process.env,fixtureUpdateScript:ps1},windowsHide:true,encoding:'utf8'});
 assert.equal(errors.trim(),'0','the cached script still parses');
 assert.equal(result,'UPDATE_VERSION_REJECTED');
 assert.equal(fs.readFileSync(ps1,'utf8'),initial);
});
