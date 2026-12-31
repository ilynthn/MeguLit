// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 1225 row 39B: KiriKiri's Releaser (tools/krkrrel.exe, output 「.EXE 形式実行可能ファイル」) writes one program with the XP3
   archive after its sections, and a .cf settings file of the same name beside it. A game shipped that way has no .xp3
   file at all. The scripts are read from the archive inside the program, offsets counted from the archive's first byte,
   and the probe counts that archive instead of reporting the .cf as an unknown pack. A .cf alone names no engine. */
const test=require('node:test'),assert=require('node:assert/strict');
const os=require('node:os'),fs=require('node:fs'),path=require('node:path');
const xp3=require('../services/original-engines/xp3.cjs'),scenes=require('../services/original-engines/scenes.cjs');
const probe=require('../services/adapter-probe-core.cjs');
const sjis=s=>require('./helpers/engine-fixtures.cjs').sjis(s);

const adler32=b=>{let a=1,c=0;for(const x of b){a=(a+x)%65521;c=(c+a)%65521;}return ((c<<16)|a)>>>0;};
/* a plain XP3 archive (v1 header, stored entries, raw index); every offset counts from the archive's first byte */
function archive(files){
 const head=Buffer.alloc(19);xp3.MAGIC.copy(head);let at=19;const datas=[],entries=[];
 const chunk=(tag,body)=>{const h=Buffer.alloc(12);h.write(tag,0,'latin1');h.writeBigUInt64LE(BigInt(body.length),4);return Buffer.concat([h,body]);};
 for(const [name,data] of Object.entries(files)){datas.push(data);
  const info=Buffer.alloc(22);info.writeBigUInt64LE(BigInt(data.length),4);info.writeBigUInt64LE(BigInt(data.length),12);info.writeUInt16LE(name.length,20);
  const segm=Buffer.alloc(28);segm.writeBigUInt64LE(BigInt(at),4);segm.writeBigUInt64LE(BigInt(data.length),12);segm.writeBigUInt64LE(BigInt(data.length),20);
  entries.push(chunk('File',Buffer.concat([chunk('info',Buffer.concat([info,Buffer.from(name,'utf16le')])),chunk('segm',segm),chunk('adlr',(h=>{const x=Buffer.alloc(4);x.writeUInt32LE(h);return x;})(adler32(data)))])));at+=data.length;}
 const index=Buffer.concat(entries),flag=Buffer.alloc(9);flag.writeBigUInt64LE(BigInt(index.length),1);head.writeBigUInt64LE(BigInt(at),11);
 return Buffer.concat([head,...datas,flag,index]);
}
/* a 32-bit GUI program with the engine's version record and nothing to run (no code section, no entry point);
   its sections end at 0xc00, where Releaser appends the archive */
function program(tail=Buffer.alloc(0)){
 const bytes=Buffer.alloc(0xc00),word=(p,n)=>bytes.writeUInt16LE(n,p),dword=(p,n)=>bytes.writeUInt32LE(n,p);
 const pe=0x80,sec=pe+24+224,rs=0x400,va=0x1000;
 bytes.write('MZ',0);dword(60,pe);bytes.write('PE\0\0',pe);word(pe+4,0x14c);word(pe+6,1);word(pe+20,224);word(pe+22,2);word(pe+24,0x10b);
 dword(pe+24+112,va);bytes.write('.rsrc',sec);dword(sec+12,va);dword(sec+16,0x800);dword(sec+20,rs);
 const entry=(at,id,to)=>{word(rs+at+14,1);dword(rs+at+16,id);dword(rs+at+20,to);};
 entry(0,16,0x80000020);entry(32,1,0x80000040);entry(64,1041,96);
 const st=rs+128,label='VS_VERSION_INFO\0\0FileDescription\0\0TVP(KIRIKIRI) 2 core / Scripting Platform for Win32\0\0InternalName\0\0tvp2/win32\0';
 const len=6+bytes.write(label,st+6,'utf16le');word(st,len);dword(rs+96,va+128);dword(rs+100,len);
 return Buffer.concat([bytes,tail]);
}
/* the .cf Releaser writes beside the program (kr2doc Configure.html): option lines after a comment header */
const CF=Buffer.from('; ============================================================================\r\n; *DO NOT EDIT* this file unless you are understanding what you are doing.\r\n'+';  Each line consists of NAME="VALUE" pair, VALUE is a series of \\xNN.\r\n'.repeat(8)+'forcedataxp3="\\x30"\r\n','latin1');
const FIRST=sjis('*start\r\n【花子】「おはよう、今日はいい天気だね」[p]\r\n朝の光が差し込む。[p]\r\n');
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'krkr-exe-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,data] of Object.entries(files))fs.writeFileSync(path.join(dir,name),data);
 return dir;
}
const packed=()=>program(archive({'scenario/first.ks':FIRST,'startup.tjs':Buffer.from('var w=new Window();\r\n')}));

