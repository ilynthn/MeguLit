// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {hxb,ddp2}=require('./helpers/engine-fixtures-f4b.cjs');
const {ScriptLineSync,scriptFields,isBody}=require('../core/script-line-sync.cjs');
const dd=require('../services/original-engines/ddsystem.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}
const bytes=(...xs)=>Buffer.concat(xs.map(x=>typeof x==='number'?Buffer.from([x]):x));

const hex=s=>Buffer.from(s,'hex');
const ptr=n=>{const b=Buffer.alloc(3);b.writeUIntBE(n,0,3);return b;};
const wide=s=>Buffer.from(s+'\0','utf16le');
function script(data){
 const buf=hxb(data);
 buf.write('DDWu');buf.writeUInt16BE(0x0515,12);
 return buf;
}

const literal=s=>bytes(hex('ff0180'),wide(s));
const say=(n,serial)=>bytes(hex('030d36'),literal(['\\n春。','夏\\n昼。','\\n秋。'][n]),literal(n===1?'v2':''),
 hex('ff02'),n,hex('ff020e'),serial>>8,serial&255,hex('ff020d35ff00'));
const option=(s,extended=false)=>bytes(hex('030d32ff020d0c'),literal(s),hex(extended?'ff0201ff0201ff020d09ff00':'ff0201ff00'));
const menu=(a,b)=>bytes(hex('030d32ff020d0bff0201ff00'),option('右へ',true),option('左へ'),
 hex('030d32ff020d0dff002a10ff0002'),ptr(a),ptr(b));
const set=hex('003f03f20140ff');
const image=label=>bytes(hex('030d35ff0206'),literal(label),hex('ff00'));
function sample({delta=0,unknown='',embedded=false}={}){
 const first=say(0,0),second=say(1,501),third=say(2,502);
 // An ENTER argument can encode a complete fake 32/0b menu. Keep both
 // jump destinations in range and the enclosing UTF-16 literal complete.
 const extra=embedded?bytes(hex('030d35ff0206ff0180'),Buffer.alloc(273,0x31)):Buffer.alloc(0);
 const load=bytes(hex('0680'),wide('script'),hex('ff0d0aff00ff0200ff00'));
 const prefix=bytes(first,image('画像。'),load,hex('273f03e80150ff'),ptr(25),hex('261eff0054ff'),ptr(25),hex(unknown),extra);
 const suffix=embedded?hex('0000ff00'):Buffer.alloc(0);
 const left=25+prefix.length+menu(0,0).length+suffix.length;
 const middle=left+set.length,right=middle+second.length,last=right+image('海').length,index=last+third.length;
 const choice=menu(right+delta,left);
 const data=script(bytes(hex('261eff0054ff'),ptr(index),prefix,choice,suffix,set,second,image('海'),third,
  hex('2a10ff0003'),ptr(25),ptr(middle),ptr(last),hex('29000019ff')));
 return {data,left,right,middle,last,embedded:bytes(extra.subarray(9),choice)};
}
function read(t,s){
 const dir=game(t,{'s.dat':ddp2([{data:s.data,pack:true}])});
 const model=dd.semanticScenes?.(dir)?.[0];
 const raw=dd.engine.parse(dd.decryptHxb(s.data));
 return {model,raw};
}

test('DDWu handles variable-only messages, composite names, dynamic menu captions and 32-bit serials',t=>{
 const message=(s,n)=>bytes(hex('030d36'),literal(s),literal(''),hex('ff02'),n,
  hex('ff020f00011170ff0201ff00'));
 const first=message('\\s[_sg040]先生\\n朝、\\s[_sg040]さん。',0),last=message('\\n\\s[_sg040]',1);
 const item=option('\\s[_sg040]の家へ');
 const list=bytes(hex('030d32ff020d0bff0201ff00'),item,hex('030d32ff020d0dff002a10ff0001'));
 const target=25+first.length+list.length+3;
 const data=script(bytes(hex('261eff0054ff'),ptr(target+last.length),first,list,ptr(target),last,
  hex('2a10ff0002'),ptr(25),ptr(target),hex('29000019ff')));
 const {model,raw}=read(t,{data});
 assert.deepEqual(model?.records.map(r=>[r.kind,r.text]),[
  ['dialogue','朝、さん。'],['choice','の家へ'],['template','']]);
 assert.equal(model.records[0].messageSerial,70000);
 assert.equal(model.records[0].speaker,undefined);
 assert.deepEqual(model.records[2].refs,[{start:0,end:0,ref:'_sg040'}]);
 assert.equal(model.choices[0].partial,true);
 const caption=model.choices[0].options[0];
 assert.deepEqual([caption.target,caption.targetKind,caption.refs],[target,'byte',[{start:0,end:0,ref:'_sg040'}]]);
 const sync=new ScriptLineSync([model]);
 assert.equal(scriptFields(sync.observe('朝、林さん。')).speaker,'林先生');
 assert.equal(sync.choiceGroup(['林の家へ']).options[0].text,'林の家へ');
 assert.equal(sync.find('まるで別の文章。',true),null);
 assert.ok(!JSON.stringify(raw).includes('_sg040'));
});

test('DDWu ENTER 36 preserves messageSerial independently from the table index, source offset and last argument',t=>{
 const scenario=sample(),{model,raw}=read(t,scenario);
 assert.deepEqual(model?.records.filter(isBody).map(r=>r.messageSerial),[0,501,502]);
 const fields=model.records.filter(isBody).map(r=>scriptFields(r));
 assert.deepEqual(fields.map(f=>f.lineId),[25,scenario.middle,scenario.last]);
 assert.deepEqual(fields.map(f=>f.messageSerial),[0,501,502]);
 assert.deepEqual([fields[1].speaker,fields[1].voice],['夏','v2']);
 assert.deepEqual([fields[1].colors,fields[1].window,fields[1].read],['unknown','unknown','unknown']);
 assert.deepEqual(raw,{lines:['春。','昼。','秋。'],who:['','夏',''],voices:[null,'v2',null],anchors:[],
  choices:[{after:0,options:['右へ','左へ']}]});
});
test('DDWu keeps dispatch order and leaves assignments at branch destinations separate from the choices',t=>{
 const scenario=sample(),{model}=read(t,scenario);
 // The target starts with an ordinary EVAL. This is not an assignment
 // operand of ENTER 32/0c and can be entered from elsewhere.
 assert.deepEqual(model?.choices[0]?.options,[
  {text:'右へ',target:scenario.right,targetKind:'byte'},
  {text:'左へ',target:scenario.left,targetKind:'byte'},
 ]);
 assert.ok(model.records.filter(r=>r.kind==='choice').every(r=>!r.setExpression));
 for(const delta of [1,9]){
  const bad=read(t,sample({delta}));
  assert.deepEqual(bad.model.choices,[]);
  assert.equal(bad.raw.choices,undefined);
  assert.deepEqual(bad.raw.lines,['春。','昼。','秋。']);
 }
});
test('DDWu walks typed operands, nested arithmetic and table widths before a menu without inheriting a palette definition',t=>{
 // 0F defines a palette resource, 00 assigns a computed value, 2A
 // dispatches on register 0. None is a request to recolor the dialogue.
 const source=sample({unknown:'0f0d25ff0dffff0dffff00ff003f03e801026040ff2a10ff0001000019'});
 const {model}=read(t,source);
 assert.deepEqual(model?.choices[0]?.options.map(o=>o.target),[source.right,source.left]);
 assert.deepEqual(model.records.filter(isBody).map(r=>scriptFields(r).color),['unknown','unknown','unknown']);
});
test('DDWu ignores a complete menu embedded in a resource string and never resynchronizes inside an unknown command',t=>{
 const hidden=sample({embedded:true});
 assert.equal(hidden.embedded.length%2,0);
 for(let i=0;i<hidden.embedded.length;i+=2)assert.notEqual(hidden.embedded.readUInt16LE(i),0);
 for(const sampleData of [hidden,...['7f','ff','030d35ff0101ff00','0050ff'].map(unknown=>sample({unknown}))]){
  const {model,raw}=read(t,sampleData);
  assert.deepEqual(model?.records.map(r=>r.kind),['narration','speaker-name','dialogue','narration']);
  assert.deepEqual(raw.lines,['春。','昼。','秋。']);
  assert.equal(raw.choices,undefined);
 }
});
