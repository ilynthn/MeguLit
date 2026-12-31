// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* GSX (services/original-engines/gsx.cjs): a made-up scenario, compiled and stored the way the engine does it */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const gsx=require('../services/original-engines/gsx.cjs'),scenes=require('../services/original-engines/scenes.cjs'),registry=require('../services/original-engines/registry.cjs');
const core=require('../services/adapter-probe-core.cjs');
const words=list=>{const b=Buffer.alloc(list.length*4);list.forEach((v,i)=>b.writeUInt32LE(v>>>0,i*4));return b;};
const utf16=s=>Buffer.from(s,'utf16le');

// each function: {name, calls: [[callee, ...arguments]]}, a string argument goes to the pool, a number stays in the code
function script(functions){
 const pool=[],code=[];
 functions.forEach((f,id)=>{
  const strings=[''];const out=[];
  for(const [callee,...args] of f.calls){
   out.push(9,0x77); // a line number between the calls
   for(const a of args)if(typeof a==='string'){strings.push(a);out.push(3,(strings.length-1<<16|0x20));}else out.push(3,(a<<16|0x21));
   out.push(4,(callee<<16|0x25));
  }
  code.push(words(out));
  const text=utf16(strings.join('\0')+'\0');if(f.calls.length)pool.push(words([id,text.length/2]),text);
 });
 const table=0x300,rows=Buffer.alloc(functions.length*0x80);let at=table+rows.length;
 functions.forEach((f,i)=>{rows.writeUInt32LE(i,i*0x80);rows.writeUInt32LE(at,i*0x80+4);utf16(f.name).copy(rows,i*0x80+0x10);at+=code[i].length;});
 const strings=Buffer.concat(pool),labels=words([0,2,0]),head=Buffer.alloc(table,0xff);
 head.write('GSCE',0,'latin1');head.writeUInt32LE(functions.length,0x18);head.writeUInt32LE(labels.length,0x1c);head.writeUInt32LE(strings.length,0x20);
 return Buffer.concat([head,rows,...code,labels,strings]);
}
function container(plain,version=0x30001){
 const blocks=Math.ceil(plain.length/1024),out=Buffer.alloc(32+blocks*1024),src=Buffer.concat([plain,Buffer.alloc(blocks*1024-plain.length)]);
 out.write('CRPT',0,'latin1');out.writeUInt32LE(version,4);out.writeUInt32LE(plain.length,8);
 const table=Buffer.alloc(1024);let x=0x915354a9n;for(let i=0;i<1024;i+=4){table.writeUInt32LE(Number(x),i);x=(x*0x41c64e6dn+0x3039n)&0xffffffffn;}
 for(let b=0;b<blocks;b++){let before=0,place=0x2c;for(let i=0;i<1024;i++){const c=src[b*1024+i]^table[i];out[32+b*1024+place]=c^before;before=c;place=i?(place+0x17)%1024:0x43;}}
 return out;
}
const SAY=5,TELL=6,PICTURE=7,story=n=>Array.from({length:n},(_,i)=>[TELL,`廊下を${'一二三四五六七八九'[i%9]}歩だけ進んだ。`+'……'.repeat(i),1]);
const functions=[
 {name:'start',calls:[]},
 {name:'第一章',calls:[
  [PICTURE,'背景\\廊下.png'],[PICTURE,'bg01'],...story(9),
  [SAY,'衛兵',1,'「止まれ」'],[SAY,'衛兵',1,'「名前は？」'],[SAY,'衛兵',1,'「\x05\u8000\u8000\u8de7さんか」'],[SAY,'門番',1,'「通っていいよ」'],[SAY,'門番',1,'「気をつけて」']]},
 {name:'第二章',calls:[[TELL,'朝になった。',1]]},
];
function game(t,nested=''){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-gsx-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,nested);fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'Opera.sce'),container(script(functions)));
 return root;
}

test('a GSX scenario reads by function, in order, with who speaks and without resource names',t=>{
 const list=scenes.ENGINES.gsx.scenes(game(t)).map(s=>({name:s.name,...s.parse()}));
 assert.deepEqual(list.map(s=>[s.name,s.lines.length]),[['第一章',14],['第二章',1]]);
 assert.deepEqual(list[0].lines.slice(-5),['「止まれ」','「名前は？」','「さんか」','「通っていいよ」','「気をつけて」']);
 assert.deepEqual(list[0].who.slice(-6),['','衛兵','衛兵','衛兵','門番','門番']);
 assert.deepEqual(list[1].lines,['朝になった。']);
});
test('the library and the probe know the game, also when the launcher sits two folders outside it',t=>{
 for(const nested of ['','game/本体']){
  const root=game(t,nested);fs.writeFileSync(path.join(root,'start.exe'),'MZ');
  assert.equal(registry.engineOf(root)?.name,'GSX (Mirai)');
  assert.equal(scenes.detect(root),'gsx');
  const r=core.probeGame({dir:root,executable:path.join(root,'start.exe')});
  assert.deepEqual([r.step,r.detected,r.lines],['ok','gsx',15]);
 }
});
test('a damaged or unknown container is refused, and another .sce is not taken for GSX',t=>{
 const good=container(script(functions));
 assert.throws(()=>gsx._internal.decrypt(container(script(functions),0x20001)),/GSX_UNSUPPORTED_VERSION/);
 assert.throws(()=>gsx._internal.decrypt(good.subarray(0,1500)),/GSX_TRUNCATED/);
 const broken=Buffer.from(good);broken[32+0x43]^=1;assert.throws(()=>gsx.parse(broken),/^Error: GSX_/);
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-gsx-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.writeFileSync(path.join(root,'other.sce'),'#pragma scene');assert.deepEqual(gsx.sources(root),[]);
});