test('the archive inside the program lists and reads, its offsets counted from the archive',t=>{
 const dir=game(t,{'sample.exe':packed(),'plain.exe':program()});
 const list=xp3.list(path.join(dir,'sample.exe'));
 assert.equal(list.base,0xc00);
 assert.deepEqual(list.files.map(e=>e.name),['scenario/first.ks','startup.tjs']);
 assert.deepEqual(xp3.read(path.join(dir,'sample.exe'),list.files[0]),FIRST);
 assert.equal(xp3.list(path.join(dir,'plain.exe')),null,'a program without an archive is not one');
});

test('the story is read from the program, and an archive beside it still overrides it',t=>{
 const dir=game(t,{'sample.exe':packed(),'sample.cf':CF});
 assert.equal(scenes.detect(dir,path.join(dir,'sample.exe')),'kirikiri');
 assert.deepEqual(scenes.read('kirikiri',dir).map(s=>s.lines),[['「おはよう、今日はいい天気だね」','朝の光が差し込む。']]);
 fs.writeFileSync(path.join(dir,'patch.xp3'),archive({'scenario/first.ks':sjis('*start\r\n「パッチの台詞です」[p]\r\n')}));
 assert.deepEqual(scenes.read('kirikiri',dir).map(s=>s.lines),[['「パッチの台詞です」']]);
});

test('the probe counts the archive in the program and reads it; the .cf is no unknown pack',async t=>{
 const dir=game(t,{'sample.exe':packed(),'sample.cf':CF});
 const inv=probe.inventory(dir);
 assert.deepEqual(inv.archives.map(a=>[a.name,a.format,a.embedded]),[['sample.exe','xp3',true]]);
 const r=await probe.probeGame({dir,executable:path.join(dir,'sample.exe'),title:'sample'},{budgetMs:20000});
 assert.equal(r.step,'ok');assert.equal(r.detected,'kirikiri');assert.equal(r.japaneseLines,2);
});

test('a .cf beside a program without an archive names no engine',async t=>{
 const dir=game(t,{'other.exe':program(),'other.cf':CF});
 assert.equal(scenes.detect(dir,path.join(dir,'other.exe')),null);
 assert.deepEqual(probe.inventory(dir).archives,[]);
 const r=await probe.probeGame({dir,executable:path.join(dir,'other.exe'),title:'other'},{budgetMs:20000});
 assert.equal(r.detected,null);assert.notEqual(r.step,'ok');assert.notEqual(r.step,'unknown-pack');
});

test('two programs that each carry an archive are two stories: neither is picked',t=>{
 const dir=game(t,{'sample.exe':packed(),'trial.exe':packed()});
 assert.equal(scenes.detect(dir,path.join(dir,'sample.exe')),null);
 fs.renameSync(path.join(dir,'trial.exe'),path.join(dir,'setup.exe'));
 assert.equal(scenes.detect(dir,path.join(dir,'sample.exe')),'kirikiri','an installer beside the game is no second story');
});

test('an archive whose header asks for more than the file holds is refused before any memory is taken',t=>{
 const bad=archive({'first.ks':FIRST}),at=Number(bad.readBigUInt64LE(11));
 for(const zlib of [0,1]){
  bad[at]=zlib;bad.writeBigUInt64LE(3n<<30n,at+1);
  const dir=game(t,{'sample.exe':program(bad)});
  assert.throws(()=>xp3.list(path.join(dir,'sample.exe')),/XP3_INDEX_SIZE/);
  assert.equal(scenes.detect(dir,path.join(dir,'sample.exe')),null);
 }
});
