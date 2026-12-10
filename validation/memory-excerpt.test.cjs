// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 game profile, part 2: a translation request carries the characters and terms of the game profile
   (core/game-memory.cjs) that appear in the line and its previous lines, so a model with no fan translation to lean on keeps
   names, self-references and forms of address the same from line to line. The requests go to a fake chat endpoint; what is
   asserted is what the model is sent. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-memory-excerpt-'));
process.env.MEGULIT_ROOT=path.join(tmp,'root');process.env.MEGULIT_WORK=path.join(tmp,'work');
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
const memory=require('../core/game-memory.cjs'),budget=require('../core/context-budget.cjs');
const {createTranslationService}=require('../core/providers.cjs');

const PROFILE=memory.view(memory.clean({schema:1,characters:[
 {id:'c1',name:'春希',reading:'はるき',gender:'m',firstPerson:['俺'],calls:{'雪菜':'雪菜','かずさ':'かずさ'},lines:900},
 {id:'c2',name:'雪菜',reading:'せつな',gender:'f',firstPerson:['わたし'],calls:{'春希':'春希くん'},tics:['よね'],lines:700,user:{zh:'雪菜'}},
 {id:'c3',name:'かずさ',gender:'f',firstPerson:['あたし'],calls:{'春希':'春希'},lines:600},
 {id:'c4',name:'凛',gender:'f',firstPerson:['私'],lines:50},
],terms:[{id:'t1',ja:'峰城大付属',zh:'峰城大附属',kind:'org',count:40},{id:'t2',ja:'軽音楽同好会',zh:'轻音乐同好会',kind:'org',count:30},{id:'t3',ja:'学園祭',kind:'term',count:20}]},'g1'));

function fixture(options={}){
 const bodies=[];
 const service=createTranslationService(async(url,request)=>{bodies.push(request.body);return {ok:true,json:async()=>({choices:[{message:{content:'译文'+bodies.length}}]})};},'fixture-key');
 return {service,bodies,o:{provider:'gpt',contextEnabled:true,contextLines:40,gameMemory:PROFILE,...options}};
}
const user=body=>JSON.parse(body).messages.at(-1).content;
const sent=body=>{try{return JSON.parse(user(body));}catch{return {current:user(body)};}};

const nameForms=require('./fixtures/game-memory/name-forms.json');
for(const model of ['gpt','Sakura','GalTransl']){
 test(model+' sends the fixed name for the speaker plate, aliases and kana spellings',async t=>{
  const gameMemory=memory.view(memory.clean(nameForms,'cast'));
  for(const row of nameForms.cases)await t.test(row.form+' / '+row.text,async()=>{
   const f=fixture({provider:model==='gpt'?'gpt':'sakura',model,gameMemory,contextEnabled:false,speaker:row.speaker});
   await f.service.translate(row.text,f.o);
   if(model==='gpt'){
    const request=sent(f.bodies[0]),person=request.profile?.characters?.[0];
    assert.equal(request.current,row.text);
    assert.equal(person?.zh,'茜');
    assert.ok([person.name,...(person.aliases||[])].includes(row.form));
   }else{
    assert.ok(user(f.bodies[0]).includes(row.form+'->茜 #角色名'));
    assert.ok(user(f.bodies[0]).endsWith(row.text));
   }
  });
 });
}

test('an ambiguous reading supplies no glossary entry; a listed spelling takes priority',()=>{
 const people=[...nameForms.characters,{id:'second',name:'明音',reading:'あかね',zh:'明音'}];
 const cast=characters=>memory.view(memory.clean({characters},'cast'));
 assert.equal(memory.excerpt(cast(people),'「アカネちゃん」'),null);
 assert.equal(memory.excerpt(cast(people),'「こんにちは」',[],600,{speaker:'あかね'}),null);
 const exact=cast([...people,{id:'third',name:'アカネ',zh:'小茜'}]);
 assert.deepEqual(memory.excerpt(exact,'「アカネちゃん」').characters,[{name:'アカネ',zh:'小茜'}]);
 assert.equal(memory.excerpt(exact,'「アカネルという商品」'),null);
});

