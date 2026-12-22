// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 the book profile: what a translator should know about one book read without a human translation (its characters,
   their Chinese names, gender and way of speaking; its proper nouns; its style), and the per-book prompt written from it. Books without a
   human translation go through the user's API, with the book's details recognized automatically and turned into an editable prompt,
   the same way untranslated games are translated.

   Stored as a game profile (core/game-memory.cjs, data/game-memory/<key>.json): the same shape, the same merge (the user's own
   fields always win and a rebuild never touches them), the same editor (web/detail-archive.js over game_memory_get / _edit), the
   same excerpt sent with each paragraph (core/providers.cjs). Unlike a game there is no script to read speakers from, so the
   automatic entries come from the user's own language model, which reads the book's information (title, author, summary, tags:
   the Bangumi / AniList / source page data already fetched) and sample paragraphs. Nothing here goes anywhere: the request is sent
   by services/novel/book-translate.cjs to the engine the user configured.

   What a game profile has no field for lives under sources.book: {auto:{style,genre}, user:{style?,prompt?}, by, at, stamp,
   tries[]}. The prompt is not stored unless the user wrote one: the automatic prompt is drawn from the profile each time, so an
   edit to a character shows in it at once; 「恢复自动生成」 drops the user's text. */
const memory=require('./game-memory.cjs');
const LIMITS={characters:24,terms:48,samples:60,sampleChars:220,total:7000,intro:800,tags:16,style:300,prompt:4000,maxTokens:3000};
const MARK={zh:'【由小说档案自动生成，可直接修改】',en:'[Written from the novel profile; edit freely]'};
/* sent before the per-book prompt with every paragraph, naming the book's language as the reader detected it (Japanese when not
   known): the general translation prompt speaks of Japanese game lines */
const LANGUAGES={ja:['日文','Japanese'],en:['英文','English'],zh:['中文','Chinese'],ko:['韩文','Korean'],fr:['法文','French'],de:['德文','German'],es:['西班牙文','Spanish'],ru:['俄文','Russian']};
const languageOf=(source,en)=>(LANGUAGES[source]||LANGUAGES.ja)[en?1:0];
function note(lang='zh',source='ja'){
 return lang==='en'?`This is the text of a ${languageOf(source,true)} novel (narration and dialogue), not game lines: translate it as prose, paragraph for paragraph, adding and dropping nothing.`
  :`这是一部${languageOf(source,false)}小说的正文（叙述和对白），不是游戏台词：按小说文体译成通顺的简体中文，一段对一段，不增删内容。`;
}

/* the profile key of a book: a shelf book's id (novel-<16 hex>), or a web work not on the shelf (webnovel-<source>-<work id>) */
function keyOf(book){
 const id=String(book?.id||'');if(/^novel-[a-f0-9]{16}$/.test(id))return id;
 const source=String(book?.source||''),work=String(book?.work||'').toLowerCase();
 if(/^[a-z]{2,20}$/.test(source)&&/^[a-z0-9]{1,40}$/.test(work))return 'webnovel-'+source+'-'+work;
 throw Error('BOOK_MEMORY_KEY');
}
const isBookKey=key=>/^novel-[a-f0-9]{16}$/.test(key)||/^webnovel-[a-z]{2,20}-[a-z0-9]{1,40}$/.test(key);

const str=(v,n)=>typeof v==='string'?v.replace(/\s+/g,' ').trim().slice(0,n):'';
/* the book's information as the reader or the shelf knows it, bounded */
function info(raw={}){
 const list=(v,n,m)=>(Array.isArray(v)?v:[]).map(x=>str(typeof x==='string'?x:x?.name,m)).filter(Boolean).slice(0,n);
 return {title:str(raw.title,200),author:str(raw.author,120),intro:str(raw.intro,LIMITS.intro),tags:[...new Set(list(raw.tags,LIMITS.tags,30))],characters:list(raw.characters,30,60)};
}
/* samples spread over what was given (the first chapters, then the one being read), at most LIMITS.total characters */
function samplesOf(paragraphs){
 const all=(Array.isArray(paragraphs)?paragraphs:[]).map(p=>str(p,LIMITS.sampleChars)).filter(p=>/[\p{L}]/u.test(p));
 const pick=all.length<=LIMITS.samples?all:Array.from({length:LIMITS.samples},(_,k)=>all[Math.floor(k*all.length/LIMITS.samples)]);
 const out=[];let size=0;for(const p of pick){if(size+p.length>LIMITS.total)break;out.push(p);size+=p.length;}
 return out;
}
/* what one request asks about, or null when there is nothing to go on */
function prepare(book,paragraphs){
 const about=info(book),samples=samplesOf(paragraphs);
 if(!samples.length)return null;
 return {book:Object.fromEntries(Object.entries(about).filter(([,v])=>Array.isArray(v)?v.length:v)),samples};
}

