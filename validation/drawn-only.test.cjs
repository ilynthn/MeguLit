// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* source.drawnOnly (core/drawn-proof.cjs, on for a game nobody calibrated: core/profiles/uncalibrated.cjs).
   2026-12-23 モノクローム・エンパイア (YU-RIS, no seed) standing on its title page: one second after the start the bridge selected the
   read-only stream yuris9 and handed over 149 characters the script had only loaded. The glyph layer had no glyph of it, the GPU layer
   no page, the page locator missed; the reader showed the text with a translation from the online provider all the same.
   The messages below are that run's (hook-diagnostics.log / hook-events.log 15:24:18-15:24:23Z); the text is the part of the line the
   logs kept. */
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),{replay}=require('./helpers/hook-replay.cjs'),{seededInput}=require('./helpers/kirikiri-seeded.cjs');
const {covers,flat}=require('../core/drawn-proof.cjs');

const LOADED='ysr003\n==\nysr001\nysr007\nysr008\nysr031\nプレートラント王国\n白炎\n死霊使い\n炎の女神\n闇の神\nヴァラディス帝国\n「アナタの名字を入力してください」';
const game={engine:'yuris',exe:'D:/g/MonochromeEmpire.exe'};
const uncalibrated=()=>Profiles.profileFor(game);
const readOnly={type:'hookThreads',hookThreads:[{id:'45bcb0:0:0',name:'yuris9',selected:true,embeddable:false}]};
const writable={type:'hookThreads',hookThreads:[{id:'43c0d8:0:0',name:'EmbedYURISMessage',selected:true,embeddable:true}]};
const line=(text,origin='live')=>({type:'hookSource',sourceName:'yuris9',origin,text});
const pushed=(seq,text)=>({type:'hookGlyphDots',state:'line',seq,text:flat(text)});
const rasterised=(seq,text,n=3)=>({type:'hookGlyphDots',state:'dots',seq,path:'text',dots:[...flat(text)].slice(0,n).map((ch,i)=>({i,ch,h:28,b:24,a:28,x:0,y:0,s:0,k:'d'}))});
const found=(n,text)=>({type:'hookEngineLine',engine:'ocr',phase:'end',line:n,same:false,nvl:false,x0:100,y0:500,x1:900,y1:500,size:28,sw:1024,sh:576,count:flat(text).length,text,at:0});
function play(messages,profile=uncalibrated()){
 const {events,times,traces}=replay(messages.map((m,i)=>({m,t:1000+i*40})),{profile,name:'MonochromeEmpire.exe'});
 return {shown:events.filter(e=>e&&typeof e.hookSource==='string'&&e.hookSource).map(e=>e.hookSource),at:events.flatMap((e,i)=>e&&e.hookSource?[times[i]]:[]),
  aside:events.filter(e=>e&&typeof e.hookLineUnreadable==='boolean').map(e=>e.hookLineUnreadable),traces};
}

test('the key is on for every game nobody calibrated, whatever its engine, and off for a game somebody did',()=>{
 for(const input of [game,{engine:'catsystem2'},{engine:'kirikiri'},{engine:'siglus'},{exe:'D:/g/Unknown.exe'}]){
  const p=Profiles.profileFor(input);assert.equal(p.source.drawnOnly,true,JSON.stringify(input));assert.match(p.layers,/(^|\+)engine-uncalibrated(\+|$)/);
 }
 assert.equal(Profiles.profileFor({}).source.drawnOnly,false,'the kernel');assert.equal(Profiles.profileFor({}).layers,'core');
 for(const exe of ['D:/g/SenrenBanka.exe','D:/g/ISLAND.exe']){const p=Profiles.profileFor({exe});if(p.gameKey.startsWith('auto-'))continue;assert.equal(p.source.drawnOnly,false,exe);assert.doesNotMatch(p.layers,/engine-uncalibrated/,exe);}
 assert.equal(Profiles.profileFor({...game,official:{page:{holdMs:900}}}).source.drawnOnly,false,'a diff from the relay ends the advice');
 assert.equal(seededInput(game).source.drawnOnly,false);
});

test('title page: text the script only loaded is not shown, so nothing asks for its translation',()=>{
 const r=play([readOnly,pushed(1,LOADED),line(LOADED),found(0,'')].slice(0,3));
 assert.deepEqual(r.shown,[],'the reader is told no line');
 assert.ok(r.traces.some(t=>/^source held: no layer has seen the game draw this line chars=\d+/.test(t)),r.traces.join(' | '));
 const history=play([readOnly,line(LOADED,'history')]);
 assert.deepEqual(history.shown,[],'nor when the stream hands it over as what it said before it was selected');
});

test('a game somebody calibrated, and the kernel, show every line of the selected stream as before',()=>{
 for(const profile of [seededInput(game),Profiles.profileFor({})])assert.deepEqual(play([readOnly,line(LOADED)],profile).shown.length,1);
});

test('a line the glyph layer saw rasterised is shown: its draw reported after the text, or before it',()=>{
 const text='部屋の温度は、少し低いくらいだった。';
 const after=play([readOnly,pushed(1,text),line(text),rasterised(1,text)]);
 assert.deepEqual(after.shown,[text]);assert.equal(after.at[0],1000+3*40,'at the report of its glyphs, not before');
 const before=play([readOnly,pushed(1,text),rasterised(1,text),line(text)]);
 assert.deepEqual(before.shown,[text]);assert.equal(before.at[0],1000+3*40);
 const other=play([readOnly,pushed(1,text),line(text),pushed(2,'次の行。'),rasterised(2,'次の行。')]);
 assert.deepEqual(other.shown,[],'glyphs of another line say nothing about this one');
});

test('a line the page locator found on the window is shown',()=>{
 const text='「……ここは、どこだろう」';
 assert.deepEqual(play([readOnly,line(text),found(1,text)]).shown,[text]);
 assert.deepEqual(play([readOnly,line(LOADED),found(1,'白炎')]).shown,[],'one word of a long text on the window is not that text');
});

test('a stream that writes back sits on the engine\'s display call: its lines are shown at once',()=>{
 const text='――…………。';
 const r=play([writable,{...line(text),sourceName:'EmbedYURISMessage'}]);
 assert.deepEqual(r.shown,[text]);assert.equal(r.at[0],1000+40);
});

test('the page moved on to a line nobody saw drawn: the line before it leaves the reader until the next one that is',()=>{
 const a='最初の行です。',c='三つ目の行です。';
 const r=play([readOnly,pushed(1,a),rasterised(1,a),line(a),line(LOADED),pushed(3,c),rasterised(3,c),line(c)]);
 assert.deepEqual(r.shown,[a,c]);
 assert.deepEqual(r.aside,[true,false],'the reader steps aside for the unseen line and comes back with the next');
});

test('one draw is one line: more than the line, or at least half of it',()=>{
 assert.equal(covers('「あいうえお」','「あいうえお」'),true);
 assert.equal(covers('一行目。二行目。三行目。','二行目。'),true,'a page that holds the line');
 assert.equal(covers('「あいうえおかきく','名前「あいうえおかきくけこ」'),true,'the part typed so far, past half');
 assert.equal(covers('白炎',flat(LOADED)),false);
 assert.equal(covers('',flat(LOADED)),false);
});
