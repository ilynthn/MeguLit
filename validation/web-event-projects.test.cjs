// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const F=require('./helpers/engine-fixtures-bundled.cjs');
const {engines,entries}=require('../services/original-engines/webbundle.cjs');
const scripts=require('../services/script-model.cjs');
const game=(t,files)=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'web-project-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 F.writeTree(dir,files);return dir;
};
const yarn=JSON.stringify([
 {title:'Dock',body:'<<avatar "立ち絵">> [b]海[/b]の風。\n<<if $open>>\n[[行く|Town ]] [[止まる | Dock]]\n<<endif>>'},
 {title:'Town',body:'<<set $x = "設定">>\n[color=#e90b0b]雪[/color]だ。'},
]);
const project={
 gdVersion:{major:5},resources:{resources:[{kind:'json',name:'talk',file:'dialogue/npc.json'},{kind:'json',name:'unused',file:'unused.json'}]},
 layouts:[{name:'編集用場面',events:[{type:'BuiltinCommonInstructions::Standard',actions:[
  {type:{value:'DialogueTree::LoadDialogueFromJsonFile'},parameters:['','talk']},
 ]}]}],
};
test('GDevelop editor events select declared JSON resources and preserve Yarn option groups and conditions',t=>{
 const dir=game(t,{'project.json':JSON.stringify(project),'dialogue/npc.json':yarn,
  'unused.json':JSON.stringify([{title:'Other',body:'対象外'}])});
 const models=engines.gdevelop.semanticScenes?.(dir)||[];
 assert.deepEqual(models.map(m=>m.records.map(r=>r.text)),[['海の風。','行く','止まる'],['雪だ。']]);
 assert.deepEqual(models[0].choices[0].options.map(o=>[o.targetKind,o.target,o.condition]),[['label','Town','$open'],['label','Dock','$open']]);
 assert.deepEqual(models[0].records[0].effects,[{type:'bold',value:'true',start:0,end:1}]);
 assert.equal(models[0].records[0].speaker,undefined);
 assert.equal(models[1].records[0].colors[0].color,'#e90b0b');
 assert.deepEqual(engines.gdevelop.semanticSources(dir).map(f=>path.basename(f)).sort(),['npc.json','project.json']);
});
test('GDevelop bundled loadFromJsonFile only accepts literal calls and never executes project code',t=>{
 const data='gdjs.projectData = '+JSON.stringify({...project,layouts:[]})+';gdjs.runtimeGameOptions={};';
 const code='// gdjs.dialogueTree.loadFromJsonFile(runtimeScene,"unused","");\n'+
  'gdjs.dialogueTree.loadFromJsonFile(runtimeScene, "talk", "Dock");\n'+
  'gdjs.dialogueTree.loadFromJsonFile(runtimeScene, variable, ""); throw Error("do not run");';
 const dir=game(t,{'resources/app.asar':F.asar({'data.js':data,'code0.js':code,'dialogue/npc.json':yarn,'unused.json':yarn})});
 const models=engines.gdevelop.semanticScenes?.(dir)||[];
 assert.equal(models.length,2);
 assert.equal(models[0].records[0].text,'海の風。');
 assert.deepEqual(engines.gdevelop.semanticSources(dir).map(f=>path.basename(f)),['app.asar']);
});
test('GDevelop condition comparisons and waits are script controls, and a command-only node has no dialogue',t=>{
 const nodes=[{title:'null',body:'<<wait 300>>'},{title:'Gate',body:[
  '<<if $x > 2>>[b]夜[/b]だ<<wait 150>>。<<endif>>',
  '<<if $x < 5>>','[[開ける|Gate]]','<<else>>','[[後で|Exit]]','<<endif>>',
 ].join('\n')}];
 const dir=game(t,{'project.json':JSON.stringify(project),'dialogue/npc.json':JSON.stringify(nodes)});
 const models=engines.gdevelop.semanticScenes?.(dir)||[];
 assert.equal(models.length,1);
 const [row]=models[0].records;
 assert.equal(row.text,'夜だ。');
 assert.equal(row.condition,'$x > 2');
 assert.deepEqual(row.controls,[{type:'pause',at:2,value:'150ms',conditional:true}]);
 assert.deepEqual(models[0].choices[0].options.map(o=>[o.text,o.condition,o.conditional]),[['開ける','$x < 5',true],['後で',undefined,true]]);
});
const ink=JSON.stringify({inkVersion:21,root:['^星空だ。','\n','ev','str','^進む','/str','/ev',{'*':'road',flg:20},'done',{road:['^明けた。','\n',null]}]});
test('Construct 3 only imports Ink JSON consumed by a literal Story constructor',t=>{
 const code=[
  'runtime.objects.Label.getFirstInstance().text = "設定項目";',
  'const extra = await runtime.assets.fetchJson("unused.ink.json");',
  'const data = await runtime.assets.fetchJson("story.ink.json");',
  'const story = new inkjs.Story(data);',
  '/* new inkjs.Story(extra); */',
  'throw Error("not for evaluation");',
 ].join('\n');
 const dir=game(t,{'scripts/c3runtime.js':'//','scripts/main.js':code,'story.ink.json':ink,'unused.ink.json':ink,'data.json':'{"project":["タイトル"]}'});
 const models=engines.construct.semanticScenes?.(dir)||[];
 assert.deepEqual(models.flatMap(m=>m.records.map(r=>r.text)),['星空だ。','進む','明けた。']);
 assert.equal(models[0].choices[0].options[0].target,'road');
 assert.ok(!engines.construct.semanticSources(dir).some(f=>f.endsWith('unused.ink.json')));
});
test('Construct 3 folders and c3p projects require both a listed script and its declared Ink resource',t=>{
 const folders={script:{items:[{name:'main.js'}]},general:{items:[],subfolders:[{name:'story',items:[{name:'first.json'},{name:'other.json'}]}]}};
 const load=name=>[
  'import { Story } from "./ink/lib/ink-es6.js";',
  'const u=await runtime.assets.getProjectFileUrl("story/'+name+'.json");',
  'const r=await fetch(u); const data=await r.text(); story=new Story(data);',
 ].join('\n');
 const files={
  'project.c3proj':JSON.stringify({projectFormatVersion:1,runtime:'c3',rootFileFolders:folders}),
  'scripts/main.js':load('first')+'\nnew inkjs.Story(await runtime.assets.fetchJson("story/ignored.json"));',
  'scripts/ignored.js':load('other'),'files/story/first.json':ink,'files/story/other.json':ink,'files/story/ignored.json':ink,
 };
 for(const data of [files,{'test.c3p':F.zip(files)}]){
  const dir=game(t,data);
  const models=engines.construct.semanticScenes?.(dir)||[];
  assert.deepEqual(models.flatMap(m=>m.records.map(r=>r.text)),['星空だ。','進む','明けた。']);
  assert.equal(models[0].choices[0].options[0].target,'road');
  const sources=engines.construct.semanticSources(dir).map(f=>path.basename(f)).sort();
  assert.deepEqual(sources,data===files?['first.json','main.js','project.c3proj']:['test.c3p']);
  assert.ok(!entries(dir,true).some(e=>e.name.endsWith('c3proj')||e.name.startsWith('test.c3p/')));
 }
});
test('Project-only Bitsy and GB Studio entries are independent of the default cache in loose, ASAR and NW builds',t=>{
 const actor={_resourceType:'actor',script:[{command:'EVENT_TEXT',args:{text:'雪の町。'}}]};
 const files={'demo.bitsy':'物語\n\nDLG first\n雨の日。\n\n','game.gbsproj':'{}',
  'project/scenes/town/actors/yuki.gbsres':JSON.stringify(actor),
  'scratch/project/scenes/cave/actors/other.gbsres':JSON.stringify(actor)};
 for(const tree of [files,{'resources/app.asar':F.asar(files)},{'package.nw':F.zip(files)}]){
  const dir=game(t,tree);
  const before=entries(dir,true);
  assert.deepEqual(before.map(e=>e.name),['game.gbsproj']);
  assert.deepEqual(engines.gbstudio.semanticScenes?.(dir)?.flatMap(m=>m.records.map(r=>r.text)),['雪の町。']);
  assert.deepEqual(engines.bitsy.semanticScenes(dir).flatMap(m=>m.records.map(r=>r.text)),['物語','雨の日。']);
  assert.deepEqual(entries(dir,true).map(e=>e.name),['game.gbsproj']);
  assert.deepEqual(engines.bitsy.scenes(dir),[]);
  assert.equal(engines.gbstudio.scenes(dir).length,1);
 }
});
test('typed web projects reject generic strings, UI text, arbitrary commands and a GB Studio ROM',t=>{
 for(const id of ['gdevelop','construct']){
  const dir=game(t,F.SPEC[id].files('ja'));
  assert.deepEqual(engines[id].semanticScenes?.(dir),[]);
  assert.equal(scripts.read(dir,path.join(dir,'Game.exe'),id),null);
 }
 const dir=game(t,{'index.html':'<html>','game.gb':Buffer.alloc(128),'gbs.js':'//','fake.json':yarn});
 assert.deepEqual(engines.gbstudio.semanticScenes?.(dir),[]);
 assert.deepEqual(engines.ink.semanticScenes?.(dir),[]);
 assert.deepEqual(engines.bitsy.semanticScenes?.(dir),[]);
});
test('Ink, Bitsy and GB Studio resolve archived scripts through the opt-in reader with an unchanged default index',t=>{
 for(const id of ['ink','bitsy','gbstudio']){
  const files=F.SPEC[id].files('ja');
  const loose=game(t,files),packed=game(t,{'resources/app.asar':F.asar(files)});
  const semantic=engines[id].semanticScenes?.(loose);
  assert.ok(semantic?.length,id);
  assert.deepEqual(scripts.read(packed,path.join(packed,'Game.exe'),id),semantic,id);
  const index=d=>engines[id].scenes(d).map(s=>engines[id].parse(s.read()));
  assert.deepEqual(index(packed),index(loose),id);
 }
});
