// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {compileRoslyn} = require('./helpers/roslyn-compile.cjs');
const {HookNative} = require('../core/hook-native.cjs');
const {profileFor} = require('../core/profiles/index.cjs');

test('the script supplies one reader line while the TMP text box hides its redraws', t => {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'megulit-tmp-dialogue-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const fixture = path.join(root, 'Replay.exe');
  const sources = ['HookBridge','CaptureSchedule','EmbedTextPolicy','HookSourceFrames','WaitRenderHook','HookTarget','HookSignature','TextPathCanary','GpuHideLayer'];
  compileRoslyn(['/nologo','/codepage:65001','/langversion:5','/main:DialogueReplay','/out:' + fixture,
    ...['System','System.Core','System.Drawing','System.Web.Extensions','System.Windows.Forms'].map(name => '/reference:' + name + '.dll'),
    path.join(__dirname,'helpers','higurashi-tmp-replay.cs'), ...sources.map(name => path.join(__dirname,'../native',name + '.cs'))]);
  const published = [];
  const host = new HookNative({}, event => { if (event.hookSource) published.push(event.hookSource); });
  host.trace = () => {};
  host.profile = profileFor({engine:'unity', exe:'HigurashiEp02.exe'});
  const result = spawnSync(fixture, [JSON.stringify(host.bridgeProfile())], {
    cwd:root, env:{...process.env, MEGULIT_ROOT:root, MEGULIT_WORK:root}, encoding:'utf8', windowsHide:true, timeout:15000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const frames = result.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line));
  for (const frame of frames.filter(frame => frame.type === 'hookSource')) host.sourcePage(frame, frame.sourceName);
  assert.deepEqual(published, ['……あれ。']);
  const pixels = frames.find(frame => frame.type === 'gameText');
  assert.deepEqual(pixels.visible, ['', ''], 'the text handed back to TMP has no visible dialogue in either draw');
  assert.equal(pixels.menu, '設定', 'the game still draws its menu');
});
