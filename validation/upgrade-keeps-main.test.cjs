// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 (task 1225, row 19): a game that the build before calibrate-then-hide hid and drew from its first line is hidden and drawn
   from its first line after the update too. Two kinds of what that build left on this PC:
   - this PC's first-play calibration of a game with no seed (an auto record, or one verified over the advice) that hides it:
     calibrate-then-hide from the advice for uncalibrated games no longer goes over it, and three lines without a place
     reported by a layer do not switch the hide off (core/profiles/index.cjs);
   - a layout kept by that build (megulit.layout/1 with no `returns`): used from the first line without a line held for a proof, without
     the give-back check, and the glyph layer blanks as it did (core/auto-profile.cjs layoutLoad, core/layout-learn.cjs);
   what this build measures itself still goes through every check. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs'),auto=require('../core/auto-profile.cjs');
const {LayoutLearn}=require('../core/layout-learn.cjs');
const {live}=require('./helpers/engine-body-live.cjs');

/* what core/auto-profile.cjs calibrate() stores for a game whose engine reported its text boxes */
const measured={calibrate:{positionSource:'engine',textBox:{x:100,y:480,w:900,h:120,client:[1280,720]},hideMethod:'hide'},page:{effectFrames:null},hide:{textEffectsRead:false}};
const unseeded=engine=>({...(engine?{engine}:{}),exe:'D:/g/Unknown.exe',exeSha256:'cd'.repeat(32)});

for(const engine of ['','siglus','wolf','renpy','kirikiri','cmvs'])
 test('a first-play calibration of a game with no seed ('+(engine||'engine unknown')+'): hidden from the first line, as before',()=>{
  const p=Profiles.profileFor({...unseeded(engine),auto:measured});
  assert.match(p.layers,/engine-uncalibrated.*\+auto/);
  assert.equal(p.placement.calibrateThenHide,false,'the game is not left to draw its first lines itself');
  assert.equal(Profiles.placesExpected(p),false,'hidden as calibrated here: no wait for a layer to say where a character is');
 });

test('verified here over the advice, with a measured text box: hidden from the first line',()=>{
 const p=Profiles.profileFor({...unseeded('siglus'),verifiedLocal:measured,verifiedLocalBase:'engine-uncalibrated'});
 assert.match(p.layers,/verified-local/);assert.equal(p.placement.calibrateThenHide,false);assert.equal(Profiles.placesExpected(p),false);
});

test('what this build measures and what nobody measured keep calibrate-then-hide',()=>{
 assert.equal(Profiles.profileFor(unseeded('siglus')).placement.calibrateThenHide,true,'nobody calibrated it');
 assert.equal(Profiles.profileFor({...unseeded('siglus'),auto:measured,localThenHide:true}).placement.calibrateThenHide,true,'measured while it calibrated, then hid');
 const read={...measured,calibrate:{...measured.calibrate,hideMethod:'read'}};
 assert.equal(Profiles.profileFor({...unseeded('siglus'),auto:read}).placement.calibrateThenHide,true,'a calibration that settled on reading hid nothing');
 const noBox={...measured,calibrate:{...measured.calibrate,positionSource:null,textBox:null}};
 assert.equal(Profiles.profileFor({...unseeded('siglus'),auto:noBox}).placement.calibrateThenHide,false,'hidden there with no text box measured, as it was');
 const rec=auto.record({key:'ab'.repeat(32),result:{mode:'hide',settings:measured,score:{}},base:'engine-uncalibrated',thenHide:true});
 assert.equal(rec.thenHide,true);assert.equal(auto.record({key:'ab'.repeat(32),result:{mode:'hide',settings:measured,score:{}}}).thenHide,undefined);
});

