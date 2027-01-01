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
const PAGE=[...'やった！やった！やったよ～～～っ！白陵柊合格だよ！！どうだ！見たか！最初、恐くて、ぜんぜん番号見れなかった。'],ROW=[...'本気で、まじで、しょんぼりしちゃったんだから～。'];
const cell=(h,kind,n,chars,at=0)=>{h.keepsUp?.();Body.receive(h,`ToMe_DRAWRUN engine=${h.profile.engine} ${kind}=${n} at=${at} canvas=1024,600 size=24 color=ffffffff pen=${chars.map((c,i)=>`${88+(at+i)%24*25},${24+28*Math.floor((at+i)/24)},25`).join(';')} text=${chars.join('')}`);};
const page=h=>{PAGE.forEach((c,i)=>cell(h,'typing',1,[c],i));for(let i=0;i<PAGE.length;i+=16)cell(h,'body',1,PAGE.slice(i,i+16),i);Body.receive(h,`ToMe_DRAWRUN engine=${h.profile.engine} cleared=1`);h.sent.length=0;};
test('a page the game empties and draws again with one more row comes back whole, not letter by letter',async()=>{
 const h=game(0);Object.assign(h,{forgetGameLineColor(){},languageCheck(){},japaneseGuard(){},clearChoices(){}});page(h);
 const all=[...PAGE,...ROW];for(let i=0;i<all.length;i++){cell(h,'typing',2,[all[i]],i);if(i%40===0)await new Promise(r=>setImmediate(r));}
 await new Promise(r=>setImmediate(r));
 const rows=h.sent.filter(m=>m.typing).map(m=>m.text);
 assert.ok(rows.length>0&&rows.length<=4,rows.length+' of '+all.length);assert.ok(rows.every(r=>r.length>=PAGE.length),'no part of the page that stood there: '+rows.map(r=>r.length));
 assert.equal(rows.at(-1),all.join(''));
});
test('a sentence that begins like the last one and is typed slowly is still seen being typed',async()=>{
 const h=game(0);Object.assign(h,{forgetGameLineColor(){},languageCheck(){},japaneseGuard(){},clearChoices(){}});page(h);
 for(let i=0;i<12;i++){cell(h,'typing',2,[PAGE[i]],i);await new Promise(r=>setTimeout(r,30));}
 const rows=h.sent.filter(m=>m.typing).map(m=>m.text.length);assert.ok(rows.length>=3&&rows.at(-1)>=9,rows.join());
});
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
