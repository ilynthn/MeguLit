// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const reader=require('../services/original-engines/re-pak.cjs');
const scripts=require('../services/script-model.cjs');
const {isBody,scriptFields}=require('../core/script-line-sync.cjs');

const join=(...parts)=>Buffer.concat(parts);
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const text=t=>Buffer.from(t,'utf16le');
function word(...codes){
 const b=Buffer.alloc(2*codes.length);
 codes.forEach((n,i)=>b.writeUInt16LE(n,2*i));
 return b;
}
function header(n){
 const size=Math.ceil((60+(n+1)*8)/16)*16;
 const b=Buffer.alloc(48+size);
 b.write('USR\0');
 for(const p of [16,24,32])b.writeUInt32LE(48,p);
 b.write('RSZ\0',48);
 b.writeUInt32LE(16,52);b.writeUInt32LE(1,56);
 b.writeUInt32LE(n+2,60);b.writeUInt32LE(52,72);
 b.writeUInt32LE(size,80);b.writeUInt32LE(size,88);
 b.writeUInt32LE(n+1,96);
 for(let i=0;i<n;i++)b.write('42f0f3835631260b',108+8*i,'hex');
 b.write(n?'a73a93eeaca4a11a':'4584a4daa2da1252',108+8*n,'hex');
 return b;
}
function aa4(...entries){
 let pos=4*(entries.length+1);
 const offsets=entries.map(entry=>{const offset=u32(pos);pos+=entry.length;return offset;});
 return join(header(0),u32(pos),u32(entries.length),...offsets,...entries);
}
function aa56(topics,order=topics.map((_,i)=>i+1)){
 const field=s=>join(u32(s.length+1),text(s+'\0'),Buffer.alloc((s.length+1)%2*2));
 return join(header(topics.length),...topics.flatMap(([key,data])=>[field(key),field(data)]),
  field('読んではいけない名前'),u32(order.length),...order.map(u32));
}
function pak(...files){
 const b=Buffer.alloc(16+48*files.length),chunks=[];
 b.write('KPKA');b[4]=4;b.writeUInt32LE(files.length,8);
 let offset=b.length;
 for(const [i,{id,raw,codec=0}] of files.entries()){
  const p=16+48*i,chunk=codec===1?zlib.deflateRawSync(raw):raw;
  b.writeUInt32LE(id,p);
  b.writeUInt32LE(offset,p+8);
  b.writeUInt32LE(chunk.length,p+16);
  b.writeUInt32LE(raw.length,p+24);
  b.writeUInt32LE(codec,p+32);
  chunks.push(chunk);offset+=chunk.length;
 }
 return join(b,...chunks);
}
function game(t,...files){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'re-fields-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const main=path.join(dir,'re_chunk_000.pak');
 fs.writeFileSync(main,pak(...files));
 return {dir,main,exe:path.join(dir,'Game.exe')};
}
function read(dir){
 if(reader.semanticScenes)return reader.semanticScenes(dir,null,{resources:true});
 // Exercise the existing USR stream on a checkout without field records.
 return reader.engine.scenes(dir).flatMap(s=>{
  const records=reader.parse(s.read()).lines.map(text=>({text}));
  return records.length?[{name:s.name,records,choices:[]}]:[];
 });
}
const msg=word(0xe01e,10,0,1),end=word(0xe00d);
test('RE AA4 MSG frames skip typed audio operands, carry palette and pagination, and keep names unknown',t=>{
 const raw=aa4(join(word(0xe005,0xe01e,2,0xe006,0xe01e,1),text('未表示'),msg,
  word(0xe007,0xe003,7),text('朝🌸'),word(0xe001,0xe003,9),text('空'),word(0xe004,50,0xe002),
  text('Next'),word(0xe02d,0xe00f,1,2),text('继续'),end,text('末尾に残る文字')));
 const {dir,main,exe}=game(t,{id:7,raw,codec:1});
 const expected=reader.parse(raw);
 const models=read(dir),rows=models[0]?.records;
 assert.deepEqual(rows?.map(r=>[r.command,r.text]),[['MSG','朝🌸\n空'],['MSG','Next'],['MSG_EXAM_PARTNER','继续']]);
 assert.ok(rows.every(isBody));
 const f=scriptFields(rows[0]);
 assert.deepEqual([f.kind,f.speaker,f.speakerId,f.voice,f.voiceOwner,f.read],Array(6).fill('unknown'));
 assert.deepEqual(f.window,{type:'nvl'});
 assert.deepEqual(f.effects,[{type:'palette',start:0,end:4,value:'7'},{type:'palette',start:4,end:5,value:'9'}]);
 assert.deepEqual(f.controls,[{at:3,type:'break'},{at:5,type:'pause'},{at:5,type:'page'}]);
 assert.deepEqual(reader.semanticSources(dir),[main]);
 assert.deepEqual(scripts.read(dir,exe,'re-pak'),models);
 assert.equal(scripts.backend(exe,'re-pak'),null);
 assert.deepEqual(reader.semanticScenes(dir),[]);
 assert.deepEqual(reader.semanticScenes(dir,null,{resources:true,live:true}),[]);
 assert.deepEqual(reader.parse(reader.engine.scenes(dir)[0].read()),expected);
});
test('RE AA4 unknown or truncated commands stay inside their own table slot, and choice parameters are not jumps',t=>{
 const raw=aa4(join(msg,text('誤読する前半'),word(0xef92),msg,text('誤読する後半')),
  join(msg,text('文字列'),word(0xe01e,77)),join(word(0xe008,0xe01e,0xe002),text('選択項目')),
  join(msg,text('本当の本文'),word(0xe009,8,9,10),text('選択肢の後ろ'),end));
 const {dir}=game(t,{id:4,raw});
 const model=read(dir)[0];
 assert.deepEqual(model?.records.map(r=>r.text),['本当の本文']);
 assert.deepEqual(model.choices,[]);
});

