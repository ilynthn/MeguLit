// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {sjis,u16,u32,ai5Mes,ai5Code}=require('./helpers/engine-fixtures-f4a.cjs');
const reader=id=>require('../services/original-engines/'+id+'.cjs');
const fields=r=>require('../core/script-line-sync.cjs').scriptFields(r);
function scene(t,id,file,bytes){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'s1-opcodes-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.writeFileSync(path.join(dir,file),bytes);
 const models=reader(id).semanticScenes?.(dir);
 assert.ok(models,id+' instruction reader missing');
 return models[0];
}

for(const variant of ['Silky','AI6WIN'])test(variant+' joins text only across an explicit line break',t=>{
 const early=variant==='Silky',nl=early?0x1c:0x1b;
 const bytes=Buffer.concat([u32(1),u32(0),...(early?[u32(0)]:[]),
  Buffer.from([0x0b]),sjis('上'),Buffer.from([0,nl,0,0x0b]),sjis('下'),
  Buffer.from([0,0x33]),sjis('画像'),Buffer.from([0,0x0b]),sjis('続き'),Buffer.from([0,0])]);
 const m=scene(t,'silky','s.mes',bytes);
 assert.deepEqual(m.records.map(r=>r.text),['上\n下','続き']);
 assert.deepEqual(fields(m.records[0]).controls,[{at:1,type:'break'}]);
 // In the AI6 case the legacy index accepts the short first line as a
 // Silky header offset. Only the opt-in command reader disambiguates it.
 assert.deepEqual(reader('silky').parse(bytes).lines,early?['上','下','画像','続き']:['画像','続き']);
});

test('AI5WIN uses literal SYS arguments for colour, wait, clear and cursor reset',t=>{
 const palette=n=>[0x0d,{c:[23]},{v:[{c:[n]}]}],wait=[0x0d,{c:[11]},{v:[]}];
 const clear=[0x0d,{c:[10]},{v:[{c:[2]},...[5,6,7,8].map(n=>({c:[n,0xa0,0]}))]}];
 const home=[7,{c:[9]},{b:0},{c:[5,0xa0,0]},{g:[[6,0xa0,0]]}];
 for(const v of [1,2]){
  const bytes=ai5Mes(ai5Code([palette(3),[1,{s:'紫色'}],[0x13,{b:0}],palette(5),[1,{s:'青'}],wait,clear,home,
   [2,{s:'設定'}],[0x0e,{v:[{s:'背景'},{c:[0xf2,0x0d,11,255,0]}]}],
   [0x0d,{c:[23]},{v:[{c:[0x80,1]}]}],[1,{s:'空'}],[0x13,{b:0}],wait,
   [0x0d,{c:[10]},{v:[{c:[2]}]}],[1,{s:'風'}],clear,[0]]),v);
  const m=scene(t,'silky','s.mes',bytes);
  assert.deepEqual(m.records.map(r=>r.text),['紫色\n青','設定','空','風']);
  const [first,system,third,last]=m.records.map(fields);
  assert.deepEqual(first.effects,[{type:'palette',value:'3',start:0,end:2},{type:'palette',value:'5',start:3,end:4}]);
  assert.deepEqual(first.controls.map(c=>[c.type,c.at]),[['break',2],['wait',4],['clear',4],['page',4]]);
  assert.equal(system.kind,'system');
  assert.equal(third.effects,'unknown');
  assert.deepEqual(third.controls,[{type:'wait',at:1}]);
  assert.deepEqual(last.controls,[{type:'clear',at:1}]);
  assert.deepEqual(reader('silky').parse(bytes).lines,['紫色','青','設定','空','風']);
 }
});
