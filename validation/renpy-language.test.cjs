// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const bridge=require('../services/original-engines/rust-reader.cjs');
const reader=require('../services/original-engines/renpy.cjs');

function project(t,records) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'renpy-languages-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const exe=path.join(root,'trial','game.exe');
  fs.mkdirSync(path.join(path.dirname(exe),'game'),{recursive:true});
  t.mock.method(bridge,'executable',()=>__filename);
  t.mock.method(bridge,'framed',()=>[bridge.sceneRecords({name:'main.rpy',lines:structuredClone(records)})]);
  return {
    rows:()=>reader.semanticScenes(path.dirname(exe),root)[0].records,
    inventory:()=>reader.inventory?.({root,exe}),
  };
}

test('legacy aliases, names, voice folders and interface strings are not declared tracks',t=>{
  const {inventory,rows}=project(t,[
    {kind:'speaker-name',text:'Where are you?',lang:'en'},
    {kind:'comment',text:'안녕하세요',lang:'ko'},
    {kind:'ui',text:'メニュー',lang:'ja'},
    {kind:'dialogue',text:'...',voice:'ja/title.ogg',aliases:['Hello world!'],langs:{'zh-Hans':'你好，世界！'}},
  ]);
  assert.deepEqual(inventory(),{scriptLanguages:['zh-Hans'],current:''});
  const line=rows().at(-1);
  assert.deepEqual([line.lang,line.langs.en,line.aliases],['',undefined,['Hello world!']]);
});

test('one source script can contain different languages and a line with no proof',t=>{
  const {inventory,rows}=project(t,[
    {kind:'narration',lang:'und',text:'지금 어디에 있어요?'},
    {kind:'dialogue',lang:'ja',text:'どこにいますか？',sourceText:'Where are you now?',aliases:['Bonjour tout le monde !']},
    {kind:'dialogue',lang:'und',text:'...',langs:{'zh-Hant':'…'}},
  ]);
  assert.deepEqual(rows().map(r=>[r.lang,r.langs]),[['ko',undefined],['ja',{en:'Where are you now?'}],['',{'zh-Hant':'…'}]]);
  assert.deepEqual(inventory(),{scriptLanguages:['en','ja','ko','zh-Hant'],current:''});
});

test('a source track does not name punctuation or text in an unrelated writing system',t=>{
  const {rows}=project(t,[
    {kind:'dialogue',lang:'und',text:'Where are we now?'},
    {kind:'dialogue',lang:'und',text:'OK'},
    {kind:'dialogue',lang:'und',text:'...'},
    {kind:'dialogue',lang:'und',text:'ברוכים הבאים'},
  ]);
  assert.deepEqual(rows().map(r=>r.lang),['en','en','','']);
});

test('retain authored regional variants and omit conflicting or empty language claims',t=>{
  const {inventory,rows}=project(t,[
    {kind:'narration',lang:'und',text:'Where are we?',langs:{
      'pt-br':'Onde estamos?', 'PT-BR':'Qual é o lugar?', 'es-MX':'¿Dónde estamos?', 'fr':'', 'und':'?', 'zxx':'!', 'en':'Elsewhere'}},
  ]);
  assert.deepEqual(inventory(),{scriptLanguages:['en','es-MX'],current:''});
  assert.deepEqual(rows()[0].langs,{'es-MX':'¿Dónde estamos?'});
});
