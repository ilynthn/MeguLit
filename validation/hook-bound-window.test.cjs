// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 (Fate/stay night, KiriKiri 2.19.15): the hook bridge is bound to the first window the game shows; this engine replaces
   that window with its real one a second later. The bound handle was dead from then on, the gate that asks "is MeguLit's reading
   layer shown above the game" answered "unknown" for the whole run, and the engine was never asked to draw its text invisible: the
   game's text stayed on screen under MeguLit's. The gate now follows the game's present window when the bound one no longer exists
   (native/HookBridge.cs OverlayGate.Live). The compiled bridge checks it on real windows; the source check holds where the bridge
   is not built. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','native','HookBridge.cs'),'utf8');
const bridge=[path.join(__dirname,'..','native','HookBridge.exe'),process.env.MEGULIT_TEST_NATIVE_DIR&&path.join(process.env.MEGULIT_TEST_NATIVE_DIR,'HookBridge.exe')].filter(Boolean).find(p=>fs.existsSync(p));

test('the gate that lets the engine hide its text looks at the game\'s present window, not at a bound window that is gone',()=>{
 const at=source.indexOf('OverlayGate.Seen(OverlayGate.Check(GameWindow,out reason))');
 assert.ok(at>0,'the engine-hide gate');
 const before=source.slice(source.lastIndexOf('while(!Quit){',at),at);
 assert.match(before,/IntPtr live=OverlayGate\.Live\(GameWindow,Pid\);if\(live!=GameWindow\)\{GameWindow=live;/,'the bound window is brought up to date before every sample');
 const live=source.slice(source.indexOf('public static IntPtr Live(IntPtr bound,uint pid){'),source.indexOf('public const int ShownSamples'));
 assert.match(live,/if\(bound!=IntPtr\.Zero&&IsWindow\(bound\)\)return bound;/,'a window that exists is never exchanged');
 assert.match(live,/owner==pid&&IsWindowVisible\(h\)/,'only a visible window of the bound process takes its place');
});

test('compiled hook bridge: a dead bound window gives way to the game\'s largest visible window (when HookBridge.exe is built)',{skip:process.platform!=='win32'||!bridge},()=>{
 const r=require('node:child_process').spawnSync(bridge,['--overlay-gate-self-test'],{encoding:'utf8',windowsHide:true,timeout:60000});
 assert.ifError(r.error);assert.equal(r.status,0,r.stdout+r.stderr);assert.match(r.stdout,/PASS overlay gate: .*a game window that was replaced is followed/);
});
