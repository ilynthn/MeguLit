// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Furigana for a novel chapter, after #2080 (docs/perf-baseline.md, novel.annotate): with the tokenizer no longer waited on one
   paragraph at a time, the chapter's time was the main thread's dictionaryWords and the one tokenizer process. dictionaryWords
   now skips, before any reading work, the runs under which JMdict lists nothing idiomReading could find (most runs), and up to
   two helper tokenizer processes share a chapter's queue. Below: the new dictionaryWords against the one before it on random
   token runs (the same output token for token), and the helpers with stand-in processes (started only for a queue, the same
   tokens, a dying helper's requests answered by the worker). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{PassThrough}=require('node:stream'),{EventEmitter}=require('node:events');
const {LocalLearning}=require('../core/learning-native.cjs');
const {kana}=require('../core/furigana.js');

/* core/learning-native.cjs dictionaryWords as it was before this change (main a56673e8a), the reference */
const dictionaryWordsBefore=function(tokens){
  if(!Array.isArray(tokens)||tokens.length<2)return tokens;this.load();const out=[];
  for(let i=0;i<tokens.length;i++){let best=null,stop=i;
   for(let j=Math.min(tokens.length,i+12)-1;j>i&&!best;j--){const part=tokens.slice(i,j+1);
    if(part.some((t,k)=>!t.surface?.trim()||t.pos==='補助記号'||t.readingSource==='game'||t.readingSource==='name'||(k&&part[k-1].end!==t.start)))continue;
    const surface=part.map(t=>t.surface).join('');if(!/[\p{Script=Han}々]/u.test(surface)||[...surface].length>24)continue;
    const before=tokens[i-1];if(part[0].grammar?.[0]==='接尾辞'&&before?.end===part[0].start&&(['名詞','接頭辞','接尾辞'].includes(before.grammar?.[0])||/[\p{Script=Han}々]$/u.test(before.surface||'')))continue;
    const particle=t=>['助詞','助動詞'].includes(t.grammar?.[0]||t.pos),words=part.filter(t=>!particle(t)&&!/^[っッー～]+$/u.test(t.surface)).length;if(!words)continue;
    const said=kana(part.map(t=>t.reading||'').join(''));
    const [reading,base]=this.idiomReading(part,surface,said,{single:words<2,particles:part.some(particle),verbForm:part.find((t,k)=>['動詞','形容詞'].includes(t.grammar?.[0])&&t.base_form!==t.surface&&part.slice(k+1).every(particle))?.grammar||null,endsAux:part.some(t=>t.grammar?.[0]==='助動詞'&&['ず','ぬ'].includes(t.surface)),noun:part.at(-1).grammar?.[0]==='動詞'&&part.at(-1).base_form!=='する'&&/^連用形-一般/.test(part.at(-1).grammar?.[5]||''),standalone:tokens.slice(0,i).every(t=>t.pos==='補助記号'||!t.surface?.trim())&&(!tokens[j+1]||/^[。！？!?」』]/u.test(tokens[j+1].surface||''))});
    if(!reading||said===reading)continue;
    best={...tokens[i],surface,base_form:base,normalized:base,end:tokens[j].end,reading,reading_source:'JMdict 词语读音',readingSource:'dictionary',pitch:[],lexeme:null,reading_ambiguous:false,subtokens:part};stop=j;}
   out.push(best||tokens[i]);i=stop;}
  return out;
};

const E=(id,spellings,readings,pos,extra={})=>({id,spellings,readings,pos,priority:['ichi1'],definitions:['-'],ke_inf:spellings.map(()=>[]),re_restr:readings.map(()=>[]),re_nokanji:readings.map(()=>false),misc:[],...extra});
const DICT=[E(1,['性に合う'],['しょうにあう'],['expressions (phrases, clauses, etc.)','Godan verb with \'u\' ending']),E(2,['一寸'],['ちょっと'],['adverb (fukushi)']),
 E(3,['今日は'],['こんにちは'],['interjection (kandoushi)']),E(4,['何気ない'],['なにげない'],['adjective (keiyoushi)']),E(5,['言葉'],['ことば'],['noun (common) (futsuumeishi)']),
 E(6,['明日'],['あした','あす'],['noun (common) (futsuumeishi)']),E(7,['気持ち'],['きもち'],['noun (common) (futsuumeishi)']),E(8,['見詰める'],['みつめる'],['Ichidan verb','transitive verb']),
 E(9,['仕方'],['しかた'],['noun (common) (futsuumeishi)']),E(10,['取り敢えず'],['とりあえず'],['adverb (fukushi)']),E(11,['一人'],['ひとり'],['noun (common) (futsuumeishi)'])];
/* pieces SudachiDict could give: [surface, reading, grammar, base_form] */
const PIECES=[['性','セイ',['名詞','普通名詞']],['に','ニ',['助詞','格助詞']],['合わ','アワ',['動詞','一般','','','五段-ワア行','未然形-一般'],'合う'],['ない','ナイ',['助動詞'],'ない'],['合う','アウ',['動詞','一般'],'合う'],
 ['一','イチ',['名詞','数詞']],['寸','スン',['名詞','普通名詞']],['今日','キョウ',['名詞','普通名詞']],['は','ハ',['助詞','係助詞']],['何気','ナニゲ',['名詞','普通名詞']],['なく','ナク',['形容詞','非自立可能'],'ない'],
 ['言葉','コトバ',['名詞','普通名詞']],['明日','アシタ',['名詞','普通名詞']],['気持','キモチ',['名詞','普通名詞']],['ち','チ',['名詞','普通名詞']],['見詰め','ミツメ',['動詞','一般','','','下一段-マ行','連用形-一般'],'見詰める'],
 ['た','タ',['助動詞'],'た'],['仕方','シカタ',['名詞','普通名詞']],['取り','トリ',['動詞','一般'],'取る'],['敢えず','アエズ',['副詞']],['一人','ヒトリ',['名詞','普通名詞']],['。','',['補助記号','句点']],['、','',['補助記号','読点']],
 ['　','',['空白']],['っ','ッ',['助詞']],['ずっと','ズット',['副詞']],['彼','カレ',['代名詞']],['が','ガ',['助詞','格助詞']]];
function randomTokens(r){const n=2+Math.floor(r()*14),out=[];let at=0;
 for(let k=0;k<n;k++){const [surface,reading,grammar,base]=PIECES[Math.floor(r()*PIECES.length)];if(r()<.05)at++;/* a gap */
  const len=[...surface].length,t={surface,base_form:base||surface,normalized:base||surface,reading,pos:grammar[0],grammar,start:at,end:at+len};
  if(r()<.04)t.readingSource=r()<.5?'name':'game';out.push(t);at+=len;}
 return out;}
const rng=(seed=1)=>{let s=seed>>>0;return ()=>((s=(s*1664525+1013904223)>>>0)/4294967296);};

function learning(){const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-jsp-'));const L=new LocalLearning(root,()=>{});
 const index=new Map(),byId=new Map();for(const e of DICT){byId.set(e.id,e);for(const k of [...e.spellings,...e.readings]){const l=index.get(k)||[];l.push(e.id);index.set(k,l);}}
 L.load=function(){this.index=index;this.byId=byId;};return {L,root};}

test('dictionaryWords gives what it gave before on 4000 random token runs, the merges included',t=>{
 const {L,root}=learning();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));L.load();
 const r=rng(7);let merged=0,asked=0,askedBefore=0;const idiom=L.idiomReading;
 for(let i=0;i<4000;i++){const tokens=randomTokens(r);
  L.idiomReading=function(...a){asked++;return idiom.apply(this,a);};const now=L.dictionaryWords(tokens.map(x=>({...x})));
  L.idiomReading=function(...a){askedBefore++;return idiom.apply(this,a);};const before=dictionaryWordsBefore.call(L,tokens.map(x=>({...x})));
  assert.deepEqual(now,before,tokens.map(x=>x.surface).join('|'));merged+=now.filter(x=>x.readingSource==='dictionary').length;}
 assert.ok(merged>=50,'runs read as one JMdict word: '+merged);
 assert.ok(asked*3<askedBefore,'runs worked out to a reading: '+asked+', before '+askedBefore);
});

