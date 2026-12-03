// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {compileRoslyn} = require('./helpers/roslyn-compile.cjs');
const {profileFor} = require('../core/profiles/index.cjs');
const {HookNative} = require('../core/hook-native.cjs');

test('a Chinese locale repaint leaves the Japanese redraw and the next story line hidden', t => {
 const root = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'naninovel-locale-'));
 t.after(() => fs.rmSync(root, {recursive:true, force:true}));
 const exe = path.join(root, 'replay.exe');
 const sources = ['HookBridge', 'CaptureSchedule', 'EmbedTextPolicy', 'HookSourceFrames', 'WaitRenderHook',
  'HookTarget', 'HookSignature', 'TextPathCanary', 'GpuHideLayer'].map(name => path.join(__dirname, '../native', name + '.cs'));
 compileRoslyn(['/nologo', '/codepage:65001', '/langversion:5', '/main:NaninovelLocaleReplay', '/out:' + exe,
  ...['System', 'System.Core', 'System.Drawing', 'System.Web.Extensions', 'System.Windows.Forms'].map(name => '/reference:' + name + '.dll'),
  path.join(__dirname, 'helpers/NaninovelLocaleReplay.cs'), ...sources]);
 const profile = profileFor({engine:'unity', exe:'manosaba.exe', exeSha256:'8bccd5415151accc86f2f6e093b45fac29da2a7bfdf06df953e62edf5b17c5be'});
 const bridge = HookNative.prototype.bridgeProfile.call({profile});
 const replay = (assemblyHash, mode) => {
  const run = spawnSync(exe, [assemblyHash, mode], {cwd:root, input:JSON.stringify(bridge), encoding:'utf8',
   windowsHide:true, timeout:15000, env:{...process.env, MEGULIT_ROOT:root, MEGULIT_WORK:root}});
  assert.ifError(run.error);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  return JSON.parse(run.stdout.trim());
 };
 const hash = profile.draw.engineTable.assemblySha256;
 const result = replay(hash, 'embed');
 assert.deepEqual(result.visible, [false, true, false, false], 'story, Chinese repaint, Japanese repaint, next story');
 assert.equal(result.keptStory, true);
 assert.equal(result.source.includes('有时被集体暴打施以私刑'), false, 'a locale refresh must not replay its Chinese history as a new story line');
 assert.ok(result.source.includes('あるときは縛られてさらしものにされた'));
 assert.deepEqual(replay(hash, 'read').visible, [true, true, true, true]);
 assert.deepEqual(replay(hash, 'zh!').visible, [true, true, true, true]);
 assert.deepEqual(replay(hash, 'calibrating').visible, [false, true, true, false]);
 assert.deepEqual(replay(hash, 'inferred-zh').visible, result.visible);
 assert.deepEqual(replay(hash, 'saved-redraw').visible, result.visible);
 for(const mode of ['short-kanji','punctuation']){
  const shortLine = replay(hash, mode);
  assert.deepEqual(shortLine.visible, result.visible, mode);
  assert.deepEqual(shortLine.auxiliary, ['有时被集体暴打施以私刑。'], mode);
 }
 assert.equal(replay('0'.repeat(64), 'embed').visible[2], true, 'another GameAssembly does not use these caller roles');
});
