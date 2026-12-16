// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {writeTree,node,tuple,rpyc,Obj} = require('../../validation/helpers/engine-fixtures.cjs');
const inkya = require('../../The Seed/renpy/inkya-lovecome/game.json');
const flowers = require('../../The Seed/renpy/flowers-blooming-at-the-end-of-summer/game.json');

// Compare the opt-in offline reader with the established live model, using
// the same inputs. Neither source expressions nor AST code are evaluated.
async function verifyFields(game,hook,refresh) {
  const {read}=require('../../services/script-model.cjs');
  const {scriptFields,ScriptLineSync}=require('../../core/script-line-sync.cjs');
  const dir=path.join(game,'game');
  const source=String.raw`define a = Character("？？？", color="#123", voice_tag="shared", what_color="#f8a", what_size=28)
define b = Character("夏", kind=a, who_color="#ABC", what_color="#146")
define c = Character("花", who_color="#def")
define d = Character("雪", what_color="#abc")
define n = Character(None, kind=nvl)
define p = Character("[hero]", color="#fb7")
define alias = DynamicCharacter("hero")
define talk = Character(None, kind=bubble, image="girl")
define panel = Character("春",
    # authored geometry
    window_xpos=30, window_ypos=41, window_xsize=490, window_ysize=98,
    window_xanchor=0, window_yanchor=0.0, what_textalign=0.5)
define relative = Character("秋", window_xpos=0.5, window_ypos=100)
define custom = Character("風", screen="aside")
define frame = Character("{color=#471}青{/color}", color="#dde", what_prefix="「", what_suffix="」")
define plain = Character(None, what_style="say_thought")
define maybe = Character(get_actor(), what_color=palette(), voice_tag=current_tag)
label start:
    voice "masked.ogg"
    a "秘密ですよ。"
    voice "second.wav"
    b "ここは別の人。"
    c "名前だけ着色。"
    d "本文だけ着色。"
    play voice "direct.ogg"
    a "チャンネルで再生。"
    voice "stale.ogg"
    voice get_file()
    a "動的な声。"
    a "個別に上書き。" (who_color="#765", what_color="#d00", what_size=19)
    a "🌙{rb}{color=#abc}星{/color}{/rb}{rt}{color=#abc}{i}ほし{/i}{/color}{/rt}{b}です{/b}{p=.5}次{w=1}{nw=0.25}{done}隠す"
    "🌙空{art}そら{/art}と【海｜うみ】だ。"
    "括弧\[literal]と\{b}の表示。"
    p "🌙[hero]さん、また[hero]さん。"
    alias "もう一度。"
    alias "式[hero.lower()]は未解決。"
    nvl clear
    n "最初の段落。"
    n "二つ目の段落。"
    centered "まんなかです。"
    vcentered "縦書きです。"
    talk "名前のない吹き出し。"
    panel "位置が明示された窓。"
    relative "基準点が未確定。"
    custom "独自の欄。"
    frame "🌙【空｜そら】です。"
    plain "既定の地の文と同じ書式。"
    voice "custom.ogg"
    c "一時的な別名。" id custom_line (name="？？？", voice_tag="masked", _call_done=False)
    c "次は元の名前。"
    voice "maybe.ogg"
    maybe "動的な定義。"
    voice "before.ogg"
    $ variable = "ignored"
    a "処理をまたいだ声は付かない。"
# A column-zero comment does not close the surrounding label.
    "前半の
        続き。"
    c "まだ{w}です。"
    if ready:
        extend "待って！"
    menu:
        "どの道にしますか。"
        set visited
        "通れない道" if False:
            pass
        "{color=#abc}{b}【道｜みち】{/b}{/color}へ" if ready:
            jump road
        "動的に移動":
            jump expression where
        "選べない" if False:
            jump nowhere
    '''
    最初です。

    c "これは命令ではない。"
    '''
    rpy monologue single
    n """
    一行目。
    {clear}
    二行目。
    """
`;
  const voice=line=>node('UserStatement',{line});
  const say=(who,what,extra={})=>node('Say',{who,what,...extra});
  const jump=(target,expression=false)=>node('Jump',{target,expression});
  writeTree(dir,{
    'story.rpy':source,
    'original.rpy':'label start:\n    voice "en.ogg"\n    a "Hello" id greeting\n    voice "us.ogg"\n    b "Goodbye" id farewell',
    'tl/japanese/original.rpy':`translate japanese greeting:
    voice "jp.ogg"
    b "こんにちは。" (what_color="#069")
translate japanese farewell:
    a "また明日。"
`,
    'paired.rpy':'label start:\n    a "Prompt"\n    c "Other"\n    a "Ambiguous" id duplicate',
    'tl/japanese/paired.rpy':`translate japanese first:
    # a "Prompt"
    voice "paired.ogg"
    b "元と名前が違います。"
translate japanese second:
    # c "Other"
    c "別の文章です。"
translate japanese duplicate:
    voice "version-1.ogg"
    c "重複しています。"
translate japanese duplicate:
    voice "version-2.ogg"
    a "重複しています。"
`,
    'compiled.rpyc':rpyc([
      node('Define',{varname:'z',code:node('PyCode',tuple(1,'Character("空", color="#DEF", voice_tag="shared")'))}),
      node('Label',{block:[
        voice('voice "compiled.ogg"'),say('z','🌙音です。',{arguments:new Obj('renpy.parameter','ArgumentInfo',{arguments:[tuple('what_size','21'),tuple('what_color',"'#470'")]})}),
        node('Translate',{language:'english',identifier:'other',block:[voice('voice "not-the-original.ogg"'),say('z','Other')]}),
        say('"？？？"','誰かな。'),
        node('Menu',{items:[
          tuple('最初は非表示',Buffer.from('False'),[jump('unreachable')]),
          tuple('文字列が真',Buffer.from('True'),[jump('start')]),
          tuple('動的な条件','enabled',[jump('destination',true)]),
          tuple('先に操作',true,[node('Python',{}),jump('not_immediate')])
        ]}),
        node('Menu',{set:'seen',items:[tuple('既読の分岐',true,[jump('other')])]})
      ]})
    ]),
    'dub.rpyc':rpyc([node('Translate',{identifier:'line',language:null,block:[voice('voice "default.ogg"'),say('a','Default')]}),
      node('TranslateSay',{identifier:'next',language:null,who:'a',what:'Next'})]),
    'tl/japanese/dub.rpyc':rpyc([node('Translate',{identifier:'line',language:'japanese',block:[voice('voice "dub.ogg"'),say('z','吹き替えです。')]}),
      node('TranslateSay',{identifier:'next',language:'japanese',who:'c',what:'もう一つ。'})]),
  });
  const model=read(path.dirname(game),path.join(game,'game.exe'),'renpy');
  const records=model.flatMap(s=>s.records);
  const get=text=>records.find(row=>row.text===text);
  const a=get('秘密ですよ。');
  assert.deepEqual([a.speaker,a.speakerId,a.speakerColor,a.color,a.size,a.voice,a.voiceOwner],
    ['？？？','a','#112233','#ff88aa',28,'masked.ogg','shared']);
  assert.equal(scriptFields(a).hiddenName,true);
  assert.equal(records.find(r=>r.id===a.id+'/speaker').color,'#112233');
  const b=get('ここは別の人。');
  assert.deepEqual([b.speaker,b.speakerId,b.speakerColor,b.color,b.voice,b.voiceOwner],['夏','b','#aabbcc','#114466','second.wav','shared']);
  for(const [text,who,what] of [['名前だけ着色。','#ddeeff',undefined],['本文だけ着色。',undefined,'#aabbcc'],
    ['個別に上書き。','#776655','#dd0000']]) assert.deepEqual([get(text).speakerColor,get(text).color],[who,what]);
  assert.equal(get('個別に上書き。').size,19);
  assert.deepEqual([get('チャンネルで再生。').voice,get('チャンネルで再生。').voiceOwner],['direct.ogg',undefined]);
  assert.equal(get('動的な声。').voice,undefined);
  const marked=get('🌙星です\n次');
  assert.deepEqual(marked.colors,[{start:2,end:3,color:'#aabbcc'}]);
  assert.deepEqual(marked.effects,[{start:3,end:5,type:'bold',value:'true'}]);
  assert.deepEqual(marked.readings,[{start:2,end:3,reading:'ほし'}]);
  assert.deepEqual(marked.controls,[{at:5,type:'wait',value:'500ms'},{at:7,type:'wait',value:'1000ms'},{at:7,type:'noWait',value:'250ms'}]);
  assert.equal(marked.backlog,false);
  assert.deepEqual(get('🌙空と海だ。').ruby,[['空','そら'],['海','うみ']]);
  assert.ok(get('括弧[literal]と{b}の表示。'));
  const sync=new ScriptLineSync(model),resolved=scriptFields(sync.observe('🌙葵さん、また葵さん。'));
  assert.deepEqual([resolved.speaker,resolved.speakerRef,resolved.refs[0].start],['葵','hero',2]);
  assert.equal(sync.observe('🌙葵さん、また夏さん。'),undefined);
  assert.equal(scriptFields(get('もう一度。')).speaker,'unknown');
  assert.equal(get('式は未解決。'),undefined);
  for (const text of ['最初の段落。','二行目。']) {
    const n=get(text);
    assert.deepEqual([n.kind,n.window.type,n.page,n.controls],[ 'narration','nvl',true,[{at:0,type:'clear'}]]);
  }
  assert.equal(get('二つ目の段落。').page,undefined);
  assert.equal(get('まんなかです。').align,'center');
  assert.deepEqual(get('縦書きです。').window,{type:'center',vertical:true});
  assert.deepEqual([get('名前のない吹き出し。').kind,get('名前のない吹き出し。').window.type],['dialogue','bubble']);
  assert.deepEqual(get('位置が明示された窓。').window,{type:'adv',x:30,y:41,w:490,h:98});
  assert.equal(get('位置が明示された窓。').align,'center');
  assert.deepEqual(get('基準点が未確定。').window,{type:'adv'});
  assert.deepEqual(get('独自の欄。').window,{type:'custom',id:'aside'});
  const framed=get('「🌙空です。」');
  assert.deepEqual([framed.speaker,framed.speakerColor,framed.readings],[ '青','#447711',[{start:3,end:4,reading:'そら'}]]);
  assert.equal(get('既定の地の文と同じ書式。').kind,'narration');
  const renamed=get('一時的な別名。');
  assert.deepEqual([renamed.speaker,renamed.voiceOwner,renamed.backlog],['？？？','masked',false]);
  assert.deepEqual([get('次は元の名前。').speaker,scriptFields(get('次は元の名前。')).backlog],['花','unknown']);
  const dynamic=get('動的な定義。');
  assert.deepEqual([dynamic.speaker,dynamic.voice,dynamic.voiceOwner,dynamic.color],[undefined,'maybe.ogg',undefined,undefined]);
  assert.equal(get('処理をまたいだ声は付かない。').voice,undefined);
  const paired=get('元と名前が違います。');
  assert.deepEqual([paired.speaker,paired.voice,paired.voiceOwner],['夏','paired.ogg','shared']);
  const conflict=get('重複しています。');
  assert.deepEqual([conflict.speaker,conflict.speakerId,conflict.voice],[undefined,undefined,undefined]);
  assert.ok(get('前半の 続き。'));
  assert.equal(get('c "これは命令ではない。"').kind,'narration');
  const extended=get('まだです。待って！');
  assert.deepEqual([extended.speaker,extended.controls],['花',[{at:5,type:'fast'}]]);
  const route=get('道へ');
  assert.deepEqual([route.conditional,route.targetKind,route.target,route.ruby],[true,'label','road',[['道','みち']]]);
  assert.equal(route.condition,'ready');
  assert.deepEqual([route.selection,route.setExpression],[2,'visited']);
  assert.deepEqual([get('動的に移動').selection,get('動的に移動').conditional],[3,true]);
  assert.deepEqual(route.colors,[{start:0,end:1,color:'#aabbcc'}]);
  assert.deepEqual(route.effects,[{start:0,end:1,type:'bold',value:'true'}]);
  assert.equal(get('動的に移動').target,undefined);
  assert.equal(get('選べない'),undefined);
  assert.deepEqual([get('こんにちは。').voice,get('こんにちは。').speaker,get('こんにちは。').color],['jp.ogg','夏','#006699']);
  assert.equal(get('また明日。').voice,undefined);
  const compiled=get('🌙音です。');
  assert.deepEqual([compiled.voice,compiled.voiceOwner,compiled.speakerColor,compiled.color,compiled.size],
    ['compiled.ogg','shared','#ddeeff','#447700',21]);
  assert.deepEqual([get('誰かな。').speaker,get('誰かな。').voice],['？？？',undefined]);
  assert.deepEqual([get('文字列が真').conditional,get('文字列が真').target],[undefined,'start']);
  assert.deepEqual([get('動的な条件').conditional,get('動的な条件').target],[true,undefined]);
  assert.equal(get('動的な条件').condition,'enabled');
  assert.equal(get('文字列が真').selection,1);
  const seen=get('既読の分岐');
  assert.deepEqual([seen.selection,seen.target,seen.conditional,seen.setExpression],[0,'other',true,'seen']);
  assert.equal(get('先に操作').target,undefined);
  assert.deepEqual([get('吹き替えです。').speaker,get('吹き替えです。').voice],['空','dub.ogg']);
  assert.deepEqual([get('もう一つ。').speaker,get('もう一つ。').voice],['花',undefined]);
  await refresh();
  const live=hook.scriptSync.observe('秘密ですよ。');
  assert.deepEqual([live.speaker,live.voice,live.speakerColor,live.voiceOwner,live.size],['？？？','masked.ogg',undefined,undefined,undefined]);
  assert.equal(hook.scriptSync.observe('🌙葵さん、また葵さん。'),undefined);
  assert.deepEqual(read(path.dirname(game),path.join(game,'game.exe'),'renpy'),model);
  fs.renameSync(dir,path.join(game,'offline-probe'));
}

