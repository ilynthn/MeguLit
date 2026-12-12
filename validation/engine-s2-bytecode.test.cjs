// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const aoi=require('../services/original-engines/aoi.cjs');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}
const bytes=(...xs)=>Buffer.concat(xs.map(x=>typeof x==='number'?Buffer.from([x]):x));
const le=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};
const be=n=>{const b=Buffer.alloc(4);b.writeInt32BE(n);return b;};

function aoiArchive(wide,script){
 const payload=Buffer.from(script),header=Buffer.alloc(wide?0x40:0x28),p=wide?0x18:0x10;
 const encoding=wide?'utf16le':'latin1';
 header.write('AOIMY01\0',encoding);
 header.writeInt32BE(1,wide?16:8);
 header.write('start.txt',p,encoding);
 header.writeInt32BE(header.length,header.length-8);
 header.writeInt32BE(payload.length,header.length-4);
 if(!wide)for(let i=0;i<payload.length;i++)payload[i]^=aoi.keyAt(i+header.length);
 return bytes(header,payload);
}

for(const wide of [false,true])test('SystemAoi '+(wide?'MYU':'MYA')+' reads literal NAME/TEXT/SELECT, keeps POPUP out of the body and ignores sprite positions',t=>{
 const str=s=>{
  const data=wide?Buffer.from(s,'utf16le'):sjis(s);
  return bytes(0x88,data.length/(wide?2:1),data);
 };
 const name=bytes(3,str('？？？'),str('補助文字'),...(wide?[0]:[]));
 const option=(i,s)=>bytes(7,0x82,be(i),str(s),0,0x84,1);
 const script=bytes(0x4c,str('海の写真'),0,0x45,str('足音'),
  2,str('雨だ。'),5,name,2,str('また'),2,str('明日。'),5,
  0x3c,str('設定完了'),option(88,'家へ'),option(12,'公園へ'),
  2,str('青空だ。'),5,0x78);
 const scenes=b=>aoi.semanticScenes?.(game(t,{'pro.box':aoiArchive(wide,b)}))||[];
 const [m]=scenes(script);
 assert.deepEqual(m?.records.map(r=>r.text),['雨だ。','？？？','また明日。','設定完了','家へ','公園へ','青空だ。']);
 assert.deepEqual(m.records.map(r=>r.kind),['narration','speaker-name','dialogue','system','choice','choice','narration']);
 assert.deepEqual(m.records.filter(isBody).map(r=>r.speaker),[undefined,'？？？',undefined]);
 const f=scriptFields(m.records[2]);
 assert.deepEqual([f.hiddenName,f.speakerId,f.voice,f.layout],[true,'unknown','unknown','unknown']);
 assert.equal(f.pageControl,'CR');
 assert.equal(m.choices[0].after,2);
 assert.deepEqual(m.choices[0].options.map(o=>o.target),[undefined,undefined]);
 assert.deepEqual(scenes(script.subarray(0,-3)),[]);
 assert.deepEqual(scenes(bytes(0x7f,script)),[]);
 const [dynamic]=scenes(bytes(3,8,0,2,0,...(wide?[0]:[]),2,str('君は'),2,8,0,1,2,str('か。'),5,0x78));
 assert.deepEqual(dynamic.records[0].refs,[{start:2,end:2,ref:'8:1'}]);
 assert.deepEqual([dynamic.records[0].speakerRef,dynamic.records[0].text],['8:2','君はか。']);
});

const {lzLit}=require('./helpers/engine-fixtures-f4a.cjs');
const scan=require('../services/original-engines/archive-scan.cjs');
const cyberFile=path.join(__dirname,'../services/original-engines/cyberworks.cjs');
const cyber=fs.existsSync(cyberFile)?require(cyberFile):scan.ENGINES.cyberworks;
function arc(t,entries){
 const blocks=[],records=[];
 let pos=0;
 for(const [i,[ext,data]] of entries.entries()){
  const packed=lzLit(data);
  blocks.push(packed);
  records.push(bytes(le(0x17),le(i),le(data.length),le(packed.length),le(pos),Buffer.from(ext.padEnd(2,'\0')),le(0),0));
  pos+=packed.length;
 }
 const table=Buffer.concat(records),compressed=lzLit(table);
 const digits=n=>Buffer.from([...String(n).padStart(8,'0')].map(c=>Number(c)^0x7f));
 const index=bytes(digits(table.length),digits(compressed.length),compressed);
 return game(t,{'Arc04.dat':Buffer.concat(blocks),'Arc01.dat':index});
}