function messages(prep,{lang='zh',source='ja'}={}){
 const en=lang==='en';
 const system=en
  ?`You help a translator of a ${languageOf(source,true)} novel keep names, forms of address and terms consistent and match the book's style. From the book information and sample paragraphs given, answer only with JSON, no other text.`
  :`你在帮${languageOf(source,false)}小说的译者建立「小说档案」：统一人名、称呼和专有名词，把握全书文体。根据给出的书籍信息和正文样本，只输出 JSON，不要任何其他文字。`;
 const instruction=en
  ?`characters: the named characters of the samples and the book information, main ones first, at most ${LIMITS.characters}: name = as written in the original text, reading = kana (empty if unsure), aliases = other ways the text names them, zh = leave empty, gender = "f", "m" or "", firstPerson = how they refer to themselves, style = at most 20 English words on how they talk. terms: proper nouns (places, groups, items, skills, coined words), at most ${LIMITS.terms}: ja, reading, zh = leave empty, kind = "place", "org", "item", "term" or "name". style: at most 40 English words on the narration (person, tone, register) for the translator. genre: a few words. Use only what the text supports. Shape: {"characters":[{"name":"","reading":"","aliases":[],"zh":"","gender":"","firstPerson":[],"style":""}],"terms":[{"ja":"","reading":"","zh":"","kind":""}],"style":"","genre":""}`
  :`characters：样本和书籍信息里有名字的人物，主要人物在前，最多 ${LIMITS.characters} 个：name＝原文写法，reading＝假名读音（不确定就留空），aliases＝正文里对他的其他叫法，zh＝中文译名（汉字名一般保持原样，有通行译名用通行译名，假名名给出音译），gender＝"f"、"m"，看不出就写 ""，firstPerson＝自称，style＝不超过 30 个字，概括说话方式。terms：专有名词（地名、组织、物品、招式、自造词），最多 ${LIMITS.terms} 个：ja、reading、zh＝中文译法、kind＝"place"、"org"、"item"、"term" 或 "name"。style：不超过 80 个字，概括叙述文体（人称、口吻、语体、时代感），写给译者看。genre：几个字的类型。只写正文支持的内容。格式：{"characters":[{"name":"","reading":"","aliases":[],"zh":"","gender":"","firstPerson":[],"style":""}],"terms":[{"ja":"","reading":"","zh":"","kind":""}],"style":"","genre":""}`;
 return [{role:'system',content:system},{role:'user',content:JSON.stringify({instruction,book:prep.book,samples:prep.samples})}];
}

/* the answer, bounded: entries without a name dropped, the same name once */
function parse(text){
 const v=require('./game-memory-complete.cjs').replyJson(text,x=>Array.isArray(x.characters)||Array.isArray(x.terms)||typeof x.style==='string');
 if(!v)return null;
 const words=(x,n)=>(Array.isArray(x)?x:typeof x==='string'?[x]:[]).map(s=>str(s,60)).filter(Boolean).slice(0,n);
 const seen=new Set(),once=k=>!seen.has(k)&&seen.add(k);
 const characters=(Array.isArray(v.characters)?v.characters:[]).map(c=>({name:str(c?.name,60),reading:str(c?.reading,60),aliases:words(c?.aliases,12),zh:str(c?.zh,60),
  gender:['f','m'].includes(c?.gender)?c.gender:'',firstPerson:words(c?.firstPerson,4),style:str(c?.style,200)})).filter(c=>c.name&&once('c:'+c.name)).slice(0,LIMITS.characters);
 const terms=(Array.isArray(v.terms)?v.terms:[]).map(t=>({ja:str(t?.ja,60),reading:str(t?.reading,60),zh:str(t?.zh,60),kind:['name','place','item','term','org'].includes(t?.kind)?t.kind:'term'}))
  .filter(t=>t.ja&&!seen.has('c:'+t.ja)&&once('t:'+t.ja)).slice(0,LIMITS.terms);
 const style=str(v.style,LIMITS.style),genre=str(v.genre,40);
 return characters.length||terms.length||style?{characters,terms,style,genre}:null;
}

/* how often a form appears in the samples: the order of the prompt's cast and the excerpt's ranking (at least 1: the model named it) */
const count=(samples,forms)=>Math.max(1,samples.reduce((n,p)=>n+forms.filter(f=>f&&p.includes(f)).length,0));
/* the model's answer as a build of a game profile: automatic fields, ids by name, so a later answer keeps the user's edits */
function build(result,{samples=[],by=''}={}){
 return {characters:result.characters.map(c=>({id:'name:'+c.name,...c,lines:count(samples,[c.name,...c.aliases]),from:{book:'model'}})),
  terms:result.terms.map(t=>({id:'term:'+t.ja,...t,count:count(samples,[t.ja]),from:{book:'model'}}))};
}

