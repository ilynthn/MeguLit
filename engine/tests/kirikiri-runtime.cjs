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
    // A CPK can contain independent KAG and Ren'Py projects. Feed the
    // existing readers the archive members without making paths out of them.
    const pack=path.join(root,'pack');
    fs.mkdirSync(pack);
    const {cpk}=require('../../validation/helpers/scenario-containers.cjs');
    const member=(name,s)=>fs.writeFileSync(path.join(pack,name+'.cpk'),cpk(name,Buffer.from(s)));
    member('macro.ks','[macro name=voice][hisout txt="- ？？？ -"][endmacro]');
    member('story.ks','[voice][ruby text=そら]空だ。[p]\n[button target=*海へ][button target=*山へ][s]');
    member('other.rpy','define a = Character("秋")\nlabel start:\n    voice "a1.ogg"\n    a "月が出た。"');
    // A script below a nested translation root isn't a primary scene.
    fs.writeFileSync(path.join(pack,'locale.cpk'),cpk('tl/english/other.rpy',Buffer.from('label start:\n    "訳文だけの枝。"')));
    member('menu.ks','[voice]設定画面です。[p]');
    const container=require('../../services/original-engines/scenes.cjs').ENGINES.cpk;
    const loaded=container.semanticScenes?require('../../services/script-model.cjs').read(root,path.join(pack,'Game.exe'),'cpk'):[];
    const ks=loaded?.find(s=>s.name.endsWith('story.ks')),first=ks?.records.find(r=>r.kind==='dialogue');
    assert.equal(first?.speaker,'？？？');
    assert.equal(first.text,'空だ。');
    assert.deepEqual(first.readings,[{start:0,end:1,reading:'そら'}]);
    assert.deepEqual(ks.choices[0].options.map(o=>[o.text,o.target,o.targetKind]),[['海へ','*海へ','label'],['山へ','*山へ','label']]);
    const foreign=loaded.find(s=>s.name.endsWith('other.rpy')).records.find(r=>r.kind==='dialogue');
    assert.deepEqual([foreign.speaker,foreign.text,foreign.voice],['秋','月が出た。','a1.ogg']);
    assert.equal(loaded.length,2);
    assert.deepEqual(fs.readdirSync(pack).sort(),['locale.cpk','macro.ks.cpk','menu.ks.cpk','other.rpy.cpk','story.ks.cpk']);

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
      '[s]',
      '@macro name=playvoice',
      '@ctrlSpeakingPerson speaker=actor4',
      '@hisout txt="- ？？？ -"',
      '@endmacro',
      '@cm',
      '@current layer=message2',
      '@position left=20 top=40 width=400 height=120',
      '@position left=25',
      '@deffont size=18',
      '@font size=28 shadow=true edge=true',
      '@style align=center',
      '[playvoice storage=not-a-clip]別の人の声だ。[l]',
      '@current layer=message2 page=back',
      '@position left=90 height=240 vertical=true',
      '@font size=32',
      '@style align=bottom',
      '裏の層だ。[l]',
      '@current layer=message2',
      'もう一度表へ。[l]',
      '@er',
      '消去した後。[l]',
      '@ct',
      '最初の層。[l]'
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
    // A game can use command lines for the definition and bracket calls
    // for its use. Keep the authored name hidden and the two buffers apart.
    const fields = row => require('../../core/script-line-sync.cjs').scriptFields(row);
    const masked = fields(sync.observe('別の人の声だ。'));
    assert.equal(masked.speaker, '？？？');
    assert.equal(masked.hiddenName, true);
    assert.equal(masked.speakerId, 'actor4');
    assert.equal(masked.voice, 'unknown');
    assert.equal(masked.align, 'center');
    assert.equal(masked.size, 28);
    assert.deepEqual(masked.window,{id:'message2',x:25,y:40,w:400,h:120});
    assert.deepEqual(masked.effects.map(e=>e.type),['size','shadow','outline']);
    const back = fields(sync.observe('裏の層だ。'));
    assert.equal(back.align, 'bottom');
    assert.equal(back.size, 32);
    assert.deepEqual(back.window,{id:'message2',page:'back',vertical:true,x:90,h:240});
    const front = fields(sync.observe('もう一度表へ。'));
    assert.equal(front.align, 'center');
    assert.equal(front.size, 28);
    assert.equal(front.window.y, 40);
    const cleared = fields(sync.observe('消去した後。'));
    assert.equal(cleared.speakerId, 'unknown');
    assert.equal(cleared.align, 'unknown');
    assert.equal(cleared.size, 18);
    assert.deepEqual(cleared.window, front.window);
    assert.equal(fields(sync.observe('最初の層。')).window.id, 'message0');
  } finally {
    fs.rmSync(root, {recursive:true, force:true});
  }
}
replay().catch(error=>{console.error(error); process.exitCode=1;});
