// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {compileRoslyn}=require('./helpers/roslyn-compile.cjs');
const {profileFor}=require('../core/profiles/index.cjs'),{seededFor}=require('./helpers/kirikiri-seeded.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const {legacy,cs2}=require('./helpers/message-window-fixtures.cjs');

test('no glyph trial leaves a later backlog free to draw the same characters after dialogue write-back',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'glyph-trial-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const exe=path.join(root,'Replay.exe');
 const sources=['HookBridge','CaptureSchedule','EmbedTextPolicy','HookSourceFrames','WaitRenderHook','HookTarget','HookSignature','TextPathCanary','GpuHideLayer'];
 compileRoslyn(['/nologo','/codepage:65001','/langversion:5','/main:GlyphTrialReplay','/out:'+exe,
  ...['System','System.Core','System.Drawing','System.Web.Extensions','System.Windows.Forms'].map(name=>'/reference:'+name+'.dll'),
  path.join(__dirname,'helpers','GlyphTrialReplay.cs'),...sources.map(n=>path.join(__dirname,'../native',n+'.cs'))]);
 const cases=[];
 function probe(name,input,expected,stream='writable'){
  const host=new HookNative({},()=>{});
  host.profile=input.engine==='advhd'?seededFor('advhd',input):profileFor(input);/* AdvHD: a game with a diff; one without gets the engine's own layer (advhd-uncalibrated.test.cjs) */
  cases.push({name,profile:JSON.stringify(host.bridgeProfile()),stream,expected});
 }
 for(const [engine,fixture,hook] of [['advhd',legacy,'EmbedWillplusW1'],['catsystem2',cs2,'EmbedCS2']]){
  const folder=path.join(root,engine);
  fs.mkdirSync(folder);fixture(folder);
  probe(hook,{engine,folder,user:{placement:{messageWindow:true}}},'off');
  probe(hook,{engine,folder},'armed');
 }
 const bgi={engine:'bgi',user:{hide:{glyphTrial:false}}};
 probe('EmbedBGI',bgi,'off');
 for(const stream of ['proven','readonly','hideOnly'])probe('EmbedBGI',bgi,'armed',stream);
 const result=execFileSync(exe,cases.flatMap(c=>[c.name,c.profile,c.stream]),{
  cwd:root,windowsHide:true,timeout:60000,encoding:'utf8',env:{...process.env,MEGULIT_ROOT:root,MEGULIT_WORK:root}
 }).trim().split(/\r?\n/);
 assert.deepEqual(result,cases.map(c=>c.expected));
});
