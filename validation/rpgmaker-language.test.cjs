// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const rpg=require('../services/original-engines/rpgmaker.cjs');
// Compare the same event texts with the old scene classifier on the parent revision.
const file=path.join(__dirname,'../services/original-engines/rpgmaker-language.cjs');
const evidence=fs.existsSync(file)?require(file).evidence:input=>{
 const scenes=typeof input==='string'?rpg.scenes(path.dirname(input)).map(f=>rpg.parse(f.read())):input.scenes;
 const language=require('../services/original-engines/scenes.cjs').sceneLanguage(scenes.flatMap(s=>s.lines));
 return {language,languages:language?[language]:[]};
};
const cmd=(code,...parameters)=>({code,parameters});
const say=(...rows)=>[cmd(101,'日本語の顔',0,0,2,'こんにちは、勇者さん'),...rows.map(s=>cmd(401,s))];
const choose=(...options)=>cmd(102,options,0);
const map=list=>({events:[null,{id:1,name:'日本語の名前',pages:[{list}]}]});
function data(t,list,files={}){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'rpg-language-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const d=path.join(dir,'data');
 fs.mkdirSync(d);
 for(const [name,value] of Object.entries({
  'System.json':{locale:'ja_JP',gameTitle:'日本語で遊ぶ',terms:{commands:['アイテム','そうび']}},
  'Actors.json':[null,{name:'こんにちは、勇者さん'}],'MapInfos.json':[null,{name:'はじまりの町'}],
  'Map001.json':map([cmd(250,{name:'日本語の音声'}),cmd(356,'SimpleVoice play こんにちは'),cmd(108,'こんにちは'),
   ...list,cmd(402,0,'前の選択肢'),cmd(0)]),...files
 }))fs.writeFileSync(path.join(d,name),'\ufeff'+JSON.stringify(value));
 return d;
}
function expect(result,language='',languages=language?[language]:[]){
 assert.deepEqual(result,{language,languages});
}
const copies=(text,n=20)=>Array(n).fill(text);
function script(lines){
 return evidence({scenes:[{name:'Map001.json',lines,keys:lines.map((_,i)=>'e1.p0:m#'+(i+1))}]});
}

