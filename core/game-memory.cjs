// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 the game profile: what a translator should know about one game (its characters, their names, how they speak and
   address each other; its terms; later a summary per chapter), kept on this computer in data/game-memory/<work key>.json and
   readable by any model or person. Built in the background from the game's own script (core/game-memory-build.cjs); never
   uploaded. The work key is the per-game prompt's key (services/reader.cjs setWorkPrompt): the game id, or exe-<sha256>.

   Every entry has automatic fields, rewritten by each build, and `user`: the fields the user changed, which always win and which
   a build never touches. An entry the user deleted stays as {user:{deleted:true}}, so a build does not bring it back. */
const fs=require('node:fs'),path=require('node:path');
const {kana}=require('./furigana.js');
const SCHEMA=1,KEY=/^[A-Za-z0-9_.-]{1,120}$/;
const LIMITS={characters:300,terms:600,synopsis:400};
const CHARACTER_FIELDS=['name','reading','aliases','zh','gender','firstPerson','calls','tics','style','lines','firstSeen','from'];
const TERM_FIELDS=['ja','reading','zh','kind','count','firstSeen','from'];
const USER_FIELDS={characters:['name','reading','aliases','zh','gender','firstPerson','calls','tics','style','note'],terms:['ja','reading','zh','kind','note']};

function folder(root){return path.join(root,'data','game-memory');}
function file(root,key){if(!KEY.test(String(key||'')))throw Error('GAME_MEMORY_KEY');return path.join(folder(root),key+'.json');}
function empty(key){return {schema:SCHEMA,key,title:{},vndb:'',engine:'',updatedAt:0,sources:{},progress:{},characters:[],terms:[],synopsis:[]};}

