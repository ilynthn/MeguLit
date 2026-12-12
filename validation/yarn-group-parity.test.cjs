// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ptr,ref,serialized}=require('./helpers/unity-semantic-assets.cjs');
const yarn=require('../services/original-engines/yarnspinner.cjs');
const clips=[[3,1,{m_Name:'voice_a'}],[4,1,{m_Name:'voice_b'}]];
const types=[
 [114,{_LocaleCode:'string',_stringTable:{keys:['string'],values:['string']},_assetTable:{keys:['string'],values:[ptr]}}],
 [83,{m_Name:'string'}],
];
function table(id,strings,clip=3){
 const keys=Object.keys(strings);
 return [id,0,{_LocaleCode:'ja',_stringTable:{keys,values:Object.values(strings)},
  _assetTable:{keys:keys.slice(0,1),values:[ref(clip)]}}];
}
function game(t,files,objects=[],data){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'yarn-groups-')),root=path.join(dir,'Story_Data');
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.mkdirSync(path.join(root,'StreamingAssets'),{recursive:true});
 fs.mkdirSync(path.join(root,'Managed'));
 fs.writeFileSync(path.join(root,'Managed','YarnSpinner.Unity.dll'),'');
 if(objects.length||data)fs.writeFileSync(path.join(root,'resources.assets'),data??serialized(types,[...objects,...clips]));
 for(const [name,body] of Object.entries(files))fs.writeFileSync(path.join(root,'StreamingAssets',name),body);
 return dir;
}
const read=dir=>yarn.semanticScenes?.(dir)||[];
const body=model=>model?.records.filter(r=>['narration','dialogue'].includes(r.kind));
const source=(...lines)=>['title: Start','---',...lines,'==='].join('\n');

test('Yarn line groups keep alternatives, their indented lines and ordinary player choices separate',t=>{
 const raw=source('<<once>>','    => 春: 朝だ。 <<if $day>>','        静かだ。','    => 春: 夜だ。','<<endonce>>',
  '=> 明日。 <<once if $day>>','=> 来週。','-> 待つ','    <<jump Wait>>','-> 帰る','    <<jump {$end}>>');
 const dir=game(t,{'story.yarn':raw}),[model]=read(dir);
 assert.deepEqual(body(model)?.map(r=>[r.speaker,r.text]),[
  ['春','朝だ。'],[undefined,'静かだ。'],['春','夜だ。'],[undefined,'明日。'],[undefined,'来週。']]);
 const [a,b,c,d,e]=body(model);
 assert.ok(a.selection&&a.selection===b.selection&&b.selection===c.selection);
 assert.ok(e.selection&&d.selection===e.selection&&e.selection!==a.selection);
 assert.deepEqual(a.condition,['once','$day']);
 assert.deepEqual(b.condition,a.condition);
 assert.equal(c.condition,'once');
 assert.equal(d.condition,'once if $day');
 assert.equal(e.conditional,true);
 assert.deepEqual(model.choices.map(g=>g.options.map(o=>[o.text,o.target])),[[['待つ','Wait'],['帰る',undefined]]]);
 assert.deepEqual(model.choices[0].options[1].targetTemplate,{text:'',refs:[{start:0,end:0,ref:'end'}]});
 assert.equal(model.choices[0].after,e.index);
});

test('Yarn when variants and repeated titles across files have independent IDs, jumps keep the group label',t=>{
 const first=source('<<jump Greeting>>')+'\ntitle: Greeting\nwhen: once\n---\n朝だ。\n===';
 const second=source('夕方だ。','<<detour Greeting>>','<<jump {next()}>>')+
  '\ntitle: Greeting\nwhen: $open\nwhen: $day\n---\n夜だ。\n===';
 const dir=game(t,{'a.yarn':first,'b.yarn':second});
 const models=read(dir),records=models.flatMap(m=>m.records);
 assert.deepEqual(records.filter(r=>r.kind==='system').map(r=>[r.command,r.target,r.targetKind]),
  [['jump','Greeting','label'],['detour','Greeting','label'],['jump',undefined,undefined]]);
 assert.equal(new Set(models.map(m=>m.name)).size,4);
 assert.equal(new Set(records.map(r=>r.id)).size,records.length);
 assert.deepEqual(records.filter(r=>r.conditional).map(r=>[r.selection,r.condition]),
  [['Greeting','once'],['Greeting',['$open','$day']]]);
 assert.deepEqual(yarn.scenes(dir).map(s=>[s.name,yarn.parse(s.read()).lines]),
  [['Greeting',['朝だ。']],['Start',['夕方だ。']],['Greeting',['夜だ。']]]);
});

