// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {bundles}=require('./helpers/naninovel-bundle.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const {profileFor}=require('../core/profiles/index.cjs');
const {receive}=require('../core/naninovel-ui-source.cjs');
const models=require('../services/script-model.cjs');

// The installed reader uses the live model, independently of the detailed
// script reader. Hold the first printer event while that model is loading.
async function replay(t,ids){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'nani-live-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const exe=path.join(root,'Demo.exe'),assets=path.join(root,'Demo_Data','StreamingAssets');
 const folder=path.join(assets,'aa','StandaloneWindows64'),scripts=path.join(assets,'Naninovel','Scripts');
 fs.mkdirSync(folder,{recursive:true});
 fs.mkdirSync(scripts,{recursive:true});
 const [script,locale]=bundles(ids);
 fs.writeFileSync(path.join(folder,'naninovel-scripts_assets_trial.bundle'),script);
 fs.writeFileSync(path.join(folder,'game-localization-zhhans-scripts-trial.bundle'),locale);
 fs.writeFileSync(path.join(scripts,'Other.nani'),'雨がやんだ。');
 const events=[],hooks=new HookNative({native:root,hook:root,logs:root},m=>{
  if(m.receivedText)events.push([m.hookSource,m.hookSpeaker,m.hookScriptId,m.hookSourceColors||[]]);
 });
 clearInterval(hooks.timer);
 hooks.trace=()=>{};
 hooks.windowState={bound:true};
 hooks.profile=profileFor({engine:'Unity (Naninovel)',exe,official:{draw:{engineTable:{
  engine:'naninovel',assembly:'Example',namespace:'Novel.Views',uiBody:['Debate.Print']
 }}}});
 const ready=models.bind(hooks,root,exe,hooks.profile);
 const print=text=>receive(hooks,{code:'HMF2@Example:Novel.Views:Debate:Print:1:JIT:UNITY',text});
 print('怀疑艾玛！');
 await ready;
 hooks.emitSource('次の台詞です。','live','',0,{type:'hookSource'});
 hooks.emitSource('雨がやんだ。','live','',0,{type:'hookSource'});
 return events;
}

const first=['【エマを疑え】！','AnAn','Trial#274.0',[{start:0,end:7,color:'#9c8eff'}]];
const second=['次の台詞です。','Haru','Trial#275.0',[]];
const other=['雨がやんだ。','','Other#0',[]];
const high=4910000000000000000n;
test('live Naninovel keeps the localized first line, emphasis and following speaker for adjacent 64-bit references',async t=>{
 assert.deepEqual(await replay(t,[high,high+1n]),[first,second,other]);
});
test('live Naninovel keeps ordinary distinct references',async t=>{
 assert.deepEqual(await replay(t,[1000,1001]),[first,second,other]);
});
test('live Naninovel never attributes a conflicting reference to its last speaker or loses other scripts',async t=>{
 // A selected story stream still displays the observed line without script metadata.
 assert.deepEqual(await replay(t,[high,high]),[['次の台詞です。','','',[]],other]);
});