// Short English fragments need project-wide evidence in a mixed script.
const englishBackground='label background:\n'+Array.from({length:20},(_,i)=>
  '    "We have to leave before the guards come back. '+i+'"').join('\n');

function verifyLanguages(game) {
  const reader=require('../../services/original-engines/renpy.cjs');
  const root=path.dirname(game), exe=path.join(game,'game.exe'), scripts=path.join(game,'game');
  const say=(language,identifier,what)=>node('TranslateSay',{language,identifier,what});
  writeTree(scripts,{
    'background.rpy':englishBackground,
    'pairs.rpy':`label pairs:
    a "Where are you going right now?" id changed
    a "I can see the river from here."
    a "That was a different question."
    a "Several statements belong together." id divided
    b "Where are you going right now?" id another`,
    'tl/jp/pairs.rpy':`translate jp earlier:
    # a "Where are you going right now?"
    a "どこへ行くの？"`,
    'tl/french/pairs.rpy':`translate french first_river:
    # a "I can see the river from here."
    a "Je vois la rivière."
translate french second_river:
    # a "I can see the river from here."
    a "Je vois la rivière."
translate french first_question:
    # a "That was a different question."
    a "Encore ?"
translate french second_question:
    # a "That was a different question."
    a "Autre chose ?"
translate french divided:
    # a "Several statements belong together."
    a "Un début."
    a "Une suite."`,
    'aliases.rpy':'label aliases:\n    "..." id names\n    menu:\n        "…":\n            jump town',
    'tl/extra/aliases.rpy':`translate tw names:
    "繁體"
translate cn names:
    "简体"
translate my names:
    "마을로 돌아가자."
translate fan names:
    "..."
translate vn strings:
    old "…"
    new "Được"
translate custom strings:
    old "…"
    new "こんにちは！"`,
    'partial.rpy':`label greeting:
    "Where are you going right now?"
    a "Hello world!" id greeting_ja
    extend "Where are you now?" id suffix_en
    a "Welcome back!" id greeting_en
    extend "We must leave now." id suffix_ja
    a "Stay here." id same_track
    extend "Please wait." id same_suffix`,
    'tl/japanese/partial.rpy':`translate japanese greeting_ja:
    a "こんにちは！"
translate japanese suffix_ja:
    extend "今すぐ出発しよう。"`,
    'story.rpy':String.raw`define a = Character("こんにちは")
label start:
    "Where are you going right now?"
    a "Where are you now?" id first
    a "Where are you now?" id second
    menu:
        "What will we do?"
        "Go back":
            jump home
        "Open the door":
            jump inside
        "Stay here":
            jump wait
`,
    'tl/japanese/story.rpy':`translate japanese second:
    a "今どこにいるの？" nointeract
translate japanese first:
    a "どこにいますか？"
translate japanese strings:
    old "What will we do?"
    new ""
    old "Stay here"
    new ""
    old "Go back"
    new "戻る"
    old "Open the door"
    new "扉を開く"`,
    'tl/misleading/story.rpy':`translate french first:
    a "Où êtes-vous ?"
translate french second:
    a "Tu es où ?"
translate french strings:
    old "What will we do?"
    new "Que faire ?"
    old "Go back"
    new "Retour"
translate spanish strings:
    old "Preferences"
    new "Preferencias"
translate german wrong:
    # a "Where are you now?"
    a "Wo bist du?"
translate pt_BR first:
    a "Onde você está?"`,
    'voice-ja.rpy':'label start:\n    voice "japanese.ogg"\n    "지금 어디에 있어요?"',
    'unknown.rpy':'label start:\n    "..."',
    'menu.rpy':'label ask:\n    menu:\n        "We can go back to the village together.":\n            jump town',
    'tl/french/menu.rpy':'translate french strings:\n    old "We can go back to the village together."\n    new "Entrer dans le village"',
    'tl/conflict/menu.rpy':'translate german strings:\n    old "We can go back to the village together."\n    new "Erste"\n    old "We can go back to the village together."\n    new "Zweite"',
    'original.rpyc':rpyc([say(null,'intro','We can go back to the village together.'),say(null,'return','Go back.')]),
    'tl/korean/original.rpyc':rpyc([say('korean','return','돌아가자.'),say('korean','intro','여기 있어요.')]),
  });
  const expected={scriptLanguages:['en','fr','ja','ko','pt-BR','vi','zh-Hans','zh-Hant'],current:''};
  assert.deepEqual(reader.inventory({root,exe}),expected);
  for(const fields of [false,true]){
    const model=reader.semanticScenes(game,root,{fields});
    const aliases=model.find(s=>s.name==='aliases.rpy');
    assert.deepEqual(aliases.records.find(r=>r.kind==='narration').langs,{'zh-Hant':'繁體','zh-Hans':'简体',ko:'마을로 돌아가자.'});
    assert.deepEqual(aliases.choices[0].options[0].langs,{vi:'Được',ja:'こんにちは！'});
    const pairs=model.find(s=>s.name==='pairs.rpy').records.filter(r=>r.kind==='dialogue');
    assert.deepEqual(pairs.map(r=>[r.text,r.langs?.fr]),[
      ['どこへ行くの？',undefined],['I can see the river from here.','Je vois la rivière.'],
      ['That was a different question.',undefined],['Several statements belong together.',undefined],
      ['Where are you going right now?',undefined],
    ]);
    {
      const partial=model.find(s=>s.name==='partial.rpy').records.filter(r=>r.kind==='dialogue');
      assert.deepEqual(partial.map(r=>[r.text,r.lang,r.langs]),[
        ['こんにちは！','ja',{en:'Hello world!'}],
        ['Hello world!Where are you now?','en',undefined],
        ['Welcome back!','en',undefined],
        ['Welcome back!We must leave now.','en',undefined],
        ['Stay here.','en',undefined],
        ['Stay here.Please wait.','en',undefined],
      ]);
    }
    const only=model.find(s=>s.name==='menu.rpy');
    assert.deepEqual(only?.records.map(r=>[r.lang,r.text,r.langs,r.target]),[
      ['en','We can go back to the village together.',{fr:'Entrer dans le village'},'town']]);
    const story=model.find(s=>s.name==='story.rpy');
    const lines=story.records.filter(r=>r.kind==='dialogue');
    assert.deepEqual(lines.map(r=>[r.lang,r.langs?.en,r.langs?.fr]),[
      ['ja','Where are you now?','Où êtes-vous ?'],['ja','Where are you now?','Tu es où ?']]);
    assert.equal(lines[0].langs['pt-BR'],'Onde você está?');
    assert.ok(!lines.some(r=>r.langs.de || r.langs.ja));
    const caption=story.records.find(r=>r.text==='What will we do?');
    assert.deepEqual([caption.lang,caption.langs.fr,caption.langs.ja],['en','Que faire ?',undefined]);
    const choices=story.records.filter(r=>r.kind==='choice');
    for(const group of [choices,story.choices[0].options]) {
      assert.deepEqual(group.map(r=>[r.lang,r.langs?.en,r.langs?.fr]),[
        ['ja','Go back','Retour'],['ja','Open the door',undefined],['en',undefined,undefined]]);
      assert.deepEqual([group[2].text,group[2].target,group[2].langs?.ja],['Stay here','wait',undefined]);
    }
    const body=name=>model.find(s=>s.name===name)?.records.filter(r=>r.kind==='narration');
    assert.equal(body('voice-ja.rpy')[0].lang,'ko');
    assert.deepEqual(body('unknown.rpy').map(r=>[r.text,r.lang]),[['...','']]);
    assert.deepEqual(body('original.rpy').map(r=>[r.lang,r.langs.ko]),[['en','여기 있어요.'],['en','돌아가자.']]);
  }
  assert.deepEqual(reader.inventory({root,exe}),expected);
  fs.renameSync(scripts,path.join(game,'languages-probe'));
}

