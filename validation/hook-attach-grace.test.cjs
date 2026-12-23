// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* #468 (寒蝉 rig, 2026-11-20, fate2/base1420 logs): a bridge injecting into a Unity game that is still starting is silent for
   up to 12 s (it waits for the hook loader). The 12 s heartbeat ended it mid-handshake; the DLL stayed injected, never connected
   to the next bridges ("already injected", bridge-shutdown every ~20 s) and the game hung. Until the bridge reports the process
   attached it gets 45 s; once attached the 12 s heartbeat holds again. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { EventEmitter } = require('node:events'), { PassThrough } = require('node:stream'), { HookNative } = require('../core/hook-native.cjs');

function rig({ timer = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grace-')); fs.writeFileSync(path.join(dir, 'HookBridge.exe'), '');
  const hook = path.join(dir, 'hook'); fs.mkdirSync(hook); for (const n of ['LunaHost64.dll', 'LunaHook32.dll', 'LunaHook64.dll']) fs.writeFileSync(path.join(hook, n), '');
  let now = 1e6; const kills = [], traces = [], launches = []; let child = null;
  const spawn = () => { launches.push(now); const c = new EventEmitter(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.stdin = new PassThrough(); c.pid = 7; c.kill = () => kills.push(now); child = c; return c; };
  const h = new HookNative({ native: dir, hook, logs: dir }, () => {}, spawn, () => now); if (!timer) clearInterval(h.timer); h.trace = m => traces.push(m);
  h.configure({ hookAutoStart: true, bindEnabled: true, hookProfile: 'embed', maskMode: 'hook' }, { gameProcessId: process.pid, gameHwnd: '123', processName: 'Game', gameStarted: '6393074252169613', bound: true });
  return { h, kills, dir, traces, launches, say: m => child.stdout.write(JSON.stringify(m) + '\n'), exit: code => child.emit('exit', code), close: code => child.emit('close', code), at: ms => { now = 1e6 + ms; h.tick(); }, pass: ms => { now += ms; } };
}

test('a bridge still injecting is not ended at 12 s; it is at 45 s', async () => {
  const r = rig();
  try { r.at(13000); assert.deepEqual(r.kills, [], 'silent while injecting: kept'); r.at(46000); assert.equal(r.kills.length, 1, 'no word for 45 s: ended'); }
  finally { r.h.stop?.(); fs.rmSync(r.dir, { recursive: true, force: true }); }
});

test('once the process is attached the 12 s heartbeat holds', async () => {
  const r = rig();
  try {
    r.say({ type: 'hookStatus', processAttached: true, hookActive: false }); await new Promise(res => setImmediate(res));
    r.at(13000); assert.equal(r.kills.length, 1, 'attached and silent for 13 s: ended as before');
  } finally { r.h.stop?.(); fs.rmSync(r.dir, { recursive: true, force: true }); }
});

/* 2026-12-23 (euphoria on a test PC): MeguLit's own process stood still for 12 s. The bridge kept sending heartbeats, they waited in the
   pipe; the first timer afterwards saw a 12 s old heartbeat and ended the working bridge, so the line on screen was lost. */
for (const stall of [12500, 8 * 3600 * 1000]) test('a bridge that was heard until MeguLit itself stood still for ' + stall / 1000 + ' s is kept; one that then stays silent is ended', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const r = rig({ timer: true });
  try {
    r.say({ type: 'hookStatus', processAttached: true, hookActive: true }); await new Promise(res => setImmediate(res));
    const second = () => { r.pass(1000); t.mock.timers.tick(1000); };
    for (let i = 0; i < 3; i++) second();
    r.pass(stall); t.mock.timers.tick(1000);
    assert.deepEqual(r.kills, [], 'nothing was read meanwhile: that is not the silence of the bridge');
    r.say({ type: 'hookHeartbeat', processAttached: true }); r.say({ type: 'hookSource', text: 'ここが何処かわからない。', origin: 'live' });
    await new Promise(res => setImmediate(res));
    assert.equal(r.h.state.hookSource, 'ここが何処かわからない。', 'the line that waited in the pipe is shown');
    for (let i = 0; i < 12; i++) second();
    assert.deepEqual(r.kills, []);
    second();
    assert.equal(r.kills.length, 1, 'silent for more than 12 s while MeguLit listens: ended as before');
  } finally { r.h.stop?.(); fs.rmSync(r.dir, { recursive: true, force: true }); }
});

test('MeguLit stands still before its first timer: the bridge that had already reported is kept too', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const r = rig({ timer: true });
  try {
    r.say({ type: 'hookStatus', processAttached: true, hookActive: true }); await new Promise(res => setImmediate(res));
    r.pass(13500); t.mock.timers.tick(1000);
    assert.deepEqual(r.kills, [], 'nothing was read meanwhile: that is not the silence of the bridge');
    for (let i = 0; i < 13; i++) { r.pass(1000); t.mock.timers.tick(1000); }
    assert.equal(r.kills.length, 1, 'silent for more than 12 s while MeguLit listens: ended as before');
  } finally { r.h.stop?.(); fs.rmSync(r.dir, { recursive: true, force: true }); }
});

