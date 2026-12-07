// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* engine-draw static signature test, SiglusEngine (docs/engine-draw-native.md, template: engine-draw-sig-yuris.test.cjs).
   1. the reference matcher (tools/engine-sigs/siglus-draw.cjs) on the fixture windows of CLANNAD (1.1.134.0), Summer Pockets
      (1.1.137.0) and 銀色、遥か (1.1.102.1, whose mwnd.print reaches add_msg through another code shape): the
      same functions, call sites, roles and msg field offsets the C++ matcher must also find (selftest/siglusdraw.cpp
      runs the same bytes);
   2. near misses match nothing;
   3. on the owner's exes when they are on this PC (matched by SHA-256, read only): the whole code section gives the
      fixture's answer. Skipped per exe when it is not here. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const S=require('../tools/engine-sigs/siglus-draw.cjs');
const fx=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures','engine-sigs','siglus-draw.json'),'utf8'));
const EXES={'clannad':'E:/GAL/CLANNAD/SiglusEngine_Steam.exe','summer-pockets':'E:/Steam/steamapps/common/Summer Pockets/SiglusEngine_Steam.exe'};
const segsOf=g=>g.segments.map(s=>({va:parseInt(s.va,16),code:Buffer.from(s.hex,'hex')}));
const byteAt=(segs,va)=>{for(const s of segs)if(va>=s.va&&va<s.va+s.code.length)return {s,o:va-s.va};return null;};

test('fixture windows: every function, call site and offset of both builds',()=>{
 assert.deepEqual(Object.keys(fx.games).sort(),['clannad','gin-iro-haruka','summer-pockets']);
 for(const [name,g] of Object.entries(fx.games)){
  const r=S.find(segsOf(g));
  assert.equal(r.ok,true,name+': '+r.why);
  assert.deepEqual(S.describe(r),g.expect,name);
  assert.deepEqual(Object.fromEntries(Object.entries(r.sites).map(([k,v])=>[k,v.length])),{selbtn:1,print:1,ruby:2,name:1,msgsel:1},name+': push roles');
  assert.deepEqual(Object.fromEntries(Object.entries(r.adds).map(([k,v])=>[k,v.length])),{backlog:2,line:1,namemsg:1},name+': add_msg callers');
 }
});

/* 2026-12-08: 銀色、遥か (SiglusEngine 1.1.102.1, 2016) pushes mwnd.print's arguments as  lea eax,[ebp-x]; mov ecx,esi; push eax;
   lea eax,[ebp+x]; push eax  where 1.1.134 / 1.1.137 push [ebp+c] / [ebp+8]; without that shape the matcher said
   "no mwnd.print call of add_msg" and the draw hooks (roles, the source hide) stayed off for the whole build */
test('1.1.102.1: the dialogue caller of add_msg is found by its own shape, the rest is the same layout',()=>{
 const g=fx.games['gin-iro-haruka'],r=S.find(segsOf(g));
 assert.equal(r.ok,true,r.why);
 assert.deepEqual(S.describe(r).adds,{backlog:['0x5aaeac','0x5aaf38'],namemsg:['0x5b6089'],line:['0x623566']});
 const p=byteAt(segsOf(g),0x623566);assert.equal(p.s.code.subarray(p.o-10,p.o).toString('hex').replace(/^(8d45)..(8bce508d45)..(50)$/,'$1??$2??$3'),'8d45??8bce508d45??50');
 assert.deepEqual([g.expect.vec,g.expect.off],[fx.games.clannad.expect.vec,fx.games.clannad.expect.off],'same msg / moji layout as the later builds');
 /* the same bytes with that call's tail changed: the line caller is unknown again, nothing is hooked */
 const segs=segsOf(g).map(s=>({va:s.va,code:Buffer.from(s.code)})),q=byteAt(segs,0x623566);q.s.code[q.o-1]=0x51;
 const broken=S.find(segs);assert.equal(broken.ok,false);assert.match(broken.why,/no mwnd\.print call of add_msg/);
});