function record(...parts){
 const data=bytes(...parts);
 return bytes(le(data.length),data);
}
const cmd=(op,...ids)=>record(Buffer.from('M#N'),le(op),...ids.map(n=>bytes(0x4e,le(n))));
const say=s=>record(0x53,sjis(s));
function coded(s){
 const buf=typeof s==='string'?sjis(s):s,key=buf.length&255;
 return record(0x53,le(key),Buffer.from(buf.map(b=>b^key)));
}

test('Cyberworks A0 decodes binary ruby on the repeated base after joining keyed S records',t=>{
 const ruby=bytes(255,255,2,sjis('そら'),1,sjis('空'));
 const story=bytes(coded('【？？？】'),coded('夜空。'),coded(bytes(sjis('空と'),ruby,sjis('。'))),
  record(Buffer.from('M#N'),le(60),0x53,sjis('設定用コメント')),say('夜が明けた。'));
 const dir=arc(t,[['a0',story],['a0',story.subarray(0,-1)],['s0',story],['a0',bytes(say('未完'),coded(bytes(255,255,20,1)))]]);
 const models=cyber.semanticScenes?.(dir)||[];
 assert.deepEqual(models.map(m=>m.records.map(r=>r.text)),[['？？？','夜空。\n空と空。','夜が明けた。']]);
 const f=scriptFields(models[0].records[1]);
 assert.deepEqual([f.speaker,f.hiddenName,f.kind],['？？？',true,'dialogue']);
 assert.deepEqual(f.ruby,[['空','そら']]);
 assert.deepEqual(f.readings,[{start:6,end:7,reading:'そら'}]);
 assert.deepEqual(f.controls,[{at:3,type:'break'}]);
 assert.equal(models[0].records[2].kind,'narration');
 assert.ok(cyber.semanticSources(dir).includes(path.join(dir,'Arc01.dat')));
});
test('Cyberworks A associates SPEAK with the next page and validates choice boundaries and count',t=>{
 const page=bytes(say('出発。'),cmd(61),cmd(43,125),say('【葵】'),say('どこへ？'));
 const menu=bytes(cmd(21),cmd(22,3),say('海へ'),cmd(22,4),say('山へ'));
 const rest=bytes(cmd(46,8),cmd(45),say('夜空だ。'),cmd(44,15),say('朝日だ。'));
 const dir=arc(t,[['a',bytes(page,menu,cmd(23,2),rest)],['a',bytes(page,menu,cmd(23,5))]]);
 const models=cyber.semanticScenes?.(dir)||[];
 assert.deepEqual(models.map(m=>m.records.map(r=>r.text)),[['出発。','葵','どこへ？','海へ','山へ','夜空だ。','朝日だ。']]);
 const m=models[0];
 assert.deepEqual(m.records.filter(isBody).map(r=>r.voice),[undefined,'125',undefined,undefined]);
 assert.deepEqual(m.records[0].controls,[{at:3,type:'clear'}]);
 assert.deepEqual(m.records.slice(3,5).map(o=>[o.selection,o.target]),[[3,undefined],[4,undefined]]);
 assert.equal(m.choices[0].after,2);
});
test('Cyberworks ordinary selections include only counted CASE labels, references are not voice IDs',t=>{
 const options=bytes(cmd(17),cmd(18,0),say('先に行く'),cmd(18,1),say('ここで待つ'));
 const end=record(Buffer.from('M#N'),le(19),0x41,le(42),0x4e,le(2));
 const dynamic=record(Buffer.from('M#N'),le(43),0x41,le(2));
 const story=bytes(cmd(46,0),say('朝。'),options,end,dynamic,say('夜。'),cmd(43,-1),say('月。'));
 const [m]=cyber.semanticScenes?.(arc(t,[['a',story]]))||[];
 assert.deepEqual(m?.records.filter(isBody).map(r=>r.voice),['0',undefined,undefined]);
 assert.deepEqual(m.choices[0].options.map(o=>o.text),['先に行く','ここで待つ']);
});
