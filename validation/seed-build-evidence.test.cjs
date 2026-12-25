// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 (profileFor of every seed, main against the uncalibrated route): a skeleton seed went "another build" (its values under the
   advice for an uncalibrated game) as soon as the engine side said it found the text layout, also where the copy's archive or script print
   is the seed's own, so the copy is the build the seed was made from with another program file (an update, a disc check removed). */
const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../core/profiles/index.cjs');
const OTHER='ab'.repeat(32);
const uncalibrated=P.games().filter(g=>g.seed&&g.status==='skeleton'&&P.loadEngine(P.engineId(g.engine))?.uncalibratedReady&&g.settings?.source?.versionMatch!=='prints');
/* a seed that leaves the layout to the engine (ext.engineLayout) does so in every copy: the last test */
const skeletons=uncalibrated.filter(g=>g.ext?.engineLayout!==true);
const run=(g,prints)=>P.profileFor({engine:g.engine,exe:'D:/g/Game.exe',exeSha256:OTHER,prints,layoutReady:P.engineId(g.engine)});
const nameOnly=g=>({...(g.match.prints?.title?{title:g.match.prints.title}:{}),...(g.match.prints?.vndb?{vndb:g.match.prints.vndb}:{})});

test("a copy whose script or archive print is the seed's own keeps its seed",()=>{
 const data=skeletons.filter(g=>g.match.prints?.script||g.match.prints?.pack);assert.ok(data.length>0);
 for(const g of data){const p=run(g,{...g.match.prints});assert.match(p.layers,/seed-skeleton/,g.key);assert.doesNotMatch(p.layers,/seed-other-build|engine-uncalibrated/,g.key);}
});

test('a copy known by its name only still takes what the engine side found',()=>{
 const named=skeletons.filter(g=>Object.keys(nameOnly(g)).length);assert.ok(named.length>0);
 for(const g of named)assert.match(run(g,nameOnly(g)).layers,/seed-other-build\+engine-uncalibrated/,g.key);
});

test("a seed that leaves the layout to the engine does so whatever the copy is known by, and its own values stay under it",()=>{
 const open=uncalibrated.filter(g=>g.ext?.engineLayout===true);assert.ok(open.length>0);
 for(const g of open)for(const prints of [{...g.match.prints},nameOnly(g)])assert.match(run(g,prints).layers,/seed-engine-layout\+engine-uncalibrated/,g.key);
});
