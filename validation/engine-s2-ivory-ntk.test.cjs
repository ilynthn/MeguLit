// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const reader=require('../services/original-engines/ivory-ntk.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}

const join=(...parts)=>Buffer.concat(parts);
const u16=n=>{const b=Buffer.alloc(2);b.writeUInt16LE(n);return b;};
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const {encodeSjis}=require('../services/original-engines/kit.cjs');
const garbro=require('../services/original-engines/garbro.cjs');
const absent=0xffffffff;
function chunk(tag,bytes){
 const code=tag==='cCOD',head=code?28:16,total=head+Math.ceil(bytes.length/4)*4;
 const b=Buffer.alloc(total);
 b.write(tag);b.writeUInt32LE(total,4);b.writeUInt32LE(head,8);
 if(code)b.writeUInt32LE(total,12);
 bytes.copy(b,head); // zero key leaves each bit pair unchanged
 return b;
}
const rec=(id,...args)=>join(u16(id),u16(args.length*4+4),...args.map(u32));
function scenario(wide=true){
 let tex=Buffer.alloc(0),names=Buffer.alloc(0);
 function text(value){
  const pos=tex.length,bytes=encodeSjis(value),pairs=[];
  if(!wide)tex=join(tex,bytes,Buffer.from([0]));
  else{
   for(let i=0;i<bytes.length;i++){
    if(bytes[i]<128)pairs.push(0,bytes[i]);
    else pairs.push(bytes[i],bytes[++i]);
   }
   tex=join(tex,Buffer.from([...pairs,0,0]));
  }
  return pos;
 }
 function file(s){const at=names.length;names=join(names,encodeSjis(s+'\0'));return at;}
 function build(...ops){
  const body=join(chunk('cTEX',tex),chunk('cFNM',names),chunk('cCOD',join(...ops)));
  return join(Buffer.from('fAGS'),u32(8+body.length),body);
 }
 return {text,file,build};
}
function cached(t,files){
 const data=Buffer.alloc(20000);data.write('fPK ');
 const dir=game(t,{'script.pk':data});
 const prior=process.env.MEGULIT_GARBRO_CACHE;
 process.env.MEGULIT_GARBRO_CACHE=path.join(dir,'cache');
 t.after(()=>{if(prior==null)delete process.env.MEGULIT_GARBRO_CACHE;else process.env.MEGULIT_GARBRO_CACHE=prior;});
 const cache=garbro.cacheDir(path.join(dir,'script.pk'));
 fs.mkdirSync(cache,{recursive:true});
 for(const [key,value] of Object.entries(files))fs.writeFileSync(path.join(cache,key),value);
 fs.writeFileSync(path.join(cache,'done.json'),JSON.stringify({format:'PK/IVORY',files:Object.keys(files)}));
 return dir;
}
test('Ivory fAGS 01/02 preserve narration, actor, source order and a voice file, then 09 links two choices',t=>{
 const b=scenario(),hidden=b.text('？？？'),a=b.text('中へ'),c=b.text('帰る');
 const speech=b.text('「はじめよう」'),narration=b.text('雨が降った。');
 b.text('描画されない変数');
 const audio=b.file('line/voice23.ogg'),name=b.file('part02');
 const data=b.build(
  rec(1,0,narration),rec(2,0,hidden,speech,audio),rec(9,0,2,a,absent,c,0xff000000+name),
  rec(1,0,narration)
 );
 const dir=cached(t,{'a.NTK':data});
 const prior=['雨が降った。','「はじめよう」','中へ','帰る','雨が降った。'];
 assert.deepEqual(reader.parse(data).lines,prior);
 const m=reader.semanticScenes?.(dir)[0];
 assert.deepEqual(m?.records.map(r=>r.text),['雨が降った。','？？？','「はじめよう」','中へ','帰る','雨が降った。']);
 assert.equal(m.records[0].kind,'narration');
 const f=scriptFields(m.records[2]);
 assert.equal(f.kind,'dialogue');
 assert.equal(f.hiddenName,true);
 assert.equal(f.voice,'line/voice23');
 assert.equal(f.voiceTracks[0].file,'line/voice23.ogg');
 assert.equal(f.voiceOwner,'unknown');
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'game.exe');
 assert.equal(scripts.backend(exe,'ivory-ntk'),'ivory-ntk');
 assert.deepEqual(scripts.read(dir,exe,'ivory-ntk'),[m]);
 assert.equal(scripts.backend(exe,'garbro'),'ivory-ntk');
 assert.equal(scripts.backend(path.join(dir,'absent','game.exe'),'garbro'),null);
 assert.equal(m.choices[0].after,2);
 assert.deepEqual(m.choices[0].options,[{text:'中へ',target:60,targetKind:'byte'},{text:'帰る',target:'part02',targetKind:'label'}]);
 assert.deepEqual(reader.parse(data).lines,prior);
});
test('Ivory 0A/0D and byte-cell records exclude stale references and the string pool from the flow',t=>{
 const b=scenario(false),speaker=b.text('春'),body=b.text('「朝」'),later=b.text('夜'),skip=b.text('飛び越す');
 const data=b.build(rec(13,0,0,0,60),rec(2,0,speaker,body,absent),rec(10,72),
  rec(1,0,skip),rec(1,0,later),rec(1,0,later));
 const dir=cached(t,{'byte.NTK':data});
 const m=reader.semanticScenes?.(dir)[0];
 assert.deepEqual(m?.records.map(r=>r.text),['春','「朝」','夜','夜']);
 assert.deepEqual(m.records.filter(isBody).map(r=>r.lineId),[20,72,60]);
 assert.equal(scriptFields(m.records[1]).voice,'unknown');
});
test('Ivory batches counted option records without converting interior or out-of-bounds targets',t=>{
 const b=scenario(),one=b.text('東'),two=b.text('西'),three=b.text('北');
 const data=b.build(rec(9,0,1,one,60),rec(9,0,1,two,1),rec(9,0,1,three,0xff000099),rec(1,0,two));
 const model=reader.semanticScenes?.(cached(t,{'menu.ntk':data}))[0];
 assert.deepEqual(model?.choices[0].options.map(o=>[o.text,o.target]),[['東',60],['西',undefined],['北',undefined]]);
 assert.deepEqual(model.records.filter(isBody).map(r=>r.text),['西']);
});
test('Ivory uses only selected compiled cache members and rejects a bad trailing instruction',t=>{
 const b=scenario(),slot=b.text('本編');
 const good=b.build(rec(1,0,slot)),bad=b.build(rec(1,0,slot),Buffer.alloc(4));
 const dir=cached(t,{'ok.NTK':good,'bad.NTK':bad,'paired.NTK':good,'paired.HPB':'fAGS','paired.TXT':'ui'});
 const models=reader.semanticScenes?.(dir);
 assert.deepEqual(models?.map(m=>m.name),['script.pk/ok.NTK']);
 assert.equal(reader.semanticSources(dir)[0],path.join(dir,'script.pk'));
 assert.equal(garbro.jobs.size,0);
});
test('Ivory does not promote an isolated odd text pointer or a malformed filename into a speaker',t=>{
 const b=scenario(),label=b.text('ABC'),value=b.text('ここにいる');
 const file=b.file('not-a-voice');
 const data=b.build(rec(2,0,label+1,value,file+1),rec(1,0,label+1));
 const m=reader.semanticScenes?.(cached(t,{'test.NTK':data}))[0];
 assert.deepEqual(m?.records.map(r=>r.text),['ここにいる']);
 assert.equal(scriptFields(m.records[0]).speaker,'unknown');
 assert.equal(scriptFields(m.records[0]).voice,'unknown');
});
