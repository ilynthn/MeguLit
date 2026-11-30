// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {choiceReplay}=require('./helpers/choice-idle.cjs');

for(const engine of ['Naninovel','SiglusEngine4'])test(engine+' keeps stationary choices without repeating capture',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {commands}=await choiceReplay(t,engine,()=>t.mock.timers.tick(450));
 const requests=()=>commands.filter(m=>m.type==='choiceLocate'&&m.options?.length).length;
 const initial=requests();assert.ok(initial>0);
 for(const ms of [2000,4000,6000]){
  t.mock.timers.tick(ms);
  assert.equal(requests(),initial,'unchanged buttons must not request another screenshot');
 }
});
