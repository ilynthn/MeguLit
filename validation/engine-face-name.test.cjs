// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 智代アフター（智代后日谈）: the game writes in "Arphic PRoman-Mincho Ultra JIS", which is installed, and the reader's line stood in
   the thin MS Mincho behind it: the browser knows no family of that name, only a face. "Arial-BoldMT" is such a name on every Windows. */
const test=require('node:test'),assert=require('node:assert/strict');
const {withReader,hasEdge}=require('./helpers/altt-reader.cjs');
test('a game font the browser knows only by its full name is the one the line is drawn in',{skip:!hasEdge&&'Edge not installed',timeout:120000},async()=>{
 await withReader(async(cdp,load)=>{
  await load();
  const ink=await cdp.evaluate(`(async()=>{
   const b=window.__megulitChinese,ink=font=>{const c=document.createElement('canvas');c.width=300;c.height=60;const x=c.getContext('2d');x.font=font;x.fillText('Hanako',5,45);
    const d=x.getImageData(0,0,300,60).data;let n=0;for(let i=3;i<d.length;i+=4)n+=d[i];return Math.round(n/255);};
   b.applyGalPreferences({japaneseFont:'engine:Arial-BoldMT',japaneseFontSource:'game'});
   for(let i=0;i<30&&![...document.fonts].every(f=>f.status!=='loading');i++)await new Promise(r=>setTimeout(r,50));
   return {line:ink('40px '+getComputedStyle(document.documentElement).getPropertyValue('--megulit-gal-jp-font')),face:ink('bold 40px Arial')};})()`);
  assert.equal(ink.line,ink.face,JSON.stringify(ink));
 });
});
