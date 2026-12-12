// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const api=require('../services/original-engines/webbundle.cjs');
const {ScriptLineSync,scriptFields,isBody}=require('../core/script-line-sync.cjs');
const webgal=api.KINDS.webgal;
const read=(...lines)=>webgal(lines.join('\n'),'game/scene/start.txt',{fields:true});

test('WebGAL renders marked spans at displayed UTF-16 offsets and keeps escaped separators and literal HTML',()=>{
 const scene=read('春:🌸[花](はな)と[雪](ruby=ゆき style=color~#B5495B\\;font-size~18px\\; style-alltext=font-style~italic\\;font-weight~bold\\;)|尾\\|声\\;! -fontSize=large; 注釈',
  'say:時刻\\:正午で -5度。;','<b>字</b>\\,\\.;',':風\\;静か[空](style=color:#abc\\;text-decoration:underline\\;);');
 assert.equal(scene.records?.[1].text,'🌸花と雪\n尾|声;!');
 const [first,second,literal,last]=scene.records.filter(isBody);
 assert.equal(first.size,'large');
 assert.deepEqual(first.readings,[{start:2,end:3,reading:'はな'},{start:4,end:5,reading:'ゆき'}]);
 assert.deepEqual(first.colors,[{start:4,end:5,color:'#b5495b'}]);
 assert.deepEqual(first.effects.map(e=>[e.start,e.end,e.type,e.value]),[
  [4,5,'italic','true'],[4,5,'bold','true'],[4,5,'size','18px']]);
 assert.deepEqual(scriptFields(first).controls,[{at:5,type:'break'}]);
 assert.equal(second.speaker,'春');
 assert.equal(second.text,'時刻:正午で -5度。');
 assert.equal(second.size,undefined);
 assert.equal(literal.text,'<b>字</b>,.');
 assert.equal(literal.effects,undefined);
 assert.equal(last.text,'風;静か空');
 assert.deepEqual(last.colors,[{start:4,end:5,color:'#aabbcc'}]);
 assert.equal(last.effects[0].type,'underline');
});

test('WebGAL concatenation appends rendered segments without reinterpreting ruby, audio, or history flags',()=>{
 const scene=read('春:🌸[花](はな) -notend -vocal=spring rain.ogg -volume=50 -figureId=hero;',
  'wait:120 -nobreak;','changeFigure:立ち絵.png -next;',
  'say:と[雨](style=color:#66327C\\; ruby=あめ) -concat -s 2.opus -left;','say:おしまい。 -clear;');
 assert.equal(scene.records?.[1].backlog,false);
 const [,a,wait,,b,c]=scene.records;
 assert.equal(a.voice,'spring rain.ogg');
 assert.deepEqual(a.voiceTracks,[{voice:a.voice,at:0,volumePercent:50,figureId:'hero'}]);
 assert.equal(scriptFields(a).voiceOwner,'unknown');
 assert.deepEqual(a.controls,[{type:'noWait',at:3}]);
 assert.equal(wait.kind,'system');
 assert.deepEqual(wait.controls,[{type:'pause',at:0,value:'120ms',nobreak:true}]);
 assert.equal(b.text,'🌸花と雨');
 assert.equal(b.speaker,'春');
 assert.deepEqual(b.readings,[{start:2,end:3,reading:'はな'},{start:4,end:5,reading:'あめ'}]);
 assert.deepEqual(b.colors,[{start:4,end:5,color:'#66327c'}]);
 assert.equal(b.pageControl,'concat');
 assert.equal(b.backlog,true);
 assert.equal(b.voice,'s 2.opus');
 assert.deepEqual(b.voiceTracks,[{voice:b.voice,at:3,figurePosition:'left'}]);
 for(const k of ['voiceOwner','window','read'])assert.equal(scriptFields(b)[k],'unknown');
 assert.equal(c.kind,'narration');
 assert.equal(c.speaker,undefined);
 assert.equal(c.controls,undefined);
});

