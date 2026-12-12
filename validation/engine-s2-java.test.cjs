// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {jar,javaClass,props}=require('./helpers/engine-fixtures-f3.cjs');
const legacy=require('../services/original-engines/makers.cjs').ENGINES.java;
const file=path.join(__dirname,'../services/original-engines/java.cjs');
const reader=fs.existsSync(file)?require(file):legacy;
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files)){
  const f=path.join(dir,name);
  fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,bytes);
 }
 return dir;
}

const story=root=>JSON.stringify({inkVersion:21,root,listDefs:{ui:{表示しない:1}}});
test('Java/libGDX follows compiled Ink message and choice instructions, ignoring UI resources and JVM constants',t=>{
 const src=story(['ev','^評価用','/ev','#','^room.ogg','/#','^風が','<>','\n','^吹く。','\n',
  'ev','str','^進む','/str','/ev',{'*':'near',flg:20},
  'ev','str','^戻る','/str',{'VAR?':'go'},'/ev',{'*':'far',flg:21},'done',{
   near:['^波の音だ。','\n',null],far:['^まだ薄暗い。','\n',null]}]);
 const files={'main.jar':jar({
  'com/badlogic/gdx/Gdx.class':javaClass(['エンジンです。']),
  'jp/game/Main.class':javaClass(['この定数は未使用です。']),
  'assets/options.properties':props([['say','開始しますか？']]),
  'assets/menu.json':JSON.stringify({title:'大事なお知らせ。',root:['^ボタン。']}),
  'assets/story.json':'\uFEFF'+src,
 })};
 const dir=game(t,files);
 const models=reader.semanticScenes?.(dir);
 assert.deepEqual(models?.map(m=>m.name),['main.jar/assets/story.json','main.jar/assets/story.json#near','main.jar/assets/story.json#far']);
 assert.deepEqual(models.flatMap(m=>m.records.map(r=>r.text)),['風が吹く。','進む','戻る','波の音だ。','まだ薄暗い。']);
 assert.deepEqual(models[0].choices[0].options.map(o=>[o.target,o.targetKind,o.conditional]),[['near','label',undefined],['far','label',true]]);
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'Game.exe');
 assert.equal(scripts.backend(exe,'libgdx'),'java');
 assert.equal(scripts.backend(exe,'java'),'java');
 assert.deepEqual(scripts.read(dir,exe,'java'),models);
 const row=models[0].records[0];
 assert.equal(isBody(row),true);assert.equal(row.kind,'unknown');
 assert.equal(scriptFields(row).speaker,'unknown');assert.equal(scriptFields(row).voice,'unknown');
});

test('Java keeps same-named chapters in separate archives distinct and excludes malformed assets and library JARs',t=>{
 const file=text=>jar({'story.ink.json':story(['^'+text,'\n','done',null])});
 const dir=game(t,{'first.jar':file('一章。'),'lib/second.jar':file('二章。'),'lib/gdx-tools.jar':file('除外。'),
  'assets/story.ink.json':story(['^終章。','\n','done',null]),'data/bad.json':'{broken',
  'data/menu.json':JSON.stringify({inkVersion:21,root:'設定画面。'}),
 });
 const models=reader.semanticScenes?.(dir);
 assert.deepEqual(models?.map(m=>m.name).sort(),['assets/story.ink.json','first.jar/story.ink.json','lib/second.jar/story.ink.json']);
 assert.deepEqual(models.flatMap(m=>m.records.map(r=>r.text)).sort(),['一章。','二章。','終章。'].sort());
 assert.ok(reader.semanticSources(dir).includes(path.join(dir,'assets','story.ink.json')));
});
