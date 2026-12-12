// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const test=require('node:test'),assert=require('node:assert/strict');
const rpg=require('../services/original-engines/rpgmaker.cjs');
const {scriptFields,ScriptLineSync}=require('../core/script-line-sync.cjs');
const cmd=(code,...parameters)=>({code,parameters,indent:0});
const say=(text,who)=>[cmd(101,'',0,0,2,...(who?[who]:[])),cmd(401,text)];
const menu=(...labels)=>[cmd(102,labels),...labels.map((s,i)=>cmd(402,i,s)),cmd(404)];
const plugin=(name,parameters={},status=true)=>({name,parameters,status});
function game(t,list,plugins){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rpg-choice-fields-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const data=path.join(dir,'www','data'),config=path.join(dir,'www','js','plugins.js');
 fs.mkdirSync(data,{recursive:true});fs.mkdirSync(path.dirname(config),{recursive:true});
 const files={System:{},MapInfos:[],Actors:[null,{name:'春'}],Map001:{events:[null,{id:1,pages:[{list}]}]}};
 for(const [file,value] of Object.entries(files))fs.writeFileSync(path.join(data,file+'.json'),JSON.stringify(value));
 const set=items=>fs.writeFileSync(config,'var $plugins = '+JSON.stringify(items)+';');
 set(plugins);
 return {set,read:()=>rpg.semanticScenes?.(dir)?.[0],index:()=>rpg.parse(rpg.scenes(dir)[0].read())};
}

test('TKM choice styling is limited to its enabled menu, using documented pixel offsets and literal settings only',t=>{
 const settings=plugin('TKM_ChoiceList',{use:'true',fontSize:'32',textAlign:'1'});
 const list=[cmd(356,'Choicelist_offset 0 -400'),cmd(231,1),...say('選んで。'),...menu('if(s[1])左','右'),
  cmd(356,'TKMchoicelist_setting textAlign 2'),cmd(356,'TKMchoicelist_setting fontSize 20'),cmd(356,'choicelist_offset x 15'),
  ...menu('道へ'),cmd(356,'choicelist_offset 10 40'),cmd(117,4),...menu('戻る')];
 const g=game(t,list,[settings,plugin('MPP_ChoiceEX')]),before=g.index(),scene=g.read();
 const options=scene?.records.filter(r=>r.kind==='choice');
 assert.deepEqual(options?.map(r=>[r.text,r.align,r.size]),[
  ['左','center',32],['右','center',32],['道へ','right',20],['戻る','center',32]]);
 assert.deepEqual(options[0].window,{offset:{x:0,y:-400},positiveY:'up'});
 assert.deepEqual(options[2].window,{offset:{x:15},positiveY:'up'});
 assert.equal(options[3].window,undefined);
 assert.equal(options[0].condition,'s[1]');
 assert.equal(options[0].target,5);
 assert.equal(scene.records[0].size,undefined);
 g.set([plugin('TKM_ChoiceList',settings.parameters,false)]);
 assert.ok(g.read().records.filter(r=>r.kind==='choice').every(r=>!r.align&&!r.window&&!r.size));
 assert.deepEqual(g.index(),before);
});

test('kz_PictureChoices operands stay on the branch with its position, not in the text or voice stream',t=>{
 const g=game(t,[...say('絵を選んで。'),...menu('face_image|30|50','仮|文字|列')],[plugin('kz_PictureChoices')]);
 const m=g.read();
 assert.deepEqual(m?.choices[0].options.map(o=>o.text),['仮|文字|列']);
 const r=m.records[1];
 assert.equal(r.role,'branch');assert.equal(r.text,'');assert.equal(r.target,3);assert.equal(r.targetKind,'index');
 assert.deepEqual(r.window,{x:30,y:50});assert.equal(r.voice,undefined);
 assert.deepEqual(g.index().lines,['絵を選んで。','face_image|30|50','仮|文字|列']);
 g.set([]);
 assert.equal(g.read().choices[0].options[0].text,'face_image|30|50');
});

