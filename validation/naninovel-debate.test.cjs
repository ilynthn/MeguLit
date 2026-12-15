// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {profileFor}=require('../core/profiles/index.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const {receive}=require('../core/naninovel-ui-source.cjs');
const {playlist}=require('../services/original-engines/naninovel-rows.cjs');

function reader(t,inlineColors=true){
 const events=[],hooks=new HookNative({},m=>{if(m.receivedText)events.push(m);});
 clearInterval(hooks.timer);
 hooks.trace=()=>{};
 hooks.windowState={bound:true};
 hooks.profile=profileFor({engine:'Unity (Naninovel)',official:{source:{inlineColors},draw:{engineTable:{
  engine:'naninovel',assembly:'Example',namespace:'Novel.Views',uiBody:['Debate.SetText','Debate.AddText']
 }}}});
 const hidden=[];
 // Record attempts outside HookNative, which catches text-path exceptions.
 hooks.textPath={want:text=>hidden.push(text)};
 t.after(()=>assert.deepEqual(hidden,[]));
 const send=(text,method='SetText')=>receive(hooks,{
  code:'HMF2@Example:Novel.Views:Debate:'+method+':1:JIT:UNITY',text
 });
 return {hooks,events,send};
}

test('Naninovel debate setters retain keyword ink without a bundled script and reset it on the next statement',t=>{
 const {events,send}=reader(t);
 send('　その<link="x"><color=#ff3311><ruby=しょうげん>証言</ruby></color></link>だ！');
 send('鍵は<#55AAFF>机</color>の上だ。','AddText');
 send('次の発言です。');
 assert.deepEqual(events.map(m=>[m.hookSource,m.hookSourceColors]),[
  ['その証言だ！',[{start:2,end:4,color:'#ff3311'}]],
  ['鍵は机の上だ。',[{start:2,end:3,color:'#55aaff'}]],
  ['次の発言です。',[]]
 ]);
});

test('Naninovel debate does not infer a speaker, position or button from rich text',t=>{
 const {events,send}=reader(t,false);
 send('<color=#ff3311>反論する！</color>');
 send('「……」');
 send('OK');
 send('時間切れ','Other');
 assert.deepEqual(events.map(m=>[m.hookSource,m.hookSpeaker,m.hookSourceColors,m.hookChoices,m.hookScriptId]),
  [['反論する！','',undefined,undefined,undefined]]);
});

test('PrintDebateText accepts a script-confirmed pause and localized line, leaving controls and choices alone',t=>{
 const {hooks,events,send}=reader(t);
 const param=value=>({hasValue:1,value}),text=value=>param({parts:[{text:value}]});
 const refs=[
  ['PrintDebateText',{Text:text('「……」'),ScenePosition:param([70,50]),PrinterId:param('Left')}],
  ['PrintDebateText',{Text:param({parts:[{id:'proof'}]}),AuthorId:param('A')}],
  ['AddChoice',{ChoiceSummary:text('NO')}],
  ['ShowToastUI',{Text:text('TIME')}]
 ].map(([op,data],rid)=>({rid,type:{class:op},data:{...data,indent:0,playbackSpot:{lineIndex:10,inlineIndex:rid}}}));
 const asset={path:'Trial',textMap:{idToText:{keys:['proof'],values:['その<color=#ed5533><b>証拠</b></color>は？']}},
  references:{RefIds:refs},playlist:{commands:refs.map(({rid})=>({rid}))},lines:[]};
 const locales=[{lang:'en',blocks:new Map([['proof',{dst:['What evidence?']}]])}];
 const detailed=playlist(asset,locales);
 assert.deepEqual(detailed.records[0].window,{id:'Left',x:70,y:50,unit:'unknown'});
 assert.deepEqual(detailed.records.find(r=>r.speaker==='A'&&r.kind==='dialogue').effects,
  [{type:'bold',value:'true',start:2,end:4}]);
 hooks.setScriptModel([playlist(asset,locales,{live:true})]);
 send('「……」');
 send('What evidence?','AddText');
 send('NO');send('TIME');send('「！？」');send('99');
 assert.deepEqual(events.map(m=>[m.hookScriptId,m.hookSourceKind,m.hookSource,m.hookSpeaker,m.hookSourceColors||[]]),[
  ['Trial#10.0','dialogue','「……」','',[]],
  ['Trial#10.1','dialogue','その証拠は？','A',[{start:2,end:4,color:'#ed5533'}]]
 ]);
});
