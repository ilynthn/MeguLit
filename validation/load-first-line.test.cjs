// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 云端实测：没校准过的游戏读档后，对话框一直空着，点到下一句才有字。读档回来的那句（或那一整页）这次玩的时候已经说过，
   被当成回想页里的旧句丢掉了。回想页的字不会写在台词原来的位置上，引擎自己的绘制记录能分清。
   这里走真实的 HookNative → OverlayPlacement，断言交给阅读层的台词。 */
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),B=require('../core/engine-body.cjs'),YD=require('../core/yuris-draw.cjs');
const {live}=require('./helpers/engine-body-live.cjs');
const wait=ms=>new Promise(r=>setTimeout(r,ms)),said=g=>g.events.map(m=>m.hookSource).filter(Boolean);
/* the placement host answers for the page, as core/gal-native.cjs wires it */
function game(t,profile,client){const g=live(t,profile,{client});g.hook.enabled=true;g.hook.pageTurnedTo=text=>g.place.turnedTo(text)===true;g.hook.pageOver=false;return g;}

const YURIS=Profiles.apply(Profiles.profileFor({engine:'yuris'}),{draw:{engineTable:{engine:'yuris',cg:1,cgX:3,cgY:4,canvas:[800,600]}}},'test');
const draws=(serial,text,x,y)=>[...text].map((ch,i)=>`ToMe_DRAWRUN engine=yuris body=${serial} at=${i} layer=4f4de88 size=23,25 canvas=800,600 pen=${x+i*25},${y} text=${ch}`);
/* the engine draws the first characters, the hook delivers the line, the rest is typed */
async function yuris(g,serial,text,{x=231,y=451}={}){
 const all=draws(serial,text,x,y);for(const l of all.slice(0,4))YD.receive(g.hook,l);
 g.hook.source({text,origin:'live'},'EmbedYURISMessage');for(const l of all.slice(4))YD.receive(g.hook,l);await wait(20);
}
test('YU-RIS：读档时画面还被当成一页盖着，读档回来的那句马上给阅读层',async t=>{
 const g=game(t,YURIS,[800,600]),lines=['「これが人間の姿ですか」','「なんというか不思議な感じ」','「地味だね、それは」'];
 for(let i=0;i<3;i++){await yuris(g,65+i,lines[i]);await wait(700);}
 await wait(1500);g.hook.pageOver=true;const n=said(g).length;
 await yuris(g,68,lines[0]);await wait(100);
 assert.deepEqual(said(g).slice(n),[lines[0]]);
 assert.equal(g.page().lines.at(-1).text,lines[0]);assert.deepEqual(g.page().lines.at(-1).rects[0].slice(0,2),[231,451]);
});
test('YU-RIS：盖着的那一页自己写的旧句照样不读，不管引擎画没画它、画在哪',async t=>{
 const g=game(t,YURIS,[800,600]),lines=['「これが人間の姿ですか」','「なんというか不思議な感じ」'];
 for(let i=0;i<2;i++){await yuris(g,65+i,lines[i]);await wait(700);}
 await wait(1500);g.hook.pageOver=true;const n=said(g).length;
 g.hook.source({text:lines[0],origin:'live'},'EmbedYURISMessage');await wait(600);
 await yuris(g,67,lines[0],{x:80,y:120});await wait(600);
 assert.deepEqual(said(g).slice(n),[]);
});

