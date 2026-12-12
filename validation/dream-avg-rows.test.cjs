// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const F=require('./helpers/engine-fixtures-bundled.cjs');
const {engines}=require('../services/original-engines/webbundle.cjs');
const scripts=require('../services/script-model.cjs');
const {scriptFields,ScriptLineSync,isBody}=require('../core/script-line-sync.cjs');

function game(t,story,extra={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dream-avg-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'game'),exe=path.join(dir,'demo.exe');
 F.writeTree(dir,{
  'src/main.lua':'require "novel.init"',
  'src/const.lua':'local const={STORY_SCRIPT_DIRECTORY="storyScript", DEFAULT_FONT_SIZE=24}\nreturn const',
  'src/novel/init.lua':['system','character','choice','commands'].map(s=>'require "novel.'+s+'"').join('\n'),
  'src/novel/character.lua':'export("Character",make)\nexport("_",narrator)\nfunction say() routine.wait("any_touch"); novel._textObject:clear() end',
  'src/novel/sceneNovel.lua':'local w=640\nlocal h=90\nlocal textBox=RichTextEx:create {size=const.DEFAULT_FONT_SIZE}\ntextBox:setContentSize(w,h+20)',
  'src/storyScript/intro.lua':story,
  'src/storyScript/ui/menu.lua':'_ "設定"',
  ...extra,
 });
 const id=scripts.backend(exe,'cocos');
 return {dir,read:()=>id?scripts.read(root,exe,id):null,
  legacy:()=>[engines.cocos.sources(dir),engines.cocos.scenes(dir).map(e=>engines.cocos.parse(e.read()))]};
}

const slot='$'+'{player}';
test('DreamAVG recognizes CJK Character calls, RichTextEx spans, text templates and the built-in narrator',t=>{
 const {read,legacy}=game(t,[
  'local 春風 = Character {',' name = "？？？", image = "春.png", x = 33, y = 11','}',
  'background "海.png"','春風:show()','_ "夜が明けた。"',
  '春風 "<bold><#aa22bb>朝<no-bold>日<font>だ。<img 32*32 logo.png>\\n'+slot+'さん。"',
  '春風.name = "春"','春風("<font Face.ttf 30 italic>こんにちは。<font>")',
  'print("日本語のログ")','-- 春風 "出さない"','local source=[[春風 "ただの文字列"]]','function helper()',' 春風 "補助関数"','end',
 ].join('\n'));
 const before=legacy(),model=read();
 assert.equal(model?.length,1);
 const rows=model[0].records.filter(isBody);
 assert.deepEqual(rows.map(r=>[r.text,r.kind,r.speakerId,r.speaker]),[
  ['夜が明けた。','narration',undefined,undefined],['朝日だ。\nさん。','dialogue','春風','？？？'],['こんにちは。','dialogue','春風','春']]);
 const sync=new ScriptLineSync(model);
 const row=scriptFields(sync.observe('朝日だ。\n夏さん。'));
 assert.deepEqual([row.hiddenName,row.size,row.voice,row.read,row.backlog],[true,24,'unknown','unknown','unknown']);
 assert.deepEqual(row.refs,[{start:5,end:6,ref:'player',value:'夏'}]);
 assert.deepEqual(row.window,{id:'textBox',w:640,h:110,unit:'content'});
 assert.deepEqual(row.colors,[{color:'#aa22bb',start:0,end:2}]);
 assert.deepEqual(row.effects,[{type:'bold',value:'true',start:0,end:1}]);
 assert.deepEqual(row.controls.map(c=>[c.at,c.type]),[[4,'break'],[9,'wait'],[9,'clear']]);
 assert.equal(rows[2].size,30);
 assert.deepEqual(rows[2].effects.map(e=>e.type),['font','size','italic']);
 assert.deepEqual(legacy(),before);
});

test('DreamAVG voice bindings require a present file and change only the semantic fingerprint',t=>{
 const {read,legacy,dir}=game(t,[
  '夏=Character {name="夏"}','夏 "voice/s001.ogg" "届いた？"',
  'sound("voice/s001.ogg")','夏 "音がした。"',
  '夏 "voice/s001.ogg"','background "海.png"','夏 "誰もいない。"',
  '夏 "voice/s001.ogg"','夏 "話を続けよう。"',
  '夏 "../outside.ogg" "外に出た。"',
 ].join('\n'));
 const file=path.join(dir,'res','voice','s001.ogg');
 const before=legacy(),body=()=>read()?.[0].records.filter(isBody);
 assert.deepEqual(body()?.map(r=>r.text),['届いた？','音がした。','誰もいない。','話を続けよう。','外に出た。']);
 assert.equal(body().some(r=>r.voice),false);
 assert.equal(engines.cocos.semanticSources(dir).includes(file),false);
 fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,'asset marker');
 assert.equal(engines.cocos.semanticSources(dir).includes(file),true);
 const visible=body();
 assert.deepEqual(visible.map(r=>r.voice),['voice/s001',undefined,undefined,'voice/s001',undefined]);
 assert.deepEqual(visible[0].voiceTracks,[{voiceOwner:'夏',voice:'voice/s001',file:'voice/s001.ogg'}]);
 assert.equal(visible[0].voiceOwner,'夏');
 assert.deepEqual(legacy(),before);
 fs.unlinkSync(file);
 assert.equal(body().some(r=>r.voice),false);
});
test('DreamAVG keeps choice results separate from destinations and does not claim unrelated Cocos Lua projects',t=>{
 const story=[
  '_ "どこへ？"','local route=Choice {"森", "海", "帰る"}',
  'if route == 1 then',' storyJumpTo("forest")','elseif route == 2 then',' _ "海の話。"',' storyJumpTo("ocean")',
  'else',' storyJumpTo "home"','end',
  'if Choice {"上","下"} == 2 then',' storyJumpTo("down")','else',' storyJumpTo("up")','end',
 ].join('\n');
 const model=game(t,story).read();
 assert.equal(model?.[0].choices.length,2);
 assert.deepEqual(model[0].choices.map(c=>c.options.map(o=>[o.text,o.selection,o.target,o.targetKind])),[
  [['森',1,'forest','label'],['海',2,undefined,undefined],['帰る',3,'home','label']],
  [['上',1,'up','label'],['下',2,'down','label']]]);
 assert.equal(model[0].records.find(r=>r.text==='海の話。').conditional,true);
 assert.equal(model[0].records.find(r=>r.target==='ocean').selection,2);
 assert.equal(game(t,story,{'src/novel/init.lua':'print("novel.character")'}).read(),null);
 assert.equal(game(t,'voice "声.ogg"\nprint("台詞")\n声 "未宣言の変数"').read(),null);
});

test('DreamAVG does not retain a shadowed narrator or a reassigned character as a dialogue call',t=>{
 const model=game(t,[
  '_ "はじめ"','local _ = Character {name="春"}','_ "こんにちは"','_ = log','_ "ログ"',
  'local 夏 = Character {name="夏"}','if flag then','夏 = helper','end','夏 "不明"',
  'local route = Choice {"町","山"}','if route == 1 then','storyJumpTo("town") or fallback()','end',
 ].join('\n')).read();
 assert.deepEqual(model?.[0].records.filter(isBody).map(r=>[r.kind,r.speaker,r.text]),[
  ['narration',undefined,'はじめ'],['dialogue','春','こんにちは']]);
 assert.equal(model[0].choices[0].options[0].target,undefined);
});
