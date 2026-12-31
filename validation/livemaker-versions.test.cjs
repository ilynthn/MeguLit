// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31 (1225 row 39 A): user probes of free LiveMaker games stopped at LIVEMAKER_UNSUPPORTED_LSB_VERSION (5 games),
   LIVEMAKER_COUNT and LIVEMAKER_INVALID_CP932, because the reader knew LSB 117 and TpWord 102/105 only. The public pylivemaker
   layout covers LSB 103 to 117 and TpWord 100 to 105; fixtures/livemaker-versions holds scripts its own writer made at those
   versions (manifest.json says how). A version outside that range, and a script that is not CP932, are refused and the probe now
   says which file and what it lacks. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const L=require('../services/original-engines/livemaker.cjs'),reader=require('../services/original-engines/livemaker-reader.cjs');
const dir=path.join(__dirname,'fixtures/livemaker-versions'),fixture=n=>fs.readFileSync(path.join(dir,n));
const manifest=JSON.parse(fixture('manifest.json'));
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n>>>0);return b;},str=s=>{const b=Buffer.from(s);return Buffer.concat([u32(b.length),b]);};
const tmp=t=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-lsb-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;};

test('the version fixtures are the bytes pylivemaker wrote',()=>{
 assert.ok(manifest.files.length>=8);
 for(const f of manifest.files){const b=fixture(f.name);assert.equal(b.length,f.bytes,f.name);assert.equal(crypto.createHash('sha256').update(b).digest('hex'),f.sha256,f.name);assert.equal(b.readUInt32LE(0),f.lsb,f.name);}
});

test('LSB 103 to 116 (LiveMaker 2) and TpWord 102 to 104 read the same text as the LSB 117 original',()=>{
 const original=L.parse(fs.readFileSync(path.join(__dirname,'fixtures/livemaker/00000001.lsb'))).lines;
 assert.equal(original.length,6);
 for(const f of manifest.files.filter(f=>f.name.startsWith('lsb'))){
  const r=L.parse(fixture(f.name));
  assert.deepEqual(r.lines,original,f.name);assert.equal(r.scenarios[0].scenario.version,f.tpword,f.name);
 }
});

test('every command that gained a field, and variables, history-only variables and pictures in the text, at each version',()=>{
 for(const f of manifest.files.filter(f=>f.name.startsWith('mix'))){
  const r=L.parse(fixture(f.name),undefined,true);
  assert.deepEqual(r.commands.map(c=>c.type),[7,13,21,29,38,57,58,20],f.name);
  assert.deepEqual(r.lines,['あいう','え','お'],f.name+': a variable never joins or adds text');
  assert.equal(r.scenarios[0].target,'メッセージボックス',f.name);
  assert.equal(r.scenarios[0].scenario.version,f.tpword,f.name);
 }
});

test('versions outside 103 to 117 are refused, and the probe says which script and what it lacks',t=>{
 const root=tmp(t),scenes=require('../services/original-engines/scenes.cjs'),b=Buffer.from(fixture('lsb103-tp102.lsb'));
 for(const [version,words] of [[102,'更老'],[118,'更新']]){
  b.writeUInt32LE(version);assert.throws(()=>L.parse(b),e=>e.code==='LIVEMAKER_UNSUPPORTED_LSB_VERSION'&&e.version===version);
  fs.writeFileSync(path.join(root,'00000001.lsb'),b);
  const why=scenes.unsupportedReason(root);
  assert.equal(why?.code,'LIVEMAKER_UNSUPPORTED_LSB_VERSION');assert.match(why.detail,new RegExp(`00000001\\.lsb.*LSB 版本 ${version}.*103 到 117.*${words}`));
 }
 b.write('LiveMaker',0,'latin1');fs.writeFileSync(path.join(root,'00000001.lsb'),b);
 assert.match(reader.unsupportedDetail(root),/文本剧本/);
});

test('a long scene with thousands of decorators reads; a count the bytes cannot hold is still refused',()=>{
 const decorator=Buffer.concat([u32(1),Buffer.alloc(18),str(''),str('r'),Buffer.alloc(8)]),n=5000;
 const char=Buffer.concat([Buffer.from([1]),u32(0xffffffff),u32(0xffffffff),u32(0),Buffer.from([0x82,0xa0].reverse()),u32(n-1)]);
 const word=Buffer.concat([Buffer.from('TpWord105'),u32(n),...Array(n).fill(decorator),u32(0),u32(0),u32(1),char]);
 assert.equal(L.tpword(word).blocks[0].text,'あ');
 const lying=Buffer.from(word);lying.writeUInt32LE(0x7fffffff,9);
 assert.throws(()=>L.tpword(lying),e=>e.code==='LIVEMAKER_COUNT'&&e.at===9&&e.count===0x7fffffff);
});

test('a script that is not CP932 is refused with the file and the place',t=>{
 const root=tmp(t),b=Buffer.from(fs.readFileSync(path.join(__dirname,'fixtures/livemaker/00000001.lsb')));
 const at=b.indexOf(Buffer.from('MENUENAB'));assert.ok(at>4);b[at]=0xa0; // a byte CP932 has no character for
 fs.writeFileSync(path.join(root,'scene.lsb'),b);
 assert.equal(reader.unsupported(root),'LIVEMAKER_INVALID_CP932');
 assert.match(reader.unsupportedDetail(root),new RegExp(`^scene\\.lsb：第 ${at} 字节，.*Shift-JIS（CP932）`));
});