test('RE AA5/6 resolve topic references, preserve actual page commands, and keep labels and setting text out of speech',t=>{
 const raw=aa56([['label_map','変更しますか？'],['label_talk',
  '<XXXX MSG,31,0><CENTER>花\r\n雪</CENTER><PAGE>Next<XXXX CHOICE_SET,4>選択文<XXXX _END_>未表示'],
  ['label_exam','<XXXX MSG_EXAM_PARTNER,3,7>答え<ICN 4><XXXX _END_>']], [2,3,1]);
 const {dir,exe}=game(t,{id:5,raw});
 const m=read(dir)[0];
 assert.deepEqual(m?.records.map(r=>[r.lineId,r.text,r.role]),[
  ['label_talk','花\n雪','body'],['label_talk','Next','body'],['label_talk','選択文','resource'],
  ['label_exam','答え','body'],['label_map','変更しますか？','resource']]);
 assert.deepEqual(m.records.filter(isBody).map(r=>r.text),['花\n雪','Next','答え']);
 assert.equal(scriptFields(m.records[0]).align,'center');
 assert.equal(scriptFields(m.records[0]).lineId,'label_talk');
 assert.deepEqual(m.records[0].controls,[{type:'page',at:3}]);
 assert.deepEqual(m.records[3].controls,[{type:'icon',at:2,value:'4'}]);
 assert.deepEqual(scripts.read(dir,exe,'re-pak'),[m]);
});

test('RE named script resources are available offline without a single body record',t=>{
 const {dir,exe}=game(t,{id:1,raw:aa56([['subtitle_0','これは設定です'],['other','HELLO']])});
 const models=read(dir);
 assert.deepEqual(models[0]?.records.map(r=>[r.command,r.role,r.text]),
  [[undefined,'resource','これは設定です'],[undefined,'resource','HELLO']]);
 assert.equal(models[0].records.some(isBody),false);
 assert.deepEqual(scripts.read(dir,exe,'re-pak'),models);
});

test('RE USR lookalikes, mismatched RSZ classes, bad offsets and duplicate topic references are not scripts',t=>{
 const fake=join(Buffer.from('USR\0'),Buffer.alloc(12),text('設定してね。'),word(0xe001),text('だめです。'));
 const aa=aa4(join(msg,text('うその会話'),end));
 const broken=(at,n)=>{const data=Buffer.from(aa);data.writeUInt32LE(n,at);return data;};
 const other=aa56([['a','<XXXX MSG,1>うその会話']]);
 other[108]^=1;
 const files=[fake,broken(108,0),broken(32,0),broken(136,7),broken(132,0xffffffff),aa.subarray(0,-2),
  other,aa56([['x','おかしい'],['y','変だ']],[1,1]),aa56([['z','<XXXX MSG,7>破損<']])];
 const {dir,exe}=game(t,...files.map((raw,id)=>({id,raw})));
 assert.deepEqual(read(dir),[]);
 assert.deepEqual(reader.parse(fake).lines,['設定してね。だめです。']);
 assert.equal(scripts.read(dir,exe,'re-pak'),null);
});

test('RE patch hashes shadow old messages even on bad entries and stay independent of the default cache',t=>{
 const old=aa4(join(msg,text('以前の文章です。'),end));
 const now=aa56([['act','<XXXX MSG,1>次の原文']]);
 const {dir,exe,main}=game(t,{id:3,raw:old},{id:4,raw:old});
 const patch=main+'.patch_001.pak';
 const baseline=reader.engine.scenes(dir).map(s=>reader.engine.parse(s.read()));
 assert.deepEqual(read(dir).flatMap(m=>m.records.map(r=>r.text)),['以前の文章です。','以前の文章です。']);
 assert.deepEqual(reader.engine.scenes(dir).map(s=>reader.engine.parse(s.read())),baseline);
 if(reader.semanticScenes)assert.equal(scripts.read(dir,exe,'re-pak')?.length,2);
 const data=pak({id:3,raw:now,codec:1},{id:4,raw:old});
 fs.writeFileSync(patch,data.subarray(0,-1));
 assert.deepEqual(read(dir).flatMap(m=>m.records.map(r=>r.text)),['次の原文']);
 assert.deepEqual(reader.semanticSources(dir),[main,patch]);
 assert.deepEqual(scripts.read(dir,exe,'re-pak').flatMap(m=>m.records.map(r=>r.text)),['次の原文']);
 // A newer patch still shadows the same hash when encrypted, oversized
 // or when the deflate stream would expand past its declared size.
 const latest=main+'.patch_002.pak';
 for(const [offset,value] of [[32,0x10001],[24,4000001],[24,32]]){
  const corrupt=pak({id:3,raw:now,codec:1});
  corrupt.writeUInt32LE(value,16+offset);
  fs.writeFileSync(latest,corrupt);
  assert.deepEqual(read(dir),[]);
 }
 assert.deepEqual(reader.semanticSources(dir),[main,patch,latest]);
 fs.rmSync(latest);
 fs.writeFileSync(patch,data.subarray(0,65));
 assert.deepEqual(read(dir),[]);
 const oversize=Buffer.from(data.subarray(0,16));
 oversize.writeUInt32LE(400001,8);
 fs.writeFileSync(patch,oversize);
 assert.deepEqual(read(dir),[]);
 fs.writeFileSync(patch,Buffer.from('KPKA'));
 assert.equal(scripts.read(dir,exe,'re-pak'),null);
});
