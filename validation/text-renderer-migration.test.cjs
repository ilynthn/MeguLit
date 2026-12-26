// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-27, 1.4.47 on a PC that had used MeguLit since November: 文字显示 was still 阅读窗口, and in 千恋＊万花（千恋万花） lines vanished while
   they were read and the backlog was empty; a new install, without the saved value, showed neither. */
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),test=require('node:test');

test('a saved 阅读窗口 is taken out once: MeguLit draws in the game\'s place, as on a new install',()=>{
 const {openStore}=require('../services/store.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-text-renderer-')),cfg=path.join(dir,'data','config');
 try{
  fs.mkdirSync(cfg,{recursive:true});
  const write=(name,value)=>fs.writeFileSync(path.join(cfg,name),JSON.stringify(value)),read=name=>JSON.parse(fs.readFileSync(path.join(cfg,name),'utf8'));
  const inPlace=()=>new OverlayPlacement({root:dir,send(){}}).wanted(read('gal-preferences.json'));
  write('gal-preferences.json',{textRenderer:'overlay',hookHide:false,japaneseSize:40});
  write('game-style-profiles.json',{version:3,entries:{old:{name:'a',prefs:{textRenderer:'overlay',x:10},history:[{prefs:{textRenderer:'overlay'}}]},kept:{name:'b',prefs:{textRenderer:'compositor'}},bare:{name:'c'}}});
  assert.equal(inPlace(),false);
  openStore(dir).close();
  assert.equal(inPlace(),true,'the lines are drawn in the game\'s place');
  const g=read('gal-preferences.json');assert.deepEqual([g.hookHide,g.japaneseSize],[false,40],'the other settings stay');
  const p=read('game-style-profiles.json').entries;
  assert.equal(p.old.prefs.x,10);assert.ok(!('textRenderer' in p.old.prefs)&&!('textRenderer' in p.old.history[0].prefs));assert.equal(p.kept.prefs.textRenderer,'compositor');
 }finally{try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:150});}catch{}}
});
test('自动缩小, saved by every form while it was the default, is taken out once; switched on later it stays',()=>{
 const {openStore}=require('../services/store.cjs'),{clean}=require('../core/game-style.js');
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-translation-fit-')),cfg=path.join(dir,'data','config'),file=path.join(cfg,'gal-preferences.json');
 try{
  fs.mkdirSync(cfg,{recursive:true});
  const write=value=>fs.writeFileSync(file,JSON.stringify(value)),read=()=>clean(JSON.parse(fs.readFileSync(file,'utf8')));
  write({translationAutoShrink:true,translationSize:31});openStore(dir).close();
  assert.deepEqual([read().translationAutoShrink,read().translationAutoPlace,read().translationSize],[false,false,31]);
  write({translationAutoShrink:true});openStore(dir).close();
  assert.equal(read().translationAutoShrink,true);
 }finally{try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:150});}catch{}}
});
test('the settings page has no such choice to go back to',()=>{
 assert.ok(!require('../services/settings-schema.cjs').fields.some(f=>f.key==='textRenderer'));
 assert.doesNotMatch(fs.readFileSync(path.join(__dirname,'..','web','settings-compact.js'),'utf8'),/textRenderer/);
});
