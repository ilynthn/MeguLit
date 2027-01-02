// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02 (S03, S51, S53, S54 of the cloud runs, NScripter games nobody calibrated): the reader wrote the first lines plain, the game's are bold.
   Once the player opened the game's backlog, every line after it was bold, and after a restart plain again. The font probe counts what the game
   draws: the dialogue MeguLit leaves undrawn is not counted, the title menu is. The engine side now names the dialogue's own font before its
   first character. Synthetic lines, no game data. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),B=require('../core/engine-body.cjs'),{live}=require('./helpers/engine-body-live.cjs'),{seededFor}=require('./helpers/kirikiri-seeded.cjs');
const {Reader}=require('../services/reader.cjs');
const OWN='ToMe_DRAWRUN engine=nscripter font=700 size=78 face=ＭＳ ゴシック';
const probe=(weight,chars)=>({type:'hookFont',engine:'gdi',probe:true,face:'ＭＳ ゴシック',size:78,weight,bold:weight>=600,chars,prerendered:''});
function play(t,profile){
 const {hook}=live(t,profile),gal={hooks:hook,preferences:{japaneseFont:'originalGothic',japaneseBold:false,japaneseFontSource:'game'},save(v){this.preferences=v;}};
 const reader=Object.assign(Object.create(Reader.prototype),{gal,gamePid:424243,fonts:null,emit(){}}),emit=hook.emit;
 hook.emit=m=>{emit.call(hook,m);if(m.type==='hookFont')reader.engineFont(m);};
 return {says:line=>B.receive(hook,line),probe:(...a)=>reader.engineFont(probe(...a)),font:()=>[gal.preferences.japaneseFont,gal.preferences.japaneseBold]};
}

test('NScripter 台词的粗细从第一句就和游戏一样；标题菜单的细体、开回想都不再改它',t=>{
 const g=play(t,Profiles.profileFor({engine:'nscripter'}));
 g.probe(400,119);g.says(OWN);assert.deepEqual(g.font(),['engine:ＭＳ ゴシック',true]);
 g.probe(400,441);assert.deepEqual(g.font(),['engine:ＭＳ ゴシック',true],'一局里不会变细');
});

test('游戏中途换了字体就跟着换；已适配的 NScripter 游戏照旧听字体统计',t=>{
 const g=play(t,Profiles.profileFor({engine:'nscripter'}));
 g.says(OWN);g.says('ToMe_DRAWRUN engine=nscripter font=400 size=60 face=ＭＳ 明朝');assert.deepEqual(g.font(),['engine:ＭＳ 明朝',false]);
 const seeded=play(t,seededFor('nscripter'));seeded.probe(400,119);seeded.says(OWN);assert.deepEqual(seeded.font(),['engine:ＭＳ ゴシック',false]);
});