let chromium;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
test('reader sends the displayed speaker with the dialogue and clears it for narration',{skip:!chromium},async t=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 t.after(()=>browser.close());
 const page=await browser.newPage();
 await page.route('http://reader.test/**',route=>route.fulfill({contentType:'text/html',body:'<main><div class="sentence-window"><div class="sentence-text"></div></div></main>'}));
 await page.goto('http://reader.test/');
 await page.evaluate(()=>{
  window.sent=[];
  window.__megulitTranslateRequest=raw=>window.sent.push(JSON.parse(raw));
 });
 const modulePath=name=>path.join(__dirname,'../web/reader/modules',name+'.js');
 await page.addScriptTag({path:modulePath('inject')});
 await page.evaluate(()=>{window.__megulitChinese.galStatus=()=>{};});
 await page.addScriptTag({path:modulePath('hook-reader')});
 const {Reader}=require('../services/reader.cjs'),reader=Object.create(Reader.prototype);
 const gameMemory=memory.view(memory.clean(nameForms,'cast')),f=fixture();
 Object.assign(reader,{runtime:{},prefs:()=>({provider:'gpt',contextEnabled:false}),displayLanguage:()=>'zh',
  translator:()=>f.service,gameMemoryView:()=>gameMemory,loadKeys(){},zeroLatencyEnabled:()=>false});
 for(const [i,plate] of ['アカネ',''].entries()){
  const text=['「おはよう」','夜が明けた。'][i];
  await page.evaluate(({text,plate,i})=>window.__megulitChinese.galStatus({hookActive:true,hookSource:text,hookSequence:i+1,hookSpeaker:plate}),{text,plate,i});
  const handle=await page.waitForFunction(text=>window.sent.find(r=>r.id&&r.text===text),text);
  await reader.translate(await handle.jsonValue());
  const request=sent(f.bodies.at(-1));
  assert.equal(request.current,text);
  assert.equal(request.profile?.characters[0].zh,plate?'茜':undefined);
 }
});

test('only the characters and terms of this line and its previous lines are sent, those of the line itself first',async()=>{
 const f=fixture();
 await f.service.translate('「春希、軽音楽同好会に来て」',f.o);
 await f.service.translate('「雪菜はまだ来ないの？」',f.o);
 const last=sent(f.bodies.at(-1));
 assert.deepEqual(last.profile.characters.map(c=>c.name),['雪菜','春希'],'the one in this line first, then the one in the line before');
 assert.equal(last.profile.characters[0].calls['春希'],'春希くん','how 雪菜 addresses 春希');
 assert.deepEqual(last.profile.characters[0].firstPerson,['わたし']);
 assert.equal(last.profile.characters[0].zh,'雪菜','the user\'s own rendering wins');
 assert.deepEqual(last.profile.terms.map(t=>t.ja),['軽音楽同好会'],'a term only when it appears');
 assert.ok(!last.profile.characters.some(c=>c.name==='かずさ'),'かずさ is in neither line, so not sent as a character');
 assert.match(last.profile.about,/自称/,'the model is told what the fields mean');
});

test('the previous lines come before the profile, so consecutive requests share their prefix through the previous lines',async()=>{
 const f=fixture();
 for(let i=0;i<5;i++)await f.service.translate(['「春希、おはよう」','「かずさ、遅いぞ」','「雪菜は？」','「学園祭の準備だって」','「峰城大付属の？」'][i],f.o);
 const a=user(f.bodies.at(-2)),b=user(f.bodies.at(-1)),pa=JSON.parse(a),pb=JSON.parse(b);
 assert.deepEqual(Object.keys(pb),['instruction','previous','profile','current'],'key order fixed: previous, then profile, then the line');
 assert.notDeepEqual(pa.profile,pb.profile,'the excerpt changes with the line');
 /* everything up to the last previous line of the earlier request is the same text in the later one */
 const prefix=a.slice(0,a.indexOf(',"profile"')-1);
 assert.ok(b.startsWith(prefix),'shared prefix through the previous lines');
});

