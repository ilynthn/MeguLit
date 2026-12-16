// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const bridge=require('../services/original-engines/rust-reader.cjs');
const reader=require('../services/original-engines/renpy.cjs');

function project(t,records,...otherScenes) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'renpy-languages-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const exe=path.join(root,'trial','game.exe');
  fs.mkdirSync(path.join(path.dirname(exe),'game'),{recursive:true});
  t.mock.method(bridge,'executable',()=>__filename);
  const framed=t.mock.method(bridge,'framed',(_root,_engine,_frames,projectRows=bridge.sceneRecords)=>
    [records,...otherScenes].map((lines,i)=>projectRows({name:i+'.rpy',lines:structuredClone(lines)})));
  return {
    rows:()=>reader.semanticScenes(path.dirname(exe),root).flatMap(s=>s.records),
    file:path.join(path.dirname(exe),'game','start.rpy'),framed,
    inventory:(module=reader)=>module.inventory({root,exe}),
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

test('a very short mixed source does not advertise either guess, declared translations remain',t=>{
  const {inventory,rows}=project(t,[
    {kind:'narration',lang:'und',text:'지금 어디에 있어요?'},
    {kind:'dialogue',lang:'ja',text:'どこにいますか？',sourceText:'Where are you going right now?',aliases:['Bonjour tout le monde !']},
    {kind:'dialogue',lang:'und',text:'...',langs:{'zh-Hant':'…'}},
  ]);
  assert.deepEqual(rows().map(r=>[r.lang,r.langs]),[['',undefined],['ja',undefined],['',{'zh-Hant':'…'}]]);
  assert.deepEqual(inventory(),{scriptLanguages:['ja','zh-Hant'],current:''});
});

test('a source track does not name punctuation or text in an unrelated writing system',t=>{
  const {rows}=project(t,[
    {kind:'dialogue',lang:'und',text:'Where are you going right now?'},
    {kind:'dialogue',lang:'und',text:'OK'},
    {kind:'dialogue',lang:'und',text:'...'},
    {kind:'dialogue',lang:'und',text:'ברוכים הבאים'},
  ]);
  assert.deepEqual(rows().map(r=>r.lang),['en','en','','']);
});

test('retain authored regional variants and omit conflicting or empty language claims',t=>{
  const {inventory,rows}=project(t,[
    {kind:'narration',lang:'und',text:'Where are you going right now?',langs:{
      'pt-br':'Onde estamos?', 'PT-BR':'Qual é o lugar?', 'es-MX':'¿Dónde estamos?', 'fr':'', 'und':'?', 'zxx':'!', 'en':'Elsewhere'}},
  ]);
  assert.deepEqual(inventory(),{scriptLanguages:['en','es-MX'],current:''});
  assert.deepEqual(rows()[0].langs,{'es-MX':'¿Dónde estamos?'});
});

test('translation names are aliases, not arbitrary language codes',t=>{
  const aliases={tw:'zh-Hant',cht:'zh-Hant',tc:'zh-Hant',cn:'zh-Hans',chs:'zh-Hans',
    sc:'zh-Hans',chinese:'zh-Hans',kr:'ko',jp:'ja',jpn:'ja',vn:'vi',ua:'uk',
    cz:'cs',gr:'el',dk:'da',br:'pt-BR',ptbr:'pt-BR',se:'sv'};
  const {rows,inventory}=project(t,[
    ...Object.keys(aliases).map(name=>({kind:'dialogue',lang:'und',text:'...',langs:{[name]:'…'}})),
    {kind:'choice',lang:'und',text:'...',langs:{fan:'こんにちは！',my:'마을로 돌아가자.',abc:'...'}},
    {kind:'dialogue',lang:'und',text:'...',langs:{fan:'...',my:'...',custom_name:'你们要去哪里？'}},
  ]);
  assert.deepEqual(rows().map(r=>r.langs),[
    ...Object.values(aliases).map(code=>({[code]:'…'})),
    {ja:'こんにちは！',ko:'마을로 돌아가자.'},{ja:'...',ko:'...',zh:'你们要去哪里？'},
  ]);
  assert.deepEqual(inventory().scriptLanguages,[...new Set(Object.values(aliases))].sort());
});

test('short English, French and Japanese variants cannot add false source tracks',t=>{
  const {rows,inventory}=project(t,[
    ...['Put me on the ship.','Hold on, let me think.','Come on, help me!','I was ready to die.',
      'Who was going to die?','What is that van doing here?','Ta mère est là.','Il est là, ta maman aussi.',
      'Так вам и надо.','Una cosa con te.'].map(sourceText=>({kind:'dialogue',lang:'ja',text:'こんにちは！',sourceText})),
    ...['奪還、成功！','謝罪、それだけだ。','申請、完了しました。','「謝罪」と書かれた紙'].map(text=>({kind:'dialogue',lang:'und',text})),
  ]);
  assert.deepEqual(inventory().scriptLanguages,['ja']);
  assert.ok(rows().every(r=>r.lang==='ja'&&!r.langs));
});

const source=text=>({kind:'dialogue',lang:'und',text});
const repeated=(text,n)=>Array.from({length:n},(_,i)=>source(text+' '+i));

test('a tiny second scene cannot turn Japanese source text into a bilingual edition',t=>{
  const {inventory,rows}=project(t,repeated('今日は晴れだね。',30),[source('旦那様！'),source('試合終了')]);
  assert.deepEqual(inventory().scriptLanguages,['ja']);
  assert.deepEqual(rows().slice(-2).map(r=>r.lang),['ja','ja']);
});
test('completion messages and a single weak English guess do not create new tracks',t=>{
  const {inventory,rows}=project(t,[...repeated('おはよう',8),source('任務完了！'),source('戦闘終了')],
    [source("Don't die on me now, you idiot, not here!"),source('Yes.')]);
  assert.deepEqual(inventory().scriptLanguages,['ja']);
  assert.deepEqual(rows().slice(-4).map(r=>r.lang),['ja','ja','','']);
});
test('a two-line unsupported source stays unidentified',t=>{
  const {inventory,rows}=project(t,[source("Don't die on me now, you idiot, not here!"),source('Yes.')]);
  assert.deepEqual(inventory().scriptLanguages,[]);
  assert.deepEqual(rows().map(r=>r.lang),['','']);
});
test('source thresholds apply across all files, not just individual scenes',t=>{
  const {inventory}=project(t,repeated('おはよう',380),repeated('你在哪里？',10),repeated('你在哪里？',10));
  assert.deepEqual(inventory().scriptLanguages,['ja','zh']);
});
test('a genuine 20-line source below five percent cannot advertise an extra language',t=>{
  const {inventory}=project(t,repeated('おはよう',381),repeated('你在哪里？',20));
  assert.deepEqual(inventory().scriptLanguages,['ja']);
});
test('one unknown translation track gets one language, including rows with shared glyphs',t=>{
  const fan=['攻击、防御','成功、失败','今天天气很好。','你现在要去哪里？','我们走吧。','光明、苦痛、死亡、温柔…'];
  const lines=fan.map((text,i)=>({...source('We have to leave before the guards come back '+i),langs:{'?fan':text}}));
  const {inventory,rows}=project(t,lines.slice(0,5),lines.slice(5));
  assert.deepEqual(inventory().scriptLanguages,['en','zh']);
  assert.deepEqual(rows().map(r=>[r.lang,r.langs]),fan.map(text=>['en',{zh:text}]));
});
test('an undecidable project-specific track is omitted as a whole',t=>{
  const {inventory,rows}=project(t,[{...source('...'),langs:{'?fan':'今日は晴れだね。'}}],
    [{...source('...'),langs:{'?fan':'你现在要去哪里？'}}]);
  assert.deepEqual(inventory().scriptLanguages,[]);
  assert.ok(rows().every(r=>!r.langs));
});
test('inventory cache checks the reader and script files before reusing a result',t=>{
  const {file,framed,inventory}=project(t,[source('おはよう')]);
  fs.writeFileSync(file,'label start:');
  inventory().scriptLanguages.push('uk');
  // The launcher loads a fresh reader for each query.
  const id=require.resolve('../services/original-engines/renpy.cjs'),previous=require.cache[id];
  delete require.cache[id];
  try { assert.deepEqual(inventory(require(id)).scriptLanguages,['ja']); }
  finally { require.cache[id]=previous; }
  assert.equal(framed.mock.callCount(),1);
  const stamp=fs.statSync(file).mtime;
  fs.utimesSync(file,stamp,new Date(stamp.getTime()+5000));
  inventory();
  assert.equal(framed.mock.callCount(),2);
  fs.appendFileSync(file,'\n');
  inventory();
  assert.equal(framed.mock.callCount(),3);
  fs.unlinkSync(file);
  inventory();
  assert.equal(framed.mock.callCount(),4);
});
test('100k source rows across 100 files use a bounded work-wide sample',t=>{
  const pool=['I never thought I would see you again after all these years.',
    'Do you really think we can make it to the castle before nightfall?','We have to leave before the guards come back.'];
  const files=Array.from({length:100},(_,s)=>Array.from({length:1000},(_,i)=>({
    kind:'dialogue',lang:'ja',text:'こんにちは'+i,sourceText:pool[i%3]+' '+s+'-'+i})));
  const {inventory}=project(t,...files);
  const start=performance.now();
  assert.deepEqual(inventory().scriptLanguages,['en','ja']);
  assert.ok(performance.now()-start<2000,'100k source rows should not require 100k language classifications');
});

const numbered=(pool,count)=>Array.from({length:count},(_,i)=>pool[i%pool.length]+' '+i);
const japanese=['今日は晴れだね。','彼は何も言わなかった。','ここで待っていてください。','先生、お疲れ様です。'];
const chinese=['你现在要去哪里？','我们走吧。','这是什么东西？','他说他明天会来。'];
test('Japanese and Chinese source lines keep their labels outside the work-wide sample',t=>{
  const {inventory,rows}=project(t,numbered(japanese,3000).map(source),numbered(chinese,300).map(source));
  assert.deepEqual(inventory().scriptLanguages,['ja','zh']);
  const lines=rows();
  assert.equal(lines.filter(r=>r.lang==='ja').length,3000);
  assert.equal(lines.filter(r=>r.lang==='zh').length,300);
  assert.ok(lines.every((r,i)=>r.lang===(i<3000?'ja':'zh')));
});
test('a localized row always keeps its Japanese or Chinese source text for matching',t=>{
  const originals=[...numbered(japanese,3000),...numbered(chinese,300)];
  const {inventory,rows}=project(t,originals.map(sourceText=>({kind:'dialogue',text:'Hello!',lang:'en',sourceText})));
  assert.deepEqual(inventory().scriptLanguages,['en','ja','zh']);
  assert.ok(rows().every((r,i)=>r.lang==='en'&&r.langs?.[i<3000?'ja':'zh']===originals[i]));
});
test('a dominant Latin source covers ambiguous replies without discarding recognized French',t=>{
  const en=['We have to leave before the guards come back.','I never thought I would see you again after all these years.',
    'Thank you for everything you have done for us.'];
  const fr=['Nous devons partir avant que les gardes reviennent.','Merci pour tout ce que tu as fait pour nous.',
    'Je vais chercher quelque chose à manger pendant que tu te reposes.'];
  const {inventory,rows}=project(t,numbered(en,3000).map(source),numbered(fr,300).map(source),[source('OK'),source('...')]);
  assert.deepEqual(inventory().scriptLanguages,['en','fr']);
  const lines=rows();
  assert.equal(lines.slice(0,3000).filter(r=>r.lang==='en').length,3000);
  assert.equal(lines.slice(3000,3300).filter(r=>r.lang==='fr').length,300);
  assert.deepEqual(lines.slice(-2).map(r=>r.lang),['en','']);
});
test('a balanced English and French work preserves unsampled French originals on translated rows',t=>{
  const en=numbered(['We have to leave before the guards come back.'],1600);
  const fr=numbered(['Nous devons partir avant que les gardes reviennent.',
    'Je vais chercher quelque chose à manger pendant que tu te reposes.'],1600);
  const translated=fr.map(sourceText=>({kind:'dialogue',lang:'ja',text:'こんにちは！',sourceText}));
  const {inventory,rows}=project(t,en.map(source),translated);
  assert.deepEqual(inventory().scriptLanguages,['en','fr','ja']);
  const lines=rows();
  assert.ok(lines.slice(0,en.length).every(r=>r.lang==='en'));
  assert.equal(lines.slice(en.length).filter((r,i)=>r.lang==='ja'&&r.langs?.fr===fr[i]).length,fr.length);
});
test('below-threshold French does not introduce a second Latin source',t=>{
  const en=numbered(['We have to leave before the guards come back.'],3000);
  const fr=numbered(['Nous devons partir avant que les gardes reviennent.'],100);
  const {inventory,rows}=project(t,en.map(source),fr.map(source));
  assert.deepEqual(inventory().scriptLanguages,['en']);
  assert.ok(rows().every(r=>r.lang==='en'));
});
test('batch comparisons preserve franc scores across languages, repetitions and hash collisions',()=>{
  const {francAll,ranker}=require('../services/vendor/franc-min/index.cjs');
  const {data}=require('../services/vendor/franc-min/data.cjs');
  const corpus=require('./fixtures/rpgmaker/recognition.json');
  const latin=[...corpus.id,...corpus.pl,'Je vais chercher quelque chose à manger pendant que tu te reposes.',
    'I never thought I would see you again after all these years.','abā acâ abā acâ '.repeat(145)];
  for(const [script,only,lines] of [['Latin',['eng','fra'],latin],['Latin',Object.keys(data.Latin),latin],
    ['Cyrillic',['ukr','rus'],corpus.ru]]){
    const rank=ranker(script,only);
    for(const line of lines){
      const text=line.match(/\p{L}+/gu).join(' ');
      assert.deepEqual(rank(text),francAll(text,{only}),line);
    }
  }
});
test('Russian source remains available on the reading layer',t=>{
  const ru=['Нам нужно уходить отсюда, пока стража не вернулась.','Почему ты не сказал мне правду с самого начала?',
    'Я поищу что-нибудь поесть, пока ты отдыхаешь.'];
  const {inventory,rows}=project(t,numbered(ru,300).map(source));
  assert.deepEqual(inventory().scriptLanguages,['ru']);
  assert.ok(rows().every(r=>r.lang==='ru'));
});

// Simulate a data-only update in a new launcher worker. Keep the game and
// native reader unchanged, and restore the test process's module graph.
function withData(file,change,read){
  const modules=[require.resolve('../services/original-engines/renpy.cjs'),
    require.resolve('../services/original-engines/script-language.cjs'),
    require.resolve('../services/vendor/franc-min/index.cjs')];
  const saved=modules.map(id=>require.cache[id]),entry=require.cache[require.resolve(file)],before=entry.exports;
  try {
    entry.exports=structuredClone(before);
    change(entry.exports);
    for(const id of modules)delete require.cache[id];
    return read(require(modules[0]));
  }finally{
    entry.exports=before;
    modules.forEach((id,i)=>{require.cache[id]=saved[i];});
  }
}
test('a kanji data change invalidates the stored language list',t=>{
  const {inventory}=project(t,[source('你')]);
  assert.deepEqual(inventory().scriptLanguages,['zh']);
  const updated=withData('../services/original-engines/japanese-kanji.json',d=>{d.kanji+='你';},inventory);
  assert.deepEqual(updated.scriptLanguages,[]);
});
test('a trigram model change invalidates the stored language list',t=>{
  const {inventory}=project(t,[source('We have to leave before the guards come back.')]);
  assert.deepEqual(inventory().scriptLanguages,['en']);
  const updated=withData('../services/vendor/franc-min/data.cjs',({data:{Latin}})=>{
    [Latin.eng,Latin.fra]=[Latin.fra,Latin.eng];
  },inventory);
  assert.deepEqual(updated.scriptLanguages,['fr']);
});
test('an alias table change invalidates the stored language list',t=>{
  const {inventory}=project(t,[{...source('...'),langs:{custom:'...'}}]);
  assert.deepEqual(inventory().scriptLanguages,[]);
  const updated=withData('../services/original-engines/renpy-languages.json',d=>d.fr.push('custom'),inventory);
  assert.deepEqual(updated.scriptLanguages,['fr']);
});
