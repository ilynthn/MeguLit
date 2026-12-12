// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const legacy=require('../services/original-engines/makers.cjs').ENGINES.rpgpaper;
const file=path.join(__dirname,'../services/original-engines/rpgpaper.cjs');
const reader=fs.existsSync(file)?require(file):legacy;
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,data] of Object.entries(files)){
  const file=path.join(dir,'Content','Datas',name);
  fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(data));
 }
 return dir;
}

const show=(text,speaker='')=>({kind:1,command:[8,speaker,-1,0,0,1,text]});
const object=c=>({name:'内部名',events:[{id:4,r:{2:{id:1,c}}}]});
const common=c=>({'commonEvents.json':{commonReactors:[{id:3,c}]}});
test('RPG Paper Maker 2 ShowText selects the Japanese language ID and renders explicit speaker, tags, variables and dialog coordinates',t=>{
 const command=[
  0,1,3,12,1,3,45,1,3,520,1,3,120, // x,y,w,h
  0,0,0,0,1,1,0,0,1,0, // padding, face position, outline
  1,7,3,0,0,1,7,9,0, // text color and font size IDs
 ];
 const text='[c]春[b][textcolor=4]🌸[/textcolor][/b]\n[size=7]日[/size][var=2]です[/c]';
 const files=common([{kind:38,command},{kind:1,command:[8,'？？？',6,1,2,3,'Hello',2,text,4,'春天']}]);
 const dir=game(t,{...files,
  'langs.json':{langs:[{id:3,name:'English'},{id:2,name:'日本語'},{id:4,name:'简体中文'}]},
  'system.json':{colors:[{id:3,r:4,g:68,b:255},{id:4,r:250,g:65,b:0}],fs:[{id:9,s:{k:3,v:18}},{id:7,s:{k:3,v:24}}]},
 });
 const [scene]=reader.semanticScenes?.(dir)||[];
 assert.deepEqual(scene?.records.map(r=>r.text),['？？？','春🌸\n日です']);
 const row=scene.records.find(isBody),f=scriptFields(row);
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'Game.exe');
 assert.equal(scripts.backend(exe,'rpgpaper'),'rpgpaper');
 assert.deepEqual(scripts.read(dir,exe,'rpgpaper'),[scene]);
 assert.equal(f.speaker,'？？？');assert.equal(f.hiddenName,true);assert.equal(f.kind,'dialogue');
 assert.deepEqual(f.face,{id:6,x:1,y:2});assert.deepEqual(f.window,{x:12,y:45,w:520,h:120});
 assert.deepEqual(row.langs,{en:'Hello','zh-Hans':'春天'});
 assert.equal(f.align,'center');assert.equal(f.size,18);
 assert.deepEqual(f.refs,[{start:5,end:5,ref:'var=2'}]);
 assert.deepEqual(f.controls,[{at:3,type:'break'},{at:7,type:'wait'}]);
 assert.deepEqual(f.colors,[{start:0,end:1,color:'#0444ff'},{start:1,end:3,color:'#fa4100'},{start:3,end:7,color:'#0444ff'}]);
 assert.deepEqual(f.effects,[{start:1,end:3,type:'bold',value:'true'},{start:4,end:5,type:'size',value:'24'},{start:0,end:7,type:'align',value:'center'}]);
});

test('RPG Paper Maker choice labels bind only to peer Choice commands in the complete branch list, skipping comments',t=>{
 const menu={kind:31,command:[3,0,3,2,'-','1','[b]進む[/b]','-',1,'-']};
 const first={kind:32,command:[0],children:[show('進んだ。','春')]};
 const second={kind:32,command:[1],children:[{kind:1,command:[4,8,-1,0,0,1,'[var=8]の声。']}]};
 const dir=game(t,common([show('どうする？'),menu,{kind:48,command:['コメント。']},first,second,{kind:33},menu,{kind:28,command:['voice.ogg']},second]));
 const [scene]=reader.semanticScenes?.(dir)||[];
 assert.deepEqual(scene?.records.map(r=>r.text),['どうする？','[b]進む[/b]','-','春','進んだ。','の声。','[b]進む[/b]','-','の声。']);
 assert.equal(scriptFields(scene.records[1]).align,'center');
 const [a,b]=scene.choices;
 assert.equal(a.after,0);assert.deepEqual(a.options.map(o=>[o.selection,o.target,o.targetKind]),[[0,3,'index'],[1,4,'index']]);
 assert.deepEqual(b.options.map(o=>o.target),[undefined,undefined]);
 const dynamic=scriptFields(scene.records[5]);
 assert.equal(dynamic.speaker,'unknown');assert.equal(dynamic.speakerRef,'var=8');
 assert.deepEqual(dynamic.refs,[{start:0,end:0,ref:'var=8'}]);assert.equal(dynamic.voice,'unknown');
});

test('RPG Paper Maker reads exclusively map, common-event and troop reaction paths, excludes UI and script literals',t=>{
 const ignored=show('混入させない。');
 const dir=game(t,{
  'commonEvents.json':{commonObjects:[object([show('共通。'),{...ignored,d:true},{kind:34,command:['台詞のような文字列。']}])]},
  'Maps/MAP0001/0_-1_1.json':{objs:{list:[{v:object([show('地図。')])}]},description:ignored},
  'Maps/MAP0001/infos.json':{so:object([show('開始。')])},
  'Maps/MAP0001/decoration.json':{so:object([ignored])},
  'troops.json':{troops:[{name:'強敵',reactions:[{c:[show('戦闘。')]}]}]},
  'items.json':{commonReactors:[{c:[ignored]}]},
 });
 const scenes=reader.semanticScenes?.(dir);
 assert.deepEqual(scenes?.flatMap(s=>s.records.map(r=>r.text)).sort(),['共通。','開始。','地図。','戦闘。'].sort());
 assert.equal(reader.semanticSources(dir).length,4);
 for(const s of scenes)assert.equal(scriptFields(s.records[0]).speaker,'unknown');
});

test('RPG Paper Maker does not guess the original locale or carry dynamic layout and material IDs into rendered fields',t=>{
 const dir=game(t,common([{kind:38,command:[0,1,3,55,1,3,35]},{kind:38,command:[0,1,4,9]},
  show('[textcolor=4]空[/textcolor]。'),{kind:1,command:[8,'春',-1,0,0,2,'Hello',8,'挨拶。']},
  {kind:8,children:[show('条件付き。')]},show('その後。')]));
 const [scene]=reader.semanticScenes?.(dir)||[];
 assert.deepEqual(scene?.records.map(r=>r.text),['空。','条件付き。','その後。']);
 const [a,b,c]=scene.records.map(r=>scriptFields(r));
 assert.deepEqual(a.window,{y:35});assert.equal(a.colors,'unknown');
 assert.deepEqual(a.effects,[{type:'palette',value:'4',start:0,end:1}]);
 assert.equal(b.window,'unknown');assert.equal(c.window,'unknown');
});

test('RPG Paper Maker never picks an arbitrary language as the original from a multilingual list',t=>{
 const data=common([show('確かな本文。'),{kind:1,command:[8,'',-1,0,0,1,'Dialog',2,'Text']}]);
 const dir=game(t,{...data,'langs.json':{langs:[{id:1,name:'A'},{id:2,name:'B'}]}});
 const [scene]=reader.semanticScenes?.(dir)||[];
 assert.deepEqual(scene?.records.map(r=>r.text),['確かな本文。']);
});
