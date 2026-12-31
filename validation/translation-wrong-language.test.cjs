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

/* Same game, reported once more on 1.4.48: five rows of English over the picture, marked in the log as coming from the script on this computer */
const {HookNative}=require('../core/hook-native.cjs');
const PAIRS=[['『白巳津川』に残る伝承をモチーフにした難解すぎるストーリーだ。','The show had some convoluted plot based off of local folklore.','以流傳在白巳津川的傳說為題材，劇情過於難懂。'],['ありがとう、みんな。','Thanks.','謝謝大家。'],['「ノアちゃん……」','"Noa..."','「Noa……」']];
function script(column,shape){const events=[];const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>events.push(m),()=>{},()=>0);h.trace=()=>{};h.send=()=>{};
 h.originalText={kind:shape,resolve:text=>{const i=PAIRS.findIndex(p=>p[0]===text||p[column]===text);if(i<0)return {status:'none',indices:[]};
  return {status:'exact',method:'unique',indices:[i],...(shape==='patch'?{translation:PAIRS[i][column]}:{japanese:PAIRS[i][0],captured:PAIRS[i][column]})};}};
 return {h,shown:()=>events.filter(e=>e.type==='hookPatchTranslation').map(e=>e.chinese)};}

test('the English script that comes with a game is not shown as the Chinese translation, its one-word lines neither: the translator gets them',()=>{
 for(const shape of ['patch','original']){const {h,shown}=script(1,shape);
  assert.equal(h.originalTextFor(PAIRS[0][shape==='patch'?0:1]),PAIRS[0][0],'the Japanese line is read as before');
  for(const p of PAIRS){h.originalTextFor(p[shape==='patch'?0:1]);assert.equal(h.scriptTranslation(p[0]),'',shape+': '+p[1]);}
  assert.deepEqual(shown(),[],shape);}
});

test('a Chinese script is shown as before, a line that is only a name included',()=>{
 for(const shape of ['patch','original']){const {h,shown}=script(2,shape);
  for(const p of PAIRS){h.originalTextFor(p[shape==='patch'?0:2]);assert.equal(h.scriptTranslation(p[0]),p[2]);}
  assert.deepEqual(shown(),PAIRS.map(p=>p[2]));}
});

test('an English machine answer kept in the script\'s store by an earlier version is dropped, a Chinese one stays',t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),ot=require('../services/original-text.cjs'),root=fs.mkdtempSync(path.join(os.tmpdir(),'wrong-language-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const first=ot._fillStore(root,'g','a'.repeat(64));first.set(LINE,ZH);first.flush();
 const file=fs.readdirSync(root,{recursive:true}).map(f=>path.join(root,f)).find(f=>fs.statSync(f).isFile()&&fs.readFileSync(f,'utf8').includes(ZH)),saved=JSON.parse(fs.readFileSync(file,'utf8'));
 const next=file.replace('a'.repeat(16),'b'.repeat(16));assert.notEqual(next,file);
 saved.lines[PAIRS[0][0]]=PAIRS[0][1];fs.writeFileSync(next,JSON.stringify(saved));
 const again=ot._fillStore(root,'g','b'.repeat(64));assert.equal(again.get(LINE),ZH);assert.equal(again.has(PAIRS[0][0]),false);
});
