// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (owner): 设置 → 读取与显示 → 读取台词 no longer has a 「Hook 模式」 menu (读取原文 / 内嵌 / euphoria 0.474 / 关闭).
   Embedding is the one behaviour; HookControl still picks the route on its own (embed, euphoria474 for that YU-RIS build, read when
   nothing can be embedded). A 'read' or 'off' saved from the old menu moves to 'embed' once, globally and per work. */
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),test=require('node:test');
const ROOT=path.join(__dirname,'..');

test('the settings page offers no Hook mode menu in any language, and the search finds none',()=>{
 const {fields}=require('../services/settings-schema.cjs');
 assert.equal(fields.filter(f=>f.key==='hookProfile').length,0,'no hookProfile row in the settings schema (the page and its search are built from it)');
 assert.ok(!fields.some(f=>[f.label?.zh,f.label?.en,f.label?.ja].some(l=>/Hook ?(模式|mode|モード)/i.test(l||''))),'no 「Hook 模式」 label left');
 for(const file of ['web/settings-compact.js','web/settings-help.js'])
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT,file),'utf8'),/hookProfile/,file+' still places or explains the Hook mode');
 /* the switches that stay on the page */
 for(const key of ['textRenderer','hookAutoStart','hookHide','hookFast'])assert.ok(fields.some(f=>f.scope==='embedding'&&f.key===key),key);
});

test('a Hook mode of read or off saved by an older MeguLit becomes embed once; later writes stand',()=>{
 const {openStore}=require('../services/store.cjs');
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-hook-profile-')),cfg=path.join(dir,'data','config');
 try{
  fs.mkdirSync(cfg,{recursive:true});
  const write=(name,value)=>fs.writeFileSync(path.join(cfg,name),JSON.stringify(value));
  const read=name=>JSON.parse(fs.readFileSync(path.join(cfg,name),'utf8'));
  write('gal-preferences.json',{hookProfile:'read',hookHide:false,japaneseSize:40});
  write('game-style-profiles.json',{entries:{
   off:{prefs:{hookProfile:'off',x:10},history:[{prefs:{hookProfile:'read'}},{prefs:{hookProfile:'embed'}}]},
   yuris:{prefs:{hookProfile:'euphoria474'}},embed:{prefs:{hookProfile:'embed'}},unset:{prefs:{x:5}}}});
  openStore(dir).close();
  const g=read('gal-preferences.json'),p=read('game-style-profiles.json').entries;
  assert.equal(g.hookProfile,'embed');
  assert.equal(g.hookHide,false,'the 隐藏游戏原文 switch is the user\'s and stays');
  assert.equal(g.japaneseSize,40);
  assert.equal(p.off.prefs.hookProfile,'embed');assert.equal(p.off.prefs.x,10);
  assert.deepEqual(p.off.history.map(h=>h.prefs.hookProfile),['embed','embed']);
  assert.equal(p.yuris.prefs.hookProfile,'euphoria474','the YU-RIS 0.474 route is kept');
  assert.equal(p.embed.prefs.hookProfile,'embed');
  assert.equal(p.unset.prefs.hookProfile,undefined);
  /* what the reader loads afterwards */
  assert.equal(require('../core/game-style.js').clean(g).hookProfile,'embed');
  /* the controller falls back to read for a game it cannot embed: the next start keeps that */
  write('gal-preferences.json',{hookProfile:'read'});
  openStore(dir).close();
  assert.equal(read('gal-preferences.json').hookProfile,'read');
 }finally{try{fs.rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:150});}catch{}}
});
