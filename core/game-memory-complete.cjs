// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 the game profile completed by the user's own language model (off by default: settings 用翻译模型完善游戏档案):
   what the script alone cannot say. For the main characters, how their name is written in Chinese, their gender when the script and
   VNDB do not say, and a short note on how they talk, from lines they speak; for the most frequent terms without a rendering, one.
   One request per game and script version, to the engine the user translates with (cloud or local), never to MeguLit's servers.
   What the model writes goes into each entry's `model` fields: a rebuild keeps them, the user's own fields win over them. */
const memory=require('./game-memory.cjs');
const LIMITS={characters:12,samples:16,sampleChars:80,terms:30,termSamples:2,maxTokens:3000};

const clip=(s,n=LIMITS.sampleChars)=>{s=String(s||'').replace(/\s+/g,' ').trim();return s.length>n?s.slice(0,n)+'…':s;};
/* samples spread over the whole script, not the first scenes only */
function spread(list,n){if(list.length<=n)return list;const out=[];for(let k=0;k<n;k++)out.push(list[Math.floor(k*list.length/n)]);return out;}

/* view: core/game-memory.cjs view(); index: the script index (services/original-text.cjs readIndex): lines and, when the reader
   gives them, the speaker of each. Returns what one request asks about, or null when there is nothing to ask. */
function prepare(view,index){
 const lines=Array.isArray(index?.lines)?index.lines.map(s=>typeof s==='string'?s:''):[];
 if(!view||!lines.length)return null;
 const build=require('./game-memory-build.cjs');
 const who=Array.isArray(index.who)&&index.who.length===lines.length&&index.who.some(Boolean)?index.who:build.inferSpeakers(lines);
 const label=build.speakerLabel;
 const byLabel=new Map();if(who)who.forEach((w,i)=>{const l=w?label(w):'';if(l){const a=byLabel.get(l)||[];a.push(i);byLabel.set(l,a);}});
 /* the characters that speak most, not yet completed by the user (their own fields win anyway) */
 const characters=(view.characters||[]).filter(c=>c.name&&(c.lines||0)>0).sort((a,b)=>(b.lines||0)-(a.lines||0)).slice(0,LIMITS.characters).map(c=>{
  /* lines that say something: a long line without a single kanji is mostly a cry or a moan and tells nothing about how they talk */
  const at=[c.name,...(c.aliases||[])].flatMap(n=>byLabel.get(n)||[]).filter(i=>lines[i].length<=20||/[一-鿿]/.test(lines[i])).sort((a,b)=>a-b);
  /* 2026-12-10 a character that already has a Chinese name (Bangumi's, or the user's) is not asked for one: named:true */
  return {id:c.id,name:c.name,...(c.zh?{named:true}:{}),...(c.reading&&c.reading!==c.name?{reading:c.reading}:{}),...(c.gender?{gender:c.gender}:{}),...(c.firstPerson?.length?{firstPerson:c.firstPerson}:{}),samples:spread(at,LIMITS.samples).map(i=>clip(lines[i]))};
 }).filter(c=>c.samples.length);
 const terms=(view.terms||[]).filter(t=>t.ja&&!t.zh&&t.kind!=='reading').sort((a,b)=>(b.count||0)-(a.count||0)).slice(0,LIMITS.terms).map(t=>{
  const at=[];for(let i=0;i<lines.length&&at.length<20;i++)if(lines[i].includes(t.ja))at.push(i);
  return {id:t.id,ja:t.ja,...(t.reading?{reading:t.reading}:{}),samples:spread(at,LIMITS.termSamples).map(i=>clip(lines[i],60))};
 }).filter(t=>t.samples.length);
 if(!characters.length&&!terms.length)return null;
 return {title:String(view.title?.ja||''),characters,terms};
}

