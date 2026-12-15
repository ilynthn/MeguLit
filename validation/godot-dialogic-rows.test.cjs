// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const godot=require('../services/original-engines/godot-dialogic.cjs');
const sc=require('../services/original-engines/scenes.cjs');
const scripts=require('../services/script-model.cjs');
const {scriptFields,ScriptLineSync}=require('../core/script-line-sync.cjs');

function project(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dialogic-rows-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const game=path.join(root,'game'),exe=path.join(game,'game.exe');
 fs.mkdirSync(game);
 function write(file,bytes){
  const dest=path.join(game,file);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.writeFileSync(dest,bytes);
 }
 function read(){
  const reader=scripts.backend(exe,'godot-dialogic');
  return reader?scripts.read(root,exe,reader):null;
 }
 return {game,write,read};
}
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const u64=n=>Buffer.concat([u32(n),u32(0)]);
function pck(version,files,encrypted=false){
 const directory=[],payload=[];
 let offset=0;
 for(const [file,body] of Object.entries(files)){
  const name=Buffer.from('res://'+file),data=Buffer.from(body);
  directory.push(u32(name.length),name,u64(offset),u64(data.length),Buffer.alloc(16),u32(+encrypted));
  payload.push(data);offset+=data.length;
 }
 const index=Buffer.concat([u32(payload.length),...directory]);
 const base=version===2?96+index.length:104;
 const header=Buffer.concat([Buffer.from('GDPC'),u32(version),u32(4),u32(3),u32(0),u32(2),u64(base),
  version===2?Buffer.alloc(0):u64(base+offset),Buffer.alloc(64)]);
 if(version===2)return Buffer.concat([header,index,...payload]);
 const packed=Buffer.concat([header,...payload,index]);
 return Buffer.concat([Buffer.from('MZ'),packed,u64(packed.length),Buffer.from('GDPC')]);
}
function settings(id,file){
 const key=Buffer.from('dialogic/directories/dch_directory');
 const str=b=>Buffer.concat([u32(4),u32(b.length),b,Buffer.alloc((4-b.length%4)%4)]);
 const value=Buffer.concat([u32(27),u32(1),str(Buffer.from(id)),str(Buffer.from('res://'+file))]);
 return Buffer.concat([Buffer.from('ECFG'),u32(1),u32(key.length),key,u32(value.length),value]);
}
const character=name=>'{"@path":"res://addons/dialogic/Resources/character.gd", "color":Color(1,0,0,1),'+
 '"custom_info":{"display_name":"副欄"},"display_name":"'+name+'","portraits":{"day":{"display_name":"別名"}}}';
const source=[
 '[background arg="res://title.png"]','join 夏 left','[voice path="res://cv/001.ogg" bus="Cast" volume="-1"]',
 '夏 (day): [center][font_size=23][b]雨[/b]の[color=#15bcef]音[/color][/font_size][/center] #id:004',
 '[voice path="res://cv/002.ogg"]','[wait time="0.2" hide_text="true"]','_: 夜が来た。','[audio path="res://BGM.ogg"]',
 '"風 の 人": 明日も。','[voice path="res://cv/lost.ogg"]','label Bye (別れ)','外は雨だ。',
].join('\n');
for(const v of [2,3])test('GDPC v'+v+' and loose Dialogic share the visible index, cast names and replacements',t=>{
 const {game,write}=project(t),name='dialog/intro.dtl',file='cast/guest.dch';
 const text=[source,'[custom arg="ui"]','[text_input text="入力"]','- 東','\tjump east',
  '夏: 頑張れ、{name}。','[i]今は[/i]まだ。','夏: [i][b][また明日]','12:30です。','夏:[b][The end][/b]'].join('\n');
 const common={[file]:character('夏子'),[name]:text};
 write('project.godot','config_version=5\n[application]\nrun/main_scene="res://main.tscn"\n'+
  '[dialogic]\ndirectories/dch_directory={\n"夏": "res://cast/guest.dch"\n}\n');
 for(const [key,data] of Object.entries(common))write(key,data);
 const index=overlay=>sc.read('godot-dialogic',game,overlay).map(s=>[s.name,s.lines,s.who]);
 const loose=index();
 write(v===2?'story.pck':'game.exe',pck(v,{'project.binary':settings('夏',file),...common}));
 assert.deepEqual(index(),loose);
 assert.deepEqual(loose,[[name,['雨の音','夜が来た。','明日も。','外は雨だ。','今はまだ。','[また明日]','12:30です。','[The end]'],
  ['夏子','','風 の 人','','','夏子','','夏子']]]);
 assert.deepEqual(index(new Map([[name,Buffer.from('夏: [color=red]下雨了。[/color] #id:4')]])),
  [[name,['下雨了。'],['夏子']]]);
});

