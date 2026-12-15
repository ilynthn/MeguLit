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
function expect(result,...languages){
 assert.equal(result.language,languages.length===1?languages[0]:'');
 assert.deepEqual(result.languages,languages);
}

test('the script language comes from Korean dialogue and choices despite Japanese UI, voices and actors',t=>{
 const dir=data(t,[...say('\\N[1] \\C[2]마을로 돌아가자.','지금 떠날까요?'),choose('예','아니요')]);
 expect(evidence(dir),'ko');
});
test('a pure English common event is not Japanese and face names and branch echoes are not extra tracks',t=>{
 const dir=data(t,[],{'CommonEvents.json':[null,{id:2,list:[...say('Where are you going?'),choose('Go to the gate','Stay here')]}]});
 expect(evidence(dir),'en');
});
test('scrolling text in a troop page and a non-CJK script can each supply a language outside the study dictionaries',t=>{
 const dir=data(t,[],{'Troops.json':[null,{id:4,pages:[{list:[cmd(105,2,false),cmd(405,'Où est le village ?'),cmd(405,'Nous ne pouvons pas rester ici.')]}]}]});
 expect(evidence(dir),'fr');
 expect(evidence(data(t,say('อย่าเพิ่งไปเลย'))),'th');
 expect(evidence(data(t,say('¿Dónde está la salida?'))),'es');
});
test('choice-only text counts even without dialogue, including a second language among many repeated messages',t=>{
 expect(evidence(data(t,[choose('Yes','No')])),'en');
 const dir=data(t,[...Array.from({length:16},()=>say('今すぐ出発しよう。')).flat(),choose('지금 떠난다','마을로 돌아간다')]);
 expect(evidence(dir),'ja','ko');
});
test('two Latin-script languages in the actual text are kept separate, including in a single message',t=>{
 const dir=data(t,[...say('We must leave the village now.','Nous devons partir maintenant.'),choose('Where are we going?','Où est le chemin ?')]);
 expect(evidence(dir),'en','fr');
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
for(const text of ['Il y a un village en bas.','Je veux en faire un.']){
 test('French words shared with Spanish do not add a second track: '+text,t=>{
  expect(evidence(data(t,say(text))),'fr');
 });
}
test('Chinese and Japanese clauses count separately, but Japanese kanji stay Japanese',t=>{
 expect(evidence(data(t,say('こんにちは！你现在要去哪里？'))),'ja','zh');
 expect(evidence(data(t,say('謝罪するのは明日にしよう。'))),'ja');
});
test('pre-parsed dialogue, scrolling text and choices omit only expanded actor references',t=>{
 const dir=data(t,[...say('\\N[1] 마을로 돌아가자.'),cmd(105),cmd(405,'\\n[1]'),choose('\\N[1]','돌아가자')]);
 const scenes=rpg.scenes(path.dirname(dir)).map(f=>({name:f.name,...rpg.parse(f.read())}));
 assert.equal(scenes[0].lines[0],'こんにちは、勇者さん 마을로 돌아가자.');
 expect(evidence(dir),'ko');
 expect(evidence({dir,scenes}),'ko');
 const literal=data(t,say('こんにちは、勇者さん 마을로 돌아가자.'));
 expect(evidence({scenes:rpg.scenes(path.dirname(literal)).map(f=>({name:f.name,...rpg.parse(f.read())}))}),'ja','ko');
});
for(const [text,list] of [['これは夢／現実なの？',say('これは夢／現実なの？')],['行く／行かない',[choose('行く／行かない')]]]){
 test('a slash in a message or choice is not a resource path: '+text,t=>{
  expect(evidence(data(t,list)),'ja');
  expect(evidence(data(t,say('行く、行かない'))),'ja');
  expect(evidence(data(t,say('audio/こんにちは','img/顔/ありがとう.png'))));
 });
}

test('short messages can use a shared word with specific evidence, never a shared word on its own',t=>{
 for(const [text,lang] of [['Hello world!','en'],['Bonjour le monde !','fr'],['Olá, mundo!','pt'],['Привіт, світ!','uk'],
    ['Привет, мир!','ru'],['Hola, mundo!','es'],['Vamos a buscar la puerta.','es'],['Guten Tag.','de'],['Να φύγουμε τώρα;','el']]){
  expect(evidence(data(t,say(text))),lang);
 }
 for(const text of ['la la la', 'de la', 'no no no', 'はい.ogg', 'vo/한국어/01.m4a', 'YOU_ARE_HERE', '目的地']){
  expect(evidence(data(t,say(text))));
 }
});
test('an unreadable second map does not certify a monolingual edition',t=>{
 const dir=data(t,say('The village is here.'));
 fs.writeFileSync(path.join(dir,'Map002.json'),'{');
 expect(evidence(dir));
});
