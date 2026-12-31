// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'study-words-'));
process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
const {Reader}=require('../services/reader.cjs');
const {dispatch}=require('../services/bridge.cjs');
const list=require('./helpers/study-common.cjs');
const {common,commonWords,koreanEntry}=require('../tools/study-dictionary-import.cjs');
const pathToDict=path.join(root,'runtime','dictionaries','study');
const runtime={root,folder:path.join(root,'data','config'),libraryOnly:()=>false,emit(){},
  config:()=>({ankiGameMedia:false,aivisSpeed:1.2}),learning:()=>({request:async()=>[{source:'Japanese'}]})};
function readerFor(tag) {
  const languages=[tag,tag.startsWith('zh')?'en':'zh'];
  runtime.launchChoice={id:'book',mode:'learn',languages};
  const reader=new Reader(runtime);
  reader.gameId='book';
  reader.studyLine={displayLanguage:tag,languages,hookSequence:1};
  return reader;
}
test.before(()=>{
  const dbLib=require('../core/study-dictionary.cjs');
  fs.mkdirSync(pathToDict,{recursive:true});
  const db=new (require('node:sqlite').DatabaseSync)(path.join(pathToDict,dbLib.filename));
  try {
    const index=dbLib.writer(db);
    index.add('en','oewn',{word:'run',pos:'v',definitions:[{gloss:'move quickly',ili:'i12345'}]});
    index.add('en','oewn',{word:'watch',pos:'n',definitions:[{gloss:'a timepiece'}]});
    index.add('en','oewn',{word:'watch',pos:'v',definitions:[{gloss:'look attentively'}]});
    index.equivalent('i12345',['跑']);
    index.form('en','ran','run','','v');
    const several=(word,pos,...glosses)=>index.add('en','oewn',{word,pos,definitions:glosses.map(gloss=>({gloss}))});
    common(index,list.words,list.forms);
    index.add('en','oewn',{word:'thing',pos:'n',definitions:[{gloss:'a special situation'},{gloss:'an object',ili:'i2'},{gloss:'a deed',ili:'i3'}]});
    index.equivalent('i2',['东西','事物']);index.equivalent('i3',['行为']);
    index.add('en','zhwiktionary',{word:'thing',pos:'noun',definitions:['在斯堪的纳维亚国家，指立法机关']});
    several('build','v','make by combining parts');several('building','n','a structure with a roof');several('interest','v','excite the curiosity of');
    several('interesting','a','arousing interest');several('back','v','support');several('mean','a','average');several('leave','v','go away');
    index.form('en','left','leave','','v');index.add('en','cmudict',{word:'live',phones:'L AY1 V'});index.add('en','cmudict',{word:'live',phones:'L IH1 V'});
    index.add('en','oewn',{word:'plain',pos:'a',definitions:[{gloss:'no Chinese here'},{gloss:'simple',ili:'i4'}]});index.equivalent('i4',['朴素']);
    several('bare','a','only English');several('things','n','any movable possession');several('worst','n','the least favorable outcome');several('cock','n','obscene terms for penis','an adult male bird');index.form('en','lost','lose','','v');
    for(const [word,pinyin,meaning] of [['得','de2','to obtain'],['得','de5','structural particle'],['着','zhao1','a move in chess'],['着','zhe5','aspect particle']])
      index.add('zh','cedict',{word,pinyin,definitions:[meaning]});
    several('numb','a','without feeling','stunned','indifferent');several('number','n','a quantity');
    several('off','a','not operating');several('offer','n','something offered');several('offer','v','present for acceptance','propose');index.form('en','offer','off','','a');
    several('new','a','not old','fresh');several('news','n','recent information');
    several('cool','a','chilly','calm');several('cooler','n','a refrigerator');several('stranger','n','an unknown person');several('strange','a','odd','foreign');
    several('want','n','a lack');several('want','v','wish for','need');
    several('Book','n','the sacred writings');several('book','n','a written work','a bound volume');
    several('China','n','a country in Asia','an island state');several('china','n','porcelain');
    index.add('en','zhwiktionary',{word:'book',pos:'name',definitions:['姓氏']});
    for(const [word,phones] of [['numb','N AH1 M'],['number','N AH1 M B ER0'],['gonna','G AA1 N AH0']])index.add('en','cmudict',{word,phones});
    index.add('en','oewn',{word:'life',pos:'n',definitions:[{gloss:'a lifetime'}]});
    index.add('en','oewn',{word:'live',pos:'v',definitions:[{gloss:'be alive'}]});
    index.form('en','lives','live','','v');
    index.form('en','lives','life','','n');
    index.add('en','cmudict',{word:'run',phones:'R AH1 N'});
    index.add('en','cmudict',{word:'ran',phones:'R AE1 N'});
    index.add('en','cmudict',{word:'running',phones:'R AH1 N IH0 NG'});
    index.add('en','cmudict',{word:'hello',phones:'HH AH0 L OW1'});
    index.add('en','oewn',{word:'study',pos:'v',definitions:[{gloss:'learn new material'}]});
    index.add('en','oewn',{word:'stop',pos:'v',definitions:[{gloss:'stay still'}]});
    index.add('en','oewn',{word:'can',pos:'v',definitions:[{gloss:'put food into a can'}]});
    const ko=(word,pos,zh,reading,grade='초급')=>index.add('ko','krdict',{word,pos,grade,readings:[reading],
      definitions:[{ko:word,zh,en:'English '+zh,ja:'日本語 '+zh}],id:8,forms:[]});
    ko('먹다','동사','听不见','먹따','고급');
    ko('먹다','동사','吃','먹따');
    ko('읽다','동사','读','익따');
    ko('걷다','동사','走','걷따');
    ko('보다','동사','看','보다');
    ko('기다리다','동사','等','기다리다');
    ko('학생','명사','学生','학쌩');
    ko('이다','조사','是','이다');
    ko('나','대명사','我','나');
    ko('나다','동사','发生','나다');
    ko('는','조사','主题','는');
    index.form('ko','나는','나다','나는','동사');
    index.form('ko','내가','나','내가','대명사');
    index.form('ko','걸어','걷다','거러','동사');
    index.form('ko','보아','보다','보아','동사');
    index.form('ko','기다리어','기다리다','기다리어','동사');
    const zh=(word,traditional,pinyin,meaning)=>index.add('zh','cedict',{word,traditional,pinyin,
      definitions:[meaning]},[word,traditional]);
    zh('银行','銀行','yin2 hang2','bank');
    zh('行','行','hang2','line');
    zh('行','行','xing2','walk');
    zh('旅行','旅行','lu:3 xing2','travel');
    zh('喜欢','喜歡','xi3 huan5','enjoy');
    index.finish();
  } finally { db.close(); }
});
test.after(()=>{
  runtime.studyLearning?.close();
  fs.rmSync(root,{recursive:true,force:true,maxRetries:5});
});