const text=(v,max=200)=>typeof v==='string'?v.slice(0,max):'';
const list=(v,max,item=x=>text(x,60))=>Array.isArray(v)?v.slice(0,max).map(item).filter(x=>x!==''&&x!==null&&x!==undefined):[];
const where=v=>v&&Number.isSafeInteger(v.line)?{scene:Number.isSafeInteger(v.scene)?v.scene:0,line:v.line}:null;
function cleanUser(kind,u){
 if(!u||typeof u!=='object')return {};
 /* a deleted entry keeps the user's other changes, so undoing the delete brings them back */
 const out=u.deleted===true?{deleted:true}:{};
 for(const k of USER_FIELDS[kind])if(Object.hasOwn(u,k)){
  if(['aliases','firstPerson','tics'].includes(k))out[k]=list(u[k],12);
  else if(k==='calls')out[k]=calls(u[k]);
  else if(k==='gender')out[k]=['f','m','x',''].includes(u[k])?u[k]:'';
  else out[k]=text(u[k],k==='note'||k==='style'?400:120);
 }
 return out;
}
/* 2026-11-29 what the user's language model filled in (core/game-memory-complete.cjs): kept through rebuilds, under the user's own */
function cleanModel(m,fields){
 if(!m||typeof m!=='object')return {};
 const out={};for(const k of fields)if(typeof m[k]==='string'&&m[k].trim())out[k]=k==='gender'?(['f','m'].includes(m[k])?m[k]:''):text(m[k].trim(),k==='style'?200:60);
 for(const k of Object.keys(out))if(!out[k])delete out[k];
 return Object.keys(out).length?{model:{...out,by:text(m.by,80),at:Number(m.at)||0}}:{};
}
function calls(v){const out={};if(v&&typeof v==='object'&&!Array.isArray(v))for(const [who,form] of Object.entries(v).slice(0,40))if(text(who,60)&&text(form,60))out[text(who,60)]=text(form,60);return out;}
function cleanCharacter(c){
 if(!c||typeof c!=='object'||!text(c.id,140))return null;
 return {id:text(c.id,140),name:text(c.name,60),reading:text(c.reading,60),aliases:list(c.aliases,12),zh:text(c.zh,60),gender:['f','m','x'].includes(c.gender)?c.gender:'',
  firstPerson:list(c.firstPerson,4),calls:calls(c.calls),tics:list(c.tics,6),style:text(c.style,400),lines:Number.isSafeInteger(c.lines)?c.lines:0,firstSeen:where(c.firstSeen),
  from:c.from&&typeof c.from==='object'?Object.fromEntries(Object.entries(c.from).slice(0,12).map(([k,v])=>[text(k,20),text(v,20)])):{},user:cleanUser('characters',c.user),...cleanModel(c.model,['zh','gender','style'])};
}
function cleanTerm(t){
 if(!t||typeof t!=='object'||!text(t.id,140))return null;
 return {id:text(t.id,140),ja:text(t.ja,60),reading:text(t.reading,60),zh:text(t.zh,60),kind:['name','place','item','term','org','reading',''].includes(t.kind)?t.kind:'',count:Number.isSafeInteger(t.count)?t.count:0,
  firstSeen:where(t.firstSeen),from:t.from&&typeof t.from==='object'?Object.fromEntries(Object.entries(t.from).slice(0,8).map(([k,v])=>[text(k,20),text(v,20)])):{},user:cleanUser('terms',t.user),...cleanModel(t.model,['zh'])};
}
function cleanSynopsis(s){if(!s||typeof s!=='object')return null;return {scene:Number.isSafeInteger(s.scene)?s.scene:0,title:text(s.title,80),text:text(s.text,1200),upTo:Number.isSafeInteger(s.upTo)?s.upTo:0,at:Number(s.at)||0,from:text(s.from,20),user:typeof s.user==='string'?s.user.slice(0,1200):null};}
/* over the limit, entries the user touched are kept first, then the automatic ones in order */
function bounded(v,max,item){
 const all=(Array.isArray(v)?v:[]).map(item).filter(Boolean);if(all.length<=max)return all;
 const touched=all.filter(e=>Object.keys(e.user||{}).length),keep=new Set([...touched.slice(0,max),...all.filter(e=>!Object.keys(e.user||{}).length)].slice(0,max));
 return all.filter(e=>keep.has(e));
}
/* the stored shape, bounded; anything else in the file is dropped */
function clean(value,key){
 const v=value&&typeof value==='object'&&!Array.isArray(value)?value:{},out=empty(key);
 out.title={ja:text(v.title?.ja,200),zh:text(v.title?.zh,200)};out.vndb=/^v\d{1,9}$/.test(v.vndb)?v.vndb:'';out.engine=text(v.engine,40);out.updatedAt=Number(v.updatedAt)||0;
 out.sources=v.sources&&typeof v.sources==='object'?JSON.parse(JSON.stringify(v.sources)):{};out.progress=v.progress&&typeof v.progress==='object'?{scene:Number(v.progress.scene)||0,line:Number(v.progress.line)||0}:{};
 out.characters=bounded(v.characters,LIMITS.characters,cleanCharacter);out.terms=bounded(v.terms,LIMITS.terms,cleanTerm);out.synopsis=list(v.synopsis,LIMITS.synopsis,cleanSynopsis);
 return out;
}

/* 2026-11-29 'missing' (never built), 'ok', or 'unreadable': a file is there but neither it nor its .bak can be read as this schema
   (damaged, or written by a newer MeguLit). An unreadable profile is never written over (edit, services/game-memory-job.cjs). */
function state(root,key){
 const f=file(root,key);let any=false;
 for(const name of [f,f+'.bak']){if(!fs.existsSync(name))continue;any=true;try{const v=JSON.parse(fs.readFileSync(name,'utf8').replace(/^﻿/,''));if(v?.schema===SCHEMA)return 'ok';}catch{}}
 return any?'unreadable':'missing';
}
function load(root,key){
 const f=file(root,key);
 for(const name of [f,f+'.bak'])try{const v=JSON.parse(fs.readFileSync(name,'utf8').replace(/^﻿/,''));if(v?.schema===SCHEMA)return clean(v,key);}catch{}
 return empty(key);
}
/* written to a temporary file, the previous one kept as .bak, then renamed: a crash mid-write leaves one good copy */
function save(root,key,memory){
 const f=file(root,key),value=clean(memory,key);fs.mkdirSync(path.dirname(f),{recursive:true});
 /* worker threads share the pid: the thread and a random part keep two writers apart */
 const tmp=f+'.'+process.pid+'.'+require('node:worker_threads').threadId+'.'+Math.random().toString(36).slice(2,8)+'.tmp';fs.writeFileSync(tmp,JSON.stringify(value,null,1));
 try{if(fs.existsSync(f))fs.copyFileSync(f,f+'.bak');}catch{}
 fs.renameSync(tmp,f);return value;
}

