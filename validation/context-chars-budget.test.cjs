// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 owner: 「限制 token 每家根本不一样消耗多少 你咋知道翻译句子耗费多少 token 呢」. The context budget was a token count
   MeguLit computed itself (one per kana or kanji) for every provider alike, and the settings estimate multiplied fixed per-line
   constants: neither was what a provider counts. Now the budget is in characters, the same for every engine, and the estimate takes
   the tokens per character each engine reported in the usage of its answers. Requests go to fake endpoints; the samples are kept in
   a temporary folder, never the user's. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-context-chars-'));
process.env.MEGULIT_ROOT=path.join(tmp,'root');process.env.MEGULIT_WORK=path.join(tmp,'work');
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
const {createTranslationService,resolveOptions}=require('../core/providers.cjs');
const budget=require('../core/context-budget.cjs');
const page=()=>import('data:text/javascript;base64,'+fs.readFileSync(path.join(__dirname,'../web/translation-settings.js')).toString('base64'));

const KANA='あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん';
const line=i=>{let s='',x=i*7919+13;for(let k=0;k<30;k++){s+=KANA[x%KANA.length];x=Math.floor(x/3)+i*31+k*17;}return '「'+s+'」';};
const charsOf=messages=>messages.reduce((n,m)=>n+[...String(m.content)].length,0);
/* a provider whose tokenizer gives `rate` tokens per character, reporting it in the form `shape` uses */
function provider(rate,shape,folder){
 const bodies=[];
 const usage=n=>shape==='anthropic'?{usage:{input_tokens:Math.round(n*rate*0.4),cache_read_input_tokens:Math.round(n*rate*0.6),output_tokens:9}}
  :shape==='gemini'?{usageMetadata:{promptTokenCount:Math.round(n*rate),candidatesTokenCount:9}}:{usage:{prompt_tokens:Math.round(n*rate),completion_tokens:9}};
 const service=createTranslationService(async(url,request)=>{const body=JSON.parse(request.body);bodies.push(body);
  return {ok:true,json:async()=>({choices:[{message:{content:'这是第'+bodies.length+'句的译文'}}],...usage(charsOf(body.messages))})};},'k',
  {onUsage:(key,row)=>require('../core/usage-meter.cjs').open(folder).record(key,row)});
 for(const name of ['deepseek','claude','gemini'])service.setKey(resolveOptions({provider:name}).baseUrl,'k');
 return {service,bodies};
}
const previousOf=body=>{try{return JSON.parse(body.messages.at(-1).content).previous||[];}catch{return [];}};

test('the same previous lines go to two engines whose tokenizers differ: both are cut by the same character budget',async()=>{
 const folder=path.join(tmp,'cut');
 const cheap=provider(0.6,'openai',folder),dear=provider(1.5,'anthropic',folder);
 const o={contextEnabled:true,contextLines:80,contextChars:1000};
 for(let i=0;i<60;i++){await cheap.service.translate(line(i),{...o,provider:'deepseek',model:'deepseek-chat'});await dear.service.translate(line(i),{...o,provider:'claude',model:'claude-haiku-5-5'});}
 const a=previousOf(cheap.bodies.at(-1)),b=previousOf(dear.bodies.at(-1));
 assert.deepEqual(a.map(h=>h.source),b.map(h=>h.source),'the same lines, whatever the provider counts');
 const used=a.reduce((n,h)=>n+[...h.source].length+[...(h.translation||'')].length,0);
 assert.ok(a.length>0&&used<=1000,'the previous lines take at most the 1000 characters asked for ('+used+' in '+a.length+' lines)');
 assert.ok(used>1000-10*(32+9),'and it is the budget that cut them, ten lines at a time ('+used+')');
});

test('a contextTokens saved before is read as the same number of characters; contextChars wins when both are there',()=>{
 const {cleanPreferences}=require('../core/preferences.cjs');
 assert.equal(cleanPreferences({contextTokens:2200}).contextChars,2200);
 assert.equal(cleanPreferences({contextTokens:2200,contextChars:4000}).contextChars,4000);
 assert.equal(cleanPreferences({contextTokens:20}).contextChars,budget.CHARS.min);
 assert.equal(budget.budgetOf({contextTokens:1200}),1200,'options still carrying the old key are cut the same way');
});

