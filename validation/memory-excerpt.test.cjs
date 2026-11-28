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
 assert.ok(!tight.terms,'terms go first');assert.ok(tight.characters.length>0,'characters stay longer');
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
 const previous=last.previous.reduce((n,h)=>n+budget.lineTokens(h),0),notes=budget.tokens(JSON.stringify({characters:last.profile.characters,terms:last.profile.terms}));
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
 const withProfile=m.estimate({contextLines:40,contextTokens:3000,memoryTokens:600}),without=m.estimate({contextLines:40,contextTokens:3000,memoryTokens:0});
 assert.equal(withProfile.input-without.input,m.MEMORY);
 assert.equal(m.estimate({...m.PRESETS.saver}).ratio,1,'the saver preset is the baseline');
 for(const locale of ['zh','en','ja'])assert.match(m.estimateText({contextLines:40,contextTokens:3000,memoryTokens:600},locale),/游戏档案|game profile|ゲームプロファイル/);
 const schema=require('../services/settings-schema.cjs');const field=(schema.fields||schema.FIELDS||[]).find?.(x=>x.key==='memoryTokens');
 if(field){assert.equal(field.min,0);assert.equal(field.max,3000);}
});
