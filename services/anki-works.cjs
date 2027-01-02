// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Which deck in Anki is which work of the library, for the page one starts from (web/anki-decks.js): every deck below MeguLit's own ones
   → its language, its kind of source and, one level further down, its work with the cover the library shows.
   The names come from data/anki-decks.json (core/anki-deck.cjs wrote them when the deck was made) and, for a deck older than that file, from
   the titles in the library. Nothing here asks Anki; the caller says which decks there are. */
const decks=require('../core/anki-deck.cjs');
const WORKS=['game','novel','manga','video'];

function library(db,root){
 const books=require('./learning-books.cjs'),has=name=>db.prepare('SELECT 1 FROM sqlite_master WHERE name=?').get(name),all=new Map(),names=new Map();
 const add=work=>{const key=work.kind+':'+work.workId,old=all.get(key);if(old){old.covers.push(...work.covers);return;}all.set(key,work);const name=work.kind+'\n'+decks.workName(work.title);if(!names.has(name))names.set(name,key);};
 for(const g of db.prepare('SELECT id,title,cover,hidden_at FROM games').all())add({kind:'game',workId:g.id,title:g.title,hidden:!!g.hidden_at,covers:g.cover?[['game',g.cover]]:[]});
 for(const b of db.prepare('SELECT id,title FROM novels ORDER BY title').all()){const source=books.cardSource(db,root,b.id);if(source)add({...source,covers:[['book',b.id]]});}
 if(has('video_works'))for(const v of db.prepare('SELECT id,title,cover FROM video_works').all())add({kind:'video',workId:v.id,title:v.title,covers:v.cover?[['video',v.cover]]:[]});
 return {all,names};
}
/* deck → {language,kind} for the deck of a kind, and {language,kind,title,work} for the one of a work (work '' when the library does not know
   it); hidden for a work the user has hidden. */
function places(db,root,config,list){
 const known=decks.knownNames(root),{all,names}=library(db,root),out={};
 const byName=new Map();for(const [key,name] of Object.entries(known.works)){const at=key.slice(0,key.indexOf(':'))+'\n'+name;byName.set(at,[...(byName.get(at)||[]),key]);}
 for(const language of new Set(['ja',...Object.values(decks.deckLanguages(config,list))])){
  const parent=decks.parentOf(config,language);
  for(const deck of list){
   if(!deck.startsWith(parent+'::'))continue;
   const [level,title,...deeper]=deck.slice(parent.length+2).split('::');
   const kind=Object.keys(decks.KINDS).find(one=>known.sources[one]===level)||Object.keys(decks.KINDS).find(one=>decks.KINDS[one].includes(level));
   if(!kind||deeper.length)continue;
   if(!title){out[deck]={language,kind};continue;}
   if(!WORKS.includes(kind))continue;
   const keys=[...byName.get(kind+'\n'+title)||[],names.get(kind+'\n'+title)].filter(key=>all.has(key)),key=keys.find(one=>all.get(one).covers.length)||keys[0];
   out[deck]={language,kind,title,work:key||'',...(keys.length&&keys.every(one=>all.get(one).hidden)?{hidden:true}:{})};
  }
 }
 if(list.includes(decks.NEWS_DECK))out[decks.NEWS_DECK]={language:'ja',kind:'news'};
 return out;
}
function picture(db,root,[kind,name]){
 if(kind==='game')return require('./store.cjs').imageData(root,'covers',name);
 if(kind==='video')return require('./video/pictures.cjs').readCover(root,name);
 return require('./novel/library.cjs').historyCover(db,root,name)||'';
}
/* keys as places() gives them → the first picture of each that can be read */
function covers(db,root,keys){
 const {all}=library(db,root),out={};
 for(const key of [...new Set(keys)].slice(0,40)){let image='';for(const one of (all.get(key)?.covers||[]).slice(0,12)){try{image=picture(db,root,one);}catch{}if(image)break;}out[key]=image;}
 return out;
}
module.exports={places,covers};
