// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {engines}=require('../services/original-engines/webbundle.cjs');
const {isBody,scriptFields}=require('../core/script-line-sync.cjs');
const script=require('../services/script-model.cjs');
const engine=engines.monogatari;
const options={fields:true};
function project(t,files){
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'monogatari-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 for(const [file,data] of Object.entries({'js/monogatari.js':'',...files})){
  const dest=path.join(root,file);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.writeFileSync(dest,data);
 }
 return root;
}
function offline(dir){
 const scenes=engine.semanticScenes?.(dir,dir,options)||[];
 if(scenes.length)assert.deepEqual(script.read(dir,path.join(dir,'reader.exe'),'monogatari'),scenes);
 return scenes;
}
const bodies=scene=>(scene?.records||[]).filter(isBody);

test('Monogatari binds expressions and voice assets, distinguishes name and text colors, and preserves UTF-16 text ranges',t=>{
 const dir=project(t,{
  'index.html':'<game-screen><dialog-log></dialog-log></game-screen>',
  'js/script.js':[
   'monogatari.characters({k:{name:"？？？",color:"#aabbcc",expressions:{smile:"face.png"}}});',
   'monogatari.assets("voices",{line:"recording.ogg"});',
   'monogatari.script({Start:["play voice line with volume 80","play sound bell",',
   "'k:smile 🎵<b>灯</b>{shake}赤{/shake}<span style=\"color:#123456;font-size:24px\">山</span><br><ruby>空<rt>そら</rt></ruby>{pause:70}だ{speed:125}。',",
   '"wait 80","wait","clear","narrator next 朝が来た。","centered 旅立ち","end"]});',
  ].join('\n'),
 });
 const [scene]=offline(dir),rows=bodies(scene);
 assert.deepEqual(rows.map(r=>r.text),['🎵灯赤山\n空だ。','next 朝が来た。','旅立ち']);
 const line=scriptFields(rows[0]);
 assert.deepEqual([line.kind,line.speakerId,line.speaker,line.hiddenName,line.speakerColor],['dialogue','k','？？？',true,'#aabbcc']);
 assert.deepEqual([line.face,line.window,line.backlog,line.read],[{id:'smile',file:'face.png'},{type:'adv'},true,'unknown']);
 assert.equal(scene.records[0].color,line.speakerColor);
 assert.deepEqual([line.voice,line.voiceOwner,line.voiceTracks],['recording.ogg','unknown',[{key:'line',voice:'recording.ogg',at:0,volumePercent:80}]]);
 assert.deepEqual(line.colors,[{start:4,end:5,color:'#123456'}]);
 assert.deepEqual(line.effects,[{type:'bold',start:2,end:3,value:'true'},{type:'shake',start:3,end:4,value:'true'},{type:'size',start:4,end:5,value:'24'}]);
 assert.deepEqual(line.ruby,[['空','そら']]);
 assert.deepEqual(line.readings,[{start:6,end:7,reading:'そら'}]);
 assert.deepEqual(line.controls,[{type:'break',at:5},{type:'pause',at:7,ms:70},{type:'speed',at:8,percent:125},
  {type:'pause',at:9,ms:80},{type:'wait',at:9},{type:'clear',at:9}]);
 assert.deepEqual([rows[1].kind,rows[1].voice,rows[2].window.type,rows[2].align],['narration',undefined,'centered','center']);
});

test('Monogatari multi-language scripts resolve dotted keys in their own table and isolate siblings',t=>{
 const dir=project(t,{
  'index.html':'<game-screen><!-- <dialog-log></dialog-log> --><script>"<dialog-log></dialog-log>"</script></game-screen>',
  'js/characters.js':'monogatari.character("p",{name:"_(names.player)",nvl:true});',
  'js/translations.js':'monogatari.translation("日本語",{names:{player:"春"},hello:"おはよう"});monogatari.translation("English",{names:{player:"Haru"},hello:"Hello"});',
  'js/script.js':'const story={"日本語":{Start:["p _(hello)","clear","nvl 雪が降る。"]}}; monogatari.script(story);',
  'js/script-en.js':'monogatari.script({English:{Start:["p _(hello)"]}});',
  'extra/js/monogatari.js':'',
  'extra/js/script.js':'monogatari.characters({p:{name:"別人"}});monogatari.script({Start:["p 別の作品"]});',
 });
 const scenes=offline(dir);
 assert.equal(scenes.length,3);
 const jp=bodies(scenes.find(s=>s.name.endsWith('/日本語/Start')));
 assert.deepEqual(jp.map(r=>[r.text,r.kind,r.speaker,r.window.type]),[['おはよう','dialogue','春','nvl'],['雪が降る。','narration',undefined,'nvl']]);
 assert.deepEqual(jp[0].controls,[{type:'page',at:4},{type:'clear',at:4}]);
 assert.equal(scriptFields(jp[0]).backlog,'unknown');
 assert.equal(bodies(scenes.find(s=>s.name.endsWith('/English/Start')))[0].speaker,'Haru');
 assert.equal(bodies(scenes.find(s=>s.name.startsWith('extra/')))[0].speaker,'別人');
 assert.ok(engine.semanticSources(dir,dir,options).some(file=>file.endsWith('script-en.js')));
 assert.ok(engine.semanticSources(dir,dir,options).some(file=>file.endsWith('characters.js')));
 assert.ok(!engine.semanticSources(dir,dir).some(file=>file.endsWith('script-en.js')));
});