/* A new build (auto) into what is stored (stored): automatic fields come from the build, `user` stays; an entry only the user made
   (no automatic counterpart) stays; an automatic entry the build no longer finds is dropped unless the user changed it. */
function merge(stored,auto){
 const out={...stored,...auto,key:stored.key||auto.key,schema:SCHEMA};
 for(const kind of ['characters','terms']){
  const before=new Map((stored[kind]||[]).map(e=>[e.id,e])),seen=new Set(),merged=[];
  for(const e of auto[kind]||[]){
   /* an entry renamed by the build (name:寧々 became vndb:c1 once VNDB was cached) takes the user's edits of its former id */
   let old=before.get(e.id);if(!Object.keys(old?.user||{}).length)for(const id of e.formerIds||[]){const o=before.get(id);if(Object.keys(o?.user||{}).length&&!seen.has(id)){old=o;seen.add(id);break;}}
   const {formerIds,...rest}=e;seen.add(e.id);merged.push({...rest,user:old?.user||{},...(old?.model?{model:old.model}:{})});}
  for(const e of stored[kind]||[])if(!seen.has(e.id)&&Object.keys(e.user||{}).length)merged.push(e);
  out[kind]=merged;
 }
 /* summaries: a build does not write them (they come from a model later); the stored ones stay */
 out.synopsis=stored.synopsis||[];
 return out;
}

/* What readers and translators see: the user's fields over the automatic ones, deleted entries gone. */
function view(memory){
 /* automatic fields, then what the user's model filled in, then the user's own */
 const apply=(kind,e)=>{const u=e.user||{};if(u.deleted)return null;const {user,model,...rest}=e;const {by,at,...filled}=model||{};
  /* the model's gender only where the script and VNDB give none (a VNDB cache that arrives later wins) */
  if(rest.gender)delete filled.gender;
  return {...rest,...filled,...u,edited:Object.keys(u).length>0,...(model?{completed:by||true}:{})};};
 return {...memory,characters:(memory.characters||[]).map(e=>apply('characters',e)).filter(Boolean),terms:(memory.terms||[]).map(e=>apply('terms',e)).filter(Boolean),
  synopsis:(memory.synopsis||[]).map(s=>s.user!=null?{...s,text:s.user,edited:true}:s)};
}
/* a user edit to one entry: fields set, a field given as null goes back to automatic, {deleted:true} hides it */
function edit(root,key,kind,id,changes){
 if(!['characters','terms'].includes(kind))throw Error('GAME_MEMORY_KIND');
 if(state(root,key)==='unreadable')throw Error('GAME_MEMORY_UNREADABLE');
 const memory=load(root,key),entries=memory[kind];let entry=entries.find(e=>e.id===id);
 if(!entry){if(!changes||changes.deleted)return view(memory);entry={id:text(id,140)||('user:'+Date.now()),user:{}};entries.push(kind==='characters'?cleanCharacter(entry):cleanTerm(entry));entry=entries.at(-1);}
 const next={...entry.user};for(const [k,v] of Object.entries(changes||{}))if(v===null)delete next[k];else next[k]=v;
 entry.user=cleanUser(kind,next);memory.updatedAt=Date.now();
 return view(save(root,key,memory));
}

