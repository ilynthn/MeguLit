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
/* so does one written without running the game that sets nothing but what the engine runs with anyway: it only says who the game is */
const waits=(g,exeSha256)=>g.ext?.engineLayout!==true&&P.profileFor({engine:g.engine,exeSha256,prints:g.match.prints}).layoutDecides===true;
const blank=uncalibrated.filter(g=>waits(g,g.match.exeSha256?.[0]||OTHER));
const skeletons=uncalibrated.filter(g=>g.ext?.engineLayout!==true&&!(waits(g,OTHER)&&(g.match.prints?.script||g.match.prints?.pack)));
const run=(g,prints)=>P.profileFor({engine:g.engine,exe:'D:/g/Game.exe',exeSha256:OTHER,prints,layoutReady:P.engineId(g.engine)});
const nameOnly=g=>({...(g.match.prints?.title?{title:g.match.prints.title}:{}),...(g.match.prints?.vndb?{vndb:g.match.prints.vndb}:{})});

test("a copy whose script or archive print is the seed's own keeps its seed",()=>{
 const data=skeletons.filter(g=>g.match.prints?.script||g.match.prints?.pack);assert.ok(data.length>0);
 for(const g of data){const p=run(g,{...g.match.prints});assert.match(p.layers,/seed-skeleton/,g.key);assert.doesNotMatch(p.layers,/seed-other-build|engine-uncalibrated/,g.key);}
});

test('a copy known by its name only still takes what the engine side found',()=>{
 const named=skeletons.filter(g=>Object.keys(nameOnly(g)).length);assert.ok(named.length>0);
 for(const g of named)assert.match(run(g,nameOnly(g)).layers,/seed-(?:other-build|engine-layout)\+engine-uncalibrated/,g.key);
});

test("a seed that leaves the layout to the engine does so whatever the copy is known by, and its own values stay under it",()=>{
 const open=uncalibrated.filter(g=>g.ext?.engineLayout===true);assert.ok(open.length>0);
 for(const g of open)for(const prints of [{...g.match.prints},nameOnly(g)])assert.match(run(g,prints).layers,/seed-engine-layout\+engine-uncalibrated/,g.key);
});

/* 2027-01-01 (ほたるゆき -SnowSky Edition-, NScripter: its own text was not hidden and ours was fragments of a code page conversion): the seed
   named the game and measured one version's addresses, asked for no reading and no hiding, and kept the engine's own away. */
test('a seed that only names the game leaves it to what the engine side found, in the very build it names',()=>{
 const names=blank.map(g=>g.key);for(const key of ['hotaruyuki-snowsky','inkya-lovecome'])assert.ok(names.includes(key),key);
 /* a seed that did set something stays as it was measured */
 for(const key of ['umineko-no-naku-koro-ni','hapymaher','piofiore-no-banshou','ai-kiss-3-sexy','steins-gate-0','irotoridori-no-sekai','muv-luv'])assert.ok(!names.includes(key),key);
 for(const g of blank){
  const engine=P.engineId(g.engine),builds=g.match.exeSha256||[];
  for(const exeSha256 of builds){
   const as=layoutReady=>P.profileFor({engine:g.engine,exe:'D:/g/Game.exe',exeSha256,layoutReady});
   const found=as(engine),unknown=P.profileFor({engine:g.engine,exe:'D:/g/Game.exe',exeSha256:OTHER,layoutReady:engine});
   assert.match(found.layers,/engine-uncalibrated-ready/,g.key);
   for(const key of ['nscripterBody','nscripterChoice','engineBody','sourceHide'])assert.equal(found.draw[key],unknown.draw[key],g.key+' draw.'+key);
   assert.equal(found.hide.preflight,unknown.hide.preflight,g.key);
   assert.doesNotMatch(as(undefined).layers,/engine-uncalibrated/,g.key+': nothing found, nothing changed');
  }
 }
});

test('the NScripter game whose seed only names it has its dialogue read and hidden by the engine side',()=>{
 const g=blank.find(x=>x.key==='hotaruyuki-snowsky');
 const p=P.profileFor({engine:g.engine,exeSha256:g.match.exeSha256[0],layoutReady:'nscripter'});
 const {settings}=require('../core/engine-draw.cjs');
 assert.equal(p.draw.engineTable.show,'29880');
 const c=settings(p);assert.equal(c.nscripterText,true);assert.equal(c.nscripterRoles&1,1);assert.equal(c.nscripterPlaced,true);
});

/* 陰キャラブコメ インシツマシマシ（孤僻爱情喜剧）, Ren'Py, live: native/MeguLitRenpy.py says `ready` only while it is asked to follow the sentences (#clearline),
   and the profile asked for that only after `ready`. The game was never read by its engine. */
test("the Ren'Py game whose seed only names it asks for what its engine side needs before it says ready",()=>{
 const {settings,krkrControlText}=require('../core/engine-draw.cjs'),py=require('node:fs').readFileSync(require.resolve('../native/MeguLitRenpy.py'),'utf8');
 assert.match(py,/if not self\.ready and self\.cfg\.get\('clear'\)/);assert.match(py,/cfg\['clear'\] = 1 if u'#clearline'/);
 const g=blank.find(x=>x.key==='inkya-lovecome'),as=layoutReady=>P.profileFor({engine:g.engine,exeSha256:g.match.exeSha256[0],layoutReady});
 assert.match(krkrControlText(settings(as(undefined))),/^#clearline\r?$/m);
 assert.match(as('renpy').layers,/engine-uncalibrated-ready/);assert.equal(as('renpy').page.reportClear,true);assert.equal(as('renpy').page.engineRows,true);
 /* a seed measured on the running game asks for what it always did */
 for(const m of P.games().filter(x=>x.seed&&P.engineId(x.engine)==='renpy'&&x.status!=='skeleton'))assert.equal(P.profileFor({engine:m.engine,exeSha256:(m.match.exeSha256||[])[0]}).page.reportClear,m.settings?.page?.reportClear??P.DEFAULTS.page.reportClear,m.key);
});
