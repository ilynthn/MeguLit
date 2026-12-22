// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 core/profiles/engines/kirikiri.cjs `uncalibrated` is what the engine file advises for a KiriKiri game no seed knows (layer
   engine-uncalibrated: the engine's own rows, drawn pieces, give-back). A game with a seed of its own never gets that layer: it runs on
   the kernel and the engine diff, and its seed pins what it needs. The tests of that kernel behaviour stand for such a game and take
   their profile here: the same input, built as core/profiles/index.cjs builds it for a game a seed knows. */
const Profiles=require('../../core/profiles/index.cjs');
const kirikiri=Profiles.loadEngine('kirikiri');
function seeded(input={}){
 const advice=kirikiri.uncalibrated;delete kirikiri.uncalibrated;
 try{return Profiles.profileFor({engine:'kirikiri',...input});}finally{if(advice!==undefined)kirikiri.uncalibrated=advice;}
}
/* a hook that would learn its engine from the first KiriKiri page record (core/hook-native.cjs learnEngine) */
function seedHook(hook){hook.setProfile(seeded(hook.profileInput||{}));return hook;}
module.exports={seeded,seedHook};
