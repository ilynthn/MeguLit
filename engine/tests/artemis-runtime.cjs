// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {HookNative} = require('../../core/hook-native.cjs');
const {profileFor} = require('../../core/profiles/index.cjs');
const {bind} = require('../../services/script-model.cjs');
const {pf8} = require('../../core/artemis-language.cjs')._internal;

function verifyFields(root) {
  const {read}=require('../../services/script-model.cjs');
  const {ScriptLineSync,scriptFields,isBody}=require('../../core/script-line-sync.cjs');
  const dir=path.join(root,'boxes');
  fs.mkdirSync(dir);
  function model(file,ast) {
    fs.writeFileSync(path.join(dir,'game.pfs'),pf8([{name:'script\\'+file+'.ast',data:Buffer.from(ast)}]));
    return read(root,path.join(dir,'demo.exe'),'artemis')?.[0];
  }
  const boxes=model('boxes',`ast={
    a={{"savetitle",text="not ja",text_ja="夜の海"},{"text"},text={
      ja={{name={"ao","？？？"},"海🌊",{"font",color="0xff0000",size="30"},"風",
        {"font",size="20"},{"ruby",text="あめ"},"雨",{"/ruby"},{"/font"},"音",{"/font"},
        {"rt2"},{"heroname",mode="fn"},"さん。",{"ret2"}},
        {"誰もいない。",{"rt2"}}},cn={{"海风雨声"},{"空无一人"}}}},
    b={{"text"},text={ja={{name={name="f",ja="楓"},"静かに。"}},
        vo={{"vo",ch="f",file="f01"},{"vo",ch="g",file="g01"}}}},
    c={{"select",file="place",text="select"},{"select",file="other",text="select"},
       select={ja={"ここにいる","帰る"},cn={"留下","回去"}}},
    d={{"select",file="x",text="select"},select={"続ける"}},
    e={{"select",file="y",text="select"},select={en={"unused"}}},
    f={{"text"},text={ja={name={"name",name="ignored",text="透"} ,{"寒いね。"}}}},
    label={top={block="a"}}
  }`);
  assert.deepEqual(boxes?.records.filter(isBody).map(r=>[r.text,r.speakerId,r.speaker]),[
    ['海🌊風雨音\nさん。','ao','？？？'],['誰もいない。',undefined,undefined],
    ['静かに。','f','楓'],['寒いね。',undefined,'透']]);
  assert.deepEqual([boxes.records[0].text,boxes.records[0].kind],['夜の海','title']);
  assert.equal(boxes.records[0].langs,undefined);
  const sync=new ScriptLineSync([boxes]), first=scriptFields(sync.observe('海🌊風雨音\n澪さん。'));
  assert.deepEqual([first.hiddenName,first.refs,first.controls],[true,[{start:7,end:8,ref:'heroname:fn',value:'澪'}],[{at:6,type:'break'}]]);
  assert.deepEqual(first.colors,[{start:3,end:6,color:'#ff0000'}]);
  assert.deepEqual(first.effects.map(e=>[e.start,e.end,e.value]),[[3,4,'30'],[4,5,'20'],[5,6,'30']]);
  assert.deepEqual(first.readings,[{start:4,end:5,reading:'あめ'}]);
  const [a,narrator,multi]=boxes.records.filter(isBody);
  assert.deepEqual([a.langs['zh-Hans'],narrator.langs['zh-Hans'],narrator.kind],['海风雨声','空无一人','narration']);
  assert.deepEqual(multi.voiceTracks.map(o=>[o.voice,o.voiceOwner]),[['f/f01','f'],['g/g01','g']]);
  assert.equal(scriptFields(multi).voice,'unknown');
  assert.deepEqual(boxes.choices.map(c=>c.options.map(o=>[o.text,o.target,o.targetKind])),[
    [['ここにいる','place','label'],['帰る','other','label']],[['続ける','x','label']]]);
  assert.equal(boxes.choices[0].after,multi.index);
  assert.equal(boxes.choices[0].options[1].langs['zh-Hans'],'回去');
  const old=model('old',`ast={
    {{"text"},lang="lang_00002"},
    {{"select",file="a",text="select",text_ja="開ける",mw_ja="どうする？"},{"select",name="resolve"}},
    {{"text"},lang="lang_00001"},
    {{"text"},lang="lang_00000"},
    text={
      [1]={ja={{bare_identifier}}},[2]={ja={{"次",{"ret2"},{"gaiji",text="々"}}}},
      [3]={name={name="id",ja="白"},ja={{[=[よく来たね]=]}},vo={{"vo",ch="shiro",file="s01"}}}
    }
  }`);
  assert.deepEqual(old.records.filter(isBody).map(r=>[r.text,r.kind]),[['よく来たね','dialogue'],['次\n々','narration']]);
  const line=old.records.find(isBody);
  assert.deepEqual([line.speakerId,line.speaker,line.voice,line.voiceOwner],['id','白','shiro/s01','shiro']);
  assert.deepEqual(old.choices[0].options.map(o=>[o.text,o.target]),[['開ける','a']]);
  assert.equal(old.records.find(r=>r.text==='どうする？').kind,'ui');
  const broken=model('broken',`ast={
    {{"text"},lang="lang_00000"},
    {{"text"},lang="lang_00001"},
    {{"select",file="a",text="select"},lang="lang_00002"},
    text={[1]={ja={{"以後は無関係"}}},[2]={ja={{"定義Ａ"}}},[2]={ja={{"定義Ｂ"}}},
          [3]={select={en={"untranslated"}}}}
  }`);
  assert.deepEqual(broken.records.map(r=>r.text),['以後は無関係']);
  assert.deepEqual(broken.choices,[]);
  const mixed=model('mixed',`ast={
    {{"text"},text={name={name="single"},ja={{"片方。"},{"続き。"}},en={{"unpaired"}}}},
    {{"select",file="a"},{"select",file="b"},text={select={ja={"第一",nil,"第三"}}}},
    {{"text"},text={ja={{"この名前は",{"heroname",mode="ln"},"さん",{"rt2"}}}}},
    {{"text"},text={ja={{"\\230\\152\\165",{"font",size=22},"の風",{"/font"}}}}}
  }`);
  const fields=mixed.records.filter(isBody).map(r=>scriptFields(r));
  assert.deepEqual(fields.slice(0,2).map(r=>[r.text,r.kind,r.speaker]),[
    ['片方。','unknown','unknown'],['続き。','unknown','unknown']]);
  assert.equal(mixed.records[0].langs,undefined);
  assert.deepEqual(mixed.choices[0].options.map(o=>[o.text,o.target]),[['第一',undefined],['第三',undefined]]);
  assert.equal(mixed.choices[0].partial,true);
  assert.deepEqual([fields[2].refs[0].ref,fields[2].controls],['heroname:ln','unknown']);
  assert.deepEqual([fields[3].text,fields[3].effects[0].value],['春の風','22']);
}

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
    verifyFields(root);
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
