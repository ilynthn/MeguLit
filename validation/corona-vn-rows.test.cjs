// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const F=require('./helpers/engine-fixtures-bundled.cjs');
const {engines}=require('../services/original-engines/webbundle.cjs');
const scripts=require('../services/script-model.cjs');
const {scriptFields,ScriptLineSync}=require('../core/script-line-sync.cjs');

const appearance=[
 'local script = require "scripts.script"', 'local dialogue={}',
 'local function draw(group,n,name)',
 ' local style={fontSize = 28, font = native.systemFont}',
 ' local text = display.newText(style)',
 ' text:setFillColor(0.02, 0.4, 1)',
 ' text.text = name..script.get(n)','end',
 'function dialogue.drawdbox(n,name)',
 ' local group = display.newGroup()',
 ' local box = display.newImageRect(group, "box.png", 800, 100)',
 ' group.updatetext = updatetext',' draw(group,n,name)',' return group','end',
 'local unrelated = {fontSize=81}','return dialogue',
].join('\n');
const script=[
 'local jp = require("localization.ja")','local en = require("localization.en")',
 'local PlayerName = ""','local script={}',
 'script.get = function(i)',' if language == "ja" then return string.gsub(jp[i], "NAME", PlayerName) end',
 ' if language == "en" then return string.gsub(en[i], "NAME", PlayerName) end','end',
 'script.setPlayerName = function(n) PlayerName=n end','return script',
].join('\n');
const imports='local UI = require "scripts.dialogue"\nlocal S = require("scripts.script")\n';
function game(t,scene,view=appearance){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'corona-rows-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'game'),exe=path.join(dir,'Example.exe');
 F.writeTree(dir,{'main.lua':'local composer=require("composer")','config.lua':'application={}',
  'scripts/dialogue.lua':view,'scripts/script.lua':script,
  'localization/ja.lua':'local m={}\nm[1]="「NAME、待って！」"\nm[2]="雨音がする。"\nm[3]="未使用"\nreturn m',
  'localization/en.lua':'local l={}\nl[1]="NAME!"\nl[2]="It rains."\nreturn l',
  'scenes/intro.lua':scene});
 const id=scripts.backend(exe,'solar2d');
 return {read:()=>id?scripts.read(root,exe,id):null,legacy:()=>engines.solar2d.scenes(dir).map(s=>engines.solar2d.parse(s.read()))};
}

test('Corona VN maps drawdbox and updates to numbered localizations, static appearance and unresolved player names',t=>{
 const {read,legacy}=game(t,imports+[
  'local board=UI.drawdbox(2)','if entered then board:updatetext(1,"？？？\\n") end',
  'local button=display.newText("設定",50,35)','unrelated:updatetext(3,"説明")',
 ].join('\n'));
 const before=legacy(),model=read();
 assert.equal(model?.length,1);
 const body=model[0].records.filter(r=>r.role==='body'||r.kind==='dialogue');
 assert.deepEqual(body.map(r=>[r.scriptNumber,r.text,r.command,r.lang]),[
  [2,'雨音がする。','drawdbox','ja'],[1,'「、待って！」','updatetext','ja']]);
 assert.deepEqual(body[0].langs,{en:'It rains.'});
 assert.deepEqual(body[0].window,{id:'board',w:800,h:100,unit:'content'});
 assert.equal(body[1].conditional,true);
 assert.deepEqual([body[0].size,body[0].color],[28,'#0566ff']);
 const sync=new ScriptLineSync(model),observed=scriptFields(sync.observe('「春、待って！」'));
 assert.deepEqual([observed.speaker,observed.hiddenName,observed.speakerId,observed.voice],['？？？',true,'unknown','unknown']);
 assert.deepEqual(observed.refs,[{start:1,end:2,ref:'PlayerName',value:'春'}]);
 assert.deepEqual(legacy(),before);
});
test('Corona VN rejects unbound calls and resolves only explicit literal setPlayerName operands',t=>{
 for(const s of ['print("本文")','-- UI.drawdbox(1)','UI.drawdbox(9)','UI.drawdbox(which)',
  'S.drawdbox(1)','UI = other; UI.drawdbox(2)','local a=[[UI.drawdbox(2)]]',
  'local box=UI.drawdbox(n);box=unrelated;box:updatetext(2)']){
  assert.equal(game(t,imports+s).read(),null);
 }
 assert.equal(game(t,imports+'UI.drawdbox(1)','return {title="設定"}').read(),null);
 const scene=imports+'S.setPlayerName("澪")\nlocal box=UI.drawdbox(1,"少女\\n")';
 const model=game(t,scene).read();
 assert.equal(model?.[0].records.at(-1).text,'「澪、待って！」');
 assert.deepEqual(model[0].records.at(-1).langs,{en:'澪!'});
});
test('Corona distinguishes zero-padded color channels without changing the default Lua token stream',t=>{
 const scene=imports+'local box=UI.drawdbox(2)';
 const colors=[appearance,appearance.replace('0.02','0.2')].map(view=>game(t,scene,view).read()?.[0].records[0].color);
 assert.deepEqual(colors,['#0566ff','#3366ff']);
 const {tokens}=require('../services/original-engines/lua-event-tokens.cjs');
 const lua='-- 中文\n春風 "風" [=[花]=] 23';
 const positions=[];
 assert.deepEqual(tokens(lua),['春','風',{text:'風'},{text:'花'},23]);
 assert.deepEqual(tokens(lua,{unicode:true,positions}),['春風',{text:'風'},{text:'花'},23]);
 assert.deepEqual(positions,[lua.indexOf('春風'),lua.indexOf('"風"'),lua.indexOf('[='),lua.indexOf('23')]);
});

test('Corona updates only the box visible in a nested Lua callback, without leaking into a sibling method',t=>{
 const model=game(t,imports+[
  'function scene:create(event)','local box=UI.drawdbox(2)',
  'function box:tap(event)','box:updatetext(1,"夏")','end',
  'function other:tap(box)','box:updatetext(3,"誤")','end','end',
  'function scene:show(event)','box:updatetext(3,"誤")','end',
 ].join('\n')).read();
 assert.deepEqual(model?.[0].records.filter(r=>r.command).map(r=>r.scriptNumber),[2,1]);
});
