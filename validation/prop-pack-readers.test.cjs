// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Property tests of the archive readers that take files the user picks (docs/bug-ledger.md, docs/assumptions-audit.md「封包读取」):
   an archive written by a reference writer reads back byte for byte, and a damaged one (cut short, bytes flipped, junk
   appended) never crashes the reader: it answers, or throws one of the reader's own codes, which the interface translates.
   - E327 zip extraction (core/zip-extract.cjs: Japanese import, EPUB books, hot update, dictionaries, remote games);
   - #995 (NPK2: an unknown key reported as an index error) and E580 NPK index (core/nitroplus-npk.cjs);
   - Nitroplus NPA index and entries (core/nitroplus-npa.cjs, Japanese import of N2System titles);
   - E700 LZMA (services/original-engines/lzma.cjs, Unity asset bundles): random bytes end in LZMA_* in bounded time.
   The 2003 script.pak of 沙耶の唄（沙耶之歌） and damaged NPK2 entry data still throw raw zlib / OpenSSL / RangeError messages
   (assumptions audit「封包读取」4): their tests come with the fix. */
const test=require('node:test'),assert=require('node:assert/strict'),zlib=require('node:zlib');
const {check,checkAsync,gen}=require('./helpers/prop.cjs');
const zip=require('../core/zip-extract.cjs');
const npk=require('../core/nitroplus-npk.cjs');
const npa=require('../core/nitroplus-npa.cjs');
const lzma=require('../services/original-engines/lzma.cjs');

/* ---- reference writers ---- */
function makeZip(files){const locals=[],central=[];let off=0;
 for(const [name,data,method] of files){const n=Buffer.from(name,'utf8');const body=method===8?zlib.deflateRawSync(data):data;const crc=zlib.crc32(data);
  const lh=Buffer.alloc(30);lh.writeUInt32LE(0x04034b50,0);lh.writeUInt16LE(20,4);lh.writeUInt16LE(0x800,6);lh.writeUInt16LE(method,8);lh.writeUInt32LE(crc,14);lh.writeUInt32LE(body.length,18);lh.writeUInt32LE(data.length,22);lh.writeUInt16LE(n.length,26);
  const ch=Buffer.alloc(46);ch.writeUInt32LE(0x02014b50,0);ch.writeUInt16LE(20,4);ch.writeUInt16LE(20,6);ch.writeUInt16LE(0x800,8);ch.writeUInt16LE(method,10);ch.writeUInt32LE(crc,16);ch.writeUInt32LE(body.length,20);ch.writeUInt32LE(data.length,24);ch.writeUInt16LE(n.length,28);ch.writeUInt32LE(off,42);
  locals.push(lh,n,body);central.push(ch,n);off+=30+n.length+body.length;}
 const cd=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(off,16);
 return Buffer.concat([...locals,cd,end]);}
/* an unencrypted NPA: names stored minus the per-byte name key, data zlib-compressed when `compressed` */
function makeNpa(files,{compressed=false,k1=0x1234,k2=0x55}={}){
 const key=npa.archiveKey('',k1,k2),rows=[],bodies=[];let off=0;
 files.forEach(([name,data],i)=>{const raw=Buffer.from(name,'latin1');const stored=Buffer.from(raw);for(let x=0;x<raw.length;x++)stored[x]=(raw[x]-npa.nameByte(x,i,key))&0xff;
  const body=compressed?zlib.deflateSync(data):data;const tail=Buffer.alloc(17);tail[0]=2;tail.writeInt32LE(0,1);tail.writeUInt32LE(off,5);tail.writeUInt32LE(body.length,9);tail.writeUInt32LE(data.length,13);
  const len=Buffer.alloc(4);len.writeInt32LE(raw.length,0);rows.push(len,stored,tail);bodies.push(body);off+=body.length;});
 const index=Buffer.concat(rows),head=Buffer.alloc(41);head.write('NPA\x01',0,'latin1');head.writeInt32LE(k1,7);head.writeInt32LE(k2,11);head[15]=compressed?1:0;head[16]=0;
 head.writeInt32LE(files.length,17);head.writeInt32LE(0,21);head.writeInt32LE(files.length,25);head.writeUInt32LE(index.length,37);
 return Buffer.concat([head,index,...bodies]);}

