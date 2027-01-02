// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02 (S34 of the cloud's games, a change of scene: the game drew its sentence, and the box stood empty for 101 ms more). The 20th line of every
   uncalibrated game closes the self-check's first window, and the calibration ran between that line's text and its picture: 80 to 360 ms in
   nearly every game of five cloud runs. The reader gets the line first; the verdict waits until nothing new was said for a moment. */
process.env.MEGULIT_RELAY_BASE='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const live=require('../services/self-check-live.cjs'),ap=require('../core/auto-profile.cjs');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function game(t,name){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-check-waits-'));t.after(()=>{live.stop();fs.rmSync(root,{recursive:true,force:true});});
 const exe=path.join(root,'Game',name);fs.mkdirSync(path.dirname(exe));fs.writeFileSync(exe,'MZ-'+name);
 const key=await ap.exeKey(root,exe),made=[],gal={setGameProfile:()=>made.push(Date.now()),textEffects(){},hooks:{trace(){}}};
 require('../services/runtime-sample.cjs').setEnabled(root,false);
 const say=seq=>live.feedTrace(new Date().toISOString()+' source chars=12 sequence='+seq);
 return {root,key,made,say,reader:{root,gal,gameExe:exe,logVisibility(){}}};
}
test('the 20th line goes to the reader before the self-check works on its window',async t=>{
 const g=await game(t,'a.exe');live.start(g.reader,g.reader.gameExe,null,null,{quiet:150});g.made.length=0;
 for(let seq=1;seq<=20;seq++)g.say(seq);
 assert.equal(g.made.length,0,'nothing is calibrated while the line is on its way');
 await wait(90);g.say(21);await wait(90);
 assert.equal(g.made.length,0,'nor while the next one is');
 await wait(250);
 assert.equal(g.made.length,1,'the profile is made again once the game is quiet');
 assert.ok(ap.load(g.root,g.key),'and the calibration is kept');
});
test('a game closed at that moment keeps its calibration',async t=>{
 const g=await game(t,'b.exe');live.start(g.reader,g.reader.gameExe,null,null,{quiet:60000});
 for(let seq=1;seq<=20;seq++)g.say(seq);
 assert.equal(ap.load(g.root,g.key),null);
 live.stop();
 assert.ok(ap.load(g.root,g.key));
});
test('the reader asks for the wait',()=>{
 assert.match(fs.readFileSync(path.join(__dirname,'..','services','reader.cjs'),'utf8'),/live\.start\(this,exe,profile,input,\{quiet:\d{3,4}\}\)/);
});
