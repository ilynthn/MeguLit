// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 the game profile completed by the user's own language model (core/game-memory-complete.cjs), on by default since 2026-12-08: the
   Chinese name, gender and way of talking of the main characters, renderings for frequent terms. One request per game, script
   version and engine; what the model writes stays through rebuilds and under the user's own edits. The model is a fake. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-memory-complete-'));
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
const memory=require('../core/game-memory.cjs'),done=require('../core/game-memory-complete.cjs');

/* a small script: who speaks each line */
const LINES=[],WHO=[];
for(let i=0;i<60;i++){LINES.push('「春希、今日の練習は'+i+'時からだよね」');WHO.push('雪菜');LINES.push('「ああ、分かってる。俺も行く'+i+'」');WHO.push('春希');}
LINES.push('「んんんっ、ああっ……んくっ、はああっ、ああああっ、んむっ」');WHO.push('雪菜');
LINES.push('峰城大付属の学園祭が近い。');WHO.push('');
const INDEX={lines:LINES,who:WHO};
const PROFILE={schema:1,title:{ja:'WHITE ALBUM2'},characters:[{id:'c1',name:'雪菜',lines:61},{id:'c2',name:'春希',lines:60},{id:'c3',name:'無口',lines:0}],
 terms:[{id:'t1',ja:'峰城大付属',kind:'org',count:5},{id:'t2',ja:'学園祭',kind:'term',count:3,zh:'学园祭'}]};

test('what is asked: the characters who speak, lines spread over the script, nothing empty; terms without a rendering',()=>{
 const prep=done.prepare(memory.view(memory.clean(PROFILE,'g')),INDEX);
 assert.deepEqual(prep.characters.map(c=>c.name),['雪菜','春希'],'by how much they speak; one who never speaks is not asked about');
 const yuki=prep.characters[0];assert.equal(yuki.samples.length,done.LIMITS.samples);
 assert.ok(yuki.samples.some(s=>/時から/.test(s))&&!yuki.samples.some(s=>/んんんっ/.test(s)),'a long cry without a kanji is no sample');
 assert.ok(Number(/は(\d+)時/.exec(yuki.samples.at(-1))[1])>40,'from the whole script, not its first scenes');
 assert.deepEqual(prep.terms.map(t=>t.ja),['峰城大付属'],'学園祭 has a rendering already');
 assert.equal(done.prepare(memory.view(memory.clean(PROFILE,'g')),{lines:[]}),null);
 const e=done.estimate(prep);assert.ok(e.input>500&&e.input<20000,'about '+e.input+' tokens');
 const [system,user]=done.messages(prep);assert.match(system.content,/只输出 JSON/);assert.match(JSON.parse(user.content).instruction,/说话方式/);
 assert.match(done.messages(prep,{lang:'en'})[1].content,/how they talk/);
});

test('the answer: JSON even inside a fence, only the ids asked about, bounded; anything else is no answer',()=>{
 const prep=done.prepare(memory.view(memory.clean(PROFILE,'g')),INDEX);
 const r=done.parse('好的：\n```json\n{"characters":[{"id":"c1","zh":"雪菜","gender":"f","style":"温柔礼貌，句尾常带「よね」"},{"id":"c9","zh":"x"},{"id":"c2","zh":"春希","gender":"male","style":"'+'a'.repeat(500)+'"}],"terms":[{"id":"t1","zh":"峰城大附属"}]}\n```',prep);
 assert.deepEqual(r.characters.map(c=>c.id),['c1','c2'],'an id not asked about is dropped');
 assert.equal(r.characters[1].gender,'','"male" is not one of f / m');assert.ok(r.characters[1].style.length<=120);
 assert.deepEqual(r.terms,[{id:'t1',zh:'峰城大附属'}]);
 assert.equal(done.parse('抱歉，我无法完成',prep),null);assert.equal(done.parse('{"characters":"x"}',prep),null);
});

