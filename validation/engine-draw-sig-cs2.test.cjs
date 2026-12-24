// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* engine-draw static signature test, CatSystem2 (docs/engine-draw-native.md, same template as YU-RIS).
   1. the reference matcher (tools/engine-sigs/cs2-draw.cjs) on the fixture snippets: one hit each with the record offsets
      and stack slots the C++ matcher must also find (native/megulithook/selftest/cs2draw.cpp runs the same bytes);
   2. near misses match nothing: another record register in the y half, a branch onto the instruction boundary inside the
      hooked bytes, no glyph call; a byte pair that only looks like a branch into the middle of an instruction is no branch;
   3. which composers a build is read through: 1 to 4 origin composers and at most one direct one, one record layout
      (2026-12-08: the 2023 builds with *UTF8 string classes have two origin composers);
   4. on the owner's exes when they are on this PC (read only): ISLAND.exe (and its Chinese patch exe, same code) and
      アマカノ2+'s cs2.exe have their composers at the fixture's places, plus one text anchor and one raster anchor.
      MEGULIT_CS2_EXES=<exe>;<exe>... adds other CatSystem2 builds: each must be readable by the same rule. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const C=require('../tools/engine-sigs/cs2-draw.cjs');
const fx=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures','engine-sigs','cs2-draw.json'),'utf8'));
const ISLAND=['E:/GAL/ISLAND/ISLAND/ISLAND.exe','E:/GAL/ISLAND/ISLAND/ISLAND_CHS.exe'];
const AMAKANO2PLUS=process.env.MEGULIT_CS2_AMAKANO2PLUS||'';/* the path of アマカノ2+'s cs2.exe, when it is on this PC */
const hitsOf=name=>{const s=fx.snippets[name];return C.find(Buffer.from(s.hex,'hex'),parseInt(s.va,16));};

test('fixture snippets: one composer each, record offsets, stack slots',()=>{
 assert.deepEqual(Object.keys(fx.snippets).sort(),['amakano2plus-direct','amakano2plus-origin-a','amakano2plus-origin-b','island-direct','island-origin']);
 for(const [name,s] of Object.entries(fx.snippets)){
  const va=parseInt(s.va,16),hits=C.find(Buffer.from(s.hex,'hex'),va);
  assert.equal(hits.length,1,name);const h=hits[0],e=s.expect;
  assert.deepEqual([h.hook-va,h.shape,h.rec,h.x,h.y,h.char,h.size,h.colour,h.bx,h.ox],[e.hookOffset,e.shape,e.rec,e.x,e.y,e.char,e.size,e.colour,e.bx,e.ox],name);
 }
 /* the record layout the exact ISLAND adapter (ToMeIslandDraw.h) reads: char +4, fill +8, x +0x10, y +0x14, size +0x1c; the 2023 build keeps it */
 for(const name of ['island-origin','amakano2plus-origin-a','amakano2plus-origin-b','amakano2plus-direct']){const o=fx.snippets[name].expect;assert.deepEqual([o.char,o.colour,o.x,o.y,o.size],[4,8,0x10,0x14,0x1c],name);}
});

test('near misses never match',()=>{
 for(const [name,s] of Object.entries(fx.snippets)){
  const b=Buffer.from(s.hex,'hex'),va=parseInt(s.va,16),at=s.expect.hookOffset,y=s.expect.shape==='origin'?at+18:at+11;
  const c=Buffer.from(b);c[y+1]^=0x01;assert.equal(C.find(c,va).length,0,name+': y read through another register');
  const d=Buffer.from(b);d[at-0x20]=0xeb;d[at-0x1f]=0x20-2+3;assert.equal(C.find(d,va).length,0,name+': a jump onto the boundary between the two hooked instructions');
  const e=Buffer.from(b);for(let i=0;i<at;i++)if(e[i]===0xff&&e[i+2]===0x04&&(e[i+1]&0xf8)===0x50)e[i]=0x90;assert.equal(C.find(e,va).length,0,name+': no glyph call');
 }
});

test('アマカノ2+: a byte pair that reads as a jump into the middle of a hooked instruction does not hide a composer',()=>{
 /* 2026-12-08: 0x79 bytes after each message-window composer of this build stands `mov [esp+0x70],eax`; its displacement
    0x70 and the next byte, read as `jo`, point 6 bytes into the hooked bytes. No instruction starts there, so nothing can
    jump there; the scan used to refuse the composer for it, and the runtime hook stayed off for the whole game. */
 for(const name of ['amakano2plus-origin-a','amakano2plus-origin-b']){
  const s=fx.snippets[name],b=Buffer.from(s.hex,'hex'),at=s.expect.hookOffset;
  const stray=at+0x79;assert.deepEqual([b[stray],b[stray+1]],[0x70,0x8b],name+': the fixture holds the byte pair');
  assert.equal(stray+2+b.readInt8(stray+1),at+6,name+': read as a jump it lands 6 bytes into the hook');
  assert.equal(hitsOf(name).length,1,name+': the composer is found');
 }
 /* every offset inside the hooked bytes: only the boundary (at + 3) is a place a branch can land */
 const s=fx.snippets['island-origin'],b=Buffer.from(s.hex,'hex'),va=parseInt(s.va,16),at=s.expect.hookOffset;
 for(const into of [1,2,3,4,5,6]){const d=Buffer.from(b);d[at-0x20]=0xeb;d[at-0x1f]=0x20-2+into;assert.equal(C.find(d,va).length,into===3?0:1,'a jump shape pointing at +'+into);}
});