test('YEP Message Core separates actor name boxes and font toggles, including reset, positions and waits',t=>{
 const raw='\\nc<\\N[1]>\\FB花\\FI星\\FBと\\FS[36]空\\FR。\\W[24]\\PX[10]\\PY[20]終';
 const g=game(t,[...say(raw),...say('\\nr<？？？>\\FN<Serif>旅\\FR。'),...say('\\N<\\V[7]>窓だ。')],[plugin('YEP_MessageCore')]);
 const before=g.index(),m=g.read();
 assert.deepEqual(m?.records.map(r=>r.text),['花星と空。終','？？？','旅。','窓だ。']);
 const [row,,second,last]=m.records;
 assert.deepEqual([row.speakerId,row.speakerRef,row.speakerDefault,row.speaker],['1','N[1]','春',undefined]);
 assert.deepEqual(row.window,{position:'bottom',nameAlign:'center'});
 assert.deepEqual(row.effects.map(e=>[e.type,e.value,e.start,e.end]),[['bold','true',0,2],['italic','true',1,4],['size','36',3,4]]);
 assert.deepEqual(row.controls,[{type:'pause',at:5,value:'24',unit:'frames'},{type:'textX',at:5,value:'10'},{type:'textY',at:5,value:'20'}]);
 assert.equal(scriptFields(second).hiddenName,true);
 assert.equal(second.window.nameAlign,'right');
 assert.deepEqual(second.effects,[{type:'font',value:'Serif',start:0,end:1}]);
 assert.equal(last.speakerRef,'V[7]');
 assert.equal(last.kind,'dialogue');
 assert.deepEqual(g.index(),before);
});

test('YEP never treats escaped tags, non-message labels, native MZ names or disabled plugins as name-box overrides',t=>{
 const g=game(t,[...say('\\n<春>朝。'),...say('\\\\n<春>という記号。'),...say('\\n<夏>夜だ。','秋'),...menu('\\N<夏>選ぶ')],[plugin('YEP_MessageCore')]);
 const rows=g.read()?.records;
 assert.equal(rows?.[1]?.speaker,'春');
 assert.equal(rows[2].text,'\\n<春>という記号。');
 assert.equal(rows[2].speaker,undefined);
 assert.equal(rows[4].speaker,'秋');
 assert.equal(rows[5].speaker,undefined);
 g.set([plugin('YEP_MessageCore',{},false)]);
 assert.equal(g.read().records[0].speaker,undefined);
});

test('MV SimpleVoice reads only adjacent one-shot commands, replacing the same channel and preserving independent voice tracks',t=>{
 const call=s=>cmd(356,s);
 const g=game(t,[call('SV_PLAY_VOICE vo/old 90 100 0 2'),call('SV_ボイスの演奏 vo/first 90 100 0 2'),
  call('SV_PLAY_VOICE vo/second 90 100 0 3'),...say('二人。'),...say('静か。'),
  call('SV_PLAY_VOICE vo/alone 90 100 0 1'),...say('一人。'),
  call('SV_PLAY_VOICE vo/unused'),call('SV_STOP_VOICE vo/unused'),...say('止まった。'),
  call('SV_PLAY_LOOP_VOICE vo/loop'),...say('繰り返す。'),call('SV_RESERVE_VOICE vo/later'),...say('予約。'),
  call('SV_PLAY_VOICE \\V[2]'),...say('変数。'),call('MSGSE 1'),...say('効果音。'),
  cmd(357,'SimpleVoice','PLAY_VOICE','',{name:'vo/loop',loop:'true'}),...say('別のループ。')],[plugin('SimpleVoice')]);
 const rows=g.read()?.records;
 assert.deepEqual(rows?.[0]?.voiceTracks,[
  {file:'vo/first',voice:'vo/first',channel:2},{file:'vo/second',voice:'vo/second',channel:3}]);
 assert.equal(rows[0].voice,undefined);
 assert.equal(rows[2].voice,'vo/alone');
 assert.equal(scriptFields(rows[2]).voiceOwner,'unknown');
 assert.ok(rows.every((r,i)=>i===0||i===2||!r.voice&&!r.voiceTracks));
 g.set([]);
 assert.ok(g.read().records.every(r=>!r.voice&&!r.voiceTracks));
});

test('MV popup syntax distinguishes fixed anchors from names and player identifiers and never guesses dynamic coordinates',t=>{
 const call=s=>cmd(356,s);
 const g=game(t,[call('MWP_FREE 100 0'),...say('一。'),call('MWP_VALID -1 1'),...say('二。'),
  call('フキダシウィンドウ有効化 先生 2'),...say('三。'),call('MWP_VALID 0 0'),...say('四。'),
  call('MWP_FREE \\V[3] 50'),...say('五。'),call('MWP_INVALID'),...say('六。'),
  call('MWP_VALID 4 2'),cmd(117,8),...say('七。')],[plugin('MessageWindowPopup',{FontSize:'18'})]);
 const rows=g.read()?.records;
 assert.deepEqual(rows?.map(r=>r.window),[
  {type:'bubble',anchor:{x:100,y:0}},{type:'bubble',anchor:{characterId:-1},position:'upper'},
  {type:'bubble',anchor:{eventName:'先生'},position:'lower'},{type:'bubble',anchor:{characterId:0},position:'auto'},
  {type:'bubble'},{position:'bottom'},{position:'bottom'}]);
 assert.equal(rows[0].size,18);assert.equal(rows[6].size,undefined);
});