test('Monogatari Choice and Conditional keep visibility, enablement, live slots and branch actions distinct',t=>{
 const dir=project(t,{'js/script.js':[
  'monogatari.characters({p:{name:"{{player.name}}"}});',
  'monogatari.script({Start:[',
  '{Input:{Text:"お名前は？",Save:()=>{throw Error("実行禁止")}}},',
  '{Choice:{Dialog:"p {{player.name}}さん、どこへ？",Timer:{time:30,callback:()=>{throw Error("jump Fake")}},',
  'Sea:{Text:"<i>海</i>",Do:"jump Coast",Condition:function(){return this.storage().ready}},',
  'Hill:{Text:"{{place}}へ",Do:"jump {{route}}",Clickable:()=>false},',
  'Stay:{Text:"残る",Do:"p 今日は休む。"},Other:{Text:"後で",Do:()=>{return "jump Fake"}}}},',
  '{Conditional:{Condition:function(){throw Error("実行禁止")},True:"jump Day",False:"narrator 夜になった。"}},',
  '"p 出発だ！"]});',
 ].join('\n')});
 const [scene]=offline(dir);
 assert.deepEqual(bodies(scene).map(r=>r.text),['さん、どこへ？','今日は休む。','夜になった。','出発だ！']);
 const [prompt,reply,night]=bodies(scene);
 assert.equal(scene.records[0].kind,'system');
 assert.equal(prompt.speaker,undefined);
 assert.equal(prompt.speakerRef,'player.name');
 assert.deepEqual(prompt.refs,[{ref:'player.name',start:0,end:0}]);
 const [group]=scene.choices;
 assert.equal(group.after,prompt.index);
 assert.equal(group.partial,true);
 const [sea,hill,stay,other]=group.options;
 assert.deepEqual([sea.text,sea.target,sea.targetKind,sea.conditional,sea.enabledWhen],['海','Coast','label',true,undefined]);
 assert.deepEqual(hill.enabledWhen,{command:'Clickable',selection:'Hill'});
 assert.deepEqual([hill.target,hill.conditional,hill.refs[0].ref,hill.targetTemplate.refs[0].ref],[undefined,undefined,'place','route']);
 assert.deepEqual([stay.target,other.target,reply.condition],[undefined,undefined,{choiceGroup:group.id,selection:'Stay'}]);
 const jump=scene.records.find(r=>r.role==='branch');
 assert.deepEqual([jump.target,jump.targetKind,jump.condition.branch,night.condition.branch],['Day','label','True','False']);
 assert.equal(jump.condition.at,night.condition.at);
});

test('Monogatari v1 uses top-level characters, voice and script, leaving literal brace text untouched',t=>{
 const dir=project(t,{'js/script.js':[
  '"use strict";',
  'const voice={v:"first.ogg"};',
  'const characters={h:{Name:"青空",Color:"#7799aa",Side:{sad:"sad.png"}}};',
  'let script={Start:["notify Notice","play voice v","h:sad <b>雨</b>{big}だ","display message Help",',
  '{Choice:{Dialog:"h 戻る？",Yes:{Text:"はい",Do:"jump Back"}}}],"Back":["centered 戻った。"]};',
 ].join('\n')});
 const [start,back]=offline(dir);
 assert.deepEqual(bodies(start).map(r=>r.text),['雨{big}だ','戻る？']);
 const [line,next]=bodies(start);
 assert.deepEqual([line.speaker,line.speakerId,line.speakerColor,line.face.file,line.voice,next.voice],
  ['青空','h','#7799aa','sad.png','first.ogg',undefined]);
 assert.deepEqual(line.effects,[{type:'bold',start:0,end:1,value:'true'}]);
 assert.equal(start.choices[0].options[0].target,'Back');
 assert.equal(bodies(back)[0].window.type,'centered');
 assert.equal(scriptFields(line).backlog,'unknown');
});