test('WebGAL choice prefixes distinguish visibility, enablement and unresolved targets, independent of preview defaults',()=>{
 const scene=read('春:どこに行こう。;',
  'choose:(score>0)[ticket]->泉\\:湖へ:lake',
  '  |[key]->森\\|奥へ:{map}.txt',
  '  |{hero}の家:home',
  '  -defaultChoose=2 -when=score > -5;',
  'label:lake;','jumpLabel:exit -when=ok;','label:home;','callScene:room.txt;',
  'changeScene:{next}.txt;','label:exit;','return;');
 assert.equal(scene.choices?.[0].options[0].text,'泉:湖へ');
 const [menu]=scene.choices,[a,b,c]=menu.options;
 assert.equal(menu.after,1);
 assert.deepEqual(a.condition,{when:'score > -5',show:'score>0'});
 assert.equal(a.enabledWhen,'ticket');
 assert.equal(a.conditional,true);
 assert.equal(a.target,'lake');
 assert.equal(a.targetKind,'label');
 assert.equal(a.selection,undefined);
 assert.equal(b.text,'森|奥へ');
 assert.equal(b.enabledWhen,'key');
 assert.equal(b.condition,'score > -5');
 assert.equal(b.target,undefined);
 assert.equal(b.targetKind,undefined);
 assert.deepEqual(b.targetTemplate,{text:'.txt',refs:[{start:0,end:0,ref:'map'}]});
 assert.deepEqual(c.refs,[{start:0,end:0,ref:'hero'}]);
 assert.equal(menu.partial,true);
 const branches=scene.records.filter(r=>r.role==='branch');
 assert.deepEqual(branches.map(r=>r.command),['jumpLabel','callScene','changeScene','return']);
 assert.equal(branches[0].condition,'ok');
 assert.equal(branches[0].target,'exit');
 assert.equal(branches[1].target,'room.txt');
 assert.equal(branches[2].targetTemplate.refs[0].ref,'next');
 assert.equal(branches.some(isBody),false);
});

test('WebGAL static names survive identical local routes, and disagreement, dynamic jumps and calls drop stale state',()=>{
 const scene=read('filmMode:on;','setTextbox:hide;','春:星の夜。;','choose:道A:a|道B:b;',
  'label:a;','月が出る。;','jumpLabel:join;','label:b;','森の中。;','label:join;',
  '帰ろう。;','夏:隣にいるよ。 -when=sunny;','通り過ぎた。;','callScene:bridge.txt;','戻った。;',
  '秋:風。;','label:loop;','冬:雲。;','jumpLabel:loop -when=again;','夕焼けだ。;');
 assert.deepEqual(scene.records?.[1].window,{type:'film',hidden:true});
 const lines=scene.records.filter(isBody);
 assert.deepEqual(lines.map(r=>r.speaker),['春','春','春','春','夏',undefined,undefined,'秋','冬','冬']);
 assert.equal(lines[4].condition,'sunny');
 assert.equal(lines[5].kind,'unknown');
 assert.equal(lines[5].role,'body');
 assert.equal(lines.slice(1).some(r=>r.window),false);
 const jump=read('秋:雨。;','jumpLabel:{route};','label:sky;','夜が明けた。;');
 assert.equal(jump.records.at(-1).speaker,undefined);
 const conflict=read('春:一人。;','choose:道A:a|道B:b;','label:a;','夏:二人。;','jumpLabel:end;',
  'label:b;','春:三人。;','label:end;','残った。;');
 assert.equal(conflict.records.at(-1).kind,'unknown');
});

