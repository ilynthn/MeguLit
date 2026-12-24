// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 an OpenGL game nobody calibrated: its lines are read where the program converts them (WideCharToMultiByte). The text and the
   translation came, but the GPU layer was hooked and never told a line, so no original was hidden, no character had a place and every
   click on a word turned the page. The stream stays read-only; its line now tells the GPU layer what to look for
   (hide.gpuByConvertedText; the bridge's half is HookBridge --self-test ConvertedGpuSelfTest). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs'),{HookNative}=require('../core/hook-native.cjs'),{LayoutLearn}=require('../core/layout-learn.cjs');
const {seededFor}=require('./helpers/kirikiri-seeded.cjs');
const LINE='それは、稲妻のような切っ先だった。',CLIENT=[1280,720];

test('on for a game nobody calibrated, whatever its engine; a seeded game and the kernel keep main\'s way, and the bridge is told nothing',t=>{
 const hook=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},()=>{},()=>{},()=>0);hook.trace=()=>{};t.after(()=>hook.stop());
 const sent=p=>{hook.profile=p;return hook.bridgeProfile().gpuByConvertedText;};
 for(const engine of ['fpd','kirikiri','nscripter','unknown'])assert.equal(sent(Profiles.profileFor({engine,exe:'C:/g/game.exe'})),true,engine);
 for(const p of [Profiles.apply(Profiles.profileFor({}),{},'test'),seededFor('kirikiri'),seededFor('nscripter')])assert.equal(sent(p),Profiles.get(p,'hide.gpuByConvertedText',false)===true?true:undefined);
 for(const e of ['kirikiri','nscripter','bgi','siglus'])assert.equal(sent(seededFor(e)),undefined,e+' with a seed');
});

function game(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'converted-gpu-')),events=[];let now=1000;
 const hook=new HookNative({native:dir,hook:dir,logs:dir},e=>events.push(e),()=>{},()=>now);clearInterval(hook.timer);hook.trace=()=>{};hook.send=()=>{};
 hook.profile=Profiles.profileFor({engine:'fpd',exe:'C:/g/game.exe'});hook.process={stdin:{writable:false}};hook.ownTextFn=()=>true;
 return {hook,events};
}
test('the line the GPU layer learned the page from is the reader\'s as soon as its glyphs are left out',t=>{
 const {hook,events}=game();t.after(()=>{hook.process=null;hook.stop();});
 hook.notify({hookSource:LINE,hookSequence:3,hookGameDraws:true,hookTranslationApart:'bottom'});
 const rects=[...LINE].map((_,i)=>[200+i*28,120,28,28].join(',')).join(';'),rec=h=>'ToMe_CHARS engine=gpu line=3 hidden='+h+' sw='+CLIENT[0]+' sh='+CLIENT[1]+' vx=0 vy=0 vw='+CLIENT[0]+' vh='+CLIENT[1]+' n='+LINE.length+' rects='+rects+' text='+LINE;
 hook.charRects(rec(0));assert.equal(hook.state.hookGameDraws,true,'found, still drawn by the game');
 hook.charRects(rec(1));assert.equal(hook.state.hookGameDraws,false,'left out by the game: the reader draws it');assert.equal(hook.state.hookTranslationApart,'');
 assert.ok(events.some(e=>e.type==='hookCharRects'&&e.hidden===true));
});

test('a page that fills from the top keeps its translation at one edge',()=>{
 const learn=new LayoutLearn({}),row=y=>({box:[200,y,600,30],ink:[200,y,600,30],from:200,cols:''}),side=(...ys)=>{learn.rows({source:LINE,rows:ys.map(row),cw:CLIENT[0],ch:CLIENT[1]});return learn.textSide;};
 assert.equal(side(120),'bottom');
 /* only the newest row is read: the ones above it are dimmed */
 assert.equal(side(210),'bottom');assert.equal(side(250),'bottom');assert.equal(side(120,250),'bottom');
 assert.equal(side(560),'top','a text box at the bottom');assert.equal(side(400),'top');
});
