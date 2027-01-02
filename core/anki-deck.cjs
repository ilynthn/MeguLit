// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Which deck a new card goes into, and which tags it gets. Everything that makes a card asks here (services/card-queue.cjs save), nothing
   else names a deck.
   - A language has a deck of its own: Japanese the one chosen in the settings, the others 「MeguLit · English」 and so on. No setting mixes them.
   - Below it, by where the word was met (ankiDeckSplit): source, source and work, or none.
   - A name once used stays: the names of the sources (in the interface language of that day) and of each work are kept in
     data/anki-decks.json, so renaming a work or switching the interface language opens no second deck.
   Cards already in Anki are never moved or renamed; only a new note reads this. */
const fs=require('node:fs'),path=require('node:path');
const {base,language}=require('./study-languages.cjs');
const {cleanV4}=require('./v4-config.cjs');
const {read}=require('./json-file.cjs');

/* the library's own names for its sections (web/library-filters.js); users keep them in their Anki, so they are not changed later */
const KINDS={game:['游戏','Games','ゲーム'],novel:['小说','Novels','小説'],manga:['漫画','Comics','漫画'],video:['影视','Shows & films','アニメ・ドラマ'],
 news:['新闻','News','ニュース'],other:['其他','Other','その他']};
const LANGUAGES={en:'English',ko:'한국어',zh:'中文'};
/* the deck news cards had before 2026-12-31; whoever has it keeps it */
const NEWS_DECK='megulit_news';
const WORK_LENGTH=60;

const codeOf=tag=>base(language(tag))||'ja';
const languageName=code=>LANGUAGES[code]||code.toUpperCase();
/* the parent deck of a language that is not Japanese */
const studyDeck=code=>'MeguLit · '+languageName(code);
const plain=text=>text.trim().normalize('NFKC').toLowerCase();
/* a deck of another language's tree, which Japanese cards stay out of */
function isStudyDeck(deck){
 const top=plain(String(deck||'').split('::')[0]),prefix='megulit ·';
 if(!top.startsWith(prefix))return false;
 const name=top.slice(prefix.length).trim();
 return Object.values(LANGUAGES).some(one=>plain(one)===name)||/^[a-z]{2,3}$/.test(name);
}
function parentOf(config,code='ja'){
 if(code!=='ja')return studyDeck(code);
 const {ankiDeck}=cleanV4(config);
 return isStudyDeck(ankiDeck)?'MeguLit':ankiDeck;
}
/* MeguLit's own top decks among the ones Anki has → their language */
function deckLanguages(config,decks){
 const own=parentOf(config),out={};
 for(const deck of decks){
  if(deck===own||deck===NEWS_DECK)out[deck]='ja';
  else if(!deck.includes('::')&&isStudyDeck(deck)){const name=plain(deck).slice('megulit ·'.length).trim();out[deck]=Object.keys(LANGUAGES).find(code=>plain(LANGUAGES[code])===name)||name;}
 }
 return out;
}
/* A title as one level of a deck name: Anki reads :: as a level, drops quotes, and searches read \ and * as signs. */
function workName(title){
 const name=String(title??'').normalize('NFC').replace(/[\x00-\x1f\x7f]+/g,' ').replace(/:{2,}/g,'：').replace(/"/g,'＂').replace(/\\/g,'＼').replace(/\*/g,'＊')
  .replace(/\s+/g,' ').replace(/^[\s:]+|[\s:]+$/g,'');
 const chars=[...name];
 return chars.length>WORK_LENGTH?chars.slice(0,WORK_LENGTH-1).join('').trimEnd()+'…':name;
}
const tagText=text=>text.replace(/\s+/gu,'_');

/* the names in use, one file per MeguLit folder */
function names(root){
 const file=root&&path.join(root,'data','anki-decks.json'),saved=file?read(file,{}):{},all={version:1,sources:{...saved?.sources},works:{...saved?.works}};
 let changed=false;
 return {
  pick(group,key,name){
   const old=Object.hasOwn(all[group],key)&&all[group][key];if(typeof old==='string'&&old)return old;
   if(name){all[group][key]=name;changed=true;}
   return name;
  },
  all,
  save(){
   if(!file||!changed)return;
   /* without the file the card still goes to the same deck, only a later rename would not be known */
   try{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(all,null,1));fs.renameSync(file+'.tmp',file);}catch{}
  }
 };
}
/* source: {kind,workId,title} — kind one of KINDS (video also carries season, episode and time, which do not decide the deck).
   remember false: only asked where a card would go (services/anki-tidy.cjs), no name is written down.
   → {deck,parent,tags,keep}: keep is a deck to use instead when Anki has it. */
function place({root='',config={},language:tag='',source={},locale='zh',remember=true}={}){
 const code=codeOf(tag),kind=Object.hasOwn(KINDS,source?.kind||'')?source.kind:'other',split=cleanV4(config).ankiDeckSplit,parent=parentOf(config,code),known=names(root);
 const levels=parent.split('::'),workId=String(source?.workId||''),title=workName(source?.title);
 const work=kind==='news'||kind==='other'?'':workId?known.pick('works',kind+':'+workId,title):title;
 if(split!=='none'){
  const name=known.pick('sources',kind,KINDS[kind][{en:1,ja:2}[locale]||0]);
  /* the user may have chosen 「…::游戏」 itself as the deck */
  if(plain(levels.at(-1))!==plain(name))levels.push(name);
  if(split==='work'&&work&&plain(levels.at(-1))!==plain(work))levels.push(work);
 }
 if(remember)known.save();
 return {parent,deck:levels.join('::'),keep:kind==='news'&&code==='ja'?NEWS_DECK:'',
  tags:['megulit::lang::'+code,'megulit::from::'+kind,...(work?['megulit::work::'+tagText(work)]:[])]};
}
/* the deck a new note is added to, once Anki has said which decks there are */
const settle=(at,decks)=>at.keep&&decks.includes(at.keep)?at.keep:at.deck;
module.exports={place,settle,parentOf,studyDeck,isStudyDeck,deckLanguages,workName,codeOf,languageName,KINDS,NEWS_DECK,tagText,knownNames:root=>names(root).all};
