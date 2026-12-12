// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {HookNative} = require('../../core/hook-native.cjs');
const {profileFor} = require('../../core/profiles/index.cjs');
const {bind} = require('../../services/script-model.cjs');

// Single-segment XP3. File names remain archive entries.
function archive(file,entries,encrypted=false) {
  const int=(n,width)=>{const b=Buffer.alloc(width);b.writeUInt32LE(n);return b;};
  const chunk=(id,...parts)=>{const bytes=Buffer.concat(parts);return Buffer.concat([Buffer.from(id),int(bytes.length,8),bytes]);};
  const data=[require('../../services/original-engines/xp3.cjs').MAGIC,Buffer.alloc(8)],index=[];
  let at=19;
  for (const [name,bytes] of entries) {
    const size=int(bytes.length,8),zero=int(0,4);
    index.push(chunk('File',chunk('info',encrypted?int(0x80000000,4):zero,size,size,int(name.length,4).subarray(0,2),Buffer.from(name,'utf16le')),
      chunk('segm',zero,int(at,8),size,size),chunk('adlr',zero)));
    data.push(bytes);
    at+=bytes.length;
  }
  data[1].writeUInt32LE(at);
  const bytes=Buffer.concat(index);
  fs.writeFileSync(file,Buffer.concat([...data,Buffer.of(0),int(bytes.length,8),bytes]));
}

function specificSource(root,game,id) {
  // An unrelated loose script must not leak into a provider's archive.
  const loose=path.join(game,'unrelated.ks');
  fs.writeFileSync(loose,'\ufeff混入しない。[p]','utf16le');
  try {
    const provider=require('../../services/original-engines/kirikiri.cjs');
    const model=provider.semanticScenes(game,root,{source:id,fields:true});
    const rows=model.flatMap(s=>s.records);
    assert.equal(rows.some(r=>r.text==='混入しない。'),false,id);
    assert.ok(rows.some(r=>r.speakerId),id);
  } finally { fs.unlinkSync(loose); }
}

function replayScn(root) {
  const {read,backend}=require('../../services/script-model.cjs');
  const {buildPsb}=require('../../validation/helpers/psb-writer.cjs');
  const {scriptFields,ScriptLineSync}=require('../../core/script-line-sync.cjs');
  const game=path.join(root,'scn'),exe=path.join(game,'app.exe');
  fs.mkdirSync(game);
  const scene=buildPsb({name:'chapter.ks',languages:['ja','zh_cn'],scenes:[
    {title:['第一章','序章'],label:'*start',lines:[[1,null,null,3],2,['er','all','true'],1],texts:[
      ['actor','夏',[['？？？','#00ffadd6;🌟[ほし]星%r空\\n%f丸文字;夢%fuser;。'],['夏','星空']],
        [{name:'actor',voice:'a.ogg'},{name:'chorus',voice:'b.ogg'}],64,{meswinchange:'MSGWIN'}],
      [null,null,[[null,'朝だ。']],null,32,{meswinchange:'another'}],
      ['unused',null,[['誰','未使用。']],null],
    ]},
    {title:['第一章','序章'],label:'*menu',lines:[],selects:[
      {text:'[と]飛ぶ',storage:'chapter.ks',target:'*air',tag:'saved:1',language:[null,{text:'飞'}]},
      {text:'#ff7700;戻#;る',storage:'chapter.ks',target:'*start',eval:'ok',exp:'SetBranchFlags("f",1)',selidx:1,tag:'saved:2'},
      {text:'待つ',target:'&f.route',tag:'saved:3'},
      {text:'#;',target:'*empty'},
    ]},
    {label:'*air',lines:[1],texts:[['actor',[['夏','声はしない。']],[{name:'actor',voice:'quiet',noplay:1}],32,{_meswinchange:'novel'}]]},
  ]});
  archive(path.join(game,'scn.xp3'),[['intro.scn',scene]]);
  const parse=()=>read(root,exe,'kirikiri');
  const model=parse();
  assert.deepEqual(model?.[0]?.records.map(r=>r.text),
    ['第一章','朝だ。','？？？','🌟星空\n夢。','飛ぶ','戻る','待つ','夏','声はしない。']);
  const [title,first,,body,,,,,quiet]=model[0].records;
  assert.equal(title.kind,'title');
  assert.equal(title.langs['zh-Hans'],'序章');
  assert.equal(first.kind,'narration');
  assert.equal(first.window.id,'another');
  assert.equal(scriptFields(first).page,'unknown');
  assert.equal(body.kind,'dialogue');
  assert.deepEqual([body.speakerId,body.speaker,scriptFields(body).hiddenName],['actor','？？？',true]);
  assert.deepEqual([body.voice,body.voiceOwner,body.langs['zh-Hans']],[undefined,undefined,'星空']);
  assert.deepEqual(body.voiceTracks,[{voice:'a.ogg',voiceOwner:'actor'},{voice:'b.ogg',voiceOwner:'chorus'}]);
  assert.deepEqual(body.colors,[{start:0,end:3,color:'#ffadd6'}]);
  assert.deepEqual(body.effects,[{type:'font',start:5,end:6,value:'丸文字'}]);
  assert.deepEqual(body.readings,[{start:2,end:3,reading:'ほし'}]);
  assert.deepEqual(scriptFields(body).controls,[{at:0,type:'clear'},{at:4,type:'break'}]);
  assert.equal(quiet.window.id,'novel');
  assert.equal(quiet.voice,undefined);
  assert.equal(quiet.speakerId,'actor');
  const [menu]=model[0].choices;
  assert.equal(menu.after,body.index);
  assert.deepEqual(menu.options.map(o=>o.target),['chapter.ks*air','chapter.ks*start',undefined]);
  assert.equal(menu.options[0].targetKind,'label');
  assert.equal(menu.options[0].langs['zh-Hans'],'飞');
  assert.deepEqual(menu.options[0].readings,[{start:0,end:1,reading:'と'}]);
  const opt=scriptFields(model[0].records.find(r=>r.text==='戻る'));
  assert.deepEqual([opt.conditional,opt.condition,opt.setExpression,opt.selection],[true,'ok','SetBranchFlags("f",1)',1]);
  assert.deepEqual(opt.colors,[{start:0,end:1,color:'#ff7700'}]);
  const sync=new ScriptLineSync(model);
  assert.equal(sync.observe('第一章').kind,'title');
  assert.equal(sync.position,-1);
  assert.equal(sync.observe('🌟星空夢。').id,body.id);
  assert.equal(sync.find('未使用。'),null);
  specificSource(root,game,'kirikiri-cx');
  assert.deepEqual(read(root,exe,'kirikiri-cx'),model);
  assert.deepEqual(parse(),model);

  // The installed reader and its cache retain the original projection.
  const old=require('../../services/original-engines/kirikiri.cjs').semanticScenes(game,root);
  assert.deepEqual(old[0].records.filter(r=>r.kind==='dialogue').map(r=>r.speaker),['？？？','誰','夏']);
  assert.equal(old[0].choices[0].options[0].target,'saved:1');
  assert.equal(backend(exe,'kirikiri-dump'),null);
  const previous=process.env.MEGULIT_SCN_CAPTURE;
  process.env.MEGULIT_SCN_CAPTURE=path.join(root,'captures');
  try {
    const d=require('../../services/original-engines/scenes.cjs').ENGINES['kirikiri-dump'].captureDir(game);
    fs.mkdirSync(d,{recursive:true});
    for (const f of ['a.scn','b.scn']) fs.writeFileSync(path.join(d,f),scene);
    fs.writeFileSync(path.join(d,'bad.scn'),Buffer.from('bad'));
    specificSource(root,game,'kirikiri-dump');
    assert.deepEqual(read(root,exe,'kirikiri-dump'),model);
    assert.deepEqual(fs.readdirSync(d).sort(),['a.scn','b.scn','bad.scn']);
  } finally {
    if (previous===undefined) delete process.env.MEGULIT_SCN_CAPTURE;
    else process.env.MEGULIT_SCN_CAPTURE=previous;
  }
}

