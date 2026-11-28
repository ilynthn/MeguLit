// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 owner: 「有的游戏没汉化组 上下文才8句」. A translation request carried at most 8 previous lines (the history kept 9),
   cut again at 8000 characters. Now a line count up to 80 (default 40) and a token budget decide, the window opening on a block
   boundary so consecutive requests of one stretch share their opening lines and the provider's prefix cache can bill them cheaper.
   The requests below go to a fake chat endpoint; what is asserted is what the model is sent. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-long-context-'));
process.env.MEGULIT_ROOT=path.join(tmp,'root');process.env.MEGULIT_WORK=path.join(tmp,'work');
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
const {createTranslationService}=require('../core/providers.cjs');
const {cleanPreferences}=require('../core/preferences.cjs');

/* distinct story lines, no two of them one character apart (the context drops a line that is a form of the current one) */
const KANA='あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん';
const line=i=>{let s='',x=i*7919+13;for(let k=0;k<14;k++){s+=KANA[x%KANA.length];x=Math.floor(x/3)+i*31+k*17;}return '「'+s+'」';};
function fixture(options={}){
 const bodies=[];
 const service=createTranslationService(async(url,request)=>{
  bodies.push(request.body);
  return {ok:true,json:async()=>({choices:[{message:{content:'译文'+bodies.length}}]})};
 },'fixture-key');
 return {service,bodies,o:{provider:'gpt',contextEnabled:true,...options}};
}
const sent=body=>{const user=JSON.parse(body).messages.at(-1).content;try{return JSON.parse(user);}catch{return {current:user,previous:[]};}};
async function play(f,from,to){for(let i=from;i<to;i++)await f.service.translate(line(i),f.o);}

test('the default context carries 31 to 40 earlier lines with their translations, not 8',async()=>{
 const f=fixture({contextLines:40});
 await play(f,0,61);
 const last=sent(f.bodies.at(-1));
 assert.equal(last.current,line(60));
 assert.ok(last.previous.length>=31&&last.previous.length<=40,'previous lines: '+last.previous.length);
 assert.deepEqual(last.previous.map(p=>p.source),Array.from({length:last.previous.length},(_,k)=>line(60-last.previous.length+k)),'the lines just before it, in order');
 assert.ok(last.previous.every(p=>/^译文\d+$/.test(p.translation)),'each earlier line goes with its translation');
});

test('consecutive requests in one stretch open with the same lines: the prefix changes once per ten lines, not every line',async()=>{
 const f=fixture({contextLines:40});
 await play(f,0,40);
 const before=f.bodies.length;await play(f,40,60);
 const bodies=f.bodies.slice(before);
 let changes=0;
 for(let k=1;k<bodies.length;k++){
  const a=bodies[k-1],b=bodies[k],first=sent(a).previous[0].source;
  if(sent(b).previous[0].source!==first){changes++;continue;}
  /* the whole earlier request up to its last context line is the start of the next one */
  const end=a.indexOf(JSON.stringify(sent(a).previous.at(-1).source).slice(0,-1));
  assert.ok(end>0&&b.startsWith(a.slice(0,end)),'request '+k+' keeps the previous request as its prefix');
 }
 assert.ok(changes<=2,'the opening line moved '+changes+' times in 20 requests');
});

test('the saver preset (8 lines) and a short limit still carry context; context off carries none',async()=>{
 const saver=fixture({contextLines:8});await play(saver,0,30);
 for(const body of saver.bodies.slice(10)){const n=sent(body).previous.length;assert.ok(n>=5&&n<=8,'8-line limit sent '+n);}
 const four=fixture({contextLines:4});await play(four,0,20);
 for(const body of four.bodies.slice(5)){const n=sent(body).previous.length;assert.ok(n>=3&&n<=4,'4-line limit sent '+n);}
 const off=fixture({contextLines:40,contextEnabled:false});await play(off,0,12);
 assert.equal(sent(off.bodies.at(-1)).previous.length,0);
});

test('the token budget cuts long lines from the oldest, ten at a time',()=>{
 const budget=require('../core/context-budget.cjs');
 const long=Array.from({length:60},(_,i)=>({position:i,source:'あ'.repeat(120)+i,translation:'中'.repeat(100)}));
 const kept=budget.pick(long,{contextLines:40,contextTokens:3000});
 const cost=kept.reduce((n,h)=>n+budget.lineTokens(h),0);
 assert.ok(cost<=3000,'within the budget: '+cost);
 assert.ok(kept.length>=5&&kept.length<40,'cut: '+kept.length);
 assert.equal(kept[0].position%10,0,'still opens on a block boundary');
 assert.equal(kept.at(-1).position,59,'the latest line stays');
 /* short lines fit: the line count decides */
 const short=Array.from({length:60},(_,i)=>({position:i,source:'はい'+i}));
 assert.equal(budget.pick(short,{contextLines:40,contextTokens:3000}).length,40);
 assert.equal(budget.tokens('日本語abcd'),4,'one token per kanji or kana, one per four other characters');
});

test('settings: up to 80 lines are kept, out-of-range values are clamped, the new default is 40',()=>{
 assert.equal(cleanPreferences({contextLines:40}).contextLines,40);
 assert.equal(cleanPreferences({contextLines:200}).contextLines,80);
 assert.equal(cleanPreferences({contextLines:0}).contextLines,1);
 assert.equal(cleanPreferences({contextTokens:50}).contextTokens,500);
 assert.equal(cleanPreferences({contextPrice:2.345}).contextPrice,2.35);
 assert.equal(cleanPreferences({contextPrice:-1}).contextPrice,undefined);
 const {Settings}=require('../services/settings.cjs');
 const root=path.join(tmp,'fresh');fs.mkdirSync(root,{recursive:true});
 assert.equal(new Settings(root).read('translation').contextLines,40,'a new install starts at 40');
});

