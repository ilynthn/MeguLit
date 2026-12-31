// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 the engine files' `uncalibrated` advice (core/profiles/engines/kirikiri.cjs, nscripter.cjs, rpgmaker.cjs, tyrano.cjs, reallive.cjs, softpal.cjs, advhd.cjs, fvp.cjs, renpy.cjs, yuris.cjs, catsystem2.cjs) is for a game nobody calibrated
   only. Every other profile the repository resolves is the one main resolved before the advice came in: each seed (skeletons too), each
   seed version file, the bare kernel and every engine with no game. The fixture is main's (validation/helpers/profile-cases.cjs, run
   on main's tree); the keys added since must stand at their kernel value, which is main's behaviour. The engines that give advice
   are compared without it. A later change that is meant to move one of these profiles writes the fixture again:
     node validation/helpers/profile-cases.cjs <tree of that change> validation/fixtures/profile-snapshot/main.json */
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),{flat,cases}=require('./helpers/profile-cases.cjs'),{seededFor}=require('./helpers/kirikiri-seeded.cjs');
const main=require('./fixtures/profile-snapshot/main.json'),kernel=flat(Profiles.DEFAULTS);
function mainOf(label){const c=main.cases[label],m={...main.base,...c.set};for(const k of c.gone)delete m[k];return m;}
function same(label,profile){
 const want=mainOf(label),got=flat(profile);
 for(const [k,v] of Object.entries(got)){
  if(k in want){assert.equal(v,want[k],label+' '+k);continue;}
  assert.ok(k in kernel,label+' '+k+': a key main never resolved');assert.equal(v,kernel[k],label+' '+k+': a new key stands at its kernel value');
 }
 for(const k of Object.keys(want))assert.ok(k in got,label+' '+k+': resolved on main, missing now');
}
/* an engine default is the profile of a game nobody calibrated: the layer engine-uncalibrated is on it (the engine file's block, and since
   2026-12-23 the part every engine gets, core/profiles/uncalibrated.cjs); what main resolved is what a game a seed knows still gets */

test('every seed, seed version and engine default resolves to main\'s profile, key by key',()=>{
 const all=cases(Profiles),labels=new Set(all.map(([l])=>l));
 assert.ok(Object.keys(main.cases).length>200);
 for(const label of Object.keys(main.cases))assert.ok(labels.has(label),label+': a case of main is gone');
 let seeds=0,skeletons=0;
 for(const [label,input] of all){
  if(!main.cases[label])continue;/* a seed added after this fixture */
  const p=Profiles.profileFor(input);
  if(label.startsWith('engine:')){assert.match(p.layers,/engine-uncalibrated/,label);same(label,seededFor(label.slice(7),input));continue;}
  /* 2026-12-31 the one seed that asks for its engine's own layout where that needs no word from the engine side (Unity) */
  if(p.gameKey==='aokana')assert.match(p.layers,/seed-engine-layout\+engine-uncalibrated/,label);
  else assert.doesNotMatch(p.layers,/engine-uncalibrated/,label);
  same(label,p);
  if(label.startsWith('game:')){seeds++;if(p.seedStatus==='skeleton')skeletons++;}
 }
 assert.ok(seeds>=120&&skeletons>=100,seeds+' seeds, '+skeletons+' skeletons');
});

test('the KiriKiri skeleton seeds (17) stay on their own settings: no page model, no drawn pieces, no give-back',()=>{
 const kiri=cases(Profiles).filter(([label,input])=>label.startsWith('game:')&&Profiles.engineId(input.engine)==='kirikiri');
 const skeletons=kiri.map(([,input])=>Profiles.profileFor(input)).filter(p=>p.seedStatus==='skeleton');
 assert.ok(skeletons.length>=17,String(skeletons.length));
 for(const p of skeletons){
  for(const k of ['source.drawnPieces','hide.giveBack','hide.engineAlone','hide.awayWithoutLine','draw.krkrAnyPackage','draw.krkrStdcall','draw.krkrStrings','draw.krkrNameLayers','draw.ownFill','page.scriptWindow','hide.engineOpenLine','page.rowContinues','page.engineRowsFit'])
   assert.equal(Profiles.get(p,k,null),false,p.gameKey+' '+k);
  /* the page model only where the seed itself asks for it */
  const own=p.application.values;assert.equal(p.page.engineRows,Object.hasOwn(own,'page.engineRows')?own['page.engineRows']:false,p.gameKey);
 }
});
