// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 core/profiles/engines/kirikiri.cjs `uncalibrated` is what the engine file advises for a KiriKiri game no seed knows (layer
   engine-uncalibrated: the engine's own rows, drawn pieces, give-back). A game with a seed of its own never gets that layer: it runs on
   the kernel and the engine diff, and its seed pins what it needs. The tests of that kernel behaviour stand for such a game and take
   their profile here: the same input, built as core/profiles/index.cjs builds it for a game a seed knows. */
const Profiles=require('../../core/profiles/index.cjs');
/* the same for any engine file that advises uncalibrated games (NScripter: its own reader for the dialogue and the select menu) */
/* 2026-12-23 the layer also carries the part every engine gets (core/profiles/uncalibrated.cjs); a game a seed knows gets neither */
const generic=require('../../core/profiles/uncalibrated.cjs');
function liftAdvice(file){
 const advice=file?.uncalibrated,had=!!file&&'uncalibrated' in file,keep={...generic};
 if(had)delete file.uncalibrated;for(const k of Object.keys(generic))delete generic[k];
 return ()=>{Object.assign(generic,keep);if(had)file.uncalibrated=advice;};
}
function seededFor(engine,input={}){
 /* a framework (naninovel, utage) takes the advice of its parent engine's file */
 const back=liftAdvice(Profiles.loadEngine(Profiles.engineId(engine)||engine));
 try{return Profiles.profileFor({engine,...input});}finally{back();}
}
const seeded=(input={})=>seededFor('kirikiri',input);
/* any engine, named as the library names it (input.engine); an engine with no file builds the profile without the advice all the same */
function seededInput(input={}){
 const id=Profiles.engineId(input.engine),back=liftAdvice(id?Profiles.loadEngine(id):null);
 try{return Profiles.profileFor(input);}finally{back();}
}
/* for one test: every profile of this engine is built as for a game a seed knows, also where the code under test builds it itself */
function asSeeded(t,name){t.after(liftAdvice(Profiles.loadEngine(Profiles.engineId(name))));}
/* a hook that would learn its engine from the first KiriKiri page record (core/hook-native.cjs learnEngine) */
function seedHook(hook){hook.setProfile(seeded(hook.profileInput||{}));return hook;}
module.exports={seeded,seededFor,seededInput,asSeeded,seedHook};
