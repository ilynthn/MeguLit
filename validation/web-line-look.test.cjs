// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24 (塩味の夢の中: the game's pink letters with a pale shadow were drawn in place with a black outline and a dark glow). The page
   tells the outline and shadows of its own letters (draw.webLook, on for a TyranoScript game nobody calibrated) and the reader draws them. */
const test=require('node:test'),assert=require('node:assert/strict');
const {formatChars,parseChars}=require('../core/text-paths.cjs'),Profiles=require('../core/profiles/index.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
const S=require('../web/reader/modules/game-style.js');
const line=look=>({engine:'web',line:3,hidden:true,sw:1280,sh:720,viewport:[0,0,1280,720],rects:[[10,20,27,40],[37,20,27,40]],text:'僕だ',em:27,color:'ff859d',look});

test('the look of the letters survives the wire; an unknown shape is dropped and the line stays',()=>{
 for(const look of ['none','s:0.07:000000ff','h:0.04:0.04:0.1:ffc0cbcc;h:-0.04:0:0:ffffffff'])assert.equal(parseChars(formatChars(line(look))).look,look);
 for(const look of [undefined,'red','h:1:2:000000','s:1:00000000 text=x']){const m=parseChars(formatChars(line(look)));assert.equal(m.look,undefined);assert.equal(m.text,'僕だ');assert.equal(m.em,27);}
});

test('the placement hands the look to the reader with the colour',()=>{
 const sent=[],p=new OverlayPlacement({send:m=>sent.push(m)});
 p.configure({hookReplace:true},{bound:true,clientWidth:1280,clientHeight:720,gameProfile:Profiles.profileFor({engine:'tyrano'})});p.hiding=true;
 p.hook(parseChars(formatChars(line('none'))));
 assert.deepEqual(sent.filter(m=>m.type==='textPlace').map(m=>[m.color,m.look]),[['#ff859d','none']]);
});

test('no outline in the game: none in the reader, its shadow is the game\'s; an outline keeps its colour; without a look nothing changes',()=>{
 const s={...S.defaults,textColor:'#fffaf2'},paint=look=>S.linePaint(s,'僕だ','#ff859d',look?{fill:'#ff859d',look}:null);
 const bare=paint('h:0.04:0.04:0.1:ffc0cbcc');
 assert.equal(bare.color,'#ff859d');assert.equal(bare.bare,true);assert.equal(bare.edge,'');assert.equal(bare.glow,'0.04em 0.04em 0.1em #ffc0cbcc');
 assert.equal(paint('none').glow,'none');
 const edged=paint('s:0.07:102030ff');assert.equal(edged.edge,'#102030ff');assert.equal(edged.bare,undefined);assert.equal(edged.glow,'none');
 const plain=paint();assert.equal(plain.glow,undefined);assert.equal(plain.bare,undefined);
 assert.equal(S.linePaint({...s,colorSource:'user'},'僕だ','#ff859d',{fill:'#ff859d',look:'none'}),null,'the player\'s own colour stays first');
});

test('on for a TyranoScript game nobody calibrated only',()=>{
 assert.equal(Profiles.get(Profiles.profileFor({engine:'tyrano'}),'draw.webLook',null),true);
 for(const engine of ['','kirikiri','rpgmaker'])assert.equal(Profiles.get(Profiles.profileFor({engine}),'draw.webLook',null),false,engine);
});
