// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {francAll}=require('../vendor/franc-min/index.cjs');

// Keep detection narrower than the set of tags a translation may declare.
const codes={eng:'en',fra:'fr',spa:'es',por:'pt',ita:'it',deu:'de',pol:'pl',nld:'nl',
 tur:'tr',vie:'vi',ind:'id',rus:'ru',ukr:'uk',arb:'ar',hin:'hi'};
const only=Object.keys(codes);
const MIN_LETTERS=20, MIN_LEAD=0.15;
const resource=/^[a-z0-9]+_[\w-]+$|\.(?:ogg|wav|mp3|m4a|png|jpe?g|webp|json)\b|^(?:[a-z]:|https?:|\.{0,2}|audio|img|data|movies|fonts|vo)[/\\]/i;
const kana=/[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const chinese=/[你您妳们們吗嗎这這哪没沒说說还谁吧呢谢请怎么麼为对门见过个时让问开从觉给爱]/u;
function observe(text,found){
 for(const row of text.normalize('NFKC').split(/\r?\n/)){
  const line=row.replace(/<[^<>]*>/g,' ').split(/\s+/).filter(w=>!resource.test(w)).join(' ').trim();
  const japanese=kana.test(line);
  if(japanese)found.add('ja');
  // Shared kanji are not Chinese evidence. Require an independent Chinese
  // clause next to kana; particles alone also occur in Japanese compounds.
  const zh=line.split(/[\p{P}\s]+/u).some(part=>!kana.test(part)&&/\p{Script=Han}{2}/u.test(part)&&
    (chinese.test(part)||!japanese&&/(?:\p{Script=Han}{2}[的了]|[我他她它][的]|那\p{Script=Han})/u.test(part)));
  if(zh)found.add('zh');
  // Short kanji-only announcements can use a Japanese pause between
  // compounds without any kana. Shared Han without such a cue stays unknown.
  else if(!japanese&&/\p{Script=Han}{2}、\p{Script=Han}{2}/u.test(line))found.add('ja');
  if(/\p{Script=Hangul}{2}/u.test(line))found.add('ko');
  if(/\p{Script=Thai}{4}/u.test(line))found.add('th');
  if(/\p{Script=Greek}{4}/u.test(line))found.add('el');
  if(/\p{Script=Georgian}{4}/u.test(line))found.add('ka');
  if(/\p{Script=Armenian}{4}/u.test(line))found.add('hy');

  const letters=line.match(/[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Devanagari}]+/gu);
  if(!letters||letters.join('').length<MIN_LETTERS)continue;
  const [best,next]=francAll(letters.join(' '),{only});
  if(codes[best[0]]&&(!next||best[1]-next[1]>=MIN_LEAD))found.add(codes[best[0]]);
 }
}

const MIN_ROWS=20, MIN_SHARE=0.05, DOMINANT_SHARE=0.90;
// Count each known row once, including those with several language clues.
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
  return {language:dominant.length===1?dominant[0]:'',languages:languages.sort()};
 }
 return {count,result};
}
module.exports={observe,tally};