test('memoryTokens 0 (the saver preset) and a line without names send exactly the request without a profile',async()=>{
 const none=fixture({gameMemory:null}),zero=fixture({memoryTokens:0}),plain=fixture();
 for(const f of [none,zero,plain])await f.service.translate('「今日はいい天気だね」',f.o);
 assert.equal(user(zero.bodies[0]),user(none.bodies[0]),'memoryTokens 0');
 assert.equal(user(plain.bodies[0]),user(none.bodies[0]),'no character or term in the line: the old plain request');
 const z=fixture({memoryTokens:0});await z.service.translate('「春希くん」',z.o);
 assert.equal(sent(z.bodies[0]).profile,undefined);
});

test('the excerpt keeps to its token budget, dropping terms, then styles, then characters',()=>{
 const many=memory.view(memory.clean({schema:1,characters:Array.from({length:10},(_,i)=>({id:'c'+i,name:'登場人物'+'一二三四五六七八九十'[i],style:'丁寧だが少し皮肉っぽい話し方をする。'.repeat(3),firstPerson:['私'],calls:{x:'y'},lines:10}))
  ,terms:Array.from({length:30},(_,i)=>({id:'t'+i,ja:'専門用語'+i,zh:'术语'+i,count:5}))},'g2'));
 const text=Array.from({length:10},(_,i)=>'登場人物'+'一二三四五六七八九十'[i]).join('と')+'。'+Array.from({length:30},(_,i)=>'専門用語'+i).join('、');
 const wide=memory.excerpt(many,text,[],3000);
 assert.equal(wide.characters.length,memory.EXCERPT.characters,'at most six characters');
 assert.equal(wide.terms.length,memory.EXCERPT.terms,'at most twelve terms');
 for(const tokens of [600,300,120]){const e=memory.excerpt(many,text,[],tokens);assert.ok(budget.tokens(JSON.stringify(e))<=tokens,tokens+': '+budget.tokens(JSON.stringify(e)));}
 const tight=memory.excerpt(many,text,[],300);
 assert.ok(tight.characters.length>0,'characters stay longest');assert.ok(tight.characters.every(c=>!c.style),'styles go first');
});

test('a one-kanji name counts only standing apart, not inside a word',()=>{
 assert.equal(memory.excerpt(PROFILE,'凛然とした態度だった',[],600),null,'凛 of 凛然 is no name');
 assert.deepEqual(memory.excerpt(PROFILE,'凛、こっちだ',[],600).characters.map(c=>c.name),['凛']);
});

test('on a local model the profile is kept and the previous lines make room for it within the local window',async()=>{
 const f=fixture({provider:'llamacpp',baseUrl:'http://127.0.0.1:8080/v1',model:'m'});
 /* distinct lines (a line one character from another is taken for its drawn copy and left out of the context) */
 const KANA='あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん';
 const long=i=>{let t='',x=i*7919+13;for(let k=0;k<40;k++){t+=KANA[x%KANA.length];x=Math.floor(x/3)+i*31+k*17;}return '「春希、'+t+'」';};
 for(let i=0;i<60;i++)await f.service.translate(long(i),f.o);
 const last=sent(f.bodies.at(-1));
 assert.ok(last.profile?.characters?.some(c=>c.name==='春希'),'profile kept');
 const previous=last.previous.reduce((n,h)=>n+budget.lineChars(h),0),notes=budget.tokens(JSON.stringify({characters:last.profile.characters,terms:last.profile.terms}));
 assert.ok(previous+notes<=budget.LOCAL_TOKENS+20,'previous '+previous+' + profile '+notes+' within '+budget.LOCAL_TOKENS);
});

test('the reader reads the bound game\'s profile from disk again only after it changed',()=>{
 const {Reader}=require('../services/reader.cjs');const root=path.join(tmp,'reader-root');
 const fake={root,workKey:'g1'};const view=Reader.prototype.gameMemoryView;
 assert.equal(view.call(fake),null,'no profile yet');
 memory.save(root,'g1',{...PROFILE,characters:PROFILE.characters.map(({edited,...c})=>c)});
 const first=view.call(fake);assert.equal(first.characters.length,4);
 assert.equal(view.call(fake),first,'same object while the file is unchanged');
 memory.edit(root,'g1','characters','c3',{zh:'和纱'});
 assert.equal(view.call(fake).characters.find(c=>c.id==='c3').zh,'和纱','an edit is seen at the next request');
 assert.equal(view.call({root,workKey:''}),null,'no game bound');
});

