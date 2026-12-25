// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* ランス03（兰斯03）, 2026-12-26: once at the start of a session the game froze, its main thread in a write to the hook pipe that nobody read.
   The bridge selected a stream inside LunaHost's output callback and asked for its history there, while the pipe reader waited for
   that callback with the list of threads locked. The self-test holds the same two locks in the same order. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const exe=[path.join(__dirname,'..','native','HookBridge.exe'),process.env.MEGULIT_TEST_NATIVE_DIR&&path.join(process.env.MEGULIT_TEST_NATIVE_DIR,'HookBridge.exe')].filter(Boolean).find(p=>fs.existsSync(p));
test('compiled hook bridge: a stream selected while text pours in never stops the pipe the game writes to (when HookBridge.exe is built)',{skip:process.platform!=='win32'||!exe},()=>{
 const r=require('node:child_process').spawnSync(exe,['--history-lock-self-test'],{encoding:'utf8',windowsHide:true,timeout:60000});
 assert.ifError(r.error);assert.equal(r.status,0,r.stdout+r.stderr);assert.match(r.stdout,/PASS history lock/);
});
