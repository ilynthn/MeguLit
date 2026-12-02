// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'), path=require('node:path'), os=require('node:os'), assert=require('node:assert/strict');
const {HookNative}=require('../../core/hook-native.cjs');
const {profileFor}=require('../../core/profiles/index.cjs');
const {bind}=require('../../services/script-model.cjs');

async function replay() {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'nscripter-replay-')), dir=path.join(root,'game');
  try {
    fs.mkdirSync(dir);
    fs.mkdirSync(path.join(root,'native'));
    fs.copyFileSync(process.env.TEST_ENGINE,path.join(root,'native',path.basename(process.env.TEST_ENGINE)));
    // Original XOR-encoded lines from the EP1 release, source SHA-256
    // 3672a65a2a6484ebc02dba5f86ccf9ae1d84cfc017edf663ffdb39fbd9bcb9c2.
    fs.copyFileSync(path.join(__dirname,'nscripter-ep1.dat'),path.join(dir,'nscript.dat'));
    const exe=path.join(dir,'demo.exe'), profile=profileFor({engine:'nscripter',exe,steamAppId:'406550'});
    const hooks=new HookNative({native:dir,hook:dir,logs:root},()=>{},()=>{});
    clearInterval(hooks.timer);
    hooks.trace=()=>{};
    await bind(hooks,root,exe,profile);
    assert.equal(hooks.semanticTranslation(';＜源次'),false,'speaker note is not a sentence');
    assert.equal(hooks.scriptSync.observe('「わたたたッ、じょじょ、冗談じゃないっすよ！').kind,'dialogue');
    hooks.emitSource('今夜のお客様は、特別だ。」','live','NScripter',1);
    assert.equal(hooks.state.hookSpeaker,'源次');
    assert.deepEqual(hooks.state.hookSourceReadings,[{start:8,end:11,reading:'・・・'}]);
    assert.equal(hooks.state.hookSourceKind,'dialogue');
    assert.equal(hooks.scriptSync.observe('紗音・嘉音').kind,'speaker-name');
    assert.equal(hooks.scriptSync.observe('時を進める魔法が使用できます。').kind,'narration');
    const group=hooks.scriptSync.choiceGroup(['魔法を使用する']);
    assert.deepEqual(group.options.map(o=>[o.text.trim(),o.target]),[
      ['魔法を使用する','*scenario_jump_name'],['魔法を使用しない','*scenario_start']]);
    assert.equal(hooks.scriptSync.observe('魔法を使用しない').kind,'choice');
    assert.match(hooks.state.hookScriptId,/nscript\.dat.*Start.*\d/i);

    // Constructed UTF-16 colour and literal audio-operand boundaries.
    fs.writeFileSync(path.join(dir,'0.utf'),'*define\ngame\n*start\ndwave 0,"voice/a.ogg"\n「🌟#ff0000赤#00ff00緑」@');
    await bind(hooks,root,exe,profile,true);
    hooks.emitSource('「🌟赤緑」','live','NScripter',2);
    assert.deepEqual(hooks.state.hookSourceColors,[
      {start:3,end:4,color:'#ff0000'},{start:4,end:6,color:'#00ff00'}]);
    assert.equal(hooks.scriptSync.observe('「🌟赤緑」').voice,'voice/a.ogg');
    // Review regressions exercise each script independently through native binding.
    function program(lines) {
      fs.writeFileSync(path.join(dir,'0.utf'),['*define','game','*start',...lines].join('\n'));
      return bind(hooks,root,exe,profile,true);
    }
    await program(['静かな朝。@','「前半/','wait 100','後半」\\','「`」だよ。@','`English!`\\']);
    const staticRows = ['「前半後半」','wait 100','「`」だよ。','English!'].map(text=>hooks.scriptSync.observe(text)?.text);
    await program(['静かな朝。@','「こんにちは、$0さん。」@']);
    assert.deepEqual({staticRows,expanded:hooks.semanticTranslation('「こんにちは、圭一さん。」')},{
      staticRows:['「前半後半」',undefined,'「`」だよ。','English!'],expanded:true,
    });
  } finally {fs.rmSync(root,{recursive:true,force:true});}
}
replay().catch(e=>{console.error(e);process.exitCode=1;});