test('an English click resolves the displayed inflection and its own pronunciation at Unicode character offsets',async()=>{
  const reader=readerFor('en'),text='🌹 She ran home.';
  const tokens=await reader.invoke('tokenize_text',{text});
  const ran=tokens.find(t=>t.surface==='ran');
  assert.ok(ran);
  assert.deepEqual([ran.start,ran.end,ran.base_form,ran.reading],[6,9,'run','ɹæn']);
  assert.equal(tokens.map(t=>t.surface).join(''),text);
  const result=await reader.invoke('lookup_at_position',{text,position:7});
  assert.equal(result.surface,'ran');
  assert.equal(result.morphology.base,'run');
  assert.equal(result.reading,'ɹæn');
  assert.equal(result.lemmaReading,'ɹʌn');
  assert.deepEqual(result.morphology.forms,['词形变化']);
  reader.uiLanguage=()=>'ja';
  assert.deepEqual((await reader.invoke('lookup_at_position',{text,position:7})).morphology.forms,['語形変化']);
  reader.uiLanguage=()=>'en';
  assert.deepEqual((await reader.invoke('lookup_at_position',{text,position:7})).morphology.forms,['inflection']);
  assert.equal(result.entries[0].source,'oewn');
  assert.ok(result.entries[0].definitions[0].includes('跑'));
  assert.deepEqual(result.entries[0].senses[0].zh,['跑']);
  assert.equal(await reader.invoke('lookup_at_position',{text,position:0}),null);
});