test('a failed bridge ends dialogue probing and records the last startup error even if it arrives after exit', () => {
  const r = rig();
  try {
    // Combined test pack 06:39–06:40 UTC: no thread or dialogue packet, then six bridge exits.
    // The pack omitted the hookError payload. A synthetic message exercises retention of that field.
    assert.equal(r.h.reprobeText(), 'waiting');
    for (const ms of [0, 1000, 3000, 7000, 15000, 31000]) {
      r.at(ms);
      r.exit(1);
      r.say({ type: 'hookError', hookActive: false, hookMessage: 'LunaHook 未连接当前游戏' });
      r.close(1);
    }
    assert.equal(r.h.state.hookReselectState, 'connectionFailed', 'the reader can show the connection failure instead of asking for a line');
    assert.equal(r.h.state.streamSelected, false);
    assert.equal(r.h.state.receivedText, false);
    assert.ok(r.traces.some(line => line.includes('LunaHook 未连接当前游戏')), 'startup error is retained for diagnostic export');
    assert.equal(r.h.reprobeText(), 'waiting', 'the same bound game can retry immediately');
    r.say({ type: 'hookStatus', processAttached: true, hookActive: false });
    assert.equal(r.h.state.processAttached, true);
    assert.equal(r.h.state.hookReselectState, 'waiting', 'a connected game is still waiting for real dialogue');
    // This is the script index's opening narration. The failed run did not capture a native packet.
    const text = '繰り返される日常に絶望し、\n漆黒の闇がエマを包む。';
    r.say({ type: 'hookSource', text, origin: 'live', streamProbe: r.h.streamProbe.id });
    assert.equal(r.h.state.hookSource?.replace(/\n/g, ''), text.replace('\n', ''));
    assert.equal(r.h.state.hookReselectState, 'recovered');
  } finally { r.h.stop?.(); fs.rmSync(r.dir, { recursive: true, force: true }); }
});