test('settings: memoryTokens is stored within 0 to 3000, the estimate counts it and the saver preset turns it off',async()=>{
 const {cleanPreferences}=require('../core/preferences.cjs');
 assert.equal(cleanPreferences({memoryTokens:99999}).memoryTokens,3000);assert.equal(cleanPreferences({memoryTokens:-5}).memoryTokens,0);
 const m=await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync(path.join(__dirname,'..','web','translation-settings.js'),'utf8')).toString('base64'));
 assert.equal(m.PRESETS.saver.memoryTokens,0);assert.ok(m.PRESETS.long.memoryTokens>0);
 /* the profile part, before one is measured, is what forRequest sends of the 游戏档案 sample at the budget (#1987) */
 const profileChars=m.memoryStep(memory.preview('zh'),600).chars;
 const withProfile=m.estimate({contextLines:40,contextChars:3000,memoryTokens:600,profileChars}),without=m.estimate({contextLines:40,contextChars:3000,memoryTokens:0,profileChars});
 assert.ok(withProfile.memory>0);assert.equal(withProfile.chars-without.chars,withProfile.memory);assert.equal(withProfile.memory,profileChars);
 assert.equal(m.estimate({...m.PRESETS.saver}).ratio,1,'the saver preset is the baseline');
 for(const locale of ['zh','en','ja'])assert.match(m.estimateText({contextLines:40,contextChars:3000,memoryTokens:600,profileChars},locale),/游戏档案|game profile|ゲームプロファイル/);
 const schema=require('../services/settings-schema.cjs');const field=(schema.fields||schema.FIELDS||[]).find?.(x=>x.key==='memoryTokens');

});

test('a short name is not found inside an ordinary word (せつない, まなざし, アイス, 凛とした, まことに)',()=>{
 const p=memory.view(memory.clean({schema:1,characters:[
  {id:'a',name:'雪菜',reading:'せつな'},{id:'b',name:'まな'},{id:'c',name:'アイ'},{id:'d',name:'凛'},{id:'e',name:'まこと'}]},'g3'));
 const names=(text,context=[])=>(memory.excerpt(p,text,context,600)?.characters||[]).map(c=>c.name);
 for(const line of ['せつないね','まなざしが痛い','アイスを食べる','凛とした声だった','まことに申し訳ない','凛然とした態度'])assert.deepEqual(names(line),[],line);
 assert.deepEqual(names('まなちゃん、おはよう'),['まな']);assert.deepEqual(names('アイ、こっち'),['アイ']);assert.deepEqual(names('「凛」'),['凛']);
 assert.deepEqual(names('まことは来ない'),['まこと'],'a name of three kana with a particle');
 assert.deepEqual(names('凛然とした',['凛、来て']),['凛'],'found in an earlier line when the latest has only the word');
});

test('over the budget the least relevant goes first: the character of the line keeps its style, terms outlast styles',()=>{
 const style='丁寧だが少し皮肉っぽい話し方をする。'.repeat(2);
 const p=memory.view(memory.clean({schema:1,characters:Array.from({length:6},(_,i)=>({id:'c'+i,name:'人物'+'甲乙丙丁戊己'[i],style,firstPerson:['私']})),terms:[{id:'t',ja:'聖杯戦争',zh:'圣杯战争'}]},'g4'));
 const context=Array.from({length:5},(_,i)=>'人物'+'乙丙丁戊己'[i]+'が来た。');
 const e=memory.excerpt(p,'人物甲は聖杯戦争に参加した',context,260);
 assert.ok(budget.tokens(JSON.stringify(e))<=260);
 assert.equal(e.characters[0].name,'人物甲');assert.ok(e.characters[0].style,'the line\'s own character keeps its style');
 assert.ok(!e.characters.at(-1).style,'the least relevant loses it first');
 assert.deepEqual(e.terms?.map(t=>t.ja),['聖杯戦争'],'the term stays while styles are cut');
});