/* a stand-in reading-worker.py: answers {id,tokens} after a delay; tokens are the characters of the text */
function standIn(L,{primary=false,delay=5}={}){const child=new EventEmitter(),stdout=new PassThrough();child.stdout=stdout;child.answered=0;
 child.stdin={write(line){const m=JSON.parse(line);setTimeout(()=>{child.answered++;const reply={id:m.id,tokens:[...m.text].map((c,i)=>({surface:c,start:i,end:i+1,by:'same'}))};if(primary){if(L.answer)L.answer(reply);else{const p=L.pending.get(m.id);if(p){clearTimeout(p.timer);L.pending.delete(m.id);p.resolve(reply.tokens);}}}else stdout.write(JSON.stringify(reply)+'\n');},delay);},end(){child.emit('exit',0);},on(){}};
 if(!primary)setTimeout(()=>stdout.write(JSON.stringify({type:'ready'})+'\n'),1);return child;}

test('阅读层连续换句即使积压也不启动批量分词进程，回复逐句对应',async t=>{
 const {L,root}=learning();t.after(()=>{L.stop();fs.rmSync(root,{recursive:true,force:true});});
 L.worker=standIn(L,{primary:true,delay:10});L.poolLimit=()=>2;
 let starts=0;L.spawnTokenizer=()=>{starts++;return standIn(L);};
 const texts=Array.from({length:128},(_,i)=>'台詞の続き'+i);
 const replies=await Promise.all(texts.map(text=>L.raw(text)));
 assert.deepEqual(replies.map(tokens=>tokens.map(t=>t.surface).join('')),texts);
 assert.equal(starts,0);
 assert.equal(L.pending.size,0);
});