test('stored as the model\'s fields: kept through a rebuild, under what the user wrote',()=>{
 const root=fs.mkdtempSync(path.join(tmp,'r-'));memory.save(root,'g',PROFILE);
 memory.edit(root,'g','characters','c2',{zh:'春希（用户）'});
 done.apply(root,'g',{characters:[{id:'c1',zh:'雪菜',gender:'f',style:'温柔'},{id:'c2',zh:'春希',gender:'m',style:'直率'}],terms:[{id:'t1',zh:'峰城大附属'}]},{by:'deepseek:deepseek-flash',stamp:'s1'});
 let v=memory.view(memory.load(root,'g'));
 assert.deepEqual([v.characters[0].zh,v.characters[0].gender,v.characters[0].style],['雪菜','f','温柔']);
 assert.equal(v.characters[1].zh,'春希（用户）','the user\'s own rendering wins');assert.equal(v.characters[1].style,'直率');
 assert.equal(v.terms[0].zh,'峰城大附属');assert.equal(v.characters[0].completed,'deepseek:deepseek-flash');
 /* a rebuild: automatic fields again, the model's and the user's stay */
 const stored=memory.load(root,'g');const rebuilt=memory.merge(stored,{...PROFILE,characters:PROFILE.characters.map(c=>({...c,lines:c.lines+1}))});
 v=memory.view(memory.clean(rebuilt,'g'));assert.equal(v.characters[0].style,'温柔');assert.equal(v.characters[0].lines,62);assert.equal(v.characters[1].zh,'春希（用户）');
});

test('the job: only when turned on and with a chat model; once per script version and engine; again when the engine changes',async()=>{
 const job=require('../services/game-memory-job.cjs');
 const root=fs.mkdtempSync(path.join(tmp,'j-')),exe=path.join(root,'game.exe');
 memory.save(root,'g',{...PROFILE,sources:{build:{index:'idx-1',vndb:':'}}});
 const asked=[];let prefs={memoryComplete:true,provider:'deepseek',model:'deepseek-flash'};
 const reader={root,workKey:'g',prefs:()=>prefs,translator:()=>({chat:async(messages,options)=>{asked.push(options.provider+':'+options.model);return {text:JSON.stringify({characters:[{id:'c1',zh:'雪菜',gender:'f',style:'温柔'}],terms:[]}),usage:{prompt_tokens:900,completion_tokens:40}};}})};
 const lines=[];const log=l=>lines.push(l);const prep=async j=>done.prepare(memory.view(memory.load(j.root,j.key)),INDEX);
 assert.ok(await job.complete(reader,{key:'g',exe,gameId:null},{log,prepareWith:prep}));assert.deepEqual(asked,['deepseek:deepseek-flash']);
 assert.equal(memory.view(memory.load(root,'g')).characters[0].style,'温柔');assert.ok(lines.some(l=>/tokens in 900 out 40/.test(l)),'the cost goes to the log');
 assert.equal(await job.complete(reader,{key:'g',exe,gameId:null},{log}),null);assert.equal(asked.length,1,'same script and engine: not asked again');
 prefs={...prefs,model:'deepseek-pro'};await job.complete(reader,{key:'g',exe,gameId:null},{log,prepareWith:prep});assert.equal(asked.length,2,'another model: done again');
 prefs={...prefs,memoryComplete:false,model:'x'};assert.equal(await job.complete(reader,{key:'g',exe,gameId:null},{log}),null);
 prefs={memoryComplete:true,provider:'sakura'};assert.equal(await job.complete(reader,{key:'g',exe,gameId:null},{log}),null,'Sakura only translates');
 prefs={memoryComplete:true,provider:'google'};assert.equal(await job.complete(reader,{key:'g',exe,gameId:null},{log}),null);
 assert.equal(asked.length,2);
 reader.workKey='other';prefs={memoryComplete:true,provider:'deepseek',model:'m3'};assert.equal(await job.complete(reader,{key:'g',exe,gameId:null},{log}),null,'another game bound meanwhile');
});

test('the request to the model; on by default in the settings',async()=>{
 const {createTranslationService}=require('../core/providers.cjs');const bodies=[];
 const s=createTranslationService(async(url,request)=>{bodies.push({url,body:JSON.parse(request.body)});return {ok:true,json:async()=>({choices:[{message:{content:'{"characters":[]}'}}],usage:{prompt_tokens:10}})};},'k');
 s.setKey('https://api.deepseek.com','k');
 const r=await s.chat([{role:'user',content:'x'}],{provider:'deepseek',model:'deepseek-flash'},{maxTokens:3000});
 assert.equal(r.text,'{"characters":[]}');assert.deepEqual(r.usage,{prompt_tokens:10});
 assert.match(bodies[0].url,/api\.deepseek\.com\/chat\/completions$/);assert.equal(bodies[0].body.max_tokens,3000);assert.deepEqual(bodies[0].body.thinking,{type:'disabled'});
 await assert.rejects(s.chat([],{provider:'sakura'}),/CHAT_ENGINE_UNSUPPORTED/);
 const field=require('../services/settings-schema.cjs').fields.find(f=>f.key==='memoryComplete');assert.equal(field.type,'boolean');
 assert.equal(require('../core/preferences.cjs').cleanPreferences({memoryComplete:true}).memoryComplete,true);
 assert.match(fs.readFileSync(path.join(__dirname,'..','services','settings.cjs'),'utf8'),/memoryComplete:true/,'on by default');
});