test('which composers a build is read through: 1 to 4 origin, at most two direct, one record layout',()=>{
 const island=[...hitsOf('island-direct'),...hitsOf('island-origin')],amakano=[...hitsOf('amakano2plus-direct'),...hitsOf('amakano2plus-origin-a'),...hitsOf('amakano2plus-origin-b')];
 const a=C.pick(island);assert.deepEqual([a.ok,a.origin.length,a.direct.length],[true,1,1],'ISLAND: one of each');
 const b=C.pick(amakano);assert.deepEqual([b.ok,b.origin.length,b.direct.length],[true,2,1],'アマカノ2+: both message-window composers are read');
 const origin=hitsOf('island-origin')[0],direct=hitsOf('island-direct')[0];
 assert.equal(C.pick([origin]).ok,true,'no direct composer is fine');
 assert.equal(C.pick([direct]).ok,false,'no message-window composer: nothing to read');
 assert.equal(C.pick([]).ok,false);
 assert.equal(C.pick([origin,origin,origin,origin]).ok,true);
 assert.equal(C.pick([origin,origin,origin,origin,origin]).ok,false,'more origin composers than the hook has gates');
 assert.equal(C.pick([origin,direct,direct]).direct.length,2,'two direct composers, one per encoding (2017)');
 assert.equal(C.pick([origin,direct,direct,direct]).ok,false,'three direct composers');
 const other=C.pick([origin,{...origin,char:6}]);assert.equal(other.ok,false,'composers that read different record layouts');assert.match(other.why,/record layouts differ/);
 assert.deepEqual([other.origin,other.direct],[[],[]],'a build that is not read gets no hook at all');
});

test('a run\'s code units: Shift-JIS characters or UTF-16 code units',()=>{
 const sjis=[0x82b1,0x82f1,0x82c9,0x82bf,0x82cd,0x8142],utf16=[...'こんにちは。'].map(c=>c.charCodeAt(0));
 assert.equal(C.wideRun(sjis,false),false,'Shift-JIS kana stay Shift-JIS');
 assert.equal(C.wideRun(utf16,false),true,'UTF-16 kana are no Shift-JIS characters: the run is UTF-16 whatever its class');
 assert.equal(C.wideRun([0x41,0x42],false),false);assert.equal(C.wideRun([0x41,0x42],true),true,'units that could be either follow the owner\'s class');
 assert.equal(C.wideRun([0x8a00],false),true,'a trail byte of 0 is no Shift-JIS character (言 as UTF-16)');
 assert.equal(C.wideRun([0x8449],false),false);assert.equal(C.wideRun([0x8449],true),true,'葉 as UTF-16 is also a valid Shift-JIS pair: the class decides');
 assert.equal(C.wideRun([0x837f],false),true,'trail 0x7f is no Shift-JIS character');
});

for(const exe of ISLAND){
 test('owner\'s exe '+path.basename(exe)+': one composer of each shape, one text and one raster anchor',{skip:!fs.existsSync(exe)&&'not on this PC'},()=>{
  const buf=fs.readFileSync(exe),t=C.textOf(buf),hits=C.find(t.code,t.va),a=C.anchors(t.code,t.va),f=fx.exes.island;
  assert.deepEqual(hits.map(h=>'0x'+h.hook.toString(16)),f.hooks);
  assert.deepEqual(hits.map(h=>h.shape),['direct','origin']);
  assert.deepEqual([a.text.map(v=>'0x'+v.toString(16)),a.raster.map(v=>'0x'+v.toString(16))],[f.text,f.raster]);
  /* the owner classes the runtime maps to roles are in this build */
  const cls=C.classes(buf);for(const k of ['kcTaskStringPlane','kcTaskStringPlane2','kcTaskStringPlaneNv','kcFEScriptObjButton','kcFEScriptObjString','kcTaskMesList'])assert.ok(cls.includes(k),k);
  if(path.basename(exe)==='ISLAND.exe')assert.equal(crypto.createHash('sha256').update(buf).digest('hex'),f.sha256);
 });
}

test('owner\'s exe アマカノ2+ cs2.exe: one direct and two origin composers, the anchors, the *UTF8 classes',{skip:!(AMAKANO2PLUS&&fs.existsSync(AMAKANO2PLUS))&&'MEGULIT_CS2_AMAKANO2PLUS not set'},()=>{
 const buf=fs.readFileSync(AMAKANO2PLUS),f=fx.exes.amakano2plus;
 assert.equal(crypto.createHash('sha256').update(buf).digest('hex'),f.sha256);
 const t=C.textOf(buf),hits=C.find(t.code,t.va),a=C.anchors(t.code,t.va);
 assert.deepEqual(hits.map(h=>'0x'+h.hook.toString(16)),f.hooks);
 assert.deepEqual(hits.map(h=>h.shape),['direct','origin','origin']);
 assert.equal(C.pick(hits).ok,true,'the runtime hook reads this build');
 assert.deepEqual([a.text.map(v=>'0x'+v.toString(16)),a.raster.map(v=>'0x'+v.toString(16))],[f.text,f.raster]);
 const cls=C.classes(buf);for(const k of ['kcTaskStringPlane','kcTaskStringPlaneUTF8','kcTaskStringPlaneNvUTF8','kcFEScriptObjStringUTF8','kcFEScriptObjNvStringUTF8','kcFEScriptObjLogStringUTF8','kcFEScriptObjButton','kcTaskMesList'])assert.ok(cls.includes(k),k);
});

for(const exe of (process.env.MEGULIT_CS2_EXES||'').split(';').filter(Boolean)){
 test('other CatSystem2 build '+exe,()=>{
  const t=C.textOf(fs.readFileSync(exe)),picked=C.pick(C.find(t.code,t.va));
  assert.equal(picked.ok,true,picked.why);
 });
}