test('Monogatari drops executable decoys, dynamic values and stale voices without interpreting remnant strings',t=>{
 const dir=project(t,{
  'js/script.js':[
   'const decoy=()=>{monogatari.script({Bogus:["未実行"]})};',
   'const edited={Fake:["変化する表"]};edited.Fake=[];monogatari.script(edited);',
   'monogatari.characters({u:{name:"{{player.first}}さん",nvl:configured},d:{name:factory("仮名"),color:"{{color}}"}});',
   'monogatari.assets("voices",{unknown:getFile("dummy.ogg")});',
   'monogatari.script({Start:[',
   '"play voice one.ogg","play voice two.ogg","stop voice one.ogg","u 元気ですか？",',
   '"play voice unknown","d 再会だ。","wait {{delay}}","play voice with fade 2","narrator {pause: 500}と{not-a-tag}",',
   '"play voice old.ogg",function(){throw Error("漏らさない")},',
   '"x 名前ではない。","play voice {{path}}","u {{player.first}}さん",',
   '"unload files","$ throw Error()","scene 背景","gallery 画像","particles 雨","canvas 画像",',
   '"message 通知","preload 音楽","video 予告","play voice old.ogg","stop voice","終わり"]});',
  ].join('\n'),
  'js/script-broken.js':'monogatari.script({Truncated:["紛れ込まない"]',
 });
 const all=offline(dir);
 assert.equal(all.length,1);
 const rows=bodies(all[0]);
 assert.deepEqual(rows.map(r=>r.text),['元気ですか？','再会だ。','{pause: 500}と{not-a-tag}','x 名前ではない。','さん','終わり']);
 assert.deepEqual(rows.map(r=>r.voice),['two.ogg',undefined,undefined,undefined,undefined,undefined]);
 assert.deepEqual(rows[0].speakerTemplate,{text:'さん',refs:[{ref:'player.first',start:0,end:0}]});
 assert.equal(scriptFields(rows[0]).window,'unknown');
 assert.deepEqual(rows[1].voiceTracks,[{key:'unknown',at:0}]);
 assert.deepEqual(rows[1].controls,[{type:'pause',at:4,valueTemplate:{text:'',refs:[{ref:'delay',start:0,end:0}]}}]);
 assert.deepEqual([rows[1].kind,rows[1].speakerId,rows[1].speaker,rows[1].speakerColor],['dialogue','d',undefined,undefined]);
 assert.equal(rows[3].kind,'narration');
 assert.equal(rows[4].refs[0].ref,'player.first');
});

test('Only explicit offline Monogatari details change fields, live and default keep their index and source paths',t=>{
 const dir=project(t,{
  'js/script.js':'monogatari.characters({y:{name:"冬"}});monogatari.script({Start:["play voice talk.ogg","y 雪の朝。"]});',
  'js/script-fr.js':'monogatari.script({More:["Il neige."]});',
 });
 const before=engine.scenes(dir).map(s=>engine.parse(s.read()));
 assert.deepEqual(before[0].lines,['冬','雪の朝。']);
 const scenes=offline(dir);
 assert.equal(scenes.length,2);
 assert.equal(bodies(scenes.find(s=>s.name==='js/script.js/Start'))[0].voice,'talk.ogg');
 const live={fields:true,live:true};
 const old=engine.semanticScenes(dir,dir);
 assert.deepEqual(engine.semanticScenes(dir,dir,live),old);
 assert.deepEqual(engine.semanticSources(dir,dir,live),engine.sources(dir));
 assert.deepEqual(engine.scenes(dir).map(s=>engine.parse(s.read())),before);
 assert.equal(old.length,1);
 assert.deepEqual(bodies(old[0]).map(r=>[r.text,r.speaker,r.voice,r.window]),[['雪の朝。','冬',undefined,undefined]]);
});

test('A replacement label wins only in the same source, action case and method guards follow the engine',t=>{
 const dir=project(t,{
  'js/script.js':[
   'function unwanted(){monogatari.script({Uncalled:["入れない"]})}',
   'monogatari.script({Start:["古い場面"],Old:["順序不明"]});',
   'monogatari.script({Start:["next 空白","Next 朝になった。",',
   '{Choice:{A:{Text:"旅立つ",Do:"jump Go",Condition(){throw Error("呼ぶな")},async Clickable(){return true}}}}]});',
  ].join('\n'),
  'js/script-more.js':'monogatari.script({Old:["別ファイル"]});',
  'misc/js/script.js':'let script={Unrelated:["無関係の一覧"]};',
 });
 const all=offline(dir);
 assert.equal(all.length,1);
 assert.deepEqual(bodies(all[0]).map(r=>r.text),['Next 朝になった。']);
 const [option]=all[0].choices[0].options;
 assert.deepEqual([option.conditional,option.enabledWhen.command,option.target],[true,'Clickable','Go']);
});

