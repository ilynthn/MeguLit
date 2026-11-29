// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 the Sakura engine runs two model families with their own published prompts: Sakura v1.0 and GalTransl
   (Sakura-GalTransl 7B v3.7 / 14B v3.8, GalTransl v4 4B, which MeguLit's server starts first). GalTransl models were sent Sakura's
   light-novel prompt. Each now gets its own, word for word, with the game profile as its glossary (src->dst #note) and, for
   GalTransl, the previous translations as its history. The requests go to a fake server; what is asserted is what it is sent. */
const test=require('node:test'),assert=require('node:assert/strict');
const {createTranslationService,sakuraFamily}=require('../core/providers.cjs');
const engines=require('../core/engines.cjs'),memory=require('../core/game-memory.cjs');

/* the published text, copied here from the sources on 2026-11-29 so a change to the constants shows */
const OFFICIAL={
 sakuraSystem:'你是一个轻小说翻译模型，可以流畅通顺地以日本轻小说的风格将日文翻译成简体中文，并联系上下文正确使用人称代词，不擅自添加原文中没有的代词。',
 sakuraUser:'将下面的日文文本翻译成中文：',
 sakuraGlossary:['根据以下术语表（可以为空）：\n','\n将下面的日文文本根据对应关系和备注翻译成中文：'],
 galSystem:'你是一个视觉小说翻译模型，可以通顺地使用给定的术语表以指定的风格将日文翻译成简体中文，并联系上下文正确使用人称代词，注意不要混淆使役态和被动态的主语和宾语，不要擅自添加原文中没有的特殊符号，也不要擅自增加或减少换行。',
 galUser:'[History]\n参考以下术语表（可为空，格式为src->dst #备注）：\n[Glossary]\n根据以上术语表的对应关系和备注，结合历史剧情和上下文，将下面的文本从日文翻译成简体中文：\n[Input]',
};
test('the prompts are the published ones, word for word',()=>{
 assert.equal(engines.SAKURA_SYSTEM,OFFICIAL.sakuraSystem);assert.equal(engines.SAKURA_PROMPT.user,OFFICIAL.sakuraUser);
 assert.deepEqual([engines.SAKURA_PROMPT.glossary,engines.SAKURA_PROMPT.glossaryUser],OFFICIAL.sakuraGlossary);
 assert.equal(engines.GALTRANSL_SYSTEM,OFFICIAL.galSystem);assert.equal(engines.GALTRANSL_PROMPT,OFFICIAL.galUser);
});

const PROFILE=memory.view(memory.clean({schema:1,characters:[
 {id:'a',name:'雪菜',gender:'f',lines:10},{id:'b',name:'春希',gender:'m',zh:'春希',lines:10},{id:'c',name:'かずさ',gender:'f',lines:10},{id:'d',name:'リシア',gender:'f',zh:'莉西亚',lines:10},{id:'e',name:'佐々木',gender:'m',lines:10}],
 terms:[{id:'t',ja:'軽音楽同好会',zh:'轻音乐同好会',kind:'org'},{id:'u',ja:'峰城大付属',kind:'org'}]},'g'));
function fixture(extra={}){
 const bodies=[];const service=createTranslationService(async(url,request)=>{bodies.push(JSON.parse(request.body));return {ok:true,json:async()=>({choices:[{message:{content:'译文'+bodies.length}}]})};},'');
 return {service,bodies,o:{provider:'sakura',baseUrl:'http://127.0.0.1:8080/v1',contextEnabled:true,...extra}};
}
const GAL='Galtransl-v4-4B-2601-Q5_K_S.gguf';

test('Sakura v1.0: the plain request without a glossary, the glossary request with one, and its sampling',async()=>{
 const plain=fixture({localModel:'sakura-7b-qwen2.5-v1.0-iq4xs.gguf'});await plain.service.translate('「今日はいい天気」',plain.o);
 const b=plain.bodies[0];
 assert.deepEqual(b.messages,[{role:'system',content:OFFICIAL.sakuraSystem},{role:'user',content:OFFICIAL.sakuraUser+'「今日はいい天気」'}]);
 assert.deepEqual([b.temperature,b.top_p,b.frequency_penalty],[0.1,0.3,0.1]);
 const g=fixture({localModel:'sakura-7b-qwen2.5-v1.0-iq4xs.gguf',gameMemory:PROFILE,memoryTokens:0});await g.service.translate('「雪菜、リシア、かずさ、佐々木、軽音楽同好会と峰城大付属へ」',g.o);
 assert.equal(g.bodies[0].messages[1].content,'根据以下术语表（可以为空）：\nリシア->莉西亚 #女角色名\n軽音楽同好会->轻音乐同好会\n将下面的日文文本根据对应关系和备注翻译成中文：「雪菜、リシア、かずさ、佐々木、軽音楽同好会と峰城大付属へ」',
  'only what has a Chinese rendering (佐々木 is left to the model, which writes 佐佐木), and with memoryTokens 0 too: the model is local');
});

test('GalTransl: its own system prompt, the previous translations as history, the glossary, and its sampling',async()=>{
 const f=fixture({localModel:GAL,gameMemory:PROFILE});
 await f.service.translate('「おはよう」',f.o);
 assert.equal(f.bodies[0].messages[0].content,OFFICIAL.galSystem);
 assert.equal(f.bodies[0].messages[1].content,'\n参考以下术语表（可为空，格式为src->dst #备注）：\n\n根据以上术语表的对应关系和备注，结合历史剧情和上下文，将下面的文本从日文翻译成简体中文：\n「おはよう」','no history, no glossary: both left empty, as the card allows');
 await f.service.translate('「春希くん、来たの？」',f.o);
 assert.equal(f.bodies[1].messages[1].content,'历史翻译：译文1\n参考以下术语表（可为空，格式为src->dst #备注）：\n春希->春希 #男角色名\n根据以上术语表的对应关系和备注，结合历史剧情和上下文，将下面的文本从日文翻译成简体中文：\n「春希くん、来たの？」');
 /* lines seen but not translated here (a fan translation, the script cache) do not pull in translations from far back */
 const gap=fixture({localModel:GAL});await gap.service.translate('「最初」',gap.o);for(let i=0;i<12;i++)gap.service.observeSource('「表示だけ'+i+'」');await gap.service.translate('「次」',gap.o);
 assert.ok(gap.bodies[1].messages[1].content.startsWith('\n参考'),'no history from twelve lines back');
 assert.deepEqual([f.bodies[1].temperature,f.bodies[1].top_p],[0.3,0.8]);
 for(let i=0;i<15;i++)await f.service.translate('「台詞'+'一二三四五六七八九十壱弐参肆伍'[i]+'番」',f.o);
 const history=f.bodies.at(-1).messages[1].content.split('\n参考')[0].replace('历史翻译：','').split('\n');
 assert.equal(history.length,10,'the last 10 translations, as the card suggests');
 const off=fixture({localModel:GAL,contextEnabled:false});await off.service.translate('「a」',off.o);await off.service.translate('「b」',off.o);
 assert.ok(off.bodies[1].messages[1].content.startsWith('\n参考'),'context translation off: no history');
});

test('which family: the model file MeguLit\'s server runs, or the model name typed for a server of one\'s own',async()=>{
 assert.equal(sakuraFamily({localModel:GAL}),'galtransl');assert.equal(sakuraFamily({localModel:'Sakura-Galtransl-14B-v3.8-IQ4_XS.gguf'}),'galtransl');
 assert.equal(sakuraFamily({model:'sakura-14b-qwen2.5-v1.0'}),'sakura');assert.equal(sakuraFamily({localModel:'sakura-7b-qwen2.5-v1.0-iq4xs.gguf',model:'galtransl4b'}),'sakura','the file the server runs wins over the name typed');assert.equal(sakuraFamily({model:'GalTransl-7B'}),'galtransl');assert.equal(sakuraFamily({}),'sakura','unknown: as before');
 const {LocalLlm}=require('../core/local-llm.cjs');
 const fs=require('node:fs'),path=require('node:path'),root=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||require('node:os').tmpdir(),'megulit-sakura-'));
 const llm=new LocalLlm({root,models:{status:()=>({models:[]})},fetchImpl:async()=>({ok:true})});llm.download=()=>llm.status();/* no runtime download from a test */
 llm.server={port:8080,model:GAL,exited:false};
 const o={provider:'sakura',baseUrl:'http://127.0.0.1:8080/v1'};await llm.ensure(o);
 assert.equal(o.localModel,GAL,'the request learns the model file MeguLit runs');
 const other={provider:'sakura',baseUrl:'http://127.0.0.1:9090/v1'};llm.server={port:8080,model:GAL,exited:false};await llm.ensure(other).catch(()=>{});
 assert.equal(other.localModel,undefined,'a server on another port is the user\'s own');
 const stale={provider:'sakura',baseUrl:'http://127.0.0.1:9090/v1',localModel:'old.gguf'};await llm.ensure(stale).catch(()=>{});assert.equal(stale.localModel,undefined,'a stale name is cleared');
 fs.rmSync(root,{recursive:true,force:true});
});