const glyphs=(version,n,one)=>{const c=version>=104;return Buffer.concat([Buffer.from('TpWord'+version),u32(0),...(c?[u32(0)]:[]),...(version>=105?[u32(0)]:[]),u32(n),Buffer.alloc(n*one.length,one)]);};
test('a small file of one-byte glyphs cannot ask for millions of them',()=>{
 const undent=Buffer.from([5]);
 assert.equal(L.tpword(glyphs(102,1000,undent)).glyphs.length,1000);
 assert.throws(()=>L.tpword(glyphs(102,(1<<20)+1,undent)),e=>e.code==='LIVEMAKER_COUNT'&&e.at===13);
});

test('a variable shown only in the history leaves the sentence whole; a value without a name splits it',()=>{
 // char あ, the variable glyph, char い, at TpWord 102 (named) and 100 (an empty expression)
 const char=b=>Buffer.concat([Buffer.from([1]),str(''),u32(0),Buffer.from(b).reverse(),u32(0xffffffff)]);
 const named=type=>Buffer.concat([Buffer.from([type]),u32(0xffffffff),u32(0),str(''),str('v')]);
 const old=Buffer.concat([Buffer.from([7]),u32(0xffffffff),u32(0)]);
 const lines=(version,middle)=>{
  const word=Buffer.concat([Buffer.from('TpWord'+version),u32(0),u32(3),char([0x82,0xa0]),middle,char([0x82,0xa2])]),scenario=L.tpword(word,undefined,true);
  const model=require('../services/original-engines/livemaker-rows.cjs').model({commands:[{type:20}],scenarios:[{command:0,scenario}]},'x');
  return [scenario.blocks.map(b=>b.text),model.records.map(r=>r.text)];
 };
 assert.deepEqual(lines(102,named(10)),[['あい'],['あい']]);
 assert.deepEqual(lines(102,named(7)),[['あ','い'],['あい']],'a named variable keeps its place in the row');
 assert.deepEqual(lines(100,old),[['あ','い'],['あ','い']]);
});

test('the refusal in a probe holds file names only: no folder, no word of the script',t=>{
 const root=tmp(t),b=Buffer.from(fs.readFileSync(path.join(__dirname,'fixtures/livemaker/00000001.lsb')));
 fs.writeFileSync(path.join(root,'scene.lsb'),b);fs.writeFileSync(path.join(root,'big.lsb'),Buffer.alloc(L.LIMITS.script+1));
 assert.equal(reader.unsupportedDetail(root),'big.lsb：LIVEMAKER_SCRIPT_BUDGET');
 fs.rmSync(path.join(root,'big.lsb'));
 for(const [at,value] of [[0,102],[0,118],[5,0xffffffff],[1766,0xffffffff]]){
  const broken=Buffer.from(b);broken.writeUInt32LE(value,at);fs.writeFileSync(path.join(root,'scene.lsb'),broken);
  const detail=reader.unsupportedDetail(root);
  assert.match(detail,/^scene\.lsb：第 \d+ 字节/);assert.ok(!detail.includes(path.basename(root))&&!detail.includes("undefined"),detail);
  for(const line of L.parse(b).lines)assert.ok(!detail.includes(line));
 }
});

// the fixture's one-byte glyphs (type, condition, link, speed, character, decorator: 19 bytes) set to other two-byte characters
function rewrite(chars){
 const b=Buffer.from(fs.readFileSync(path.join(__dirname,'fixtures/livemaker/00000001.lsb')));let n=0;
 for(let p=0;p+19<=b.length;p++)if(b[p]===1&&b[p+13]>=0x20&&b[p+13]<0x7f&&!b[p+14]&&[1,5,15].every(at=>b.readInt32LE(p+at)>=-1&&b.readInt32LE(p+at)<50)){b.writeUInt16LE(chars[n++%chars.length],p+13);p+=18;}
 assert.equal(n,93);return b;
}
test('a Chinese fan translation is named as one, by the reader and in the probe; other bytes that are not CP932 are not',t=>{
 const root=tmp(t),scenes=require('../services/original-engines/scenes.cjs'),core=require('../services/adapter-probe-core.cjs');
 // 我在这里等了你很久。他不知道的是，我们的愿望有三个 in GBK
 const chinese=[0xced2,0xd4da,0xd5e2,0xc0ef,0xb5c8,0xc1cb,0xc4e3,0xbadc,0xbec3,0xa1a3,0xcbfb,0xb2bb,0xd6aa,0xb5c0,0xb5c4,0xcac7,0xa3ac,0xced2,0xc3c7,0xb5c4,0xd4b8,0xcdfb,0xd3d0,0xc8fd,0xb8f6];
 fs.writeFileSync(path.join(root,'scene.lsb'),rewrite(chinese));fs.writeFileSync(path.join(root,'game.exe'),'MZ');
 const why=scenes.unsupportedReason(root);
 assert.equal(why.code,'LIVEMAKER_CHINESE_ONLY');assert.match(why.detail,/^scene\.lsb：.*中文.*日文原版/);
 const r=core.probeGame({dir:root,executable:path.join(root,'game.exe')});
 assert.deepEqual([r.step,r.detail,r.unsupported.code],['chinese-build','livemaker','LIVEMAKER_CHINESE_ONLY']);
 // Korean (EUC-KR 가나다라마바사) is refused as before
 fs.writeFileSync(path.join(root,'scene.lsb'),rewrite([0xb0a1,0xb3aa,0xb4d9,0xb6f3,0xb8b6,0xb9d9,0xbbe7,0xfefe]));
 assert.equal(reader.unsupported(root),'LIVEMAKER_INVALID_CP932');
});
