// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 1.4.49 整包验收：MeguLit 以管理员身份运行时，它在后台开的 Anki 也是管理员的。Anki 靠命名管道保证只开一个，普通权限的程序连不上
   管理员的管道，所以用户自己点开的 Anki 找不到它，当成第一个启动，弹出「无法打开集合文件」。
   现在 MeguLit 用桌面用户的普通权限开 Anki。这里不启动真的 Anki：前几条用假的启动方式，最后一条让一个会记下自己权限的小程序走真的启动过程。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {AnkiProcess}=require('../core/anki-process.cjs'),{cleanV4}=require('../core/v4-config.cjs');
const EXE='C:\\Anki\\anki.exe';

function rig({admin=true,desktop}={}){
 const seen=[],logs=[],up=()=>seen.some(line=>/^(desktop user|administrator)/.test(line));
 const p=new AnkiProcess({config:()=>cleanV4({}),anki:{call:async()=>{if(!up())throw Error('offline');return 6;}},running:async()=>false,portOwners:async()=>[],
  windowControl:async()=>0,wait:()=>new Promise(setImmediate),log:line=>logs.push(line),elevated:async()=>admin,
  watcher:(_exe,pid)=>{seen.push('watch '+pid);return {kill(){}};},
  spawner:file=>{seen.push('administrator '+file);return {pid:11,unref(){}};},
  desktopStart:desktop||(async file=>({pid:22,async begin(){seen.push('desktop user '+file);},drop(){seen.push('drop');}}))});
 p.find=async()=>EXE;
 return {p,seen,logs};
}
for(const [name,start] of [['随 MeguLit 启动',p=>p.auto()],['重新连接',p=>p.reconnect({installed:()=>true})],['修复连接',p=>p.repair()],['刚装好 Anki',p=>p.start({source:'installer'})]])
 test('MeguLit 是管理员时，'+name+'：Anki 用桌面用户的权限运行，用户自己点开的 Anki 才找得到它',async()=>{
  const {p,seen,logs}=rig();
  await start(p);await p.starting;
  assert.deepEqual(seen,['watch 22','desktop user '+EXE],'从它运行之前就盯着窗口，而且盯的是真的 Anki');
  assert.equal(p.started,true,'仍然是 MeguLit 开的：退出时关掉，隐藏照常');assert.equal(p.hidden,true);
  assert.match(logs.join('\n'),/started Anki hidden \(.+, as the desktop user\)/);
 });
test('MeguLit 没有管理员权限时照原来的方式启动 Anki',async()=>{
 const {p,seen}=rig({admin:false});await p.start();
 assert.deepEqual(seen,['administrator '+EXE,'watch 11']);
});
test('桌面上没有可用的用户权限时退回原来的方式，并记进日志',async()=>{
 const {p,seen,logs}=rig({desktop:async()=>{throw Error('NO_SHELL');}});
 assert.deepEqual(await p.start(),{running:true,started:true});
 assert.deepEqual(seen,['administrator '+EXE,'watch 11']);
 assert.match(logs.join('\n'),/could not start Anki as the desktop user \(NO_SHELL\)/);
});
test('Anki 还没跑起来 MeguLit 就要退出：不留下一个没人管的 Anki',async()=>{
 let hand;const seen=[];
 const {p,seen:more}=rig({desktop:()=>new Promise(resolve=>{hand=resolve;})});
 const starting=p.start();for(let i=0;i<1000&&!hand;i++)await new Promise(setImmediate);
 assert.ok(hand,'用桌面用户的权限启动');
 await p.stop();
 hand({pid:22,async begin(){seen.push('begin');},drop(){seen.push('drop');}});
 await assert.rejects(starting,/ANKI_OFFLINE/);
 assert.deepEqual([...seen,...more],['drop']);
});

const WHO=`using System;using System.IO;using System.Diagnostics;using System.Security.Principal;
static class Who{static void Main(){var id=WindowsIdentity.GetCurrent();string to=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"who.txt");
 File.WriteAllText(to+".tmp",string.Join("\\n",Process.GetCurrentProcess().Id,new WindowsPrincipal(id).IsInRole(WindowsBuiltInRole.Administrator),id.User,Environment.CurrentDirectory,Environment.GetEnvironmentVariable("MEGULIT_TEST_ONLY"),Environment.GetEnvironmentVariable("APPDATA"),Environment.GetEnvironmentVariable("MEGULIT_START_FILE")));File.Move(to+".tmp",to);if(Environment.GetEnvironmentVariable("MEGULIT_TEST_STAY")=="1")System.Threading.Thread.Sleep(15000);}}`;