/* into the stored profile (read again right before writing). A file that cannot be read is never written over. */
function commit(root,key,result,{book={},samples=[],by='',stamp='',now=Date.now()}={}){
 if(memory.state(root,key)==='unreadable')throw Error('GAME_MEMORY_UNREADABLE');
 const stored=memory.load(root,key),before=stored.sources?.book||{};
 const next=memory.merge(stored,{...build(result,{samples,by}),key,title:{ja:str(book.title,200),zh:stored.title?.zh||''},updatedAt:now,
  sources:{...stored.sources,book:{...before,auto:{style:result.style||'',genre:result.genre||''},by,at:now,stamp}}});
 return memory.save(root,key,next);
}
/* one attempt written down (the job does not pay again for an answer it could not use: two tries, then not before a day) */
function noteTry(root,key,{by,ok,why='',now=Date.now()}){
 if(memory.state(root,key)==='unreadable')return;
 const stored=memory.load(root,key),book=stored.sources?.book||{};
 const before=(Array.isArray(book.tries)?book.tries:[]).find(t=>t?.by===by);
 const tries=[...(Array.isArray(book.tries)?book.tries:[]).filter(t=>t?.by!==by),{by,ok:!!ok,tries:ok?0:(before?.tries||0)+1,at:now,...(why?{why:String(why).slice(0,80)}:{})}].slice(-8);
 stored.sources={...stored.sources,book:{...book,tries}};memory.save(root,key,stored);
}

/* the automatic prompt: the book, its style, then the cast and terms as the per-game prompt writes them (core/game-prompt.cjs) */
function autoPrompt(view,{title='',style='',genre='',lang='zh'}={}){
 const en=lang==='en',L=en?'en':'zh';
 const body=require('./game-prompt.cjs').draft(view,{lang:L}).split('\n').slice(1);
 const head=[MARK[L]];
 if(title)head.push((en?'Book: ':'书名：')+title);
 if(genre)head.push((en?'Genre: ':'类型：')+genre);
 if(style)head.push((en?'Style: ':'文体：')+style);
 return head.length>1||body.length?[...head,...body].join('\n'):'';
}
/* what the reader, the translator and the page see */
function bookView(root,key,{lang='zh'}={}){
 const state=memory.state(root,key),stored=state==='ok'?memory.load(root,key):memory.empty(key),view=memory.view(stored);
 const book=stored.sources?.book||{},user=book.user||{},auto=book.auto||{};
 const style=typeof user.style==='string'?user.style:auto.style||'';
 const promptAuto=autoPrompt(view,{title:stored.title?.ja||'',style,genre:auto.genre||'',lang});
 return {key,state,generated:!!book.at,by:book.by||'',at:book.at||0,genre:auto.genre||'',
  style,styleAuto:auto.style||'',styleEdited:typeof user.style==='string',
  prompt:typeof user.prompt==='string'?user.prompt:promptAuto,promptAuto,promptEdited:typeof user.prompt==='string',
  characters:view.characters.length,terms:view.terms.length,view};
}
/* the user's style or prompt: a string sets it, null goes back to the automatic one */
function edit(root,key,changes={}){
 if(!isBookKey(key))throw Error('BOOK_MEMORY_KEY');
 for(const [k,v] of Object.entries(changes||{})){
  if(!['style','prompt'].includes(k))throw Error('BOOK_MEMORY_FIELD');
  if(v!==null&&(typeof v!=='string'||v.length>(k==='style'?LIMITS.style:LIMITS.prompt)))throw Error('BOOK_MEMORY_VALUE');
 }
 if(memory.state(root,key)==='unreadable')throw Error('GAME_MEMORY_UNREADABLE');
 const stored=memory.load(root,key),book=stored.sources?.book||{},user={...book.user};
 for(const [k,v] of Object.entries(changes||{}))if(v===null)delete user[k];else user[k]=v;
 stored.sources={...stored.sources,book:{...book,user}};stored.updatedAt=Date.now();memory.save(root,key,stored);
}

/* about what one generation costs, counted as core/context-budget.cjs counts: the request, and an answer of about 30 tokens a
   character and 12 a term */
function estimate(prep){
 if(!prep)return {input:0,output:0};
 const tokens=require('./context-budget.cjs').tokens;
 return {input:messages(prep).reduce((n,m)=>n+tokens(m.content),0),output:LIMITS.characters*30+LIMITS.terms*12+120};
}

module.exports={keyOf,isBookKey,info,prepare,messages,parse,build,commit,noteTry,autoPrompt,bookView,edit,estimate,note,LIMITS,MARK};