test('main dictionary, native IPC and the selection popup share the same local English result',async()=>{
  const reader=readerFor('en-US');
  const args={text:'running',start:0,end:7};
  const result=await reader.invoke('lookup_exact',args);
  const reply=await reader.message({type:'learningRequest',id:4,engine:'unidic',command:'lookup_exact',args,language:'zh',result:{entries:[{spellings:['stale']}]}});
  assert.equal(reply.replies[0].method,'learningDeliver');
  assert.deepEqual(reply.replies[0].args,[4,result,'']);
  const rows=await dispatch({action:'dictionary',source:'local',query:args.text,studyLanguage:'en-US',language:'zh'},runtime);
  assert.equal(result.morphology.base,'run');
  assert.equal(result.reading,'ˈɹʌnɪŋ');
  assert.equal(rows[0].spelling,'run');
  assert.equal(rows[0].definition,result.entries[0].definitions[0]);
  assert.equal(rows[0].source,'oewn');
});
test('indexed lives resolves to life after their and live after she',async()=>{
  const reader=readerFor('en');
  for(const [text,lemma] of [['their lives','life'],['she lives','live']]){
    const result=await reader.invoke('lookup_at_position',{text,position:text.indexOf('lives')});
    assert.equal(result.morphology.base,lemma);
    assert.equal(result.entries[0].spellings[0],lemma);
  }
});
test('regular inflections require a known lemma, contractions do not return the food sense first',async()=>{
  const reader=readerFor('en');
  const tokens=await reader.invoke('tokenize_text',{text:'Hello! They studied, stopped, and can’t.'});
  const find=s=>tokens.find(t=>t.surface===s);
  assert.equal(find('Hello')?.reading,'həˈloʊ');
  assert.equal(find('studied').base_form,'study');
  assert.equal(find('stopped').base_form,'stop');
  assert.equal(find('can’t').base_form,'can');
  assert.equal((await reader.invoke('lookup_at_position',{text:'We watch TV',position:4})).entries[0].definitions[0],'look attentively');
  assert.equal((await reader.invoke('lookup_at_position',{text:'my watch',position:4})).entries[0].definitions[0],'a timepiece');
  const result=await reader.invoke('lookup_exact',{text:'can’t',start:0,end:5});
  assert.equal(result.entries[0].source,'grammar');
  assert.match(result.entries[0].definitions[0],/否定/);
  await assert.rejects(reader.invoke('lookup_exact',{text:'run',start:-1,end:2}),/INVALID/);
});
test('a common word is not cut down to a shorter one, and its usual sense comes first',async()=>{
  const reader=readerFor('en');
  const look=async text=>reader.invoke('lookup_exact',{text,start:0,end:text.length});
  for(const [text,base,sense] of [['number','number','数字；号码；数量'],['offer','offer','present for acceptance'],['news','news','recent information'],
    ['stranger','stranger','an unknown person'],['cooler','cool','chilly'],['want','want','wish for'],['book','book','a written work'],
    ['Book','book','a written work'],['China','china','a country in Asia'],['china','china','porcelain']]){
    const result=await look(text);
    assert.equal(result.morphology.base,base,text);
    assert.equal(result.entries.find(e=>e.source!=='zhwiktionary').definitions[0],sense,text);
    assert.notEqual(result.entries[0].definitions[0],'姓氏',text);
  }
  const spoken=await look('gonna');
  assert.match(spoken.entries[0].definitions[0],/going to/);
  assert.equal(spoken.reading,'ˈɡɑnə');
});
test('the common word list answers first, in the part of speech the sentence uses, and is not repeated by the big dictionary',async()=>{
  const reader=readerFor('en'),listed=commonWords(list.words,'').words;
  const at=async(text,word,lang)=>reader.invoke('lookup_at_position',{text,position:text.indexOf(word)},lang);
  for(const [word,entries] of listed){
    const result=await at(word,word),first=result.entries[0];
    assert.equal(first.source,'common',word);assert.equal(first.dictionary,'MeguLit');
    assert.equal(result.morphology.base,word.toLowerCase());assert.equal(first.spellings[0],word);assert.equal(first.pos[0],entries[0].pos,word);
    assert.deepEqual(first.definitions,entries[0].definitions.map(d=>d.zh));
  }
  for(const [text,word,base,pos,said] of [['I live here','live','live','v','lɪv'],['a live show','live','live','a','laɪv'],['It is live','live','live','a','laɪv'],
    ['my back hurts','back','back','n'],['the back door','back','back','a'],['They back me','back','back','v'],['come back','back','back','r'],
    ['He is mean','mean','mean','a'],['you mean it','mean','mean','v'],['the old building','building','building','n'],
    ['They are building a house','building','build','v'],['This is interesting','interesting','interesting','a'],
    ['He went home','went','go','v'],['He left','left','leave','v'],['my left hand','left','left',''],['Tom left the room','left','leave','v'],['I am lost','lost','lost','a'],['We lost','lost','lose','v'],['I have lost it','lost','lose','v'],['He was shot','shot','shoot','v'],['a shot','shot','shot','n'],['the worst day','worst','bad','a'],['the things','things','thing','n'],['new things','things','thing','n'],['pretty good','pretty','pretty','r'],['like a dog','like','like','prep'],['I like a dog','like','like','v'],['blue eyes','eyes','eye','n'],['on monday','monday','Monday','n'],['to work','work','work','v'],['my work','work','work','n']]){
    const result=await at(text,word);
    assert.equal(result.morphology.base,base==='Monday'?'monday':base,text);assert.equal(result.entries[0].spellings[0],base,text);if(pos)assert.equal(result.morphology.wordClass,pos,text);if(said)assert.equal(result.reading,said,text);
  }
  assert.deepEqual((await at('I am lost','lost')).entries.slice(0,2).map(e=>e.spellings[0]),['lost','lose']);
  assert.deepEqual((await at('cock','cock')).entries[0].definitions,['an adult male bird','obscene terms for penis'],'the coarse sense stays, after the ordinary one');
  const thing=(await at('thing','thing')).entries;
  assert.deepEqual(thing.map(e=>e.source),['common','zhwiktionary','oewn']);
  assert.deepEqual(thing[2].definitions,['行为 · a deed','a special situation'],'东西 is already said, and the sense without Chinese comes last');
  assert.deepEqual((await at('building','building')).entries.map(e=>e.spellings[0]),['building','build','building','build']);
});
test('the common word list is Japanese for Japanese readers and leaves the English glosses to English readers',()=>{
  const {StudyLearning}=require('../services/study-learning.cjs'),learning=new StudyLearning(root);
  const look=lang=>learning.request('lookup_exact',{text:'thing',start:0,end:5},'en',lang).entries;
  try{
    assert.deepEqual(look('ja')[0].definitions,['もの、こと']);
    assert.deepEqual(look('en').map(e=>e.source).includes('common'),false);
    assert.deepEqual(look('en')[0].definitions,['a special situation','an object','a deed']);
    const sense=text=>learning.request('lookup_exact',{text,start:0,end:text.length},'en','zh').entries[0].definitions;
    assert.deepEqual(sense('plain'),['朴素 · simple','no Chinese here']);assert.deepEqual(sense('bare'),['only English']);
  }finally{learning.close();}
});
test('a mistake in the common word list names its line, and the shipped list has none',()=>{
  const shipped=name=>fs.readFileSync(path.join(__dirname,'../tools',name),'utf8');
  assert.ok(commonWords(shipped('study-common-en.jsonl'),shipped('study-common-en-forms.jsonl')).words.size>0);
  const good='{"w":"thing","s":[{"p":"n","zh":"东西","ja":"もの"}]}';
  assert.throws(()=>commonWords(good+'\n'+good,''),/words line 2.*twice/);
  assert.throws(()=>commonWords('{"w":"a","s":[{"p":"x","zh":"一","ja":"一"}]}',''),/line 1.*part of speech/);
  assert.throws(()=>commonWords('{"w":"a","s":[{"p":"n","zh":"一"}]}',''),/line 1.*no ja/);
  assert.throws(()=>commonWords(good,'{"f":"went"}'),/forms line 1/);
});
test('Chinese glosses are stored in simplified characters, one script only',async()=>{
  const {englishWiktionary}=require('../tools/study-dictionary-import.cjs'),added=[],file=path.join(root,'wiki.jsonl');
  fs.writeFileSync(file,JSON.stringify({word:'issue',pos:'noun',lang_code:'en',translations:[{code:'cmn',word:'問題 /问题',sense:'problem'},{code:'cmn',word:'議題',sense:'problem'},{code:'cmn',word:'问题',sense:'problem'}]}));
  await englishWiktionary(file,{add:(...row)=>added.push(row)});
  assert.deepEqual(added[0][2].definitions,[{gloss:'problem',zh:['问题','议题']}]);
  await koreanEntry({val:1,Lemma:{feat:{att:'writtenForm',val:'문제'}},Sense:{feat:{att:'definition',val:'질문'},Equivalent:{feat:[{att:'language',val:'중국어'},{att:'lemma',val:'問題'}]}}},{add:(...row)=>added.push(row),form(){}});
  assert.equal(added[1][2].definitions[0].zh,'问题');
});
test('a single Chinese character is read its usual way first',async()=>{
  const reader=readerFor('zh-CN');
  for(const [text,reading] of [['行','xíng'],['得','de'],['着','zhe']]){
    const result=await reader.invoke('lookup_exact',{text,start:0,end:1});
    assert.equal(result.reading,reading);assert.equal(result.entries[0].readings[0],reading);
  }
});
test('Korean readings and contextual conjugations stay bound to the clicked word across lookups',async()=>{
  const reader=readerFor('ko-KR');
  const text='🌙 나는 학생입니다. 내가 먹었어요. 읽어요 걸었어요 봤어요 기다려요';
  const all=await reader.invoke('tokenize_text',{text});
  assert.equal(all.map(t=>t.surface).join(''),text);
  for(const t of all)assert.equal([...text].slice(t.start,t.end).join(''),t.surface);
  assert.deepEqual(all.filter(t=>t.isWordLike).map(t=>t.base_form),
    ['나','는','학생','이다','나','먹다','읽다','걷다','보다','기다리다']);
  assert.equal(all.find(t=>t.surface==='읽어요').reading,'일거요');
  const {start,end}=all.find(t=>t.surface==='먹었어요');
  const result=await reader.invoke('lookup_at_position',{text,position:start+1});
  assert.deepEqual([result.surface,result.reading,result.lemmaReading],['먹었어요','머거써요','먹따']);
  assert.deepEqual(result.entries[0].definitions,['吃']);
  const preview=await reader.v4('word',{text,start,end,entryId:result.entries[0].id});
  assert.deepEqual([preview.base,preview.surface,preview.studyLanguage,preview.meaning],['먹다','먹었어요','ko-KR','吃']);
  const [item]=await dispatch({action:'dictionary',source:'local',studyLanguage:'ko-KR',query:'먹었어요',language:'ja'},runtime);
  assert.deepEqual([item.spelling,item.reading,item.definition,item.surface],['먹다','먹따','日本語 吃','먹었어요']);
  assert.match(item.sourcePage,/krdict\.korean\.go\.kr/);
  const speech=[];
  reader.studySpeech={synthesize:(value,tag)=>speech.push([value,tag])};
  await reader.v4('speak',{text,start,end});
  assert.deepEqual(speech,[['먹었어요','ko-KR']]);
});
test('Chinese clicks retain both spellings, the selected sense and the word-specific tone of 行',async()=>{
  const reader=readerFor('zh-Hant'),text='🌙銀行喜歡旅行';
  const terms=(await reader.invoke('tokenize_text',{text})).filter(t=>t.isWordLike);
  assert.deepEqual(terms.map(t=>[t.start,t.end,t.surface,t.reading]),[
    [1,3,'銀行','yín háng'],[3,5,'喜歡','xǐ huan'],[5,7,'旅行','lǚ xíng']]);
  const result=await reader.invoke('lookup_at_position',{text,position:2});
  assert.deepEqual(result.entries[0].spellings,['銀行','银行']);
  const word=await reader.v4('word',{text,start:1,end:3});
  assert.deepEqual([word.base,word.reading,word.simplified,word.traditional,word.meaning],['銀行','yín háng','银行','銀行','bank']);
  const [{definition,reading}]=await dispatch({action:'dictionary',source:'local',studyLanguage:'zh-Hans',query:'银行'},runtime);
  assert.equal(definition,word.meaning);
  assert.equal(reading,word.reading);
  const args={text:'行',start:0,end:1};
  const second=(await reader.invoke('lookup_exact',args)).entries[1];
  const alt=await reader.v4('word',{...args,entryId:second.id});
  assert.deepEqual([alt.reading,alt.meaning],['háng','line']);
  await assert.rejects(reader.v4('word',{...args,entryId:'ko/krdict/0'}),/INVALID_READER_ENTRY/);
});
test('licensed Korean and Chinese data resolve in-context irregular forms, pronouns and polyphonic words',
 {skip:!process.env.MEGULIT_STUDY_TEST_PACK},t=>{
  const service=new (require('../services/study-learning.cjs').StudyLearning)(process.env.MEGULIT_STUDY_TEST_PACK);
  t.after(()=>service.close());
  const terms=(text,tag)=>service.request('tokenize_text',{text},tag).filter(t=>t.isWordLike);
  const korean='나는 너를 좋아해 내가 네가 제가 갔어요 들었어요 봤어요 걸었어요 도왔어요 아름다웠어요 기다려요 먹었습니다 학교에서 책을 읽어요';
  assert.deepEqual(terms(korean,'ko').map(t=>t.base_form),[
    '나','는','너','를','좋아하다','나','너','저','가다','듣다','보다','걷다','돕다','아름답다','기다리다','먹다','학교','에서','책','을','읽다']);
  assert.deepEqual(terms('女兒在重慶銀行工作。銀行行長喜歡旅行。','zh-Hant').map(t=>t.reading),
    ['nǚ ér','zài','Chóng qìng','yín háng','gōng zuò','yín háng','háng zhǎng','xǐ huan','lǚ xíng']);
});
test('Yomitan imports are scoped to the selected language, including a non-core language',async()=>{
  const file=path.join(root,'term_bank_1.json');
  fs.writeFileSync(file,JSON.stringify([['run','ɹʌn','','',0,['my English sense'],1,'']]));
  const added=await dispatch({action:'user_dict_import',path:file,studyLanguage:'en',name:'Course notes'},runtime);
  const user=require('../services/user-dictionaries.cjs');
  assert.deepEqual(user.lookup(root,['run']),[]);
  assert.equal(user.lookup(root,['run'],{studyLanguage:'en'})[0].dictionary.name,'Course notes');
  const reader=readerFor('en');
  const hit=await reader.invoke('lookup_exact',{text:'ran',start:0,end:3});
  assert.ok(hit.entries.some(e=>e.dictionary==='Course notes'&&e.definitions[0]==='my English sense'));
  assert.equal(added.dictionaries.at(-1).studyLanguage,'en');
  fs.writeFileSync(file,JSON.stringify([['demain','də.mɛ̃','','',0,['明天'],1,'']]));
  await dispatch({action:'user_dict_import',path:file,studyLanguage:'fr',name:'French'},runtime);
  const fr=await readerFor('fr').invoke('lookup_at_position',{text:'À demain.',position:3});
  assert.equal(fr.entries[0].definitions[0],'明天');
  assert.equal(fr.studyLanguage,'fr');
  assert.equal((await readerFor('fr').invoke('tokenize_text',{text:'Demain.'}))[0].reading,'də.mɛ̃');
});
test('legacy or Japanese study still uses the original Japanese provider unchanged',async()=>{
  const reader=readerFor('ja');
  assert.deepEqual(await reader.invoke('tokenize_text',{text:'こんにちは'}),[{source:'Japanese'}]);
  runtime.launchChoice=null;
  assert.deepEqual(await reader.invoke('tokenize_text',{text:'明日'}),[{source:'Japanese'}]);
});

