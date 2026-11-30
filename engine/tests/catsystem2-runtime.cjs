// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'), path=require('node:path'), os=require('node:os'), assert=require('node:assert/strict');
const {HookNative}=require('../../core/hook-native.cjs');
const {profileFor}=require('../../core/profiles/index.cjs');
const {bind}=require('../../services/script-model.cjs');

async function replay() {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'catsystem2-replay-')), dir=path.join(root,'game');
  try {
    fs.mkdirSync(dir);
    fs.mkdirSync(path.join(root,'native'));
    fs.copyFileSync(process.env.TEST_ENGINE,path.join(root,'native',path.basename(process.env.TEST_ENGINE)));
    // ISLAND, entries 1 (26–33), 17 (230–231) and 27 (entire menu).
    // Original compiled records, including the Chinese patch's corresponding
    // operands. The small KIF archives and CST offset directories are rebuilt.
    for (const [fixture,target] of [['ja','scene.int'],['zh','cnscene.int']]) {
      fs.copyFileSync(path.join(__dirname,'catsystem2-'+fixture+'.int'),path.join(dir,target));
    }
    const exe=path.join(dir,'demo.exe'), hooks=new HookNative({native:dir,hook:dir,logs:root},()=>{},()=>{});
    clearInterval(hooks.timer);
    hooks.trace=()=>{};
    await bind(hooks,root,exe,profileFor({engine:'catsystem2',exe}));
    assert.equal(hooks.semanticTranslation('rdraw 20'),false,'render command must not translate');
    hooks.emitSource('「蠢货，你已经无路可逃了。」','live','CatSystem2',1);
    assert.deepEqual([hooks.state.hookSource,hooks.state.hookSpeaker,hooks.state.hookSourceKind],
      ['「愚か者が、もう逃げ場はないぞ」','町長','dialogue']);
    assert.equal(hooks.scriptSync.observe('町長').kind,'speaker-name');
    assert.equal(hooks.scriptSync.observe(hooks.state.hookSource).voice,'TYO_com01_034');
    assert.equal(hooks.scriptSync.observe('镇长挡住了前路，步步紧逼。').kind,'narration');
    hooks.emitSource('再这么玩下去，就会被黄昏的幽暗吞没，变得迷失方向。','live','CatSystem2',2);
    const from=hooks.state.hookSource.indexOf('誰彼');
    assert.ok(from>=0);
    assert.deepEqual(hooks.state.hookSourceReadings,[{start:from,end:from+2,reading:'たそがれ'}]);
    assert.equal(hooks.state.hookScriptId,'scene0001.cst#0');
    const group=hooks.scriptSync.choiceGroup(['左边！']);
    assert.deepEqual(group.options.map(o=>[o.text,o.langs['zh-Hans'],o.target]),[
      ['左だ！','左边！','com01_selA_1'],['右だ！','右边！','BAD_01']]);
    assert.equal(hooks.scriptSync.observe('右边！').kind,'choice');
  } finally {fs.rmSync(root,{recursive:true,force:true});}
}
replay().catch(e=>{console.error(e);process.exitCode=1;});
