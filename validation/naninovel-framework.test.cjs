// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {profileFor}=require('../core/profiles/index.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const {receive}=require('../core/naninovel-ui-source.cjs');

test('an unlisted Naninovel game routes its own UI field to the read-only reader',()=>{
 const input={engine:'Unity (Naninovel)',exe:'ExampleBook.exe'};
 const profile=profileFor(input);
 assert.equal(profile.source.uiTextRoute,'naninovel');
 const bridge=p=>HookNative.prototype.bridgeProfile.call({profile:p});
 assert.equal(bridge(profile).naninovelUi,undefined,'no work-specific fields until declared');
 const declared=profileFor({...input,official:{draw:{engineTable:{engine:'naninovel',assembly:'Example',namespace:'Novel.Views',title:'Entry.Show'}}}});
 const code='HMF2@Example:Novel.Views:Entry:Show:1:JIT:UNITY';
 assert.deepEqual(bridge(declared).naninovelUi,[code]);
 const visible=[];
 const hooks={profile:declared,windowState:{bound:true},stripHookAnnotations:t=>t,locateMenu:(slot,text)=>visible.push([slot,text])};
 receive(hooks,{code,text:'図書室の鍵'});
 receive(hooks,{code:'HMF2@Assembly-CSharp:WitchTrials.Views:WitchBookItemSubjectLabel:SetText:1:JIT:UNITY',text:'別の作品'});
 assert.deepEqual(visible,[['title','図書室の鍵']]);
 assert.equal(profileFor({engine:'unity'}).source.uiTextRoute,null);
});
