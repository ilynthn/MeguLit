// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const legacy=require('../services/original-engines/makers.cjs').ENGINES.clickteam;
const file=path.join(__dirname,'../services/original-engines/clickteam.cjs');
const reader=fs.existsSync(file)?require(file):legacy;
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}

const zlib=require('node:zlib');
const u16=n=>{const b=Buffer.alloc(2);b.writeUInt16LE(n&65535);return b;};
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n>>>0);return b;};
const cat=(...parts)=>Buffer.concat(parts);
const wide=s=>Buffer.from(s+'\0','utf16le');
function chunk(id,raw,flags=0){
 let body=raw;
 if(flags===1){
  const packed=zlib.deflateSync(raw);
  body=cat(u32(raw.length),u32(packed.length),packed);
 }
 return cat(u16(id),u16(flags),u32(body.length),body);
}
const end=chunk(0x7f7f,Buffer.alloc(0));
function object(id,type,lines){
 const paragraphs=lines.map(([s,flags=0])=>cat(u16(1),u16(flags),Buffer.of(10,20,30,0),wide(s)));
 let pos=16+4*lines.length;
 const offsets=paragraphs.map(b=>{const offset=pos;pos+=b.length;return u32(offset);});
 const text=cat(u32(pos),u32(180),u32(70),u32(lines.length),...offsets,...paragraphs);
 const props=Buffer.alloc(62);
 props.writeUInt32LE(props.length+text.length);
 props.writeInt16LE(props.length,36);
 props.write('TEXT',46);
 return cat(chunk(0x4444,cat(u16(id),u16(type),Buffer.alloc(12))),chunk(0x4446,cat(props,text)),end);
}
function param(code,data){return cat(u16(4+data.length),u16(code),data);}
function literal(code,value){return cat(u16(-1),u16(code),u16(6+value.length),value);}
const expr=(code,...parts)=>param(code,cat(u16(0),...parts,u32(0)));
const number=n=>expr(22,literal(0,u32(n)));
const say=(s,unicode=true)=>expr(45,literal(3,unicode?wide(s):cat(sjis(s),Buffer.of(0))));
function pos(id,x,y,parent=0xffff){
 return param(9,cat(u16(parent),u16(0),u16(x),u16(y),Buffer.alloc(14),u16(0),u16(id)));
}
function action(type,id,op,...args){
 const data=cat(u16(type),u16(op),u16(id),u16(0),Buffer.of(0,0,args.length,0),
  op<0?u16(42):Buffer.alloc(0),...args);
 return cat(u16(data.length+2),data);
}
const textAction=(id,op,...args)=>action(3,id,op,...args);
function group(actions,conditions=[],build=285){
 const data=cat(Buffer.of(conditions.length,actions.length),Buffer.alloc(build>=284?12:10),...conditions,...actions);
 return cat(u16(-data.length-2),data);
}
function ccn(groups,{build=285,unicode=true,objects=[],eventsFlag=1,close=true}={}){
 const payload=cat(...groups);
 const events=cat(Buffer.from('ER>>'),Buffer.alloc(42),Buffer.from('ERes'),u32(payload.length),
  Buffer.from('ERev'),u32(payload.length),payload,Buffer.from('<<ER'));
 const frame=cat(chunk(0x3335,wide('ステージ表示名。')),chunk(0x333d,events,eventsFlag),close?end:Buffer.alloc(0));
 return cat(Buffer.from(unicode?'PAMU':'PAME'),u16(0x302),u16(0),u32(0),u32(build),
  chunk(0x2229,cat(u32(objects.length),...objects)),chunk(0x3333,frame),end);
}

