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

/* 2026-12-23 (two free CatSystem2 games): the reader set the hidden line in its own size and below the game's rows, over the buttons.
   The window's script says where its first character starts, how large the text is, how far apart its rows are and where one ends; that
   the reader stands on them: validation/dialogue-area-fit.test.cjs */
test('the message window tells where its text starts, its size and its rows',t=>{
 const fs=require('node:fs'),path=require('node:path'),{cs2}=require('./helpers/message-window-fixtures.cjs');
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'megulit-cs2-place-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const area=layout=>{cs2(dir,'550',false,undefined,layout);return Profiles.profileFor({engine:'catsystem2',folder:dir}).placement.dialogueArea;};
 const size='str layout size 18 20 22 25 28',margin='str layout margin 0 10 48 0';
 const {x,y,w,text}=area([size,'str layout rsize 8',margin,'str layout move 0 10']);
 assert.deepEqual([x,y,w],[360,670,950]);assert.deepEqual(text,{x:360,y:680,w:902,size:22,step:32});
 assert.deepEqual(area([size,margin]).text,{x:360,y:670,w:902,size:22,step:32});
 assert.equal(area([margin]).text,undefined,'a window whose data names no text size');
});

/* 2026-12-24, a game in Japanese, English and Chinese: its window was not known and the line stood nowhere */
test('the window of a game in several languages is found by the columns its script names',t=>{
 const fs=require('node:fs'),path=require('node:path'),{cs2Languages}=require('./helpers/message-window-fixtures.cjs');
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'megulit-cs2-languages-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 cs2Languages(dir,['str layout size 18 22 25 28 32','str layout margin 0 10 25 0','str layout move 0 10','str layout fontind 1 Own-Bold.ttf']);
 const area=Profiles.profileFor({engine:'catsystem2',folder:dir}).placement.dialogueArea;
 assert.deepEqual([area.x,area.y,area.w,area.h],[250,580,780,110]);assert.deepEqual(area.text,{x:250,y:590,w:755,size:25,step:35});
 assert.deepEqual(require('../services/original-engines/catsystem2-window.cjs').windowFonts(dir),['Own-Bold.ttf'],'and the font file it sets the line in');
});

test('the options of a choice still come from the script stream, once',t=>{
 const h=reader(t),got=[];h.newChoiceCapture=()=>({add:v=>{got.push(v);return [];}});
 for(const [i,s] of ['俺は俺だ','わからない','……せつな'].entries())h.auxText({type:'hookAuxText',sourceName:'EmbedCS2',text:i+' com01_selC_'+(i+1)+' '+s});
 h.selectBatch.flush();
 assert.deepEqual(got,['俺は俺だ\nわからない\n……せつな']);
});

/* Seen on a real game: back from the backlog, the picture probe took the changed text box for a closed window ("text window hidden:
   box 68%, picture 0%") and the reader went away with the game's text still hidden: no line at all */
test('back from the backlog the reader stays: the engine says its window is open, not the picture',t=>{
 const {GalNative}=require('../core/gal-native.cjs'),h=reader(t),gal=Object.assign(Object.create(GalNative.prototype),{hooks:h});
 const box={type:'dialogScene',visible:false,box:true,reason:'text window hidden: box 68%, picture 0%'};
 assert.equal(gal.staleScene(box),false,'before the engine has said anything the picture is asked');
 h.dialogState(true);assert.equal(gal.staleScene(box),true);
 assert.equal(gal.staleScene({type:'dialogScene',visible:false,reason:'scene changed 90%'}),false,'a menu over the scene still takes the reader away');
 assert.equal(gal.staleScene({type:'dialogScene',visible:true}),false);
 h.dialogState(false);assert.equal(gal.staleScene(box),false);
 const other=reader(t,seededFor('catsystem2'));other.dialogState(true);
 assert.equal(Object.assign(Object.create(GalNative.prototype),{hooks:other}).staleScene(box),false,'a game with a seed: as before');
});

/* ネコぱら vol.3: the backlog covers the whole picture, so closing it is a scene that changed. The engine had said its window is open again */
test('the backlog closing is no scene change that takes the line away',t=>{
 const {GalNative}=require('../core/gal-native.cjs'),h=reader(t),gal=Object.assign(Object.create(GalNative.prototype),{hooks:h});let now=1000;h.now=()=>now;
 h.dialogState(true);h.dialogState(false);const closed={type:'dialogScene',visible:false,reason:'scene changed 88%, box 43%',inputAt:2000};
 now=2100;h.dialogState(true);assert.equal(gal.staleScene(closed),true,'the window opened after the key that closed the backlog');
 now=4000;h.dialogState(true);assert.equal(gal.staleScene({...closed,inputAt:3000}),false,'a menu opened later takes the reader away');
});

/* Seen on the same game, two lines of twelve: the blinking wait marker left the picture 1.4 s into a line and the reader with it, while the
   game's text was hidden: an empty box */
test('the wait marker blinking out does not take the line away while the engine says its window is open',t=>{
 const {Immersion}=require('../core/immersion.cjs');
 const run=known=>{
  let now=1000;const im=new Immersion(()=>{},()=>now),h=reader(t);if(known)h.dialogState(true);
  im.boxKnown=()=>h.textBoxKnown;im.configure({immersion:true,dialogDetection:'marker'});im.context(true);now+=600;im.tick();
  im.input();im.source('春の風に揺れる木々を眺めながら歩いた。','cs2');
  now+=300;im.marker(true);now+=600;im.tick();im.input();im.marker(false);
  for(let i=0;i<120;i++){now+=100;im.tick();}
  return im.visible;
 };
 assert.equal(run(true),true);
 assert.equal(run(false),false,'an engine that has said nothing: the marker decides as before');
});
