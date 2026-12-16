// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {Reader} = require('../services/reader.cjs');
const {ScriptLineSync} = require('../core/script-line-sync.cjs');
const engine = require('../services/original-engines/higurashi.cjs');

function playback(t, languages, model, current = '') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'study-reader-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const events = [], calls = [];
  const runtime = {root, folder:root, libraryOnly:()=>false, config:()=>({}),
    services:()=>({gameEvent:async()=>{}}), emit:(type, payload)=>events.push([type,payload]),
    launchChoice:{id:'novel',mode:'learn',languages,inventory:{current}}};
  const reader = new Reader(runtime);
  const scriptSync = new ScriptLineSync(model || []);
  Object.assign(reader, {gameId:'novel', gameExe:'', pendingLines:[], jpAutoSeen:'novel',
    immersion:{source(){}},gal:{hooks:{scriptSync},send(){}},loadKeys(){},
    translator:()=>({translate:async (text, options)=>{calls.push([text,options]);return '내일 봐요';}})});
  const lines = () => events.filter(([type,data])=>type==='reader-event' && data.hookSource).map(([,data])=>data);
  function show(text, sequence=1, extra={}) {
    const row = scriptSync.observe(text, true);
    reader.event({hookSource:text, hookSequence:sequence, hookActive:true, hookSourceOrigin:'hook',
      ...(row && {hookScriptFields:{id:row.id,kind:row.kind,text:row.text}}), ...extra});
  }
  return {events, reader, lines, show, calls};
}
const jp = '「また明日ね！」', en = 'See you tomorrow!';
const scene = engine.parse(Buffer.from('OutputLine("花", "' + jp + '", NULL, "' + en + '", Line_WaitForInput);'),'test').model;

test('the compositor matches the original while drawing both study orders and late assistance',async t=>{
 const {CompositorHost}=require('../core/compositor-host.cjs');
 const {CaptureCompositor}=require('../services/capture-compositor.cjs');
 for(const [languages,upper,lower] of [[['en','ja'],en,jp],[['ja','en'],jp,en],[['ja','ko'],jp,'내일 봐요']]){
  const p=playback(t,languages,[scene],'ja'),sent=[];
  p.reader.prefs=()=>({provider:'gpt'});
  const host=p.reader.gal.compositor=new CompositorHost({root:p.reader.root});
  host.cc=new CaptureCompositor({root:p.reader.root});host.cc.send=m=>sent.push(m);
  host.remember(8,jp);host.remember(9,'違う台詞');
  p.show(jp,1);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(sent.at(-1),{t:'annotate',id:8,study:upper,tl:lower});
  if(languages[1]==='ko')assert.equal(sent[0].tl,'');
 }
});

test('a compositor click resolves the displayed study text and code point, leaving the source available for ordinary clicks',()=>{
 const {CompositorHost}=require('../core/compositor-host.cjs');
 const {CaptureCompositor}=require('../services/capture-compositor.cjs');
 const events=[],host=new CompositorHost({onEvent:e=>events.push(e)});
 host.cc=new CaptureCompositor({onEvent:e=>host.event(e)});
 host.cc.hookGlyphDots({type:'hookGlyphDots',state:'line',seq:8,text:jp});
 const click={e:'lookup',id:8,index:4,x:55,y:30},study='🌸 A word';
 host.cc.read(JSON.stringify({...click,study})+'\n');
 host.cc.read(JSON.stringify(click)+'\n');
 assert.deepEqual(events.map(e=>[e.text,[...e.text][e.index]]),[[study,'w'],[jp,[...jp][4]]]);
});

test('legacy reader emits the same Japanese dialogue, speaker, ruby and colors without an explicit pair', t => {
  const p = playback(t, undefined);
  const extras = {hookSpeaker:'花',hookSourceColors:[{start:1,end:3,color:'#ffffff'}],hookRuby:{明日:'あした'}};
  p.show(jp, 7, extras);
  const {cardinalPair, ...event} = p.lines()[0];
  assert.deepEqual(event, {hookSource:jp,hookSequence:7,hookActive:true,hookSourceOrigin:'hook',...extras});
  assert.equal(p.calls.length, 0);
});

