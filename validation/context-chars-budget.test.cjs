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
 assert.match(text,/\n其中.*。估算/);assert.match(text,/约 \d[\d,]*–\d[\d,]* token/);assert.doesNotMatch(text,/按你最近/);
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
 assert.match(m.estimateText({billing:'chars',key:'baiduapi|',context:false},'zh',settings),/^每句约 25 字 · 每千句约 2\.5 万字\n这个引擎不参考前文.*（估算/);
});

test('usageOf reads the three forms of usage and nothing else',()=>{
 const {usageOf}=require('../core/usage-meter.cjs');
 assert.deepEqual(usageOf({usage:{prompt_tokens:120,completion_tokens:30}}),{input:120,output:30});
 assert.deepEqual(usageOf({usage:{input_tokens:20,cache_read_input_tokens:90,cache_creation_input_tokens:10,output_tokens:30}}),{input:120,output:30});
 assert.deepEqual(usageOf({usageMetadata:{promptTokenCount:120,candidatesTokenCount:30}}),{input:120,output:30});
 assert.equal(usageOf({choices:[]}),null);assert.equal(usageOf(null),null);
});

/* review of #1994: one set of settings showed three numbers that did not agree (上限 3000 字, the strip's 「前面 40 句（约 2,000 字）」,
   the estimate's 「每句约发送 3,600 字」), so the limit looked ignored. The estimate is now split into the previous lines (the number
   the strip shows, within the limit), the instructions and format, and the game profile; it is two lines, the numbers then what they
   rest on; money has two significant figures. */
test('the estimate splits a line into previous lines, instructions and profile; the previous lines are the strip\'s number, within the limit',async()=>{
 const m=await page(),meter=require('../core/usage-meter.cjs');
 const measured={...meter.forSettings(path.join(tmp,'none')),engines:{'deepseek|deepseek-chat':{n:50,measured:50,ratio:0.63,line:43,entry:74,fixed:201,profile:180,chars:2600}}};
 /* before any profile was measured, the page counts what forRequest sends of the 游戏档案 sample at the budget (#1987) */
 const profileChars=m.memoryStep(require('../core/game-memory.cjs').preview('zh'),600).chars;
 for(const [values,meterData] of [[{contextLines:40,contextChars:3000,contextPrice:2,profileChars},undefined],[{contextLines:40,contextChars:1200,memoryTokens:0},undefined],[{contextLines:40,contextChars:3000,contextPrice:2,key:'deepseek|deepseek-chat'},measured]]){
  const e=m.estimate(values,meterData),lines=m.estimateLines(values,'zh',meterData);
  assert.equal(lines.length,2,'two lines: '+JSON.stringify(lines));
  const total=/^每句约 ([\d,]+) 字 · 约 [\d,–]+ token/.exec(lines[0]);assert.ok(total,lines[0]);
  const split=/^其中前文 ([\d,]+) 字 \+ 指令与格式 ([\d,]+) 字(?: \+ 游戏档案 ([\d,]+) 字)?。/.exec(lines[1]);assert.ok(split,lines[1]);
  const parts=[null,total[1],...split.slice(1)];
  const n=s=>Number(String(s||'0').replace(/,/g,''));
  assert.equal(n(parts[1]),n(parts[2])+n(parts[3])+n(parts[4]),'the total is the sum of its parts');
  const strip=/约 ([\d,]+) 字/.exec(m.contextCaption(e,{locale:'zh',enabled:true,engine:true}));
  assert.equal(strip[1],parts[2],'the strip and the estimate name the same number for the previous lines');
  assert.ok(n(parts[2])<=values.contextChars,'and it is within the limit ('+parts[2]+' of '+values.contextChars+')');
  assert.equal(n(parts[4])>0,values.memoryTokens!==0,'the profile part is there only when a profile is sent');
 }
 /* the numbers line, then the line that says what they rest on, in all three languages */
 for(const locale of ['zh','en','ja']){const [numbers,note]=m.estimateLines({contextLines:40,contextChars:3000,contextPrice:2,profileChars},locale);
  assert.match(numbers,/4,110/);assert.doesNotMatch(numbers,/2,000/);assert.match(note,/2,000.*(估算|Estimate|見積もり)/);}
 /* money: two significant figures (4.37–10.92 before; 4.4–11 with the fixed 200-character profile guess before #1987) */
 const cost=/每千句约 ([\d.]+)–([\d.]+)$/.exec(m.estimateLines({contextLines:40,contextChars:3000,contextPrice:2,profileChars},'zh')[0]);
 assert.deepEqual([cost[1],cost[2]],['5','12']);
 const lowCost=/每千句约 ([\d.]+)–([\d.]+)$/.exec(m.estimateLines({contextLines:40,contextChars:3000,contextPrice:2,memoryTokens:0},'zh')[0]);
 assert.deepEqual([lowCost[1],lowCost[2]],['4.1','10'],'two significant figures');
 assert.match(m.estimateLines({contextLines:40,contextChars:3000,contextPrice:2,key:'deepseek|deepseek-chat'},'zh',measured)[0],/每千句约 4\.2$/);
});

test('the profile part is what core/game-memory.cjs forRequest says a request carries',async()=>{
 const folder=path.join(tmp,'profile'),meter=require('../core/usage-meter.cjs'),gm=require('../core/game-memory.cjs');
 const gameMemory={characters:[{name:'ひより',zh:'日和',gender:'f',firstPerson:['あたし'],style:'元气'},{name:'真琴',zh:'真琴',gender:'m',firstPerson:['僕']}],terms:[{ja:'星見祭',zh:'观星祭'}]};
 const p=provider(0.7,'openai',folder),o={provider:'deepseek',model:'deepseek-chat',contextEnabled:true,contextLines:40,contextChars:3000,memoryTokens:600,gameMemory};
 for(let i=0;i<6;i++)await p.service.translate((i%2?'ひより、':'真琴、')+line(i)+'星見祭',o);
 const rows=JSON.parse(fs.readFileSync(path.join(folder,meter.FILE),'utf8')).engines['deepseek|deepseek-chat'];
 const last=p.bodies.at(-1),sent=JSON.parse(last.messages.at(-1).content);
 const own=gm.forRequest(gameMemory,sent.current,sent.previous.map(h=>h.source),600,{lang:'zh'});
 assert.deepEqual(own.notes,(({about,...notes})=>notes)(sent.profile),'the request carries what forRequest returns');
 assert.equal(rows.at(-1).profileChars,own.chars,'and the meter counts the characters forRequest counts');
 assert.equal(own.chars,[...JSON.stringify(sent.profile)].length);
});