test('Default faces differ from unresolved expressions and simultaneous voice cues have no single owner or winner',t=>{
 const dir=project(t,{'js/script.js':[
  'monogatari.characters({a:{name:"梢",default_expression:"laugh",expressions:{laugh:"face.png"},directory:"side"},',
  'b:{name:"林",default_expression:"plain.png"},n:{name:"青",nvl:true,default_expression:"hidden.png"}});',
  'monogatari.script({Start:["play voice line1.ogg","play voice line2.ogg","show scene dawn",',
  '"a {big}朝{/big}と{small}夜{/small}","a:missing 表情未定","b 帰ったよ。","n 続き。"]});',
 ].join('\n')});
 const lines=bodies(offline(dir)[0]);
 assert.equal(lines.length,4);
 assert.deepEqual(lines.map(r=>r.face),[{id:'laugh',file:'side/face.png'},undefined,{file:'plain.png'},undefined]);
 assert.deepEqual(lines[0].voiceTracks.map(track=>track.voice),['line1.ogg','line2.ogg']);
 assert.deepEqual([lines[0].voice,lines[0].voiceOwner,lines[1].voiceTracks],[undefined,undefined,undefined]);
 assert.deepEqual(lines[0].effects.map(e=>[e.type,e.start,e.end]),[['big',0,1],['small',2,3]]);
 assert.equal(scriptFields(lines[0]).size,'unknown');
});

test('Monogatari typed slots keep their own style and the preceding audio at the start of the displayed line',t=>{
 const dir=project(t,{'js/script.js':[
  'monogatari.characters({s:{name:"{{player}}"}});',
  'monogatari.script({Start:["play voice a.ogg with volume 70 loop fade 1.5",',
  '"s {pause:60}<span style=\'color:#abc\'><b>{{player}}</b></span>と<ruby>海<rt>うみ</rt></ruby>へ。",',
  '"play voice old.ogg","play voice {{live}}","s さようなら。"]});',
 ].join('\n')});
 const [scene]=offline(dir);
 assert.equal(scene?.records.find(isBody)?.text,'と海へ。');
 const {ScriptLineSync}=require('../core/script-line-sync.cjs');
 const shown=new ScriptLineSync([scene]).observe('千夏と海へ。');
 assert.deepEqual(shown.refs,[{ref:'player',start:0,end:2,color:'#abc',effects:[{type:'bold',value:'true'}]}]);
 assert.equal(scriptFields(shown).speaker,'千夏');
 assert.deepEqual(shown.readings,[{start:3,end:4,reading:'うみ'}]);
 assert.deepEqual(shown.controls,[{type:'pause',at:0,ms:60}]);
 assert.deepEqual(shown.voiceTracks,[{key:'a.ogg',voice:'a.ogg',at:0,volumePercent:70,loop:true,fadeSeconds:1.5}]);
 assert.equal(scriptFields(bodies(scene)[1]).voice,'unknown');
 assert.deepEqual(bodies(scene)[0].refs[0].end,0);
});

test('reference styles in Monogatari use only common formatting across an unsplittable pair of names',t=>{
 const dir=project(t,{'js/script.js':[
   'monogatari.script({Start:[',
   '"<b><span style=\'color:#abc\'>{{last}}</span>{{first}}</b>さん、こんにちは。",',
   '"<span style=\'color:#def\'><i>{{last}}</i>{{first}}</span>さん、またね。"',
   ']});'].join('\n')});
 const {ScriptLineSync}=require('../core/script-line-sync.cjs');
 const scenes=offline(dir);
 assert.ok(scenes.length);
 const sync=new ScriptLineSync(scenes);
 const a=scriptFields(sync.observe('佐藤千夏さん、こんにちは。'));
 assert.deepEqual(a.effects,[{start:0,end:4,type:'bold',value:'true'}]);
 assert.equal(a.colors,'unknown');
 assert.ok(a.refs.every(r=>r.joined&&!r.value));
 const b=scriptFields(sync.observe('白川 春さん、またね。'));
 assert.deepEqual(b.colors,[{start:0,end:4,color:'#def'}]);
 assert.equal(b.effects,'unknown');
});