const MALIE=Profiles.profileFor({engine:'malie',exe:'malie.exe'});
const row=(n,x,y)=>Array.from({length:n},(_,i)=>`${x+i*24},${y},24`).join(';');
const malie=(id,text,x,y)=>`ToMe_DRAWRUN engine=malie body=${id} at=0 canvas=1280,720 size=24 color=ffffffff pen=${row([...text].length,x,y)} text=${text}`;
const PAGE=['あの輝きがそれほどまでに眩しかった。','いずれにせよ、後は進むことで始めよう。','そう、今度こそ君を守り抜くために。'];
async function readPage(t){
 const g=game(t,MALIE,[1280,720]);
 for(let i=0;i<3;i++){B.receive(g.hook,malie(i+1,PAGE[i],203,79+i*36));g.hook.source({text:PAGE[i],origin:'live'},'MeguLitBody');await wait(700);}
 B.receive(g.hook,'ToMe_DRAWRUN engine=malie cleared=3');
 B.receive(g.hook,malie(4,'次の頁はここから始まる。',203,79));g.hook.source({text:'次の頁はここから始まる。',origin:'live'},'MeguLitBody');await wait(2300);
 return g;
}
test('Malie：读档回来的是由几句旧话组成的一整页，画在台词原来的位置上，当场给阅读层，不当成回想',async t=>{
 const g=await readPage(t),n=said(g).length,all=PAGE.join('');
 B.receive(g.hook,'ToMe_DRAWRUN engine=malie cleared=4');
 B.receive(g.hook,malie(5,all,203,79));g.hook.source({text:all,origin:'live'},'MeguLitBody');await wait(100);
 assert.deepEqual(said(g).slice(n),[all]);assert.ok(!g.events.some(m=>m.hookNativeLog===true));
});
test('Malie：台词还在页上时，回想把几句旧话并成一段送来，照样不读',async t=>{
 const g=await readPage(t),n=said(g).length;
 g.hook.source({text:PAGE.join(''),origin:'live'},'MeguLitBody');await wait(100);
 assert.deepEqual(said(g).slice(n),[]);assert.ok(g.events.some(m=>m.hookNativeLog===true));
});

/* the characters come one by one, and the text with the second of them: long before the engine says the whole message */
const NSCR=Profiles.profileFor({engine:'nscripter',exe:'nscr.exe'});
const SNOW='窓の外では、白い雪が静かに降り始めている。',WHERE='どちらへ行こうか。';
async function typed(g,id,text,{x=21,y=16,clear=true}={}){
 if(clear)B.receive(g.hook,`ToMe_DRAWRUN engine=nscripter cleared=${id-1}`);
 const one=(kind,at,s)=>B.receive(g.hook,`ToMe_DRAWRUN engine=nscripter ${kind}=${id} at=${at} canvas=640,461 size=26 color=ffffffff pen=${[...s].map((_,i)=>`${x+(at+i)*26},${y},26`).join(';')} text=${s}`),chars=[...text];
 chars.slice(0,2).forEach((c,i)=>one('typing',i,c));
 g.hook.source({text,origin:'live'},'NScripter');
 chars.slice(2).forEach((c,i)=>one('typing',i+2,c));
 for(let i=0;i<chars.length;i+=10)one('body',i,chars.slice(i,i+10).join(''));
 await wait(700);
}
for(const [name,rest] of [['过一会儿再读档',2500],['马上读档',0]])test('NScripter：'+name+'，读档画面还盖着时逐字打出来的那句，当场给阅读层',async t=>{
 const g=game(t,NSCR,[640,461]);await typed(g,49,SNOW);await typed(g,50,WHERE);await wait(rest);
 g.hook.pageOver=true;const n=said(g).length;await typed(g,51,SNOW);
 assert.deepEqual(said(g).slice(n),[SNOW]);assert.equal(g.page().lines.at(-1).text,SNOW);
});
test('NScripter：台词还在页上、或者旧句写在别处，盖着的那一页写的照样不读',async t=>{
 const g=game(t,NSCR,[640,461]);await typed(g,49,SNOW);await typed(g,50,WHERE);await wait(2000);
 g.hook.pageOver=true;const n=said(g).length;
 g.hook.source({text:SNOW,origin:'live'},'NScripter');await wait(600);
 await typed(g,51,SNOW,{y:200});assert.deepEqual(said(g).slice(n),[]);
});
