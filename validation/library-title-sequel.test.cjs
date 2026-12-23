// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The library listed STEINS;GATE 0 as a second "STEINS;GATE", so clicking the entry named STEINS;GATE could open
   STEINS;GATE 0. Its seed names the work "STEINS;GATE 0", but the well-known-title table (core/game-title.cjs) matched the
   shorter row "STEINS;GATE" by prefix first and gave that as the Japanese name; enrichment then renamed the game to it.
   A sequel number after a known name is another work, and a name found only by prefix never replaces the work's own. */
const test=require('node:test'),assert=require('node:assert/strict');
const {gameTitle}=require('../core/game-title.cjs');
const T=require('../core/library-title.cjs');

test('a sequel keeps its own name: STEINS;GATE 0 is not shown as STEINS;GATE',()=>{
 assert.equal(T.seedName({match:{titles:['STEINS;GATE 0']}}),'STEINS;GATE 0');
 assert.equal(gameTitle('STEINS;GATE 0').label,'STEINS;GATE 0（命运石之门0）');
 assert.equal(gameTitle('STEINS;GATE').label,'STEINS;GATE（命运石之门）');
 assert.equal(gameTitle('CHAOS;CHILD 2').ja,'CHAOS;CHILD 2');
});

test('a name matched only by prefix keeps the edition the work is called by',()=>{
 assert.equal(gameTitle('Summer Pockets REFLECTION BLUE').ja,'Summer Pockets REFLECTION BLUE');
});

test('a game already renamed to the other work gets its own name back on the next enrichment',()=>{
 const exe='C:\\Games\\STEINS;GATE 0\\Game.exe',work=T.workTitle({seed:T.seedName({match:{titles:['STEINS;GATE 0']}})});
 const up=T.upgrade({title:'STEINS;GATE',executable:exe,original:{titleSource:'work',titleAliases:['STEINS;GATE 0']}},work);
 assert.equal(up?.title,'STEINS;GATE 0');
 assert.equal(T.upgrade({title:'STEINS;GATE 0',executable:exe,original:{titleSource:'work'}},work),null);
});
