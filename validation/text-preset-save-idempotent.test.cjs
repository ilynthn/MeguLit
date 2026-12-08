// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* docs/assumptions-audit.md「设置存储与迁移」5: on a fresh install (no gal-preferences.json yet) every save of the text settings
   moved the furigana 3 px lower and the line gap 8 px smaller (5/4 → 8/-4 → 11/-12 …): Settings.read('text') merged the preset
   with layoutVersion 22 but without the spacing mark, so gameStyle.clean took the user's typed values for an old save and moved
   them once more on every read. Saving the form as read must change nothing, with and without a session file; a session file
   from before the spacing change still moves once (the one-time move is kept). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Settings}=require('../services/settings.cjs');
const gameStyle=require('../core/game-style.js');

function withRoot(fn){const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit text preset '));const old=process.env.MEGULIT_ROOT;process.env.MEGULIT_ROOT=root;
 try{return fn(root);}finally{if(old===undefined)delete process.env.MEGULIT_ROOT;else process.env.MEGULIT_ROOT=old;fs.rmSync(root,{recursive:true,force:true});}}
const config=root=>{const dir=path.join(root,'data','config');fs.mkdirSync(dir,{recursive:true});return dir;};
const spacing=b=>({rubyOffsetY:b.rubyOffsetY,gap:b.gap});
/* the settings page saves the whole form as it reads it, on every change */
function saveRepeatedly(s,first,times=5){let v=first;const seen=[];
 for(let i=0;i<times;i++){s.save({scope:'text',values:v});const b=s.read('text');seen.push(spacing(b));v={rubyOffsetY:b.rubyOffsetY,gap:b.gap,japaneseSize:b.japaneseSize};}
 return seen;}

test('fresh install: saving the text settings again and again does not move the furigana and the line gap', () => {
 withRoot(root=>{const s=new Settings(root);
  assert.ok(!fs.existsSync(path.join(root,'data','config','gal-preferences.json')),'a fresh install has no session file');
  for(const [i,seen] of saveRepeatedly(s,{rubyOffsetY:5,gap:4,japaneseSize:40}).entries())assert.deepEqual(seen,{rubyOffsetY:5,gap:4},`save ${i+1}`);});
});

test('fresh install: a size saved alone, then the whole form saved, keeps the default spacing', () => {
 withRoot(root=>{const s=new Settings(root);const d=spacing(gameStyle.clean({}));
  s.save({scope:'text',values:{japaneseSize:40}});assert.deepEqual(spacing(s.read('text')),d);
  for(const [i,seen] of saveRepeatedly(s,{japaneseSize:40,...spacing(s.read('text'))}).entries())assert.deepEqual(seen,d,`save ${i+1}`);});
});

test('with a session file written by this version, saving the form again and again changes nothing', () => {
 withRoot(root=>{fs.writeFileSync(path.join(config(root),'gal-preferences.json'),JSON.stringify(gameStyle.clean({})));const s=new Settings(root);
  for(const [i,seen] of saveRepeatedly(s,{rubyOffsetY:-7.5,gap:12,japaneseSize:36}).entries())assert.deepEqual(seen,{rubyOffsetY:-7.5,gap:12},`save ${i+1}`);});
});

test('a session file from before the spacing change still moves once, and only once', () => {
 withRoot(root=>{fs.writeFileSync(path.join(config(root),'gal-preferences.json'),JSON.stringify({layoutVersion:22,rubyOffsetY:2,gap:10}));const s=new Settings(root);
  const moved=spacing(s.read('text'));assert.deepEqual(moved,{rubyOffsetY:5,gap:2},'old session spacing takes the one-time move');
  assert.deepEqual(spacing(s.read('text')),moved,'reading again does not move it again');
  for(const [i,seen] of saveRepeatedly(s,{...moved,japaneseSize:34}).entries())assert.deepEqual(seen,moved,`save ${i+1}`);});
});
