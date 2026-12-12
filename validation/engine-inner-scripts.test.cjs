// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {zip}=require('./helpers/engine-fixtures.cjs');
const sc=require('../services/original-engines/scenes.cjs');
function folder(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'inner-story-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;
}
test('Light.vn reads explicit text in Scripts and refuses encrypted scenario entries',t=>{
 const dir=folder(t),file=path.join(dir,'game.vndat'),story='Scripts/chapter/01.txt';
 const files={[story]:'~背景 空.png\n"今日は晴れです。\n.よかった！\n~待機 100\n"また明日。"\n','Scripts/system/menu.txt':'"設定を変更します。','data.txt':'"消去する'};
 fs.writeFileSync(file,zip(files));assert.equal(sc.detect(dir),'lightvn');
 assert.equal(sc.ENGINES.lightvn.scenes(dir)[0].read().toString(),files[story]);
 assert.deepEqual(sc.read('lightvn',dir).flatMap(s=>s.lines),['今日は晴れです。\nよかった！','また明日。']);
 fs.writeFileSync(file,zip(files,{flagged:[story]}));assert.equal(sc.readable('lightvn',dir),false);
 assert.equal(sc.unsupportedReason(dir)?.code,'LIGHTVN_ENCRYPTED_SCRIPT');
});
for(const id of ['evbox','cpk'])test(id+' routes inner scenarios and discards UI, sound and movie resources',t=>{
 const dir=folder(t),file=path.join(dir,'story.cpk');
 const data=new Map([['ui/menu.txt','設定を初期化する。'],['dialog/01.ks','; コメントです\n【花】\n「朝ですよ」[p]'],['dialog/02.dtl','花: おはよう！'],['voice.awb','ボイス素材です。'],['opening.usm','動画素材です。'],['config.json','続きから始めます。']]);
 fs.writeFileSync(file,id==='cpk'?'CPK ':'EVB\0');
 const reader=require('../services/original-engines/'+(id==='cpk'?'cri-cpk':'evb')+'.cjs');
 const entries=Array.from(data,([name,text])=>({name,path:name.split('/'),size:Buffer.byteLength(text),original:Buffer.byteLength(text)}));
 t.mock.method(reader,'list',()=>id==='cpk'?entries:{files:entries});
 const reads=[];t.mock.method(reader,'read',(_,entry)=>{reads.push(entry.name);return Buffer.from(data.get(entry.name));});
 const result=sc.read(id,dir);
 assert.deepEqual(result.flatMap(s=>s.lines),['「朝ですよ」','おはよう！']);
 assert.deepEqual(result.map(s=>s.who),[['花'],['花']]);
 assert.deepEqual(reads,['dialog/01.ks','dialog/02.dtl']);
 const patched=sc.read(id,dir,new Map([['dialog/02.dtl',Buffer.from('小花: 早上好！')]]));
 assert.deepEqual(patched.map(s=>[s.patched,s.lines]),[[false,['「朝ですよ」']],[true,['早上好！']]]);
 for(const s of sc.ENGINES[id].scenes(dir))assert.equal(s.read().toString(),data.get(s.name));
});

