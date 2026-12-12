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
      '[current layer=message1][position layer=message1 left=32 top=64 width=620 height=128]',
      '@voice storage=actor/001.ogg',
      '[nm t="メル"]',
      '星🌟[history output=false][font size=36 bold=true color="0xff0044"][ruby text="ほし"]星[resetfont]空[l]',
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
    assert.deepEqual(body.effects,[{type:'size',start:3,end:4,value:'36'},{type:'bold',start:3,end:4,value:'true'}]);
    assert.deepEqual(body.controls,[{type:'wait',at:5}]);
    assert.equal(body.backlog,false);
    assert.deepEqual(body.window,{id:'message1',x:32,y:64,w:620,h:128});
    assert.equal(body.layout,undefined);
    assert.equal(body.voice,'actor/001.ogg');
    assert.equal(body.speaker, 'メル');
    assert.equal(sync.observe('メル').kind, 'speaker-name');
    assert.deepEqual(body.colors, [{start:3,end:4,color:'#ff0044'}]);
    assert.deepEqual(body.readings, [{start:3,end:4,reading:'ほし'}]);
    assert.equal(sync.observe('メルに会いに行く').kind, 'choice');
    const group = sync.choiceGroup(['メルに会いに行く']);
    assert.deepEqual(group.options.map(o=>o.text), ['メルに会いに行く','東洋の男に会いに行く']);
    assert.equal(group.after, body.index);
    assert.ok(body.id.includes('scene.ks'));
  } finally {
    fs.rmSync(root, {recursive:true, force:true});
  }
}
replay().catch(error=>{console.error(error); process.exitCode=1;});
