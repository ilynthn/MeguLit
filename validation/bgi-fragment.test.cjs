// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {spawnSync} = require('node:child_process');
const {compileRoslyn} = require('./helpers/roslyn-compile.cjs');
const {HookNative} = require('../core/hook-native.cjs');
const {profileFor} = require('../core/profiles/index.cjs');
const {replay} = require('./helpers/hook-replay.cjs');

const hd = {engine:'bgi',exe:'BGI.exe',exeSha256:'f52f44c9a30cf061c286b6a16f4560802e307309c9610e08169f29ce9da94bf1'};
const profile = profileFor({...hd, user:{source:{bgiQuoteSpans:true}}});
const bridge = p => HookNative.prototype.bridgeProfile.call({profile:p});

test('BGI 1.647 retains both callbacks ending the same spoken quotation', t => {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'bgi-fragment-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const exe = path.join(root,'Replay.exe');
  const sources = ['HookBridge','CaptureSchedule','EmbedTextPolicy','HookSourceFrames','WaitRenderHook','HookTarget','HookSignature','TextPathCanary','GpuHideLayer'];
  compileRoslyn(['/nologo','/codepage:65001','/langversion:5','/main:BgiFragmentReplay','/out:'+exe,
    ...['System','System.Core','System.Drawing','System.Web.Extensions','System.Windows.Forms'].map(name => '/reference:'+name+'.dll'),
    path.join(__dirname,'helpers','BgiFragmentReplay.cs'), ...sources.map(name => path.join(__dirname,'../native',name+'.cs'))]);
  function flush(scenario, p = profile) {
    const run = spawnSync(exe,[JSON.stringify(bridge(p)),scenario],{cwd:root,windowsHide:true,timeout:15000,
      env:{...process.env,MEGULIT_ROOT:root,MEGULIT_WORK:root},encoding:'utf8'});
    assert.ifError(run.error);
    assert.equal(run.status,0,run.stderr);
    return run.stdout.trim().split(/\r?\n/).map(line=>JSON.parse(line)).filter(m=>m.type==='hookSource');
  }
  const messages = flush('live');
  const {events} = replay(messages.map((m,i) => ({m,t:1000+i*1600})),{profile,name:'BGI.exe'});
  const parts = ['「やっぱり……いい女には、','たばこと','屋上と','……そしてヒラヒラ服だわね……」'];
  assert.deepEqual(events.filter(e=>e.hookSource).map(e=>e.hookSource), parts.map((_,i)=>parts.slice(0,i+1).join('')));
  assert.deepEqual(messages.map(m=>m.text),parts);
  assert.equal(messages.at(-1).parts,undefined,'the two callbacks are not separate pages');
  for (const scenario of ['resend','resendMore','resendTwo']) {
    const resent = flush(scenario);
    const expected = [...parts.slice(0,3), scenario === 'resend' ? 'ヒラヒラ服だわね……」' : parts[3]];
    const result = replay(resent.map((m,i) => ({m,t:1000+i*1600})),{profile,name:'BGI.exe'});
    assert.deepEqual(result.events.filter(e=>e.hookSource).map(e=>e.hookSource),
      expected.map((_,i)=>expected.slice(0,i+1).join('')),scenario);
    assert.deepEqual(resent.map(m=>m.text),expected,scenario);
    assert.equal(resent.at(-1).parts,undefined,scenario);
  }
  assert.equal(flush('differentPrefix').at(-1).text,'空と屋上と'+parts[3],
    'one matching callback inside a new phrase is not a replayed prefix');
  const off = profileFor({engine:'bgi'});
  assert.equal(flush('live',off).at(-1).text, 'ヒラヒラ服だわね……」');
  for (const scenario of ['skip','closed','new','repeat','other','unknown','stale','mismatch']) {
    assert.deepEqual(flush(scenario),flush(scenario,off),scenario);
  }
});

test('the bridge enables BGI quotation handling only on an opted-in BGI profile', () => {
  assert.equal(bridge(profile).bgiQuoteSpans,true);
  for(const p of [profileFor({...hd,user:{source:{bgiQuoteSpans:false}}}),profileFor({engine:'bgi',exe:'BGI.exe'}),profileFor({engine:'bgi',exeSha256:require('../The Seed/bgi/aiyoku-no-eustia/game.json').builds[0]}),
    {...profile,engine:'artemis'}]) assert.equal(bridge(p).bgiQuoteSpans,undefined);
});
