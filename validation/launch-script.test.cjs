// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
process.env.MEGULIT_RELAY_BASE??='off';/* the service it starts never reaches the real relay (tools/no-live-relay.cjs) */
/* 2026-12-14 (群友: 「能不能不加 exe 的加 bat 结尾的呀」「exe 都不好使，只能用 .bat」): a game added through its launch script (.bat /
   .cmd / .lnk) keeps the game program as the record's executable (process, hook, engine, play time) and the script as what
   starts it; the script runs in its own folder without a console window, and the program MeguLit recognises is the one the
   script starts, never cmd.exe. The game here is a small test program compiled into a temporary folder: no real game and no
   MeguLit is started. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync,spawnSync}=require('node:child_process');

const WIN=process.platform==='win32';
const CSC=path.join(process.env.SystemRoot||'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
/* the stand-in game: writes its folder, whether it has a console (and whether that console is visible), its arguments and
   the variable the script set, then stays alive for DOUBLE_SLEEP ms */
const DOUBLE=`using System;using System.IO;using System.Runtime.InteropServices;
static class P{
 [DllImport("kernel32.dll")] static extern bool AttachConsole(int pid);
 [DllImport("kernel32.dll")] static extern IntPtr GetConsoleWindow();
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
 static int Main(string[] a){
  string console="none";if(AttachConsole(-1)){IntPtr h=GetConsoleWindow();console=h==IntPtr.Zero?"windowless":(IsWindowVisible(h)?"visible":"hidden");}
  File.WriteAllText(Environment.GetEnvironmentVariable("DOUBLE_OUT"),"cwd="+Environment.CurrentDirectory+"\\nconsole="+console+"\\nargs="+string.Join("|",a)+"\\nflag="+Environment.GetEnvironmentVariable("DOUBLE_FLAG")+"\\npid="+System.Diagnostics.Process.GetCurrentProcess().Id+"\\n");
  int ms;int.TryParse(Environment.GetEnvironmentVariable("DOUBLE_SLEEP"),out ms);System.Threading.Thread.Sleep(ms);return 0;}}`;

function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-launch-script-'));
 t.after(()=>{for(let i=0;i<10;i++){try{fs.rmSync(root,{recursive:true,force:true});return;}catch{Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,300);}}});
 const dir=path.join(root,'Games','Some Game 体験版');fs.mkdirSync(path.join(dir,'tools'),{recursive:true});
 const exe=path.join(dir,'double.exe');
 if(WIN&&fs.existsSync(CSC)){fs.writeFileSync(path.join(root,'Double.cs'),DOUBLE);
  const r=spawnSync(CSC,['-nologo','-target:winexe','-out:'+exe,path.join(root,'Double.cs')],{windowsHide:true,encoding:'utf8',timeout:120000});
  assert.equal(r.status,0,r.stdout+r.stderr);}
 else fs.writeFileSync(exe,Buffer.alloc(4096));
 const write=(name,lines)=>{const file=path.join(dir,name);fs.writeFileSync(file,lines.join('\r\n')+'\r\n');return file;};
 return {root,dir,exe,write,compiled:WIN&&fs.existsSync(CSC)};
}
/* shortcuts are written through IShellLinkW, the Unicode interface Explorer uses: WScript.Shell refused a target in a folder
   named 体験版 on the English-locale CI runner (「Value does not fall within the expected range」) */
const MAKE_LINK=`using System;using System.Text;using System.Runtime.InteropServices;using System.Runtime.InteropServices.ComTypes;
[ComImport,Guid("00021401-0000-0000-C000-000000000046")] class ShellLink{}
[ComImport,InterfaceType(ComInterfaceType.InterfaceIsIUnknown),Guid("000214F9-0000-0000-C000-000000000046")]
interface IShellLinkW{
 void GetPath([Out,MarshalAs(UnmanagedType.LPWStr)]StringBuilder f,int n,IntPtr fd,int fl);void GetIDList(out IntPtr p);void SetIDList(IntPtr p);
 void GetDescription([Out,MarshalAs(UnmanagedType.LPWStr)]StringBuilder s,int n);void SetDescription([MarshalAs(UnmanagedType.LPWStr)]string s);
 void GetWorkingDirectory([Out,MarshalAs(UnmanagedType.LPWStr)]StringBuilder s,int n);void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)]string s);
 void GetArguments([Out,MarshalAs(UnmanagedType.LPWStr)]StringBuilder s,int n);void SetArguments([MarshalAs(UnmanagedType.LPWStr)]string s);
 void GetHotkey(out short k);void SetHotkey(short k);void GetShowCmd(out int c);void SetShowCmd(int c);
 void GetIconLocation([Out,MarshalAs(UnmanagedType.LPWStr)]StringBuilder s,int n,out int i);void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)]string s,int i);
 void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)]string s,int r);void Resolve(IntPtr h,int f);void SetPath([MarshalAs(UnmanagedType.LPWStr)]string s);}
static class P{[STAThread]static int Main(string[] a){var l=(IShellLinkW)new ShellLink();l.SetPath(a[1]);if(a[2].Length>0)l.SetArguments(a[2]);if(a[3].Length>0)l.SetWorkingDirectory(a[3]);((IPersistFile)l).Save(a[0],true);return 0;}}`;
const shortcut=(f,file,{target,args='',cwd=''})=>{const tool=path.join(f.root,'MakeLink.exe');
 if(!fs.existsSync(tool)){fs.writeFileSync(path.join(f.root,'MakeLink.cs'),MAKE_LINK);const r=spawnSync(CSC,['-nologo','-out:'+tool,path.join(f.root,'MakeLink.cs')],{windowsHide:true,encoding:'utf8',timeout:120000});assert.equal(r.status,0,r.stdout+r.stderr);}
 execFileSync(tool,[file,target,args,cwd],{windowsHide:true});};
