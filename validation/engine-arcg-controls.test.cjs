// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const assert=require('node:assert/strict');
const test=require('node:test');
const {ScriptLineSync,scriptFields}=require('../core/script-line-sync.cjs');
const {engine}=require('../services/original-engines/arcg.cjs');
const {encodeSjis}=require('../services/original-engines/kit.cjs');

const word=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const frame=(op,...args)=>{
 const data=Buffer.concat(args.map(arg=>typeof arg==='string'?encodeSjis(arg+'\0'):arg));
 return Buffer.concat([Buffer.from([data.length+2,op]),data]);
};
const scene=(...ops)=>Buffer.concat([...ops,frame(0x40,Buffer.from([0]))]);
const page=(id,...lines)=>Buffer.concat([frame(7,word(id)),...lines.map(t=>frame(9,t)),frame(10)]);
const read=(bytes,voices)=>engine.parse(bytes,{name:'intro',voices}).model;

test('SCB keeps 26 labels off the page and maps 07 serials and 09 line boundaries in display order',()=>{
 const init=frame(0x4d,Buffer.alloc(3)),label=frame(0x26,'小道');
 const lead=Buffer.concat([init,label,frame(0x23,Buffer.alloc(12),word(4),word(32)),
  frame(0x25,'？？？','P_01'),frame(0x57,Buffer.alloc(2))]);
 const bytes=scene(lead,page(0,'「青空、','　白い雲、','　遠い山。」'),
  frame(7,word(0x12345)),frame(0x25,''),frame(9,'夕暮れ。'),frame(10));
 assert.deepEqual(engine.parse(bytes),{lines:['「青空、　白い雲、　遠い山。」','夕暮れ。'],anchors:[]});
 const model=read(bytes,new Map([['32:4','000086']]));
 assert.deepEqual(model?.sceneLabels,[{at:init.length,command:0x26,text:'小道'}]);
 assert.deepEqual(model.records.map(r=>r.kind),['speaker-name','dialogue','narration']);
 const [,dialogue,narration]=model.records;
 assert.equal(dialogue.lineId,lead.length);
 assert.equal(dialogue.command,7);
 assert.deepEqual([dialogue.messageSerial,narration.messageSerial],[0,0x12345]);
 const shown=scriptFields(dialogue);
 assert.equal(shown.text,'「青空、　白い雲、　遠い山。」');
 assert.deepEqual(shown.controls,[{at:0,type:'page'},{at:4,type:'break'},{at:9,type:'break'}]);
 assert.equal(shown.voice,'000086');
 assert.equal(shown.hiddenName,true);
 assert.deepEqual(shown.face,{id:'P_01'});
 assert.deepEqual(narration.controls,[{at:0,type:'page'}]);
 for(const key of ['face','voice','speaker'])assert.equal(scriptFields(narration)[key],'unknown');
 for(const key of ['voiceOwner','speakerId','size','colors','ruby','effects','window','read','backlog'])
  assert.equal(shown[key],'unknown');
});

test('SCB projects breaks on either side of a renamed slot and never turns a portrait into a speaker ID',()=>{
 const bytes=scene(frame(0x25,'％名％','A_01'),page(7,'夜だ。','％名％の番。'),
  frame(0x25,'％名％','A_02'),frame(0x4d,Buffer.alloc(3)),page(8,'％名％','が帰った。'),
  frame(0x25,'％名％',''),page(9,'％姓％さん、待って。'),page(10,'％名％'));
 const model=read(bytes);
 assert.deepEqual(model?.records.map(r=>r.face?.id),['A_01','A_02',undefined,undefined]);
 const [one,two,three,last]=model.records;
 assert.equal(one.speakerRef,'名');
 assert.equal(one.speaker,undefined);
 assert.equal(one.text,'夜だ。の番。');
 assert.deepEqual(one.refs,[{start:3,end:3,ref:'名'}]);
 assert.deepEqual(three.refs,[{start:0,end:0,ref:'姓'}]);
 assert.equal(last.kind,'template');
 for(const name of ['澪','みずき']){
  const sync=new ScriptLineSync([model]);
  const a=scriptFields(sync.find('夜だ。'+name+'の番。').row);
  const b=scriptFields(sync.find(name+'が帰った。').row);
  assert.equal(a.speaker,name);
  assert.equal(a.speakerId,'unknown');
  assert.deepEqual(a.refs,[{start:3,end:3+name.length,ref:'名',value:name}]);
  assert.deepEqual(a.controls,[{at:0,type:'page'},{at:3,type:'break'}]);
  assert.deepEqual(b.controls,[{at:0,type:'page'},{at:name.length,type:'break'}]);
  assert.equal(scriptFields(sync.find('青野さん、待って。').row).speaker,'unknown');
 }
 assert.equal(two.refs[0].end,0);
});

