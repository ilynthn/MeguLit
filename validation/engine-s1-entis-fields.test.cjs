// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const entis=require('../services/original-engines/entis.cjs');
const {csx}=require('./helpers/engine-fixtures-c.cjs');
const bytes=(...v)=>Buffer.from(v);
const int=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};
const wide=s=>Buffer.concat([int(s.length),Buffer.from(s,'utf16le')]);
const load=(s,mode=0)=>Buffer.concat([bytes(2,mode,6),wide(s)]);
const number=n=>Buffer.concat([bytes(2,0,4),int(n)]);
const call=(name,n)=>Buffer.concat([bytes(8,5),int(n),wide(name),bytes(1)]);
const talk=(name,voice)=>Buffer.concat([load(name),load(voice),call('Talk',2)]);
const say=s=>Buffer.concat([load(s),call('Mess',1)]);
function image(...parts){
 const code=Buffer.concat(parts);
 return Buffer.concat([csx([]).subarray(0,64),Buffer.from('image   '),int(code.length),int(0),code]);
}
function parse(data){
 if(entis.semanticImage)return entis.semanticImage(data,'chapter.csx');
 // The old physical reader is the only available reader on the PR base.
 return {records:entis.parse(data).lines.map(text=>({text}))};
}

test('Cotopha applies a complete authored font prefix before measuring ruby, slots and page controls',()=>{
 const data=image(talk('？？？','v100'),say('\\s;36:\\h;38:\\b'),say('\\ni\\f;Serif:🌸\\r;駅;えき:'),
  load('hero',5),call('Mess',1),say('\\n:だよ。'),number(10),call('HitretNewPage',1));
 const [{text:name},row]=parse(data).records;
 assert.equal(row?.text,'🌸駅\nだよ。');
 assert.equal(name,'？？？');assert.equal(row.voice,'v100');assert.equal(row.voiceOwner,undefined);
 assert.equal(row.size,36);
 assert.deepEqual(row.effects.map(e=>[e.type,e.value,e.start,e.end]),[
  ['bold','true',0,7],['italic','false',0,7],['lineHeight','38',0,7],['font','Serif',0,7]]);
 assert.deepEqual(row.readings,[{start:2,end:3,reading:'えき'}]);
 assert.deepEqual(row.refs,[{start:3,end:3,ref:'hero'}]);
 assert.deepEqual(row.controls,[{type:'wait',at:7},{type:'page',at:7}]);
});

test('Cotopha relative sizing keeps the signed operand and partial font syntax remains literal',()=>{
 const data=image(talk('地の文',''),say('\\s;-3:\\h;+2:\\nb\\i\\f:夜明け'),call('WaitKey',0),
  talk('地の文',''),say('\\s;36: incomplete'),call('WaitKey',0),
  talk('地の文',''),say('\\s;36:\\h:\\nb\\ni\\f;broken'));
 const [relative,literal,bad]=parse(data).records;
 assert.equal(relative.text,'夜明け');assert.equal(relative.size,undefined);
 assert.deepEqual(relative.effects.map(e=>[e.type,e.value]),[
  ['bold','false'],['italic','true'],['size','-3'],['lineHeight','+2']]);
 assert.equal(literal.text,'\\s;36: incomplete');assert.equal(literal.effects,undefined);
 assert.equal(bad.text,'\\s;36:\\h:\\nb\\ni\\f;broken');assert.equal(bad.size,undefined);
});

test('Cotopha StartSelect groups styles and repeated values without inventing a target',()=>{
 const data=image(talk('地の文',''),say('どちら？'),call('WaitKey',0),
  load('\\s;23:\\h:\\nb\\ni\\f:\\r;山;やま:へ'),number(0),call('AddSelect',2),
  load('海へ'),number(0),call('AddSelect',2),call('StartSelect',0));
 const scene=parse(data);
 assert.deepEqual(scene.choices?.[0]?.options.map(o=>[o.text,o.selection,o.target]),
  [['山へ',0,undefined],['海へ',0,undefined]]);
 assert.equal(scene.choices[0].after,0);
 assert.equal(scene.records[1].size,23);assert.deepEqual(scene.records[1].readings,[{start:0,end:1,reading:'やま'}]);
});

test('Cotopha Free discards loads and an exception marker cannot create an opcode',()=>{
 const invalid=image(load('偽名'),bytes(1),load('fake'),bytes(1),call('Talk',2),
  load('捨てる文'),bytes(1),call('Mess',1));
 assert.deepEqual(parse(invalid).records,[]);
 const data=image(bytes(8,0),int(0),wide('@CATCH'),bytes(0xfe,0x02),
  talk('葵','v9'),say('そのまま。'),call('WaitKey',0),
  load('hero',5),call('Mess',1));
 const m=parse(data);
 assert.deepEqual(m.records.map(r=>[r.kind,r.text]),[['speaker-name','葵'],['dialogue','そのまま。'],['template','']]);
 assert.deepEqual(m.records[2].refs,[{start:0,end:0,ref:'hero'}]);
});

test('Cotopha forward, backward and catch entries do not inherit fall-through speakers or arguments',()=>{
 const plate=talk('前の人','previous'),text=say('合流点。');
 const incoming=image(bytes(6),int(plate.length),plate,text);
 const backwards=image(plate,text,bytes(7,0),int(-text.length-6));
 const handler=image(bytes(4),wide('guard'),int(-1),bytes(0),int(plate.length),plate,text);
 for(const data of [incoming,backwards,handler]){
  const scene=parse(data);
  assert.deepEqual(scene.records.map(r=>[r.kind,r.role,r.text,r.speaker,r.voice]),
   [['unknown','body','合流点。',undefined,undefined]]);
 }
 assert.equal(parse(image(bytes(6),int(1),plate,text)),null);
 assert.equal(parse(image(plate,text,bytes(7,1),int(-99999))),null);
});
