// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 设置 → 翻译 → 高级 → 游戏档案 (owner: 「用翻译模型完善游戏档案」默认打开; token 上限「设计很好但是不知道设置多少是什么效果」).
   用翻译模型完善游戏档案 is on unless the user saved it off. The token budget slider shows, on a sample profile, which characters
   and terms each line carries at that budget and which are cut; the cuts are the ones a real request makes (core/game-memory.cjs
   forRequest, which core/providers.cjs calls), so the sample is checked against requests sent to a fake chat endpoint. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-memory-preview-'));
process.env.MEGULIT_ROOT=path.join(tmp,'root');process.env.MEGULIT_WORK=path.join(tmp,'work');
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
const memory=require('../core/game-memory.cjs');
const page=()=>import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync(path.join(__dirname,'..','web','translation-settings.js'),'utf8')).toString('base64'));

test('用翻译模型完善游戏档案 is on for a user who never set it; one who saved it off keeps it off',async()=>{
 const {Settings}=require('../services/settings.cjs');
 const fresh=path.join(tmp,'fresh');fs.mkdirSync(fresh,{recursive:true});
 assert.equal(new Settings(fresh).get().values.translation.memoryComplete,true,'the switch shows on');
 const off=path.join(tmp,'off');const s=new Settings(off);s.save({scope:'translation',values:{memoryComplete:false}});
 assert.equal(new Settings(off).get().values.translation.memoryComplete,false,'a saved off stays off');
 /* the background job reads the saved preferences only: nothing saved means on */
 const job=require('../services/game-memory-job.cjs');let asked=0;
 const root=path.join(tmp,'job');memory.save(root,'g',{schema:1,characters:[{id:'c1',name:'雪菜',lines:300}],terms:[],sources:{build:{index:'i',vndb:':'}}});
 const prep=async j=>require('../core/game-memory-complete.cjs').prepare(memory.view(memory.load(j.root,j.key)),{lines:Array.from({length:40},(_,i)=>'「春希、今日の練習は'+i+'時からだよね」'),who:Array(40).fill('雪菜')});
 const run=prefs=>job.complete({root,workKey:'g',prefs:()=>prefs,translator:()=>({chat:async()=>{asked++;return {text:'{"characters":[],"terms":[]}'};}})},{key:'g'},{prepareWith:prep}).catch(()=>null);
 await run({provider:'deepseek',model:'m',memoryComplete:false});assert.equal(asked,0,'saved off: not asked');
 await run({provider:'deepseek',model:'m'});assert.equal(asked,1,'never set: the model is asked');
});

test('the sample shows exactly what a request at that budget sends',async()=>{
 const preview=memory.preview('zh'),{memoryStep}=await page();
 const {createTranslationService}=require('../core/providers.cjs');
 for(const budget of [0,60,100,130,150,200,240,270,300,320,600,3000]){
  const bodies=[],service=createTranslationService(async(url,request)=>{bodies.push(request.body);return {ok:true,json:async()=>({choices:[{message:{content:'译文'+bodies.length}}]})};},'k');
  const o={provider:'gpt',contextEnabled:true,contextLines:40,gameMemory:preview.memory,memoryTokens:budget};
  for(const line of [...preview.context,preview.line])await service.translate(line,o);
  const last=JSON.parse(bodies.at(-1)),user=last.messages.at(-1).content;let profile=null;try{profile=JSON.parse(user).profile||null;}catch{}
  const sent=profile?(({about,...rest})=>rest)(profile):null,step=memoryStep(preview,budget);
  assert.deepEqual(sent,step?.notes??null,'budget '+budget);
 }
});

test('the preview under the slider cuts more entries as the budget falls; 0 sends no profile',async()=>{
 const preview=memory.preview('zh'),{memoryStep,memoryEntries,memoryCaption}=await page();
 const states=budget=>Object.fromEntries(memoryEntries(preview,memoryStep(preview,budget)).map(r=>[r.entry.name||r.entry.ja,r.state]));
 const full=states(600);
 assert.deepEqual(full,{'ひより':'sent','真琴':'sent','綾乃':'sent','千尋':'absent','望遠鏡':'sent','旧校舎':'sent','流星群':'sent','天文部':'sent','星見祭':'sent','生徒会':'absent'},
  'at the recommended 600 every character and term of the line and its previous lines goes whole; those in neither do not');
 assert.match(memoryCaption(preview,600,{locale:'zh'}),/^每句多带约 [\d,]+ 字：3 个角色、5 个术语$/);
 const mid=states(270);assert.equal(mid['ひより'],'part','a smaller budget sends ひより without how she speaks');assert.equal(mid['綾乃'],'part');
 assert.match(memoryCaption(preview,270,{locale:'zh'}),/省掉了称呼或说话方式/);
 const small=states(130);assert.deepEqual(['ひより','真琴','綾乃','望遠鏡'].map(k=>small[k]),['part','part','cut','cut'],'a small budget cuts the terms, then the characters, the line\'s own first kept');
 assert.match(memoryCaption(preview,130,{locale:'zh'}),/条超出上限，被截掉/);
 let before=Infinity;for(const budget of [600,300,240,200,150,110,90]){const n=Object.values(states(budget)).filter(s=>s==='sent'||s==='part').length;assert.ok(n<=before,`${budget}: ${n} > ${before}`);before=n;}
 assert.equal(memoryCaption(preview,0,{locale:'zh'}),'不带档案：翻译请求里没有人物和术语');
 assert.match(memoryCaption(preview,0,{locale:'en'}),/^No profile/);assert.match(memoryCaption(preview,0,{locale:'ja'}),/^プロファイルなし/);
 assert.match(memoryCaption(preview,40,{locale:'zh'}),/放不下/,'below what even the explanation takes, nothing is sent');
 assert.match(memoryCaption(preview,600,{locale:'zh',engine:false}),/不带游戏档案/);
 for(const locale of ['en','ja'])assert.match(memoryCaption(preview,130,{locale}),/\d/);
});