test('SCB does not assign broken plates, invent wraps inside a character or parse foreign tags',()=>{
 const part=encodeSjis('森');
 const literal='50％ <b>青</b><ruby=もり>森</ruby>\\n';
 const bytes=scene(frame(0x26,'','余分'),frame(0x26,Buffer.from('bad')),
  frame(0x25,'花','P_01'),frame(7,word(1)),frame(9,Buffer.from('bad')),
  page(2,literal),frame(0x25,'春','P_02','extra'),frame(7,word(3)),
  frame(9,Buffer.from([part[0],0])),frame(9,Buffer.from([part[1],0])),frame(10),
  frame(0x25,'秋',Buffer.from('unterminated')),page(4,'朝の％','名％さん。'));
 assert.deepEqual(engine.parse(bytes).lines,[literal,'森','朝の％名％さん。']);
 const model=read(bytes);
 assert.deepEqual(model?.records.map(r=>r.text),[literal,'春','森','朝のさん。']);
 assert.equal(model.sceneLabels,undefined);
 const [first,,middle,last]=model.records;
 assert.equal(first.speaker,undefined);
 assert.equal(first.readings,undefined);
 assert.equal(first.effects,undefined);
 assert.equal(last.speaker,undefined);
 assert.deepEqual(last.refs,[{start:2,end:2,ref:'名'}]);
 for(const row of [first,middle,last]){
  assert.equal(row.face,undefined);
  assert.deepEqual(row.controls,[{at:0,type:'page'}]);
 }
});

test('SCB keeps a joined family and given name on its own page, without guessing either field',()=>{
 // Both lines could match the hook if the first name consumed the greeting.
 // The second page has the longer literal and a single undivided name.
 const bytes=scene(frame(0x25,'秋',''),page(16,'「％姓％、％名％！」'),
  frame(0x25,'％名％',''),page(17,'「おはよう、％姓％％名％','！」'),
  page(18,'では、％姓％　％名％さん。'),page(19,'％姓％％名％。'));
 const model=read(bytes);
 assert.equal(model?.records.at(-1)?.messageSerial,19);
 const sync=new ScriptLineSync([model]);
 const a=scriptFields(sync.observe('「おはよう、青野澪！」'));
 assert.equal(a.messageSerial,17);
 assert.equal(a.speaker,'unknown');
 assert.deepEqual(a.refs,[{ref:'姓',start:6,end:9,joined:true},{ref:'名',start:6,end:9,joined:true}]);
 assert.deepEqual(a.controls,[{type:'page',at:0},{type:'break',at:9}]);
 const b=scriptFields(sync.observe('では、青野　みずきさん。'));
 assert.equal(b.text,'では、青野　みずきさん。');
 assert.deepEqual(b.refs.map(r=>[r.start,r.end,r.joined,r.value]),[[3,9,true,undefined],[3,9,true,undefined]]);
 assert.equal(sync.find('これは関係ない。'),null);
 assert.equal(sync.find('では、春さん。'),null);
 assert.equal(sync.find('では、'+'あ'.repeat(65)+'さん。'),null);
 assert.deepEqual(model.records[2].refs,[{ref:'姓',start:6,end:6},{ref:'名',start:6,end:6}]);
});

test('SCB joined names do not override repeated references or borrow an earlier player name',()=>{
 const model=read(scene(frame(0x25,'％名％',''),page(1,'話して、％名％さん。'),
  frame(0x25,'％名％',''),page(2,'きみは％姓％％名％','なのか。'),
  page(3,'あれは％名％％名％かな。')));
 assert.deepEqual(model?.records.filter(r=>r.command===7).map(r=>r.messageSerial),[1,2,3]);
 const sync=new ScriptLineSync([model]);
 assert.equal(scriptFields(sync.observe('話して、夏さん。')).speaker,'夏');
 const seen=scriptFields(sync.observe('きみは青木秋なのか。'));
 assert.equal(seen.messageSerial,2);
 assert.equal(seen.speaker,'unknown');
 assert.equal(seen.controls.at(-1).at,6);
 assert.equal(sync.find('あれは青木秋かな。'),null);
});