test('同句的并发注音只发送一次，断管时全部失败，恢复后可重试',async t=>{
 const {L,root}=learning();t.after(()=>{L.stop();fs.rmSync(root,{recursive:true,force:true});});
 L.worker=standIn(L,{primary:true});L.poolLimit=()=>0;
 const read=()=>L.tokenize('学校',{names:true});
 const replies=await Promise.all(Array.from({length:128},read));
 assert.ok(replies.every(tokens=>tokens.map(t=>t.surface).join('')==='学校'));
 assert.equal(L.worker.answered,1);
 assert.equal(L.pending.size,0);
 L.useNames(new Map());
 const write=L.worker.stdin.write;
 L.worker.stdin.write=(_,done)=>queueMicrotask(()=>done(Error('pipe broken')));
 const failed=await Promise.allSettled(Array.from({length:64},read));
 assert.ok(failed.every(r=>r.status==='rejected'&&r.reason.message==='pipe broken'));
 assert.equal(L.pending.size,0);
 L.worker.stdin.write=write;
 assert.equal((await read()).map(t=>t.surface).join(''),'学校');
 assert.equal(L.worker.answered,2);
 const waiting=Array.from({length:256},(_,i)=>L.tokenize('学校'+i));
 assert.ok(L.cache.size<=200);
 await Promise.all(waiting);
 assert.ok(L.cache.size<=200);
 assert.equal(L.pending.size,0);
});

test('分词工作进程退出或管道写入失败后不保留进程和请求',async t=>{
 const {L,root}=learning();t.after(()=>{L.stop();fs.rmSync(root,{recursive:true,force:true});});
 L.poolLimit=()=>0;
 for(let i=0;i<20;i++){
  L.worker=standIn(L,{primary:true,delay:1});
  await L.raw('台詞'+i);
  L.worker.stdin.end();
 }
 assert.equal(L.inFlight.size,0);
 L.worker.stdin.write=()=>{throw Error('pipe closed');};
 await assert.rejects(L.raw('次の台詞'),/pipe closed/);
 L.worker.stdin.write=(_,done)=>queueMicrotask(()=>done(Error('pipe broken')));
 await assert.rejects(L.raw('台詞の終わり'),/pipe broken/);
 assert.equal(L.inFlight.size,0);
 assert.equal(L.pending.size,0);
});

