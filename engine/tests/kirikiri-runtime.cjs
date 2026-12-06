// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {HookNative} = require('../../core/hook-native.cjs');
const {profileFor} = require('../../core/profiles/index.cjs');
const {bind} = require('../../services/script-model.cjs');

async function replay() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kag-replay-'));
  try {
    const dir = path.join(root, 'game');
    fs.mkdirSync(dir);
    fs.mkdirSync(path.join(root, 'native'));
    fs.copyFileSync(process.env.TEST_ENGINE, path.join(root, 'native', path.basename(process.env.TEST_ENGINE)));
    // Short commands and a message from the Japanese Steam release, data_jp.xp3:
    // scenario/badend.ks and scenario/omake.ks. The repeated glyph is a range boundary case.
    const story = [
      ';///立ち絵プラグイン',
      '思い出すことはない。[p]',
      '[nm t="メル"]',
      '星🌟[font color="0xff0044"][ruby text="ほし"]星[resetfont]空',
      '[button graphic="選択ライン" target=*メルに会いに行く enterse="button" clickse="click"]',
      '[button graphic="選択ライン" target=*東洋の男に会いに行く enterse="button" clickse="click"]',
      '[s]'
    ].join('\n');
    fs.writeFileSync(path.join(dir, 'scene.ks'), '\uFEFF'+story);
    const exe = path.join(dir, 'Game.exe'), hooks = Object.create(HookNative.prototype);
    await bind(hooks, root, exe, profileFor({engine:'kirikiri', exe}));
    assert.equal(hooks.semanticTranslation('///立ち絵プラグイン'), false, 'comments must not be translated');
    assert.equal(hooks.semanticTranslation('メル'), false);
    const sync = hooks.scriptSync;
    assert.equal(sync.observe('思い出すことはない。').kind, 'narration');
    const body = sync.observe('星🌟星空');
    assert.equal(body.kind, 'dialogue');
    assert.equal(body.speaker, 'メル');
    assert.equal(sync.observe('メル').kind, 'speaker-name');
    assert.deepEqual(body.colors, [{start:3,end:4,color:'#ff0044'}]);
    assert.deepEqual(body.readings, [{start:3,end:4,reading:'ほし'}]);
    assert.equal(sync.observe('メルに会いに行く').kind, 'choice');
    const group = sync.choiceGroup(['メルに会いに行く']);
    assert.deepEqual(group.options.map(o=>o.text), ['メルに会いに行く','東洋の男に会いに行く']);
    assert.equal(group.after, body.index);
    assert.ok(body.id.includes('scene.ks'));
    // Window records and the following messages from omake.ks (1834, 6380)
    // in ファタモルガーナの館（海市蜃楼之馆）, Japanese Steam release.
    const messages=['あのへたれに会いにいくのね、いいわ。','長らく舞台裏を見てくださり、ありがとうございました。'];
    const transition=['[backlay]','[layopt layer="message0" page="back" visible="true"]','[trans method="crossfade" time=1000]','[wt]'];
    fs.writeFileSync(path.join(dir,'Config.tjs'),';scWidth = 800;\n;scHeight = 600;');
    fs.writeFileSync(path.join(dir,'omake.ks'),'\uFEFF'+[
      '[current layer="message0"]',
      '[position layer="message0" frame="meserei0" left="0" top="0" width="800" height="600" marginl="70" margint="420" marginr="60" marginb="20"]',
      ...transition,'あのへたれに会いにいくのね、[w]いいわ。[l][r]',
      '[position layer="message0" frame="meserei_4th_2" left="0" top="0" width="800" height="600" marginl="70" margint="440" marginr="60" marginb="20"]',
      ...transition,'長らく舞台裏を見てくださり、[w]ありがとうございました。[p]'
    ].join('\n'));
    await bind(hooks, root, exe, profileFor({engine:'kirikiri', exe}),true);
    const events=messages.map((text,i)=>({hookActive:true,hookSource:text,hookSequence:i+1,hookSourceOrigin:'live',
      hookSourceLayout:hooks.scriptSync.observe(text).layout}));
    assert.deepEqual(events.map(({hookSourceLayout:v})=>v&&[v.x,v.y,v.w,v.h]),[[70,420,670,160],[70,440,670,140]]);
    if(require('../../services/cardinal/cdp.cjs').findBrowser()){
      const boxes=await require('../../validation/helpers/script-layout-reader.cjs')(events);
      assert.deepEqual(boxes.map(b=>[b.x,b.y,b.w]),[[244,504,804],[244,528,804]]);
    }
  } finally {
    fs.rmSync(root, {recursive:true, force:true});
  }
}
replay().catch(error=>{console.error(error); process.exitCode=1;});