/* ---- generators: the archive's content, and a damage applied to its bytes ---- */
const content=gen.array(gen.tuple(gen.bytes({max:300}),gen.oneOf([8,0])),{min:1,max:4});
/* kind 0: cut at fraction a; 1: set byte at fraction a to b (and c); 2: append b junk bytes */
const damage=gen.tuple(gen.int(0,2),gen.int(0,999),gen.int(0,255),gen.int(0,999));
function damaged(buf,[kind,a,b,c]){const at=x=>Math.floor(x/1000*buf.length);
 if(kind===0)return buf.subarray(0,at(a));
 if(kind===1){const out=Buffer.from(buf);if(out.length){out[at(a)]=b;out[at(c)]^=0xff;}return out;}
 return Buffer.concat([buf,Buffer.alloc(1+b%64,a&0xff)]);}
/* what a reader may throw: its own codes, never a raw RangeError / zlib / OpenSSL message */
const owns=(e,re)=>{assert.ok(e instanceof Error,'threw a non-Error');assert.match(e.message,re,`raw error: ${e.code||''} ${e.message}`);};

test('E327: a zip reads back byte for byte, and a damaged one throws only IMPORT_* codes', async () => {
 await checkAsync('zip',gen.tuple(content,damage,gen.bool()),async([files,dmg,bounded])=>{
  const list=files.map(([data,method],i)=>['dir/文件'+i+'.txt',data,method]);const good=makeZip(list);
  const opts=bounded?{maxIndex:1<<20,maxEntries:100}:{};
  const entries=await zip.entries(good,opts);assert.deepEqual(entries.map(e=>e.name),list.map(f=>f[0]));
  for(const [k,e] of entries.entries())assert.ok((await zip.readMember(good,e,1<<20)).equals(list[k][1]));
  const bad=damaged(good,dmg);let got;try{got=await zip.entries(bad,opts);}catch(e){owns(e,/^IMPORT_(EXTRACT_FAILED|NPA_LIMIT)$/);return;}
  for(const e of got){try{const d=await zip.readMember(bad,e,1<<20);assert.ok(d.length<=1<<20);}catch(x){owns(x,/^IMPORT_NPA_(ZIP|LIMIT|ENCRYPTED)$/);}}
 },{seed:327,runs:400});
});

test('#995 E580: an NPK2 reads back, and a damaged one fails as NPK_NOT_NPK2 / NPK_HEADER / NPK_KEY', () => {
 check('npk index',gen.tuple(content,damage),([files,dmg])=>{
  const map=Object.fromEntries(files.map(([data],i)=>['nss/s'+i+'.nss',data]));
  const good=npk.createNpk(map,{iv:Buffer.alloc(16,7)});const arc=npk.readNpkAny(good);
  for(const e of arc.entries)assert.ok(npk.npkData(arc,e).equals(map[e.name]));
  try{const back=npk.readNpkAny(damaged(good,dmg));assert.ok(Array.isArray(back.entries));}catch(e){owns(e,/^NPK_(NOT_NPK2|HEADER|KEY)$/);}
 },{seed:995,runs:300});
});

test('NPA: an unencrypted archive reads back, and a damaged one fails as NPA_* (index) or reads within its sizes', () => {
 check('npa',gen.tuple(content,damage,gen.bool()),([files,dmg,compressed])=>{
  const list=files.map(([data],i)=>['scene\\s'+i+'.nss',data]);const good=makeNpa(list,{compressed});
  const arc=npa.readIndex(good,null);assert.deepEqual(arc.entries.map(e=>e.name),list.map(f=>f[0].replace('\\','/')));
  for(const [k,e] of arc.entries.entries())assert.ok(npa.npaData(arc,e,{maxOutputLength:1<<20}).equals(list[k][1]));
  let bad;try{bad=npa.readIndex(damaged(good,dmg),null);}catch(e){owns(e,/^NPA_(MAGIC|HEADER|INDEX|SCHEME|LIMIT)$/);return;}
  for(const e of bad.entries){try{npa.npaData(bad,e,{maxOutputLength:1<<20});}catch(x){assert.ok(x instanceof Error);}}
 },{seed:41,runs:400});
});

test('E700: LZMA on random bytes answers or throws LZMA_*, quickly', () => {
 check('lzma',gen.tuple(gen.bytes({max:200}),gen.int(0,5000)),([src,size])=>{
  const t=Date.now();try{const out=lzma.decode(src,size);assert.ok(out.length<=size);}catch(e){owns(e,/^LZMA_/);}
  assert.ok(Date.now()-t<1000,'slow');
 },{seed:700,runs:400});
});