test('Yarn shadow sources reuse Japanese text and AudioClip, and a condition may touch the line hashtag',t=>{
 const raw=source('Aya: Morning #line:main','Aya: Morning #other #shadow:main // note',
  '-> Home <<if $done>>#line:home','    <<jump 終章>>');
 const ja=table(20,{'line:main':'綾: 朝よ。','line:home':'帰る'});
 const dir=game(t,{'story.yarn':raw},[ja]);
 const [model]=read(dir);
 assert.deepEqual(body(model)?.map(r=>[r.key,r.speaker,r.text,r.voice]),
  Array(2).fill(['line:main','綾','朝よ。','voice_a']));
 assert.notEqual(body(model)[0].id,body(model)[1].id);
 assert.deepEqual(model.choices[0].options,[{text:'帰る',target:'終章',targetKind:'label',condition:'$done',conditional:true}]);
 assert.deepEqual(yarn.parse(yarn.scenes(dir)[0].read()).lines,['朝よ。','Morning','Home <<if $done>>#line:home']);
});

test('Yarn pauses, pages and slots keep their actual order alongside TMP colours, ruby and escaped hashtags',t=>{
 const raw=source('秋: <color=#FF8800><ruby=そら>空</ruby></color><page>[pause=50/]{$name}と[pause=20/]<page>海。\\#1',
  '略号\\: [nomarkup][pause=200/][/nomarkup]','{$name}');
 const dir=game(t,{'story.yarn':raw});
 const [model]=read(dir),r=body(model)?.[0];
 assert.equal(r?.text,'空と海。#1');
 assert.deepEqual(r.controls,[{type:'page',at:1,beforeRef:true},{type:'pause',at:1,value:'50',beforeRef:true},
  {type:'pause',at:2,value:'20'},{type:'page',at:2}]);
 assert.deepEqual(r.colors,[{start:0,end:1,color:'#ff8800'}]);
 assert.deepEqual(r.readings,[{start:0,end:1,reading:'そら'}]);
 assert.deepEqual(r.refs,[{start:1,end:1,ref:'name'}]);
 assert.equal(body(model)[1].text,'略号: [pause=200/]');
 assert.equal(model.records.at(-1).kind,'template');
 assert.deepEqual(model.records.at(-1).refs,[{start:0,end:0,ref:'name'}]);
});

test('Yarn localized source counts blank keys as misses and shadow reuse only once in the majority check',t=>{
 const raw=source('Morning #line:main','Morning #shadow:main','Afternoon #line:blank');
 const ja=table(20,{'line:main':'朝よ。','line:blank':''});
 const dir=game(t,{'story.yarn':raw},[ja]);
 assert.deepEqual(read(dir).map(m=>m.name),[]);
 // A separate positive control ensures the test also detects a disabled semantic reader.
 const ok=game(t,{'story.yarn':raw},[table(20,{'line:main':'朝よ。','line:blank':'昼だ。'})]);
 assert.deepEqual(body(read(ok)[0])?.map(r=>r.text),['朝よ。','朝よ。','昼だ。']);
});

test('Yarn source variables follow reordered translation slots without inventing a name for expression results',t=>{
 const raw=source('{$名前}: From {$from} to {$dest} #line:trip','Time {clock()} {$who} #line:time',
  '-> {$way} <<if $open>>#line:exit','    帰った。');
 const ja=table(20,{'line:trip':'{0}: {2}へ、{1}から。','line:time':'{1}へ、{0}時の鐘。','line:exit':'{0}'});
 const dir=game(t,{'story.yarn':raw},[ja]);
 const [model]=read(dir);
 assert.equal(body(model)?.[0].speakerRef,'名前');
 const [trip,time,next]=body(model);
 assert.deepEqual(trip.refs,[{start:0,end:0,ref:'dest'},{start:2,end:2,ref:'from'}]);
 assert.deepEqual(time.refs,[{start:0,end:0,ref:'who'},{start:2,end:2,ref:'0'}]);
 assert.equal(next.condition,'$open');
 assert.deepEqual(model.choices[0].options[0].refs,[{start:0,end:0,ref:'way'}]);
 assert.equal(model.choices[0].partial,true);
 const scripts=require('../services/script-model.cjs');
 const [cached]=scripts.read(dir,path.join(dir,'Story.exe'),'yarnspinner');
 const {scriptFields}=require('../core/script-line-sync.cjs');
 assert.equal(scriptFields(body(cached)[0]).speakerRef,'名前');
 assert.equal(scriptFields(body(cached)[2]).condition,'$open');
});