test('101 face slots are independent of author identity, 105 keeps scroll settings and 405 formatting',t=>{
 const g=game(t,[cmd(101,'Actor3',0,0,1,'\\V[5]さん'),cmd(401,'\\V[5]です。'),
  cmd(105,3,false),cmd(405,'\\C[2]幕が'),cmd(405,'下りる。'),...say('次の話。')],[]);
 const before=g.index(),rows=g.read()?.records;
 assert.deepEqual(rows?.[0].face,{file:'Actor3',index:0});
 assert.equal(rows[0].speaker,undefined);
 assert.equal(rows[0].speakerId,undefined);
 assert.deepEqual(rows[0].speakerTemplate,{text:'さん',refs:[{ref:'V[5]',start:0,end:0}]});
 const sync=new ScriptLineSync([{records:rows}]);
 assert.equal(scriptFields(sync.observe('青葉です。')).speaker,'青葉さん');
 assert.deepEqual(rows[1].window,{type:'scroll',speed:3,noFast:false});
 assert.deepEqual(rows[1].effects,[{type:'palette',start:0,end:7,value:'2'}]);
 assert.deepEqual(scriptFields(rows[1]).controls,[{type:'break',at:2}]);
 assert.equal(rows[2].face,undefined);
 assert.deepEqual(g.index(),before);
});

test('MV one-shot channels below one replace channel one, while an omitted channel remains unspecified',t=>{
 const g=game(t,[cmd(356,'SV_PLAY_VOICE old 90 100 0 1'),cmd(356,'SV_PLAY_VOICE main 90 100 0 0'),
  ...say('声。'),cmd(356,'SV_PLAY_VOICE other'),...say('別。')],[plugin('SimpleVoice')]);
 const rows=g.read()?.records;
 assert.deepEqual(rows?.[0]?.voiceTracks,[{file:'main',voice:'main',channel:1}]);
 assert.equal(rows[1].voice,'other');
 assert.equal(rows[1].voiceTracks[0].channel,undefined);
});

test('RPG Maker decoded text stays literal in ordinary messages, scrolling text, names and choices',t=>{
 const pathText='道は C:\\new です。',scroll='末尾は \\n の字面。';
 const g=game(t,[...say('道は C:\\\\new です。','A\\\\name'),cmd(105,2,false),
  cmd(405,'末尾は \\\\n の字面。'),...menu('C:\\\\newへ','<b>記号</b>'),
  ...say('本当の\\n改行。'),...say('\\\\N[1]は記号。')],[]);
 const index=g.index(),model=g.read();
 assert.deepEqual(index.lines,[pathText,scroll,'C:\\newへ','<b>記号</b>','本当の\n改行。','\\N[1]は記号。']);
 assert.deepEqual(model?.records.map(r=>r.text),['A\\name',...index.lines]);
 const sync=new ScriptLineSync([model]);
 assert.equal(sync.observe(pathText,true)?.speaker,'A\\name');
 assert.equal(sync.observe(scroll,true)?.window.type,'scroll');
 assert.deepEqual(model.choices[0].options.map(o=>o.text),index.lines.slice(2,4));
 assert.equal(model.records.at(-1).refs,undefined);
 assert.equal(scriptFields(model.records[1]).controls,'unknown');
 assert.deepEqual(scriptFields(model.records.at(-2)).controls,[{at:3,type:'break'}]);
});