test('the usage each provider reports becomes its tokens per character, and the estimate follows it',async()=>{
 const folder=path.join(tmp,'meter'),meter=require('../core/usage-meter.cjs'),m=await page();
 const deepseek=provider(0.6,'openai',folder),claude=provider(1.5,'anthropic',folder),gemini=provider(0.9,'gemini',folder);
 const o={contextEnabled:true,contextLines:40,contextChars:3000};
 for(let i=0;i<20;i++){await deepseek.service.translate(line(i),{...o,provider:'deepseek',model:'deepseek-chat'});await claude.service.translate(line(i),{...o,provider:'claude',model:'claude-haiku-5-5'});
  await gemini.service.translate(line(i),{...o,provider:'gemini',model:'gemini-2.5-flash'});}
 const settings=meter.forSettings(folder),near=(a,b)=>Math.abs(a-b)<0.02;
 assert.ok(near(settings.engines['deepseek|deepseek-chat'].ratio,0.6),'OpenAI-compatible usage: '+settings.engines['deepseek|deepseek-chat'].ratio);
 assert.ok(near(settings.engines['claude|claude-haiku-5-5'].ratio,1.5),'Anthropic usage, cache reads included: '+settings.engines['claude|claude-haiku-5-5'].ratio);
 assert.ok(near(settings.engines['gemini|gemini-2.5-flash'].ratio,0.9),'Gemini usageMetadata: '+settings.engines['gemini|gemini-2.5-flash'].ratio);
 /* the page, given what the settings service hands it: the same context costs what each provider measured */
 const values=key=>({...o,memoryTokens:0,key,billing:'tokens'});
 const cheap=m.estimate(values('deepseek|deepseek-chat'),settings),dear=m.estimate(values('claude|claude-haiku-5-5'),settings);
 assert.equal(cheap.chars,dear.chars,'the same characters are sent');
 assert.ok(near(dear.input/cheap.input,1.5/0.6),'tokens follow the measured rates: '+cheap.input+' vs '+dear.input);
 /* and close to what the provider really counted for the last line */
 const last=deepseek.bodies.at(-1),same=m.estimate({...values('deepseek|deepseek-chat'),contextLines:previousOf(last).length},settings).input,real=charsOf(last.messages)*0.6;
 assert.ok(Math.abs(same-real)/real<0.1,'estimate '+same+' vs reported '+real);
 for(const locale of ['zh','en','ja'])assert.match(m.estimateText(values('claude|claude-haiku-5-5'),locale,settings),/最近 20 句实测|last 20 lines|最近の 20 文の実測/);
 /* an engine with nothing measured yet: a range, marked as an estimate, never one exact-looking number */
 const none={...values('kimi|kimi-latest')},text=m.estimateText(none,'zh',settings);
 assert.match(text,/^估算/);assert.match(text,/\d[\d,]*–\d[\d,]* 输入 token/);assert.doesNotMatch(text,/实测（/);
 assert.equal(m.estimate(none,settings).input,null);
 /* the samples stay on this computer, in the config folder */
 assert.ok(fs.existsSync(path.join(folder,meter.FILE)));
});

test('machine translation is shown in characters, not tokens',async()=>{
 const folder=path.join(tmp,'mt'),meter=require('../core/usage-meter.cjs'),m=await page();
 const service=createTranslationService(async()=>({ok:true,json:async()=>({translations:[{text:'译文'}]})}),'k',{onUsage:(key,row)=>meter.open(folder).record(key,row)});
 service.setKey('https://api-free.deepl.com','k');
 for(let i=0;i<5;i++)await service.translate(line(i),{provider:'deepl',baseUrl:'https://api-free.deepl.com',contextEnabled:true});
 const settings=meter.forSettings(folder),row=settings.engines['deepl|'];
 assert.equal(row.n,5);assert.equal(row.ratio,null,'no tokens');assert.equal(row.chars,[...line(4)].length,'the characters of the line; the context DeepL is given is not billed');
 for(const [locale,unit] of [['zh',/每句约 32 字/],['en',/32 characters per line/],['ja',/32 文字/]]){const text=m.estimateText({billing:'chars',key:'deepl|'},locale,settings);
  assert.match(text,unit);assert.doesNotMatch(text,/输入 token|input tokens|入力約/);}
 /* DeepL is given the previous lines as context it does not bill; the other translation APIs get none */
 assert.match(m.estimateText({billing:'chars',key:'deepl|',context:true},'zh',settings),/前文只作为参考.*不计入用量/);
 assert.match(m.estimateText({billing:'chars',key:'baiduapi|',context:false},'zh',settings),/不参考前文.*每句约 25 字（估算/);
});

test('usageOf reads the three forms of usage and nothing else',()=>{
 const {usageOf}=require('../core/usage-meter.cjs');
 assert.deepEqual(usageOf({usage:{prompt_tokens:120,completion_tokens:30}}),{input:120,output:30});
 assert.deepEqual(usageOf({usage:{input_tokens:20,cache_read_input_tokens:90,cache_creation_input_tokens:10,output_tokens:30}}),{input:120,output:30});
 assert.deepEqual(usageOf({usageMetadata:{promptTokenCount:120,candidatesTokenCount:30}}),{input:120,output:30});
 assert.equal(usageOf({choices:[]}),null);assert.equal(usageOf(null),null);
});
