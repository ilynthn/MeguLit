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
 const {execFile, spawn} = require('node:child_process');
 const {once} = require('node:events');
 const {createInterface} = require('node:readline');
 const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
 const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-window-test-'));
 const runner = new AnkiProcess({});
 const temp = process.env.TEMP, tmp = process.env.TMP;
 const closed = [];
 const waitForClose = proc => new Promise(resolve => proc.once('close', resolve));
 let launcher, verified = false;
 t.after(async () => {
  try {
   // EOF also reaches a launcher that has not finished starting its probe yet.
   if (!verified) launcher?.stdin.end();
   // The watcher exits with the fixture tree. Killing it inside Add-Type can
   // leave its compiler holding files in scratch after PowerShell has exited.
   await Promise.all(closed);
   if (verified) assert.equal(launcher.exitCode, 0, 'native window probe exited successfully');
  } finally {
   for (const [name, value] of [['TEMP',temp],['TMP',tmp]]) {
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
   }
   fs.rmSync(scratch, {recursive:true,force:true});
  }
 });
 // The real watcher records hidden HWNDs under TEMP.
 process.env.TEMP = scratch;
 process.env.TMP = scratch;
 const exe = path.join(scratch, 'AnkiWindowProbe.exe');
 const born = Date.now()-1;
 launcher = spawn(process.execPath, ['-e', `
  process.stdin.once('data', () => {
   const probe = require('node:child_process').spawn(process.argv[1], [], {windowsHide:true,stdio:['ignore','inherit','inherit']});
   process.stdin.once('end', () => probe.kill());
   probe.once('error', error => {console.error(error); process.exit(1);});
   probe.once('exit', code => process.exit(code ?? 1));
  }).resume();
 `, exe], {windowsHide:true,stdio:['pipe','pipe','inherit']});
 closed.push(waitForClose(launcher));
 await once(launcher, 'spawn');
 t.signal.throwIfAborted();
 runner.watchOwned(launcher.pid, born);
 closed.push(waitForClose(runner.watcher));
 // Prepare the fixture while the production watcher starts. Its descendant cannot
 // show the first HWND until compilation succeeds and the launcher gets the byte.
 const compiler = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
 await new Promise((resolve, reject) => {
  const build = execFile(compiler, ['/nologo', '/out:'+exe, path.join(__dirname,'helpers','AnkiWindowProbe.cs')],
   {windowsHide:true, signal:t.signal}, error => error ? reject(error) : resolve());
  closed.push(waitForClose(build));
 });
 t.signal.throwIfAborted();
 const reports = createInterface({input:launcher.stdout, crlfDelay:Infinity});
 launcher.stdin.write('1');
 const hidden = [];
 for await (const line of reports) {
  hidden.push(line);
  if (hidden.length === 2) break;
 }
 assert.deepEqual(hidden, ['hidden 1', 'hidden 2'], 'both real HWNDs were shown and then hidden');
 verified = true;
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
