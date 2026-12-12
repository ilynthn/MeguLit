// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {HookNative} = require('../../core/hook-native.cjs');
const {profileFor} = require('../../core/profiles/index.cjs');
const {bind} = require('../../services/script-model.cjs');
const {pf8} = require('../../core/artemis-language.cjs')._internal;

async function replay() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'artemis-replay-'));
  try {
    const dir = path.join(root,'game');
    fs.mkdirSync(dir);
    fs.mkdirSync(path.join(root,'native'));
    fs.copyFileSync(process.env.TEST_ENGINE,path.join(root,'native',path.basename(process.env.TEST_ENGINE)));
    // Abridged common chapter 12 from the Japanese package release. Keep the original
    // command operands and language indices to exercise the jump from lang_00031 to [32].
    const ast = `ast={
      {{"text"},lang="lang_00000"},
      {{"text"},lang="lang_00005"},
      {{"select",file="共通-12a",text="select"},{"select",file="共通-12b",text="select"},
        {"select",name="kyotu_12"},lang="lang_00031"},
      text={
        [1]={ja={{"バイブの音で目覚めてみれば、今日もＬＩＭＥの通知が届いていた。"}}},
        [6]={lane=3,name={name="智宏"},ja={{"個人的には好き"}}},
        [7]={ja={{"未参照のメッセージ"}}},
        [32]={select={ja={"好き","そうでもない"}}}
      }
    }`;
    // Inline AST layout and UTF-16 range edge cases live alongside the indexed scene.
    const inline = `astver=2.0
      ast={ a={ {"text"}, text={ vo={{"vo",ch="a",file="v01"}}, ja={
        name={"name",name="葵"}, {"山🌟",{"font",color="0xff0044",size="28"},{"ruby",text="やま"},"山",{"/ruby"},{"/font"},"へ"}
      },cn={{"去山上"}} }},
      -- ignored={ {"text"}, text={ ja={{"注釈だけ"}} } },
      }`;
    const entries = [['scene.ast',ast],['other.ast',inline]].map(([name,data])=>({name:'script\\'+name,data:Buffer.from(data)}));
    fs.writeFileSync(path.join(dir,'game.pfs'),pf8(entries));
    const exe=path.join(dir,'demo.exe'), hooks=Object.create(HookNative.prototype);
    await bind(hooks,root,exe,profileFor({engine:'artemis',exe}));
    assert.equal(hooks.semanticTranslation('未参照のメッセージ'),false,'unreferenced text must not translate');
    assert.equal(hooks.semanticTranslation('注釈だけ'),false);
    const sync=hooks.scriptSync;
    assert.equal(sync.observe('バイブの音で目覚めてみれば、今日もＬＩＭＥの通知が届いていた。').kind,'narration');
    const named=sync.observe('個人的には好き');
    assert.deepEqual([named.kind,named.speaker],['dialogue','智宏']);
    assert.equal(sync.observe('智宏').kind,'speaker-name');
    const group=sync.choiceGroup(['好き']);
    assert.deepEqual(group.options.map(o=>[o.text,o.target]),[['好き','共通-12a'],['そうでもない','共通-12b']]);
    assert.equal(sync.observe('好き').kind,'choice');
    const row=sync.observe('去山上');
    assert.equal(row.voiceOwner,'a');
    assert.deepEqual(row.effects,[{type:'size',start:3,end:4,value:'28'}]);
    assert.deepEqual([row.text,row.speaker,row.voice],['山🌟山へ','葵','a/v01']);
    assert.deepEqual(row.colors,[{start:3,end:4,color:'#ff0044'}]);
    assert.deepEqual(row.readings,[{start:3,end:4,reading:'やま'}]);

    // The Steam placeholder layout from the multilingual reader regression.
    // Replay an observed localized line all the way to the reader's source event.
    const localized = '这是一句完整的对白。';
    const placeholder = 'ast={{ {"text"}, text={ja={{"*テキスト*"}},cn={{"'+localized+'"}}} }}';
    fs.writeFileSync(path.join(dir,'other.ast'),placeholder);
    const live = new HookNative({native:dir,hook:dir,logs:root},()=>{},()=>{});
    clearInterval(live.timer);
    live.trace=()=>{};
    await bind(live,root,exe,profileFor({engine:'artemis',exe}),true);
    live.emitSource(localized,'live','artemis',1);
    assert.equal(live.state.hookSource,localized,'reader must retain observed dialogue when Japanese is a placeholder');
  } finally {fs.rmSync(root,{recursive:true,force:true});}
}
replay().catch(error=>{console.error(error);process.exitCode=1;});
