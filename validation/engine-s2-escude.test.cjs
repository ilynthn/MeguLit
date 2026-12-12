// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const reader=require('../services/original-engines/escude.cjs');
const {u16,u32,escr1,escrMess,z,escArc,acp}=require('./helpers/engine-fixtures-f4a.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}

const join=parts=>Buffer.concat(parts),op=(code,...args)=>join([Buffer.from([code]),...args.map(i=>u32(i>>>0))]);
const encode=s=>join(Array.from(s,ch=>/[｡-ﾟ]/.test(ch)?Buffer.from([ch.charCodeAt(0)-0xff61+0xa1]):sjis(ch)));
function pool(values){
 const data=[],offsets=[];
 let size=0;
 for(const s of values){
  const b=z(encode(s));offsets.push(u32(size));data.push(b);size+=b.length;
 }
 return {data:join(data),offsets};
}
function code(ops,n,internal=[]){
 const vm=join(ops),p=pool(internal);
 return join([Buffer.from('@code:__'),u32(vm.length),u32(internal.length),u32(p.data.length),u32(n),vm,...p.offsets,p.data]);
}
function old(ops,values){
 const vm=join(ops),p=pool(values);
 return join([Buffer.from('ESCR1_00'),u32(values.length),...p.offsets,u32(vm.length),vm,u32(p.data.length),p.data]);
}
function db(rows,col='文字色'){
 const names=['登場人物','名前',col,'キャラID','音声グループ','顔画像'];
 const p=pool([...names,...rows]);
 const cols=[4,1,1,1,4].map((t,i)=>join([u16(t),u16(4),p.offsets[i+1]]));
 const records=rows.map((_,i)=>join([p.offsets[6+i],u32(0x123456),u32(7),u32(9),p.offsets[6]]));
 return join([Buffer.from('mdb\0'),u32(48),u32(0),u32(5),...cols,u32(20*records.length),...records,u32(p.data.length),p.data,u32(0)]);
}
function enumerated(rows){
 const data=rows.map(s=>{
  const b=Buffer.alloc(100,32);sjis(s).copy(b);b.writeUInt32LE(55,64);return b;
 });
 return join([Buffer.from('LIST'),u32(8+100*rows.length),u32(1),u32(100*rows.length),...data]);
}
const scenes=dir=>reader.semanticScenes?.(dir);
test('Escude @code:__ dereferences TEXT and OPTION in script order with verified byte targets and scoped NAME rows',t=>{
 const m=['行きます','使われない台詞です。','待ちます',"朝<r><ruby text='ひかり'>光</ruby>が差した。",'選んだ道。'];
 const main=[op(40,1),op(45,112),op(41,3),op(42),op(41,3)];
 const first=join(main).length+18,next=first+10;
 const c=code([...main,op(43,2,next),op(43,0,first),op(40,2),op(41,4),op(41,4),op(18)],m.length,['エンジンの内部文字列']);
 const pair=escrMess(m);
 const dir=game(t,{
  'script.bin':escArc({'route/open.001':acp(pair),'route/open.bin':acp(c)}),
  'data.bin':escArc({'db_scripts.bin':db(['','？？？','春＆夏'])})
 });
 const model=scenes(dir)?.[0],rows=model?.records??[];
 assert.deepEqual(rows.map(r=>r.kind),['speaker-name','dialogue','unknown','choice','choice','speaker-name','dialogue','unknown']);
 const line=scriptFields(rows[1]);
 assert.equal(line.speaker,'？？？');assert.equal(line.hiddenName,true);assert.equal(line.speakerId,1);
 assert.equal(line.voice,'unknown');assert.equal(line.color,'unknown');
 assert.equal(rows[0].sourceColorValue,0x123456);
 assert.equal(line.text,'朝\n光が差した。');
 assert.deepEqual(line.readings,[{start:2,end:3,reading:'ひかり'}]);
 assert.deepEqual(line.ruby,[['光','ひかり']]);
 assert.deepEqual(line.controls.map(c=>[c.type,c.at]),[['break',1],['wait',8],['page',8]]);
 assert.equal(rows[2].text,line.text);assert.equal(scriptFields(rows[2]).speaker,'unknown');assert.ok(isBody(rows[2]));
 assert.equal(rows[6].speaker,'春＆夏');assert.equal(rows[6].speakerId,2);
 assert.equal(scriptFields(rows[7]).speaker,'unknown'); // target skips the other arm's NAME
 assert.deepEqual(model.choices.map(c=>[c.after,c.options]),[[2,[
  {text:m[2],target:rows[7].lineId,targetKind:'byte'},{text:m[0],target:first+24,targetKind:'byte'}
 ]]]);
 assert.deepEqual(reader.parse(pair).lines,m);
 assert.deepEqual(reader.parse(c),{lines:[],anchors:[]});
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'game.exe');
 assert.equal(scripts.backend(exe,'escude'),'escude');
 assert.deepEqual(scripts.read(dir,exe,'escude')[0].records,rows);
 assert.deepEqual(scripts.read(dir,exe,'escude')[0].records,JSON.parse(JSON.stringify(rows)));
});

