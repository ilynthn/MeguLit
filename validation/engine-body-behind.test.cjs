// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 (徒花異譚（徒花异谭）, "skip to the next choice" into the opening movie): thirty lines of forty characters came faster than they were told. Every
   character sent its whole line to the reader again and read the settings file once more, and the lines went on over the movie for 2.6 s. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Body=require('../core/engine-body.cjs'),Profiles=require('../core/profiles/index.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const busy=ms=>{const t=performance.now();while(performance.now()-t<ms);};
const engine=()=>{const e=[...Body.ENGINES].find(e=>{const p=structuredClone(Profiles.profileFor({engine:e}));p.draw.engineBody=true;return Body.asked(p);});return e;};
function game(slow){
 const profile=structuredClone(Profiles.profileFor({engine:engine()}));profile.draw.engineBody=true;const sent=[];
 return {sent,profile,hidingWanted:true,state:{},preferences:{},gamePid:()=>7,now:()=>Date.now(),keepsUp:HookNative.prototype.keepsUp,emit:m=>{sent.push(m);busy(slow);},charRects(){},pageEmptied(){},layoutHold(){}};
}
const TEXT=[...'眠れないというよりも、眠りきれないのが問題なのだが、そんなことはどうでもいい。'];
const type=h=>TEXT.forEach((c,i)=>{h.keepsUp?.();Body.receive(h,`ToMe_DRAWRUN engine=${h.profile.engine} typing=1 at=${i} canvas=1280,720 size=32 color=ffffffff pen=${208+i*20},530,20 text=${c}`);});
test('behind the game, the characters that wait are told together and the last word is the whole of them',async()=>{
 const h=game(10);type(h);await new Promise(r=>setImmediate(r));
 const rows=h.sent.filter(m=>m.typing);assert.ok(rows.length>0&&rows.length<=8,rows.length+' of '+TEXT.length);assert.equal(rows.at(-1).text,TEXT.join(''));
});
test('keeping up, every character is told as it comes',()=>{const h=game(0);type(h);assert.equal(h.sent.filter(m=>m.typing).length,TEXT.length);});
test('the settings asked for with every message are read from the disk only once they have changed',()=>{
 const {readKept}=require('../core/json-file.cjs'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-kept-')),file=path.join(dir,'a.json'),real=fs.readFileSync;let reads=0;
 fs.readFileSync=(...a)=>{if(a[0]===file)reads++;return real(...a);};
 try{
  assert.deepEqual(readKept(file,{none:1}),{none:1});fs.writeFileSync(file,'{"a":[1]}');
  readKept(file).a.push(2);for(let i=0;i<50;i++)assert.deepEqual(readKept(file),{a:[1]},'nobody changes the kept one');assert.equal(reads,1);
  fs.writeFileSync(file,'{"a":[1,2,3]}');assert.deepEqual(readKept(file),{a:[1,2,3]});
  fs.writeFileSync(file,'{');assert.deepEqual(readKept(file,{none:1}),{none:1});fs.rmSync(file);assert.deepEqual(readKept(file,{none:1}),{none:1});
 }finally{fs.readFileSync=real;fs.rmSync(dir,{recursive:true,force:true});}
});