test('WebGAL retains interpolation slots but never evaluates variables, styles or voice templates',()=>{
 const scene=read('setVar:name=春;','{name}:「私は{name}と[雪](ゆき)」 -vocal={voice}.ogg;',
  'say:「ぼくは{other}」 -speaker={name}さん;','？？？:「{name}だよ」;',
  ':\\{name\\}は字面です。;','say:{notice} -clear;','say:空 -audio.ogg -vocal=other.ogg -volume=120;');
 assert.equal(scene.records?.[1].speakerRef,'name');
 const [set,first,second,,masked,literal,template,last]=scene.records;
 assert.equal(set.kind,'system');
 assert.equal(set.setExpression,'name=春');
 assert.equal(first.voice,undefined);
 assert.equal(scriptFields(first).speaker,'unknown');
 const seen=new ScriptLineSync([scene]).observe('「私は夏樹と雪」');
 assert.equal(scriptFields(seen).speaker,'夏樹');
 assert.deepEqual(seen.readings,[{start:6,end:7,reading:'ゆき'}]);
 assert.deepEqual(second.speakerTemplate,{text:'さん',refs:[{start:0,end:0,ref:'name'}]});
 assert.equal(scriptFields(second).speaker,'unknown');
 assert.equal(scriptFields(masked).hiddenName,true);
 assert.equal(literal.text,'{name}は字面です。');
 assert.equal(literal.refs,undefined);
 assert.equal(template.kind,'template');
 assert.equal(last.voice,'audio.ogg');
 assert.equal(last.voiceTracks[0].volumePercent,100);
});

test('WebGAL full-screen intro, window switches, pauses and non-dialogue commands are not speakers or ordinary text',()=>{
 const scene=read('intro:第一章|雨\\|朝 -fontSize=small -fontColor=rgba(48,135,206,1) -delayTime=700 -hold;',
  'intro:画面|切替 -userForward;','character:衣装;','changeFigureDiff:表情;','callSteam:実績;',
  'playEffect:声.ogg;','setTextbox:show;','春:さあ、\\','  始めよう -center;',
  'setTextbox:hide -when=flag;','filmMode:none;',':空を見た。;','say:none -clear;','wait:{duration};');
 assert.equal(scene.records?.[0].role,'intro');
 const [first,second,,line,sky,clear,wait]=scene.records;
 assert.deepEqual(first.window,{type:'fullscreen'});
 assert.equal(first.text,'第一章\n雨|朝');
 assert.equal(first.color,'#3087ce');
 assert.equal(first.size,'small');
 assert.deepEqual(first.controls,[{type:'pause',at:4,value:'700ms'},{type:'wait',at:7}]);
 assert.deepEqual(second.controls,[{type:'wait',at:3},{type:'wait',at:5}]);
 assert.deepEqual(scene.records.filter(isBody).map(r=>r.text),['さあ、始めよう','空を見た。']);
 assert.equal(line.lineId,7);
 assert.deepEqual(line.window,{hidden:false});
 assert.equal(line.voice,undefined);
 assert.equal(sky.window,undefined);
 assert.equal(clear.controls[0].type,'clear');
 assert.equal(wait.controls[0].valueTemplate.refs[0].ref,'duration');
});

test('WebGAL dynamic flags and writes invalidate dependent fields without removing authored lines',()=>{
 const scene=read('say:一人目は{name}ですよ。 -speaker={name};','setVar:name=夏;','二行目は{name}です。;',
  '秋:続き。 -notend={instant};','say:保留。 -clear={clearName};','say:別の話だ。 -future=x;',
  'intro:第一行|{name}と会う -userForward;','wait:10;','say:温度は -5。 -when=score >= -10;',
  'say:天気は[空](style=color~var) -next;');
 assert.equal(scene.records?.[0].speakerRef,'name');
 const [first,changed,named,clear,unknown,weather,last]=scene.records.filter(isBody);
 assert.equal(first.speakerRef,'name');
 assert.equal(changed.kind,'unknown');
 assert.equal(changed.speakerRef,undefined);
 assert.equal(scriptFields(named).backlog,'unknown');
 assert.equal(clear.speaker,undefined);
 assert.equal(unknown.text,'別の話だ。 -future=x');
 assert.equal(scene.records.find(r=>r.role==='intro').controls[0].beforeRef,true);
 assert.equal(weather.text,'温度は -5。');
 assert.equal(weather.condition,'score >= -10');
 assert.equal(last.colors,undefined);
 assert.deepEqual(last.controls,[{type:'next',at:0}]);
});

