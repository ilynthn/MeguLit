// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Counterexamples the property tests of the archive readers found (docs/assumptions-audit.md「封包读取」4): the Steam
   沙耶の唄（沙耶之歌） port reads the 2003 script.pak and the game's script.npk; a damaged script.pak threw zlib's own
   「unexpected end of file」/「incorrect data check」 or a RangeError, a damaged script.npk segment threw OpenSSL's
   「bad decrypt」, and the import page showed that English text as the reason. A damaged archive now fails as PAK_DATA /
   NPK_DATA / NPK_INDEX, which the page explains in Chinese, English and Japanese; an intact one reads as before. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const npk=require('../core/nitroplus-npk.cjs');
const saya=require('../core/saya-script-port.cjs');

function rng(seed){let s=seed>>>0;return()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
const r=rng(20261208),int=(lo,hi)=>lo+Math.floor(r()*(hi-lo+1));
const bytes=n=>Buffer.from(Array.from({length:n},()=>int(0,255)));
/* cut short, a byte changed, or junk appended */
function damage(buf){const kind=int(0,2);if(kind===0)return buf.subarray(0,int(0,buf.length-1));
 if(kind===1){const out=Buffer.from(buf);out[int(0x114,out.length-1)]^=1+int(0,254);return out;}return Buffer.concat([buf,bytes(int(1,40))]);}
const mine=(fn,re)=>{try{fn();return true;}catch(e){assert.match(e.message,re,`raw error: ${e.code||''} ${e.message}`);return false;}};

test('a damaged 2003 script.pak fails as PAK_DATA (or PAK_FORMAT), never with zlib\'s or a RangeError\'s text', () => {
 let failures=0;
 for(let run=0;run<400;run++){
  const files={};for(let k=int(1,3);k>0;k--)files['nss/s'+k+'.txt']=bytes(int(0,300));
  const good=npk.createPak(files);
  for(const e of npk.readPak(good))assert.ok(e.read().equals(files[e.name]),'an intact archive reads back');
  const bad=damage(good);let list=null;
  if(mine(()=>{list=npk.readPak(bad);},/^PAK_(DATA|FORMAT)$/))for(const e of list)if(!mine(()=>e.read(),/^PAK_DATA$/))failures++;else{}
  else failures++;}
 assert.ok(failures>50,'the damage reaches the reader');
});

test('a damaged script.npk segment or index fails as NPK_DATA / NPK_INDEX', () => {
 for(let run=0;run<200;run++){
  const files={};for(let k=int(1,3);k>0;k--)files['nss/s'+k+'.nss']=bytes(int(1,300));
  const good=npk.createNpk(files,{iv:Buffer.alloc(16,run&0xff)});const arc=npk.readNpk(good);
  for(const e of arc.entries)assert.ok(npk.npkData(arc,e).equals(files[e.name]));
  const seg=arc.entries[0].segments[0];const bad=Buffer.from(good);bad[seg.offset+int(0,seg.stored-1)]^=0x5a;
  const broken=npk.readNpk(bad);for(const e of broken.entries)mine(()=>npk.npkData(broken,e),/^NPK_DATA$/);
  /* the index: a changed byte under the right key */
  const idx=Buffer.from(good);idx[0x20+int(0,idx.readUInt32LE(0x1c)-1)]^=1+int(0,254);
  mine(()=>npk.readNpk(idx),/^NPK_(INDEX|KEY|HEADER)$/);}
});

test('the Steam port of 沙耶の唄 reports a damaged 2003 script.pak as PAK_DATA, and the import page explains it in three languages', () => {
 const scene='media/script/nps/s01.nps';
 const steam=npk.createNpk({[scene]:Buffer.from('「こんにちは」\n','utf8')},{key:npk.KEYS.saya,iv:Buffer.alloc(16,3)});
 const pak=npk.createPak({'nss/s01.txt':Buffer.from('「こんにちは」\n','latin1')});
 assert.throws(()=>saya.build(steam,pak.subarray(0,pak.length-9)),{message:'PAK_DATA'});
 const app=fs.readFileSync(path.join(__dirname,'..','web','app.js'),'utf8');
 for(const code of ['PAK_DATA','NPK_DATA','NPK_INDEX']){
  const texts=[...app.matchAll(new RegExp(code+":'((?:[^'\\\\]|\\\\.)+)'",'g'))].map(m=>m[1]);
  assert.equal(texts.length,3,`${code}: Chinese, English and Japanese text`);
  assert.match(texts[0],/损坏/);assert.match(texts[1],/damaged/);assert.match(texts[2],/壊れて/);}
});
