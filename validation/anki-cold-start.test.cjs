// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {AnkiProcess} = require('../core/anki-process.cjs');

for (const entry of ['auto', 'start', 'repair', 'reconnect']) {
 test(entry + ' hides the profile window even with legacy hidden=false', async () => {
  let spawned = false, visible = false, time = 0;
  const modes = [];
  const runner = new AnkiProcess({
   config: () => ({ankiAutoStart:true, ankiHidden:false}),
   running: () => spawned,
   portOwners: async () => [],
   watcher: () => ({kill(){}}),
   now: () => time,
   wait: async ms => {time += ms;},
   spawner: (_file, _args, options) => {
    assert.equal(options.windowsHide, true);
    spawned = true;
    return {unref(){}};
   },
   windowControl: async mode => {modes.push(mode); visible = mode !== 'hideall'; return 1;},
   anki: {call: async () => {
    if (!spawned) throw Error('offline');
    if (!modes.length) visible = true; // Qt creates its profile window after the launcher returns
    return 6;
   }}
  });
  runner.find = () => 'anki.exe';
  await runner[entry]({installed:() => true});
  await runner.starting;
  assert.ok(spawned);
  assert.ok(modes.includes('hideall'));
  assert.equal(visible, false);
  assert.ok(!modes.includes('mini') && !modes.includes('show'));
 });
}
// Exercise the real watcher with a late, nonactivating offscreen HWND.
test('a late native window in the launched process tree becomes hidden', {skip:process.platform !== 'win32', timeout:30000}, async t => {
 const {spawn} = require('node:child_process');
 const {once} = require('node:events');
 const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
 const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-window-test-'));
 // The native helper records hidden HWNDs under TEMP. Keep its restore list isolated.
 const temp = process.env.TEMP, tmp = process.env.TMP;
 process.env.TEMP = scratch;
 process.env.TMP = scratch;
 t.after(() => {
  for (const [name, value] of [['TEMP',temp],['TMP',tmp]]) {
   if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
 });
 const script = path.join(scratch, 'window.ps1');
 fs.writeFileSync(script, `
$ErrorActionPreference='Stop'
Add-Type -ReferencedAssemblies System.Windows.Forms @"
using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;
public sealed class ProbeWindow : NativeWindow {
 [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int w,int height,uint flags);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] static extern void PostQuitMessage(int code);
 bool shown, hidden;
 protected override void WndProc(ref Message m) {
  base.WndProc(ref m);
  if(m.Msg!=0x47)return; // WM_WINDOWPOSCHANGED
  if(IsWindowVisible(m.HWnd))shown=true;
  else if(shown && !hidden){hidden=true;PostQuitMessage(0);}
 }
 public bool Observe() {
  CreateHandle(new CreateParams { ClassName="STATIC", Caption="Profile loaded", Style=unchecked((int)0x80000000),
    ExStyle=0x08000080, X=-32000, Y=-32000, Width=1, Height=1 });
  try {
   if(!SetWindowPos(Handle,IntPtr.Zero,0,0,0,0,0x57) || !shown)return false;
   Application.Run(); // Dispatch the cross-thread hide and exit on the native visibility change.
   return hidden && !IsWindowVisible(Handle);
  } finally { DestroyHandle(); }
 }
}
"@
if(!(New-Object ProbeWindow).Observe()){exit 4}
# This second HWND only exists after the real watcher already found the first one.
if(!(New-Object ProbeWindow).Observe()){exit 4}
`);
 const runner = new AnkiProcess({});
 const born = Date.now()-1;
 // Disconnecting the intermediate launcher also closes its own fixture child if
 // the test's outer hang guard fires while the window is still waiting.
 const child = spawn(process.execPath, ['-e', `
  const c=require('node:child_process').spawn('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',process.argv[1]],{windowsHide:true,stdio:'inherit'});
  process.on('disconnect',()=>c.kill());
  c.on('exit',code=>process.exit(code??1));
  c.on('error',()=>process.exit(1));
 `, script], {windowsHide:true,stdio:['ignore','ignore','pipe','ipc']});
 let errors='';child.stderr.setEncoding('utf8').on('data',s=>{errors+=s;});
 const exited = once(child, 'close');
 const disconnect=()=>{if(child.connected)child.disconnect();};
 t.signal.addEventListener('abort',disconnect,{once:true});
 runner.watchOwned(child.pid,born);
 const watcherExited=new Promise(resolve=>runner.watcher.once('close',resolve));
 t.after(async () => {
  t.signal.removeEventListener('abort',disconnect);
  runner.stopWatch();disconnect();
  try{await Promise.all([exited,watcherExited]);}finally{fs.rmSync(scratch,{recursive:true,force:true});}
 });
 assert.equal((await exited)[0], 0, 'real HWND became hidden: '+errors);
});

test('both reader launch handlers use the service launcher', () => {
 const fs = require('node:fs'), path = require('node:path');
 for (const [file, start, source] of [
  ['services/reader.cjs', "action==='ankiLaunch'", 'reader'],
  ['preserved/app/launch.cjs', "case 'ankiLaunch':", 'legacy-reader']
 ]) {
  const code = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const handler = code.slice(code.indexOf(start), code.indexOf(start) + 420);
  assert.ok(handler.includes(".start({source:'" + source + "'})"));
  assert.doesNotMatch(handler, /spawn\(/);
 }
});

test('repair leaves a user-launched offline Anki and its windows alone', async () => {
 const runner = new AnkiProcess({config:()=>({}), running:()=>true, portOwners:async()=>[],
  anki:{call:async()=>{throw Error('offline');}}, windowControl:async()=>assert.fail('modified user window')});
 await assert.rejects(runner.repair(), /ANKI_CLOSE_REQUIRED/);
});
