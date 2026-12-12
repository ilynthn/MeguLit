// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {xnb,netStr}=require('./helpers/engine-fixtures-f3.cjs');
const legacy=require('../services/original-engines/makers.cjs').ENGINES.xna;
const file=path.join(__dirname,'../services/original-engines/xna.cjs');
const reader=fs.existsSync(file)?require(file):legacy;
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files)){
  const pathName=path.join(dir,name);
  fs.mkdirSync(path.dirname(pathName),{recursive:true});fs.writeFileSync(pathName,bytes);
 }
 return dir;
}

const word=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const asset='Content/Data/Events/Port.ja-JP.xnb';
const head='none/4 5/farmer 5 7 1 Aki 7 7 3/';
function dictionary(rows,{lz4=false,wrong=false,tag=2}={}){
 const type='Microsoft.Xna.Framework.Content.';
 const str='[System.String, mscorlib, Version=4.0.0.0]';
 const dict=type+'DictionaryReader\x602['+str+','+(wrong?'[System.Int32]':str)+'], MonoGame.Framework';
 const b=Buffer.concat([Buffer.of(2),netStr(dict),word(0),netStr(type+'StringReader, MonoGame.Framework'),word(0),
  Buffer.of(0,1),word(rows.length),...rows.flatMap(([k,v])=>[Buffer.of(2),netStr(k),Buffer.of(tag),netStr(v)])]);
 let payload=b;
 if(lz4){
  let len=b.length-15;
  const literals=[240];
  while(len>=255){literals.push(255);len-=255;}
  payload=Buffer.concat([word(b.length),Buffer.from([...literals,len]),b]);
 }
 return Buffer.concat([Buffer.from('XNBw'),Buffer.of(5,lz4?64:0),word(10+payload.length),payload]);
}
test('XNA typed event dictionary reads dialogue commands and portrait pages in order, not map resources or camera positions',t=>{
 const b=dictionary([['scene01/f Aki 20',head+[
  'playSound door','speak Aki "こんにちは、@。$h#$b#来て。$4"','textAboveHead Aki "@はここ。"','message "日が暮れた。"',
  'end dialogue Aki "次に話した時だけ。"'
 ].join('/')]],{lz4:true});
 const dir=game(t,{[asset]:b});
 const before=legacy.parse(b);
 const rows=reader.semanticScenes?.(dir)?.flatMap(s=>s.records)??[];
 assert.deepEqual(rows.map(r=>r.text),['こんにちは、。','来て。','@はここ。','日が暮れた。']);
 assert.equal(rows[0].speakerId,'Aki');
 assert.equal(scriptFields(rows[0]).speaker,'unknown');
 assert.equal(rows[0].face.index,1);
 assert.equal(rows[1].face.index,4);
 assert.deepEqual(rows[0].refs,[{start:6,end:6,ref:'@'}]);
 assert.deepEqual(rows[0].controls,[{at:7,type:'wait'},{at:7,type:'page'}]);
 assert.equal(scriptFields(rows[0]).window,'unknown');
 assert.equal(scriptFields(rows[0]).voice,'unknown');
 assert.deepEqual(rows[2].window,{type:'bubble'});
 assert.equal(rows[2].refs,undefined);
 assert.equal(rows[3].kind,'unknown');
 assert.ok(isBody(rows[3]));
 assert.deepEqual(legacy.parse(b),before);
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'demo.exe');
 assert.equal(scripts.backend(exe,'xna'),'xna');
 const saved=scripts.read(dir,exe,'xna');
 assert.deepEqual(saved.flatMap(s=>s.records),rows);
 assert.deepEqual(scripts.read(dir,exe,'xna'),JSON.parse(JSON.stringify(saved)));
});

test('XNA question forkN, splitSpeak and embedded answer keys stay distinct',t=>{
 const b=dictionary([
  ['first',head+'question fork1 "続ける？#はい#いいえ"/fork returnPort/end'],
  ['second',head+'question null "#白#黒"/splitSpeak Aki "雪の色。~夜の色。"/end'],
  ['third',head+'speak Aki "$q 10/11 fallback#選んで。#$r 10 0 east#東に行く#$r 11 -10 west#西に行く"/end'],
  ['fourth',head+'question fork0 "行く？#はい#いいえ"/fork otherFlag unrelated/end']
 ]);
 const dir=game(t,{[asset]:b});
 const scenes=reader.semanticScenes?.(dir)??[];
 assert.equal(scenes.length,4);
 const [a,b2,c,d]=scenes;
 assert.deepEqual(a.choices[0].options.map(o=>[o.text,o.target,o.targetKind]),[
  ['はい',undefined,undefined],['いいえ','returnPort','label']
 ]);
 assert.equal(a.choices[0].after,0);
 assert.equal(b2.choices[0].after,-1);
 assert.deepEqual(b2.records.slice(2).map(r=>[r.text,r.selection,r.conditional]),[['雪の色。',0,true],['夜の色。',1,true]]);
 assert.equal(c.records[0].speakerId,'Aki');
 assert.equal(c.records[0].text,'選んで。');
 assert.deepEqual(c.choices[0].options.map(o=>[o.text,o.selection,o.target,o.targetKind]),[
  ['東に行く','10','east','label'],['西に行く','11','west','label']
 ]);
 assert.ok(d.choices[0].options.every(o=>o.target===undefined));
});

test('XNA rejects mismatched type readers, wrong asset classes, arbitrary text and incomplete scripts',t=>{
 const value=head+'speak Aki "読める台詞。"/end',rows=[['named',value]];
 const good=dictionary([...rows,
  ['missing','speak Aki "不完全。"/end'],
  ['actor','none/8 3/Aki 3 3 9/speak Aki "範囲外。"/end'],
  ['name',head+'speak Unknown "登場しない。"/end'],
  ['quotes',head+'message "閉じていない。/end'],
  ['sound',head+'playSound "台詞ではない。"/end']
 ]);
 const dir=game(t,{[asset]:good,'Content/Data/Events/a.xnb':dictionary(rows,{wrong:true}),
  'Content/Data/Events/b.xnb':dictionary(rows,{tag:1}),'Content/Data/Events/c.xnb':xnb([value]),
  'Content/Data/Menu/a.xnb':dictionary(rows),'Content/Data/Events/d.xnb':good.subarray(0,-1)});
 assert.deepEqual(reader.semanticScenes?.(dir)?.flatMap(s=>s.records.map(r=>r.text)),['読める台詞。']);
});
