// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {engines,probe}=require('../services/original-engines/webbundle.cjs');
const {scriptFields,ScriptLineSync}=require('../core/script-line-sync.cjs');

function project(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'tuesday-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files)){
  const file=path.join(dir,name);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,bytes);
 }
 return dir;
}
const external='<html><body onload="load_story(\'file\',\'./data/story.json\')">'+
 '<div id="tuesday"></div><script src="tuesday.js"></script></body></html>';
const reader=engines.html5;
const read=dir=>reader.semanticScenes?.(dir)||[];

test('HTML5 Tuesday JS binds a local script, resolves localized names, ruby, variables and exact destinations',t=>{
 const condition=[true,['seen','=',1]];
 const story={
  parameters:{languares:['en','ja'],launch_story:'start',characters:{a:{ja:'？？？',en:'?',color_text:'#f00'}},
   name_panel:{size_text:'18px'},text_panel:{position:['20px','0','340px','0'],size:['650px','120px'],
    color:'#000',color_text:'#eee',size_text:'24px'},buttons:[{text:'ボタン'}],variables:{player:'仮の名'}},
  extra:[{dialogs:[{text:'呼ばれない。'}]}],
  shore:[{dialogs:[{text:'海。'},{text:'砂浜へ。',go_to:'start'}]}],
  start:[{dialogs:[
   {name:'a',text:{en:'Not Japanese.',ja:'😀<桜=さくら>\n<player>へ\\n。'},sound:['bell'],color:'#aaa',color_text:'#aaeebb'},
   {text_add:{ja:'続き。'},choice:[
    {text:{ja:'浜へ',en:'Beach'},go_to:'shore,0,1',show_if:condition},
    {text:'このまま',go_to:'tue_go'},{text:'未確認',go_to:'shore,0,8'},
    {text:'戻す',go_to:'tue_load'},{text:'案内',url:true,go_to:'shore'}]}
  ]}]
 };
 const dir=project(t,{'index.html':external,'tuesday.js':'/* runtime */','data/story.json':JSON.stringify(story),
  'unrelated.json':JSON.stringify(story),'data/ui.json':'{"text":"設定"}'});
 assert.equal(probe(dir,'html5'),false);
 assert.deepEqual(reader.scenes(dir),[]);
 assert.deepEqual(reader.sources(dir),[]);
 const scenes=read(dir);
 assert.deepEqual(scenes.map(s=>s.name),['data/story.json#start','data/story.json#shore']);
 assert.deepEqual(reader.semanticSources(dir).map(s=>path.relative(dir,s).split(path.sep).join('/')).sort(),
  ['data/story.json','index.html','tuesday.js']);
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'Game.exe');
 assert.equal(scripts.backend(exe,'html5'),'html5');
 assert.deepEqual(scripts.read(dir,exe,'html5'),scenes);
 const [first,shore]=scenes;
 const [name,body,append]=first.records;
 assert.deepEqual(first.records.map(r=>r.text),['？？？','😀桜\nへ\\n。','続き。','浜へ','このまま','未確認']);
 assert.deepEqual([name.kind,name.colors[0].color,name.size],['speaker-name','#f00',18]);
 const f=scriptFields(body);
 assert.deepEqual([f.kind,f.speakerId,f.speaker,f.hiddenName,f.size],['dialogue','a','？？？',true,24]);
 assert.deepEqual([f.voice,f.voiceOwner,f.read,f.backlog],Array(4).fill('unknown'));
 assert.deepEqual(f.window,{id:'tue_text_block',x:20,y:340,w:650,h:120});
 assert.deepEqual(f.colors,[{start:0,end:f.text.length,color:'#aaeebb'}]);
 assert.deepEqual(f.ruby,[['桜','さくら']]);
 assert.deepEqual(f.readings,[{start:2,end:3,reading:'さくら'}]);
 assert.deepEqual(f.controls,[{type:'break',at:3}]);
 assert.deepEqual(f.refs,[{start:4,end:4,ref:'player'}]);
 assert.equal(new ScriptLineSync(scenes).find('😀桜\n雪へ\\n。').row.speakerId,'a');
 assert.deepEqual([append.mode,append.colors[0].color],['append','#eee']);
 assert.equal(first.choices[0].after,append.index);
 assert.deepEqual(first.choices[0].options.map(o=>[o.target,o.targetKind]),[
  ['shore,0,1','label'],[undefined,undefined],[undefined,undefined]]);
 assert.deepEqual(first.choices[0].options[0].condition,condition);
 assert.equal(first.choices[0].options[0].conditional,true);
 assert.deepEqual(shore.records.map(r=>[r.kind,r.text,r.target]),[['narration','海。',undefined],['narration','砂浜へ。','start']]);
});

