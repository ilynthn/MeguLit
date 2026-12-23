// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {profileFor}=require('../core/profiles/index.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const {seededFor}=require('./helpers/kirikiri-seeded.cjs');
function folder(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'message-window-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return dir;
}
function profile(engine,dir,on=true,extra={}){
 return profileFor({engine,folder:dir,user:{...extra,placement:{messageWindow:on,...extra.placement}}});
}
const {cs2,legacy}=require('./helpers/message-window-fixtures.cjs');
/* 2026-12-23 a CatSystem2 game nobody calibrated: the engine file's advice (layer engine-uncalibrated) turns the authored windows on,
   so the first line already sits in the game's own message window; a game a seed knows (ISLAND) keeps what its seed says */
test('an uncalibrated CatSystem2 game takes both authored windows from its data on the first launch',t=>{
 const dir=folder(t);cs2(dir);
 const input={engine:'catsystem2',folder:dir,exe:path.join(dir,'first.exe')};
 const p=profileFor(input);
 assert.match(p.layers,/engine-uncalibrated/);
 assert.deepEqual(p.placement.dialogueArea,{client:[1600,900],x:360,y:670,w:950,h:155});
 assert.deepEqual(p.placement.speakerArea,{client:[1600,900],x:410,y:610,w:300,h:48});
 assert.equal(HookNative.prototype.bridgeProfile.call({profile:p}).glyphTrial,false);
 assert.equal(profileFor({...input,user:{placement:{messageWindow:false}}}).placement.dialogueArea,null,'the player switched it off');
 const custom={client:[1280,720],x:10,y:40,w:320,h:80};
 assert.deepEqual(profileFor({...input,auto:{placement:{dialogueArea:custom}}}).placement.dialogueArea,custom,'a calibrated box wins');
 const empty=folder(t);
 const none=profileFor({...input,folder:empty,exe:path.join(empty,'other.exe')});
 assert.equal(none.placement.dialogueArea,null);assert.equal(none.hide.glyphTrial,null,'data that does not parse changes nothing');
 const seeded=profileFor({engine:'catsystem2',folder:dir,exe:path.join(dir,'ISLAND.exe'),title:'ISLAND'});
 assert.equal(seeded.gameKey,'island');assert.doesNotMatch(seeded.layers,/engine-uncalibrated/);
 assert.equal(seeded.placement.messageWindow,false);assert.equal(seeded.placement.dialogueArea,null);
});
/* 2026-12-21 (アマカノ2+): the window list is meswnd01.xml and the window's script moves its plane with `pl_base pos PX PY` */
test('a numbered CS2 window whose script positions its parent plane directly',t=>{
 const dir=folder(t);cs2(dir,'550',true);
 const p=profile('catsystem2',dir);
 assert.deepEqual(p.placement.dialogueArea,{client:[1600,900],x:360,y:670,w:950,h:155});
 assert.deepEqual(p.placement.speakerArea,{client:[1600,900],x:410,y:610,w:300,h:48});
});
test('the default CS2 window list is preferred and one of several numbered lists is never guessed',t=>{
 const areaOf=names=>{const dir=folder(t);cs2(dir,'550',true,names);return profile('catsystem2',dir).placement.dialogueArea;};
 assert.equal(areaOf(['meswnd01.xml','meswnd02.xml']),null);
 assert.ok(areaOf(['meswnd.xml','meswnd01.xml']));
 assert.equal(areaOf(['meswnd.xml','MESWND.xml']),null);
});
test('CatSystem2 maps each HG-3 text surface through the FES window plane before blanking dialogue',t=>{
 const dir=folder(t);cs2(dir);
 assert.equal(profile('catsystem2',dir,false).placement.dialogueArea,null);
 const p=profile('catsystem2',dir);
 assert.deepEqual(p.placement.dialogueArea,{client:[1600,900],x:360,y:670,w:950,h:155});
 assert.deepEqual(p.placement.speakerArea,{client:[1600,900],x:410,y:610,w:300,h:48});
 assert.equal(HookNative.prototype.bridgeProfile.call({profile:p}).glyphTrial,false);
 const calibrated={client:[1280,720],x:15,y:480,w:1100,h:190};
 const custom=profile('catsystem2',dir,true,{placement:{dialogueArea:calibrated}});
 assert.deepEqual(custom.placement.dialogueArea,calibrated);
 assert.equal(custom.hide.glyphTrial,null);
 const bad=folder(t);cs2(bad,'variable');
 assert.equal(profile('catsystem2',bad).hide.glyphTrial,null);
 assert.equal(profile('catsystem2',bad).placement.dialogueArea,null);
});
test('a CatSystem2 game this PC had calibrated by itself: the window from its data, its own box over it, and one hide',t=>{
 const dir=folder(t);cs2(dir);
 const auto={calibrate:{positionSource:'glyph',hideMethod:'hide'},placement:{firstLineAnchor:'glyph'}};
 const p=profileFor({engine:'catsystem2',folder:dir,auto});
 assert.match(p.layers,/engine-uncalibrated\+auto/);
 assert.ok(p.placement.dialogueArea,'the line has a place from its first line');assert.equal(p.placement.firstLineAnchor,'glyph');
 assert.equal(HookNative.prototype.bridgeProfile.call({profile:p}).glyphTrial,false,'the hidden line is not passed back to try a second hide');
 // a game whose data does not parse: as it was before the layer
 const bad=folder(t);cs2(bad,'variable');
 const q=profileFor({engine:'catsystem2',folder:bad,auto}),before=seededFor('catsystem2',{folder:bad,auto});
 assert.deepEqual([q.placement.dialogueArea,q.hide.glyphTrial],[before.placement.dialogueArea,before.hide.glyphTrial]);
});
test('AdvHD places the message and name layers from Lua without executing the game',t=>{
 const dir=folder(t);legacy(dir);
 assert.equal(profile('advhd',dir,false).hide.glyphTrial,null);
 const p=profile('advhd',dir);
 assert.deepEqual(p.placement.dialogueArea,{client:[1280,720],x:140,y:590,w:860,h:130});
 assert.deepEqual(p.placement.speakerArea,{client:[1280,720],x:280,y:550,w:440,h:34});
 assert.equal(HookNative.prototype.bridgeProfile.call({profile:p}).glyphTrial,false);
 const parse=t.mock.method(require('../core/profiles/index.cjs').loadEngine('advhd'),'messageWindow');
 assert.equal(profile('advhd',dir,true,{hide:{glyphTrial:null}}).hide.glyphTrial,null);
 assert.notEqual(profile('advhd',dir).placement.dialogueArea,p.placement.dialogueArea);
 assert.equal(parse.mock.callCount(),0);
 legacy(dir,1235);
 const later=new Date(Date.now()+5000);fs.utimesSync(path.join(dir,'Script.arc'),later,later);
 assert.equal(profile('advhd',dir).hide.glyphTrial,null);
 assert.equal(parse.mock.callCount(),1);
 fs.truncateSync(path.join(dir,'Script.arc'),16);
 assert.equal(profile('advhd',dir).placement.dialogueArea,null);
});

test('the reader scales both authored windows to the game viewport and releases the previous one', {skip:!require('../services/cardinal/cdp.cjs').findBrowser()},async t=>{
 const a=folder(t),b=folder(t);cs2(a);legacy(b);
 const events=[profile('catsystem2',a),profile('advhd',b),profile('advhd',b,false)].map((gameProfile,i)=>({
  gameProfile,hookActive:true,hookSequence:i+1,hookSource:'テストの台詞です'+i,hookSourceOrigin:'live'
 }));
 const boxes=await require('./helpers/script-layout-reader.cjs')(events);
 const rect=({x,y,w})=>[x,y,w];
 assert.deepEqual(rect(boxes[0]),[288,536,760]);
 assert.deepEqual(rect(boxes[1]),[140,590,860]);
 assert.notDeepEqual(rect(boxes[2]),rect(boxes[1]));
});
