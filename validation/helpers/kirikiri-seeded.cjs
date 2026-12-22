// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 core/profiles/engines/kirikiri.cjs `uncalibrated` is what the engine file advises for a KiriKiri game no seed knows (layer
   engine-uncalibrated: the engine's own rows, drawn pieces, give-back). A game with a seed of its own never gets that layer: it runs on
   the kernel and the engine diff, and its seed pins what it needs. The tests of that kernel behaviour stand for such a game and take
   their profile here: the same input, built as core/profiles/index.cjs builds it for a game a seed knows. */
const Profiles=require('../../core/profiles/index.cjs');
/* the same for any engine file that advises uncalibrated games (NScripter: its own reader for the dialogue and the select menu) */
function seededFor(engine,input={}){
 const file=Profiles.loadEngine(engine),advice=file.uncalibrated;delete file.uncalibrated;
 try{return Profiles.profileFor({engine,...input});}finally{if(advice!==undefined)file.uncalibrated=advice;}
}
const seeded=(input={})=>seededFor('kirikiri',input);
/* a hook that would learn its engine from the first KiriKiri page record (core/hook-native.cjs learnEngine) */
function seedHook(hook){hook.setProfile(seeded(hook.profileInput||{}));return hook;}
module.exports={seeded,seededFor,seedHook};