const EXCERPT={characters:6,terms:12,calls:4,tokens:600,maxTokens:3000};
/* A short form (kana only, or one kanji) is also an ordinary word: せつな of せつない, アイ of アイス, 凛 of 凛とした, ひかり of
   ひかりが差す. It counts only where it stands as a name: not inside a run of kana (or of kanji, for a kanji), and followed by
   an honorific, punctuation, a bracket or the end of the line; one of three kana or more may also take a particle (not と or に,
   as in 凛と or まことに of ordinary prose). Longer kanji names and mixed forms count wherever they appear. */
const KANA=/[ぁ-ゟ゠-ヿㇰ-ㇿｦ-ﾟ]/,KANJI=/[㐀-鿿豈-﫿々〆]/;
const HONORIFIC=/^(?:さん|くん|君|ちゃん|様|さま|先輩|せんぱい|先生|せんせい|殿|たん|氏|姉|兄|ねえ|にい)/,STOP=/^(?:$|[、。，．！？!?…‥・\s」』）)】〉》"'”’～〜ー―-])/,PARTICLE=/^(?:は|が|の|を|へ|も|や|って|から|より|まで|だ|さ|ね|よ)/;
function shortForm(form){return [...form].every(c=>KANA.test(c))&&form.length<=4||(form.length===1&&KANJI.test(form));}
function standsAlone(line,form,at){
 const before=line[at-1]||'',after=line.slice(at+form.length),kanji=KANJI.test(form);
 if(kanji?KANJI.test(before):KANA.test(before))return false;
 if(HONORIFIC.test(after)||STOP.test(after))return true;
 return !kanji&&form.length>=3&&PARTICLE.test(after);
}
function appears(line,form){
 if(!form||!line.includes(form))return false;
 if(!shortForm(form))return true;
 for(let at=line.indexOf(form);at>=0;at=line.indexOf(form,at+1))if(standsAlone(line,form,at))return true;
 return false;
}

function mentionsName(line,form){
 if(!line.includes(form))return false;
 if(!/^[ァ-ヺー]+$/.test(form))return appears(line,form);
 // In 「今日はアカネに会った」 the change of script delimits the name on both sides.
 for(let i=line.indexOf(form);i>=0;i=line.indexOf(form,i+1)){
  if(!/[ァ-ヺー]/.test(line[i-1]||'')&&!/[ァ-ヺー]/.test(line[i+form.length]||''))return true;
 }
 return false;
}

/* Keep the spelling the game actually uses so the same excerpt can also be sent as a src->zh glossary.
   An explicitly listed spelling takes precedence over another character's inferred reading. */
function characterHits(characters,lines,speaker){
 const forms=new Map(),all=[...lines,speaker].join('\n');
 function add(person,form,priority){
  if(!form||!all.includes(form))return;
  const prior=forms.get(form);
  if(!prior||priority>prior.priority)forms.set(form,{person,priority});
  else if(priority===prior.priority&&prior.person!==person)prior.person=null;
 }
 for(const person of characters){
  const written=[person.name,...(person.aliases||[])];
  for(const name of written)add(person,name,2);
  for(const name of [...written,person.reading].filter(Boolean)){
   const hira=kana(name.replace(/\s/g,''));
   const priority=written.includes(name)?1:0;
   add(person,hira,priority);
   add(person,hira.replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+96)),priority);
  }
 }
 const hits=new Map();
 for(const [form,{person}] of forms){
  if(!person)continue;
  const at=speaker===form?lines.length:lines.findLastIndex(line=>mentionsName(line,form));
  if(at<0)continue;
  const hit=hits.get(person)||{person,at,aliases:[]};
  hit.at=Math.max(hit.at,at);if(form!==person.name)hit.aliases.push(form);hits.set(person,hit);
 }
 return characters.filter(c=>hits.has(c)).map(c=>hits.get(c)).sort((a,b)=>b.at-a.at).slice(0,EXCERPT.characters);
}
/* 2026-11-29 what one translation request carries from the profile: the characters and terms that appear in the line being
   translated or in the previous lines sent with it, not the whole table. Those in the line itself come first, then the most
   recently mentioned; at most EXCERPT.characters and EXCERPT.terms, within `tokens` (counted as core/context-budget.cjs counts).
   memory: view() of a profile; text: the line; context: the previous lines' sources, oldest first; lang 'en' leaves out the
   Chinese renderings. Returns null when nothing matches, so a request for a line without names stays exactly as before. */