function cpk(name,data){
 // One @UTF row with either u32 values or pointers into the string pool.
 function chunk(magic,fields){
  const items=Object.entries(fields),row=32+items.length*5,start=row+items.length*4;
  const b=Buffer.alloc(start),pool=[];
  function ref(s){const off=Buffer.concat(pool).length;pool.push(Buffer.from(s+'\0'));return off;}
  b.write('@UTF');b.writeUInt32BE(row-8,8);b.writeUInt32BE(start-8,12);
  b.writeUInt32BE(ref('Table'),20);b.writeUInt16BE(items.length,24);
  b.writeUInt16BE(items.length*4,26);b.writeUInt32BE(1,28);
  items.forEach(([k,v],i)=>{
   const string=typeof v==='string';b[32+i*5]=string?0x5a:0x54;
   b.writeUInt32BE(ref(k),33+i*5);b.writeUInt32BE(string?ref(v):v,row+i*4);
  });
  const table=Buffer.concat([b,...pool]),head=Buffer.alloc(16);
  table.writeUInt32BE(table.length-8,4);table.writeUInt32BE(table.length-8,16);
  head.write(magic);head.writeUInt32LE(table.length,8);return Buffer.concat([head,table]);
 }
 const b=Buffer.alloc(512);
 chunk('CPK ',{TocOffset:256,ContentOffset:512}).copy(b);
 chunk('TOC ',{DirName:'story',FileName:name,FileSize:data.length,FileOffset:256}).copy(b,256);
 return Buffer.concat([b,data]);
}
function evbox(name,data){
 const h=Buffer.alloc(79),opt=Buffer.alloc(53);
 opt.writeUInt32LE(data.length,2);opt.writeUInt32LE(data.length,49);
 const table=Buffer.concat([Buffer.alloc(16),Buffer.from(name+'\0','utf16le'),Buffer.of(2),opt]);
 h.write('EVB\0');h.writeUInt32LE(table.length+15,64);h[76]=1;
 return Buffer.concat([h,table,Buffer.alloc(4),data]);
}
for(const [id,pack] of Object.entries({cpk,evbox}))test(id+' refreshes its real directory after replacing a script with media',t=>{
 const dir=folder(t),file=path.join(dir,'data.cpk'),data=Buffer.from('花: おはよう！');
 fs.writeFileSync(file,pack('intro.dtl',data));
 assert.deepEqual(sc.read(id,dir).flatMap(s=>s.lines),['おはよう！']);
 fs.writeFileSync(file,pack('intro.ogg',data));fs.utimesSync(file,100,100);
 assert.equal(sc.readable(id,dir),false);
});

test('EVB overrides and archive entries keep their own script grammar and Chinese lines',t=>{
 const dir=folder(t),file=path.join(dir,'patch.cpk'),eng=sc.ENGINES.evbox;
 for(const [name,raw,translated] of [
  ['intro.dtl','花: おはよう！','小花: 早上好！'],
  ['intro.txt','おはよう！','早上好！']
 ]){
  fs.writeFileSync(file,evbox(name,Buffer.from(raw)));
  const [s]=sc.read('evbox',dir,new Map([[name,Buffer.from(translated)]]));
  assert.equal(s.patched,true);
  assert.deepEqual(s.lines,['早上好！']);
  if(name.endsWith('.dtl'))assert.deepEqual(s.who,['小花']);
  const patch=folder(t),translatedFile=path.join(patch,'translated.cpk');
  fs.writeFileSync(translatedFile,evbox(name,Buffer.from(translated)));
  const ot=require('../services/original-text.cjs');
  const built=ot.buildPatch({runtime:{engine:'evbox',file:dir}},translatedFile);
  assert.equal(built.patched,1);
  assert.deepEqual(built.script.lines,['早上好！']);
  const [entry]=eng.archiveEntries(file);
  assert.deepEqual(entry.parse().lines,['おはよう！']);
  const [bad]=sc.read('evbox',dir,new Map([[name,Buffer.alloc(0)]]));
  assert.deepEqual([bad.patched,bad.lines],[false,['おはよう！']]);
 }
});
for(const [id,pack,archive,member] of [['cpk',cpk,'data/script.cpk','intro.scx'],['evbox',evbox,'einsteinAP.cpk','intro.bin']]){
 test(id+' limits the old scanner to legacy layouts with no readable typed scene',t=>{
  const dir=folder(t),file=path.join(dir,archive),raw=Buffer.from('今日はよく晴れていますね。');
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const other=path.join(dir,'other.cpk');
  fs.writeFileSync(other,pack(member,raw));
  assert.equal(sc.readable(id,dir),false);
  fs.writeFileSync(file,pack(member,raw));
  assert.deepEqual(sc.read(id,dir).flatMap(s=>s.lines),[raw.toString()]);
  assert.ok(sc.ENGINES[id].sources(dir).includes(file));
  fs.writeFileSync(other,pack('intro.dtl',Buffer.from('花: また明日！')));
  assert.deepEqual(sc.read(id,dir).flatMap(s=>s.lines),['また明日！']);
  fs.writeFileSync(other,pack('intro.dtl',Buffer.from('[wait time="2"]')));
  assert.deepEqual(sc.read(id,dir).flatMap(s=>s.lines),[raw.toString()]);
  fs.writeFileSync(file,pack('menu.bin',raw));
  assert.equal(sc.readable(id,dir),false);
 });
}
