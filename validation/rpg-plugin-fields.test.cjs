// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const test=require('node:test'),assert=require('node:assert/strict');
const rpg=require('../services/original-engines/rpgmaker.cjs');
const {scriptFields}=require('../core/script-line-sync.cjs');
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
 assert.deepEqual(m?.records.map(r=>r.text),['春','花星と空。終','？？？','旅。','窓だ。']);
 const [,row,,second,last]=m.records;
 assert.equal(row.speakerId,'1');assert.equal(row.speaker,'春');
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
 const {ScriptLineSync}=require('../core/script-line-sync.cjs');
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