test('Yarn loose source with conflicting same-locale tables cannot guess the owning project',t=>{
 const raw=source('Spring #line:main'),a=table(20,{'line:main':'春の朝だ。'}),b=table(21,{'line:main':'夏の夜だ。'},4);
 const dir=game(t,{'story.yarn':raw},[a,b]);
 assert.equal(read(dir).length,0);
 assert.deepEqual(yarn.parse(yarn.scenes(dir)[0].read()).lines,['春の朝だ。']);
 const ok=game(t,{'story.yarn':raw},[a]);
 assert.equal(body(read(ok)[0])?.[0].voice,'voice_a');
});

function bundle(asset){
 const info=Buffer.alloc(54);
 info.writeUInt32BE(1,16);
 info.writeUInt32BE(asset.length,20);
 info.writeUInt32BE(asset.length,24);
 info.writeUInt32BE(1,30);
 info.writeBigUInt64BE(BigInt(asset.length),42);
 info.writeUInt32BE(4,50);
 const index=Buffer.concat([info,Buffer.from('CAB-locale\0')]);
 const header=Buffer.concat([Buffer.from('UnityFS\0'),Buffer.from([0,0,0,8]),Buffer.from('5.x.x\0'+'2022.3.17f1\0'),Buffer.alloc(20)]);
 const align=n=>Math.ceil(n/16)*16;
 const start=align(header.length),offset=align(start+index.length);
 header.writeBigUInt64BE(BigInt(offset+asset.length),header.length-20);
 header.writeUInt32BE(index.length,header.length-12);
 header.writeUInt32BE(index.length,header.length-8);
 header.writeUInt32BE(0x200,header.length-4);
 const bytes=Buffer.alloc(offset+asset.length);
 header.copy(bytes);index.copy(bytes,start);asset.copy(bytes,offset);
 return bytes;
}
test('Yarn revisits semantic sources when a localized bundle appears after an unlocalized source read',t=>{
 const dir=game(t,{'story.yarn':source('Yuki: Hey #line:a')});
 const file=path.join(dir,'Story_Data','StreamingAssets','ja.bundle');
 assert.equal(body(read(dir)[0])?.[0].text,'Hey');
 const baseline=yarn.sources(dir);
 fs.writeFileSync(file,bundle(serialized(types,[table(20,{'line:a':'雪: こんにちは。'}),...clips])));
 assert.ok(yarn.semanticSources(dir).includes(file));
 assert.deepEqual(body(read(dir)[0]).map(r=>[r.speaker,r.text,r.voice]),[['雪','こんにちは。','voice_a']]);
 assert.deepEqual(yarn.sources(dir),baseline);
 fs.unlinkSync(file);
 assert.equal(body(read(dir)[0])[0].text,'Hey');
});

// Only the public protobuf fields used in each regression. V2 encodes
// operands under the opcode, v3 puts each operation in its own wire field.
function uint(n){
 const out=[];
 while(n>=128){out.push(128|(n&127));n>>>=7;}
 return Buffer.from([...out,n]);
}
const num=(key,n)=>Buffer.concat([uint(key<<3),uint(n)]);
function field(key,...values){
 const body=Buffer.concat(values.map(v=>Buffer.from(v)));
 return Buffer.concat([uint((key<<3)|2),uint(body.length),body]);
}
const node=(...code)=>field(2,field(1,'Start'),field(2,field(1,'Start'),...code));
const two=(op,literal)=>field(2,num(1,op),...(literal?[field(2,field(1,literal))]:[]));
const three=(op,...data)=>field(7,field(op,...data));
const header=(key,value)=>field(6,field(1,key),field(2,value));

test('Yarn 2 RUN_NODE needs an adjacent literal with no other entry, never a variable or a stale push',t=>{
 const compiled=node(two(2,'line:a'),two(6,'Intro'),two(16),two(6,'Wrong'),two(13,'$next'),two(16),
  two(6,'Ambiguous'),two(16),field(3,field(1,'OtherEntry'),num(2,7)));
 const dir=game(t,{'program.yarnc':compiled},[table(20,{'line:a':'明日だ。'})]);
 const [model]=read(dir);
 assert.deepEqual(model?.records.filter(r=>r.command).map(r=>[r.command,r.target,r.targetKind]),
  [['jump','Intro','label'],['jump',undefined,undefined],['jump',undefined,undefined]]);
 assert.equal(body(model)[0].voice,'voice_a');
 assert.deepEqual(yarn.parse(yarn.scenes(dir)[0].read()).lines,['明日だ。']);
});

