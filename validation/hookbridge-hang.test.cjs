// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {execFile} = require('node:child_process');
const run = require('node:util').promisify(execFile);
const {compileRoslyn} = require('./helpers/roslyn-compile.cjs');

test('a burst of load-menu callbacks leaves the reader free to deliver the next line', async t => {
  const dir = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'hook-menu-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const exe = path.join(dir, 'Replay.exe');
  const sources = ['HookBridge','CaptureSchedule','EmbedTextPolicy','HookSourceFrames','WaitRenderHook','HookTarget','HookSignature','TextPathCanary','GpuHideLayer'];
  compileRoslyn(['/nologo','/codepage:65001','/langversion:5','/main:HookBridgeHangReplay','/out:'+exe,
    ...['System','System.Core','System.Drawing','System.Web.Extensions','System.Windows.Forms'].map(name => '/reference:'+name+'.dll'),
    path.join(__dirname,'helpers','HookBridgeHangReplay.cs'), ...sources.map(name => path.join(__dirname,'../native',name+'.cs'))]);

  const runs = await Promise.all(['SiglusEngine_Steam','BGI'].map(async engine => {
    const cwd = path.join(dir,engine);
    fs.mkdirSync(cwd);
    const {stdout} = await run(exe,[engine],{cwd, windowsHide:true, timeout:60000,
      env:{...process.env,MEGULIT_ROOT:cwd,MEGULIT_WORK:cwd}, encoding:'utf8'});
    const events = stdout.trim().split(/\r?\n/).map(line => JSON.parse(line));
    const {peak,blockedMs,containers} = events.pop();
    t.diagnostic(JSON.stringify({engine,peak,blockedMs}));
    assert.deepEqual(events.filter(e=>e.type==='hookSource').map(e=>e.text),['「続きから始めよう。」']);
    assert.deepEqual(containers,[true,true,true,true,true,true,false,false,false,false,false,false,false]);
    return {engine,peak,blockedMs};
  }));
  for(const {engine,peak,blockedMs} of runs) {
    assert.ok(peak <= 3 && blockedMs < 500, engine+' held '+peak+' workers, next line blocked for '+blockedMs+' ms');
  }
});
