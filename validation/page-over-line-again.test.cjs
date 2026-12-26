// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A page of the game's own over the dialogue (backlog, settings, save / load) opens, closes, and another one opens over the same
   line (2026-12-25 cloud runs: RPG Maker MV backlog then save page, MeguLit's line stayed over the save list). The engine reports the
   line cleared, then the same line hidden again on its boxes, then cleared again. Every engine: the line goes under each page and
   comes back after it. Real OverlayPlacement with each engine's own profile. */
const test=require('node:test'),assert=require('node:assert/strict');
const {OverlayPlacement}=require('../core/overlay-placement.cjs');
const Profiles=require('../core/profiles/index.cjs');

const TEXT='じゃあ、一緒に行きましょう。';
function run(engine,profile){
 const sent=[],place=new OverlayPlacement({send:m=>sent.push(m)});
 place.wanted=()=>true;place.profile=profile;place.configure({},{bound:true,clientWidth:816,clientHeight:624});sent.length=0;
 const rects=[...TEXT].map((_,i)=>[18+28*i,466,28,28]);
 const record=shown=>({type:'hookCharRects',engine,line:5,hidden:shown,sw:816,sh:624,viewport:[0,0,816,624],rects:shown?rects:[],text:shown?TEXT:''});
 /* what the reader is told at each step: is MeguLit's line on screen afterwards */
 let onScreen=false;
 const step=m=>{const from=sent.length;place.hook(m);for(const x of sent.slice(from)){
  if(x.type==='textPlace'&&x.gone)onScreen=false;else if(x.type==='textPlace'&&x.text===TEXT&&Array.isArray(x.rects))onScreen=true;
  else if(x.type==='textPlacePage'&&Array.isArray(x.lines))onScreen=x.lines.some(l=>l.text===TEXT);}
  return onScreen;};
 const seen=[step(record(true)),step(record(false)),step(record(true)),step(record(false)),step(record(true))];
 place.stop();
 return seen;
}
const profiles={
 'RPG Maker MV (no seed)':['rpgm',Profiles.profileFor({engine:'rpgmaker',exe:'C:/g/Game.exe',folder:'C:/g',title:'t'})],
 "Ren'Py (no seed)":['renpy',Profiles.profileFor({engine:'renpy',exe:'C:/g/game.exe',folder:'C:/g',title:'t'})],
 'KiriKiri (no seed)':['krkr',Profiles.profileFor({engine:'kirikiri',exe:'C:/g/krkr.exe',folder:'C:/g',title:'t'})],
 'Unity (no profile)':['unity',{}],
};
for(const [name,[engine,profile]] of Object.entries(profiles))
 test(name+': placed, under a page, back, under a second page, back',()=>{
  assert.deepEqual(run(engine,profile),[true,false,true,false,true]);
 });