test('Yarn 3 saliency candidates attach to their addressed instructions, without creating a player menu',t=>{
 const compiled=node(three(21,field(1,'line:a'),num(3,4)),three(21,field(1,'line:b'),num(3,7)),
  three(23),three(2),three(11),three(3,field(1,'line:a')),three(1,num(1,8)),three(3,field(1,'line:b')),
  three(3,field(1,'line:a')),three(16,field(1,'Garden')),three(18,field(1,'Door')),three(17),three(19));
 const dir=game(t,{'program.yarnc':compiled},[table(20,{'line:a':'青い。','line:b':'黄色い。'})]);
 const [model]=read(dir);
 assert.deepEqual(body(model)?.map(r=>[r.text,r.conditional]),[['青い。',true],['黄色い。',true],['青い。',undefined]]);
 assert.ok(body(model)[0].selection&&body(model)[0].selection===body(model)[1].selection);
 assert.deepEqual(model.choices,[]);
 assert.deepEqual(model.records.filter(r=>r.command).map(r=>[r.command,r.target]),
  [['jump','Garden'],['detour','Door'],['jump',undefined],['detour',undefined]]);
});

function modern(t,stripped,metadata,loose){
 const common={m_GameObject:ptr,m_Enabled:'int',m_Script:ptr,m_Name:'string'};
 const script={m_GameObject:ref(0),m_Enabled:1,m_Script:ref(50,1)};
 const schema=[
  [114,{...common,compiledYarnProgram:['UInt8'],baseLocalization:ptr,localizations:{m_keys:['string'],m_values:[ptr]},
   lineMetadata:{_lineMetadata:{m_keys:['string'],m_values:['string']}},localizationType:'int'}],
  [114,{...common,entries:{m_keys:['string'],m_values:[{localizedString:'string',localizedAsset:ptr}]},
   _containsLocalizedAssets:'int',_usesAddressableAssets:'int'}],
  [83,{m_Name:'string'}],
 ];
 const compiledYarnProgram=node(header('$Yarn.Internal.NodeGroup','Chapter'),
  header('$Yarn.Internal.ContentSaliencyVariables','$Yarn.Internal.Chapter.Start.Condition.0'),
  three(3,field(1,'line:origin')),three(3,field(1,'line:indirect')));
 const project=[5,0,{...script,m_Name:'Novel',compiledYarnProgram,baseLocalization:ref(7),
  localizations:{m_keys:['ja'],m_values:[ref(7)]},lineMetadata:{_lineMetadata:metadata},localizationType:0}];
 const loc=[7,1,{...script,m_Name:'ja',entries:{m_keys:['line:origin'],
  m_values:[{localizedString:'雪: 帰ろう。',localizedAsset:ref(8)}]},_containsLocalizedAssets:1,_usesAddressableAssets:0}];
 return game(t,loose?{'story.yarn':loose}:{},[],serialized(schema,[project,loc,[8,2,{m_Name:'yuki_a'}]],{stripped}));
}
for(const stripped of [false,true])test('Yarn 3 project shadow metadata binds source text and audio, stripped='+stripped,t=>{
 const dir=modern(t,stripped,{m_keys:['line:indirect'],m_values:['mood:sad shadow:origin']});
 const models=read(dir),[model]=models;
 assert.deepEqual(body(model)?.map(r=>[r.key,r.text,r.speaker,r.voice,r.selection,r.conditional,r.condition]),
  Array(2).fill(['line:origin','帰ろう。','雪','yuki_a','Chapter',true,undefined]));
 assert.equal(new Set(body(model).map(r=>r.id)).size,2);
 const bad=modern(t,stripped,{m_keys:['line:indirect','line:indirect'],m_values:['shadow:origin','shadow:elsewhere']});
 assert.deepEqual(read(bad),[]);
 const cyclic=modern(t,stripped,{m_keys:['line:indirect','line:origin'],m_values:['shadow:origin','shadow:indirect']});
 assert.deepEqual(read(cyclic),[]);
 const edited=modern(t,stripped,{m_keys:[],m_values:[]},source('Yuki: Hey #shadow:origin'));
 assert.deepEqual(body(read(edited)[0])?.map(r=>[r.speaker,r.text,r.voice]),[['雪','帰ろう。','yuki_a']]);
});