test('the script language comes from Korean dialogue and choices despite Japanese UI, voices and actors',t=>{
 const dir=data(t,[...say('\\N[1] \\C[2]마을로 돌아가자.','지금 떠날까요?'),choose('예','아니요')]);
 expect(evidence(dir),'ko');
});
test('a pure English common event is not Japanese and face names and branch echoes are not extra tracks',t=>{
 const dir=data(t,[],{'CommonEvents.json':[null,{id:2,list:[...say('Where are you going right now?'),choose('Go to the gate','Stay here')]}]});
 expect(evidence(dir),'en');
});
test('scrolling text in a troop page and a non-CJK script can each supply a language outside the study dictionaries',t=>{
 const dir=data(t,[],{'Troops.json':[null,{id:4,pages:[{list:[cmd(105,2,false),cmd(405,'Où est le village maintenant ?'),cmd(405,'Nous ne pouvons pas rester ici.')]}]}]});
 expect(evidence(dir),'fr');
 expect(evidence(data(t,say('อย่าเพิ่งไปเลย'))),'th');
 expect(evidence(data(t,say('Todos los seres humanos nacen libres e iguales en dignidad y derechos.'))),'es');
});
test('choices count individually and short options cannot be joined into evidence',t=>{
 expect(evidence(data(t,[choose('Yes','No','Come on, help me!','Put me on the ship.')])));
 expect(evidence(data(t,[choose(...copies('마을로 돌아간다'))])),'ko',['ko']);
});
test('messages count by physical row, excluding unknown rows from both thresholds',t=>{
 const en='We can go back to the village together.',fr='Nous devons partir maintenant.';
 expect(evidence(data(t,say(...copies(en),...copies(fr)))),'',['en','fr']);
 expect(script([...copies(en,380),...copies(fr),...copies('...',1000)]),'en',['en','fr']);
 expect(script([...copies(en,381),...copies(fr)]),'en',['en']);
 expect(script([...copies(en,180),...copies(fr)]),'en',['en','fr']);
 expect(script([...copies(en,179),...copies(fr)]),'',['en','fr']);
 expect(script([...copies(en,91),...copies(fr,19)]),'',['en']);
 expect(script(copies(en,19)),'en');
});
test('pre-parsed events use their own script, ignore non-event keys and never reload the installed track',t=>{
 const dir=data(t,say('日本語のシナリオだ。'));
 const scene={name:'Map001.json',...rpg.parse(Buffer.from(JSON.stringify(map(say('우리는 집에 가야 해요.')))))};
 const input={dir,scenes:[scene,{name:'Map002.json',keys:['e2.p0:name#1'],lines:['今すぐ出発しよう。']},
  {name:'Actors.json',keys:['c1:m#1'],lines:['This is the voice of the actor.']}]};
 expect(evidence(input),'ko');
 expect(evidence({dir,scenes:[]}));
});
test('unknown, identifiers and non-script metadata never create English, Chinese or a default Japanese track',t=>{
 for(const list of [[],say('\\N[1]\\I[64]\\V[9]'),say('Alice','BGM_001.ogg','...!?','123','東京'),say('Xylo zafomba kalexn.')]){
  expect(evidence(data(t,list)));
 }
});
test('ordinary Japanese remains Japanese',t=>{
 expect(evidence(data(t,say('この村にはもう戻れないよ。','旅立'))),'ja');
});
test('Chinese dialogue does not need a Japanese edition',t=>{
 expect(evidence(data(t,say('我们现在就要出发了吗？','你要去哪里？'))),'zh');
});
test('short or ambiguous lines do not create spurious language tracks',()=>{
 for(const text of ['Il y a un village en bas.','Je veux en faire un.','Put me on the ship.',
   'Hold on, let me think.','Come on, help me!','I was ready to die.','Who was going to die?',
   'What is that van doing here?','Ta mère est là.','Il est là, ta maman aussi.',
   'Так вам и надо.','Una cosa con te.','yes/no','He went home/came back']){
  assert.deepEqual(script(copies(text)),{language:'',languages:[]},text);
 }
});
test('kana and unambiguous Chinese clauses can coexist without treating everyday kanji as Chinese',()=>{
 expect(script(copies('こんにちは！你现在要去哪里？')),'',['ja','zh']);
 for(const line of ['謝罪するのは明日にしよう。','謝罪、それだけだ。','申請、完了しました。','「謝罪」と書かれた紙',
   '没収、完了しました。','没頭、それしかない。','行く/行かない','そうだ/そうじゃない','あ']){
  assert.deepEqual(script(copies(line)),{language:'ja',languages:['ja']},line);
 }
 for(const line of ['奪還、成功！','感謝感激雨霰！','【称号】無傷生還','謝','請','誰','還','東京','目的地'])expect(script(copies(line)));
});
test('shared Japanese spellings do not cast a Chinese vote, even in a two-line game',()=>{
 for(const line of ['試合終了','任務完了！','作戦終了。','準備完了','戦闘終了','論理的思考','【称号】社交的',
   '旦那様！','没収','光明、苦痛、死亡、温柔…'])expect(script([line]));
 expect(script(['試合終了','任務完了！']));
 expect(script([...copies('おはよう',19),'試合終了','戦闘終了','旦那様！']),'ja');
 for(const line of ['攻击、防御','成功、失败','他說他明天會來。','我們走吧。','你','她','么','呢','击','们','这','说','吗'])expect(script([line]),'zh');
});
test('even a short dominant edition advertises its language',()=>{
 expect(script(['おはよう','こんにちは','さようなら']),'ja',['ja']);
 expect(script(['おはよう','こんにちは','試合終了','任務完了']),'ja',['ja']);
 expect(script([...copies('おはよう',9),'你现在要去哪里？']),'ja',['ja']);
 expect(script(['おはよう','你现在要去哪里？']));
});
test('unsupported and indecisive alphabetic lines cannot be forced into the candidate set',()=>{
 for(const line of ['Co tady děláš v tuhle noční hodinu?', "Don't die on me now, you idiot, not here!",
    'Nemůžu uvěřit, že ses vrátil po tak dlouhé době.','Musíme odejít, než se stráže vrátí.']){
  expect(script(copies(line)));
 }
});
test('review corpus only yields the authored languages or insufficient evidence',()=>{
 const {observe}=require('../services/original-engines/script-language.cjs');
 for(const [expected,text] of require('./fixtures/rpgmaker/review-lines.json')){
  const found=new Set();
  observe(text,found);
  if(found.size)assert.equal([...found].sort().join('+'),expected.split('|')[0],text);
 }
});
const recognition=require('./fixtures/rpgmaker/recognition.json');
const repeatRows=(pool,n)=>Array.from({length:n},(_,i)=>pool[i%pool.length]);
for(const [code,min] of [['ru',6],['id',10],['pl',9]]){
 test('recognize '+code+' dialogue despite related languages in the model',()=>{
  const lines=recognition[code];
  expect(script(repeatRows(lines,60)),code);
  const identified=lines.map(line=>script([line]).language).filter(Boolean);
  assert.ok(identified.length>=min,identified.join(','));
  assert.deepEqual([...new Set(identified)],[code]);
 });
}
test('Russian remains visible alongside English while unsupported editions stay unknown',()=>{
 const {ru,id}=recognition;
 expect(script(repeatRows(ru.slice(1,4),60)),'ru');
 expect(script(repeatRows([id[1],id[2],id[9]],60)),'id');
 const en=['We have to leave before the guards come back.','Thank you for everything you have done for us.'];
 assert.deepEqual(script([...repeatRows(en,200),...repeatRows(ru.slice(1,3),40)]).languages,['en','ru']);
 for(const lines of [
  ['Vad gör du här vid den här tiden på natten?','Jag kan inte tro att du kom tillbaka efter all denna tid.','Vi måste gå innan vakterna kommer tillbaka.'],
  ['Ce faci aici la ora asta din noapte?','Nu pot să cred că te-ai întors după atâta timp.','Trebuie să plecăm înainte să se întoarcă gărzile.'],
 ])expect(script(repeatRows(lines,60)));
});
test('a Traditional Chinese RPG with eight percent untranslated lines still has a dominant language',t=>{
 const tw=recognition['zh-Hant'],ja=['今日は晴れだね。','彼は何も言わなかった。','ここで待っていてください。','先生、お疲れ様です。'];
 expect(evidence(data(t,say(...repeatRows(tw,92),...repeatRows(ja,8)))),'zh');
 assert.ok(tw.filter(text=>script([text]).language==='zh').length>=18);
});
test('Japanese name variants alone do not identify a Chinese track',()=>{
 for(const line of ['堯','邉','皋','皋月'])expect(script([line]));
 expect(script([...copies('今日は晴れだね。',30),...copies('皋月')]),'ja');
});
test('edition cache follows file size, timestamp and membership, not caller mutations',t=>{
 const dir=data(t,say('おはよう')),file=path.join(dir,'Map001.json');
 const read=t.mock.method(rpg,'parse');
 evidence(dir).languages.length=0;
 expect(evidence(dir),'ja');
 assert.equal(read.mock.callCount(),1);
 const stamp=fs.statSync(file).mtime;
 fs.utimesSync(file,stamp,new Date(stamp.getTime()+2000));
 expect(evidence(dir),'ja');
 assert.equal(read.mock.callCount(),2);
 const newer=fs.statSync(file).mtime;
 fs.writeFileSync(file,JSON.stringify(map(say('攻击、防御'))));
 fs.utimesSync(file,newer,newer);
 expect(evidence(dir),'zh');
 fs.writeFileSync(path.join(dir,'Map002.json'),JSON.stringify(map(say('おはよう'))));
 expect(evidence(dir));
});
test('large English games are sampled across the entire edition, including periodic rows',()=>{
 const pool=['I never thought I would see you again after all these years.',
  'Do you really think we can make it to the castle before nightfall?','Yes.'];
 const lines=Array.from({length:100000},(_,i)=>pool[i%pool.length]+' '+i);
 const start=performance.now();
 expect(script(lines),'en');
 assert.ok(performance.now()-start<2000,'100k English event rows should not require 100k classifications');
 expect(script(lines.map((_,i)=>i%2?'おはよう':'你现在要去哪里？')),'',['ja','zh']);
});
test('anonymized MZ and MV event fixtures retain their dominant language',t=>{
 // Sample every 13th / 50th event row plus the reported titles and kana
 // remnants. Mask kana, shared kanji and other Han as あ, 山 and 们.
 const {traceTag,sevenDays}=require('./fixtures/rpgmaker/script-languages.json');
 expect(evidence(data(t,say(...traceTag))),'ja',['ja']);
 expect(evidence(data(t,say(...sevenDays))),'zh',['zh']);
 expect(script([...copies('我们现在出发吧。',100),'エロ EVENT','＜未作成＞メモ','保留のメモ']),'zh',['zh']);
});
test('pre-parsed dialogue, scrolling text and choices omit only expanded actor references',t=>{
 const dir=data(t,[...say('\\N[1] 마을로 돌아가자.'),cmd(105),cmd(405,'\\n[1]'),choose('\\N[1]','돌아가자')]);
 const scenes=rpg.scenes(path.dirname(dir)).map(f=>({name:f.name,...rpg.parse(f.read())}));
 assert.equal(scenes[0].lines[0],'こんにちは、勇者さん 마을로 돌아가자.');
 expect(evidence(dir),'ko');
 expect(evidence({dir,scenes}),'ko');
 expect(evidence(structuredClone({dir,scenes})),'ko');
 const translated=data(t,[...say('\\N[1] 你现在要去哪里？'),cmd(105),cmd(405,'\\n[1]'),choose('\\N[1]','你要走吗？')]);
 const patched=rpg.patchLines(scenes,{dirs:[translated]});
 expect(evidence({scenes:JSON.parse(JSON.stringify(patched))}),'zh');
 const literal=data(t,say(...copies('こんにちは、勇者さん 마을로 돌아가자.')));
 expect(evidence({scenes:rpg.scenes(path.dirname(literal)).map(f=>({name:f.name,...rpg.parse(f.read())}))}),'',['ja','ko']);
});
for(const [text,list] of [['これは夢／現実なの？',say('これは夢／現実なの？')],['行く／行かない',[choose('行く／行かない')]]]){
 test('a slash in a message or choice is not a resource path: '+text,t=>{
  expect(evidence(data(t,list)),'ja');
  expect(evidence(data(t,say('行く、行かない'))),'ja');
  expect(evidence(data(t,say('audio/こんにちは','img/顔/ありがとう.png'))));
 });
}

test('other scripts and identifiers remain separate from alphabetic language detection',()=>{
 for(const [line,lang] of [['Να φύγουμε τώρα;','el'],['아니','ko'],['안녕','ko'],['가자!','ko']])expect(script(copies(line)),lang,[lang]);
 for(const line of ['네','응','Hello world!','Bonjour le monde !','Olá, mundo!','Привіт, світ!','Привет, мир!',
    'Hola, mundo!','Guten Tag.','la la la','de la','no no no','はい.ogg','vo/한국어/01.m4a','YOU_ARE_HERE'])expect(script(copies(line)));
});
test('an unreadable second map does not certify a monolingual edition',t=>{
 const dir=data(t,say('We can go back to the village together.'));
 fs.writeFileSync(path.join(dir,'Map002.json'),'{');
 expect(evidence(dir));
});
