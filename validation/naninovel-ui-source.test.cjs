// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {EventEmitter}=require('node:events');
const {PassThrough}=require('node:stream');
const Profiles=require('../core/profiles/index.cjs');
const {HookNative}=require('../core/hook-native.cjs');

const exe='manosaba.exe';
const sha='8bccd5415151accc86f2f6e093b45fac29da2a7bfdf06df953e62edf5b17c5be';
const input={engine:'unity',exe,exeSha256:sha};
const hooks=[
 'HMF2@Assembly-CSharp:WitchTrials.Views:DebateTextPrinterPanel:SetText:1:JIT:UNITY',
 'HMF2@Assembly-CSharp:WitchTrials.Views:DebateTextPrinterPanel:AddText:1:JIT:UNITY',
 'HMF2@Assembly-CSharp:WitchTrials.Views:WitchBookItemSubjectLabel:SetText:1:JIT:UNITY',
 'HMF2@Assembly-CSharp:WitchTrials.Views:WitchBookItemDescription:SetText:1:JIT:UNITY',
 'HMF2@Unity.TextMeshPro:TMPro:TMP_Text:SetText:1:JIT:UNITY',
];

test('the reported Steam version registers trial and catalog sources',()=>{
 const bridge=profile=>HookNative.prototype.bridgeProfile.call({profile});
 assert.deepEqual(bridge(Profiles.profileFor(input)).naninovelUi,hooks,
  'the trial and gallery bodies must be registered before they can reach the reader');
 for(const other of [{...input,exeSha256:'1'.repeat(64)},{engine:'unity'},{engine:'kirikiri'}])
  assert.equal(bridge(Profiles.profileFor(other)).naninovelUi,undefined);
});

test('trial and gallery enter the reader while the dialogue window is hidden',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'naninovel-ui-')),child=new EventEmitter(),events=[];
 for(const name of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])
  fs.writeFileSync(path.join(root,name),'synthetic component, never executed');
 child.stdout=new PassThrough();
 child.stdin=new PassThrough();
 const h=new HookNative({native:root,hook:root,logs:root},m=>events.push(m),()=>child,()=>100000);
 h.trace=()=>{};
 h.drawSync=()=>{};
 h.wanted=true;
 h.preferences={hookProfile:'read'};
 h.windowState={bound:true};
 h.profile=Profiles.profileFor(input);
 t.mock.method(HookNative,'syncShippedHook',()=>{});
 t.mock.method(HookNative,'fetchRuntimeDump',()=>{});
 h.start({pid:123,hwnd:'123',name:exe,started:'1795280000000'});
 h.engineDialog=false;
 const hides=[],cleared=[],menu=[];
 h.locateMenu=(slot,text)=>menu.push([slot,text]);
 h.clearChoices=(...args)=>cleared.push(args);
 h.textPath={want:text=>hides.push(text)};
 t.after(async()=>{
  child.stdout.end();
  h.process=null;
  h.textPath=null;
  await h.stop();
  fs.rmSync(root,{recursive:true,force:true});
 });
 const send=(code,text)=>child.stdout.write(JSON.stringify({type:'hookNaninovelUi',code,text})+'\n');
 send(hooks[0],'<link="a"><ruby="ぎろん">議論</ruby>を始めましょう。</link>');
 send(hooks[1],'ここが指摘の根拠です。');
 send(hooks[3],'図鑑の説明です。<br>もう一段あります。');
 send('HMF2@Unity.TextMeshPro:TMPro:TMP_Text:set_text:1:JIT:UNITY','設定');
 send('E'+hooks[0],'選択肢');
 await new Promise(r=>setImmediate(r));
 assert.deepEqual(events.filter(m=>m.receivedText&&m.hookSourceOrigin==='naninovel-ui').map(m=>m.hookSource),[
  '議論を始めましょう。',
  'ここが指摘の根拠です。',
 ],'only debate lines should enter the dialogue reader');
 assert.deepEqual(menu,[['description','図鑑の説明です。\nもう一段あります。']]);
 assert.deepEqual(hides,[],'UI body text must stay out of the replacement path');
 assert.deepEqual(cleared,[],'trial text must preserve the current points of interaction');
 assert.equal(h.state.replacementState,'unverified');
});