test('Dialogic matches rendered BBCode in the index and live sync while keeping literal brackets',t=>{
 const {game,write,read}=project(t);
 const text=[
  'Hero: [code]こんにちは[/code]',
  '[indent][url=https://example.org][hint="説明"][lang=ja]読む[/lang][/hint][/url][/indent]',
  '[dropcap font_size=32]春[/dropcap][opentype_features=liga]です[/opentype_features][hr]',
  '[table=2][cell][ul]左[/ul][/cell][cell][ol type=1]右[/ol][/cell][/table]',
  'Hero: [lb]code[rb] [To be continued] [またね] [char=1F319][b]夜[/b]',
  '字[char=110000][char=D800][char=xyz]。','絵[zwj]文字',
  '- [code]続ける[/code]',
 ].join('\n');
 write('game.pck',pck(2,{'intro.dtl':text}));
 const expected=['こんにちは','読む','春です','左右','[code] [To be continued] [またね] 🌙夜',
  '字[char=110000][char=D800][char=xyz]。','絵\u200d文字'];
 assert.deepEqual(sc.read('godot-dialogic',game).flatMap(s=>s.lines),expected);
 const model=read(),sync=new ScriptLineSync(model);
 assert.equal(sync.find('こんにちは')?.row.speaker,'Hero');
 assert.deepEqual(model[0].choices[0].options.map(o=>o.text),['続ける']);
 const line=sync.find(expected[4]).row;
 assert.deepEqual(line.effects,[{type:'bold',value:'true',start:line.text.length-1,end:line.text.length}]);
});

for(const v of [2,3])test('GDPC v'+v+' resolves Dialogic name remaps, formatting and only the immediately preceding voice',t=>{
 const {game,write,read}=project(t);
 write(v===2?'story.pck':'game.exe',pck(v,{'project.binary':settings('夏','cast/guest.dch'),
  'cast/guest.dch':character('？？？'),'dialog/intro.dtl':source,'menu.translation':source}));
 const before=godot.scenes(game).map(s=>godot.parse(s.read()));
 assert.equal(before.length,1);
 const model=read();
 assert.equal(model?.[0].name,'dialog/intro.dtl');
 const sync=new ScriptLineSync(model),rows=model[0].records;
 const first=scriptFields(sync.observe('雨の音'));
 assert.deepEqual([first.speakerId,first.speaker,first.hiddenName,first.face,first.voice,first.voiceOwner],
  ['夏','？？？',true,'day','cv/001','unknown']);
 assert.deepEqual(first.voiceTracks,[{voice:'cv/001',file:'res://cv/001.ogg',bus:'Cast',volume:-1}]);
 assert.deepEqual([first.size,first.align,first.colors],[23,'center',[{start:2,end:3,color:'#15bcef'}]]);
 assert.deepEqual(first.effects[0],{type:'bold',value:'true',start:0,end:1});
 assert.deepEqual(rows.filter(r=>r.kind==='narration'||r.kind==='dialogue').map(r=>[r.kind,r.text,r.voice,r.speaker]),[
  ['dialogue','雨の音','cv/001','？？？'],['narration','夜が来た。',undefined,undefined],
  ['dialogue','明日も。',undefined,'風 の 人'],['narration','外は雨だ。',undefined,undefined]]);
 assert.equal(rows.find(r=>r.text==='雨の音').translationId,'004');
 assert.deepEqual(rows.find(r=>r.command==='wait').controls,[{at:0,type:'pause',seconds:.2,hide_text:true}]);
 assert.deepEqual(godot.scenes(game).map(s=>godot.parse(s.read())),before);
});

test('Dialogic loose projects require a plugin marker and preserve speaker slots, inline controls and escaped commands',t=>{
 const {game,write,read}=project(t);
 write('intro.dtl',[
  'Hero: 「{name}さん」[input]あ[n]い[n+]う[pause=0.2!]え\\','お[br]か',
  '記録\\: [lb]紫[rb] [img]res://icon.png[/img]です。','{actor}: 次。','do Menu.show("表示")',
 ].join('\n'));
 write('cast/alias.dch',character('{name}'));
 write('addons/demo.dtl','表示しない。');
 write('project.godot','[application]\nconfig/name="演目"\n');
 assert.equal(read(),null);
 write('project.godot','[dialogic]\ndirectories/dch_directory={\n"Hero": "res://cast/alias.dch"\n}\n');
 const model=read();
 assert.equal(model?.[0].name,'intro.dtl');
 assert.equal(godot.semanticSources(game).length,3);
 assert.deepEqual(godot.sources(game),[]);
 const sync=new ScriptLineSync(model);
 assert.equal(model.length,1);
 const body=scriptFields(sync.observe('「夏さん」あいうえ\nお\nか'));
 assert.deepEqual([body.speakerRef,body.speakerId,body.speaker],['name','Hero','夏']);
 assert.deepEqual(body.controls.map(c=>[c.at,c.type]),[[5,'wait'],[6,'wait'],[6,'page'],[6,'clear'],[7,'wait'],[8,'pause'],[9,'break'],[11,'break']]);
 assert.equal(body.controls.find(c=>c.type==='pause').absolute,true);
 const rows=model[0].records;
 assert.deepEqual(rows.filter(r=>r.text).map(r=>r.text),['「さん」あいうえ\nお\nか','記録: [紫] です。','次。']);
 assert.equal(rows.find(r=>r.text==='次。').speakerRef,'actor');
});

