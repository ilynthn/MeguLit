// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const file=path.join(__dirname,'../services/original-engines/slg.cjs');
const slg=fs.existsSync(file)?require(file):require('../services/original-engines/archive-scan.cjs').ENGINES.slg;
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}
const bytes=(...xs)=>Buffer.concat(xs.map(x=>typeof x==='number'?Buffer.from([x]):x));
const le=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};

const term=s=>bytes(sjis(s),0);
const op=(code,...xs)=>bytes(code,le(0),...xs);
const num=bytes(0,le(0)),varRef=bytes(3,0x12,0,0,0);
const textArg=s=>bytes(4,0,sjis(s).length,term(s));
const quad=(a,b,c,d)=>bytes(3,1,0,0,0,a,b,c,d);
const body=(n=0,extended=false)=>op(0x0f,le(n),le(n),term('夏'),1,term('風が吹く。'),Buffer.alloc(extended?11:0));
function read(t,...xs){
 const dir=game(t,{'main.sd':bytes(op(2,le(0)),...xs)});
 return slg.semanticScenes?.(dir);
}

test('SLG advances through counted arrays and nested Z values without mistaking their strings for messages',t=>{
 const nested=quad(num,bytes(2,2,0,0,0),varRef,quad(textArg('画像ではない'),num,num,num));
 const [m]=read(t,op(0x0b,le(1),le(2),le(0x1f),le(0x0f)),op(6,nested),op(0x22,textArg('波'),term('効果音'),varRef),
  op(0x1f,le(1),term('voice/sum_02'),nested),body(),op(0x10),op(0x47))||[];
 assert.deepEqual(m?.records.map(r=>r.text),['夏','風が吹く。']);
 const line=scriptFields(m.records.find(isBody));
 assert.equal(line.voice,'voice/sum_02');
 assert.equal(line.speaker,'夏');
 assert.deepEqual(line.controls,[{at:5,type:'wait'}]);
});

test('SLG leaves sound roles unknown across intervening commands and in the modern 19 form',t=>{
 const [a]=read(t,op(0x1f,le(1),term('distant'),num),op(0x3c,le(0),term('画像'),term('立ち絵')),body())||[];
 const [b]=read(t,op(0x19,le(1),term('similar'),varRef),op(0x22,num,term('SE'),num),body(0,true),op(0x11))||[];
 for(const model of [a,b]){
  assert.deepEqual(model?.records.filter(isBody).map(r=>r.text),['風が吹く。']);
  assert.equal(scriptFields(model.records[1]).voice,'unknown');
 }
 assert.equal(b.records[1].controls[0].type,'wait');
});

test('SLG truncation, unknown expression tags and invalid counted strings never resynchronize on an embedded message',t=>{
 const deep=Array.from({length:40},()=>bytes(3,0,0,0,0));
 for(const broken of [bytes(3,2,0,0,0),bytes(4,0,2,1,1,1),bytes(4,0,250,0),bytes(...deep,num),bytes(0xff)]){
  assert.deepEqual(read(t,op(6,broken),body()),[]);
 }
 assert.deepEqual(read(t,op(0x0b,le(1),le(0x7fffffff)),body()),[]);
});
