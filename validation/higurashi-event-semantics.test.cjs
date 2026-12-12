// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const engine=require('../services/original-engines/higurashi.cjs');
const body=model=>model.records.filter(r=>r.kind==='dialogue'||r.kind==='narration');

test('07th text binds only adjacent ModPlayVoiceLS tracks and keeps their explicit character slots',()=>{
 const source=[
  'OutputLine("<color=#ccc>？？？</color>",NULL,NULL,NULL,Line_ContinueAfterTyping);',
  'ModPlayVoiceLS(4,2,"ps3/s20/02/first",256,TRUE);',
  'OutputLine(NULL,"ただいま。",NULL,"I am home.",Line_WaitForInput);',
  'ModPlayVoiceLS(4,1,"left",128,TRUE); ModPlayVoiceLS(5,3,"right",256,FALSE);',
  'OutputLine(NULL,"おかえり。",NULL,"Welcome home.",Line_Normal);',
  'PlaySE(4,"ps3/s20/02/sfx",128,64); OutputLine(NULL,"足音。",NULL,NULL,Line_Normal);',
  'ModPlayVoiceLS(4,1,"old",128,TRUE); ClearMessage(); OutputLine(NULL,"夜。",NULL,NULL,Line_Normal);',
  'ModPlayVoiceLS(4,1,GetVoice(),128,TRUE); OutputLine(NULL,"また。",NULL,NULL,Line_Normal);',
 ].join('\n');
 const data=Buffer.from(source),rows=body(engine.parse(data,'source').model);
 assert.deepEqual(rows.map(r=>r.voice),['02/first',undefined,undefined,undefined,undefined]);
 assert.equal(rows[0].speaker,'？？？');
 assert.equal(rows[0].voiceOwner,'2');
 assert.deepEqual(rows[0].controls,[{type:'wait',at:5}]);
 assert.deepEqual(rows[1].voiceTracks.map(t=>[t.channel,t.voice,t.voiceOwner,t.volume,t.lipSync]),
  [[4,'left','1',128,true],[5,'right','3',256,false]]);
 assert.ok(body(engine.parse(data,'source',false).model).every(r=>!r.voice&&!r.voiceTracks));
});

test('07th Select follows a verified fade before literal sections and stops at unrelated or computed commands',()=>{
 const script=[
  'Item[0]="海"; Item[1]="山"; Select(2,Item);',
  'FadeBustshot(5,FALSE,0,0,0,0,300,TRUE);',
  'if(LoadValueFromLocalWork(SelectResult)==0){SetGlobalFlag(flag,TRUE);CallSection("sea");}',
  'if(LoadValueFromLocalWork(SelectResult)==1){JumpSection("hill");}',
  'Item[0]="戻る"; Select(1,Item); CallScript("other");',
  'if(LoadValueFromLocalWork(SelectResult)==0){CallSection("unrelated");}',
  'Item[0]="次"; Select(1,Item); if(LoadValueFromLocalWork(SelectResult)==0){CallSection(place);}',
 ].join('\n');
 const model=engine.parse(Buffer.from(script),'source').model;
 assert.deepEqual(model.choices[0].options.map(o=>[o.target,o.targetKind]),[['sea','label'],['hill','label']]);
 assert.deepEqual(model.choices.slice(1).map(c=>c.options[0].target),[undefined,undefined]);
});
test('07th cancels restarted channels and never crosses the end of a branch',()=>{
 const source=[
  'ModPlayVoiceLS(4,1,"old",256,TRUE);ModPlayVoiceLS(5,2,"second",128,TRUE);',
  'ModPlayVoiceLS(4,3,"new",128,TRUE);OutputLine(NULL,"雨だ。",NULL,NULL,Line_Normal);',
  'if(flag){ModPlayVoiceLS(6,2,"branch",128,TRUE);}OutputLine(NULL,"夜だ。",NULL,NULL,Line_Normal);',
 ].join('\n');
 const rows=body(engine.parse(Buffer.from(source),'tracks').model);
 assert.deepEqual(rows[0].voiceTracks?.map(t=>t.voice),['second','new']);
 assert.equal(rows[1].voice,undefined);
});