test('a failed or unusable answer is written down: tried twice per script version and engine, then not before a day; one run at a time',async()=>{
 const job=require('../services/game-memory-job.cjs');
 const root=fs.mkdtempSync(path.join(tmp,'f-'));memory.save(root,'g',{...PROFILE,sources:{build:{index:'idx-1',vndb:':'}}});
 let clock=1e12,asked=0,answer=()=>{throw Error('CHAT_HTTP_500');};
 const prefs={memoryComplete:true,provider:'deepseek',model:'m'};
 const reader={root,workKey:'g',prefs:()=>prefs,translator:()=>({chat:async()=>{asked++;return answer();}})};
 const prep=async j=>done.prepare(memory.view(memory.load(j.root,j.key)),INDEX),go=()=>job.complete(reader,{key:'g'},{prepareWith:prep,now:()=>clock});
 await go();answer=()=>({text:'I cannot help with that.'});await go();await go();
 assert.equal(asked,2,'two tries, then the launches after it send nothing');
 clock+=25*60*60*1000;answer=()=>({text:'{"characters":[{"id":"c1","zh":"雪菜","gender":"f","style":"温柔"}],"terms":[]}'});
 assert.ok(await go());assert.equal(asked,3,'a day later: once more');await go();assert.equal(asked,3,'done: not again');
 /* one run at a time for a game */
 const r2=fs.mkdtempSync(path.join(tmp,'c-'));memory.save(r2,'g',{...PROFILE,sources:{build:{index:'idx-2',vndb:':'}}});let n=0;
 const slow={root:r2,workKey:'g',prefs:()=>prefs,translator:()=>({chat:async()=>{n++;await new Promise(r=>setTimeout(r,30));return {text:'{"characters":[{"id":"c1","zh":"x"}]}'};}})};
 await Promise.all([job.complete(slow,{key:'g'},{prepareWith:prep}),job.complete(slow,{key:'g'},{prepareWith:prep})]);assert.equal(n,1);
});

test('not with a local model, not when the profile is not sent; reasoning text around the JSON is read through',async()=>{
 const job=require('../services/game-memory-job.cjs');let asked=0;
 const root=fs.mkdtempSync(path.join(tmp,'l-'));memory.save(root,'g',{...PROFILE,sources:{build:{index:'i',vndb:':'}}});
 const prep=async j=>done.prepare(memory.view(memory.load(j.root,j.key)),INDEX);
 for(const prefs of [{memoryComplete:true,provider:'ollama',model:'qwen3:8b'},{memoryComplete:true,provider:'gpt',baseUrl:'http://127.0.0.1:8080/v1',model:'x'},{memoryComplete:true,provider:'deepseek',model:'m',memoryTokens:0}])
  assert.equal(await job.complete({root,workKey:'g',prefs:()=>prefs,translator:()=>({chat:async()=>{asked++;}})},{key:'g'},{prepareWith:prep}),null,JSON.stringify(prefs));
 assert.equal(asked,0);
 const p={characters:[{id:'c1'}],terms:[]};
 assert.equal(done.parse('<think>the format is {"characters":[{"id":"c1","zh":"错"}]}</think>\n{"characters":[{"id":"c1","zh":"雪菜"}]}',p).characters[0].zh,'雪菜');
 assert.equal(done.parse('{"characters":[{"id":"c1","zh":"甲"}]}\n注：{x}',p).characters[0].zh,'甲','braces in a note after it');
});

test('the model\'s gender only where the script and VNDB give none',()=>{
 const v=memory.view(memory.clean({schema:1,characters:[{id:'a',name:'甲',gender:'f',model:{gender:'m',style:'s',by:'x',at:1}},{id:'b',name:'乙',model:{gender:'m',by:'x',at:1}}],terms:[]},'g'));
 assert.equal(v.characters[0].gender,'f');assert.equal(v.characters[0].style,'s');assert.equal(v.characters[1].gender,'m');
});
