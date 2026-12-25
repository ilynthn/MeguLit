// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* QQ 2026-12-05, ピオフィオーレの晩鐘 -Ricordo-（晚钟物语, Artemis）: 「剧情中途按 alt+t 会退回游戏主页，字幕卡死在那」. The game polls the
   keyboard state and goes back to its start on T; RegisterHotKey turned Alt+T into MeguLit's menu but the T still went down in the
   key state the game reads.
   validation/helpers/HotkeyKeyState.cs is compiled with native/BridgeHotkeys.cs (MEGULIT_HOTKEYS_SOURCE: another version of it, e.g.
   main's, for a comparison), sets the keys up as GalWindowBridge starts them with the game in front, presses the menu hotkey for
   real (injected Ctrl+F24) and checks the key state a game polls. RegisterHotKey alone (main) leaks it; the keyboard hook does not.
   Injecting keys is only done where no one is at the keyboard: the CI runner (GITHUB_ACTIONS) or MEGULIT_ALLOW_KEY_INJECTION=1;
   anywhere else (a developer's desktop) the test is skipped, and an isolated desktop, which gets no keyboard input, is inconclusive. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..');
const allowed=process.env.GITHUB_ACTIONS==='true'||process.env.MEGULIT_ALLOW_KEY_INJECTION==='1';
const csc=process.platform==='win32'?path.join(process.env.SystemRoot||'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe'):'';
const skip=process.platform!=='win32'?'Windows only':!allowed?'injects real key presses: only on the CI runner or with MEGULIT_ALLOW_KEY_INJECTION=1':!fs.existsSync(csc)?'no .NET Framework compiler':false;

test('a hotkey pressed while the game is in front never reaches the key state the game polls',{skip},t=>{
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-hotkey-state-'));
 try{
  const exe=path.join(work,'HotkeyKeyState.exe'),source=process.env.MEGULIT_HOTKEYS_SOURCE||path.join(root,'native','BridgeHotkeys.cs');
  const build=spawnSync(csc,['/nologo','/r:System.Web.Extensions.dll','/out:'+exe,path.join(__dirname,'helpers','HotkeyKeyState.cs'),source],{encoding:'utf8',windowsHide:true});
  assert.equal(build.status,0,'compiled: '+String(build.stdout||build.error||'').slice(-600));
  const r=spawnSync(exe,[],{encoding:'utf8',timeout:30000,windowsHide:true});
  const out=String(r.stdout||'').trim();
  if(r.status===3){t.skip('inconclusive: '+out);return;}
  t.diagnostic(out);
  const result=JSON.parse(out.split(/\r?\n/).pop());
  assert.equal(result.leaked,false,'the hotkey key reached the key state the game polls: '+out);
  assert.equal(result.actions,1,'the menu action came once: '+out);
  assert.equal(r.status,0);
 }finally{fs.rmSync(work,{recursive:true,force:true});}
});

/* 2026-12-25, cloud runs of four engines: the first Alt+H took MeguLit's text away and the game's own line did not come back; the second
   Alt+H brought everything back. The game had got a lone Alt and sat in its menu loop, painting nothing: the mask key was left to the
   bridge's main loop, which came to the press after Alt was up. Here that loop never comes at all. */
test('Alt with a hotkey does not stop the game in its menu loop, however late the bridge gets to the press',{skip},t=>{
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-hotkey-menu-'));
 try{
  const exe=path.join(work,'HotkeyMenuLoop.exe'),source=process.env.MEGULIT_HOTKEYS_SOURCE||path.join(root,'native','BridgeHotkeys.cs');
  const build=spawnSync(csc,['/nologo','/r:System.Web.Extensions.dll','/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/out:'+exe,path.join(__dirname,'helpers','HotkeyMenuLoop.cs'),source],{encoding:'utf8',windowsHide:true});
  assert.equal(build.status,0,'compiled: '+String(build.stdout||build.error||'').slice(-600));
  const r=spawnSync(exe,[],{encoding:'utf8',timeout:30000,windowsHide:true}),out=String(r.stdout||'').trim();
  if(r.status===3){t.skip('inconclusive: '+out);return;}
  t.diagnostic(out);
  const result=JSON.parse(out.split(/\r?\n/).pop());
  assert.equal(result.fired,1,'the hook took the key: '+out);
  assert.equal(result.menuLoop,false,'the game sits in its menu loop: '+out);
  assert.ok(result.frames>5,'the game goes on painting: '+out);
 }finally{fs.rmSync(work,{recursive:true,force:true});}
});

test('the keyboard hook follows the hotkeys and masks the Alt release of the key it takes',()=>{
 const keys=fs.readFileSync(path.join(root,'native','BridgeHotkeys.cs'),'utf8'),bridge=fs.readFileSync(path.join(root,'native','GalWindowBridge.cs'),'utf8');
 assert.match(keys,/SetWindowsHookEx\(13,KeyProcRef/,'a low-level keyboard hook');
 assert.match(keys,/public static void ReleaseAll\(\)\{[^\n]*StopKeyHook\(\);\}/,'released with the other keys');
 assert.equal((bridge.match(/BridgeHotkeys\.UpdateKeyHook\(noHotkeys\)/g)||[]).length,2,'at start and after every change of keys');
 assert.match(bridge,/BridgeHotkeys\.KeyLive=delegate\(int i\)\{return i<3\?BridgeHotkeys\.SlotHeld\(i\):i==BridgeHotkeys\.Log\?BacklogHeldKey!=0:i==BridgeHotkeys\.Follow&&FollowKeyHold\.Held;\};/,'only keys that work now are taken; the log and follow keys while they are held');
 assert.equal((keys.match(/Fired\.Enqueue\(new Press\{Slot=slot,Time=info\.time\}\);MaskAltRelease\(\);/g)||[]).length,2,'what the hooks take leaves no lone Alt release for the game, a key and a mouse button alike');
});