test('both builds: same moji layout and msg fields, only the addresses move',()=>{
 const a=fx.games.clannad.expect,b=fx.games['summer-pockets'].expect;
 assert.equal(a.vec,'0x1ac');assert.deepEqual(a.off,b.off);assert.equal(a.vec,b.vec);
 assert.notEqual(a.push,b.push,'different builds, different addresses: nothing may be hard-coded');
 /* what the manual reverse engineering found in CLANNAD (msg::add_msg 0x5ddaa0, vector<moji>::push_back 0x5b4a00,
    msg::clear 0x5dbf60, ruby layout pushes at 0x5deaba / 0x5ded7a) */
 assert.deepEqual([a.addMsg,a.push,a.clear,a.sites.ruby],['0x5ddaa0','0x5b4a00','0x5dbf60',['0x5deaba','0x5ded7a']]);
 /* msg::frame 0x5dcd30 (screen x = (int)param+0x14 + [ebp+0x24]), the colour lookup 0x5b26b0 over the vector at 0xbac4c0 */
 assert.deepEqual([a.frame,a.colorFn,a.colors,b.frame,b.colorFn,b.colors],['0x5dcd30','0x5b26b0','0xbac4c0','0x5dce80','0x5b27f0','0xbad4c0']);
 assert.deepEqual([a.off.frameX,a.off.frameY,a.off.frameArgX,a.off.frameArgY],['0x14','0x18','0x24','0x28']);
});

test('the optional parts stay optional: without msg::frame / the colour lookup the rest still matches',()=>{
 for(const [name,g] of Object.entries(fx.games)){
  const segs=segsOf(g).map(s=>({va:s.va,code:Buffer.from(s.code)}));
  for(const s of segs){const i=s.code.indexOf(Buffer.from([0xf3,0x0f,0x2c,0x7e]));if(i>=0)s.code[i+1]=0x90;const j=s.code.indexOf(Buffer.from([0x8b,0x4d,0x0c,0x8b,0x10,0x8b,0x40,0x04]));if(j>=0)s.code[j]=0x90;}
  const r=S.find(segs);assert.equal(r.ok,true,name);assert.equal(r.frame,undefined,name);assert.equal(r.colorFn,undefined,name);
 }
});

test('near misses never match: bracket check, a ruby call site, clear, an extra unknown push',()=>{
 for(const [name,g] of Object.entries(fx.games)){
  const fresh=()=>segsOf(g).map(s=>({va:s.va,code:Buffer.from(s.code)}));
  let segs=fresh();for(const s of segs){const i=s.code.indexOf(Buffer.from([0x0c,0x30,0x00,0x00,0x74]));if(i>0){s.code[i]=0x0d;break;}}
  assert.equal(S.find(segs).ok,false,name+': bracket check broken');
  segs=fresh();let p=byteAt(segs,parseInt(g.expect.sites.ruby[0],16));p.s.code[p.o-1]=0x02;
  assert.equal(S.find(segs).ok,false,name+': ruby call site changed');
  segs=fresh();p=byteAt(segs,parseInt(g.expect.clear,16));p.s.code[p.o+5]=0x0c;
  assert.equal(S.find(segs).ok,false,name+': clear head changed');
  /* a seventh call of push the matcher cannot place: refuse rather than guess its role */
  segs=fresh();const push=parseInt(g.expect.push,16),extra=Buffer.alloc(16,0x90),va=0x10000000;
  extra[8]=0xe8;extra.writeInt32LE(push-(va+8+5),9);segs.push({va,code:extra});
  const r=S.find(segs);assert.equal(r.ok,false,name+': unknown push');assert.match(r.why,/unknown pushes/);
 }
});

/* further exes of this PC, by SHA-256: MEGULIT_SIGLUS_EXES = paths separated by ';' */
for(const exe of String(process.env.MEGULIT_SIGLUS_EXES||'').split(';').filter(Boolean)){
 test('local exe '+path.basename(exe)+': the whole code section gives the answer of its fixture',{skip:!fs.existsSync(exe)&&'not on this PC'},()=>{
  const buf=fs.readFileSync(exe),sha=crypto.createHash('sha256').update(buf).digest('hex'),g=Object.values(fx.games).find(x=>x.sha256===sha);
  const r=S.scanFile(exe);assert.equal(r.ok,true,r.why);if(g)assert.deepEqual(S.describe(r),g.expect);
 });
}
for(const [name,exe] of Object.entries(EXES)){
 const here=fs.existsSync(exe);
 test('owner\'s exe '+name+': the whole code section gives the fixture\'s answer',{skip:!here&&'not on this PC'},()=>{
  const buf=fs.readFileSync(exe),sha=crypto.createHash('sha256').update(buf).digest('hex');
  const r=S.scanFile(exe);assert.equal(r.ok,true,r.why);
  if(sha!==fx.games[name].sha256)return; /* another build of the same game: it must still match, the addresses may differ */
  assert.deepEqual(S.describe(r),fx.games[name].expect);
 });
}