function excerpt(memory,text,context=[],tokens=EXCERPT.tokens,{lang='zh',speaker=''}={}){
 const budget=Math.max(0,Math.min(EXCERPT.maxTokens,Math.round(Number(tokens))||0));
 if(!memory||!budget||typeof text!=='string')return null;
 const lines=[...(Array.isArray(context)?context:[]).map(String),text],all=lines.join('\n');
 /* the latest line where one of the forms appears as a name (the line itself is the last), or -1; a form not anywhere in the
    joined text is dropped before the line-by-line look */
 const latest=forms=>{const present=forms.filter(f=>f&&f.length&&all.includes(f));if(!present.length)return -1;
  for(let i=lines.length-1;i>=0;i--)if(present.some(f=>appears(lines[i],f)))return i;return -1;};
 const rank=(entries,forms)=>entries.map((e,order)=>({e,at:latest(forms(e)),order})).filter(x=>x.at>=0).sort((a,b)=>b.at-a.at||a.order-b.order).map(x=>x.e);
 const people=characterHits(memory.characters||[],lines,typeof speaker==='string'?speaker.trim():'');
 const names=new Set(people.map(({person})=>person.name));
 const zh=lang!=='en';
 const glossary=memory.terms||[];
 const characters=people.map(({person:c,aliases})=>{
  const out={name:c.name};if(c.reading&&c.reading!==c.name)out.reading=c.reading;if(c.gender)out.gender=c.gender;
  const rendering=zh&&(c.zh||glossary.find(t=>t.ja===c.name&&t.zh)?.zh);
  if(rendering)out.zh=rendering;
  if(aliases.length)out.aliases=aliases;
  if(c.firstPerson?.length)out.firstPerson=c.firstPerson.slice(0,2);
  /* how they address the others in this excerpt first, then anyone */
  const calls=Object.entries(c.calls||{}).sort(([a],[b])=>names.has(b)-names.has(a)).slice(0,EXCERPT.calls);if(calls.length)out.calls=Object.fromEntries(calls);
  if(c.tics?.length)out.tics=c.tics.slice(0,3);if(c.style)out.style=c.style;return out;});
 const terms=rank(glossary.filter(t=>t.ja&&!names.has(t.ja)),t=>[t.ja]).slice(0,EXCERPT.terms).map(t=>({ja:t.ja,...(t.reading?{reading:t.reading}:{}),...(zh&&t.zh?{zh:t.zh}:{})}));
 const size=v=>require('./context-budget.cjs').tokens(JSON.stringify(v));
 /* over the budget, the least relevant goes first (the end of each list): styles, then calls and tics, then terms, then
    characters; the character of the line itself keeps its notes longest */
 const out={characters,terms};
 for(let i=out.characters.length-1;i>=0&&size(out)>budget;i--)delete out.characters[i].style;
 for(let i=out.characters.length-1;i>=0&&size(out)>budget;i--){delete out.characters[i].calls;delete out.characters[i].tics;}
 while(out.terms.length&&size(out)>budget)out.terms.pop();
 while(out.characters.length&&size(out)>budget)out.characters.pop();
 if(!out.characters.length)delete out.characters;if(!out.terms.length)delete out.terms;
 return out.characters||out.terms?out:null;
}

/* 2026-12-08 what one translation request carries from the profile (core/providers.cjs): the line that explains the fields,
   then the excerpt within what is left of memoryTokens. tokens: what the two add to the request, counted as core/context-budget.cjs
   counts the profile budget; chars: their characters as sent, for the settings estimate (core/usage-meter.cjs). Everything that
   asks what the profile costs goes through this one function. */