test('RPG Maker actor database names are defaults, never proof of a current MZ speaker',t=>{
 const g=game(t,[...say('こんにちは。','\\N[1]'),...say('私は\\C[2]\\n[1]\\C[0]です。','\\N[1]'),
  ...menu('\\N[1]と行く','一人で行く'),...say('おはよう、\\N[1]。','\\N[1]さん'),
  ...say('主人公。','\\N[2]')],[]);
 const index=g.index(),model=g.read();
 assert.deepEqual(index.lines,['こんにちは。','私は春です。','春と行く','一人で行く','おはよう、春。','主人公。']);
 assert.deepEqual(index.speakers,['春','春','','','春さん','']);
 assert.equal(model?.records[0]?.speakerRef,'N[1]');
 const sync=new ScriptLineSync([model]);
 const fixed=sync.observe('こんにちは。',true);
 assert.equal(fixed?.speaker,undefined);
 assert.deepEqual([fixed.kind,fixed.speakerId,fixed.speakerRef,fixed.speakerDefault],['dialogue','1','N[1]','春']);
 assert.equal(scriptFields(fixed).speaker,'unknown');
 assert.equal(sync.nameOnly('春'),false);
 const renamed=scriptFields(sync.observe('私は葵子です。',true),null,sync);
 assert.equal(renamed.speaker,'葵子');
 const slot=renamed.refs[0];
 assert.deepEqual([slot.ref,slot.defaultValue,slot.value,slot.start,slot.end],['N[1]','春','葵子',2,4]);
 assert.deepEqual(renamed.effects,[{type:'palette',value:'2',start:2,end:4},{type:'palette',value:'0',start:4,end:7}]);
 assert.deepEqual(sync.choiceGroup(['葵子と行く','一人で行く'])?.options.map(o=>o.target),[5,6]);
 assert.equal(scriptFields(sync.observe('おはよう、葵子。',true)).speaker,'葵子さん');
 const unknown=sync.observe('主人公。',true);
 assert.equal(unknown.speakerRef,'N[2]');
 assert.equal(unknown.speakerDefault,undefined);
 assert.equal(scriptFields(new ScriptLineSync([model]).observe('私は春です。')).speaker,'春');
 const {replay}=require('./helpers/hook-replay.cjs');
 const {profileFor}=require('../core/profiles/index.cjs');
 const input=['こんにちは。','私は葵子です。'].map((text,i)=>({t:1000+i*4000,
  m:{type:'hookSource',text:text+'\n',sourceName:'Text',sourceCode:'Text'}}));
 const {events}=replay(input,{profile:profileFor({engine:'rpgmaker'}),model:[model]});
 assert.deepEqual(events.filter(e=>e.hookSource).map(e=>[e.hookSource,e.hookSpeaker,e.hookScriptFields?.speaker]),
  [['こんにちは。','','unknown'],['私は葵子です。','','葵子']]);
 assert.deepEqual(g.index(),index);
});

test('RPG Maker actor-only templates and options keep their original slots and branch indices',t=>{
 const g=game(t,[...say('\\N[1]'),cmd(105,1,true),cmd(405,'\\N[1]が来た。'),...menu('\\N[1]','帰る')],[]);
 const before=g.index(),scene=g.read();
 assert.deepEqual(before.lines,['春','春が来た。','春','帰る']);
 assert.equal(scene?.records[0]?.kind,'template');
 assert.equal(scene.records[0].refs[0].defaultValue,'春');
 assert.equal(scene.records[1].window.type,'scroll');
 const sync=new ScriptLineSync([scene]);
 assert.equal(sync.find('無関係。'),null);
 assert.equal(sync.observe('葵が来た。',true).refs[0].end,1);
 const group=scene.choices[0];
 assert.equal(group.partial,true);
 assert.deepEqual(group.options.map(o=>o.target),[5,6]);
 assert.equal(group.options[0].refs[0].ref,'N[1]');
 assert.deepEqual(g.index(),before);
});

test('MPP variable-only branches retain their target without displacing a visible choice at a direct menu entry',t=>{
 const g=game(t,[...say('選んで。'),...menu('\\V[20]','if(s[3])帰る')],[plugin('MPP_ChoiceEX')]);
 const before=g.index(),scene=g.read();
 assert.ok(scene?.records?.length);
 const sync=new ScriptLineSync([scene]);
 // On loading a save at the menu the preceding line wasn't observed.
 const direct=sync.choiceGroup(['帰る']);
 assert.deepEqual(direct?.options.map(o=>[o.text,o.target]),[['帰る',4]]);
 assert.equal(scene.choices[0].id,scene.name+'@2.1');
 const branch=scene.records.find(r=>r.lineId==='2.0');
 assert.deepEqual([branch.kind,branch.role,branch.refs[0].ref,branch.target,branch.targetKind],
  ['unknown','branch','V[20]',3,'index']);
 assert.equal(branch.choiceGroup,undefined);
 assert.deepEqual(g.index(),before);
});