function verifyContinuations(game) {
  const reader=require('../../services/original-engines/renpy.cjs');
  const scripts=path.join(game,'game'),root=path.dirname(game);
  writeTree(scripts,{
    'background.rpy':englishBackground,
    'start.rpy':String.raw`define a = Character("夏")
label start:
    voice "begin.ogg"
    a "私たちは" id begin
    show sky
    extend "歩こう。" id more
    "一段落。{p=.2}次の段落。"
    menu:
        "帰る":
            pass
    extend "メニュー後の断片。"
    a "別の一言。"
    $ step()
    extend "処理後の断片。"
    a "ここで終わる。"
    jump finish
    extend "移動後の断片。"`,
    'tl/english/start.rpy':`translate english begin:
    a "Let us"
translate english more:
    extend " walk."`,
    'tl/french/start.rpy':`translate french more:
    extend " ensemble."`,
    'tl/spanish/start.rpy':`translate spanish begin:
    a "Ahora"
translate spanish more:
    a "Vamos a caminar."`,
    'original.rpy':'label ask:\n    a "Where are you" id ask\n    extend " now?" id end_ask',
    'tl/japanese/original.rpy':'translate japanese ask:\n    a "どこに"\ntranslate japanese end_ask:\n    extend "いるの？"',
    'partial.rpy':`label partial:
    a "Can you hear" id hear
    extend " me?" id hear_more
    a "Look at the" id look
    extend " sky!" id look_more`,
    'tl/japanese/partial.rpy':`translate japanese hear:
    a "聞こえますか"
translate japanese look_more:
    extend "空を！"`,
    'more.rpyc':rpyc([node('Say',{who:'a',what:'海まで'}),node('Say',{who:'extend',what:'進もう。'}),
      node('Python',{}),node('Say',{who:'extend',what:'実行後の断片。'})]),
  });
  for(const fields of [false,true]){
    const model=reader.semanticScenes(game,root,{fields});
    const rows=name=>model.find(s=>s.name===name).records.filter(r=>r.kind==='dialogue'||r.kind==='narration');
    const lines=rows('start.rpy');
    assert.deepEqual(lines.map(r=>r.text),['私たちは','私たちは歩こう。','一段落。\n次の段落。','別の一言。','ここで終わる。']);
    assert.deepEqual([lines[0].voice,lines[1].voice,lines[1].speaker],['begin.ogg',undefined,'夏']);
    assert.deepEqual(lines[1].langs,{en:'Let us walk.',es:'Vamos a caminar.'});
    const end=rows('original.rpy')[1];
    assert.deepEqual([end.text,end.langs.en,end.aliases],['どこにいるの？','Where are you now?',['Where are you now?']]);
    assert.deepEqual(rows('more.rpy').map(r=>r.text),['海まで','海まで進もう。']);
    assert.deepEqual(rows('partial.rpy').map(r=>r.text),['聞こえますか','Can you hear me?','Look at the','Look at the sky!']);
  }
  fs.renameSync(scripts,path.join(game,'continuation-probe'));
  writeTree(scripts,{'shadow.rpy':'define extend = Character("夏")\nlabel start:\n    "まだ。"\n    extend "一人だ。"'});
  for(const fields of [false,true]){
    const [scene]=reader.semanticScenes(game,root,{fields});
    const body=scene.records.filter(r=>r.kind==='dialogue'||r.kind==='narration');
    assert.deepEqual(body.map(r=>r.text),['まだ。','一人だ。']);
    assert.equal(body[1].speaker,'夏');
  }
  fs.renameSync(scripts,path.join(game,'shadow-probe'));
}