test('Clickteam text object actions select their paragraph and coordinates without importing other resources',t=>{
 const obj=object(7,3,[['未使用の段落です。'],['中央に表示。\r\n次の行。',1],['右に表示。',2]]);
 const b=ccn([group([
  textAction(7,81,pos(7,12,35),param(31,u16(1))),
  textAction(7,83,param(24,Buffer.of(255,50,1,0))),textAction(7,52,number(1)),
  textAction(7,84,number(3)),
  textAction(7,81,pos(7,5,6,1),param(31,u16(1)))
 ])],{objects:[obj]});
 const dir=game(t,{'sample.ccn':b}),before=legacy.parse(b);
 const rows=reader.semanticScenes?.(dir)?.flatMap(s=>s.records)??[];
 assert.deepEqual(rows.map(r=>r.text),['中央に表示。\n次の行。','右に表示。','中央に表示。\n次の行。']);
 assert.deepEqual(rows[0].window,{x:12,y:35,w:180,h:70});
 assert.equal(rows[0].align,'center');
 assert.equal(rows[0].colors[0].color,'#0a141e');
 assert.equal(rows[1].align,'right');
 assert.equal(rows[1].colors[0].color,'#0a141e');
 assert.equal(scriptFields(rows[1]).effects,'unknown');
 assert.deepEqual(rows[2].window,{w:180,h:70});
 assert.ok(rows.every(r=>r.role==='draw'&&!isBody(r)));
 assert.equal(require('../services/script-model.cjs').read(dir,path.join(dir,'test.exe'),'clickteam'),null);
 assert.deepEqual(legacy.parse(b),before);
 assert.deepEqual(reader.semanticSources(dir),legacy.sources(dir));
});

test('Clickteam fixed 3/88 EXPSTRING operands are frame-local, with colour, size, emphasis and object position',t=>{
 const build=283;
 const b=ccn([group([
  textAction(8,83,param(24,Buffer.of(255,100,4,0))),
  textAction(8,2,number(42),number(-3)),
  textAction(8,51,number(22),number(0)),textAction(8,52,number(1)),
  textAction(8,88,say('初めの文です。',false)),textAction(9,88,say('別の文字列です。',false))
 ],[],build),group([textAction(8,88,say('次のイベント。',false))],[],build)],{build,unicode:false,close:false});
 const dir=game(t,{'sample.ccn':b});
 const rows=reader.semanticScenes?.(dir)?.flatMap(s=>s.records)??[];
 assert.deepEqual(rows.map(r=>r.text),['初めの文です。','別の文字列です。','次のイベント。']);
 assert.deepEqual(rows[0].colors,[{start:0,end:7,color:'#ff6404'}]);
 assert.deepEqual(rows[0].effects,[{start:0,end:7,type:'bold',value:'true'}]);
 assert.equal(rows[0].size,22);
 assert.deepEqual(rows[0].window,{x:42,y:-3});
 assert.equal(scriptFields(rows[1]).colors,'unknown');
 assert.equal(scriptFields(rows[2]).colors,'unknown');
});

test('Clickteam question answers retain one-based selection and response conditions, not a unique jump',t=>{
 const question=object(5,4,[['どちらに進む？'],['東へ',256],['西へ']]);
 const dir=game(t,{'sample.ccn':ccn([
  group([action(4,5,80,pos(5,20,70))]),
  group([textAction(1,88,say('西へ向かう。'))],[action(4,5,-83,number(2))])
 ],{objects:[question]})});
 const scene=reader.semanticScenes?.(dir)?.[0];
 assert.deepEqual(scene?.records.map(r=>r.kind),['system','choice','choice','unknown']);
 assert.equal(scene.records[0].text,'どちらに進む？');
 assert.deepEqual(scene.choices[0].options.map(o=>[o.text,o.selection,o.target]),[['東へ',1,undefined],['西へ',2,undefined]]);
 const match=scene.records[3].condition;
 assert.ok(match.at>0);
 assert.deepEqual([match.object,match.code,match.selection],[5,-83,2]);
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'demo.exe');
 assert.equal(scripts.backend(exe,'clickteam'),'clickteam');
 const saved=scripts.read(dir,exe,'clickteam');
 assert.deepEqual(saved.flatMap(s=>s.records),scene.records);
 assert.deepEqual(scripts.read(dir,exe,'clickteam'),JSON.parse(JSON.stringify(saved)));
});

test('Clickteam rejects encrypted events, truncated groups, other object types and nonliteral expression lists',t=>{
 const valid=group([
  action(2,7,88,say('テキスト以外。')),
  textAction(7,88,expr(45,literal(3,wide('一部だけ。')),literal(0,u32(99)))),
  textAction(7,88,say('有効な一文。'))
 ]);
 const broken=Buffer.from(valid);
 broken.writeInt16LE(-valid.length+1);
 const dir=game(t,{'a.ccn':ccn([valid]),'b.ccn':ccn([valid],{eventsFlag:2}),'c.ccn':ccn([broken])});
 assert.deepEqual(reader.semanticScenes?.(dir)?.flatMap(s=>s.records.map(r=>r.text)),['有効な一文。']);
});
