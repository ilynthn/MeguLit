// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {HookNative}=require('../core/hook-native.cjs');
const study=require('../services/study-dialogue.cjs');
const dialogue=[
  ['講義がもう終わった。','The lecture was already over.'],
  ['まだ質問があります。','I still have another question.'],
  ['明日まで待ちましょう。','I will wait until tomorrow.'],
  ['本を返してもらえますか。','Can I have my book back?']
];
const scene={records:[
  ...dialogue.map(([text,en],index)=>({id:'s'+index,index,kind:'narration',lang:'ja',text,langs:{en}})),
  {id:'name',index:4,kind:'speaker-name',lang:'en',text:'The Science Teacher'},
  {id:'button',index:5,kind:'choice',lang:'en',text:'Open the other door'},
  {id:'ui',index:6,kind:'ui',lang:'en',text:'Return to the title screen'},
  {id:'unknown',index:7,kind:'narration',text:'An unidentified language.'}
]};
function create(t,explicit=true) {
  const events=[];
  let now=1e6;
  const hooks=new HookNative({native:__dirname,hook:__dirname},e=>events.push(e),()=>assert.fail('native start'),()=>now);
  clearInterval(hooks.timer);
  hooks.trace=()=>{};
  hooks.pid=12;
  hooks.setScriptModel([scene]);
  const reader={gameId:'sample',active:()=>true,runtime:{launchChoice:{id:'sample',mode:'learn',
    ...(explicit&&{languages:['ja','en']})}},gal:{hooks}};
  study.bind(reader,'demo',hooks.profile);
  const send=text=>{
    now+=4200;
    hooks.source({text,sourceName:'book',sourceCode:'HWN-10'});
    hooks.flushSource();
  };
  t.after(()=>{clearTimeout(hooks.sourceTimer);clearTimeout(hooks.sourceDeadline);});
  return {reader,hooks,send,events};
}
test('four verified English dialogue lines keep the reader active without a Japanese-only warning',t=>{
  const {hooks,send,events}=create(t);
  for(const [,text] of dialogue)send(text+'\n');
  assert.equal(hooks.noJapaneseSource===true,false);
  assert.equal(events.some(e=>e.sourceForeign===true),false);
  assert.deepEqual(events.filter(e=>e.hookSource).map(e=>e.hookSource),dialogue.map(([ja])=>ja));
});
test('the Japanese-only guard remains on for a legacy launch and a wrong stream',t=>{
  const legacy=create(t,false);
  for(const [,text] of dialogue)legacy.send(text);
  assert.equal(legacy.hooks.noJapaneseSource,true);
  const {reader,hooks,send}=create(t);
  for(const text of ['Source Sans Variable Semibold','The Science Teacher','Open the other door','Return to the title screen',
    'An unidentified language.','This sentence is not in this edition.'])assert.equal(hooks.studyBody(text),false);
  for(const text of ['Source Sans Variable Semibold','Return to the title screen','Save the current game'])send(text);
  assert.equal(hooks.noJapaneseSource,true);
  send(dialogue[0][1]);
  assert.equal(hooks.noJapaneseSource,false);
  reader.runtime.launchChoice={...reader.runtime.launchChoice,id:'other'};
  assert.equal(hooks.studyBody(dialogue[0][1]),false);
});