test('the bridge says it is alive every second while the hook loader works, gives up after 45 s, logs the time', () => {
  const hb = fs.readFileSync(path.join(__dirname, '..', 'native', 'HookBridge.cs'), 'utf8');
  assert.match(hb, /while\(!child\.WaitForExit\(1000\)\)\{Emit\(new\{type="hookHeartbeat",phase="injecting"\}\);if\(\(DateTime\.UtcNow-injectAt\)\.TotalSeconds>45\)throw/);
  assert.match(hb, /Diagnostic\("inject took "/);
  assert.ok(!hb.includes('WaitForExit(12000))throw new Exception("LunaHook 加载超时")'), 'no silent 12 s wait');
});

test('access denied from an elevated game stops retrying this game process and publishes a localized permission notice', () => {
  const r = rig();
  try {
    r.h.reprobeText();
    r.exit(1);
    r.say({ type: 'hookError', code: 5, gameElevated: true, bridgeElevated: false, hookActive: false, hookMessage: 'LunaHook 加载失败：Unable to open bound game' });
    r.close(1);
    r.at(2000);
    assert.equal(r.launches.length, 1, 'access denied must not launch another bridge');
    assert.equal(r.h.state.hookReselectState, 'permissionDenied');
    assert.match(r.h.state.hookPermissionNotice.zh, /完全退出 Steam/);
    assert.match(r.h.state.hookPermissionNotice.en, /fully exit and restart Steam/);
    assert.match(r.h.state.hookPermissionNotice.ja, /Steam を完全に終了/);
    assert.match(r.traces.join('\n'), /hook bridge error \(Win32 code=5\).*Unable to open bound game/);
    const {Runtime}=require('../services/runtime.cjs');
    const runtime={reader:{gameId:'bound-game',gamePid:process.pid,gal:{hooks:r.h}}};
    assert.deepEqual(Runtime.prototype.readerStatusRaw.call(runtime).hookPermission,{gameId:'bound-game',notice:r.h.state.hookPermissionNotice});
    assert.equal(r.h.reprobeText(), 'permissionDenied');
    r.at(60000);
    assert.equal(r.launches.length, 1);
    assert.equal(r.h.state.hookReselectState, 'permissionDenied', 'a probe timeout cannot overwrite the notice');

    r.h.configure(r.h.preferences, { ...r.h.windowState, gameStarted: '6393074252169614' });
    r.at(61000);
    assert.equal(r.launches.length, 2);
    assert.equal(r.h.state.hookPermissionNotice, null);
    assert.equal(Runtime.prototype.readerStatusRaw.call(runtime).hookPermission,null);
  } finally { r.h.stop?.(); fs.rmSync(r.dir, { recursive: true, force: true }); }
});

test('other Win32 errors keep the normal reconnect behavior', () => {
  const r = rig();
  try {
    r.say({ type: 'hookError', code: 87, hookActive: false, hookMessage: 'Unable to open bound game' });
    r.close(1);
    r.at(1000);
    assert.equal(r.launches.length, 2);
    assert.ok(!r.h.state.hookPermissionNotice);
  } finally { r.h.stop?.(); fs.rmSync(r.dir, { recursive: true, force: true }); }
});

// The two engine processes can have the same pid. The old bridge is already gone,
// but its exponential retry delay must not suppress the new game's first line.
test('#2099 a recycled pid gets a fresh bridge immediately even during backoff', async () => {
 const r=rig(),configs=[];
 try {
  r.h.profile={engine:'tyrano',draw:{roles:true,webUiHide:true}};
  r.h.attachTextPath({hide(){},drawConfig:cfg=>configs.push(cfg)});
  r.h.configure(r.h.preferences,r.h.windowState);
  r.close(1);
  configs.length=0;
  r.h.configure(r.h.preferences,{...r.h.windowState,gameStarted:'6393074252169614'});
  assert.equal(configs.at(-1)?.webUiHide,true);
  r.say({type:'hookSource',text:'新しい朝が来た。',origin:'live'});
  assert.equal(r.h.state.hookSource,'新しい朝が来た。');
  assert.equal(r.launches.length,2);
 } finally {r.close(0);await r.h.stop();fs.rmSync(r.dir,{recursive:true,force:true});}
});

test('#2071 bridge failure restores web text before a retry and the same process can resume',async()=>{
 const r=rig(),visible=[];
 try {
  r.h.attachTextPath({hide:on=>visible.push(!on)});
  assert.equal(visible.at(-1),false);
  r.say({type:'hookError',hookActive:false,hookMessage:'LunaHook 加载失败'});
  r.close(1);
  assert.equal(visible.at(-1),true,'the game must keep drawing during reconnect');
  r.at(1000);
  r.say({type:'hookStatus',processAttached:true,hookActive:true});
  r.say({type:'hookSource',text:'窓を開けた。',origin:'live'});
  assert.equal(r.h.state.hookSource,'窓を開けた。');
  assert.equal(visible.at(-1),false);
 } finally {r.close(0);await r.h.stop();fs.rmSync(r.dir,{recursive:true,force:true});}
});

/* 2026-12-18 (player, 魔法少女ノ魔女裁判, first launch: security software held MeguLit back from the game; the game itself was not elevated).
   Every Win32 5 used to be called 「游戏以管理员权限运行」 and reconnecting stopped for this game process, so even after the player allowed
   MeguLit in the security software nothing attached until the game was restarted. Only a game the bridge saw elevated (and itself not) is
   the administrator case now; any other denial keeps the usual reconnect backoff, past the attempt limit, and says security software may
   be blocking MeguLit. Here: denied ten times in a row, then let in: the next bridge attaches without a game restart. */
function denied(r, at, access) {
  r.at(at);
  r.exit(1);
  r.say({ type: 'hookError', code: 5, ...access, hookActive: false, hookMessage: 'LunaHook 加载失败：Unable to open bound game' });
  r.close(1);
}
test('access denied by security software keeps reconnecting and attaches once MeguLit is allowed, without a game restart', async () => {
  const r = rig();
  try {
    let at = 0;
    denied(r, at, { gameElevated: false, bridgeElevated: false });
    at += 1000;r.at(at);
    assert.equal(r.launches.length, 2, 'after the first denial the usual backoff tries the same game again');
    r.exit(1);r.say({ type: 'hookError', code: 5, gameElevated: false, bridgeElevated: false, hookActive: false, hookMessage: 'LunaHook 加载失败：Unable to open bound game' });r.close(1);
    assert.equal(r.h.state.hookReselectState, 'accessBlocked');
    assert.ok(!r.h.state.hookPermissionNotice, 'no administrator conclusion for a game that is not elevated');
    assert.match(r.h.state.hookBlockedNotice.zh, /安全软件/);
    assert.match(r.h.state.hookBlockedNotice.zh, /自动接上/);
    assert.match(r.h.state.hookBlockedNotice.en, /security software/);
    assert.match(r.h.state.hookBlockedNotice.ja, /セキュリティソフト/);
    assert.doesNotMatch(r.h.state.hookBlockedNotice.zh + r.h.state.hookBlockedNotice.en + r.h.state.hookBlockedNotice.ja, /管理员|administrator|管理者/);
    // The player takes a few minutes to find the prompt: more denials than HOOK_RETRY_MAX, each one waiting the usual backoff (at most 30 s).
    for (let i = 1; i < 10; i++) {
      const before = r.launches.length;
      at += 30000;
      denied(r, at, { gameElevated: false, bridgeElevated: false });
      assert.equal(r.launches.length, before + 1, 'denial ' + (i + 1) + ': a new bridge is tried after the backoff');
    }
    assert.notEqual(r.h.state.hookGaveUp, true, 'a denial never counts towards giving up');
    assert.equal(r.h.state.hookReselectState, 'accessBlocked');
    // Allowed: the next bridge attaches to the same game process.
    const before = r.launches.length;
    at += 30000;
    r.at(at);
    assert.equal(r.launches.length, before + 1);
    r.say({ type: 'hookStatus', processAttached: true, hookActive: false });
    await new Promise(res => setImmediate(res));
    assert.equal(r.h.state.processAttached, true);
    assert.equal(r.h.state.hookBlockedNotice, null, 'the notice goes once the hook is attached');
    r.say({ type: 'hookSource', text: '心臓は鉛のように重くなっていった。', origin: 'live' });
    await new Promise(res => setImmediate(res));
    assert.equal(r.h.state.hookSource, '心臓は鉛のように重くなっていった。');
  } finally { r.h.stop?.(); fs.rmSync(r.dir, { recursive: true, force: true }); }
});

test('access denied whose elevation could not be read, or with MeguLit itself elevated, is not called administrator', () => {
  for (const access of [{}, { gameElevated: true, bridgeElevated: true }]) {
    const r = rig();
    try {
      denied(r, 0, access);
      assert.ok(!r.h.state.hookPermissionNotice, JSON.stringify(access));
      assert.equal(r.h.state.hookReselectState, 'accessBlocked', JSON.stringify(access));
      r.at(1000);
      assert.equal(r.launches.length, 2, 'the usual backoff tries again: ' + JSON.stringify(access));
    } finally { r.h.stop?.(); fs.rmSync(r.dir, { recursive: true, force: true }); }
  }
});
