// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const F=require('./helpers/engine-fixtures-bundled.cjs');
const {engines,entries}=require('../services/original-engines/webbundle.cjs');
const scripts=require('../services/script-model.cjs');
function game(t,files){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'web-plugin-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 F.writeTree(root,files);
 return root;
}
const xmlns='http://datenighto.com/schemas/htmlvn/0.1';
const choiceRef='$'+'{scene:stay}';
const xml=[
 '<scene xmlns="'+xmlns+'" id="start"><assets>',
 '<TextAsset key="t_who"><value key="ja">？？？</value></TextAsset>',
 '<TextAsset key="t_1"><value key="en">A star</value><value key="ja">星&amp;空</value></TextAsset>',
 '<TextAsset key="unused"><value key="ja">背景素材</value></TextAsset>',
 '<TextAsset key="t_yes"><value key="ja">残る</value></TextAsset>',
 '</assets><events>',
 '<ParallelEvent><events><AudioCreate layer="bgm" sound="@bgm"/>',
 '<TextEvent char="@t_who" text="@t_1" letterDelay="0.06"/></events></ParallelEvent>',
 '<TextEvent char="" text="月が出た。"/>',
 '<YesNoChoice yesText="@t_yes" noText="去る" promptText="どうする？" storeName="scene" varName="stay"/>',
 '<IfTrue value="'+choiceRef+'"><events><JumpEvent path="a/stay"/></events></IfTrue>',
 '<IfFalse value="'+choiceRef+'"><events><JumpEvent path="b/leave"/></events></IfFalse>',
 '</events></scene>'
].join('');

test('HTMLVN 0.1 follows referenced text and same-store jumps in XML, ASAR and NW packages',t=>{
 const data={'script/start.xml':xml,'ui.xml':'<Label>未使用</Label>'};
 for(const files of [data,{'resources/app.asar':F.asar(data)},{'package.nw':F.zip(data)}]){
  const dir=game(t,files);
  assert.deepEqual(entries(dir,true).map(e=>e.name),[]);
  const model=engines.htmlvn?.semanticScenes(dir);
  assert.equal(model?.length,1);
  const {records,choices}=model[0];
  assert.deepEqual(records.map(r=>r.kind),['speaker-name','dialogue','narration','ui','choice','choice','system','system']);
  const row=records[1];
  assert.deepEqual([row.speaker,row.speakerRef,row.speakerId,row.voice,row.text,row.langs.en],
   ['？？？','t_who',undefined,undefined,'星&空','A star']);
  assert.deepEqual(row.effects,[{type:'letterDelay',value:'0.06',start:0,end:3}]);
  assert.deepEqual(choices[0].options.map(o=>[o.text,o.selection,o.target,o.targetKind]),
   [['残る',true,'a/stay','label'],['去る',false,'b/leave','label']]);
  assert.equal(engines.htmlvn.semanticSources(dir).length,1);
  assert.deepEqual(entries(dir,true).map(e=>e.name),[]);
  assert.equal(scripts.read(dir,path.join(dir,'Demo.exe'),'htmlvn')[0].records[1].text,row.text);
 }
});
test('HTMLVN skips malformed documents, foreign namespaces, unrelated conditions and unreferenced resources',t=>{
 const changed=xml.replace('varName="stay"','varName="other"');
 const dir=game(t,{
  'fake.xml':xml.replace(xmlns,'urn:example'),
  'irrelevant.xml':'<scene xmlns="'+xmlns+'" id="x"><assets><TextAsset key="a"><value key="ja">素材</value></TextAsset></assets></scene>',
  'unrelated.xml':changed,'broken.xml':xml.slice(0,-7),'dtd.xml':'<!DOCTYPE scene>'+xml,
  'unknown.xml':'<scene xmlns="'+xmlns+'" id="x"><events><TextEvent text="@missing"/></events></scene>',
 });
 const model=engines.htmlvn?.semanticScenes(dir);
 assert.deepEqual(model?.map(s=>s.name),['unrelated.xml#start']);
 assert.deepEqual(model[0].choices[0].options.map(o=>o.target),[undefined,undefined]);
 assert.ok(!Object.keys(engines).includes('htmlvn'));
 assert.deepEqual(engines.html5.semanticScenes(dir),[]);
 assert.deepEqual(engines.html5.semanticSources(dir),[]);
});
