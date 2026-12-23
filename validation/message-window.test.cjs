// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {profileFor}=require('../core/profiles/index.cjs');
const {HookNative}=require('../core/hook-native.cjs');
function folder(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'message-window-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return dir;
}
function profile(engine,dir,on=true,extra={}){
 return profileFor({engine,folder:dir,user:{...extra,placement:{messageWindow:on,...extra.placement}}});
}
const {cs2,legacy}=require('./helpers/message-window-fixtures.cjs');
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
test('AdvHD places the message and name layers from Lua without executing the game',t=>{
 require('./helpers/kirikiri-seeded.cjs').asSeeded(t,'advhd');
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
