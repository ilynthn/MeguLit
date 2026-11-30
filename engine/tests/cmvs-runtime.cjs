// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {gunzipSync}=require('node:zlib');
const {bind}=require('../../services/script-model.cjs');
const {HookNative}=require('../../core/hook-native.cjs');
const {profileFor}=require('../../core/profiles/index.cjs');

// ハピメア（幸福噩梦） Japanese Web trial v1.01, sky032.ps3 unpacked SHA-256
// c5cd77fb8d5d16a7f6ea45aab3313909392f9a04764576819e5c4cbafd50ab0f.
// Original message and button helper bodies (labels 40 and 158), their calls, movie resource call,
// branch destinations and selected string operands at their original offsets. Other code is padding.
async function replay() {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'cmvs-replay-'));
  try {
    const dir=path.join(root,'game'), native=path.join(root,'native');
    fs.mkdirSync(dir); fs.mkdirSync(native);
    fs.copyFileSync(process.env.TEST_ENGINE,path.join(native,path.basename(process.env.TEST_ENGINE)));
    fs.writeFileSync(path.join(dir,'sky032.ps3'),gunzipSync(fs.readFileSync(path.join(__dirname,'cmvs-hapymaher.gz'))));
    const exe=path.join(dir,'cmvs32.exe'),hook=new HookNative({native:dir,hook:dir,logs:root},()=>{},()=>{});
    clearInterval(hook.timer); hook.trace=()=>{};
    await bind(hook,root,exe,profileFor({engine:'cmvs',exe}));
    assert.equal(hook.semanticTranslation('sf01.cmv'),false,'movie resource must not translate');
    const line='「あとは高エネルギーで電荷がゼロになるとか。夢が広がるわよね」';
    hook.emitSource(line,'live','CMVS',1);
    assert.deepEqual([hook.state.hookSource,hook.state.hookSpeaker,hook.state.hookSourceKind,hook.state.hookScriptId],
      [line,'弥生','dialogue','sky032.ps3#12419@194178']);
    assert.equal(hook.scriptSync.observe(line).voice,'yasky032002.ogg');
    assert.equal(hook.scriptSync.observe('弥生').kind,'speaker-name');
    assert.equal(hook.scriptSync.observe('それは放課後、相変わらずの科学部で透はＰＣを使って卒業制作のデータをまとめていて。').kind,'narration');
    const group=hook.scriptSync.choiceGroup(['我慢する']);
    assert.deepEqual(group.options.map(o=>o.text),['我慢出来ない','我慢する']);
    assert.equal(hook.scriptSync.observe('我慢する').choiceGroup,group.id);
  } finally {fs.rmSync(root,{recursive:true,force:true});}
}
replay().catch(e=>{console.error(e);process.exitCode=1;});
