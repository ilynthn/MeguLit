// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 CatSystem2 games nobody calibrated: the script stream (EmbedCS2) reads a line one or two lines before it is on screen, so
   the reader's line and the game's were not the same one, and the first line stood in the game's own text. The line is now read and
   hidden where the message window's text plane is given it (draw.cs2Plane; native/megulithook/CS2Plane.h, whose own behaviour is
   tested by native/megulithook/selftest/cs2plane.cpp). A game with a seed keeps what its seed says. */
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),D=require('../core/profiles/domains.cjs'),ED=require('../core/engine-draw.cjs');
const {HookNative}=require('../core/hook-native.cjs'),{seededFor}=require('./helpers/kirikiri-seeded.cjs');
const OFF='ToMe_DRAWRUN engine=cs2 plane=off';
const text=c=>ED.krkrControlText(c,new Map());
function reader(t,profile=Profiles.profileFor({engine:'catsystem2'})){
 const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},()=>{},()=>{},()=>0);
 h.trace=()=>{};h.start=()=>{};h.identity='42|1';h.profileRun='42|1';h.profileInput={engine:'catsystem2'};h.profile=profile;
 t.after(()=>h.stop());return h;
}

test('a CatSystem2 game without a seed reads and hides the line at the text plane, from the first line',t=>{
 const p=Profiles.profileFor({engine:'catsystem2'});
 assert.match(p.layers,/engine-uncalibrated/);
 assert.equal(p.draw.cs2Plane,true);assert.equal(p.placement.messageWindow,true);
 assert.equal(p.hide.preflight,false,'nothing is shown first to be checked');
 assert.equal(p.hide.glyphTrial,false);assert.equal(p.hide.awayWithoutLine,true);
 assert.equal(D.layerOf('draw.cs2Plane'),'version');
 const h=reader(t),sent=h.bridgeProfile();
 assert.equal(sent.cs2Plane,true);assert.deepEqual(sent.keepStream,['^EmbedCS2Plane$']);
 assert.match(text(ED.settings(h.hookDrawProfile())),/^#cfg [^\r\n]* cs2Plane=1(?: |\r?\n)/);
});

test('a seeded game and other engines: as before',t=>{
 const seeded=seededFor('catsystem2');
 assert.equal(seeded.draw.cs2Plane,false);assert.equal(seeded.hide.awayWithoutLine,false);
 assert.ok(!('cs2Plane' in reader(t,seeded).bridgeProfile()));
 assert.doesNotMatch(text(ED.settings(seeded)),/cs2Plane/);
 for(const engine of ['yuris','siglus','bgi'])assert.doesNotMatch(text(ED.settings(Profiles.apply(Profiles.profileFor({engine}),{draw:{cs2Plane:true}},'test'))),/cs2Plane/,engine);
});

test('hide off: the hook is told at once to leave the text on screen, and goes on reading it',()=>{
 const writes=[],draw=new ED.EngineDraw({profile:Profiles.profileFor({engine:'catsystem2'}),transport:{write:c=>writes.push(text(c)),stop:()=>writes.push('')},hiding:true});
 assert.match(writes.at(-1),/ cs2Plane=1/);assert.doesNotMatch(writes.at(-1),/cs2Keep/);
 draw.setHiding(false);assert.match(writes.at(-1),/ cs2Plane=1 cs2Keep=1/);
 draw.setHiding(true);assert.doesNotMatch(writes.at(-1),/cs2Keep/);
});

test('the first line can be hidden before the bridge has chosen a stream',t=>{
 const h=reader(t),old=ED.KrkrTransport.prototype.write;ED.KrkrTransport.prototype.write=()=>{};t.after(()=>{ED.KrkrTransport.prototype.write=old;});
 h.process=null;h.compositedFn=()=>true;
 const configure=(state,more={})=>{h.state={...h.state,...state};h.configure({hookProfile:'read',hookHide:true,hookAutoStart:true,bindEnabled:true,...more},{bound:true,gameProcessId:4322,gameHwnd:'77',processName:'game.exe',gameStarted:'1'});};
 configure({processAttached:true,streamSelected:false,receivedText:false});assert.equal(h.hidingWanted,true);
 configure({},{hookHide:false});assert.equal(h.hidingWanted,false);
});

test('a build that shows its lines another way goes back to the script stream for the run',t=>{
 const h=reader(t);let synced=0;h.drawSync=()=>synced++;
 const plane=require('../core/cs2-plane.cjs');
 plane.receive(h,'ToMe_DRAWRUN engine=cs2 plane=other');assert.equal(h.profile.draw.cs2Plane,true);
 plane.receive(h,OFF);
 assert.match(h.profile.layers,/engine-uncalibrated\+advice-off/,'only what holds for every engine stays');assert.equal(h.profile.hide.preflight,Profiles.profileFor({}).hide.preflight,'the hide keys go: the script stream is checked before it is hidden');assert.equal(h.profile.hide.drawsHidden,Profiles.profileFor({}).hide.drawsHidden);
 assert.equal(synced,1);
 const sent=h.bridgeProfile();
 assert.ok(!sent.cs2Plane);assert.ok(sent.autoSelectSkip.includes('^EmbedCS2Plane$'));
 assert.doesNotMatch(text(ED.settings(h.hookDrawProfile())),/cs2Plane/);
 h.identity='43|2';h.profileRun='43|2';h.profile=Profiles.profileFor(h.runInput(h.profileInput,'43|2'));
 assert.equal(h.bridgeProfile().cs2Plane,true,'another run starts with the layer again');
});

test('another stream picked by hand: the plane is left alone, so the game\'s text stays',t=>{
 const h=reader(t);h.state={...h.state,hookThreads:[{id:'a',name:'EmbedCS2Plane'},{id:'b',name:'EmbedCS2'}]};
 const asked=()=>h.hookDrawProfile().draw.cs2Plane;
 assert.equal(asked(),true);h.manualThread='b';assert.equal(asked(),false);h.manualThread='a';assert.equal(asked(),true);
});

/* 2026-12-23 (two free CatSystem2 games): the hidden line had no place of its own, so the reader drew it in its own box, larger and lower
   than the game's text, over what stands there. The window's data says where its text starts, how large it is and where a row ends */
test('the hidden line is drawn where the message window starts its text, in its size, row by row',t=>{
 const fs=require('node:fs'),path=require('node:path');
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'megulit-cs2-place-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 require('./helpers/message-window-fixtures.cjs').cs2(dir,'550',false,undefined,['str layout size 18 20 22 25 28','str layout rsize 8','str layout margin 0 10 48 0']);
 const profile=Profiles.profileFor({engine:'catsystem2',folder:dir});
 const {x,y,w,font}=profile.placement.dialogueArea;assert.deepEqual([x,y,w],[360,670,950]);assert.deepEqual(font,{size:22,pitch:32,right:48});
 const h=reader(t,profile),plane=require('../core/cs2-plane.cjs'),placed=[];h.emit=m=>{if(m.type==='hookCharRects')placed.push(m);};
 h.hidingWanted=true;plane.place(h,'これは、　最初の行。\n二行目A');
 const m=placed.pop();
 assert.equal(m.text,'これは、最初の行。二行目A');assert.equal(m.hidden,true);assert.deepEqual([m.sw,m.sh],[1600,900]);assert.equal(m.rects.length,[...m.text].length);
 assert.deepEqual(m.rects[0],[360,670,22,22]);
 assert.deepEqual(m.rects[4],[360+22*5,670,22,22],'a blank takes its room and is no character of the line');
 assert.deepEqual(m.rects[9],[360,702,22,22],'the game\'s own line break, one row further down');
 assert.deepEqual(m.rects.at(-1),[360+66,702,11,22],'a letter is half as wide');
 plane.place(h,'あ'.repeat(41)+'。い');
 const long=placed.pop();
 assert.deepEqual([long.rects[39][1],long.rects[40][1],long.rects[41][1],long.rects[42][1]],[670,702,702,702],'a row ends before the right margin, and none starts with 。');
 plane.place(h,'あ'.repeat(41*8));assert.equal(placed.length,0,'a line that would leave the picture keeps the reader\'s own box');
 h.hidingWanted=false;plane.place(h,'あい');assert.equal(placed.length,0,'the game draws it');
 plane.sync(h);h.lastSource='あい';h.hidingWanted=true;plane.sync(h);assert.equal(placed.pop()?.text,'あい','hidden again: the line that came meanwhile gets its place');
 plane.sync(h);assert.equal(placed.length,0);
 require('./helpers/message-window-fixtures.cjs').cs2(dir);h.profile=Profiles.profileFor({engine:'catsystem2',folder:dir});
 plane.place(h,'あい');assert.equal(placed.length,0,'a window whose data names no text size');
});

test('the options of a choice still come from the script stream, once',t=>{
 const h=reader(t),got=[];h.newChoiceCapture=()=>({add:v=>{got.push(v);return [];}});
 for(const [i,s] of ['俺は俺だ','わからない','……せつな'].entries())h.auxText({type:'hookAuxText',sourceName:'EmbedCS2',text:i+' com01_selC_'+(i+1)+' '+s});
 h.selectBatch.flush();
 assert.deepEqual(got,['俺は俺だ\nわからない\n……せつな']);
});
