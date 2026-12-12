// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {u16,u32}=require('./helpers/engine-fixtures-f4a.cjs');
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

const {gsc}=require('./helpers/engine-fixtures-a.cjs');
const op=(code,...values)=>Buffer.concat([u16(code),...values.map(u32)]);
const msg=(name,text,voice=0)=>op(0x51,0,voice,0,0,name,text,0);
function legacy(strings,commands){
 const full=gsc(strings,{commands});
 const data=Buffer.concat([full.subarray(0,28),full.subarray(36)]);
 data.writeUInt32LE(data.length);
 data.writeUInt32LE(28,4);
 return data;
}

test('codeX uses active box and literal style commands, with distinct name and body rectangles',t=>{
 const code=Buffer.concat([
  op(0x5a,2,100,400),op(0x5b,2,20,30,660,120),op(0x6a,2,10,5,140,20),
  op(0x5f,2,1),op(0x60,2,26),op(0x62,2,2),op(0x2a,2,1),
  msg(4,2,85891),op(0x52,0,0,0,0,1,0),op(0x53,2),
  op(0x42,222,0,0,0),msg(0,3),op(0x42,333,0,0,0),op(0x43,0),msg(0,3),
  op(0x60,2,0x10002),op(0x5b,2,9,0x10001,300,200),msg(0,3)]);
 const strings=['背景画像','^N空[そら]^i！^i','^m^cr^b|雪山[ゆきやま]^b^cwだ','雪が降る。','？？？'];
 const data=gsc(strings,{commands:code}),m=scene(t,'liar','s.gsc',data);
 assert.deepEqual(m.records.map(r=>r.text),['？？？','雪山だ\n空！','雪が降る。','雪が降る。','雪が降る。']);
 const [plate,say,narr,off,variable]=m.records.map(fields);
 assert.equal(say.kind,'dialogue');assert.equal(say.hiddenName,true);
 assert.equal(say.voice,'85891');assert.equal(say.voiceOwner,'unknown');
 assert.deepEqual(plate.window,{id:2,x:110,y:405,w:140,h:20});
 assert.deepEqual(say.window,{id:2,x:120,y:430,w:660,h:120});
 assert.equal(say.layout,'unknown');assert.equal(say.size,26);assert.equal(say.align,'center');
 assert.deepEqual(say.ruby,[['雪山','ゆきやま'],['空','そら']]);
 assert.deepEqual(say.readings,[{start:0,end:2,reading:'ゆきやま'},{start:4,end:5,reading:'そら'}]);
 assert.deepEqual(say.effects,[{type:'bold',value:'true',start:0,end:2},{type:'italic',value:'true',start:5,end:6}]);
 assert.deepEqual(say.colors,[{start:0,end:2,color:'#b73333'},{start:2,end:6,color:'#ffffff'}]);
 assert.deepEqual(say.controls,[{at:3,type:'break'},{at:6,type:'clear'}]);
 assert.equal(narr.kind,'narration');assert.equal(narr.voice,'222');assert.equal(narr.align,'right');
 assert.equal(narr.speaker,'unknown');assert.equal(off.voice,'unknown');assert.equal(variable.size,'unknown');
 assert.deepEqual(variable.window,{id:2,x:100,y:400});
 assert.equal(reader('liar').parse(data).lines[0],'背景画像');
});

test('codeX legacy expression references remain unknown while short SELECT maps prompt and valid targets',t=>{
 const menu=Buffer.alloc(48);
 menu.writeUInt16LE(0x0e);menu.writeUInt16LE(2,2);menu.writeInt32LE(4,4);
 menu.writeInt32LE(108,8);menu.writeInt32LE(139,12);
 menu.writeInt32LE(5,28);menu.writeInt32LE(6,32);
 const data=legacy(['背景','花','晴れ','雨','どこへ？','|花畑[はなばたけ]へ','帰宅'],Buffer.concat([
  msg(1,2,18),msg(0,3,0x10001),menu,msg(0,2),msg(0,3)]));
 const m=scene(t,'liar','s.gsc',data);
 assert.deepEqual(m.records.map(r=>r.text),['花','晴れ','雨','どこへ？','花畑へ','帰宅','晴れ','雨']);
 assert.equal(m.records[1].voice,'18');assert.equal(fields(m.records[2]).voice,'unknown');
 assert.equal(m.records[3].role,'prompt');assert.equal(m.records[3].kind,'ui');
 assert.deepEqual(m.records[4].readings,[{start:0,end:2,reading:'はなばたけ'}]);
 assert.equal(m.choices[0].after,2);
 assert.deepEqual(m.choices[0].options.map(o=>[o.targetKind,o.target]),[['byte',136],[undefined,undefined]]);
});