const story=JSON.stringify({
 parameters:{languages:['ja'],launch_story:'menu',text_panel:{position:['20%','0','0','0'],size:['95%','20%']}},
 menu:[{dialogs:[{choice:[{text:'始める',go_to:'scene'}]}]}],
 scene:[{dialogs:[{name:'春',text:'朝だ。'},{text:'<who>'}]}]
});
const mount='<div id="tuesday"></div>';
const inline='<html><body>'+mount+'<script>var tue_text_view,tue_text_block,tue_story;'+
 'function load_story(){return story_json[tue_story][scene].dialogs[dialog]}</script>'+
 '<script>let story_novel='+story+';load_story("data",story_novel);</script></body></html>';
const page='<html><body onload="load_story(\'data\',story)">'+mount+
 '<script src="https://kirilllive.github.io/tuesday-js/tuesday.js"></script>'+
 '<script>let story='+story+';</script></body></html>';
test('Tuesday JS handles a single-file editor export and the documented inline data launcher',t=>{
 for(const html of [inline,page]){
  const dir=project(t,{'index.html':html});
  const scenes=read(dir);
  assert.equal(scenes.length,2);
  const [menu,next]=scenes;
  assert.equal(menu.choices[0].after,-1);
  assert.equal(menu.choices[0].options[0].target,'scene');
  assert.deepEqual(next.records.map(r=>r.kind),['speaker-name','dialogue','template']);
  assert.equal(next.records[1].speaker,'春');
  assert.equal(scriptFields(next.records[1]).speakerId,'unknown');
  assert.deepEqual(next.records[1].window,{id:'tue_text_block'});
  assert.deepEqual(next.records[2].refs,[{ref:'who',start:0,end:0}]);
  assert.deepEqual(reader.semanticSources(dir),[path.join(dir,'index.html')]);
 }
});
test('Tuesday JS skips unrelated pages, hidden script examples, dynamic values and bad path bindings',t=>{
 const dir=project(t,{'data/story.json':story,'tuesday.js':'/* runtime */','package.json':'{}'});
 fs.writeFileSync(path.join(dir,'index.html'),external);
 const ordinary=()=>reader.scenes(dir).map(e=>e.name);
 assert.deepEqual(ordinary(),['data/story.json','index.html','tuesday.js']);
 assert.equal(read(dir).length,2);
 assert.deepEqual(ordinary(),['data/story.json','index.html','tuesday.js']);
 const malformed=JSON.parse(story);
 malformed.menu={0:malformed.menu[0]};
 for(const html of [external.replace(mount,''),external.replace('tuesday.js','other.js'),
  external.replace('./data/story.json','../data/story.json'),external.replace('./data/story.json','https://example.invalid/story.json'),
  '<html><body><!--'+external+'--></body></html>',page.replace('let story=','let other='),
  inline.replace('story_novel=','story_novel=getStory() || '),inline.replace('story_novel);','run(story_novel));'),
  inline.replace('tue_text_view','other'),inline.replace('"dialogs"','"strings"'),
  inline.replace(story,JSON.stringify(malformed)),inline.replace('"languages"','"options"')]){
  fs.writeFileSync(path.join(dir,'index.html'),html);
  assert.deepEqual(read(dir),[]);
  assert.deepEqual(reader.semanticSources?.(dir)||[],[]);
 }
});