test('Escude ESCR1_00 uses the stack and enum_scr names; a menu item number never fabricates a target',t=>{
 const strs=['章の見出し','ﾊﾟﾝ!<r>ｿｳ?','森へ','町へ','背景専用。'];
 const s=old([
  op(7,4),op(6),op(7,0),op(0x52),op(5,2),op(0x2b,1),op(7,1),op(0x2a),
  op(5,0),op(7,2),op(5,1),op(0x2c),op(5,7),op(7,3),op(5,1),op(0x2c),op(0x2d),op(7,1),op(0x2a),op(0)
 ],strs);
 const dir=game(t,{'script.bin':escArc({'scene.bin':s,'enum_scr.bin':enumerated(['','夏','？？？'])},{version:1})});
 const model=scenes(dir)?.[0],rows=model?.records??[];
 assert.deepEqual(rows.map(r=>r.kind),['title','speaker-name','dialogue','choice','choice','unknown']);
 assert.ok(!isBody(rows[0]));
 assert.equal(rows[2].text,'ぱん！\nそう？');assert.equal(rows[2].speaker,'？？？');assert.equal(rows[2].speakerId,2);
 assert.deepEqual(model.choices[0].options.map(o=>[o.text,o.selection,o.target]),[['森へ',0,undefined],['町へ',7,undefined]]);
 assert.equal(scriptFields(rows[5]).speaker,'unknown');
 assert.ok(reader.parse(s).lines.includes('背景専用。'));
});

test('Escude pairs the full archive paths, keeps dynamic references, and clears NAME across unverified procedures',t=>{
 const one=code([op(40,1),op(41,0),op(40,2),op(44,30),op(41,1)],2);
 const dir=game(t,{
  'script.bin':escArc({'x/01.bin':one,'y/01.bin':one,'x/01.001':escrMess(['%{hero}と会えた。','ｱ!?'],encode),
    'y/01.001':escrMess(["緑<font color='3'>の森</font>",'おはよう。']),
    'z/01.bin':one,'other/01.001':escrMess(['間違い。','別フォルダ。'])}),
  'db_scripts.bin':db(['','%{hero}','夏'])
 });
 const rows=scenes(dir)?.flatMap(m=>m.records)??[];
 assert.deepEqual(rows.map(r=>r.text),['と会えた。','ｱ!?','緑の森','おはよう。']);
 assert.deepEqual(rows[0].refs,[{start:0,end:0,ref:'hero'}]);assert.equal(rows[0].speakerRef,'hero');
 assert.deepEqual(rows[2].effects,[{type:'fontColor',value:'3',start:1,end:3}]);
 assert.equal(scriptFields(rows[1]).speakerId,'unknown');
 assert.equal(scriptFields(rows[3]).speaker,'unknown');
});

test('Escude rejects damaged tables, invalid branch boundaries and indirect references without falling back to strings',t=>{
 const m=escrMess(['残る本文。']),bad=Buffer.from(m);bad.writeUInt32LE(1,16);
 const text=op(41,0),files={
  'valid.bin':code([op(40,1),text],1),'valid.001':m,'db_scripts.bin':db(['','誤り'],'別な色'),
  'corrupt.bin':code([text],1),'corrupt.001':bad,
  'end.bin':old([op(0),op(7,0),op(0x2a),op(0)],['停止した後。']),
  'old.bin':escr1(['命令のない文字列。']),'pool.bin':code([op(8,0),op(18)],1),'pool.001':m,
 };
 const cases=[[text,op(255)],[op(41,1)],[text,op(43,0,1)],[text,op(16,3)],[text,op(7,0)],[text,op(43,0)]];
 for(const [i,ops] of cases.entries()){files[i+'.bin']=code(ops,1);files[i+'.001']=m;}
 const rows=scenes(game(t,files))?.flatMap(m=>m.records)??[];
 assert.deepEqual(rows.map(r=>r.text),['残る本文。']);
 assert.equal(scriptFields(rows[0]).speaker,'unknown');
 assert.equal(rows[0].speakerId,1);
});
