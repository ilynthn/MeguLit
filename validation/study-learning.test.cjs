// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'study-words-'));
process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
const {Reader}=require('../services/reader.cjs');
const {dispatch}=require('../services/bridge.cjs');
const pathToDict=path.join(root,'runtime','dictionaries','study');
const runtime={root,folder:path.join(root,'data','config'),libraryOnly:()=>false,emit(){},
  config:()=>({ankiGameMedia:false,aivisSpeed:1.2}),learning:()=>({request:async()=>[{source:'Japanese'}]})};
function readerFor(tag) {
  runtime.launchChoice={id:'book',mode:'learn',languages:[tag,'zh']};
  const reader=new Reader(runtime);
  reader.gameId='book';
  reader.studyLine={displayLanguage:tag,languages:[tag,'zh'],hookSequence:1};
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
    index.add('en','cmudict',{word:'run',phones:'R AH1 N'});
    index.add('en','cmudict',{word:'ran',phones:'R AE1 N'});
    index.add('en','cmudict',{word:'running',phones:'R AH1 N IH0 NG'});
    index.add('en','cmudict',{word:'hello',phones:'HH AH0 L OW1'});
    index.add('en','oewn',{word:'study',pos:'v',definitions:[{gloss:'learn new material'}]});
    index.add('en','oewn',{word:'stop',pos:'v',definitions:[{gloss:'stay still'}]});
    index.add('en','oewn',{word:'can',pos:'v',definitions:[{gloss:'put food into a can'}]});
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
test('an unconfigured drag selection never contacts an automatic translation provider',async()=>{
  const reader=readerFor('en');
  reader.chainTranslate=reader.translator=()=>assert.fail('unexpected provider call');
  const result=await reader.message({type:'lookupTranslate',id:9,args:{text:'She ran',start:0,end:7}});
  assert.equal(result.replies[0].args[1].text,'');
  assert.equal(result.replies[0].args[2],'');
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
  const show=async(tag,sequence)=>{
    const text='She ran home.';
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
  assert.deepEqual(await show('fr',2),[]);
  assert.deepEqual(errors,[]);
});