test('漫画与小说共用的整批注音入口仍能开启辅助分词',async t=>{
 const {L,root}=learning();t.after(()=>{L.stop();fs.rmSync(root,{recursive:true,force:true});});
 L.installed=()=>true;L.worker=standIn(L,{primary:true});L.poolLimit=()=>2;
 const helpers=[];L.spawnTokenizer=()=>{const child=standIn(L);helpers.push(child);return child;};
 const lines=Array.from({length:24},(_,i)=>'漫画の本文'+i);
 const result=await require('../services/novel/annotate.cjs').comic({learning:()=>L},lines);
 assert.equal(result.paragraphs.length,lines.length);
 assert.equal(helpers.length,2);
 assert.equal(L.worker.answered+helpers.reduce((n,h)=>n+h.answered,0),lines.length);
 assert.equal(L.inFlight.size,0);
});

test('短批量在辅助分词进程就绪前结束，空闲一分钟回收，下一句仍可分词',async t=>{
 const {L,root}=learning();t.after(()=>{L.stop();fs.rmSync(root,{recursive:true,force:true});});
 t.mock.timers.enable({apis:['setTimeout']});
 L.worker=standIn(L,{primary:true,delay:1});L.poolLimit=()=>2;
 const helpers=[];
 L.spawnTokenizer=()=>{
  const child=standIn(L);helpers.push(child);
  // The primary has already received the short batch. The OS reports exit after stdin closes.
  child.stdin.end=()=>{child.ended=true;setTimeout(()=>child.emit('exit',0),10);};
  return child;
 };
 const read=async texts=>{
  const pending=Promise.all(texts.map(text=>L.raw(text,{batch:true})));
  t.mock.timers.tick(5);
  assert.deepEqual((await pending).map(tokens=>tokens.map(token=>token.surface).join('')),texts);
 };
 await read(Array.from({length:8},(_,i)=>'短い段落'+i));
 assert.equal(helpers.length,2);
 assert.ok(helpers.every(child=>child.answered===0));
 t.mock.timers.tick(60000);
 assert.equal(helpers.filter(child=>!child.ended).length,0,'unused tokenizer processes still running');
 await read(['明日','学校']);
 assert.ok(helpers.every(child=>child.answered===0),'no work sent after closing stdin');
 t.mock.timers.tick(10);
 assert.equal(L.helpers.length,0);
});

test('helper tokenizers start only for a queue, answer the same tokens, and hand a dying helper\'s requests to the worker',async t=>{
 const {L,root}=learning();t.after(()=>{L.stop();fs.rmSync(root,{recursive:true,force:true});});
 L.worker=standIn(L,{primary:true,delay:20});L.starting=Promise.resolve();L.poolLimit=()=>2;const helpers=[];L.spawnTokenizer=()=>{const c=standIn(L,{delay:20});helpers.push(c);return c;};
 /* one line at a time, as the reader asks: no helper */
 for(let i=0;i<5;i++)assert.equal((await L.raw('一行'+i)).length,3);
 assert.equal(helpers.length,0,'no helper for one request at a time');
 /* a chapter: eight paragraphs in flight, as services/novel/annotate.cjs sends them */
 const texts=Array.from({length:40},(_,i)=>'段落'+i+'の本文');let replies=[],next=0;
 await Promise.all(Array.from({length:8},async()=>{while(next<texts.length){const at=next++;replies[at]=await L.raw(texts[at],{batch:true});}}));
 assert.equal(helpers.length,2,'two helpers, the limit');
 assert.deepEqual(replies.map(r=>r.map(x=>x.surface).join('')),texts,'every paragraph gets its own tokens');
 assert.ok(helpers.every(h=>h.answered>0),'both helpers answered: '+helpers.map(h=>h.answered));
 /* a helper ends with requests in flight: they are asked of the worker again */
 const before=L.worker.answered,pending=Promise.all(texts.slice(0,12).map(x=>L.raw(x,{batch:true})));
 await new Promise(r=>setImmediate(r));helpers[0].stdout.end();helpers[0].emit('exit',1);
 replies=await pending;assert.deepEqual(replies.map(r=>r.map(x=>x.surface).join('')),texts.slice(0,12));
 assert.ok(L.worker.answered>before,'the worker took the dead helper\'s requests');
});
