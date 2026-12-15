// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {profileFor}=require('../core/profiles/index.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const {receive}=require('../core/naninovel-ui-source.cjs');
const voice=require('../services/game-voice.cjs');

const pause='「……」',same='同じ証言です。',next='もう一つの証言です。';
function rig(t,reading=false){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'nani-identity-'));
 t.after(()=>{voice._reset();fs.rmSync(root,{recursive:true,force:true});});
 const exe=path.join(root,'Game.exe'),events=[],writes=[];
 const h=new HookNative({native:root,hook:root,logs:root},m=>{if(m.receivedText)events.push(m);});
 clearInterval(h.timer);
 h.trace=()=>{};
 h.windowState={bound:true};
 h.profile=profileFor({engine:'Unity (Naninovel)',exe,official:{source:{scriptReading:reading},draw:{engineTable:{
  engine:'naninovel',assembly:'Example',namespace:'Trial.UI',uiBody:['Debate.SetText','Debate.AddText']
 }}}});
 h.semanticBinding={id:'naninovel',exe};
 h.textPath={want:text=>writes.push(text)};
 const rows=[
  ['始めます。','A','first'],[pause,'B','b1'],[same,'B','b2'],
  [next,'C','next'],[same,'D','d1'],[pause,'D','d2']
 ].map(([text,speaker,voice],index)=>({index,text,speaker,voice,id:'Trial#'+index,kind:'dialogue',
  command:index===1?'PrintTextModified':'PrintDebateText',...(text===same&&{langs:{en:'Same statement.'}})}));
 const scenes=[{name:'Trial',records:rows}];
 h.setScriptModel(scenes);
 const send=(text,method='SetText')=>receive(h,{code:'HMF2@Example:Trial.UI:Debate:'+method+':1:JIT:UNITY',text});
 const reader={gal:{hooks:h}};
 return {h,reader,events,send,writes,root,scenes};
}

for(const reading of [false,true])test('Naninovel only assigns unique debate neighbors, scriptReading='+reading,t=>{
 const {h,reader,events,send,writes}=rig(t,reading);
 send('始めます。');
 assert.deepEqual([h.state.hookScriptId,h.state.hookSpeaker],['Trial#0','A']);
 const sync=h.scriptSync;
 const cursor=()=>[sync.position,sync.partialAnchor,sync.currentRow.id];
 const anchor=cursor();
 send(pause);
 send('同じ<color=#ffee55>証言</color>です。','AddText');
 assert.deepEqual(events.slice(1).map(m=>[m.hookSource,m.hookScriptId,m.hookSpeaker,m.hookScriptFields.voice,m.hookScriptFields.id]),[
  [pause,'','','unknown','unknown'],[same,'','','unknown','unknown']
 ]);
 assert.deepEqual(h.state.hookSourceColors,[{start:2,end:4,color:'#ffee55'}]);
 assert.deepEqual(cursor(),anchor);
 assert.equal(voice.current(reader,same),null);
 assert.equal(voice.current(reader,next),undefined);
 send(next);
 assert.deepEqual([h.state.hookSource,h.state.hookScriptId,h.state.hookSpeaker],[next,'Trial#3','C']);
 assert.equal(sync.currentRow.id,'Trial#3');
 if(reading)assert.equal(voice.current(reader,next)?.ref,'next');
 assert.deepEqual(writes,[]);
});

test('an unidentified debate statement cannot borrow a recording even when the text index has one',t=>{
 const {root,h,reader,send}=rig(t);
 const ogg=Buffer.concat([Buffer.from('OggS'),Buffer.alloc(40,1)]);
 assert.ok(voice.remember(root,same,ogg,{game:voice.gameKey(root)}));
 assert.ok(voice.find(root,same,reader));
 send(same);
 assert.equal(voice.find(root,same,reader),null);
 assert.equal(voice.voiceState(root,same,reader),null);
 send(next);
 assert.ok(voice.find(root,same,reader));
 assert.equal(h.state.hookSource,next);
});

test('a held debate line is checked against the loaded model, never against a previous occurrence',t=>{
 const {h,send,scenes}=rig(t);
 h.setScriptModel(null);h.semanticPending=true;
 send(same);
 h.setScriptModel(scenes);h.semanticPending=false;
 h.emitSource(...h.semanticHeld);
 assert.deepEqual([h.state.hookSource,h.state.hookScriptId,h.state.hookSpeaker,h.scriptSync.position],[same,'','',-1]);
});

test('a debate redraw stays anonymous and the same text returning to the ordinary route clears the marker',t=>{
 const {h,send,reader,events}=rig(t,true);
 h.emitSource(same,'live','',0,{type:'hookSource',unidentifiedBody:true});
 assert.deepEqual([h.state.hookScriptId,h.state.hookSpeaker],['Trial#2','B']);
 send(same);
 assert.deepEqual([h.state.hookScriptId,h.state.hookSpeaker,voice.current(reader,same)],['','',null]);
 assert.equal(h.scriptSync.currentRow.id,'Trial#2');
 send(same);
 assert.equal(events.length,2);
 send('未登録の操作です。');
 assert.equal(h.state.hookSource,same);
 h.emitSource(same,'live','',0,{type:'hookSource'});
 assert.deepEqual([h.state.hookScriptId,h.state.hookSpeaker,h.state.hookSourceOrigin],['Trial#2','B','live']);
});
test('a localized collision displays the observed words without choosing one translation or moving the cursor',t=>{
 const {h,send,scenes}=rig(t);
 scenes[0].records[4].text='別の日本語です。';
 h.setScriptModel(scenes);
 send('Same statement.');
 assert.deepEqual([h.state.hookSource,h.state.hookScriptId,h.state.hookSpeaker,h.scriptSync.position],
  ['Same statement.','','',-1]);
});

test('a plain packet cannot suppress the normal script take or override a non-body row',t=>{
 const {h,scenes,reader}=rig(t,true);
 scenes[0].records.push({kind:'choice',text:'戻る',index:6,id:'Trial#6'});
 h.setScriptModel(scenes);
 h.emitSource(next,'naninovel-ui','naninovel-ui',0,{unidentifiedBody:true});
 assert.deepEqual([h.state.hookScriptId,h.state.hookSpeaker,voice.current(reader,next)?.ref],['Trial#3','C','next']);
 h.emitSource('戻る','naninovel-ui','naninovel-ui',0,{unidentifiedBody:true});
 assert.equal(h.state.hookSource,next);
});
