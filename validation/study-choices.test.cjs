// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Reader}=require('../services/reader.cjs');
const {ScriptLineSync}=require('../core/script-line-sync.cjs');
const study=require('../services/study-dialogue.cjs');
const {openReader}=require('./helpers/study-reader.cjs');
const {mkdtempSync,rmSync}=require('node:fs');
const root=mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'study-options-'));
test.after(()=>rmSync(root,{recursive:true,force:true,maxRetries:4}));
const model=[
  {text:'帰る',lang:'ja',langs:{en:'Go home',ko:'돌아가다','zh-Hans':'回家'}},
  {text:'待つ',lang:'ja',langs:{en:'Wait',ko:'기다리다','zh-Hans':'等一会'}},
  {text:'いいえ',lang:'ja',langs:{en:'No',ko:'아니요','zh-Hans':'不'}}
];
function setup(languages=['ja','en'],data=model){
  const calls=[],events=[],tokenized=[];
  const records=[],choices=[];
  for(const scene of ['west','east']){
    const options=data.map((row,i)=>({...row,id:scene+'/'+i,kind:'choice',choiceGroup:scene,target:scene+'-'+i,
      langs:{...row.langs,...(scene==='east'&&i===0&&{en:'Return to the station'})}}));
    const after=records.length;
    records.push({kind:'narration',index:after,text:scene+'!',lang:'en'});
    for(const opt of options)records.push({...opt,index:records.length});
    choices.push({id:scene,options,after});
  }
  const sync=new ScriptLineSync([{name:'map',records,choices}]);
  sync.observe('west!',true);
  const runtime={root,folder:root,libraryOnly:()=>false,config:()=>({}),launchChoice:{id:'novel',mode:'learn',languages},
    emit:(type,data)=>{if(type==='reader-event')events.push(data);},
    learning:()=>({request:async(cmd,{text})=>{
      tokenized.push(text);return [{surface:text,reading:({'帰る':'カエル','待つ':'マツ','戻る':'モドル'})[text]||''}];
    }})};
  const reader=new Reader(runtime);
  Object.assign(reader,{gameId:'novel',prefs:()=>({}),loadKeys(){},gal:{hooks:{scriptSync:sync},preferences:{furigana:true}},
    translator:()=>({translate:async (text,opts)=>{calls.push([text,opts.sourceLanguage,opts.targetLanguage]);return '戻る';}})});
  const show=(items,extra={})=>{
    const event={hookChoices:{sw:1088,sh:640,items:items.map((item,i)=>({x0:210,x1:310,y0:110+i*90,y1:140+i*90,...item})),...extra}};
    study.present(reader,event,study.choice(reader));
    return events.at(-1).hookChoices;
  };
  const request=(panel,options={})=>reader.choiceTranslations({studyMenu:panel.studyMenu,request:77,
    items:panel.items.map(i=>i.text),furigana:true,translate:true,...options});
  return {reader,calls,events,tokenized,sync,show,request};
}
test('confirmed Japanese, auxiliary and third-language buttons retain both selected tracks and annotate only missing kanji readings',async()=>{
  const r=setup(['ja','zh-Hans']);
  const panel=r.show([{text:'帰る',displayText:'回家'},{text:'待つ',displayText:'Wait'},{text:'いいえ'}]);
  const {rows}=await r.request(panel);
  assert.deepEqual(rows.map(r=>r.displayLanguage),['zh-Hans','en','ja']);
  assert.equal(rows[0].assist.displayed,true);
  assert.equal(rows[0].study.text,'帰る');
  assert.deepEqual(rows[0].study.ruby,[{start:0,end:1,reading:'かえ'}]);
  assert.equal(rows[1].study.text,'待つ');
  assert.equal(rows[1].assist.text,'等一会');
  assert.equal(rows[1].study.ruby[0].reading,'ま');
  assert.deepEqual(rows[2].displayRuby,[]);
  assert.deepEqual(r.tokenized.sort(),['帰る','待つ'].sort());
  assert.deepEqual(r.calls,[]);
});
test('options with native Japanese readings and disabled annotations are never redrawn or re-tokenized',async()=>{
  const r=setup(['ko','en']);
  const panel=r.show([{text:'帰る',nativeRuby:true},{text:'待つ'}]);
  const result=await r.request(panel);
  assert.deepEqual(result.rows[0].displayRuby,[]);
  assert.equal(result.rows[1].displayRuby[0].reading,'ま');
  assert.equal(result.rows[0].study.text,'돌아가다');
  assert.equal(result.rows[0].assist.text,'Go home');
  r.reader.gal.preferences.furigana=false;
  assert.deepEqual((await r.request(panel)).rows[1].displayRuby,[]);
  assert.deepEqual(r.tokenized,['待つ']);
  assert.equal(r.reader.localChoice('帰る','en').text,'Go home');
  assert.equal(r.reader.localChoice('帰る','zh'),null);
});
test('a repeated label in another scene is resolved by the server menu and never by label alone',async()=>{
  const r=setup();
  const left=r.show([{text:'帰る',choiceGroup:'west',target:'west-0'}]);
  assert.equal((await r.request(left)).rows[0].assist.text,'Go home');
  const moved=r.show([{...left.items[0],x0:100}]);
  assert.equal(moved.studyMenu,left.studyMenu);
  r.sync.observe('east!',true);
  const right=r.show([{text:'帰る',choiceGroup:'east',target:'east-0'}]);
  assert.notEqual(right.studyMenu,left.studyMenu);
  assert.deepEqual((await r.request(left)).rows,[]);
  assert.equal((await r.request(right)).rows[0].assist.text,'Return to the station');
  assert.deepEqual((await r.request(right,{items:['待つ']})).rows,[]);
  const wrong=r.show([{text:'帰る',choiceGroup:'east',target:'west-0'}]);
  assert.equal((await r.request(wrong)).rows[0].text,'');
});
test('no language is inferred from bare Han, no API is implicit and an explicit provider uses the actual direction',async()=>{
  const r=setup(['ja','en'],[{text:'退出',lang:'',langs:{}},{text:'Leave',lang:'en',langs:{}}]);
  let panel=r.show([{text:'退出'},{text:'Leave'}]);
  assert.deepEqual((await r.request(panel)).rows.map(x=>x.text),['','']);
  r.reader.prefs=()=>({provider:'gpt'});
  const response=await r.request(panel);
  assert.deepEqual(r.calls,[['Leave','en','ja']]);
  assert.equal(response.rows[1].study.ruby[0].reading,'もど');
  assert.equal(response.rows[0].displayLanguage,'');
  await r.request(panel,{translate:false});
  assert.equal(r.calls.length,1);
});
test('a result arriving after the menu, game or ordered language pair changes is ignored',async()=>{
  for(const change of ['menu','game','pair','cursor']){
    const r=setup(['ja','en'],[{text:'Leave',lang:'en',langs:{}}]);
    r.reader.prefs=()=>({provider:'gpt'});
    let finish;
    const ready=Promise.withResolvers();
    r.reader.translator=()=>({translate:()=>new Promise(resolve=>{finish=resolve;ready.resolve();})});
    const panel=r.show([{text:'Leave'}]);
    const pending=r.request(panel);
    await ready.promise;
    if(change==='menu')study.present(r.reader,{hookChoices:null},study.choice(r.reader));
    if(change==='game')r.reader.gameId='next';
    if(change==='pair')r.reader.runtime.launchChoice={...r.reader.runtime.launchChoice,languages:['en','ja']};
    if(change==='cursor')r.sync.observe('east!',true);
    finish('戻る');
    assert.deepEqual((await pending).rows,[],change);
  }
});
test('the shipped choice overlay keeps the real button clickable and renders only the supplementary text for either geometry',async t=>{
  const r=setup(['ja','zh-Hans']);
  const rig=await openReader(t,req=>req.type==='choiceTranslations'?r.reader.message(req):{replies:[]});
  if(!rig)return;
  const {page,errors}=rig;
  await page.evaluate(()=>window.__megulitChinese.applyGalPreferences({furigana:true}));
  const send=panel=>page.evaluate(hookChoices=>window.__megulitChinese.galStatus({hookChoices}),panel);
  const item=(text,displayText,y)=>({text,displayText,box:{button:[160,y,450,y+44],sw:1088,sh:640,size:20,
    glyphs:[...displayText].map((c,i)=>[190+i*20,y+8,210+i*20,y+28])}});
  for(const buttonGeometry of [false,true]){
    const panel=r.show([item('帰る','回家',110),item('待つ','Wait',200),item('いいえ','いいえ',290)],{buttonGeometry});
    await send(panel);
    await page.waitForFunction(()=>document.querySelector('.megulit-choice-cn rt')?.textContent==='かえ',null,{timeout:3000});
    const details=await page.evaluate(()=>[...document.querySelectorAll('.megulit-choice')].map(n=>({
      hit:getComputedStyle(n).pointerEvents,
      languages:[...n.querySelectorAll('.megulit-choice-cn [lang]')].map(s=>s.lang),
      readings:[...n.querySelectorAll('rt')].map(s=>s.textContent),duplicate:n.classList.contains('megulit-choice-original')
    })));
    assert.deepEqual(details,[
      {hit:'none',languages:['ja'],readings:['かえ'],duplicate:false},
      {hit:'none',languages:['ja','zh-Hans'],readings:['ま'],duplicate:false},
      {hit:'none',languages:['zh-Hans'],readings:[],duplicate:false}
    ]);
  }
  await page.evaluate(()=>{const b=window.__megulitChinese;b.applyGalPreferences({furigana:false});b.choiceOverlay.refresh();});
  await page.waitForFunction(()=>!document.querySelector('.megulit-choice rt')&&document.querySelector('.megulit-choice-cn')?.textContent==='帰る',null,{timeout:2500});
  assert.deepEqual(errors,[]);
});