test('Dialogic keeps indented menus, visibility, enablement and conditional jumps distinct',t=>{
 const {write,read}=project(t);
 write('game.pck',pck(2,{'story.dtl':[
  'label Door (扉)','どちらへ？','- 東 | [if {key} == 1]','\tjump Route/Sun',
  '- 西 | [if {key} == 2] [else="disable" alt_text="鍵がない"]','\tjump Moon',
  '- 北','\tif {score} > 2:','\t\tjump Star','\telse:','\t\t- 帰る','\t\t\tjump Home/',
  '再び。','- {option}','\tjump {next}',
 ].join('\n')}));
 const model=read();
 assert.equal(model?.[0].choices.length,3);
 const [{choices,records}]=model;
 assert.deepEqual(choices.map(g=>g.options.map(o=>[o.text,o.target,o.targetKind])),[
  [['東','Route/Sun','label'],['西','Moon','label'],['北',undefined,undefined]],[['帰る','Home/','label']],[['',undefined,undefined]]]);
 assert.equal(choices[0].after,records.find(r=>r.text==='どちらへ？').index);
 assert.equal(choices[0].options[0].condition,'{key} == 1');
 assert.equal(choices[0].options[1].condition,undefined);
 assert.equal(choices[0].options[1].enabledWhen,'{key} == 2');
 assert.equal(choices[1].options[0].condition,'!({score} > 2)');
 assert.equal(choices[2].partial,true);
 assert.equal(records.find(r=>r.target==='Star').condition,'{score} > 2');
 assert.equal(records.find(r=>r.command==='label').label,'Door');
});

test('Dialogic refuses invalid or competing packs, and never invents names from duplicate resources',t=>{
 const {read,write}=project(t);
 assert.equal(read(),null);
 const files={'intro.dtl':'Actor: 聞こえる。','a/Actor.dch':character('夏'),'b/Actor.dch':character('冬')};
 for(const bad of [pck(2,files,true),pck(2,files).subarray(0,-16),pck(2,{'cast.dch':character('幽霊')}),
  pck(2,{'invalid.dtl':'[audio path="res://menu.mp3"]\njoin 月 left\ndo Engine.setup("開く")'}),
  pck(2,{'corrupt.dtl':Buffer.from([0xff,0xfe,0])})]){
  write('game.pck',bad);assert.equal(read(),null);
 }
 write('game.pck',pck(2,files));
 const row=read()?.[0].records.find(r=>r.kind==='dialogue');
 assert.equal(row?.text,'聞こえる。');
 const actor=scriptFields(row);
 assert.deepEqual([actor.speakerId,actor.speaker],['Actor','unknown']);
 write('second.pck',pck(2,files));
 assert.equal(read(),null);
});

test('Dialogic separates non-voice audio, input prompts and explicit history state from spoken text',t=>{
 const {read,write}=project(t);
 write('game.pck',pck(2,{'scene.dtl':[
  'audio music "res://music/title.ogg" [fade="1.2"]','[text_input text="名前を入力" var="Hero"]',
  'setting "sounds" = true','[history action="pause"]','[p align=right]初めまして。[/p]',
  '[wait_input]','[clear text="true"]','[history action="2"]','新しい<光/日>が来た。[pause= 0.2]',
  'label Present','[if {door} 開いた。/開かない。]','あとで。','[signal arg="END"]',
 ].join('\n')}));
 const rows=read()?.[0].records;
 assert.deepEqual(rows?.filter(r=>r.kind==='narration').map(r=>[r.text,r.backlog,r.align,r.voice]),
  [['初めまして。',false,'right',undefined],['新しいが来た。',true,undefined,undefined],['あとで。',undefined,undefined,undefined]]);
 assert.equal(rows.find(r=>r.command==='text_input').text,'名前を入力');
 assert.equal(rows.find(r=>r.kind==='template').refs[0].ref,'[if {door} 開いた。/開かない。]');
 assert.equal(rows.find(r=>r.backlog===true).refs[0].ref,'<光/日>');
 assert.deepEqual(rows.flatMap(r=>r.controls||[]).map(c=>c.type),['wait','clear','pause']);
 assert.equal(rows.at(-1).command,'signal');
});
