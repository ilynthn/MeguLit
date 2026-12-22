// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 无汉化的书用用户配置的翻译 API 翻译，书本档案自动生成、可改（services/novel/book-translate.cjs、core/book-memory.cjs、
   web/novel-translation-source.js）。翻译服务是假的：断言发出去的请求内容，不连网。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-book-translate-'));
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
const bookTranslate=require('../services/novel/book-translate.cjs'),bookMemory=require('../core/book-memory.cjs'),memoryApi=require('../services/game-memory-api.cjs');

const PARAGRAPHS=['　春希は駅前で雪菜を待っていた。','「春希くん、お待たせ」と雪菜が言った。','二人は峰城大付属の学園祭へ向かった。','雪菜は少し照れていた。'];
const ZH={[PARAGRAPHS[0]]:'春希在车站前等着雪菜。',[PARAGRAPHS[1]]:'“春希君，久等了。”雪菜说。',[PARAGRAPHS[2]]:'两人朝峰城大附属的学园祭走去。',[PARAGRAPHS[3]]:'雪菜有点害羞。'};
const PROFILE_ANSWER=JSON.stringify({characters:[{name:'雪菜',reading:'せつな',zh:'雪菜',gender:'f',firstPerson:['わたし'],style:'温柔有礼'},{name:'春希',reading:'はるき',zh:'春希',gender:'m',style:'冷静'}],
 terms:[{ja:'峰城大付属',reading:'ほうじょうだいふぞく',zh:'峰城大附属',kind:'org'}],style:'第三人称，轻小说口吻，口语化',genre:'青春恋爱'});

/* 假翻译服务：记下每个请求的 body；档案请求回 PROFILE_ANSWER，翻译请求（几段一起）按原文回中文；
   fail(n,status)：之后第 n 个翻译请求回 HTTP status（默认 500） */
const GENERATE=/建立「书本档案」/;
function fakeService(){
 const requests=[];let failOn=0,seen=0,failStatus=500;
 const fetcher=async(url,init)=>{
  const body=JSON.parse(init.body);requests.push({url,body});
  const user=body.messages.at(-1).content;
  let reply;
  if(GENERATE.test(body.messages[0].content))reply='```json\n'+PROFILE_ANSWER+'\n```';
  else{if(++seen===failOn)return {ok:false,status:failStatus,json:async()=>({})};
   const asked=JSON.parse(user);reply=JSON.stringify({translations:asked.paragraphs.map(p=>ZH[p]||'未知')});}
  return {ok:true,status:200,json:async()=>({choices:[{message:{content:reply}}],usage:{prompt_tokens:10,completion_tokens:5}})};
 };
 return {requests,fetcher,fail(n,status=500){failOn=seen+n;failStatus=status;}};
}
let n=0;
function context(fake,{provider='deepseek',keyed=true}={}){
 const root=path.join(tmp,'root-'+(++n));fs.mkdirSync(path.join(root,'data','config'),{recursive:true});
 return {root,folder:path.join(root,'data','config'),fetcher:fake.fetcher,keys:keyed?[['https://api.deepseek.com','sk-test']]:[],
  prefs:()=>({provider,model:'deepseek-chat',contextEnabled:true,contextLines:40})};
}
const request=(items,extra={})=>({book:{source:'syosetu',work:'n1234ab'},title:'冬の駅',author:'作者',intro:'冬の物語',chapter:'ep1',order:0,items,...extra});
const translations=fake=>fake.requests.filter(r=>!GENERATE.test(r.body.messages[0].content));

test('来源规则：能完美对齐的汉化优先；否则用户配置的 API；没配 API 不退回免费机翻，只提示去配置',async()=>{
 const {chooseSource,humanAligned}=await import('../web/novel-translation-source.js');
 assert.deepEqual(chooseSource({human:true,api:true}),{source:'edition',notice:''},'有可对齐的汉化：用汉化');
 assert.deepEqual(chooseSource({human:false,api:true}),{source:'api',notice:''},'无汉化、配了 API：用 API');
 assert.deepEqual(chooseSource({human:false,api:false}),{source:'none',notice:'configure'},'无汉化、没配 API：不翻，提示去配置');
 assert.deepEqual(chooseSource({human:false,humanAvailable:true,api:false}),{source:'edition',notice:'configure'},'汉化对不齐、没配 API：只显示汉化，不拿机翻补');
 assert.equal(chooseSource({choice:'google',api:false}).source,'google','免费机翻只在用户亲自选了时用');
 assert.equal(chooseSource({choice:'api',api:false}).notice,'configure');
 assert.equal(humanAligned({available:true,complete:true,stats:{missing:0,extra:0,weak:2}}),true);
 assert.equal(humanAligned({available:true,complete:true,stats:{missing:0,extra:4}}),true,'汉化版多出来的段落（不插进正文）不算对不齐');
 assert.equal(chooseSource({human:false,api:true,japanese:false}).source,'google','英文书等自动时不送付费 API，照旧免费机翻');
 assert.equal(chooseSource({human:true,api:true,japanese:false}).source,'edition');
 assert.equal(humanAligned({available:true,complete:true,stats:{missing:3,extra:0}}),false,'有「无对应汉化」的段落：对不齐');
 assert.equal(humanAligned({available:true,complete:false}),false,'配对来源只给了前几段：对不齐');
 assert.equal(humanAligned({available:true,perfect:false}),false,'对齐那边给了 perfect 时以它为准');
 assert.equal(humanAligned({available:false}),false);
});