function routed(t,blocks){
 const parameters={launch_story:'start',languares:['ja'],text_panel:{},variables:{score:8,ticket:1,bonus:3}};
 return read(project(t,{'index.html':external,'tuesday.js':'/* runtime */','data/story.json':JSON.stringify({parameters,...blocks})}));
}
test('Tuesday JS automatic routes supersede dialogue, preserve guards, and never create selectable labels',t=>{
 const blocks={
  start:[{random_choice:[['go_to','gate'],['go_to','retry'],['go_to','gate,0,1']],
   legacy_choice:[{go_to:'unused'}],dialogs:[{text:'乱数経路の隠れ文。'}]}],
  gate:[{legacy_choice:[['score','>',8,'win'],['score','=',8,'tie'],{go_to:'retry'}],dialogs:[{text:'実行しない。'}]}],
  win:[{dialogs:[{text:'勝ち。'}]}],tie:[{dialogs:[{text:'同点。'}]}],
  retry:[{dialogs:[{text:'もう一度。',go_to:'start'}]}],unused:[{dialogs:[{text:'選ばれない。'}]}]
 };
 const scenes=routed(t,blocks);
 assert.equal(scenes.length,5);
 const [random,gate]=scenes;
 assert.equal(scenes.flatMap(s=>s.choices).length,0);
 assert.deepEqual(random.records.map(r=>[r.command,r.target]),[
  ['random_choice','gate'],['random_choice','retry'],['random_choice',undefined]]);
 assert.deepEqual(gate.records.map(r=>[r.condition,r.target,r.targetKind]),[
  [['score','>',8],'win','label'],[['score','=',8],'tie','label'],[undefined,'retry','label']]);
 for(const r of [...random.records,...gate.records]){
  assert.deepEqual([r.text,r.kind,r.role,r.conditional],['','unknown','branch',true]);
 }
 // An incomplete automatic branch cannot fall through to unrelated dialogs.
 for(const part of [{legacy_choice:[['score','>',8],{go_to:'win'}]},
  {legacy_choice:[['score','>=',8,'win']]},{random_choice:[['go_to']]}]){
  assert.deepEqual(routed(t,{...blocks,start:[{...part,dialogs:[{text:'偽の本文。'}]}]}),[]);
 }
});
test('Tuesday JS keeps explicit assignments on the selected option, not on a shared destination',t=>{
 const guards=[false,['score','>','bonus'],['ticket','=',1]],writes=[['score','add','bonus'],['ticket','set',0]];
 const scenes=routed(t,{
  start:[{dialogs:[{text:'どうする？',choice:[
   {text:'進む',go_to:'common',show_if:guards,variables:writes},
   {text:'戻る',go_to:'common'},
   {text:'欠落',go_to:'common',show_if:[true,['score','<']],variables:[['score','add',2],['ticket','set']]},
   {text:'未知',go_to:'common',show_if:[true,['score','>=',7]],variables:[['score','multiply',3]]},
   {text:'動的',go_to:'common',js:'throw Error("never executed")',variables:writes}
  ]}]}],
  common:[{dialogs:[{text:'合流。',variables:[['score','set',1]]}]}]
 });
 assert.equal(scenes.length,2);
 const [first,common]=scenes;
 const [yes,no,missing,unsupported,dynamic]=first.choices[0].options;
 assert.equal(yes.setExpression,JSON.stringify(writes));
 assert.deepEqual(yes.condition,guards);
 assert.equal(common.records[0].setExpression,JSON.stringify([['score','set',1]]));
 assert.equal(no.target,'common');
 assert.equal(no.setExpression,undefined);
 for(const o of [missing,unsupported]){
  assert.deepEqual([o.target,o.conditional,o.condition,o.setExpression],['common',true,undefined,undefined]);
 }
 assert.deepEqual([dynamic.target,dynamic.setExpression],[undefined,undefined]);
});
