// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* #2834: 9-nine-ここのつここのかここのいろ（9-nine-九次九日九重色）, DeepSeek, the reader in Chinese: the translations came out in English. */
const test=require('node:test'),assert=require('node:assert/strict');
const {englishAnswer,untranslatedJapanese}=require('../core/translation-format.cjs');
const {createTranslationService}=require('../core/providers.cjs');
const LINE='これから学校に行くところなんだ。',EN="I'm on my way to school right now.",ZH='我正要去学校。';
const opts={provider:'deepseek',baseUrl:'https://api.deepseek.com',model:'deepseek-chat',learnerLanguage:'zh'};
function service(reply){const calls=[];
 const s=createTranslationService(async(url,init)=>{calls.push(JSON.parse(init.body));return {ok:true,status:200,json:async()=>({choices:[{message:{content:reply(calls.length,calls.at(-1))}}]})};});
 s.setKey(opts.baseUrl,'k');return {s,calls};}

test('an English sentence is no Chinese translation; names, the words of the line itself and an English reader are left alone',()=>{
 for(const [t,s] of [[EN,LINE],['Good morning, everyone.','みんな、おはよう。'],['“What are you doing?”','「なにしてるの？」']])assert.equal(untranslatedJapanese(t,s,'zh'),true,t);
 for(const [t,s] of [[ZH,LINE],['OK！','いいよ！'],['Noa……','ノアちゃん……'],['Baldr Sky','バルドスカイ'],['See you again','「See you again」って書いてある'],['我听了 Let it be。','レット・イット・ビーを聴いた。'],['No.1','いちばん'],['……','えっと……']])assert.equal(englishAnswer(t,s),false,t);
 assert.equal(untranslatedJapanese(EN,LINE,'en'),false);
});

test('DeepSeek answers in English: the line is asked again without the previous lines and the Chinese answer is shown',async()=>{
 const {s,calls}=service(n=>n===1?EN:ZH);
 assert.equal(await s.translate(LINE,opts),ZH);assert.equal(calls.length,2);
});

test('English twice: nothing is shown or kept, so the next engine takes the line',async()=>{
 const {s,calls}=service(()=>EN);
 assert.equal(await s.translate(LINE,opts),'');assert.equal(calls.length,2);
 await s.translate(LINE,opts);assert.equal(calls.length,4,'not cached');
});

test('a reader learning in English still gets the English answer at once',async()=>{
 const {s,calls}=service(()=>EN);
 assert.equal(await s.translate(LINE,{...opts,learnerLanguage:'en'}),EN);assert.equal(calls.length,1);
});