test('没配 API：明确报 NOVEL_TRANSLATION_API_NOT_CONFIGURED，不发任何请求',async()=>{
 const fake=fakeService(),ctx=context(fake,{provider:'google',keyed:false});
 await assert.rejects(bookTranslate.translate(ctx,request([{i:0,text:PARAGRAPHS[0]}])),/NOVEL_TRANSLATION_API_NOT_CONFIGURED/);
 assert.equal(fake.requests.length,0);
 assert.deepEqual(bookTranslate.status(ctx),{api:false});
});

test('开读即生成书本档案；提示词和档案摘录随每段发送，带前文；翻过的段落命中缓存不再请求',async()=>{
 const fake=fakeService(),ctx=context(fake);
 assert.equal(bookTranslate.status(ctx).api,true);
 const items=PARAGRAPHS.slice(1,3).map((text,k)=>({i:k+1,text}));
 const result=await bookTranslate.translate(ctx,request(items,{before:[{i:0,text:PARAGRAPHS[0]}],samples:PARAGRAPHS}));
 assert.deepEqual(result.texts,[ZH[PARAGRAPHS[1]],ZH[PARAGRAPHS[2]]]);
 const generation=fake.requests.filter(r=>GENERATE.test(r.body.messages[0].content));
 assert.equal(generation.length,1,'档案只生成一次');
 const asked=JSON.parse(generation[0].body.messages[1].content);
 assert.equal(asked.book.title,'冬の駅');assert.ok(asked.samples.some(s=>s.includes('峰城大付属')),'正文样本随档案请求发送');

 const sent=translations(fake);
 assert.equal(sent.length,1,'两段合成一次请求');
 const system=sent[0].body.messages[0].content;
 assert.match(system,/这是一部日文小说的正文/,'小说文体说明');
 assert.match(system,/【由书本档案自动生成，可直接修改】/,'书本提示词随请求发送');
 assert.match(system,/文体：第三人称，轻小说口吻/);
 assert.match(system,/雪菜（せつな，女）/);
 const first=JSON.parse(sent[0].body.messages.at(-1).content);
 assert.deepEqual(first.paragraphs,PARAGRAPHS.slice(1,3));
 assert.deepEqual(first.previous.map(p=>p.source),[PARAGRAPHS[0]],'前文带上');
 assert.ok(first.profile.terms.some(t=>t.ja==='峰城大付属'&&t.zh==='峰城大附属'),'档案摘录（术语）随请求发送');

 const next=await bookTranslate.translate(ctx,request([{i:3,text:PARAGRAPHS[3]}],{before:PARAGRAPHS.slice(0,3).map((text,i)=>({i,text}))}));
 assert.equal(next.texts[0],ZH[PARAGRAPHS[3]]);
 const later=JSON.parse(translations(fake).at(-1).body.messages.at(-1).content);
 assert.deepEqual(later.previous.map(p=>p.source),PARAGRAPHS.slice(0,3),'前文按书中顺序带上');
 assert.equal(later.previous[2].translation,ZH[PARAGRAPHS[2]],'翻过的前一段带着缓存里的译文');assert.equal(later.previous[0].translation,undefined,'没翻过的前文只带原文');

 const again=await bookTranslate.translate(ctx,request(items));
 assert.deepEqual(again.texts,result.texts);assert.equal(again.cached,2);
 assert.equal(translations(fake).length,2,'缓存命中，不重复花钱');
 const file=bookTranslate.cacheFile(ctx.root,'webnovel-syosetu-n1234ab','ep1');
 assert.ok(fs.existsSync(file),'按书、按话缓存在磁盘上');
});