test('three hidden lines with no place from a layer: a game calibrated here keeps its hide',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const input={...unseeded('kirikiri'),auto:measured},g=live(t,Profiles.profileFor(input)),h=g.hook,switches=[];
 h.trace=()=>{};h.process={kill(){},exitCode:null};h.pid=424243;h.started='1';h.identity='424243|1';h.enabled=true;h.route='embed';
 h.send=m=>{if(m.type==='enable'||m.type==='disable')switches.push(m.type);};h.setProfile(Profiles.profileFor(input),input,h.identity);
 h.configure({hookProfile:'embed',hookHide:true,hookAutoStart:true,bindEnabled:true,maskMode:'hook'},{bound:true,gameProcessId:424243,gameStarted:'1',gameHwnd:'456',coverEnabled:true,layout:{clientWidth:1280,clientHeight:720}});
 h.preflight=false;h.enabled=true;
 for(const line of ['今日は朝から雨が降っていた。','傘を持って家を出た。','駅まで歩いて十分かかる。','電車は少し遅れていた。'])
 {h.layoutLine(line);t.mock.timers.tick(1500);}
 assert.equal(h.enabled,true,'the hide stays on');assert.deepEqual(switches.filter(s=>s==='disable'),[]);
 assert.equal(h.profile.placement.calibrateThenHide,false);
});

/* the layout file the build before wrote (core/auto-profile.cjs layoutStore there: no redraws, no returns) */
const OLD={client:[1280,720],vertical:false,origin:[200,560],em:28,spacing:0,linePitch:40,width:[800,840],startRule:null,seen:8,wrapped:2};
const roots=[];test.after(()=>{for(const r of roots)fs.rmSync(r,{recursive:true,force:true});});
function stored(layout){const root=fs.mkdtempSync(path.join(os.tmpdir(),'upgrade-layout-'));roots.push(root);const key='ef'.repeat(32);
 const dir=auto.dir(root);fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,key+'.layout.json'),JSON.stringify({schema:'megulit.layout/1',key,at:'2026-12-20T00:00:00Z',layout}));
 return {root,key,load:()=>auto.layoutLoad(root,key),save:l=>auto.layoutStore(root,key,l)};}

test('a layout kept by the build before: the first hidden line is drawn in place at once, and every line after it',()=>{
 const s=stored(OLD),reads=[],hints=[];
 const L=new LayoutLearn({stored:s.load(),save:s.save,read:t=>reads.push(t),hint:c=>hints.push(c),trace:()=>{}});
 assert.equal(L.state,'ready');assert.equal(L.waits,false);assert.equal(L.glyphUse,'blank','the glyph layer blanks the game\'s glyphs, as it did');
 L.hideOn();
 for(let i=0;i<10;i++){const r=L.line('これは十句のうちの一句です。'+i,{client:[1280,720],hidden:true});assert.ok(Array.isArray(r?.cells),'line '+(i+1)+' is drawn in place');}
 assert.deepEqual(reads,[],'no line held back to be read off the picture');assert.deepEqual(hints,[]);assert.equal(L.state,'ready');
 /* saved again (the fonts it was read in), it is still the same kind of record at the next start */
 L.fontIs?.('MS Gothic','28');L.save(L.layout);
 const again=new LayoutLearn({stored:s.load(),save:s.save,read:t=>reads.push(t),trace:()=>{}});
 assert.equal(again.trusted,true);assert.notEqual(again.line('次の起動の一句目。',{client:[1280,720],hidden:true})?.hold,true);
});

test('a layout this build learned and has not checked yet is checked as before',()=>{
 const s=stored(OLD);s.save({...OLD});
 const json=JSON.parse(fs.readFileSync(path.join(auto.dir(s.root),s.key+'.layout.json'),'utf8'));
 assert.equal(json.layout.returns,null,'what this build writes says the check is still to come');
 const reads=[],L=new LayoutLearn({stored:s.load(),save:s.save,read:t=>reads.push(t),trace:()=>{}});
 assert.equal(L.trusted,false);assert.equal(L.glyphUse,'keep');L.hideOn();
 assert.deepEqual(L.line('これは確かめる一句です。',{client:[1280,720],hidden:true}),{hold:true});assert.equal(reads.length,1);
});

test('a kept layout that a line shows wrong is learned again, and the new one is checked',()=>{
 const s=stored(OLD),L=new LayoutLearn({stored:s.load(),save:s.save,trace:()=>{}});
 L.forget();assert.equal(L.trusted,false);assert.equal(L.layout,null);
});
