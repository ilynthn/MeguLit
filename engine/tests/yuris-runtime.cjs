// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {HookNative} = require('../../core/hook-native.cjs');
const {profileFor} = require('../../core/profiles/index.cjs');
const {bind} = require('../../services/script-model.cjs');

// OZMAFIA!!, Japanese update1, yst00108.ybn SHA-256
// da111fcfcddf516b82dd3d936382d1af37f13d5174a61b3ab03d14d7884a3300
// Original instructions 14,16–23,44–45,308–311 with their operands and line numbers.
// The fixture rebuilds the YPF, offsets and YSCM name directory without unused actions.
async function replay() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'yuris-replay-'));
  try {
    const dir = path.join(root,'game');
    fs.mkdirSync(path.join(dir,'pac'),{recursive:true});
    fs.copyFileSync(path.join(__dirname,'yuris-sample.ypf'),path.join(dir,'pac','ysbin.ypf'));
    fs.mkdirSync(path.join(root,'native'));
    fs.copyFileSync(process.env.TEST_ENGINE,path.join(root,'native',path.basename(process.env.TEST_ENGINE)));
    const exe = path.join(dir,'demo.exe'), hooks = Object.create(HookNative.prototype);
    await bind(hooks,root,exe,profileFor({engine:'yuris',exe}));
    assert.equal(hooks.semanticTranslation('fuka_03'),false,'a face graphic must not translate');
    assert.equal(hooks.semanticTranslation('洗濯物を干し終えた'),false,'partial dynamic message');
    assert.equal(hooks.semanticTranslation('は背伸びをし、空気を肺に取り入れた。'),false);
    const sync = hooks.scriptSync;
    const first = sync.observe('フーカ「いいお天気……」');
    assert.deepEqual([first.kind,first.speaker,first.text,first.id],
      ['dialogue','フーカ','「いいお天気……」','yst00108.ybn#1']);
    assert.equal(sync.observe('フーカ').kind,'speaker-name');
    assert.equal(sync.observe('空は高く、澄んだ青がどこまでも続いている。').kind,'narration');
    const group = sync.choiceGroup(['どうしたの？']);
    assert.deepEqual(group.options.map(o=>o.text),['どうしたの？','会いたかった']);
    assert.equal(sync.observe('会いたかった').choiceGroup,group.id);
    const voiced = sync.observe('「――僕らに必要なのは、お互いを知ることだと思う」');
    assert.deepEqual([voiced.speaker,voiced.voice,voiced.id],['アクセル','ax_ax1_001y_0010','yst00108.ybn#11']);
  } finally {fs.rmSync(root,{recursive:true,force:true});}
}
replay().catch(error=>{console.error(error);process.exitCode=1;});