function replayKsSources(root) {
  const {read}=require('../../services/script-model.cjs');
  const utf16=s=>Buffer.from('\ufeff'+s,'utf16le');
  const game=path.join(root,'ks'),exe=path.join(game,'game.exe');
  fs.mkdirSync(game);
  const ja='*start\r\n[macro name=voice][ctrlSpeakingPerson speaker=actor][nm t="？？？"][endmacro]\r\n[voice][font color=0x0055ff][ruby text=ほし]星[resetfont]です。[p]\r\n';
  for (const [suffix,tag] of [['chs','zh-Hans'],['cht','zh-Hant']]) {
    const zh=path.join(game,'scenario_'+suffix+'.xp3');
    archive(path.join(game,'scenario_ja.xp3'),[['ch.ks',utf16(ja)]]);
    archive(zh,[['ch.ks',utf16('*start\r\n星星。[p]\r\n')]]);
    specificSource(root,game,'kirikiri-lang');
    const model=read(root,exe,'kirikiri-lang');
    const line=model[0].records.find(r=>r.kind==='dialogue');
    assert.deepEqual([line.text,line.speaker,line.speakerId,line.langs[tag]],['星です。','？？？','actor','星星。']);
    assert.deepEqual(line.readings,[{start:0,end:1,reading:'ほし'}]);
    assert.deepEqual(line.colors,[{start:0,end:1,color:'#0055ff'}]);
    fs.unlinkSync(zh);
  }
  const source=path.join(root,'encrypted');
  fs.mkdirSync(source);
  const bytes=utf16(ja+'@fg storage=test center=512 vcenter=288 index=1000\r\n'.repeat(28));
  for (let i=0;i<bytes.length;i++) bytes[i]^=i<901?0x5a:0xc3;
  archive(path.join(source,'data.xp3'),[['scenario/demo.ks',bytes]],true);
  const previous=process.env.MEGULIT_SCN_CAPTURE;
  process.env.MEGULIT_SCN_CAPTURE=path.join(root,'empty-capture');
  try {
    specificSource(root,source,'kirikiri-ks');
    const result=read(root,path.join(source,'game.exe'),'kirikiri-ks');
    const line=result?.[0].records.find(r=>r.kind==='dialogue');
    assert.equal(line?.text,'星です。');
    assert.equal(line.speaker,'？？？');
    assert.equal(line.speakerId,'actor');
    assert.deepEqual(line.ruby,[['星','ほし']]);
    assert.equal(fs.existsSync(process.env.MEGULIT_SCN_CAPTURE),false);
    assert.deepEqual(fs.readdirSync(source),['data.xp3']);
  } finally {
    if (previous===undefined) delete process.env.MEGULIT_SCN_CAPTURE;
    else process.env.MEGULIT_SCN_CAPTURE=previous;
  }
}

async function replay() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kag-replay-'));
  try {
    const dir = path.join(root, 'game');
    fs.mkdirSync(dir);
    fs.mkdirSync(path.join(root, 'native'));
    fs.copyFileSync(process.env.TEST_ENGINE, path.join(root, 'native', path.basename(process.env.TEST_ENGINE)));
    replayScn(root);
    replayKsSources(root);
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