const readOut=async(file,timeout=20000)=>{const end=Date.now()+timeout;while(Date.now()<end){try{const text=fs.readFileSync(file,'utf8');if(/pid=\d+/.test(text))return Object.fromEntries(text.trim().split(/\r?\n/).map(l=>[l.slice(0,l.indexOf('=')),l.slice(l.indexOf('=')+1)]));}catch{}await new Promise(r=>setTimeout(r,100));}throw Error('the stand-in game never ran');};
const save=(root,request)=>{const r=spawnSync(process.execPath,['-e',"require('./services/bridge.cjs').dispatch(JSON.parse(process.argv[1])).then(v=>{process.stdout.write(JSON.stringify(v));process.exit(0)},e=>{process.stdout.write('ERR '+e.message);process.exit(1);})",
 JSON.stringify({action:'save_game',title:'Some Game',...request})],{cwd:path.resolve(__dirname,'..'),env:{...process.env,MEGULIT_ROOT:root},encoding:'utf8',windowsHide:true});return r.stdout;};
const record=root=>{const store=require('../services/store.cjs'),db=store.openStore(root);try{return db.prepare('SELECT executable,original FROM games WHERE removed_at IS NULL').all().map(g=>({executable:g.executable,launchScript:JSON.parse(g.original||'{}').library?.launchScript||''}));}finally{db.close();}};

test('添加游戏 takes a .bat: the record is the game program the script starts, the script is kept to start it; a plain .exe is unchanged',t=>{
 const f=fixture(t);
 const bat=f.write('start game.bat',['@echo off','cd /d "%~dp0"','set DOUBLE_FLAG=fromBat','start "" double.exe -windowed "full screen"']);
 assert.doesNotMatch(save(f.root,{executable:bat}),/^ERR/,'a launch script is accepted');
 assert.deepEqual(record(f.root),[{executable:f.exe,launchScript:bat}],'the record keeps double.exe (not the script, not cmd.exe) and the script');
 const other=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-launch-script-exe-'));t.after(()=>fs.rmSync(other,{recursive:true,force:true}));
 assert.doesNotMatch(save(other,{executable:f.exe}),/^ERR/);
 assert.deepEqual(record(other),[{executable:f.exe,launchScript:''}],'a game added by its .exe has no launch script');
 const note=f.write('readme.txt',['not a program']);
 assert.match(save(other,{executable:note}),/^ERR INVALID_EXECUTABLE/,'other files are still refused');
});

test('a script that cannot be read as far as the game is kept as it is until its first start finds the program',t=>{
 const f=fixture(t);
 const bat=f.write('run.cmd',['@echo off','for %%g in ("%~dp0dou*.exe") do start "" "%%~g"']);
 assert.doesNotMatch(save(f.root,{executable:bat}),/^ERR/);
 assert.deepEqual(record(f.root),[{executable:bat,launchScript:bat}]);
});

