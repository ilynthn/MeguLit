// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const F=require('./helpers/engine-fixtures-f2.cjs');
const pt=require('../services/original-engines/plaintext.cjs');
const scripts=require('../services/script-model.cjs');
const {scriptFields}=require('../core/script-line-sync.cjs');
function scenario(t,id,source,extras={},enc=F.utf8){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'script-lines-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=F.writeTree(path.join(root,'game'),{...F.games[id](enc,source),...extras});
 const exe=path.join(dir,'Game.exe');
 const original=()=>pt.engine.scenes(dir).map(scene=>pt.engine.parse(scene.read()));
 const before=original(),models=pt.semanticScenes?.(dir);
 assert.ok(models,'semantic model');
 assert.equal(scripts.backend(exe,id.replace(/-(obf|loose)$/,'')),'plaintext');
 assert.deepEqual(scripts.read(root,exe,'plaintext'),models.length?models:null);
 assert.deepEqual(original(),before);
 return models;
}
test('Suika 2 loose and archived text preserves the explicit voice, glyph ruby, color, size, coordinates and page commands',t=>{
 const script=[
  '# 内部メモ','@chapter title="第一 章"','@se "踏切.ogg" voice',
  '*？？？*cv01.ogg*\\p{30,60}\\#{aBcDef}\\@{32}星\\^{ほし}\\#{DEF}\\n空。\\w{0.5}',
  '\\---','\\===','+en+Skipped','+ja+朝だ。','\\\\n窓の外。','@bg 背景.png',
  '@choose l1=road t1="外へ 行く" l2=home t2=残る',
 ].join('\n');
 for(const id of ['suika2','suika2-obf','suika2-loose']){
  const [m]=scenario(t,id,script);
  assert.deepEqual(m.records.map(r=>[r.kind,r.text]),[['title','第一 章'],['dialogue','星\n空。'],['narration','朝だ。\n窓の外。'],['choice','外へ 行く'],['choice','残る']]);
  const row=m.records[1],fields=scriptFields(row);
  assert.deepEqual([row.speaker,row.voice,fields.voiceOwner,fields.hiddenName],['？？？','cv01.ogg','unknown',true]);
  assert.deepEqual(row.window,{type:'custom',x:30,y:60});
  assert.deepEqual(row.colors,[{start:0,end:1,color:'#abcdef'}]);
  assert.deepEqual(row.readings,[{start:0,end:1,reading:'ほし'}]);
  assert.deepEqual(row.effects,[{start:0,end:4,type:'size',value:'32'}]);
  assert.deepEqual(fields.controls.map(c=>[c.type,c.at]),[['cursor',0],['break',1],['pause',4],['wait',4],['clear',4],['page',4]]);
  assert.equal(m.records[2].voice,undefined);
  assert.deepEqual(m.choices[0].options.map(o=>[o.targetKind,o.target]),[['label','road'],['label','home']]);
 }
 assert.deepEqual(scenario(t,'suika2-loose','# 文字\n@se ノック.ogg voice\n@bg 背景.png'),[]);
});
test('Suika 2 select label vectors, masked alternatives and name substitutions are distinct operands',t=>{
 const [m]=scenario(t,'suika2-loose',[
  '冬「待って。」','@select up back left 上 下 左',':route','*%a*%aは$2年生。',
  '@michoose $1 door 扉 $2 window 窓',
 ].join('\n'),{},F.sjis);
 assert.equal(m.records[0].speaker,'冬');
 assert.equal(m.records[0].text,'待って。');
 assert.deepEqual(m.choices[0].options.map(o=>[o.target,o.text]),[['up','上'],['back','下'],['left','左']]);
 assert.deepEqual(m.choices[1].options.map(o=>[o.target,o.conditional,o.condition]),[['door',true,'$1 != 0'],['window',true,'$2 != 0']]);
 assert.equal(m.records[4].speakerRef,'%a');
 assert.deepEqual(m.records[4].refs,[{start:0,end:0,ref:'%a'},{start:1,end:1,ref:'$2'}]);
});
test('VNDS maps selected indices to adjacent explicit branches, keeps ANSI and waits and does not treat sound as voice',t=>{
 const [m]=scenario(t,'vnds',[
  'bgload 外.png','sound 声.aac 1','text @\\x1b[31;1m赤\\x1b[0mい空。','text ~',
  'text おはよう、{$name}。','text !','cleartext !','choice 行く|残る|迷う',
  'if selected == 1','goto road','fi','if selected == 2','jump next.scr hall','fi',
  'if selected == 3','setvar route = 1','goto nowhere','fi','label road','text 夜だ。',
 ].join('\n'),{},F.sjis);
 assert.deepEqual(m.records.map(r=>r.text),['赤い空。','おはよう、。','行く','残る','迷う','夜だ。']);
 assert.equal(m.records[0].voice,undefined);
 assert.equal(m.records[0].speaker,undefined);
 assert.deepEqual(m.records[0].colors,[{start:0,end:1,color:'#ff0000'}]);
 assert.deepEqual(m.records[0].controls,[{type:'break',at:4}]);
 assert.deepEqual(m.records[1].controls.map(c=>c.type),['wait','break','wait','clear']);
 assert.equal(m.records[1].controls.at(-1).history,true);
 assert.deepEqual(m.records[1].refs,[{start:5,end:5,ref:'name'}]);
 assert.deepEqual(m.choices[0].options.map(o=>[o.selection,o.target]),[[1,'road'],[2,'next.scr hall'],[3,undefined]]);
 assert.deepEqual(scenario(t,'vnds','sound 声.aac 1\nmusic 朝.mp3\nlabel 説明\ntext ~\ntext !'),[]);
});
test('NVList resolves registered speaker IDs and literal voice calls, never sound effects or commented Lua',t=>{
 const setup='@registerSpeaker("hero","？？？")\n@registerSpeaker("friend","春")';
 const [m]=scenario(t,'nvlist',[
  '##','@registerSpeaker("hero","無関係")','##','@@','-- voice("無関係")','local x="台本以外"','@@',
  '@setTextModeNVL()','@voice("cv/001.ogg",9201)','$hero {center}{size=28}{color=0xFFFF0000}朝{/color}{b}だ。{/b}{/size}{/center}',
  '@clearText()','@setTextModeADV()','$friend ねえ[wait(10)]、$name。[sound("扉.wav")]',
  '@local answer=choice("進む","待つ")','@if answer == 1 then jump("gate") end','@if other == 2 then jump("fake") end',
  '@voice("a",9201)','@voice("b",9202)','夜だ。',
 ].join('\n'),{'res/script/actors.lvn':setup});
 assert.deepEqual(m.records.map(r=>r.text),['朝だ。','ねえ、。','進む','待つ','夜だ。']);
 const [a,b]=m.records;
 assert.deepEqual([a.speaker,a.speakerId,a.window.type,a.align,a.size],['？？？','hero','nvl','center',28]);
 assert.deepEqual(a.voiceTracks,[{voice:'cv/001.ogg',channel:9201}]);
 assert.equal(a.voiceOwner,undefined);
 assert.deepEqual(a.colors,[{start:0,end:1,color:'#ff0000'}]);
 assert.deepEqual(a.effects[0],{start:1,end:3,type:'bold',value:'true'});
 assert.deepEqual(a.controls,[{type:'clear',at:3}]);
 assert.deepEqual([b.speaker,b.window.type,b.voice],['春','adv',undefined]);
 assert.deepEqual(b.refs,[{start:3,end:3,ref:'name'}]);
 assert.deepEqual(b.controls,[{type:'pause',at:2,frames:10}]);
 assert.deepEqual(m.choices[0].options.map(o=>[o.selection,o.target]),[[1,'gate'],[2,undefined]]);
 assert.deepEqual(m.records.at(-1).voiceTracks,[{voice:'a',channel:9201},{voice:'b',channel:9202}]);
 assert.equal(m.records.at(-1).voice,undefined);
 assert.deepEqual(scenario(t,'nvlist','@@\n--[=[choice("誤報")]=]\n@@\n@bgf("背景")\n##\n台本以外\n##'),[]);
});
test('pymo separates voiced #say, HUD geometry, title, sound effects and zero-based FSEL targets',t=>{
 const [m]=scenario(t,'pymo',[
  '; 無視','#title 第一章','#title_dsp','#text 画面案内,2,3,62,43,#fFAABB,12,1',
  '#textbox 枠,名前枠','#vo a001','#say 夏,朝\\nだよ。','#waitkey','#se 風','#say 波が光る。',
  '#sel 2','山へ','海へ','#if FSEL==0,goto mountain','#if FSEL==1,change sea',
  '#label mountain','#select_text 2,先へ,戻る,10,20,90,60,#ffffff,0','#if different==0,goto wrong',
 ].join('\n'));
 assert.deepEqual(m.records.map(r=>r.kind),['title','ui','dialogue','narration','choice','choice','choice','choice']);
 const [,hud,spoken,narration]=m.records;
 assert.deepEqual([hud.text,hud.color,hud.size],['画面案内','#ffaabb',12]);
 assert.deepEqual(hud.window,{type:'custom',unit:'%',x:2,y:3,w:60,h:40});
 assert.deepEqual([spoken.text,spoken.speaker,spoken.voice,spoken.voiceOwner,spoken.backlog],['朝\nだよ。','夏','a001',undefined,true]);
 assert.deepEqual(spoken.controls,[{type:'wait',at:5}]);
 assert.equal(narration.voice,undefined);
 assert.deepEqual(m.choices.map(g=>g.options.map(o=>[o.selection,o.target])),[[[0,'mountain'],[1,'sea']],[[0,undefined],[1,undefined]]]);
 assert.deepEqual(m.records[6].window,{type:'custom',unit:'%',x:10,y:20,w:80,h:40});
 assert.deepEqual(scenario(t,'pymo','#se 夏\n#bg 朝\n#vo 誤報\n#label 非表示\n裸の文字\n#sel 3\n不足'),[]);
});
test('PyWright menus, next-only tags, blips, custom UI and decimal color markup have separate roles',t=>{
 const [m]=scenario(t,'pywright',[
  '# コメント','char haru nametag=？？？','"あ{c900}赤{c}{n}空。{soundblip.ogg}"',
  'nt 夏','textbox {center}待って{p 5}{$name}。','"名前はない。"','li 無関係',
  'list menu','li 先に 行く result=go','li 戻る','showlist',
  'textblock 12 34 120 20 color=009 name=hud 画面案内','list incomplete','li 未確定',
 ].join('\n'));
 assert.deepEqual(m.records.map(r=>r.text),['あ赤\n空。','待って。','名前はない。','先に 行く','戻る','画面案内']);
 const [first,second,third]=m.records;
 assert.deepEqual([first.speaker,first.speakerId,first.voice],['？？？','haru',undefined]);
 assert.deepEqual(first.colors,[{start:1,end:2,color:'#ff0000'}]);
 assert.equal(second.speaker,'夏');
 assert.equal(second.align,'center');
 assert.deepEqual(second.refs,[{start:3,end:3,ref:'name'}]);
 assert.deepEqual(second.controls,[{type:'pause',frames:5,at:3,beforeRef:true}]);
 assert.equal(third.speaker,undefined);
 assert.deepEqual(m.choices[0].options.map(o=>o.target),['go','戻る']);
 assert.deepEqual(m.records.at(-1).window,{type:'custom',x:12,y:34,w:120,h:20});
 assert.equal(m.records.at(-1).kind,'ui');
 assert.deepEqual(scenario(t,'pywright','bg 裁判所\nli 無関係\nmacro sample\n"未実行"\nendmacro\nlist x\nli 出さない'),[]);
});
test('INSTEAD dlg.phr and linked object lists preserve reactions, nested choices and aliases, excluding Lua metadata',t=>{
 const [m]=scenario(t,'instead',[
  '-- $Name: デバッグ用$','--[=[p "出力しない"]=]','local s="p セリフ以外"',
  'room { nam="editor"; title="海辺"; dsc=[[雨の^音。]]; obj={"asset.png"}; }',
  'dlg {nam="dialog"; enter="おはよう。"; phr={',
  ' {"#go","行く","急ごう。", next="#route"},',
  ' {"戻る",function() p "待って。"; walk "home" end,cond=function() return check("判定") end},',
  ' {"聞く","なに？", {"晴れ？","雨だ。"}},',
  '}; obj={{"#route", {alias="#go"}, {"町へ",function() pn([[着いた。]]) end }}};}',
 ].join('\n'));
 assert.deepEqual(m.records.map(r=>r.text),['海辺','雨の\n音。','おはよう。','行く','戻る','聞く','急ごう。','待って。','なに？','晴れ？','雨だ。','行く','町へ','着いた。']);
 assert.equal(m.records[0].kind,'title');
 assert.equal(m.records[1].speaker,undefined);
 assert.deepEqual(m.choices.map(g=>g.options.map(o=>o.text)),[['行く','戻る','聞く'],['晴れ？'],['行く','町へ']]);
 assert.deepEqual(m.choices[0].options.map(o=>[o.target,o.conditional]),[['#route',undefined],['home',true],[undefined,undefined]]);
 assert.equal(m.choices[1].after,8);
 assert.equal(m.choices[2].options[0].target,'#route');
 assert.deepEqual(scenario(t,'instead','-- $Name: 設定$\nlocal s="設定値"\n-- p "脚本外"\nobj { nam="単なる内部名"; pic="画像.png"; }'),[]);
});
test('AIRNovel text layers, ruby, layout, history-only records and links use literal script controls',t=>{
 const [m]=scenario(t,'airnovel',[
  '; 作業用','[macro name="未使用"]非表示[p][endmacro]','[title text="朝"]',
  '[current layer=mes][ch name=無関係][ch text="｜白い雲《しろいくも》[r]空《そら》" record=false][l]',
  '[span layout=\'color="0xFF0000" fontSize="25" fontWeight="bold"\']晴れ。[span][wait time=150][p er=true]',
  '[rec_ch text=履歴だけ]','[link fn=chapter label=*sea]海[endlink][link target=*hill]山[endlink][s]',
  '*sea','明日も&player&さんと。@[r]朝だ。\\',
 ].join('\n'));
 assert.deepEqual(m.records.map(r=>r.text),['朝','白い雲\n空','晴れ。','履歴だけ','海','山','明日もさんと。','朝だ。']);
 const [,ruby,styled,history]=m.records;
 assert.deepEqual(ruby.readings,[{start:0,end:3,reading:'しろいくも'},{start:4,end:5,reading:'そら'}]);
 assert.deepEqual(ruby.window,{id:'mes'});
 assert.equal(ruby.backlog,false);
 assert.equal(ruby.speaker,undefined);
 assert.equal(ruby.voice,undefined);
 assert.deepEqual(styled.colors,[{start:0,end:3,color:'#ff0000'}]);
 assert.deepEqual(styled.effects.map(e=>[e.type,e.value]),[['size','25'],['bold','true']]);
 assert.deepEqual(styled.controls.map(e=>e.type),['pause','wait','page','clear']);
 assert.deepEqual([history.kind,history.role,history.backlog],['ui','history',true]);
 assert.deepEqual(m.choices[0].options.map(o=>o.target),['chapter*sea','*hill']);
 assert.deepEqual(m.records[6].refs,[{start:3,end:3,ref:'player'}]);
 assert.deepEqual(m.records[6].controls.map(c=>c.type),['wait','break']);
 assert.deepEqual(m.records[7].controls.map(c=>c.type),['wait','page']);
 assert.deepEqual(scenario(t,'airnovel','; メモ\n[playse fn="音"]\n[iscript]\n"無効"\n[endscript]\n[macro name=音声]出さない[endmacro]\n&fn()&'),[]);
});