const elevated=()=>process.platform==='win32'&&/S-1-16-12288|S-1-16-16384/.test(execFileSync(path.join(process.env.SystemRoot,'System32','whoami.exe'),['/groups'],{encoding:'utf8',windowsHide:true}));
/* 资源管理器自己的权限：和用户双击打开的程序一样 */
/* 直接读它的令牌；只看 UAC 开没开不够，GitHub 的机器开着 UAC，资源管理器仍是管理员 */
const SHELL=`Add-Type @'
using System;using System.Runtime.InteropServices;
public static class S{[DllImport("user32.dll")]static extern IntPtr GetShellWindow();[DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr h,out int pid);[DllImport("kernel32.dll")]static extern IntPtr OpenProcess(uint a,bool i,int pid);[DllImport("advapi32.dll")]static extern bool OpenProcessToken(IntPtr p,uint a,out IntPtr t);[DllImport("advapi32.dll")]static extern bool GetTokenInformation(IntPtr t,int k,out int v,int n,out int got);
public static string Admin(){int pid,v,got;IntPtr t;GetWindowThreadProcessId(GetShellWindow(),out pid);return OpenProcessToken(OpenProcess(0x1000,false,pid),8,out t)&&GetTokenInformation(t,20,out v,4,out got)?(v!=0?"True":"False"):"unknown";}}
'@
[S]::Admin()`;
const shellIsAdmin=()=>execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',SHELL],{encoding:'utf8',windowsHide:true}).trim();
test('真的启动一次：普通权限、同一个用户、变量和工作目录都在；没有放行就一条指令也没跑',{skip:!elevated()&&'only an administrator hands a program to the desktop user',timeout:180000},async t=>{
 const {create}=require('../core/desktop-user.cjs');
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'megulit 桌面用户 '));t.after(()=>fs.rmSync(folder,{recursive:true,force:true,maxRetries:20,retryDelay:250}));
 const exe=path.join(folder,'who.exe'),answer=path.join(folder,'who.txt'),source=path.join(folder,'who.cs');fs.writeFileSync(source,WHO);
 execFileSync(path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),['/nologo','/target:winexe','/out:'+exe,source],{windowsHide:true});
 const alive=pid=>{try{process.kill(pid,0);return true;}catch(error){return error.code==='EPERM';}},until=async(ready,what)=>{for(let i=0;!ready();i++){if(i>150)assert.fail(what);await new Promise(r=>setTimeout(r,100));}};
 const env={...process.env,MEGULIT_TEST_ONLY:'来自 MeguLit'};
 let dropped;try{dropped=await create(exe,{env});}catch(error){if(error.message==='NO_SHELL')return t.skip('no shell on this desktop');throw error;}
 assert.ok(alive(dropped.pid));dropped.drop();
 await until(()=>!alive(dropped.pid),'没有放行的程序要结束');assert.equal(fs.existsSync(answer),false,'它没有运行过');
 const made=await create(exe,{env});await made.begin();
 await until(()=>fs.existsSync(answer),'放行以后运行');
 const [pid,admin,user,cwd,own,appdata,leak]=fs.readFileSync(answer,'utf8').split('\n');
 assert.equal(Number(pid),made.pid,'拿到的是它自己的 PID');
 assert.equal(admin,shellIsAdmin(),'和桌面上双击打开的程序权限一样');
 assert.match(user,/^S-1-5-21-/);assert.equal(path.resolve(cwd).toLowerCase(),folder.toLowerCase());
 assert.equal(own,'来自 MeguLit','只有 MeguLit 有的变量带过去');assert.ok(appdata);assert.equal(leak,'','启动用的变量不带过去');
});

/* MeguLit 把自己的服务放在一个关闭时结束里面所有进程的 job 里（desktop/src/broker.rs）。这里照样建一个，从里面启动，再把它关掉 */
const JOB=`Add-Type @'
using System;using System.Runtime.InteropServices;
public static class J{[DllImport("kernel32.dll")]static extern IntPtr CreateJobObject(IntPtr a,IntPtr n);[DllImport("kernel32.dll")]static extern bool SetInformationJobObject(IntPtr j,int k,byte[] i,int n);[DllImport("kernel32.dll")]static extern bool AssignProcessToJobObject(IntPtr j,IntPtr p);[DllImport("kernel32.dll")]static extern IntPtr GetCurrentProcess();
public static bool Enter(){var limits=new byte[144];BitConverter.GetBytes(0x2800).CopyTo(limits,16);var job=CreateJobObject(IntPtr.Zero,IntPtr.Zero);return SetInformationJobObject(job,9,limits,limits.Length)&&AssignProcessToJobObject(job,GetCurrentProcess());}}
'@
if(![J]::Enter()){exit 9}
& $env:MEGULIT_TEST_NODE -e $env:MEGULIT_TEST_CODE
exit $LASTEXITCODE`;
test('MeguLit 退出以后，它开的 Anki 还在：用户已经接过去的 Anki 不会被一起结束',{skip:!elevated()&&'only an administrator hands a program to the desktop user',timeout:180000},async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-outlive-'));
 /* rmSync does not try again when the folder itself is still held by the program that just ended */
 t.after(()=>fs.promises.rm(folder,{recursive:true,force:true,maxRetries:20,retryDelay:50}));
 const exe=path.join(folder,'who.exe'),source=path.join(folder,'who.cs');fs.writeFileSync(source,WHO);
 execFileSync(path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),['/nologo','/target:winexe','/out:'+exe,source],{windowsHide:true});
 const code='require(process.env.MEGULIT_TEST_MODULE).create(process.env.MEGULIT_TEST_EXE).then(async p=>{await p.begin();console.log(p.pid)},e=>console.log(e.message))';
 const out=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-Command',JOB],{windowsHide:true,encoding:'utf8',timeout:120000,
  env:{...process.env,MEGULIT_TEST_NODE:process.execPath,MEGULIT_TEST_CODE:code,MEGULIT_TEST_MODULE:path.join(__dirname,'..','core','desktop-user.cjs'),MEGULIT_TEST_EXE:exe,MEGULIT_TEST_STAY:'1'}}).trim();
 if(out==='NO_SHELL')return t.skip('no shell on this desktop');
 assert.match(out,/^\d+$/);await new Promise(resolve=>setTimeout(resolve,1000));
 const alive=()=>{try{process.kill(Number(out),0);return true;}catch(error){return error.code==='EPERM';}};
 assert.equal(alive(),true,'job 关掉以后它还在运行');process.kill(Number(out));
 for(let i=0;i<100&&alive();i++)await new Promise(resolve=>setTimeout(resolve,50));
});