test('WebGAL input prompt and button belong to UI, never to a speaker or to stored user input',()=>{
 const scene=read('春:どうした -notend;',
  'getUserInput:name -title={user}の名前 -buttonText=決定 -defaultValue=仮名 -rule=.+ -ruleText=入力して;',
  'showVars;','見えた。 -concat;','say:その -title=音。;');
 assert.equal(scene.records?.[2].role,'prompt');
 const [,first,prompt,button,next,last]=scene.records;
 assert.deepEqual([prompt.kind,prompt.text,prompt.refs[0].ref],['ui','の名前','user']);
 assert.deepEqual([button.kind,button.role,button.text],['ui','button','決定']);
 assert.equal(first.backlog,false);
 assert.equal(next.speaker,undefined);
 assert.equal(next.text,'見えた。');
 assert.equal(last.text,'その -title=音。');
 assert.equal(scene.records.filter(isBody).length,3);
});

test('WebGAL explicit read opens all authored languages while automatic binding keeps the original index and cache',async t=>{
 const raw='say:気温は -5度。 -speaker=葵 -vocal=voice 2.ogg;\nHello there -three words.ogg;\nchoose:English:a.txt|日本語:b.txt;';
 const name='game/scene/start.txt';
 assert.equal(webgal(raw,name,{fields:true}).records?.filter(isBody).length,2);
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'webgal-offline-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'demo'),file=path.join(dir,name),exe=path.join(dir,'game.exe');
 fs.mkdirSync(path.dirname(file),{recursive:true});
 fs.writeFileSync(file,raw);
 const reader=api.engines.webgal,scripts=require('../services/script-model.cjs');
 const index=reader.parse(reader.scenes(dir)[0].read());
 assert.deepEqual(index.lines,['気温は -5度。','日本語']);
 assert.deepEqual(index.speakers,['葵','']);
 assert.deepEqual(index.voices,['voice 2',null]);
 assert.deepEqual(reader.semanticSources(dir,root,{fields:true}),reader.semanticSources(dir));
 const detailed=scripts.read(root,exe,'webgal')[0];
 assert.deepEqual(detailed.records.filter(isBody).map(r=>[r.text,r.speaker,r.voice]),
  [['気温は -5度。','葵','voice 2.ogg'],['Hello there','葵','three words.ogg']]);
 assert.deepEqual(detailed.choices[0].options.map(o=>o.target),['a.txt','b.txt']);
 const hooks={setScriptModel(model){this.model=model;}};
 await scripts.bind(hooks,root,exe,{engine:'webgal',source:{scriptSemantics:true}});
 assert.deepEqual(hooks.model,reader.semanticScenes(dir));
 assert.deepEqual(hooks.model,reader.semanticScenes(dir,root,{fields:true,live:true}));
 assert.deepEqual(hooks.model[0].records.filter(isBody).map(r=>[r.text,r.voice]),[['気温は -5度。','voice 2']]);
 assert.deepEqual(scripts.read(root,exe,'webgal')[0],detailed);
 assert.equal(fs.readdirSync(path.join(root,'cache','script-model')).length,2);
});

test('WebGAL command names are exact in scripts even when a speaker is named Wait, End or Choose',()=>{
 const raw=['Wait:待って。;','wait:30;','Choose:どちらか。;','End:終わらない。;',
  'Say:ここから。;','say:もう少し。;','end;'];
 const scene=read(...raw);
 const spoken=scene.records?.filter(isBody).map(row=>[row.speaker,row.text])||
  scene.lines.map((text,i)=>[scene.speakers?.[i],text]);
 assert.deepEqual(spoken,[
  ['Wait','待って。'],['Choose','どちらか。'],['End','終わらない。'],['Say','ここから。'],['Say','もう少し。'],
 ]);
 assert.deepEqual(scene.records.filter(r=>r.kind==='system').map(r=>r.command),['wait','end']);
 assert.equal(scene.choices.length,0);
 assert.deepEqual(webgal(raw[0]).lines,[]);
});