test('用户改过的档案条目、文体和提示词不被重新生成覆盖；提示词可恢复自动生成版本',async()=>{
 const fake=fakeService(),ctx=context(fake),key='webnovel-syosetu-n1234ab',book={source:'syosetu',work:'n1234ab'};
 await bookTranslate.translate(ctx,request([{i:0,text:PARAGRAPHS[0]}],{samples:PARAGRAPHS}));
 const state=memoryApi.get(ctx.root,{id:key});
 const setsuna=state.characters.find(c=>c.name==='雪菜');
 assert.equal(setsuna.zh,'雪菜');assert.equal(setsuna.gender,'f');
 memoryApi.edit(ctx.root,{id:key,kind:'characters',entry:setsuna.id,changes:{zh:'雪菜（Setsuna）',style:'用户写的说话方式'}});
 bookTranslate.edit(ctx,{book,changes:{style:'用户写的文体',prompt:'我自己的提示词'}});

 const regenerated=await bookTranslate.regenerate(ctx,{book,title:'冬の駅',samples:PARAGRAPHS});
 assert.equal(regenerated.ok,true);
 const after=memoryApi.get(ctx.root,{id:key}).characters.find(c=>c.name==='雪菜');
 assert.equal(after.zh,'雪菜（Setsuna）','用户改的译名留着');assert.equal(after.style,'用户写的说话方式');
 assert.equal(after.auto.zh,'雪菜','自动值照常更新，可一键恢复');
 assert.equal(regenerated.style,'用户写的文体');assert.equal(regenerated.styleAuto,'第三人称，轻小说口吻，口语化');
 assert.equal(regenerated.prompt,'我自己的提示词');assert.equal(regenerated.promptEdited,true);
 assert.match(regenerated.promptAuto,/文体：用户写的文体/,'自动版本按用户改过的档案写');

 /* 用户的提示词随请求发送 */
 await bookTranslate.translate(ctx,request([{i:3,text:PARAGRAPHS[3]}],{chapter:'ep2'}));
 assert.match(translations(fake).at(-1).body.messages[0].content,/我自己的提示词/);
 const restored=bookTranslate.edit(ctx,{book,changes:{prompt:null}});
 assert.equal(restored.promptEdited,false);assert.equal(restored.prompt,restored.promptAuto,'恢复自动生成版本');
 assert.match(restored.prompt,/雪菜（せつな，女）：译作「雪菜（Setsuna）」/,'自动提示词跟着用户改过的条目走');
});

test('书本档案的解析：代码块里的 JSON，名字去重，超长截断；看不懂的回答不算',()=>{
 const r=bookMemory.parse('好的：```json\n{"characters":[{"name":"雪菜"},{"name":"雪菜"},{"name":""}],"terms":[{"ja":"雪菜"},{"ja":"峰城","kind":"bad"}],"style":"'+'文'.repeat(500)+'"}\n```');
 assert.deepEqual(r.characters.map(c=>c.name),['雪菜']);
 assert.deepEqual(r.terms.map(t=>[t.ja,t.kind]),[['峰城','term']],'和人名重复的术语不要');
 assert.ok(r.style.length<=bookMemory.LIMITS.style);
 assert.equal(bookMemory.parse('抱歉，我做不到'),null);
 assert.equal(bookMemory.keyOf({id:'novel-0123456789abcdef'}),'novel-0123456789abcdef');
 assert.throws(()=>bookMemory.keyOf({id:'../x'}),/BOOK_MEMORY_KEY/);
});

test('API 中途失败：没取到的段回空、不写进缓存，下次照常再请求；已取到的留着',async()=>{
 const fake=fakeService(),ctx=context(fake);
 const items=Array.from({length:14},(_,k)=>({i:k,text:PARAGRAPHS[k%4]+'（'+k+'）'}));
 await bookTranslate.translate(ctx,request([{i:0,text:PARAGRAPHS[0]}],{samples:PARAGRAPHS}));
 fake.fail(2);
 const result=await bookTranslate.translate(ctx,request(items,{chapter:'ep9'}));
 assert.equal(translations(fake).length,3,'12 段一批：第一批成功，第二批失败');
 assert.equal(result.texts.filter(Boolean).length,12);assert.deepEqual(result.texts.slice(12),['','']);
 const retried=await bookTranslate.translate(ctx,request(items,{chapter:'ep9'}));
 assert.equal(retried.cached,12,'取到的 12 段在缓存里');
 assert.deepEqual(JSON.parse(translations(fake).at(-1).body.messages.at(-1).content).paragraphs,items.slice(12).map(x=>x.text),'没取到的 2 段重新请求，不是缓存里的空串');
 fake.fail(1);
 await assert.rejects(bookTranslate.translate(ctx,request([{i:20,text:'まったく新しい段落。'}],{chapter:'ep9'})),/NOVEL_TRANSLATION_FAILED/,'一段都没取到：报错，界面给重试');
});

