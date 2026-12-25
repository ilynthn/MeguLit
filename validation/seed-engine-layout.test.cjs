// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 素晴らしき日々 (2026-12-25, its own seed): the engine knew where each character of the line stands and in what colour, but the seed, which
   measured neither, kept the game off that layer. The line stood 62 px below and 80 px right of the game's, white where the game writes black. */
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),{HookNative}=require('../core/hook-native.cjs');
const BUILD='f52f44c9a30cf061c286b6a16f4560802e307309c9610e08169f29ce9da94bf1';
const input={engine:'BGI',exe:'Z:/no/BGI.exe',title:'素晴らしき日々',exeSha256:BUILD};
const run=()=>{const h=Object.create(HookNative.prototype);
 Object.assign(h,{state:{},sent:[],target:{pid:7,started:'1'},identity:'7:1',emit(){},send(m){this.sent.push(m);},trace(){},notify(){},drawSync(){},reapplyConfig(){this.applied=(this.applied||0)+1;}});
 h.setProfile(Profiles.profileFor(input),input,'7:1');return h;};

test('a game whose seed leaves the layout to the engine draws the line where the engine puts it, once the engine side found it',()=>{
 const before=Profiles.profileFor(input);assert.equal(before.draw.engineBody,false,'not found yet: as the seed says');
 const p=Profiles.profileFor({...input,layoutReady:'bgi'});
 assert.equal(p.draw.engineBody,true);assert.equal(p.draw.sourceHide&1,1);assert.equal(p.hide.drawsHidden,true);assert.equal(p.page.reportClear,true);
 assert.equal(p.source.ocrScenePages,true,"the seed's own finding stays");assert.equal(p.gameKey,before.gameKey);
 const mine=Profiles.profileFor({...input,layoutReady:'bgi',user:{page:{reportClear:false}}});assert.equal(mine.page.reportClear,false,"the player's own setting still wins");
});
test('the run takes it from the message of the engine side',()=>{
 const h=run();assert.equal(h.profile.draw.engineBody,false);
 h.layoutFound('bgi','7:1');assert.equal(h.profile.draw.engineBody,true);assert.equal(h.applied,1);
});
/* 2026-12-25 (穢翼のユースティア live): its seed kept the game off the layer too: file paths were read as lines on the title, then the line was calibrated from
   the picture and drawn over the game's own */
test('穢翼のユースティア (its seed only names the stream): the engine places the line there too',()=>{
 const eustia={engine:'BGI',exe:'Z:/no/BGI.exe',exeSha256:'17a4dc70dcc6dfa2b11c8cb48a5f846aac3c7e58cced04e8a1303115a4343add'};
 assert.equal(Profiles.profileFor(eustia).draw.engineBody,false);
 const p=Profiles.profileFor({...eustia,layoutReady:'bgi'});assert.equal(p.draw.engineBody,true);assert.equal(p.draw.sourceHide&1,1);assert.equal(p.hide.drawsHidden,true);assert.equal(p.page.reportClear,true);
});
test('a seed that does not say so runs as it did',()=>{
 const p=Profiles.profileFor({engine:'CMVS',exe:'Z:/no/cmvs32.exe',exeSha256:'8b09e6b23e0eeaecccf6a584cb94720d239c00f177ed02036ab8845120d99197',layoutReady:'cmvs'});
 assert.match(p.layers,/seed/);assert.equal(p.draw.engineBody,false);
});