function messages(prep,{lang='zh'}={}){
 const en=lang==='en';
 const system=en
  ?'You help a translator of a Japanese visual novel keep names and voices consistent. From the sample lines given, answer only with JSON, no other text.'
  :'你在帮日语视觉小说的译者统一人名和角色语气。根据给出的台词样本，只输出 JSON，不要任何其他文字。';
 const instruction=en
  ?'For each character not marked named: zh = how the name is usually written in Chinese (keep kanji names as they are unless a Chinese form is clearly better; give katakana and hiragana names a Chinese transliteration), for a character marked named leave zh out; gender = "f", "m" or "" if unclear, style = at most 25 English words on how they talk (politeness, tone, habits). For each term: zh = a Chinese rendering. Use only the ids given. Shape: {"characters":[{"id":"","zh":"","gender":"","style":""}],"terms":[{"id":"","zh":""}]}'
  :'对每个没有标 named 的角色：zh＝人名的中文写法（汉字名一般保持原样，除非有明显更好的中文写法；片假名、平假名名字给出中文音译）；标了 named 的角色不写 zh；gender＝"f"、"m"，看不出就写 ""，style＝不超过 30 个字，概括说话方式（敬语、语气、习惯）。对每个术语：zh＝中文译法。只用给出的 id。格式：{"characters":[{"id":"","zh":"","gender":"","style":""}],"terms":[{"id":"","zh":""}]}';
 return [{role:'system',content:system},{role:'user',content:JSON.stringify({instruction,game:prep.title,characters:prep.characters.map(({id,...c})=>({id,...c})),terms:prep.terms})}];
}

/* a model's JSON answer, possibly inside a code fence or with words around it. A reasoning model's thinking first (Qwen3:
   <think>…</think>, or never closed), then the JSON: in a fence, or the first balanced {…} that parses and that accept() takes
   (words around it may hold braces of their own). The book profile (core/book-memory.cjs) reads its answer with this too. */
function replyJson(text,accept=x=>Array.isArray(x.characters)||Array.isArray(x.terms)){
 let s=String(text||'').replace(/<think>[\s\S]*?(<\/think>|$)/gi,'').trim();const fence=/```(?:json)?\s*([\s\S]*?)```/i.exec(s);if(fence)s=fence[1];
 const starts=[];for(let i=0;i<s.length;i++)if(s[i]==='{')starts.push(i);
 for(const a of starts){let depth=0,inStr=false,esc=false,end=-1;
  for(let i=a;i<s.length;i++){const c=s[i];if(inStr){if(esc)esc=false;else if(c==='\\')esc=true;else if(c==='"')inStr=false;continue;}
   if(c==='"')inStr=true;else if(c==='{')depth++;else if(c==='}'&&--depth===0){end=i;break;}}
  if(end<0)continue;try{const x=JSON.parse(s.slice(a,end+1));if(x&&typeof x==='object'&&accept(x))return x;}catch{}}
 return null;
}
/* the reply: only the ids asked about, bounded */
function parse(text,prep){
 const v=replyJson(text);
 if(!v)return null;
 const ids={characters:new Set(prep.characters.map(c=>c.id)),terms:new Set(prep.terms.map(t=>t.id))},named=new Set(prep.characters.filter(c=>c.named).map(c=>c.id));
 const str=(x,n)=>typeof x==='string'?x.replace(/[\r\n]+/g,' ').trim().slice(0,n):'';
 const characters=(Array.isArray(v.characters)?v.characters:[]).filter(c=>ids.characters.has(c?.id)).map(c=>({id:c.id,zh:named.has(c.id)?'':str(c.zh,30),gender:['f','m'].includes(c.gender)?c.gender:'',style:str(c.style,120)}));
 const terms=(Array.isArray(v.terms)?v.terms:[]).filter(t=>ids.terms.has(t?.id)).map(t=>({id:t.id,zh:str(t.zh,40)})).filter(t=>t.zh);
 return characters.length||terms.length?{characters,terms}:null;
}

/* into the stored profile (read again right before writing): each entry's `model` fields; `by` names the engine and model */
function apply(root,key,result,{by='',stamp=null,now=Date.now()}={}){
 const stored=memory.load(root,key);
 for(const c of result.characters||[]){const e=stored.characters.find(x=>x.id===c.id);if(e)e.model={...(c.zh?{zh:c.zh}:e.model?.zh?{zh:e.model.zh}:{}),...(c.gender&&!e.gender?{gender:c.gender}:{}),...(c.style?{style:c.style}:{}),by,at:now};}
 for(const t of result.terms||[]){const e=stored.terms.find(x=>x.id===t.id);if(e)e.model={zh:t.zh,by,at:now};}
 stored.sources={...stored.sources,model:{by,at:now,...(stamp?{stamp}:{})}};stored.updatedAt=now;
 return memory.save(root,key,stored);
}

/* about what one completion costs, counted as core/context-budget.cjs counts: the request and an answer of about 40 tokens a
   character and 10 a term */
function estimate(prep){
 if(!prep)return {input:0,output:0};
 const tokens=require('./context-budget.cjs').tokens;
 return {input:messages(prep).reduce((n,m)=>n+tokens(m.content),0),output:prep.characters.length*40+prep.terms.length*10};
}

module.exports={prepare,messages,parse,replyJson,apply,estimate,LIMITS};
