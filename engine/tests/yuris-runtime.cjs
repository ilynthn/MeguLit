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

    // euphoria (Japanese), yst00126.ybn instructions 17–20, original operands.
    // SHA-256 5432629ea15d3297dc165cd18383fffadbcfd35023fd01d6f24e754c270a451b
    // Only the second archive is deliberately damaged (misaligned YSTB arguments).
    const rubyDir = path.join(root,'ruby-game'), pac = path.join(rubyDir,'pac');
    fs.mkdirSync(pac,{recursive:true});
    fs.copyFileSync(path.join(__dirname,'yuris-ruby.ypf'),path.join(pac,'ysbin.ypf'));
    const live = new HookNative({native:rubyDir,hook:rubyDir,logs:root},()=>{},()=>{});
    clearInterval(live.timer);
    live.trace = ()=>{};
    const rubyExe = path.join(rubyDir,'demo.exe'), profile = profileFor({engine:'yuris',exe:rubyExe});
    await bind(live,root,rubyExe,profile);
    live.emitSource('叶…叶じゃないか！','live','YU-RIS6',1);
    assert.deepEqual(live.state.hookScriptFields?.readings,[{start:0,end:1,reading:'かなえ'}]);
    const firstReadings = live.state.hookSourceReadings;
    fs.copyFileSync(path.join(__dirname,'yuris-bad-update.ypf'),path.join(pac,'update1.ypf'));
    await bind(live,root,rubyExe,profile,true);
    live.emitSource('制服姿の少女に俺は瞠目する。','live','YU-RIS6',2);
    assert.deepEqual({firstReadings,id:live.state.hookScriptId,readings:live.state.hookSourceReadings},{
      firstReadings:[{start:0,end:1,reading:'かなえ'}],id:'yst00126.ybn#0',
      readings:[{start:9,end:11,reading:'どうもく'}]
    });
  } finally {fs.rmSync(root,{recursive:true,force:true});}
}
replay().catch(error=>{console.error(error);process.exitCode=1;});
