// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02: a game unloads the DLLs of its engine on its way back to the title and loads them again within 30 ms. The jumps MeguLit had
   written into them went with the old ones: no sentence was read or hidden any more until the game was closed.
   native/megulithook/selftest/modulereturn.cpp does it with a DLL of its own (same address, another address, switched off meanwhile, another
   build of the same name; `--before` is how it was and has to fail), alicedraw.cpp with the engine's layer. Run here where the C++ tools are. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const ROOT = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const VS = process.env.MEGULIT_VS || 'E:\\Apps\\build-tools\\vs2022\\Common7\\Tools\\VsDevCmd.bat';

test('a DLL the game loads again gets its hooks back', { skip: process.platform !== 'win32' || !fs.existsSync(VS) ? 'no C++ build tools here' : false, timeout: 180000 }, () => {
  const dir = path.join(ROOT, 'native/megulithook/selftest'), r = cp.spawnSync('cmd.exe', ['/d', '/c', '.\\run-modulereturn.cmd'], { cwd: dir, encoding: 'utf8', windowsHide: true, env: { ...process.env, MEGULIT_VS: VS, CL: '/Brepro', _LINK_: '/Brepro' } }); // as tools/build-env.ps1 builds: the same sources give the same bytes
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.stdout.match(/MODULE RETURN SELFTEST PASSED/g)?.length, 2, '32- and 64-bit');
});

test('the notification is there before the first hook, and what an engine layer calls in such a DLL follows it', () => {
  const src = read('native/megulithook/enginecontrol.cpp'), first = src.slice(src.indexOf('static void DetectFirst()\n{'));
  assert.ok(first.indexOf('ModuleReturn::Start(ModuleBack);') > 0 && first.indexOf('ModuleReturn::Start(ModuleBack);') < first.indexOf('DetectSafely()'));
  const alice = read('native/megulithook/AliceDraw.h');
  assert.equal(alice.match(/ModuleReturn::Follow\(at, &Returned\)/g)?.length, 2);
  assert.match(alice, /ModuleReturn::Follow\(c\.to, returned\)/);
});

test('the replay belongs to the native self-tests, and the header reaches both hook builds', () => {
  assert.match(read('native/megulithook/selftest/run.cmd'), /run-modulereturn\.cmd" \|\| exit \/b 1/);
  for (const f of ['build-x86.cmd', 'build-x64.cmd']) assert.match(read('native/megulithook/' + f), /for %%F in \([^)]*\bModuleReturn\.h\b[^)]*\) do copy/);
});
