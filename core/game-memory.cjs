// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 the game profile: what a translator should know about one game (its characters, their names, how they speak and
   address each other; its terms; later a summary per chapter), kept on this computer in data/game-memory/<work key>.json and
   readable by any model or person. Built in the background from the game's own script (core/game-memory-build.cjs); never
   uploaded. The work key is the per-game prompt's key (services/reader.cjs setWorkPrompt): the game id, or exe-<sha256>.

   Every entry has automatic fields, rewritten by each build, and `user`: the fields the user changed, which always win and which
   a build never touches. An entry the user deleted stays as {user:{deleted:true}}, so a build does not bring it back. */
const fs=require('node:fs'),path=require('node:path');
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
function calls(v){const out={};if(v&&typeof v==='object'&&!Array.isArray(v))for(const [who,form] of Object.entries(v).slice(0,40))if(text(who,60)&&text(form,60))out[text(who,60)]=text(form,60);return out;}
function cleanCharacter(c){
 if(!c||typeof c!=='object'||!text(c.id,140))return null;
 return {id:text(c.id,140),name:text(c.name,60),reading:text(c.reading,60),aliases:list(c.aliases,12),zh:text(c.zh,60),gender:['f','m','x'].includes(c.gender)?c.gender:'',
  firstPerson:list(c.firstPerson,4),calls:calls(c.calls),tics:list(c.tics,6),style:text(c.style,400),lines:Number.isSafeInteger(c.lines)?c.lines:0,firstSeen:where(c.firstSeen),
  from:c.from&&typeof c.from==='object'?Object.fromEntries(Object.entries(c.from).slice(0,12).map(([k,v])=>[text(k,20),text(v,20)])):{},user:cleanUser('characters',c.user)};
}
function cleanTerm(t){
 if(!t||typeof t!=='object'||!text(t.id,140))return null;
 return {id:text(t.id,140),ja:text(t.ja,60),reading:text(t.reading,60),zh:text(t.zh,60),kind:['name','place','item','term','org','reading',''].includes(t.kind)?t.kind:'',count:Number.isSafeInteger(t.count)?t.count:0,
  firstSeen:where(t.firstSeen),from:t.from&&typeof t.from==='object'?Object.fromEntries(Object.entries(t.from).slice(0,8).map(([k,v])=>[text(k,20),text(v,20)])):{},user:cleanUser('terms',t.user)};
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
   const {formerIds,...rest}=e;seen.add(e.id);merged.push({...rest,user:old?.user||{}});}
  for(const e of stored[kind]||[])if(!seen.has(e.id)&&Object.keys(e.user||{}).length)merged.push(e);
  out[kind]=merged;
 }
 /* summaries: a build does not write them (they come from a model later); the stored ones stay */
 out.synopsis=stored.synopsis||[];
 return out;
}

/* What readers and translators see: the user's fields over the automatic ones, deleted entries gone. */
function view(memory){
 const apply=(kind,e)=>{const u=e.user||{};if(u.deleted)return null;const {user,...rest}=e;return {...rest,...u,edited:Object.keys(u).length>0};};
 return {...memory,characters:(memory.characters||[]).map(e=>apply('characters',e)).filter(Boolean),terms:(memory.terms||[]).map(e=>apply('terms',e)).filter(Boolean),
  synopsis:(memory.synopsis||[]).map(s=>s.user!=null?{...s,text:s.user,edited:true}:s)};
}
/* a user edit to one entry: fields set, a field given as null goes back to automatic, {deleted:true} hides it */
function edit(root,key,kind,id,changes){
 if(!['characters','terms'].includes(kind))throw Error('GAME_MEMORY_KIND');
 const memory=load(root,key),entries=memory[kind];let entry=entries.find(e=>e.id===id);
 if(!entry){if(!changes||changes.deleted)return view(memory);entry={id:text(id,140)||('user:'+Date.now()),user:{}};entries.push(kind==='characters'?cleanCharacter(entry):cleanTerm(entry));entry=entries.at(-1);}
 const next={...entry.user};for(const [k,v] of Object.entries(changes||{}))if(v===null)delete next[k];else next[k]=v;
 entry.user=cleanUser(kind,next);memory.updatedAt=Date.now();
 return view(save(root,key,memory));
}

