// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const {findBrowser} = require('../services/cardinal/cdp.cjs');
const boxes = require('./helpers/script-layout-reader.cjs');

test('each script line moves its visible reader box and a line without geometry restores the original box', {skip:!findBrowser()}, async () => {
  const normal={client:[1280,720],x:80,y:440,w:960,h:190,size:32,step:48,align:'left'};
  const upper={...normal,x:160,y:60,w:720,h:300,size:24,step:36,align:'right'};
  const events=[null,normal,upper,null].map((layout,i)=>({hookActive:true,hookSequence:i+1,hookSource:'表示する台詞'+i,hookSourceOrigin:'live',hookSourceLayout:layout}));
  events[2].hookSource='【名前】「表示する台詞」';
  const [initial,lower,top,restored]=await boxes(events,process.env.MEGULIT_LAYOUT_SCREENSHOT);
  assert.deepEqual(lower,{x:80,y:440,w:960,size:32,step:48,align:'left'});
  assert.deepEqual(top,{x:160,y:60,w:720,size:24,step:36,align:'right'});
  assert.deepEqual(restored,initial);
});

test('a game diff can enable script windows alongside a fixed fallback', () => {
  const {profileFor}=require('../core/profiles/index.cjs');
  const fallback={client:[640,480],x:16,y:320,w:600,h:140};
  const profile=profileFor({official:{placement:{scriptLayout:true,dialogueArea:fallback}}});
  assert.deepEqual(profile.placement.dialogueArea,fallback);
  assert.equal(profile.placement.scriptLayout,true);
});