// MGSC v1 statement offsets are relative to the bytecode. The six-byte
// source line markers precede a statement and are not part of its operands.
const i16=n=>{const b=Buffer.alloc(2);b.writeUInt16LE(n);return b;};
const i32=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};
const join=(...parts)=>Buffer.concat(parts);
const byte=n=>Buffer.from([n]),str=s=>join(byte(Buffer.byteLength(s)),Buffer.from(s));
const int=n=>join(i16(2),i32(n)),bool=n=>join(i16(4),byte(n)),lit=s=>join(i16(3),str(s));
const ptr=(key,n=-1)=>join(i16(5),str(key),int(n),byte(0));
const op=(code,...args)=>join(i16(2),i16(code),...args);
const line=code=>op(code,i16(1),lit('青空だ。'),i16(1),lit('Blue sky.'),int(2));
const voice=(code,name='clip')=>op(code,int(4),int(13),lit(name),int(128),bool(1));
function program(statements){
 let offset=0;const code=[],offsets=[];
 for(const [i,f] of statements.entries()){
  const statement=typeof f==='function'?f(offset):f;
  offsets.push(i32(offset));
  code.push(statement,i16(1),i32(i+1));
  offset+=statement.length+6;
 }
 return join(Buffer.from('MGSC'),i32(1),i32(0),i32(offsets.length),i32(offset),...offsets,...code);
}
for(const [output,audio] of [[16,132],[17,133],[17,149]])test('07th MGSC confirms voice opcode '+audio+' by signature and OutputLine generation',()=>{
 const data=program([
  voice(audio),line(output),voice(audio,'ignored'),op(output+2),line(output),
  op(audio,int(4),int(13),lit('sprite'),lit('left')),line(output),
  voice(output===16?133:132,'other'),line(output),
 ]);
 const rows=body(engine.parse(data,'chapter').model);
 assert.deepEqual(rows.map(r=>r.voice),['clip',undefined,undefined,undefined]);
 assert.equal(rows[0].voiceOwner,'13');
 assert.deepEqual(rows[0].controls,[{type:'wait',at:4}]);
 assert.ok(body(engine.parse(data,'chapter',false).model).every(r=>!r.voice));
 assert.deepEqual(engine.parse(data).lines,Array(4).fill('青空だ。'));
});
function equals(call,key,n){return join(i16(3),i16(8),i16(0),i16(6),i16(call),ptr(key),int(n));}
function labels(offset){
 const test=equals(5,'GLanguage',1);
 const set=(n,s)=>join(i16(5),ptr('Item',n),lit(s));
 const english=join(set(0,'Left'),set(1,'Right')),ja=join(set(0,'左'),set(1,'右'));
 const start=offset+test.length+4+english.length+6;
 return join(test,i32(start),english,i16(6),i32(start+ja.length),ja);
}
function branch(n,target){
 const test=equals(1,'SelectResult',n);
 return offset=>join(test,i32(offset+test.length+4+6+target.length));
}
for(const [output,select] of [[16,24],[17,25],[17,28]])test('07th MGSC recovers Japanese choices from Select '+select+' without inventing a target',()=>{
 const target=op(8,lit('left'));
 const animation=op(58,int(5),bool(0),int(0),int(0),int(0),int(0),int(300),bool(1));
 const data=program([line(output),labels,op(select,int(2),ptr('Item')),...(select===25?[animation]:[]),
  branch(0,target),target,branch(1,op(8,ptr('name'))),op(8,ptr('name')),op(8,lit('unrelated'))]);
 const group=engine.parse(data,'chapter').model.choices[0];
 assert.deepEqual(group?.options.map(o=>[o.text,o.target,o.targetKind]),[['左','left','label'],['右',undefined,undefined]]);
 assert.equal(group.after,0);
});
test('07th MGSC rejects malformed assignments and unresolved Select indices without losing later lines',()=>{
 const bad=off=>{
  const test=equals(5,'GLanguage',1);
  return join(test,i32(off+test.length+4),i16(5),i16(5),byte(127));
 };
 const data=program([line(16),bad,op(24,int(2),ptr('Item')),labels,op(24,int(2),ptr('Item',1)),line(16)]);
 const {model}=engine.parse(data,'chapter');
 assert.deepEqual(model.choices,[]);
 assert.equal(body(model).length,2);
});
