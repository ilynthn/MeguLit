// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {HookNative} = require('../core/hook-native.cjs');
const {profileFor} = require('../core/profiles/index.cjs');

// The observed side stream carries both button labels as one packet, then
// redraws single buttons on hover. Use synthetic labels and no game data.
const labels = ['　１、去图书馆','　２、到河边'];
const joined = labels.join('');
function fixture(t,{enabled=true,body='今天去哪儿？',filters=[],engine='nscripter'}={}) {
  const h = new HookNative({native:__dirname,hook:__dirname},()=>{},()=>{},()=>5000);
  clearInterval(h.timer);
  t.after(()=>clearTimeout(h.choiceTimer));
  h.trace=()=>{};
  h.enabled=true;
  h.profile=profileFor({engine,officialGame:{
    source:{scriptReading:true},choice:{scriptOptionsAfterLine:enabled,filters}
  }});
  h.dialogueHook='TextOutA';
  const options=labels.map((text,index)=>({text,target:'*path'+index}));
  h.setScriptModel([{name:'scene',records:[{id:'line',index:0,kind:'narration',text:body}],
    choices:[{id:'paths',after:0,options}]}]);
  h.scriptSync.observe(body);
  const requests=[];
  h.locateChoices=items=>requests.push(items);
  h.artCandidate=()=>assert.fail('a dialogue callback must stay out of art text');
  const send=text=>h.auxText({type:'hookAuxText',sourceName:'TextOutA',role:0,text});
  return {h,requests,send};
}

test('同名旁路完整给出脚本中的一组按钮，只请求一次定位，不猜坐标',t=>{
  const {h,requests,send}=fixture(t);
  send(joined);
  send(joined);
  send(labels[1]);
  assert.deepEqual(requests,[labels]);
  assert.equal(h.state.hookChoices.geometryPending,true);
  assert.deepEqual(h.state.hookChoices.items.map(i=>[i.text,i.target,i.box]),[
    [labels[0],'*path0',undefined],[labels[1],'*path1',undefined]
  ]);
  assert.equal(h.scriptSync.position,0);
});

test('同名正文、悬停、拼接、重绘、被过滤或禁用的选项仍然忽略',t=>{
  for(const [params,packets] of [
    [{},['今天去哪儿？','楷体',...labels,labels.slice().reverse().join(''),joined+joined,'今天去哪儿？'+joined]],
    [{engine:'KiriKiri',body:joined},[joined]],
    [{enabled:false},[joined]],
    [{filters:['图书馆']},[joined]]
  ]){
    const {h,requests,send}=fixture(t,params);
    packets.forEach(send);
    assert.deepEqual(requests,[]);
    assert.equal(!!h.state.hookChoices,false);
    assert.equal(h.scriptSync.position,0);
    assert.equal(h.lastAuxText==null,true);
  }
});

test('同名旁路保留当前正文、原生回看与专用页面重绘的过滤',t=>{
  for(const state of ['current','history','redraw','ambiguous']){
    const {h,requests,send}=fixture(t);
    if(state==='current')h.lastSource=joined;
    if(state==='history')h.nativeLog={active:true};
    if(state==='redraw')h.higurashiInput={serial:h.serial};
    if(state==='ambiguous'){
      const group=h.scriptSync.groups[0];
      h.scriptSync.position=-1;
      h.scriptSync.groups.push({...group,id:'other',after:8});
    }
    send(joined);
    assert.deepEqual(requests,[]);
    assert.equal(!!h.state.hookChoices,false);
  }
});