test('API 拒绝了密钥 / 余额不足：错误码写明原因（只有错误码能传到页面），阅读器整章提示而不是每段「重试」',async()=>{
 /* 2026-12-14 無職転生（无职转生）第十二話：DeepSeek 密钥被 401 拒绝，服务端只报 NOVEL_TRANSLATION_FAILED，页面每段都是「这段没取到译文」 */
 const {apiRefusal}=await import('../web/novel-translation-source.js');
 for(const [status,code,reason] of [[401,'NOVEL_TRANSLATION_FAILED_KEY','key'],[403,'NOVEL_TRANSLATION_FAILED_KEY','key'],[402,'NOVEL_TRANSLATION_FAILED_BALANCE','balance'],[500,'NOVEL_TRANSLATION_FAILED','']]){
  const fake=fakeService(),ctx=context(fake);
  fake.fail(1,status);
  const error=await bookTranslate.translate(ctx,request([{i:0,text:PARAGRAPHS[0]}]),{wait:0}).then(()=>null,e=>e);
  assert.equal(error?.message,code,'HTTP '+status);
  assert.match(code,/^[A-Z_]+$/,'服务端只把 [A-Z_] 的错误码传给页面');
  assert.equal(apiRefusal(error),reason,'HTTP '+status+' 在阅读器里算'+(reason||'临时失败（每段重试）'));
 }
});

test('档案写不进去也算一次尝试：两次后一天内不再花钱重试',async()=>{
 const fake=fakeService(),ctx=context(fake),key='webnovel-syosetu-n1234ab';
 const generations=()=>fake.requests.filter(r=>GENERATE.test(r.body.messages[0].content)).length;
 const translator=require('../core/providers.cjs').createTranslationService(fake.fetcher);translator.setKey('https://api.deepseek.com','sk-test');
 const found=bookTranslate.engine(ctx,translator,'zh');
 const commit=()=>{throw Error('disk full');};
 for(let k=0;k<3;k++)assert.equal(await bookTranslate.generate(ctx,key,{paragraphs:PARAGRAPHS,translator,found,commit}),false);
 assert.equal(generations(),2,'第三次不再请求');
 assert.equal(await bookTranslate.generate(ctx,key,{paragraphs:PARAGRAPHS,translator,found,commit,now:()=>Date.now()+25*3600*1000}),false);
 assert.equal(generations(),3,'过了一天再试');
});

test('书的语言写进提示词：英文书不说「日文小说」',async()=>{
 const fake=fakeService(),ctx=context(fake);
 await bookTranslate.translate(ctx,request([{i:0,text:'The rain had not stopped for three days.'}],{book:{source:'syosetu',work:'n7777en'},source:'en',samples:['The rain had not stopped for three days.']}));
 const system=translations(fake).at(-1).body.messages[0].content;
 assert.match(system,/这是一部英文小说的正文/);assert.doesNotMatch(system,/日文小说/);
 assert.match(fake.requests.find(r=>GENERATE.test(r.body.messages[0].content)).body.messages[0].content,/英文小说的译者/);
});

test('档案编辑器只换几条错误文案时，其余错误码照样有文字（保存失败不弹 undefined）',async()=>{
 const {archiveText}=await import('../web/detail-archive.js');
 const {bookArchiveText}=await import('../web/book-archive.js');
 for(const locale of ['zh','en','ja']){
  const t=archiveText(locale,bookArchiveText[locale].archive);
  assert.equal(t.errors.GAME_MEMORY_ID,bookArchiveText[locale].archive.errors.GAME_MEMORY_ID);
  for(const code of ['other','GAME_MEMORY_VALUE','GAME_MEMORY_NAME','GAME_MEMORY_ENTRY','GAME_MEMORY_UNREADABLE'])assert.ok(typeof t.errors[code]==='string'&&t.errors[code],locale+' '+code);
  assert.equal(t.title,bookArchiveText[locale].archive.title);
 }
});

test('网文在没有密钥的副本中仍能读已译段落，不能串话或串语言',async()=>{
 const fake=fakeService(),ctx=context(fake);
 const rows=PARAGRAPHS.map((text,i)=>({i,text}));
 await bookTranslate.translate(ctx,request(rows.slice(1)),{wait:1500});
 const count=fake.requests.length;
 ctx.keys=[];
 const read=extra=>bookTranslate.translate(ctx,request(rows,{offlineCache:true,...extra}));
 const result=await read({});
 assert.equal(result.offline,true);
 assert.deepEqual(result.texts,['',...PARAGRAPHS.slice(1).map(text=>ZH[text])]);
 assert.equal(result.cached,3);
 for(const extra of [{chapter:'ep2'},{lang:'en'},{book:{source:'syosetu',work:'n1235ab'}}]){
   assert.deepEqual((await read(extra)).texts,['','','','']);
 }
 assert.equal(fake.requests.length,count);
});
