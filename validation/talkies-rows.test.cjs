// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const F=require('./helpers/engine-fixtures-bundled.cjs');
const {engines}=require('../services/original-engines/webbundle.cjs');
const scripts=require('../services/script-model.cjs');
const {scriptFields}=require('../core/script-line-sync.cjs');

function game(t,files){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'talkies-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'game'),exe=path.join(dir,'demo.exe');
 F.writeTree(dir,files);
 const id=scripts.backend(exe,'love');
 return {read:()=>id?scripts.read(root,exe,id):null,legacy:()=>engines.love.scenes(dir).map(e=>engines.love.parse(e.read()))};
}
const main=[
 'local T = require("lib.talkies")',
 'function love.load()',
 ' T.font = love.graphics.newFont("明朝.ttf", 24)',
 ' T.height = 125',
 ' T.talkSound = love.audio.newSource("click.wav", "static")',
 ' T.say("説明", {"朝-- だ。", [[何をしますか？]]}, {',
 '  padding=8, messageColor={1,.5,0},titleColor={1,1,1},',
 '  onmessage=function(dialog,remaining) print("内部状態",remaining) end,',
 '  options={{"起きる",function() jump() end},{"眠る",sleep},{"迷う",function() if ready then sleep() end end}}})',
 'end',
 'function jump() T.say("", "朝日が昇る。") end',
 'function sleep() if ready then T.clearMessages() T.say("夢", "夢の中へ。") end end',
].join('\n');
test('LÖVE Talkies reads message queues and binds only direct callback destinations in Lua and .love',t=>{
 const loose={'main.lua':main,'conf.lua':'function love.conf(t) end','assets/menu.json':'{"name":"設定"}'};
 for(const files of [loose,{'game.love':F.zip(loose)}]){
  const {read,legacy}=game(t,files);
  const before=legacy();
  const model=read();
  assert.equal(model?.length,3);
  const scene=model.find(s=>s.name.endsWith('#love.load'));
  const body=scene.records.filter(r=>r.role==='body');
  assert.deepEqual(body.map(r=>r.text),['朝 だ。','何をしますか？']);
  const fields=scriptFields(body[0]);
  assert.deepEqual([fields.speaker,fields.kind,fields.voice,fields.size,fields.color],['unknown','unknown','unknown',24,'#ff8000']);
  assert.deepEqual(fields.window,{id:'message',x:8,h:125});
  assert.deepEqual(fields.controls,[{at:1,type:'wait'},{at:4,type:'wait'},{at:4,type:'page'}]);
  const title=scene.records.find(r=>r.kind==='title');
  assert.deepEqual([title.text,title.color],['説明','#ffffff']);
  assert.equal(scene.choices[0].after,body[1].index);
  assert.deepEqual(scene.choices[0].options.map(o=>[o.text,o.target,o.targetKind]),[
   ['起きる','jump','label'],['眠る','sleep','label'],['迷う',undefined,undefined]]);
  assert.equal(model.find(s=>s.name.endsWith('#sleep')).records.at(-1).conditional,true);
  assert.equal(model.find(s=>s.name.endsWith('#jump')).records.at(-1).size,undefined);
  assert.deepEqual(legacy(),before);
 }
});
test('LÖVE uses an actual library binding, excludes nested handlers and rejects titles, comments and generic Lua text',t=>{
 const header='function love.draw() end\nlocal T=require "talkies"\n';
 for(const raw of [
  'T.say("名","ただの関数")',header+'--T.say("名","注釈")\nprint([[T.say("名","説明")]])',
  header+'function call(T) T.say("名","別の引数") end', header+'T={}; T.say("説明","別モジュール")',
  header+'T.say("説明",lookup())',header+'T.say("表示",{"途中",dynamic})',
  header+'T.say("表示","閉じ忘れ"',header+'T.say("表示","前半" .. variable)',
  'local T=require "talkies"\nT.say("説明","LÖVE の証拠なし")',
 ])assert.equal(game(t,{'main.lua':raw}).read(),null);
 const valid=header+'T.say("", "よかった。",{oncomplete=function() T.say("仮","後回し") end})';
 const model=game(t,{'main.lua':valid}).read();
 assert.deepEqual(model?.flatMap(s=>s.records.map(r=>r.text)),['よかった。']);
});

test('Talkies ignores non-library lookalikes and restores an outer binding when the local ends',t=>{
 const raw=[
  'local T=require "talkies"', 'function love.draw()',
  ' do local T', '  T.say("偽","別の処理。")',' end',
  ' T.say("","雨が止んだ。")','end',
 ].join('\n');
 assert.deepEqual(game(t,{'main.lua':raw}).read()?.flatMap(s=>s.records.filter(r=>r.kind!=='system').map(r=>r.text)),['雨が止んだ。']);
 const shadow='local function require(name) return {} end\n'+raw;
 assert.equal(game(t,{'main.lua':shadow}).read(),null);
});