test('migration: only the old default 4 becomes 40 (with a one-time notice); a chosen count and a fresh install are left alone',()=>{
 const {migrate}=require('../core/context-budget.cjs');
 const at=(name,value)=>{const d=path.join(tmp,'migrate',name);fs.mkdirSync(d,{recursive:true});if(value)fs.writeFileSync(path.join(d,'preferences.json'),JSON.stringify(value));return d;};
 const read=d=>JSON.parse(fs.readFileSync(path.join(d,'preferences.json'),'utf8'));
 const old=at('old',{provider:'deepseek',contextLines:4});
 assert.equal(migrate(old),true);
 assert.deepEqual(read(old),{provider:'deepseek',contextLines:40,contextMigrated:1,contextNotice:true});
 assert.equal(migrate(old),false,'once only');
 /* the user later goes back to 4 on purpose: it stays */
 fs.writeFileSync(path.join(old,'preferences.json'),JSON.stringify({...read(old),contextLines:4}));migrate(old);assert.equal(read(old).contextLines,4);
 const own=at('own',{contextLines:6});
 assert.equal(migrate(own),false);assert.equal(read(own).contextLines,6);assert.equal(read(own).contextNotice,undefined);
 const fresh=at('fresh');assert.equal(migrate(fresh),false);assert.equal(fs.existsSync(path.join(fresh,'preferences.json')),false);
 assert.equal(cleanPreferences(read(at('n',{contextNotice:true}))).contextNotice,true,'the notice flag reaches the reader');
});

test('the settings estimate: tokens per line, the ratio to the saver preset, the cost once a price is entered, close to what is sent',async()=>{
 const m=await import('data:text/javascript;base64,'+fs.readFileSync(path.join(__dirname,'../web/translation-settings.js')).toString('base64'));
 const e=m.estimate({contextLines:40,contextTokens:3000});
 assert.ok(e.ratio>3&&e.ratio<5,'ratio '+e.ratio);
 assert.equal(m.estimate({contextLines:8,contextTokens:3000}).ratio,1);
 assert.equal(e.price,null);
 assert.match(m.estimateText({contextLines:40,contextTokens:3000},'zh'),/输入 token.*倍.*填上价格/);
 assert.match(m.estimateText({contextLines:40,contextTokens:3000,contextPrice:2},'zh'),/约 5\.\d\d/);
 assert.match(m.estimateText({contextLines:40,contextTokens:3000,contextPrice:2},'en'),/input tokens per line/);
 assert.match(m.estimateText({contextLines:40,contextTokens:3000,contextPrice:2},'ja'),/トークン/);
 /* against a real request of typical lines (25 characters, a translation of about the same length) */
 const budget=require('../core/context-budget.cjs');
 const typical=i=>line(i)+'あいうえおかきくけこ';
 const service=createTranslationService(async(url,request)=>{bodies.push(request.body);return {ok:true,json:async()=>({choices:[{message:{content:'中'.repeat(24)+bodies.length}}]})};},'k'),bodies=[];
 for(let i=0;i<60;i++)await service.translate(typical(i),{provider:'gpt',contextLines:40});
 const messages=JSON.parse(bodies.at(-1)).messages,real=messages.reduce((n,x)=>n+budget.tokens(x.content),0);
 const guess=m.estimate({contextLines:Math.max(...bodies.slice(-10).map(b=>sent(b).previous.length)),contextTokens:3000}).input;
 assert.ok(Math.abs(real-guess)/real<0.3,'estimate '+guess+' vs sent '+real);
});

test('a model on this computer (4k window) gets at most about 1500 tokens of context; a cloud model keeps the full budget',async()=>{
 const budget=require('../core/context-budget.cjs');
 const long=i=>line(i)+'あいうえおかきくけこさしすせそたちつてとなにぬねの'.repeat(2);
 const run=async options=>{const f=fixture(options);for(let i=0;i<60;i++)await f.service.translate(long(i),f.o);return sent(f.bodies.at(-1)).previous;};
 for(const provider of ['ollama','sakura','lmstudio','llamacpp']){
  const prev=await run({provider,model:'test-model',contextLines:40,contextTokens:3000});
  if(provider==='sakura'){assert.equal(prev.length,0,'Sakura takes no context (its own prompt format, a later PR)');continue;}
  const cost=prev.reduce((n,h)=>n+budget.lineTokens(h),0);
  assert.ok(prev.length>0&&cost<=budget.LOCAL_TOKENS,provider+': '+prev.length+' lines, '+cost+' tokens');
 }
 /* a self-run server picked as "GPT / custom" on 127.0.0.1 is local too */
 const custom=await run({provider:'gpt',baseUrl:'http://127.0.0.1:5000/v1',contextLines:40,contextTokens:3000});
 assert.ok(custom.reduce((n,h)=>n+budget.lineTokens(h),0)<=budget.LOCAL_TOKENS);
 const cloud=await run({provider:'gpt',contextLines:40,contextTokens:3000});
 assert.ok(cloud.reduce((n,h)=>n+budget.lineTokens(h),0)>budget.LOCAL_TOKENS,'the cloud budget is not cut');
 const m=await import('data:text/javascript;base64,'+fs.readFileSync(path.join(__dirname,'../web/translation-settings.js')).toString('base64'));
 assert.equal(m.LOCAL_TOKENS,budget.LOCAL_TOKENS,'the settings page and the translator agree on the local cap');
 for(const locale of ['zh','en','ja'])assert.match(m.estimateText({contextLines:40,contextTokens:3000,contextPrice:2,provider:'ollama'},locale),/不计费|no charge|料金はかかりません/);
});
