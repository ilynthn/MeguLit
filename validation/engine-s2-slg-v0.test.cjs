// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const legacy=require('../services/original-engines/archive-scan.cjs').ENGINES.slg;
const file=path.join(__dirname,'../services/original-engines/slg-v0.cjs');
const reader=fs.existsSync(file)?require(file):{read:buf=>legacy.parse(buf),extraSources:legacy.sources,extraScenes:legacy.scenes};
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files)){
  const f=path.join(dir,name);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,bytes);
 }
 return dir;
}
const bytes=(...xs)=>Buffer.concat(xs.map(x=>typeof x==='number'?Buffer.from([x]):x));
const le=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};

const term=text=>bytes(sjis(text),0);
const padded=(text,size)=>{const b=Buffer.alloc(size);term(text).copy(b);return b;};
const num=n=>bytes(0,le(n));
function line(number,kind,parts){
 const group=bytes(le(parts.length),...parts.map(term));
 return bytes(kind,le(number),num(0),bytes(3,0x12,0,1,0),kind===0x15?2:term('未確定欄'),
  term('未確定文字列'),term('素材名'),group);
}
function script(data,count,entry=0,effect=0){
 return bytes(padded('物語',256),le(count),Buffer.alloc(128),
  le(1),padded('イベント名',64),le(entry),le(1),padded('変数名',64),le(120),
  le(1),le(7),le(effect),padded('演出の名前',256),le(0),
  le(1),le(8),le(99),padded('画像素材',256),le(0),data);
}
const narration=line(0,0x15,['夜が明けた。','雨が降る。']);
const end=bytes(0x25,num(0));
test('SLG v0 15/16 decode only grouped narration and dialogue, 45 keeps the chapter off the body stream, 1a stores selection values',()=>{
 const title=bytes(0x45,term('最初の章'));
 const menu=bytes(0x1a,2,le(41),le(17),term('進む'),term('待つ'));
 const data=bytes(title,narration,menu,line(1,0x16,['「雨だね」']),end);
 const model=reader.read(script(data,2,title.length,title.length+narration.length),'scene.sd');
 assert.deepEqual(model.records?.map(r=>[r.kind,r.text]),[
  ['title','最初の章'],['narration','夜が明けた。\n雨が降る。'],['choice','進む'],['choice','待つ'],['dialogue','「雨だね」'],
 ]);
 const [a,b]=model.records.filter(isBody).map(r=>scriptFields(r));
 assert.deepEqual(a.controls,[{type:'break',at:6}]);
 assert.equal(b.speaker,'unknown');assert.equal(b.voice,'unknown');
 assert.equal(model.choices[0].after,1);
 assert.deepEqual(model.choices[0].options.map(o=>[o.selection,o.target]),[[41,undefined],[17,undefined]]);
});

test('SLG v0 code-relative jumps land on opcodes, Z expressions and media operands never emit text',()=>{
 const expr=bytes(3,0,0,0,0,num(1),0x45,term('内部値'),4,0,3,Buffer.from('abc'),0,num(5));
 const prefix=bytes(0x20,term('音楽です。'),expr,0x23,num(0),term('効果音です。'),num(0),0x11,le(5),le(2),le(0),le(1));
 const target=prefix.length+5;
 const buf=script(bytes(prefix,0x19,le(target),narration,end),1,target);
 assert.deepEqual(reader.read(buf,'s.sd').records?.map(r=>r.text),['夜が明けた。\n雨が降る。']);
 assert.equal(reader.read(script(bytes(prefix,0x19,le(target+1),narration,end),1),'s.sd'),null);
});

test('SLG v0 rejects bad header spans, event/effect offsets, counters and partial operands without exposing earlier lines',()=>{
 const good=script(bytes(narration,end),1);
 const badCount=Buffer.from(good);badCount.writeUInt32LE(0xffffffff,388);
 const badPad=Buffer.from(good);badPad[300]=0x45;
 for(const buf of [badCount,badPad,good.subarray(0,-1),script(narration,1,3),script(narration,1,0,4),
  script(narration,2),script(line(1,0x16,['順番違い']),1),script(bytes(narration,0x1a,2,le(1)),1),
  script(bytes(narration,0xfa,term('不明。')),1)]){
  assert.equal(reader.read(buf,'bad.sd'),null);
 }
});
test('SLG v0 extra loose files preserve the relative main and map folders and keep the legacy source list unchanged',t=>{
 const data=script(bytes(narration,end),1);
 const dir=game(t,{'Data/Stript/main/event.sd':data,'Data/Stript/Map001/event.sd':data,
  'Data/Stript/Other/event.sd':data,'Data/Stript/main/test.txt':data});
 assert.deepEqual(legacy.sources(dir),[]);
 assert.deepEqual(reader.extraScenes(dir).map(s=>s.name).sort(),['Data/Stript/Map001/event.sd','Data/Stript/main/event.sd']);
 assert.equal(reader.extraSources(dir).length,2);
});

test('SLG public semantic reader selects version zero by its own tables, isolates TKO and fingerprints alternate map files',t=>{
 const data=script(bytes(narration,end),1);
 const dir=game(t,{'main.sd':data,'Data/Stript/main/act.sd':data,'Data/Stript/Map022/act.sd':data,
  'bad.sd':data,'bad.tko':le(8)});
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'Game.exe');
 const models=()=>scripts.read(dir,exe,'slg');
 assert.equal(scripts.backend(exe,'slg'),'slg');
 const first=models();
 assert.deepEqual(first?.map(s=>s.name).sort(),['Data/Stript/Map022/act.sd','Data/Stript/main/act.sd','main.sd']);
 assert.ok(first.every(s=>s.records[0].kind==='narration'));
 fs.writeFileSync(path.join(dir,'Data/Stript/Map022/act.sd'),script(bytes(line(0,0x16,['今日。']),end),1));
 const second=models();
 assert.equal(second.find(s=>s.name.includes('Map022')).records[0].kind,'dialogue');
 assert.equal(second.find(s=>s.name==='main.sd').records[0].kind,'narration');
});
