// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-01, cloud run of an Artemis game: a layout calibration ended, its capture helper was leaving just then, Windows answered Process.Kill with
   "Access is denied", and the exception on a pool thread took the window bridge down (exit 0xE0434352). The game drew its own text for the rest of
   the session. Here the real class from native/GameCapture.cs ends a helper that may not be ended. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), cp = require('node:child_process');
const CSC = path.join(process.env.SystemRoot || 'C:/Windows', 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
const PROGRAM = String.raw`
static class Program {
 [DllImport("advapi32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool ConvertStringSecurityDescriptorToSecurityDescriptorW(string text,int revision,out IntPtr descriptor,IntPtr size);
 [DllImport("advapi32.dll",SetLastError=true)] static extern bool SetKernelObjectSecurity(IntPtr handle,int what,IntPtr descriptor);
 static int Main(string[] args){
  bool locked=args[0]=="locked";
  try{Process.LeaveDebugMode();}catch(System.ComponentModel.Win32Exception){} // an administrator who may debug anything may end anything, whatever its own list says (the CI machines)
  var own=Process.Start(new ProcessStartInfo("ping.exe","-n 30 127.0.0.1"){UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true});
  try{
   var handle=own.Handle;
   if(locked){ // may be waited for and looked at, not ended
    IntPtr descriptor;if(!ConvertStringSecurityDescriptorToSecurityDescriptorW("D:(A;;0x101400;;;WD)",1,out descriptor,IntPtr.Zero)||!SetKernelObjectSecurity(handle,4,descriptor))return 3;
   }
   var child=Process.GetProcessById(own.Id);
   if(locked)try{child.Kill();return 4;}catch(System.ComponentModel.Win32Exception){}
   var frames=new WgcFrames("");
   typeof(WgcFrames).GetField("process",BindingFlags.NonPublic|BindingFlags.Instance).SetValue(frames,child);
   Exception thrown=null;var pool=new ManualResetEvent(false);
   ThreadPool.QueueUserWorkItem(delegate{try{frames.Dispose();}catch(Exception e){thrown=e;}pool.Set();});
   pool.WaitOne();
   Console.WriteLine(thrown==null?"ended":thrown.GetType().Name);
   if(!locked)Console.WriteLine(own.WaitForExit(2000)?"helper gone":"helper left");
   return 0;
  }finally{try{own.Kill();}catch{}}
 }
}`;
test('ending the capture helper never ends the window bridge', { skip: process.platform !== 'win32' || !fs.existsSync(CSC) }, async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-wgc-exit-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const source = fs.readFileSync(path.join(__dirname, '../native/GameCapture.cs'), 'utf8').replace(/\r\n/g, '\n');
  const frames = source.match(/^internal sealed class WgcFrames[\s\S]*?^}/m)[0], file = path.join(dir, 'race.cs'), exe = path.join(dir, 'race.exe');
  fs.writeFileSync(file, ['System', 'System.Diagnostics', 'System.Drawing', 'System.Drawing.Imaging', 'System.IO', 'System.Reflection', 'System.Runtime.InteropServices', 'System.Threading'].map(n => `using ${n};`).join('\n') + '\n' + frames + PROGRAM);
  const built = cp.spawnSync(CSC, ['/nologo', '/platform:x64', '/out:' + exe, '/r:System.Drawing.dll', file], { encoding: 'utf8', windowsHide: true });
  assert.equal(built.status, 0, built.stdout);
  const run = how => { const r = cp.spawnSync(exe, [how], { encoding: 'utf8', windowsHide: true, timeout: 20000 }); assert.equal(r.status, 0, r.stdout + r.stderr); return r.stdout.trim().split(/\r?\n/); };
  await t.test('a helper Windows will not let it end', () => assert.deepEqual(run('locked'), ['ended']));
  await t.test('a helper that stays is still ended', () => assert.deepEqual(run('free'), ['ended', 'helper gone']));
});
