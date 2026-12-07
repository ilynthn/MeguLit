// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* cmvs32.exe / cmvs64.exe is the program of every CMVS (Purple software) game. It counted as a distinctive program name, so a
   seed that lists it (アマツツミ, アオイトリ) scored as much on the name alone as another work's own seed on its title, and the
   first seed in the list won: ハピメア was given アマツツミ's settings, and a CMVS game with no seed at all was given another
   work's. A program name many unrelated games share is a weak sign only (core/profiles/index.cjs GENERIC_EXE). */
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs');
/* as services/reader.cjs applyGameProfile asks: the library title, the program, the detected engine */
const ask=(title,exe='cmvs32.exe')=>Profiles.profileFor({engine:'cmvs',exe:'X:/games/somewhere/'+exe,title,folder:'X:/games/somewhere'});

test('a CMVS game is matched by its own title, not by the program name every CMVS game has',()=>{
 for(const exe of ['cmvs32.exe','cmvs64.exe'])assert.equal(ask('ハピメア',exe).gameKey,'hapymaher',exe);
 assert.equal(ask('アマツツミ').gameKey,'amatsutsumi','a work whose seed lists the program is still found by its title');
 assert.equal(ask('アオイトリ').gameKey,'aoi-tori');
});

test('a CMVS game without a seed gets no other work\'s seed',()=>{
 const unknown=ask('まだ適配していない作品');
 assert.match(unknown.gameKey,/^auto-/);assert.equal(unknown.seedStatus||'','','no seed layer');
 for(const exe of ['cmvs32.exe','cmvs64.exe','cmvs.exe'])assert.ok(Profiles.GENERIC_EXE.has(exe),exe);
});

test('the program\'s hash still names the exact build whatever the title says',()=>{
 const sha=Profiles.games().find(g=>g.key==='aoi-tori')?.match?.exeSha256?.[0];assert.ok(sha);
 assert.equal(Profiles.profileFor({engine:'cmvs',exe:'X:/games/somewhere/cmvs32.exe',title:'別の題名',folder:'X:/games/somewhere',exeSha256:sha}).gameKey,'aoi-tori');
});