test('word preview and click speak the inflected surface once and keep voices apart by language',async()=>{
  const {StudySpeech,voices}=require('../services/study-speech.cjs');
  const calls=[],reader=readerFor('en');
  const speech=reader.studySpeech=new StudySpeech(async request=>{
    calls.push(request);
    return {format:'wav',data:request.languages[0]};
  });
  const args={text:'She ran home.',start:4,end:7};
  const word=await reader.v4('word',args);
  assert.equal(word.base,'run');
  assert.equal(word.reading,'ɹæn');
  assert.equal(word.lemmaReading,'ɹʌn');
  const [first,second]=await Promise.all([reader.v4('prefetch',args),reader.v4('speak',args)]);
  assert.deepEqual(first,{ready:true});
  assert.equal(second.data,'en-US');
  assert.deepEqual(calls,[{text:'ran',speed:1.2,languages:['en-US','en-GB']}]);
  assert.equal((await speech.synthesize('ran','ko',{aivisSpeed:1.2})).data,'ko-KR');
  assert.equal(voices('zh-Hant')[0],'zh-TW');
  assert.equal(voices('en-GB')[0],'en-GB');
  await assert.rejects(speech.synthesize('same','und'),/本地语音/);
  await assert.rejects(speech.synthesize('a'.repeat(401),'en'),/INVALID_SPEECH_TEXT/);
  assert.equal(calls.length,2);
  let failed=false;
  const retry=new StudySpeech(async()=>{if(!failed){failed=true;throw Error('missing');}return 'ok';});
  await assert.rejects(retry.synthesize('run','en'),/missing/);
  assert.equal(await retry.synthesize('run','en'),'ok');
});
test('selection translation survives late assistance but expires when the next line arrives',async()=>{
  const reader=readerFor('en');
  reader.prefs=()=>({provider:'gpt'});reader.loadKeys=()=>{};
  reader.studyLine.text='She ran';
  for(const advance of [false,true]){
    let finish;
    reader.translator=()=>({translate:()=>new Promise(resolve=>{finish=resolve;})});
    const pending=reader.message({type:'lookupTranslate',id:9,args:{text:'She ran',start:0,end:7}});
    await new Promise(resolve=>setImmediate(resolve));
    reader.studyLine={...reader.studyLine,assist:{text:'她跑了'},hookSequence:advance?2:1};
    finish('她跑了');
    const reply=(await pending).replies[0].args;
    assert.equal(reply[2],advance?'SENTENCE_EXPIRED':'');
    if(!advance)assert.equal(reply[1].text,'她跑了');
  }
});
test('an unconfigured drag selection never contacts an automatic translation provider',async()=>{
  const reader=readerFor('en');
  reader.chainTranslate=reader.translator=()=>assert.fail('unexpected provider call');
  const result=await reader.message({type:'lookupTranslate',id:9,args:{text:'She ran',start:0,end:7}});
  assert.equal(result.replies[0].args[1].text,'');
  assert.equal(result.replies[0].args[2],'');
});
test('only a Japanese lookup renders Weblio when the upper language changes in the same reader',async t=>{
  const reader=readerFor('en');
  t.mock.method(runtime,'learning',()=>({request:async(command,{text})=>command==='lookup_at_position'
    ?{start:0,end:2,surface:text,entries:[{spellings:[text],readings:['ぎんこう'],definitions:['银行']}]}
    :[]}));
  const rig=await require('./helpers/study-reader.cjs').openReader(t,r=>{
    if(r.type==='learningRequest')return reader.message(r);
    return {replies:[]};
  });
  if(!rig)return;
  const {page,send,calls,errors}=rig;
  const card=page.locator('.megulit-selection-card');
  const counts={};
  let hookSequence=0;
  for(const [tag,text] of [['ja','銀行'],['en','ran'],['ko','먹었어요'],['zh','银行'],['zh-Hant','銀行'],['ja-JP','銀行']]){
    const languages=runtime.launchChoice.languages=[tag,tag.startsWith('ja')?'en':'ja'];
    const studyLine=reader.studyLine={original:text,text,languages,displayLanguage:tag,hookSequence:++hookSequence,
      assist:{text:tag.startsWith('ja')?'bank':'訳文',source:'script'}};
    await send({hookSource:text,hookActive:true,hookSequence,hookSourceOrigin:'hook',hookRecovering:true,studyLine});
    await page.waitForFunction(n=>window.__megulitChinese.studyLine?.hookSequence===n,hookSequence,{timeout:4000});
    await page.locator('.megulit-hook-reader .sentence-text .char-token').first().click({timeout:4000});
    await card.locator('.megulit-word-heading strong').waitFor({timeout:4000});
    const buttons=card.locator('button').filter({hasText:/^Weblio$/});
    counts[tag]=await buttons.count();
    assert.equal(await card.locator('.megulit-weblio').count(),counts[tag]);
    if(tag.startsWith('ja'))assert.ok(await buttons.isVisible());
    await card.locator('header button').first().click({timeout:2500});
  }
  assert.deepEqual(counts,{ja:1,en:0,ko:0,zh:0,'zh-Hant':0,'ja-JP':1});
  assert.equal(calls.some(c=>c.action==='weblio'),false);
  assert.deepEqual(errors,[]);
});
test('real reader annotates only the upper line, opens its local entry and isolates same-text lookups by language',async t=>{
  const reader=readerFor('en');
  const allowed=new Set(['word','load','prefetch','speak']);
  reader.studySpeech={synthesize:async()=>({format:'wav',data:''})};
  const rig=await require('./helpers/study-reader.cjs').openReader(t,r=>{
    if(r.type==='learningRequest'||r.type==='v4'&&allowed.has(r.action))return reader.message(r);
    return {replies:[]};
  });
  if(!rig)return;
  const {page,send,calls,errors}=rig;
  const show=async(tag,sequence,text='She ran home.')=>{
    runtime.launchChoice.languages=[tag,'ja'];
    const studyLine=reader.studyLine={original:'彼女は家に走った。',text,languages:[tag,'ja'],displayLanguage:tag,
      hookSequence:sequence,assist:{text:'彼女は家に走った。',source:'script'}};
    await send({hookSource:text,hookActive:true,hookSequence:sequence,hookSourceOrigin:'hook',hookRecovering:true,studyLine});
    await page.waitForFunction(n=>window.__megulitChinese.studyLine?.hookSequence===n,sequence,{timeout:3000});
    return page.evaluate(text=>window.__megulitChinese.rubyAnnotations(text),text);
  };
  await page.evaluate(()=>window.__megulitChinese.applyGalPreferences({furigana:true}));
  assert.deepEqual(await show('en',1),[{start:4,end:7,reading:'ɹæn'}]);
  const chars=page.locator('.megulit-hook-reader .sentence-text .char-token');
  await chars.nth(5).click({timeout:3500});
  const card=page.locator('.megulit-selection-card');
  assert.equal(await card.locator('.megulit-word-heading strong').textContent({timeout:3000}),'run');
  assert.match(await card.textContent(),/跑/);
  assert.equal(await page.locator('.megulit-hook-reader .megulit-cn-output .char-token').count(),0);
  assert.equal(calls.some(c=>['mojiFacts','weblio','userDict'].includes(c.action)),false);
  await card.locator('header button').first().click({timeout:2500});
  assert.deepEqual(await show('fr',2),[]);
  for(const [tag,seq,text,reading,meaning,lemma] of [
    ['ko',3,'먹었어요','머거써요','吃','먹다'],['zh-Hant',4,'銀行','yín háng','bank','銀行']
  ]){
    assert.deepEqual(await show(tag,seq,text),[{start:0,end:[...text].length,reading}]);
    await chars.nth(1).click({timeout:3000});
    assert.equal(await card.locator('.megulit-word-heading strong').textContent({timeout:3000}),lemma);
    assert.ok((await card.textContent()).includes(meaning));
    assert.equal(await page.locator('.megulit-hook-reader .megulit-cn-output .char-token').count(),0);
    await card.locator('header button').first().click({timeout:2500});
  }
  assert.equal(calls.some(c=>['mojiFacts','weblio','userDict'].includes(c.action)),false);
  assert.deepEqual(errors,[]);
});