for (const [languages,upper,lower] of [[['en','ja'],en,jp],[['ja','en'],jp,en]]) {
  test('authored 07th line in launch order ' + languages.join('/'), t => {
    const p = playback(t, languages, [scene]);
    p.show(jp, 9, {hookSpeaker:'花',hookSourceColors:[{start:1,end:3,color:'#ffffff'}]});
    const line = p.lines().at(-1);
    assert.equal(line.hookSource, upper);
    assert.equal(line.studyLine?.assist?.text, lower);
    assert.equal(line.hookSpeaker, '花');
    assert.equal(line.hookSequence, 9);
    assert.equal(p.reader.studyLine.original, jp);
    if (upper!==jp) assert.deepEqual(line.hookSourceColors, []);
    assert.equal(p.calls.length, 0);
  });
}

test('an unset provider never dispatches a game line and an unverified line is not proof of a missing release', async t => {
  const p = playback(t, ['ja','ko'], [], 'ja');
  p.show(jp);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(p.calls.length, 0);
  assert.equal(p.lines().at(-1).studyLine?.assist?.state, 'unverified');
  assert.ok(p.events.some(([type,data])=>type==='study-language-needed' && data.languages.includes('ko')));
});

test('the first identified dialogue supplies a trial direction even after an unknown line requested the same languages', t => {
  const p=playback(t,['en','ko'],[]);
  p.show('明日',1);
  p.show('おはよう',2);
  p.show('こんばんは',3);
  const notices=p.events.filter(([type])=>type==='study-language-needed').map(([,data])=>data);
  assert.deepEqual(notices.map(n=>[n.sourceLanguage,n.targets]),[['',['en','ko']],['ja',['en','ko']]]);
  assert.equal(p.calls.length,0);
});