// Cotopha declarations and ExCall use the same wide literals as the
// original fixture builder, with different modes and argument order.
const {csx}=require('./helpers/engine-fixtures-c.cjs');
const byte=(...values)=>Buffer.from(values);
const wide=s=>Buffer.concat([u32(s.length),Buffer.from(s,'utf16le')]);
const load=(s,mode=0)=>Buffer.concat([byte(2,mode,6),wide(s)]);
const call=(fn,n)=>Buffer.concat([byte(8,5),u32(n),wide(fn)]);
const ex=(fn,n)=>Buffer.concat([byte(0x11),u32(n),byte(0,6),wide(fn)]);
function image(parts){
 const body=Buffer.concat(parts);
 return Buffer.concat([csx([]).subarray(0,64),Buffer.from('image   '),u32(body.length),u32(0),body]);
}

test('Entis walks declarations and literal calls, keeping titles and variable names out of dialogue',t=>{
 const fake=Buffer.concat([load('偽の台詞'),call('Mess',1),byte(1)]);
 const sig=Buffer.concat([byte(4),wide('start'),u32(1),byte(6),u32(fake.length/2),fake]);
 const data=image([
  sig,load('第一章'),call('SceneTitle',1),call('ClearScreen',0),
  load('actor',5),load('vc011'),call('Talk',2),
  load('「'),ex('Mess',1),load('actor',5),call('Mess',1),load('、雪だよ」'),call('Mess',1),ex('WaitKey',0),
  load('地の文'),load(''),ex('Talk',2),load('朝になった。'),call('Mess',1),byte(5),
 ]);
 const m=scene(t,'entis','s.csx',data);
 assert.deepEqual(m.records.map(r=>[r.kind,r.text]),[['title','第一章'],['dialogue','「、雪だよ」'],['narration','朝になった。']]);
 const first=fields(m.records[1]);
 assert.equal(first.speaker,'unknown');assert.equal(first.speakerRef,'actor');
 assert.equal(first.voice,'vc011');assert.equal(first.voiceOwner,'unknown');
 assert.deepEqual(first.refs,[{start:1,end:1,ref:'actor'}]);
 assert.equal(first.pageControl,'ClearScreen');
 assert.deepEqual(first.controls,[{at:first.text.length,type:'wait'}]);
 assert.equal(fields(m.records[2]).voice,'unknown');
});

test('Entis does not borrow stale arguments across calls, branches, truncated loads or unsupported opcodes',t=>{
 const parts=[load('公園'),byte(2,0,4),u32(8),call('AddSelect',2),byte(6),u32(0),
  load('帰宅'),byte(2,0,4),u32(11),call('AddSelect',2),call('Select',0),
  load('画像'),load('曲名'),call('Resource',2),call('Talk',2),load('夕暮れだ。'),call('Mess',1)];
 const m=scene(t,'entis','s.csx',image(parts));
 assert.deepEqual(m.records.map(r=>r.text),['帰宅','夕暮れだ。']);
 assert.equal(m.records[0].selection,11);assert.equal(m.records[0].target,undefined);
 assert.equal(m.records[1].kind,'unknown');assert.equal(m.records[1].role,'body');
 assert.equal(fields(m.records[1]).voice,'unknown');
 assert.equal(scene(t,'entis','s.csx',image([byte(0xfe),...parts])),undefined);
 assert.equal(scene(t,'entis','s.csx',image([...parts,byte(2,0,6),u32(20),byte(1)])),undefined);
});

test('Cotopha ruby and variable slots use final UTF-16 positions across adjacent Mess calls',t=>{
 const data=image([load('名前'),load('v01'),call('Talk',2),load('『🌸\\r;東京;'),call('Mess',1),
  load('とうきょう:\\n:'),call('Mess',1),load('user',5),call('Mess',1),
  load('へ』'),call('Mess',1),call('WaitKey',0),
  load('\\r;駅;えき:へ'),byte(2,0,4),u32(7),call('AddSelect',2),call('Select',0)]);
 const m=scene(t,'entis','s.csx',data);
 const row=fields(m.records[1]);
 assert.equal(row.text,'『🌸東京\nへ』');
 assert.deepEqual(row.ruby,[['東京','とうきょう']]);
 assert.deepEqual(row.readings,[{start:3,end:5,reading:'とうきょう'}]);
 assert.deepEqual(row.refs,[{start:6,end:6,ref:'user'}]);
 assert.deepEqual(row.controls,[{at:5,type:'break'},{at:8,type:'wait'}]);
 assert.equal(m.choices[0].options[0].text,'駅へ');
 assert.deepEqual(m.records[2].readings,[{start:0,end:1,reading:'えき'}]);
});