const ABOUT={en:'Characters and terms of this game: keep names consistent; aliases name the same character. firstPerson is their self-reference, calls how they address others, and style and tics how they speak.',
 zh:'本作品的人物和术语：名称和 aliases（别名）有 zh 时统一按 zh 译；firstPerson 是自称，calls 是对别人的称呼，style 和 tics 是说话方式。'};
function forRequest(memory,text,context,memoryTokens,{lang='zh',speaker=''}={}){
 const budget=require('./context-budget.cjs'),about=ABOUT[lang==='en'?'en':'zh'];
 const notes=excerpt(memory,text,context,(Number(memoryTokens)||0)-budget.tokens(about)-8,{lang,speaker});
 const sent=notes?JSON.stringify({about,...notes}):'';
 return {about,notes,tokens:notes?budget.tokens(sent):0,chars:notes?budget.chars(sent):0};
}

/* 2026-12-08 (owner: 「设计很好但是不知道设置多少是什么效果」): a made-up profile of four characters and six terms, and a line with
   three previous lines, for the settings page to show what a token budget sends (tokens: what the budget counts; chars: the characters sent, the
   measure of the cost estimate). steps: each budget from which what is sent
   changes, from 0 to EXCERPT.maxTokens; the page shows the last step at or below the slider. What is sent only grows with the
   budget (excerpt drops in a fixed order until it fits), so each change is found by halving instead of trying every budget. */
const SAMPLE={
 context:['綾乃さん、星見祭には来るんですか？','ええ、天文部の皆さんとご一緒するわ。','旧校舎の屋上なら流星群もよく見えるっすよ！'],
 line:'ひより、真琴先輩の望遠鏡はもう直ったの？',
 memory:{characters:[
  {name:'ひより',zh:'日和',gender:'f',firstPerson:['あたし'],calls:{'真琴':'真琴先輩','綾乃':'綾乃さん'},tics:['〜っす'],style:'元气，句尾常带「っす」'},
  {name:'真琴',reading:'まこと',zh:'真琴',gender:'m',firstPerson:['僕'],calls:{'ひより':'ひより','綾乃':'綾乃さん'},style:'冷静，话少'},
  {name:'綾乃',reading:'あやの',zh:'绫乃',gender:'f',firstPerson:['わたくし'],calls:{'真琴':'真琴さん'},style:'大小姐口吻，礼貌'},
  {name:'千尋',reading:'ちひろ',zh:'千寻',gender:'f',firstPerson:['私'],style:'温和'}],
 terms:[{ja:'星見祭',reading:'ほしみさい',zh:'观星祭'},{ja:'天文部',reading:'てんもんぶ',zh:'天文社'},{ja:'旧校舎',reading:'きゅうこうしゃ',zh:'旧校舍'},
  {ja:'流星群',reading:'りゅうせいぐん',zh:'流星雨'},{ja:'望遠鏡',reading:'ぼうえんきょう',zh:'望远镜'},{ja:'生徒会',reading:'せいとかい',zh:'学生会'}]}};
const previews={};
function preview(lang='zh'){
 const key=lang==='en'?'en':'zh';if(previews[key])return previews[key];
 const at=budget=>({from:budget,...forRequest(SAMPLE.memory,SAMPLE.line,SAMPLE.context,budget,{lang:key})}),same=(a,b)=>JSON.stringify(a.notes)===JSON.stringify(b.notes);
 const steps=[at(0)],top=at(EXCERPT.maxTokens);
 while(!same(steps.at(-1),top)){let low=steps.at(-1).from,high=EXCERPT.maxTokens;
  while(high-low>1){const mid=(low+high)>>1;if(same(at(mid),steps.at(-1)))low=mid;else high=mid;}steps.push(at(high));}
 const clean=steps.map(({from,notes,tokens,chars})=>({from,notes,tokens,chars}));
 return previews[key]={...SAMPLE,steps:clean};
}

module.exports={state,SCHEMA,LIMITS,CHARACTER_FIELDS,TERM_FIELDS,EXCERPT,folder,file,empty,clean,load,save,merge,view,edit,excerpt,appears,forRequest,preview};