/* review of #1987 on #1994: the estimate said 「游戏档案 约 200 字」 (a fixed guess) while the preview said 「约 320 token」. Both now
   name what forRequest sends: the preview's caption and the estimate's 游戏档案 part are the same number, in characters. */
test('the preview and the cost estimate name one number for the profile, in characters, from forRequest',async()=>{
 const preview=memory.preview('zh'),m=await page();
 for(const budget of [600,270,130]){
  const chars=m.memoryStep(preview,budget).chars;
  assert.equal(chars,memory.forRequest(preview.memory,preview.line,preview.context,budget).chars,'the step carries forRequest\'s count');
  const caption=/约 ([\d,]+) 字/.exec(m.memoryCaption(preview,budget,{locale:'zh'}))[1];
  const values={contextLines:40,contextChars:3000,memoryTokens:budget,profileChars:chars};
  const part=/游戏档案 ([\d,]+) 字/.exec(m.estimateLines(values,'zh')[1])[1];
  assert.equal(part,caption,'budget '+budget+': the estimate and the preview agree');
 }
 assert.doesNotMatch(m.estimateLines({contextLines:40,contextChars:3000,memoryTokens:600},'zh')[1],/游戏档案/,'no guessed profile before the sample is here');
 assert.doesNotMatch(fs.readFileSync(path.join(__dirname,'..','core','usage-meter.cjs'),'utf8'),/profile:200/);
});

test('the page asks the service for the sample after it is up (settings_get stays as quick as before); English learners get it without the Chinese renderings',async()=>{
 const {startService}=require('./library-views-perf.cjs');const root=path.join(tmp,'service');fs.mkdirSync(root,{recursive:true});const service=startService(root);
 try{
  const data=await service.call({action:'settings_get'});assert.equal(data.memoryPreview,undefined,'not built while the settings page waits');
  const zh=await service.call({action:'game_memory_preview',lang:'zh'});assert.equal(zh.line,memory.preview('zh').line);assert.deepEqual(zh.steps,JSON.parse(JSON.stringify(memory.preview('zh').steps)));
  const en=await service.call({action:'game_memory_preview',lang:'en'});assert.ok(en.steps.at(-1).notes.characters.every(c=>!c.zh));
 }finally{await service.stop();}
});

test('the steps found by halving are what every budget sends; the preview has its own classes, not the context view\'s',async()=>{
 const {memoryStep}=await page();
 for(const lang of ['zh','en']){const preview=memory.preview(lang);
  for(let budget=0;budget<=memory.EXCERPT.maxTokens;budget++)
   assert.deepEqual(memoryStep(preview,budget).notes,memory.forRequest(preview.memory,preview.line,preview.context,budget,{lang}).notes,lang+' '+budget);}
 /* the context view's lines and ticks are read by .cv-lines / .cv-strip (validation/settings-translation-engines.test.cjs) */
 const source=fs.readFileSync(path.join(__dirname,'..','web','translation-settings.js'),'utf8'),draw=source.slice(source.indexOf('function drawMemory'),source.indexOf('export function mountMemoryPreview'));
 assert.doesNotMatch(draw,/\bcv-/);
});

/* CI on #1987: the macOS settings screenshots give the page a fake api that answers {} to anything it does not know. The sample was
   asked for again from the redraw its empty answer triggered, without end, and the page never came back (CDP_TIMEOUT). */
test('an answer without a sample is asked once and draws nothing; a sample is asked once and redraws the waiting views',async()=>{
 const {memorySamples}=await page(),tick=()=>new Promise(r=>setTimeout(r,20));
 /* the fake answers a sample from the 50th time on, so a page that keeps asking stops and fails here instead of hanging the run */
 let asked=0,drawn=0;const empty=memorySamples(()=>{asked++;return asked>50?memory.preview('zh'):{};});
 const show=()=>{drawn++;empty.get('zh',show);};show();await tick();
 assert.equal(asked,1,'asked once');assert.equal(drawn,1,'not redrawn for an empty answer');assert.equal(empty.get('zh',show),null);
 let failed=0;const broken=memorySamples(()=>{failed++;throw Error('UNKNOWN_ACTION');});broken.get('zh',()=>{});await tick();broken.get('zh',()=>{});await tick();
 assert.equal(failed,1,'a failed request is not repeated');
 asked=0;let a=0,b=0;const real=memorySamples(lang=>{asked++;return memory.preview(lang);});
 real.get('zh',()=>a++);real.get('zh',()=>b++);await tick();
 assert.equal(asked,1);assert.deepEqual([a,b],[1,1],'both views waiting are redrawn');assert.ok(real.get('zh').steps.length);
});
