// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02 千恋＊万花（千恋万花）: after the settings page of the title, or after a restart and a load, every line of the run stood on a guessed
   place. The first line had no time to be confirmed by the engine side, and all later ones were written back blank. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {compileRoslyn}=require('./helpers/roslyn-compile.cjs');
const {profileFor}=require('../core/profiles/index.cjs');
const {seededFor}=require('./helpers/kirikiri-seeded.cjs');
const {HookNative}=require('../core/hook-native.cjs');

const BLANK='engine ToMe_KRKR status trwhy blank=1 sent=0',HIDDEN='engine ToMe_CHARS engine=krkr line=1 hidden=1 n=0';

test('a first line the engine side could not confirm does not cost the whole run its places',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'krkr-retrial-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const exe=path.join(root,'Replay.exe');
 const sources=['HookBridge','CaptureSchedule','EmbedTextPolicy','HookSourceFrames','WaitRenderHook','HookTarget','HookSignature','TextPathCanary','GpuHideLayer'];
 compileRoslyn(['/nologo','/codepage:65001','/langversion:5','/main:KrkrRetrialReplay','/out:'+exe,
  ...['System','System.Core','System.Drawing','System.Web.Extensions','System.Windows.Forms'].map(name=>'/reference:'+name+'.dll'),
  path.join(__dirname,'helpers','KrkrRetrialReplay.cs'),...sources.map(n=>path.join(__dirname,'../native',n+'.cs'))]);
 const run=(profile,steps)=>{
  const host=new HookNative({},()=>{});host.profile=profile;
  return execFileSync(exe,[JSON.stringify(host.bridgeProfile()),...steps],{cwd:root,windowsHide:true,timeout:60000,encoding:'utf8',env:{...process.env,MEGULIT_ROOT:root,MEGULIT_WORK:root}}).trim().split(/\r?\n/);
 };
 const start=['line 見本の文です。','line 一行目の台詞。'],rest=['line 二行目の台詞。',HIDDEN,'line 三行目の台詞。',HIDDEN,'line 四行目の台詞。'];
 for(const [what,profile] of [['a game with a seed',seededFor('kirikiri')],['a game nobody calibrated',profileFor({engine:'kirikiri'})]]){
  assert.deepEqual(run(profile,[...start,BLANK,...rest]),['engine','blank','engine','engine','engine'],what+': the engine side draws and places the lines again');
  /* an engine side that never lays a line out says nothing: the game's text is not let through a second time */
  assert.deepEqual(run(profile,[...start,...rest.filter(s=>s!==HIDDEN)]),['engine','blank','blank','blank','blank'],what+': nothing was laid out');
  /* never confirmed: three more trials, then blank for good */
  const never=run(profile,[...start,...Array.from({length:5},(_,i)=>[BLANK,'line 台詞'+i+'。','line 続き'+i+'。']).flat()]);
  assert.equal(never.filter(x=>x==='engine').length,4,what+': '+never.join(' '));
 }
 assert.deepEqual(run(seededFor('bgi'),[...start,BLANK,...rest.filter(s=>s!==HIDDEN)]),['engine','blank','blank','blank','blank'],'other engines keep the kernel rule');
});
