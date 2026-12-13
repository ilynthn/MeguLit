// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {compileRoslyn}=require('./helpers/roslyn-compile.cjs');
const {profileFor}=require('../core/profiles/index.cjs');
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
 function probe(name,input,stream='writable'){
  const host=new HookNative({},()=>{});
  host.profile=profileFor(input);
  return execFileSync(exe,[name,JSON.stringify(host.bridgeProfile()),stream],{
   cwd:root,windowsHide:true,timeout:15000,encoding:'utf8',env:{...process.env,MEGULIT_ROOT:root,MEGULIT_WORK:root}
  }).trim().split(/\r?\n/).at(-1);
 }
 for(const [engine,fixture,hook] of [['advhd',legacy,'EmbedWillplusW1'],['catsystem2',cs2,'EmbedCS2']]){
  const folder=path.join(root,engine);
  fs.mkdirSync(folder);fixture(folder);
  assert.equal(probe(hook,{engine,folder,user:{placement:{messageWindow:true}}}),'off',engine);
  assert.equal(probe(hook,{engine,folder}),'armed',engine);
 }
 const bgi={engine:'bgi',user:{hide:{glyphTrial:false}}};
 assert.equal(probe('EmbedBGI',bgi),'off');
 for(const stream of ['proven','readonly','hideOnly'])assert.equal(probe('EmbedBGI',bgi,stream),'armed',stream);
});