/* 2026-11-29 what one translation request carries from the profile: the characters and terms that appear in the line being
   translated or in the previous lines sent with it, not the whole table. Those in the line itself come first, then the most
   recently mentioned; at most EXCERPT.characters and EXCERPT.terms, within `tokens` (core/context-budget.cjs counts them).
   memory: view() of a profile; text: the line; context: the previous lines' sources, oldest first.
   Returns null when nothing matches, so a request for a line without names stays exactly as before. */
const EXCERPT={characters:6,terms:12,calls:4,tokens:600,maxTokens:3000};
function excerpt(memory,text,context=[],tokens=EXCERPT.tokens){
 const budget=Math.max(0,Math.min(EXCERPT.maxTokens,Math.round(Number(tokens))||0));
 if(!memory||!budget||typeof text!=='string')return null;
 const lines=[...(Array.isArray(context)?context:[]).map(String),text];
 /* where a form appears: the latest line holding it (the line itself is the last), or -1 */
 const last=forms=>{for(let i=lines.length-1;i>=0;i--)for(const f of forms)if(f&&f.length>=(/[一-鿿]/.test(f)?1:2)&&lines[i].includes(f))return i;return -1;};
 /* a one-kanji name (凛) is only taken when it stands apart: no kanji on either side of it (凛然, 凛々しい are words) */
 const lone=(form,i)=>{if(form.length!==1)return true;const s=lines[i];for(let at=s.indexOf(form);at>=0;at=s.indexOf(form,at+1)){const a=s[at-1]||'',b=s[at+1]||'';if(!/[一-鿿々]/.test(a)&&!/[一-鿿々]/.test(b))return true;}return false;};
 const rank=(entries,forms)=>entries.map((e,order)=>{const f=forms(e).filter(Boolean);let at=last(f);if(at>=0&&!f.some(x=>lines[at].includes(x)&&lone(x,at)))at=-1;return {e,at,order};})
  .filter(x=>x.at>=0).sort((a,b)=>(b.at===lines.length-1)-(a.at===lines.length-1)||b.at-a.at||a.order-b.order).map(x=>x.e);
 const people=rank(memory.characters||[],c=>[c.name,...(c.aliases||[]),c.reading&&c.reading.length>=3?c.reading:''] ).slice(0,EXCERPT.characters);
 const names=new Set(people.map(c=>c.name));
 const characters=people.map(c=>{
  const out={name:c.name};if(c.reading&&c.reading!==c.name)out.reading=c.reading;if(c.zh)out.zh=c.zh;if(c.gender)out.gender=c.gender;
  if(c.firstPerson?.length)out.firstPerson=c.firstPerson.slice(0,2);
  /* how they address the others in this excerpt first, then anyone */
  const calls=Object.entries(c.calls||{}).sort(([a],[b])=>names.has(b)-names.has(a)).slice(0,EXCERPT.calls);if(calls.length)out.calls=Object.fromEntries(calls);
  if(c.tics?.length)out.tics=c.tics.slice(0,3);if(c.style)out.style=c.style;return out;});
 const terms=rank((memory.terms||[]).filter(t=>t.ja&&!names.has(t.ja)),t=>[t.ja]).slice(0,EXCERPT.terms).map(t=>({ja:t.ja,...(t.reading?{reading:t.reading}:{}),...(t.zh?{zh:t.zh}:{})}));
 const cost=require('./context-budget.cjs').tokens;
 const size=v=>cost(JSON.stringify(v));
 /* over the budget: terms go from the end, then characters, then a character's style and calls */
 const out={characters,terms};
 while(out.terms.length&&size(out)>budget)out.terms.pop();
 for(const c of out.characters){if(size(out)<=budget)break;delete c.style;}
 for(const c of out.characters){if(size(out)<=budget)break;delete c.calls;delete c.tics;}
 while(out.characters.length&&size(out)>budget)out.characters.pop();
 if(!out.characters.length)delete out.characters;if(!out.terms.length)delete out.terms;
 return out.characters||out.terms?out:null;
}

module.exports={SCHEMA,LIMITS,CHARACTER_FIELDS,TERM_FIELDS,EXCERPT,folder,file,empty,clean,load,save,merge,view,edit,excerpt};
