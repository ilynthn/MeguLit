// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 an engine file's `uncalibrated` block (core/profiles/index.cjs layer engine-uncalibrated) is what it advises for a game no
   seed knows. A game with a seed of its own never gets it. Tests of the engine's behaviour for such a game take their profile here: the
   same input, built as core/profiles/index.cjs builds it for a game a seed knows. */
const Profiles=require('../../core/profiles/index.cjs');
function seeded(input={}){
 const engine=Profiles.loadEngine(Profiles.engineId(input.engine));if(!engine)return Profiles.profileFor(input);
 const advice=engine.uncalibrated;delete engine.uncalibrated;
 try{return Profiles.profileFor(input);}finally{if(advice!==undefined)engine.uncalibrated=advice;}
}
/* for one test: every profile of this engine is built as for a game a seed knows, also where the code under test builds it itself */
function asSeeded(t,name){
 const engine=Profiles.loadEngine(Profiles.engineId(name));if(!engine||!('uncalibrated' in engine))return;
 const advice=engine.uncalibrated;delete engine.uncalibrated;t.after(()=>{engine.uncalibrated=advice;});
}
module.exports={seeded,asSeeded};