async function verifyStatements(game,hook,refresh) {
  const root=path.dirname(game), scripts=path.join(game,'game');
  const reader=require('../../services/original-engines/renpy.cjs');
  const source=String.raw`define a = Character("夏")
label start:
    voice "intro.ogg"
    a "最初の文章は
        ここまで。\n改行の後も。#1" id intro
    a "次の一言。" # this comment is outside the quotation
    menu:
        "森を
         通る":
            jump forest
        "帰る":
            jump home
    """
    一つ目の段落。

    二つ目の段落。
    """
    "最後の一言。"
`;
  writeTree(scripts,{
    'story.rpy':source.replaceAll('\n','\r\n'),
    'tl/english/story.rpy':`translate english intro:
    a "The first
        sentence."
translate english strings:
    old "森を 通る"
    new "Through the
        forest"`,
  });
  const first='最初の文章は ここまで。\n改行の後も。#1';
  for(const fields of [false,true]){
    const [story]=reader.semanticScenes(game,root,{fields});
    const body=story.records.filter(r=>r.kind==='dialogue'||r.kind==='narration');
    assert.deepEqual(body.map(r=>r.text),[first,'次の一言。','一つ目の段落。','二つ目の段落。','最後の一言。']);
    assert.deepEqual(body.map(r=>r.voice),['intro.ogg',undefined,undefined,undefined,undefined]);
    assert.deepEqual([body[0].speaker,body[0].lang,body[0].langs.en],['夏','ja','The first sentence.']);
    assert.match(body[0].id,/story\.rpy#4:/);
    assert.match(body[1].id,/story\.rpy#6:/);
    assert.deepEqual(story.choices[0].options.map(o=>[o.text,o.target,o.langs?.en]),[
      ['森を 通る','forest','Through the forest'],['帰る','home',undefined]]);
  }
  await refresh();
  const live=hook.scriptSync.observe(first);
  assert.deepEqual([live.kind,live.speaker,live.voice,live.langs.en],['dialogue','夏','intro.ogg','The first sentence.']);
  assert.equal(hook.scriptSync.observe('次の一言。').voice,undefined);
  assert.deepEqual(hook.scriptSync.choiceGroup(['森を 通る','帰る']).options.map(o=>o.text),['森を 通る','帰る']);
  fs.renameSync(scripts,path.join(game,'statement-probe'));
}

function verifyJapaneseTrack(hook) {
  assert.equal(hook.scriptSync.observe('脚を引き摺る音と資料を片付ける音で、始めて講義が終ったことに気付いた。').kind,'narration');
  const greeting = 'こんにちは、授業は？';
  hook.emitSource(greeting,'live','RenPy',1);
  assert.equal(hook.state.hookScriptFields?.speaker,'シルビー');
  assert.equal(hook.state.hookScriptFields.read,'unknown');
  assert.deepEqual([hook.state.hookSource,hook.state.hookSpeaker,hook.state.hookSourceKind],[greeting,'シルビー','dialogue']);
  assert.equal(hook.scriptSync.observe('シルビー').kind,'speaker-name');
  const group = hook.scriptSync.choiceGroup(['今すぐ彼女に聞いてみよう']);
  assert.deepEqual(group.options.map(o=>[o.text,o.target]),[['今すぐ彼女に聞いてみよう','rightaway'],['あとで彼女に聞いてみよう','later']]);
}

require('./semantic-replay.cjs')('renpy',async({game,hook,refresh})=>{
  verifyContinuations(game);
  await verifyStatements(game,hook,refresh);
  verifyLanguages(game);
  await verifyFields(game,hook,refresh);
  const scripts = path.join(game,'game');
  // GUI, screens, character definitions and localized messages from Ren'Py's
  // playable Tutorial (aa8c93c), reduced to a first NVL entry and an ADV entry.
  writeTree(scripts,require('./renpy-window-excerpt.json'));
  await refresh();
  const shown=['NVLスタイルゲームは、テキストが画面下部に位置するのではなく、このように画面全体を覆うゲームです。',
    'NVLモードからADVモードに移行するときは、トランジション効果を指定できます。'];
  const events=shown.map((text,i)=>({hookActive:true,hookSequence:i+1,hookSourceOrigin:'live',hookSource:text,
    hookSourceLayout:hook.scriptSync.observe(text).layout}));
  assert.deepEqual(events.map(({hookSourceLayout:v})=>v&&[v.x,v.y,v.w,v.h]),[[450,18,590,107],[268,585,744,135]]);
  if(require('../../services/cardinal/cdp.cjs').findBrowser()){
    const boxes=await require('../../validation/helpers/script-layout-reader.cjs')(events);
    assert.deepEqual(boxes.map(b=>[b.x,b.y,b.w]),[[450,18,590],[268,585,744]]);
  }
  fs.renameSync(scripts,path.join(game,'tutorial-probe'));
  for(const [file,{rows}] of Object.entries(require('./renpy-excerpts.json'))) {
    const lines=[];
    for(const [n,text] of rows) lines[n-1]=text;
    writeTree(scripts,{[file]:lines.join('\n')});
  }
  await refresh(inkya);
  verifyJapaneseTrack(hook);
  const model = hook.scriptSync;
  const spoken = model.observe('ここは…どこ……あなたがゲームに没入するために必要な情報は…どこ…ここ…？');
  assert.deepEqual([spoken.kind,spoken.voice],['narration','v/c_7.mp3']);
  assert.match(spoken.id,/chapter_main\.rpy#129:/);
  assert.equal(model.observe('……僕は番井(つがい)と言います。哲学科の3年です').speaker,'つがい');
  const marked = model.observe('ていうか、スリーブ恋チョ魔のまな板ワカメとかｗｗｗ不良在庫でしょｗｗそれカードコロシアムの不幸袋にでも入ってたんですか（笑）');
  assert.deepEqual(marked.readings.map(r=>[marked.text.slice(r.start,r.end),r.reading]),[['恋チョ魔','こいちょま'],['不幸袋','ふこうぶくろ']]);
  assert.equal(model.observe('Start by playing some music.').kind,'comment');
  assert.deepEqual(model.choiceGroup(['全部あり']).options.map(o=>o.text),['全部あり','主人公以外あり','全部なし','細かく設定する！']);
  assert.equal(model.choiceGroup(['私','ワイ']).options.length,5);
  const custom='はあ……ここは、私が行くしかない。恐る恐る焼却炉の方へ向かうと、';
  hook.deliverSource(custom,'live','RenPy',2,{type:'hookSource',sourceName:'RenPy'});
  assert.deepEqual([hook.state.hookSource,hook.state.hookSourceKind],[custom,'unknown']);

  fs.renameSync(scripts,path.join(game,'source-backup'));
  // Selected SDK 8.3.7 AST nodes, reserialized in RPC2 slot 1 for a small CI fixture.
  for(const [file,{excerpt}] of Object.entries(require('./renpy-compiled-excerpts.json'))) {
    writeTree(scripts,{[file]:Buffer.from(excerpt,'base64')});
  }
  await refresh(flowers);
  verifyJapaneseTrack(hook);
  fs.renameSync(scripts,path.join(game,'compiled-backup'));
  for(const seed of [flowers,inkya]) {
    await refresh(seed);
    assert.equal(hook.scriptSync,null);
    hook.emitSource(custom,'live','RenPy',3);
    assert.equal(hook.state.hookSource,custom);
  }

  // The SDK's default source can pair with a Japanese translation in a renamed file.
  const excerpts=require('./renpy-excerpts.json');
  for(const file of ['script.rpy','tl/japanese/script.rpy']){
    const lines=[];for(const [n,text] of excerpts[file].rows)lines[n-1]=text;
    writeTree(scripts,{[file.replace('tl/japanese/script.rpy','tl/japanese/all_dialogue.rpy')]:lines.join('\n')});
  }
  await refresh();
  verifyJapaneseTrack(hook);

  fs.renameSync(scripts,path.join(game,'relocated-backup'));
  const prompt='どちらにしますか。';
  const observed=['正面へ進む','まっすぐ帰る','ミナに話す'];
  writeTree(scripts,{
    'script.rpy':`label start:
    "${prompt}" id default_prompt
    menu:
        "正面へ進む":
            jump forward
        "まっすぐ帰る":
            jump back
        "閉じている入口" if False:
            pass
        "[friend]に話す":
            pass
`,
    'tl/japanese/script.rpy':`translate japanese default_prompt:
    # "${prompt}"
    "こちらは追加翻訳です。"
`
  });
  await refresh();
  assert.equal(hook.scriptSync.choiceGroup(observed),null);
  hook.emitSource(prompt,'live','RenPy',4);
  assert.equal(hook.state.hookSource,prompt);
  const options=hook.scriptSync.choiceGroup(observed)?.options;
  assert.deepEqual(options?.map(o=>[o.text,o.target]),[[observed[0],'forward'],[observed[1],'back'],[observed[2],undefined]]);
  assert.equal(hook.scriptSync.observe('閉じている入口'),undefined);
  assert.equal(hook.scriptSync.choiceGroup(['未知の選択肢だけ']),null);
  hook.choice=hook.newChoiceCapture();
  hook.choice.options=()=>observed;
  hook.requestChoices(0,true,observed.map((text,i)=>({text,box:{x:0,y:i*10,w:10,h:10}})));
  assert.deepEqual(hook.state.hookChoices?.items.map(o=>o.text),observed);
  assert.equal(hook.semanticTranslation(observed[2],true),false,'the choice overlay has its own translation path');
  assert.equal(hook.semanticTranslation(observed[2]),false);
  const selected={type:'hookSource',origin:'live',sourceName:'RenPy'};
  hook.emitSource(observed[2],'live','RenPy',5,selected);
  assert.equal(hook.state.hookSource,prompt);
  assert.equal(hook.state.hookObservationKind,'choice');
  const live='差分で加わった次の台詞です。';
  hook.emitSource(live,'live','RenPy',6,selected);
  assert.equal(hook.state.hookSource,live);
  assert.equal(hook.state.hookChoices,null);
  assert.equal(hook.scriptSync.choiceGroup([observed[0],'環境を設定する']),null);

  // Two choices can share a label. Each requires its own physical rectangle.
  hook.choiceOptions=['続ける','続ける'];
  hook.state.hookChoices={scriptGroup:true,geometryPending:true};
  const box=y=>({text:'続ける',x0:10,y0:y,x1:30,y1:y+10});
  hook.choiceBoxes({sw:800,sh:600,items:[box(20),box(20)]});
  assert.equal(hook.state.hookChoices.geometryPending,true);
  hook.choiceBoxes({sw:800,sh:600,items:[box(20),box(40)]});
  assert.deepEqual(hook.state.hookChoices.items.map(item=>item.y0),[20,40]);
}).catch(e=>{console.error(e);process.exitCode=1;});
