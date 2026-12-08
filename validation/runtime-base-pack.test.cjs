// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The dictionary index shipped in the base runtime pack (tools/runtime-base-pack.cjs): every entry of the source pack comes
   out unchanged, runtime/dictionaries/jmdict-index.sqlite is added, the pack unpacks with the installer's extractor (CRCs
   checked), and the unpacked runtime opens the shipped index at once (no JSON parse, no background build). A pack whose
   JSON does not match the index is not used (core/jmdict-index.cjs falls back as before). The manifest writer changes only
   the "base" entry of setup/runtime.json. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const Pack=require('../tools/runtime-base-pack.cjs');

/* a stored-entry zip with backslash names, like the packs made on Windows */
function zip(file,entries){const locals=[],records=[];let at=0;
 for(const [name,body] of entries){const n=Buffer.from(name),data=Buffer.from(body),crc=zlib.crc32(data),l=Buffer.alloc(30),r=Buffer.alloc(46);
  l.writeUInt32LE(0x04034b50,0);l.writeUInt16LE(10,4);l.writeUInt32LE(crc,14);l.writeUInt32LE(data.length,18);l.writeUInt32LE(data.length,22);l.writeUInt16LE(n.length,26);
  r.writeUInt32LE(0x02014b50,0);r.writeUInt16LE(10,4);r.writeUInt16LE(10,6);r.writeUInt32LE(crc,16);r.writeUInt32LE(data.length,20);r.writeUInt32LE(data.length,24);r.writeUInt16LE(n.length,28);r.writeUInt32LE(at,42);
  locals.push(l,n,data);records.push(r,n);at+=30+n.length+data.length;}
 const cd=Buffer.concat(records),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(entries.length,8);e.writeUInt16LE(entries.length,10);e.writeUInt32LE(cd.length,12);e.writeUInt32LE(at,16);
 fs.writeFileSync(file,Buffer.concat([...locals,cd,e]));}
const ZH=[{id:1,spellings:['言葉'],readings:['ことば'],definitions:['语言'],pos:['noun (common) (futsuumeishi)'],re_restr:[[]],re_nokanji:[false]}];

test('the base pack gains the index, keeps every entry, unpacks with the installer and is used at once',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-base-pack-'));t.after(()=>{try{require('../core/jmdict-index.cjs').close();}catch{}fs.rmSync(dir,{recursive:true,force:true,maxRetries:5});});
 const source=path.join(dir,'base.zip'),out=path.join(dir,'base-new.zip');
 zip(source,[['runtime\\node.exe','MZ node'],['runtime\\dictionaries\\jmdict.json',JSON.stringify(ZH)],['runtime\\dictionaries\\jmdict.english.json',JSON.stringify(ZH.map(e=>({...e,definitions:['word']})))],['runtime\\python\\python.exe','MZ py']]);
 const r=await Pack.pack(source,out);
 const before=Pack.centralDirectory(fs.readFileSync(source)).entries,after=Pack.centralDirectory(fs.readFileSync(out)).entries;
 assert.deepEqual(after.map(e=>e.name),[...before.map(e=>e.name),Pack.INDEX]);
 for(const [i,e] of before.entries())assert.ok(e.local.equals(after[i].local),e.name+' copied byte for byte');
 assert.equal(r.size,fs.statSync(out).size);assert.ok(r.indexBytes>0&&r.unpacked===before.reduce((n,e)=>n+e.usize,0)+r.indexBytes);
 /* the installer's extractor (core/runtime-packs.cjs uses it), with every CRC checked */
 const root=path.join(dir,'install');const Z=require('../core/zip-extract.cjs');await Z.extract(out,root,{verify:true});
 assert.ok(fs.existsSync(path.join(root,'runtime','dictionaries','jmdict-index.sqlite')));
 const previous=process.env.MEGULIT_ROOT;process.env.MEGULIT_ROOT=root;t.after(()=>{if(previous===undefined)delete process.env.MEGULIT_ROOT;else process.env.MEGULIT_ROOT=previous;});
 const J=require('../core/jmdict-index.cjs'),files=J.sourceFiles(path.join(root,'runtime','dictionaries'));
 const v=J.openFile(path.join(root,'runtime','dictionaries',J.SHIPPED),files);try{assert.deepEqual(v.keys.get('言葉'),[1]);assert.deepEqual(v.english.get(1).definitions,['word']);}finally{v.close();}
 assert.deepEqual(fs.readdirSync(path.join(root,'runtime','dictionaries')).sort(),['jmdict-index.sqlite','jmdict.english.json','jmdict.json']);
});

test('a pack without jmdict.json is refused, and the manifest writer changes only the base entry',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-base-pack-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 zip(path.join(dir,'voice.zip'),[['runtime\\aivis\\run.exe','MZ']]);
 await assert.rejects(Pack.pack(path.join(dir,'voice.zip'),path.join(dir,'o.zip')),/not the base pack/);
 const manifest=path.join(dir,'runtime.json');fs.copyFileSync(path.join(__dirname,'..','setup','runtime.json'),manifest);
 const before=JSON.parse(fs.readFileSync(manifest,'utf8').replace(/^﻿/,''));
 Pack.writeManifest(manifest,{size:123,unpacked:456,sha256:'AB'.repeat(32)},'9.9.9');
 const after=JSON.parse(fs.readFileSync(manifest,'utf8').replace(/^﻿/,''));
 assert.deepEqual({size:after.packs.base.size,unpacked:after.packs.base.unpacked,sha256:after.packs.base.sha256,url:after.packs.base.urls[0]},
  {size:123,unpacked:456,sha256:'AB'.repeat(32),url:'https://github.com/ilynthn/MeguLit/releases/download/runtime-v9.9.9/MeguLit-runtime-base-v9.9.9.zip'});
 const strip=m=>{const c=JSON.parse(JSON.stringify(m));delete c.packs.base;return c;};
 assert.deepEqual(strip(after),strip(before),'everything but the base entry stays');
});