test('the profile actually sent, its explanation included, stays within memoryTokens; English requests get no Chinese names',async()=>{
 for(const memoryTokens of [600,250]){const f=fixture({memoryTokens});await f.service.translate('「春希、雪菜、かずさ、軽音楽同好会と峰城大付属の学園祭」',f.o);
  const profile=sent(f.bodies[0]).profile;assert.ok(budget.tokens(JSON.stringify(profile))<=memoryTokens,memoryTokens+': '+budget.tokens(JSON.stringify(profile)));}
 const en=fixture({learnerLanguage:'en'});await en.service.translate('「雪菜、峰城大付属に行こう」',en.o);
 const profile=sent(en.bodies[0]).profile;assert.ok(profile.characters.length&&profile.terms.length);
 assert.ok(!JSON.stringify(profile).includes('"zh"'),'no zh field for an English learner');assert.doesNotMatch(profile.about,/[\u4e00-\u9fff]/);
});

test('only the chat models get the profile excerpt: DeepL and Bing carry none of it, Sakura only its glossary',async()=>{
 for(const provider of ['deepl','bing','sakura']){
  const bodies=[];const service=createTranslationService(async(url,request)=>{bodies.push(String(request.body));
   return {ok:true,json:async()=>/microsofttranslator/.test(url)?[{translations:[{text:'译'}]}]:{translations:[{text:'译'}],choices:[{message:{content:'译'}}]}};},'fixture-key');
  const o=require('../core/providers.cjs').resolveOptions({provider,contextEnabled:true,gameMemory:PROFILE,memoryTokens:600});
  try{service.setKey(o.baseUrl,'k');}catch{}
  await service.translate('「雪菜、春希くんはどこ？」',o);await service.translate('「軽音楽同好会の部室だよ」',o);
  assert.ok(bodies.length>0,provider+' was asked');
  /* Sakura takes the profile only as its own glossary (validation/sakura-format.test.cjs), never the JSON excerpt */
  for(const b of bodies)assert.doesNotMatch(b,provider==='sakura'?/profile|firstPerson/:/profile|firstPerson|春希くん"|轻音乐/,provider);
 }
 assert.equal(require('../core/providers.cjs').sendsMemory('deepl'),false);assert.equal(require('../core/providers.cjs').sendsMemory('deepseek'),true);
});

test('a user who chose to save is not made to pay for the profile: 8 lines or fewer, or context off, get memoryTokens 0 once',()=>{
 const at=(name,value)=>{const d=path.join(tmp,'mig-'+name);fs.mkdirSync(d,{recursive:true});if(value)fs.writeFileSync(path.join(d,'preferences.json'),JSON.stringify(value));return d;};
 const read=d=>JSON.parse(fs.readFileSync(path.join(d,'preferences.json'),'utf8'));
 const saver=at('saver',{contextLines:8,contextMigrated:1});budget.migrate(saver);assert.equal(read(saver).memoryTokens,0);assert.equal(read(saver).memoryMigrated,1);
 const off=at('off',{contextEnabled:false,contextLines:40,contextMigrated:1});budget.migrate(off);assert.equal(read(off).memoryTokens,0);
 const long=at('long',{contextLines:40,contextMigrated:1});budget.migrate(long);assert.equal(read(long).memoryTokens,undefined,'the default 600 applies');
 const chosen=at('chosen',{contextLines:8,memoryTokens:300,contextMigrated:1});budget.migrate(chosen);assert.equal(read(chosen).memoryTokens,300,'a value the user set stays');
 const again=at('again',{contextLines:8,memoryMigrated:1,contextMigrated:1});budget.migrate(again);assert.equal(read(again).memoryTokens,undefined,'runs once');
 assert.equal(budget.migrate(at('notice',{contextLines:8,contextMigrated:1,contextNotice:true})),false,'an earlier notice is not reported again');
});

test('the estimate adds the profile only for engines that get it',async()=>{
 const m=await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync(path.join(__dirname,'..','web','translation-settings.js'),'utf8')).toString('base64'));
 assert.equal(m.estimate({contextLines:40,contextChars:3000,memoryTokens:600,profile:false}).memory,0);
 assert.doesNotMatch(m.estimateText({contextLines:40,contextChars:3000,memoryTokens:600,profile:false},'zh'),/游戏档案/,'DeepL is not told it carries the profile');
 const field=require('../services/settings-schema.cjs').fields.find(x=>x.key==='memoryTokens');assert.equal(field.min,0);assert.equal(field.max,3000);
 const meta=require('../services/settings.cjs');assert.ok(meta,'settings loads');
});