test('the script is read for the game program, its arguments, folder and variables (start, call, locale switchers, shortcuts)',t=>{
 const LS=require('../services/launch-script.cjs'),f=fixture(t);
 const main=f.write('play.bat',['@echo off','rem start the game','set "DOUBLE_FLAG=fromBat"','reg import settings.reg','timeout /t 1','start "Game" /d "%~dp0" "%~dp0double.exe" -windowed "full screen" && exit']);
 assert.deepEqual((({exe,args,cwd,env})=>({exe,args,cwd,env}))(LS.plan(main)),{exe:f.exe,args:['-windowed','full screen'],cwd:f.dir,env:{DOUBLE_FLAG:'fromBat'}});
 fs.writeFileSync(path.join(f.dir,'tools','LEProc.exe'),'');
 const locale=f.write('jp.bat',['@echo off','"%~dp0tools\\LEProc.exe" -runas 00000000-0000-0000-0000-000000000000 "%~dp0double.exe" -jp']);
 assert.deepEqual((({exe,args,via})=>({exe,args,via}))(LS.plan(locale)),{exe:f.exe,args:['-jp'],via:'LEProc.exe'},'the game behind a locale switcher, not the switcher');
 const outer=f.write('outer.cmd',['@echo off','call "%~dp0play.bat"']);
 assert.equal(LS.plan(outer).exe,f.exe,'a script that calls another script');
 assert.equal(LS.plan(path.join(f.dir,'missing.bat')),null);
 assert.equal(LS.plan(f.exe),null,'an .exe is no launch script');
 if(!f.compiled)return;
 const toExe=path.join(f.root,'Game.lnk'),work=path.join(f.dir,'tools');
 shortcut(f,toExe,{target:f.exe,args:'-windowed "full screen"',cwd:work});
 assert.deepEqual((({file,fileArgs,fileCwd,exe,args})=>({file,fileArgs,fileCwd,exe,args}))(LS.plan(toExe)),{file:f.exe,fileArgs:['-windowed','full screen'],fileCwd:work,exe:f.exe,args:['-windowed','full screen']},'a shortcut: its target, arguments and folder');
 const toBat=path.join(f.root,'Script.lnk');shortcut(f,toBat,{target:main});
 assert.deepEqual((({file,exe})=>({file,exe}))(LS.plan(toBat)),{file:main,exe:f.exe},'a shortcut to a script starts the script and reaches its game');
});

test('the script runs in its own folder with no console window, and the program recognised is the stand-in game, not cmd.exe',{skip:!WIN},async t=>{
 const f=fixture(t);if(!f.compiled)return t.skip('csc not found');
 const LS=require('../services/launch-script.cjs'),{startProcess}=require('../services/game-readiness.cjs');
 /* no MeguLit.exe here: the direct start is used, as in tests and rigs */
 const before=process.env.MEGULIT_ROOT;process.env.MEGULIT_ROOT=f.root;t.after(()=>{if(before===undefined)delete process.env.MEGULIT_ROOT;else process.env.MEGULIT_ROOT=before;});
 const out=path.join(f.root,'out-known.txt'),env={...process.env,DOUBLE_OUT:out,DOUBLE_SLEEP:'0'};
 const bat=f.write('start game.bat',['@echo off','set DOUBLE_FLAG=fromBat','start "" double.exe -windowed "full screen"']);
 const plan=LS.plan(bat);assert.equal(plan.exe,f.exe,'read from the script: the stand-in game');
 const child=await startProcess(plan.file,plan.fileArgs,plan.fileCwd,'GAME_LAUNCH_FAILED',undefined,env);
 const seen=await readOut(out);
 assert.equal(seen.cwd,f.dir,'the script ran in its own folder (relative double.exe found)');
 assert.equal(seen.console,'none','no console window: cmd.exe was started without one');
 assert.equal(seen.args,'-windowed|full screen');
 assert.equal(seen.flag,'fromBat','the variables the script sets reach the game');
 assert.notEqual(Number(seen.pid),child.pid,'the started process is cmd.exe; the game is another process');

 /* a script that cannot be read that far: the program that appears under its process tree is the game */
 const out2=path.join(f.root,'out-found.txt'),hidden=f.write('run.cmd',['@echo off','for %%g in ("%~dp0dou*.exe") do start "" "%%~g" -found']);
 const unread=LS.plan(hidden);assert.equal(unread.exe,'');
 const found=await LS.discover(unread,{start:(file,args,cwd)=>startProcess(file,args,cwd,'GAME_LAUNCH_FAILED',undefined,{...env,DOUBLE_OUT:out2,DOUBLE_SLEEP:'20000'}),timeout:60000});
 t.after(()=>{try{process.kill(found.pid);}catch{}});
 const game=await readOut(out2);
 assert.equal(path.resolve(found.exe).toLowerCase(),f.exe.toLowerCase(),'the program found is double.exe');
 assert.notEqual(path.basename(found.exe).toLowerCase(),'cmd.exe');
 assert.equal(found.pid,Number(game.pid),'the process found is the stand-in game itself');
 assert.equal(game.console,'none');assert.equal(game.args,'-found');
});
