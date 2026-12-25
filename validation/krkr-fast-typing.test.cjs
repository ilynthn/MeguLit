// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 blind run of an uncalibrated KiriKiri game: clicked through fast, a sentence that left before its readings came never got them; and while
   the game typed, MeguLit's characters came after the game's own wait mark, some of them cut in half (the reader's window is painted only
   inside its regions, and a new character's region came a frame or two after it). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const TP=require('../core/text-paths.cjs'),Profiles=require('../core/profiles/index.cjs'),{seeded}=require('./helpers/kirikiri-seeded.cjs');
const file=path.join(__dirname,'krkr-line-without-wait.test.cjs'),source=fs.readFileSync(file,'utf8'),rig=new Module(file,module);
rig.filename=file;rig.paths=Module._nodeModulePaths(path.dirname(file));
rig._compile(source.slice(0,source.indexOf("test('the key:"))+'\nmodule.exports={stage};',file);
const {stage}=rig.exports,uncalibrated=()=>Profiles.profileFor({engine:'kirikiri'});
let chromium;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}

test('a sentence that left before its readings came still gets them, in a game nobody calibrated only',()=>{
 assert.equal(Profiles.get(uncalibrated(),'page.oldLineRuby',null),true);
 assert.notEqual(Profiles.get(seeded(),'page.oldLineRuby',null),true);
});

test('KiriKiri tells the characters as it draws them, not at its next 100 ms tick',()=>{
 let now=5000;const typedBy=profile=>{const s=stage(profile),at=[];s.st.track.constructor('return globalThis')().System={getTickCount:()=>now};
  for(const c of '「別に良いだろ、サークルの'){now+=20;s.say(c);const n=s.reports.filter(r=>r.includes(' typing=1 ')).length;at.push(n);}return {s,at};};
 const {s,at}=typedBy(uncalibrated());
 assert.ok(at.at(-1)>=6,'told while typing, with no tick in between: '+at);
 const last=TP.parseChars(s.reports.filter(r=>r.includes(' typing=1 ')).at(-1));assert.ok([...last.text].length>=11,last.text);
 assert.equal(typedBy(seeded()).at.at(-1),0,'a seeded game: as before');
});

const code=fs.readFileSync(path.join(__dirname,'..','web','reader','modules','text-place.js'),'utf8');
const html=`<!doctype html><html><head><meta charset="utf-8"><style>.sentence-window{position:fixed;left:100px;bottom:20px;width:800px;height:150px}
.megulit-cn-row{display:block;position:fixed}</style></head><body><main><div class="sentence-window megulit-hook-reader"><div class="sentence-text"></div><div class="megulit-cn-row"><span class="megulit-cn-output"></span></div></div></main></body></html>`;
test('the next characters\' places are painted ahead while the game types a sentence the reader does not have yet',{skip:!chromium&&'no playwright-core',timeout:60000},async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});await page.setContent(html);
  await page.evaluate(()=>{window.MeguLitProfile={get:(k,d)=>k==='page.rowsAsTyped'||k==='page.rowContinues'?true:d};const b=window.__megulitChinese={};b.galPreferences=()=>({});b.galLayoutInfo=()=>({clientX:0,clientY:0,clientWidth:1280,clientHeight:720});});
  await page.addScriptTag({content:code});
  const got=await page.evaluate(async()=>{
   const b=window.__megulitChinese,frames=n=>new Promise(r=>{const f=()=>n--?requestAnimationFrame(f):r();f();});b.textPlaceMode({on:true});b.textPlaceAnchor(true);
   const boxes=(t,y)=>[...t].map((c,i)=>[200+i*26,y,26,26]),send=(...rows)=>b.textPlacePage({awake:true,armed:true,engineRows:true,client:[1280,720],lines:rows.map(([t,y],i)=>({id:'k:'+(i+1),text:t,rects:boxes(t,y)}))});
   const ahead=(x,y)=>[...document.querySelectorAll('#megulit-page-ahead i')].some(i=>{const r=i.getBoundingClientRect();return r.left<=x&&r.right>=x+26&&r.top<=y&&r.bottom>=y+26;});
   send(['一つ目。',300],['二つ',336]);await frames(4);const during=ahead(252,336),second=ahead(278,336);
   await new Promise(r=>setTimeout(r,900));const after=ahead(252,336);
   /* the whole sentence in one report: the game has drawn it, its wait mark stands there */
   document.querySelector('.sentence-text').innerHTML=[...'三つ目はもう少し長い文です。'].map(c=>`<span class="char-token">${c}</span>`).join('');
   b.textPlacePage({awake:true,armed:true,engineRows:true,client:[1280,720],lines:[{id:'k:9',text:'三つ目はもう少し長い文です。',rects:boxes('三つ目はもう少し長い文です。',300)}]});
   await frames(2);return {during,second,after,missing:document.querySelectorAll('.sentence-text .megulit-unplaced').length};
  });
  /* after: 2026-12-25 the room of the page's text stays once it is typed out, so that the next sentence is not cut for a frame; nothing is
    painted in it and the press on it is the game's (interaction.js empty) */
  assert.deepEqual(got,{during:true,second:true,after:true,missing:0});
 }finally{await browser.close();}
});