test('WebGAL explicit reads include a newly added nested scene and forget removed sources',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'webgal-reload-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'project'),folder=path.join(dir,'game','scene','branch');
 fs.mkdirSync(folder,{recursive:true});
 const start=path.join(dir,'game','scene','start.txt'),extra=path.join(folder,'other.txt');
 fs.writeFileSync(start,'春:ここから。;');
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'test.exe');
 const reader=api.engines.webgal;
 const files=()=>[...(reader.semanticSources||reader.sources)(dir,root,{fields:true})].sort();
 const read=()=>reader.semanticScenes?
  scripts.read(root,exe,'webgal')?.flatMap(m=>m.records.filter(isBody).map(r=>r.text)).sort():
  reader.scenes(dir).flatMap(s=>reader.parse(s.read()).lines).sort();
 assert.deepEqual(files(),[start]);
 assert.deepEqual(read(),['ここから。']);
 fs.writeFileSync(extra,'夏:進もう。;');
 assert.deepEqual(files(),[start,extra].sort());
 assert.deepEqual(read(),['ここから。','進もう。']);
 fs.unlinkSync(extra);
 assert.deepEqual(files(),[start]);
 assert.deepEqual(read(),['ここから。']);
});

test('reference styles in WebGAL exclude neighboring ruby and keep one span when the substitution is inside a phrase',()=>{
 const scene=read('say:[{name}](style=color~#a3b\\;font-style~italic\\;)[春](はる)へ。',
  'say:[朝{day}時](style=color~#123456\\;font-weight~bold\\;)になった。;');
 const sync=new ScriptLineSync([scene]);
 const a=scriptFields?.(sync.observe('🌸 夏春へ。'));
 assert.deepEqual(a?.colors,[{start:0,end:4,color:'#aa33bb'}]);
 assert.deepEqual(a.effects,[{start:0,end:4,type:'italic',value:'true'}]);
 assert.deepEqual(a.readings,[{start:4,end:5,reading:'はる'}]);
 const b=scriptFields(sync.observe('朝11時になった。'));
 assert.deepEqual(b.colors,[{start:0,end:4,color:'#123456'}]);
 assert.deepEqual(b.effects,[{start:0,end:4,type:'bold',value:'true'}]);
});

test('WebGAL index and live records strip recognised display flags without swallowing negative text',()=>{
 const raw=['春:こんにちは -fontColor=#ff0000 -clear;',
  'say:気温は -5度だった。 -speaker=夏 -vocal=a.ogg -backgroundColor=blue -right13;',
  'say:今日は -5 -when=temp > -10 -delayTime=70;',
  'say:この -future=字面 -userForward -nobreak;',
  'intro:第一章|始まり -backgroundImage=night.png -left14;',
  'choose:進む:route|戻る:back -defaultChoose=2;',
  '秋:雨です。 -rain.opus -fontColor=#ff2222;'].join('\n');
 const expected=['こんにちは','気温は -5度だった。','今日は -5','この -future=字面','第一章','始まり','進む','戻る','雨です。'];
 const index=webgal(raw);
 assert.deepEqual(index.lines,expected);
 assert.equal(index.speakers[1],'夏');
 assert.equal(index.voices[1],'a');
 assert.equal(index.voices.at(-1),'rain');
 for(const opts of [undefined,{live:true,fields:true}]){
  const live=webgal(raw,'scene.txt',opts);
  assert.deepEqual(live.records.filter(r=>isBody(r)||r.kind==='choice').map(r=>r.text),expected);
  assert.deepEqual(live.choices[0].options.map(o=>o.target),['route','back']);
  assert.equal(new ScriptLineSync([live]).observe(expected[1]).speaker,'夏');
 }
});