test('superseded translations and a different title must never replace the current line', async t => {
  const p = playback(t, ['ko','ja'], [], 'ja');
  p.reader.prefs = () => ({provider:'gpt',model:'selected'});
  const pending = [];
  p.reader.translator = () => ({translate:(text,options)=>new Promise(resolve=>pending.push({text,options,resolve}))});
  p.show('おはよう', 1);
  await new Promise(resolve=>setImmediate(resolve));
  p.show(jp, 2);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(pending.length, 2);
  assert.equal(pending[1].options.provider, 'gpt');
  assert.equal(pending[1].options.targetLanguage, 'ko');
  pending[1].resolve('내일 봐요');
  pending[0].resolve('좋은 아침');
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(p.lines().map(line=>line.hookSource), ['내일 봐요']);
  assert.equal(p.lines()[0].studyLine.assist.text, jp);
  p.reader.gameId = 'other';
  p.show('おやすみ', 3);
  assert.equal(p.lines().at(-1).hookSource, 'おやすみ');
  assert.equal(p.lines().at(-1).studyLine, undefined);
});
const study = require('../services/study-dialogue.cjs');
const rpg = require('../services/original-engines/rpgmaker.cjs');
function mapDialogue(line, options) {
  const command = (code,parameters=[])=>({code,parameters,indent:0});
  const list = [command(101,['',0,0,2]),command(401,[line]),command(102,[options,1,0,2,0]),command(0)];
  return rpg.eventModels([{read:()=>Buffer.from(JSON.stringify({events:[null,{id:1,pages:[{list}]}]}))}]);
}
for(const [code,line,choices] of [
  ['ko','다음에 또 만나요!',['따라가자','기다리자']],
  ['en','May I come along?',['Stay here','Go home']],
  ['fr','Nous nous reverrons demain.',['Entrer','Rester dehors']],
  ['zh-Hans','明天我们还会在这里见面吗？',['回家','等一会儿']]
]) {
  test('RPG dialogue and options use the verified '+code+' script language independently of the UI', async t=>{
    const p=playback(t,[code,'ja'],mapDialogue(line,choices),code);
    p.reader.prefs=()=>({provider:'gpt',learnerLanguage:'en'});
    p.show(line);
    assert.equal(p.lines().at(-1).hookSource,line);
    assert.equal(p.reader.studyLine.displayLanguage,code);
    const answer=await study.choices(p.reader,study.choice(p.reader),choices);
    assert.equal(answer.target,'ja');
    assert.deepEqual(p.calls.map(([text,o])=>[text,o.sourceLanguage,o.targetLanguage]),[line,...choices].map(s=>[s,code,'ja']));
  });
}
test('multilingual RPG reads the selected dialogue and choice fields, never a neighbouring role or a menu string',async t=>{
  const scripts=mapDialogue('We should leave before dark.',['Leave','Wait']);
  const [body,go,wait]=scripts[0].records;
  body.langs={fr:'Partons avant la nuit.',ko:'어두워지기 전에 떠나요.'};
  go.langs={fr:'Partir',ko:'떠난다'};
  wait.langs={fr:'Attendre',ko:'기다린다'};
  scripts[0].records.push({kind:'ui',index:3,id:'menu',text:'Leave',langs:{ko:'메뉴 닫기'}});
  const p=playback(t,['fr','ko'],scripts,'en');
  p.show(body.text);
  assert.equal(p.reader.studyLine.text,body.langs.fr);
  assert.equal(p.reader.studyLine.assist.text,body.langs.ko);
  const result=await study.choices(p.reader,study.choice(p.reader),['Leave','Wait']);
  assert.deepEqual(result.rows.map(r=>r.text),[go.langs.ko,wait.langs.ko]);
  assert.equal(p.calls.length,0);
});
test('an unidentified language never becomes Japanese and an unknown provider cannot receive the line', t=>{
  const p=playback(t,['ja','en'],[], '');
  p.reader.prefs=()=>({provider:'google'});
  p.show('¿Vienes mañana?');
  assert.equal(p.reader.studyLine.text,'¿Vienes mañana?');
  assert.equal(p.reader.studyLine.displayLanguage,'');
  assert.equal(p.reader.studyLine.state,'unverified');
  assert.equal(p.calls.length,0);
});
test('repeated text in another branch needs its own anchor, including choices',()=>{
  const model=new ScriptLineSync([{records:[
    {id:'a',kind:'dialogue',index:0,text:'Fine',langs:{ko:'좋아'}},
    {id:'b',kind:'dialogue',index:1,text:'Fine',langs:{ko:'벌금'}},
    {id:'c',kind:'choice',index:2,text:'Fine',langs:{ko:'됐다'}}
  ]}]);
  assert.equal(model.languageRow('Fine','body'),null);
  assert.equal(model.languageRow('Fine','body','b').langs.ko,'벌금');
  assert.equal(model.languageRow('Fine','choice').langs.ko,'됐다');
  assert.equal(model.languageRow('Fine','choice','a'),null);
  assert.equal(model.position,-1);
});
test('the first line and a restored reader wait for the correct title and retain the same visible order',t=>{
  const p=playback(t,['en','ja'],[scene],'ja');
  p.reader.gameId=null;
  p.show(jp,19);
  assert.equal(p.lines().length,0);
  assert.equal(study.restore(p.reader,{hookSource:jp,hookSequence:19}).hookSource,'');
  p.reader.gameId='novel';
  study.present(p.reader,p.reader.studyDeferred,study.choice(p.reader));
  assert.equal(p.lines().at(-1).hookSource,en);
  assert.equal(study.restore(p.reader,{hookSource:jp,hookSequence:19}).hookSource,en);
  assert.equal(study.restore(p.reader,{hookSource:jp,hookSequence:20}).hookSource,'');
});
test('skip previews send nothing and the clear-preview event resolves the final line, upper translation first', async t=>{
  const p=playback(t,['ko','en'],[],'ja');
  const pending={};
  p.reader.prefs=()=>({provider:'gpt'});
  p.reader.translator=()=>({translate:(s,o)=>new Promise(r=>pending[o.targetLanguage]=r)});
  p.show(jp,11,{hookSourcePreview:true});
  assert.deepEqual(pending,{});
  p.reader.event({hookSourcePreview:false});
  pending.ko('내일 봐!');
  await new Promise(r=>setImmediate(r));
  assert.equal(p.reader.studyLine.text,'내일 봐!');
  assert.equal(p.reader.studyLine.assist.state,'pending');
  pending.en('See you tomorrow!');
  await new Promise(r=>setImmediate(r));
  assert.equal(p.reader.studyLine.assist.text,en);
  assert.deepEqual(p.events.at(-1)[1].args,[11,'내일 봐!',{text:en,source:'api',provider:'gpt'}]);
});
