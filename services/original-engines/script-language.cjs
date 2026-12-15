// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {francAll,ranker}=require('../vendor/franc-min/index.cjs');
const {data}=require('../vendor/franc-min/data.cjs');
const {stat}=require('./file-key.cjs');
const japaneseKanji=new Set(require('./japanese-kanji.json').kanji);

const codes={eng:'en',fra:'fr',spa:'es',por:'pt',ita:'it',deu:'de',pol:'pl',nld:'nl',
 tur:'tr',vie:'vi',ind:'id',zlm:'id',rus:'ru',ukr:'uk',arb:'ar',hin:'hi'};
// Other alphabetic locales in Ren'Py's alias table may win, but cannot
// become inferred product languages. Named translations keep their own tag.
const only=[...Object.keys(codes),'ces','swe','ron','dan','fin','hun','nob'];
const MIN_LETTERS=20;
const MIN_ROWS=20, MIN_SHARE=0.05, DOMINANT_SHARE=0.90, SAMPLE_SIZE=2000;
const resource=/^[a-z0-9]+_[\w-]+$|\.(?:ogg|wav|mp3|m4a|png|jpe?g|webp|json)\b|^(?:[a-z]:|https?:|\.{0,2}|audio|img|data|movies|fonts|vo)[/\\]/i;
const kana=/[\p{Script=Hiragana}\p{Script=Katakana}]/u;
let latinRank;
function rankCandidates(text){
 if(!/^[\p{Script=Latin} ]+$/u.test(text))return francAll(text,{only});
 latinRank??=ranker('Latin',only);
 return latinRank(text);
}
function alphabetic(line,cache,restricted){
 const text=line.replace(/[^\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Devanagari}]+/gu,' ').trim();
 // Single spaces between words: at least half the characters are letters.
 if(text.length<2*MIN_LETTERS-1&&text.replaceAll(' ','').length<MIN_LETTERS)return '';
 if(cache?.has(text))return cache.get(text);
 // Indonesian and Malay count as one group for both the winner and margin.
 const ranked=(restricted||rankCandidates)(text),best=ranked[0];
 let code=codes[best[0]]||'';
 if(code){
  const next=ranked.find(([name])=>codes[name]!==code);
  const lead=text.length<40?0.22:0.15;
  // Reject contradictory Cyrillic spellings even when a short sample
  // happens to have more trigrams in common with the other language.
  if((next&&best[1]-next[1]<lead)||(code==='uk'&&/[ёыэъ]/i.test(text))||
     (code==='ru'&&/[іїєґ]/i.test(text)))code='';
 }
 if(!restricted||cache.size<SAMPLE_SIZE)cache?.set(text,code);
 return code;
}
function observe(text,found,cache,glyphsOnly=false){
 for(const row of text.normalize('NFKC').split(/\r?\n/)){
  const line=row.replace(/<[^<>]*>/g,' ').split(/\s+/).filter(w=>!resource.test(w)).join(' ').trim();
  const japanese=kana.test(line);
  if(japanese)found.add('ja');
  for(const part of line.split(/[\p{P}\s]+/u)){
   if(kana.test(part))continue;
   for(const ch of part)if(/\p{Unified_Ideograph}/u.test(ch)&&!japaneseKanji.has(ch)){
    found.add('zh');
    break;
   }
  }
  if(/\p{Script=Hangul}{2}/u.test(line))found.add('ko');
  if(/\p{Script=Thai}{4}/u.test(line))found.add('th');
  if(/\p{Script=Greek}{4}/u.test(line))found.add('el');
  if(/\p{Script=Georgian}{4}/u.test(line))found.add('ka');
  if(/\p{Script=Armenian}{4}/u.test(line))found.add('hy');
  if(!japanese&&!glyphsOnly){
   const code=alphabetic(line,cache);
   if(code)found.add(code);
  }
 }
}

// An inconclusive vote against the full field can be decisive between
// established source languages. Never reuse or change the voting cache.
function sourceClassifier(languages){
 const candidates=Object.keys(codes).filter(name=>languages.includes(codes[name]));
 const groups=[];
 for(const script of ['Latin','Cyrillic']){
  const names=candidates.filter(name=>Object.hasOwn(data[script],name));
  if(new Set(names.map(name=>codes[name])).size>1){
   groups.push([new RegExp('\\p{Script='+script+'}','u'),ranker(script,names)]);
  }
 }
 const cache=new Map(),found=new Set();
 return text=>{
  for(const [pattern,rank] of groups)if(pattern.test(text)){
   return alphabetic(text.normalize('NFKC'),cache,rank)||undefined;
  }
  found.clear();
  observe(text,found,cache,true);
  return found.size===1?found.values().next().value:found.size?'':undefined;
 };
}

// A mixed row contributes one vote per language but only one to the total.
function tally(){
 const counts=new Map();
 let total=0;
 function count(found){
  if(!found.size)return;
  total++;
  for(const lang of found)counts.set(lang,(counts.get(lang)||0)+1);
 }
 function result(){
  const languages=[],dominant=[];
  for(const [lang,n] of counts){
   if(n>=MIN_ROWS&&n/total>=MIN_SHARE)languages.push(lang);
   if(n/total>=DOMINANT_SHARE)dominant.push(lang);
  }
  const language=dominant.length===1?dominant[0]:'';
  if(language&&!languages.includes(language))languages.push(language);
  return {language,languages:languages.sort()};
 }
 return {count,result};
}

// Visit equal-width strata with a rotating offset so periodic choices or
// bilingual rows cannot coincide with a fixed stride. Refill unknown slots
// from the same strata, and bound expensive model comparisons per track.
function sample(lines,cache=new Map(),evidence){
 const rows=tally(),size=Math.min(lines.length,SAMPLE_SIZE);
 if(!size)return rows.result();
 const found=new Set();
 let known=0;
 const initial=cache.size;
 for(let pass=0;pass<Math.ceil(lines.length/size)&&known<size;pass++){
  for(let i=0;i<size&&known<size;i++){
   const start=Math.floor(i*lines.length/size),width=Math.floor((i+1)*lines.length/size)-start;
   if(pass>=width)continue;
   const offset=Math.floor(((i*((Math.sqrt(5)-1)/2))%1)*width);
   const text=lines[start+(offset+pass)%width];
   found.clear();
   observe(text,found,cache);
   if(evidence&&found.size)evidence.set(text,found.size===1?found.values().next().value:'');
   rows.count(found);
   if(found.size)known++;
   if(cache.size-initial>=SAMPLE_SIZE)return rows.result();
  }
 }
 return rows.result();
}

// Keep only small inventories. A new, removed or modified script invalidates
// the entry, and callers cannot mutate the next query's language list.
function inventoryCache(){
 const entries=new Map();
 return (key,files,read)=>{
  const stamp=JSON.stringify(files.map(file=>[file,stat(file)]));
  const hit=entries.get(key);
  if(hit?.stamp===stamp)return structuredClone(hit.value);
  const value=read();
  entries.set(key,{stamp,value:structuredClone(value)});
  if(entries.size>32)entries.delete(entries.keys().next().value);
  return value;
 };
}
module.exports={observe,tally,sample,inventoryCache,sourceClassifier};
