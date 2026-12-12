// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const F=require('./helpers/engine-fixtures-bundled.cjs');
const {engines}=require('../services/original-engines/webbundle.cjs');
const scripts=require('../services/script-model.cjs');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');

function game(t,files){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'decker-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'game'),exe=path.join(dir,'demo.exe');
 F.writeTree(dir,files);
 const reader=scripts.backend(exe,'decker');
 return {read:()=>reader?scripts.read(root,exe,reader):null,
  legacy:()=>engines.decker.scenes(dir).map(e=>engines.decker.parse(e.read()))};
}
const chapter=[
 '{deck}','version:1','card:0','{card:home}','script:0','{widgets}',
 'text:'+JSON.stringify({type:'field',value:{text:['雪','の町。\n\n!snow\n\n%[guest]s、こんにちは。'],font:['first',''],arg:['','']}}),
 'editor:'+JSON.stringify({type:'field',style:'code',value:'dd.say["これは例です。"]'}),
 '{script:0}','on view do','o.pos:12,24','o.size:200,80','o.align:"right"','dd.open[deck o]',
 'dd.say[text.value]','r:dd.ask[',' "行き先は？"',' ("橋","森")',']',
 'if r~0',' go["bridge"]','elseif r~1',' go[2]','end','dd.close[]','end','{end}',
 '{card:bridge}','{card:forest}',
 '{module:dd}','version:2','{script}','module.open:on prepare deck options do','end',
 'module.say:on display text do','end','module.close:on finish do','end','{end}',
].join('\n');

test('Decker reads only attached Dialogizer commands, separates command pages and retains static ask jump cases',t=>{
 const html='<script language="decker">\n'+chapter+'\n</script><script>const text="未使用";</script>';
 for(const files of [{'story.deck':chapter},{'index.html':html},{'package.nw':F.zip({'decks/demo.deck':chapter})}]){
  const {read,legacy}=game(t,files);
  const before=legacy(),model=read();
  assert.equal(model?.length,1);
  const [{records,choices}]=model;
  const body=records.filter(isBody);
  assert.deepEqual(body.map(r=>r.text),['雪の町。','、こんにちは。','行き先は？']);
  const first=scriptFields(body[0]);
  assert.deepEqual(first.window,{id:'dd_overlay',x:12,y:24,w:200,h:80});
  assert.deepEqual([first.align,first.speaker,first.voice],['right','unknown','unknown']);
  assert.deepEqual(first.effects,[{start:0,end:1,type:'font',value:'first'}]);
  assert.deepEqual(first.controls,[{at:4,type:'wait'},{at:4,type:'page'}]);
  assert.deepEqual(body[1].refs,[{start:0,end:0,ref:'guest'}]);
  assert.deepEqual(records.filter(r=>r.kind==='system').map(r=>r.command),['command','dd.close']);
  assert.equal(choices[0].after,body[2].index);
  assert.deepEqual(choices[0].options.map(o=>[o.text,o.selection,o.targetKind,o.target]),[
   ['橋',0,'label','bridge'],['森',1,'index',2]]);
  assert.deepEqual(legacy(),before);
 }
});
test('Decker exposes visible, enabled card navigation and links without treating editor controls as dialogue',t=>{
 const data=[
  '{deck}','version:1','{card:one}','{widgets}',
  'next:{"type":"button","text":"次へ","script":"next","pos":[3,7],"size":[20,10]}',
  'back:{"type":"button","text":"戻る","script":"back"}',
  'off:{"type":"button","text":"隠し駒","show":"none","script":"next"}',
  'disabled:{"type":"button","text":"無効","locked":1,"script":"next"}',
  'link:'+JSON.stringify({type:'field',locked:1,value:{text:['目的地は','港'],font:['',''],arg:['','port']}}),
  'external:'+JSON.stringify({type:'field',locked:1,value:{text:['外部'],font:[''],arg:['https://example.invalid']}}),
  'copy:{"type":"field","value":"本文にしない。"}',
  '{script:next}','on click do',' go["Next" "slide"]','end','{end}',
  '{script:back}','on click do',' go["Back"]','end','{end}','{card:port}',
 ].join('\n');
 const model=game(t,{'walk.deck':data}).read();
 assert.equal(model?.length,1);
 const [{records,choices}]=model;
 assert.equal(records.some(isBody),false);
 assert.deepEqual(choices[0].options.map(o=>[o.text,o.target,o.targetKind]),[['次へ',1,'index'],['港','port','label']]);
 assert.deepEqual(records.find(r=>r.text==='次へ').window,{id:'next',x:3,y:7,w:20,h:10});
});
test('Decker does not run unbound modules, code fields or arbitrary script strings',t=>{
 for(const raw of [chapter.replace('version:1','version:3'),chapter.replace('{module:dd}','{module:other}'),
  chapter.replace('script:0','script:1'),chapter.replace('on view do','on debug do'),
  '{deck}\nversion:1\n{card:a}\n{widgets}\nnotes:{"type":"field","value":"ただのメモ"}',
 ])assert.equal(game(t,{'file.deck':raw}).read(),null);
 assert.equal(game(t,{'file.deck':chapter.replace('on view do','on click do')}).read(),null);
 const model=game(t,{'file.deck':chapter.replace('o.pos:12,24','o.pos:"center"')}).read();
 assert.equal(model?.[0].records.find(isBody).window.type,'center');
});

test('Decker keeps the menu but drops targets when the selection was replaced or a case conflicts',t=>{
 for(const [source,want] of [
  [chapter.replace('if r~0','r:other\nif r~0'),[undefined,undefined]],
  [chapter.replace('elseif r~1','elseif r~0'),[undefined,undefined]],
 ]){
  const model=game(t,{'story.deck':source}).read();
  assert.deepEqual(model?.[0].choices[0].options.map(o=>o.target),want);
 }
});
