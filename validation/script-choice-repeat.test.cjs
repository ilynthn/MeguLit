// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {HookNative} = require('../core/hook-native.cjs');
const {ScriptLineSync} = require('../core/script-line-sync.cjs');

const options = [{text:'山へ',target:'hill'}, {text:'海へ',target:'sea'}];
const labels = ['海へ','山へ'];
const lead = {kind:'narration',text:'最後の電車が出た。'};
const prompt = {kind:'dialogue',speaker:'葵',text:'どうする？'};
const name = {kind:'speaker-name',text:prompt.speaker};
function scene(id, rows, groups=[options]) {
  const choices = groups.map((items,i)=>({id:id+i,after:rows.length-1,options:items}));
  const buttons = choices.flatMap(g=>g.options.map(o=>({...o,kind:'choice',choiceGroup:g.id})));
  const records = [...rows,...buttons].map((row,index)=>({...row,index,id:id+'/'+index}));
  return {records,choices};
}
function reader(t, model) {
  const h = new HookNative({native:__dirname,hook:__dirname},()=>{},()=>{},()=>5000);
  clearInterval(h.timer);
  t.after(()=>clearTimeout(h.choiceTimer));
  h.profile={source:{scriptSemantics:true,scriptReading:true}};
  h.enabled=true;
  h.trace=h.locateChoices=()=>{};
  h.setScriptModel(model);
  return {h,emit:text=>h.emitSource(text,'live','',0,{type:'hookSource'})};
}

const large=[...options,{text:'街へ',target:'town'}];
const small=options.map(o=>({...o,target:'different-'+o.target}));
for(const together of [false,true]){
  test('a split menu keeps all three routes before and after the last packet'+(together?' with a redrawn prompt':''),t=>{
    const {h,emit}=reader(t,[scene('routes',[lead],[large,small])]);
    const shown=()=>h.state.hookChoices?.items.map(o=>[o.text,o.choiceGroup,o.target]);
    const expected=[['山へ','routes0','hill'],['海へ','routes0','sea'],['街へ','routes0','town']];
    emit(lead.text);
    const seq=h.state.hookSequence;
    if (together) {
      emit('街へ');
      assert.deepEqual(shown(),expected);
    }
    emit((together?lead.text+'\n':'')+'山へ\n海へ');
    assert.deepEqual(shown(),expected);
    emit('街へ');
    assert.deepEqual(shown(),expected);
    assert.equal(h.state.hookSequence,seq);
    assert.equal(h.scriptSync.choiceGroup(labels).id,'routes0');
  });
}

test('a repeated prompt cannot select a shorter group when a longer menu still fits the packets',t=>{
  const here=scene('here',[lead,name,prompt,name,prompt],[small]);
  const {h,emit}=reader(t,[here,scene('else',[prompt],[large])]);
  emit(lead.text);emit(prompt.text);emit('山へ\n海へ');
  assert.equal(h.state.hookChoices?.items,undefined);
  assert.equal(h.scriptSync.currentRow.id,'here/2');
});

const other=scene('other',[prompt],[options.map(o=>({...o,target:'other'}))]);
test('a unique lead and matching static labels identify a repeated prompt without advancing the line or choosing its recording', t=>{
  const here=scene('here',[lead,name,{...prompt,voice:'first'},name,{...prompt,voice:'second'}]);
  const {h,emit}=reader(t,[other,here]);
  emit(lead.text);
  emit(prompt.text);
  const before=h.state.hookSequence;
  emit(prompt.text);
  emit(labels.join('\n'));
  assert.deepEqual(h.state.hookChoices?.items.map(o=>[o.text,o.choiceGroup,o.target]),
    [['山へ','here0','hill'],['海へ','here0','sea']]);
  assert.equal(h.state.hookSequence,before);
  assert.equal(h.state.hookSource,prompt.text);
  assert.equal(h.state.hookScriptFields.voice,'unknown');
  assert.equal(h.scriptSync.currentRow.id,'here/2');
  assert.equal(h.scriptSync.choiceGroup(labels),null);
});

test('ambiguous predecessors, interrupted repeats and incomplete observations give no new menu', ()=>{
  function panel(rows, observed=labels, groups=[options], initial=[lead.text], elsewhere=other) {
    const sync = new ScriptLineSync([scene('here',rows,groups),elsewhere]);
    for(const line of [...initial,prompt.text]) sync.observe(line);
    return sync.readingPanel(observed);
  }
  const rows=[lead,name,prompt,name,prompt];
  assert.equal(panel(rows,labels,[options],[]),null);
  assert.equal(panel([{kind:'narration',text:'前の章。'},...rows],labels,[options],['前の章。']),null);
  assert.equal(panel(rows,labels,[options],[lead.text],scene('else',[lead,prompt])),null);
  assert.equal(panel(rows,[labels[0]]),null);
  assert.equal(panel(rows,[labels[0],labels[0]]),null);
  assert.equal(panel(rows,labels,[options,options]),null);
  assert.equal(panel(rows,labels,[[...options,{text:'街へ'}]]),null);
  assert.equal(panel(rows,labels,[options.map(o=>({...o,conditional:true}))]),null);
  assert.equal(panel(rows,labels,[options],[lead.text],scene('else',[prompt],[small.map(o=>({...o,conditional:true}))])),null);
  for (const next of [{...prompt,speaker:'凛'},{...prompt,condition:{at:1}},
      {...prompt,hiddenName:true},{...prompt,text:'どうする ？'}]) {
    assert.equal(panel([lead,name,prompt,name,next]),null);
  }
  for (const between of [{...name,text:'凛'}, {kind:'narration',text:'風が吹いた。'}]) {
    assert.equal(panel([lead,name,prompt,between,prompt]),null);
  }
});
