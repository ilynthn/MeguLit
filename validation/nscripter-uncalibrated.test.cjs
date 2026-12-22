// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 an NScripter game no seed knows (Moonlight Wedding 1.30): the interpreter's text routine was found in the
   build, but nothing asked for it, so the generic stream picker took the code page conversions and showed the font name
   as the line while the real dialogue stayed drawn by the game. Such a game now gets the engine's own reader for the
   dialogue and the standard select menu from the engine file's uncalibrated layer; a later diff (seed, version or the
   player's own switch) still decides. */
const test=require('node:test'),assert=require('node:assert/strict');
const ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs');

test('an NScripter game without a seed reads the dialogue and choices from the interpreter',()=>{
 const p=Profiles.profileFor({engine:'nscripter'});
 assert.match(p.layers,/engine-uncalibrated/);
 assert.equal(Profiles.get(p,'draw.nscripterBody',null),true);
 assert.equal(Profiles.get(p,'draw.nscripterChoice',null),true);
 const cfg=ED.settings(p);
 assert.equal(cfg.nscripterText,true);assert.equal(cfg.nscripterRoles,3);
 assert.match(ED.krkrControlText(cfg,new Map()),/ nscripterRoles=3/);
});

test('a later diff that turns the reader off still wins over the engine recommendation',()=>{
 const p=Profiles.apply(Profiles.profileFor({engine:'nscripter'}),{draw:{nscripterBody:false,nscripterChoice:false}},'test');
 assert.equal(Profiles.get(p,'draw.nscripterBody',null),false);
 assert.ok(!('nscripterText' in ED.settings(p)));
});

test('a measured build with a seed keeps exactly what its seed says',()=>{
 /* うみねこのなく頃に（海猫鸣泣之时）EP1: its version file grants the dialogue only */
 const p=Profiles.profileFor({exeSha256:'7bd024621f91d3d30c8c7598472d25e00bf0e1d3d6a54eca9d88eef7cfba1034'});
 assert.equal(p.gameKey,'umineko-no-naku-koro-ni');
 assert.doesNotMatch(p.layers,/engine-uncalibrated/);
 assert.equal(Profiles.get(p,'draw.nscripterBody',null),true);
 assert.equal(Profiles.get(p,'draw.nscripterChoice',null),false);
});
