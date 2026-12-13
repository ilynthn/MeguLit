// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),zlib=require('node:zlib');
const sc=require('../services/original-engines/scenes.cjs');
const registry=require('../services/original-engines/registry.cjs');
const join=Buffer.concat,word=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
const half=n=>word(n).subarray(2);
const skip=!zlib.zstdCompressSync;

// Build a small SX directory with unrelated UI and executable code alongside
// the story. No data from a game is required for these tests.
function encode(buf,seed){
 const state=[123456789^Number(seed>>32n),362436069^Number(seed&0xffffffffn),521288629,88675123];
 function draw(){
  const x=state.shift(),w=state[2],t=x^(x<<11);
  state.push(w^(w>>>19)^t^(t>>>8));return state[3];
 }
 for(let i=0;i<4;i++)draw();
 for(let i=0;i+4<=buf.length;i+=4)buf.writeInt32LE(buf.readInt32LE(i)^(draw()>>>4)^(draw()<<12),i);
 return buf;
}
function write(dir,{folder='scenario',second='more.ks',size,version=1,storage='0',story='また雨だ。'}={}){
 const data=[],table=[],magic=0x2e62e76034bn;
 let offset=0;
 function member(text,flags){
  const raw=Buffer.from(text);
  const b=flags&1?join([word(size??raw.length),zlib.zstdCompressSync(raw)]):raw;
  if(!(flags&16))encode(b,magic^BigInt(offset)^(BigInt(b.length)<<16n));
  table.push(word(flags),word(offset),word(b.length));
  data.push(b,Buffer.alloc((-b.length)&15));offset+=Math.ceil(b.length/16);
 }
 member('[macro name=Test]\n例だ。\n[endmacro]\n{\n print("}"); // }\n print("表示しない");\n}\n',16);
 member('[jump storage={args["ks"] || "story.ks" }]\n',16);
 member('*start|\n[VOICE f="v001"]\n[OnName num="friend"]\n「待って！」\n[cpg]\n'+story+'\n[cpg]\n',1);
 member('*next|\n風が吹いた。\n[cpg]\n',0);
 member('タイトル\n',16);
 const names=['',storage,folder,'define.ks','main.ks','story.ks',second,'ui','title.ks'];
 const tree=(name,n)=>join([half(n),word(name),word(0xffffffff)]);
 const file=(name,i)=>join([half(0),word(name),word(i)]);
 const raw=join([word(version),word(0),word(names.length),
  ...names.map(s=>join([Buffer.from([Buffer.byteLength(s)]),Buffer.from(s)])),
  word(5),...table,half(1),word(1),word(0),word(1),word(offset),Buffer.alloc(24),half(0),
  tree(0,2),tree(2,4),file(3,0),file(4,1),file(5,2),file(6,3),tree(7,1),file(8,4)]);
 const payload=join([word(raw.length),zlib.zstdCompressSync(raw)]),stamp=0x916611ab;
 const n=BigInt(stamp|0),key=magic^n^((n+BigInt(payload.length))*961n-0x1e775n);
 const index=path.join(dir,'pkg','book-001(00).sx'),volume=path.join(dir,'pkg','book-001-0.sxstorage');
 fs.writeFileSync(index,join([Buffer.from('SSXXDEFL'),word(stamp),word(0),encode(payload,key)]));
 fs.writeFileSync(volume,join(data));
 return {index,volume};
}
function game(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sakana-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.mkdirSync(path.join(dir,'pkg'));fs.writeFileSync(path.join(dir,'sakanagl.dll'),'');
 return dir;
}
test('SakanaGL reads compressed and raw scenario KS, excluding macros, commands and UI',{skip},t=>{
 const dir=game(t),{volume}=write(dir);
 const read=()=>{const id=sc.detect(dir);return id?sc.read(id,dir).filter(s=>s.lines.length):[];};
 const first=read();
 assert.deepEqual(first.map(s=>[s.name,s.lines]),[
  ['scenario/story.ks',['「待って！」','また雨だ。']],['scenario/more.ks',['風が吹いた。']]]);
 assert.equal(first[0].voices[0],'v001');
 assert.deepEqual(registry.readersFor(dir),['sakanagl']);
 const before=sc.fingerprint('sakanagl',dir);
 fs.utimesSync(volume,100,100);
 assert.notEqual(sc.fingerprint('sakanagl',dir),before);
 write(dir,{story:'天晴了。'});
 assert.equal(read()[0].lines[1],'天晴了。');
});
test('SakanaGL rejects ambiguous, truncated or out-of-range packages',{skip},t=>{
 const dir=game(t),unreadable=()=>assert.equal(sc.readable('sakanagl',dir),false);
 unreadable();
 for(const options of [{folder:'menu'},{folder:'..'},{folder:'scenario/ja'},{second:'STORY.KS'},{storage:'../0'},
  {size:0x400001},{size:12},{version:2}]){write(dir,options);unreadable();}
 const {index,volume}=write(dir);
 fs.truncateSync(volume,128);unreadable();
 write(dir);fs.truncateSync(index,20);unreadable();
 write(dir);fs.copyFileSync(index,index.replace('(00)','(01)'));unreadable();
 fs.writeFileSync(path.join(dir,'intro.ks'),'隣の台詞です。[p]');
 assert.equal(sc.detect(dir),'kirikiri');
});
