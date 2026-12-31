// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Which language a saved word, a sentence, a lookup or a reading session belongs to: the learning pages show and count one language at a
   time. A word knows it (its dictionary entry), new records carry it (original.studyLanguage), and older ones are told by their text. */
const {base,language}=require('../core/study-languages.cjs');
const codeOf=tag=>base(language(String(tag||'')));
/* ja for everything the text alone does not settle: before other languages came, all of it was Japanese */
function ofText(text,known){
 text=String(text||'');
 if(/[぀-ヿ]/.test(text))return 'ja';
 if(/[가-힣]/.test(text))return 'ko';
 return known.has('en')&&/[A-Za-z]{2}/.test(text)&&!/[㐀-鿿]/.test(text)?'en':'ja';
}
const recorded=original=>{try{const o=JSON.parse(original||'{}');return codeOf(o?.studyLanguage||o?.entry?.studyLanguage);}catch{return '';}};
/* a book's languages as its file or the user gives them, the first one: the text it is read in */
const ofBook=languages=>codeOf(String(languages||'').split(/[,;、\s]+/)[0].replace(/^jpn$|^japanese$/i,'ja').replace(/^eng$|^english$/i,'en').replace(/^kor$|^korean$/i,'ko').replace(/^(?:zho|chi|chinese)$/i,'zh'))||'ja';

/* SQL: learning_word(original), learning_text(original,text), learning_book(languages) → a language code */
function install(db){
 const known=new Set(db.prepare("SELECT DISTINCT json_extract(original,'$.entry.studyLanguage') tag FROM vocabulary WHERE json_valid(original)").all().map(row=>codeOf(row.tag)).filter(Boolean));
 const pure={deterministic:true};
 db.function('learning_word',pure,original=>recorded(original)||'ja');
 db.function('learning_text',pure,(original,text)=>recorded(original)||ofText(text,known));
 /* a book read in a language nothing was ever studied in is a translation read for its own sake: it stays where it was counted before */
 db.function('learning_book',pure,languages=>{const code=ofBook(languages);return known.has(code)?code:'ja';});
 return db;
}
/* the language of a row of lookup_events: by the sentence it was met in, when that was kept */
const ofLookup=(alias='')=>`learning_text(${alias}original,COALESCE(NULLIF(CASE WHEN json_valid(${alias}original) THEN json_extract(${alias}original,'$.sentence') END,''),${alias}surface))`;
/* the languages there is something of, most words first */
function languages(db){
 install(db);
 const words=new Map(db.prepare('SELECT learning_word(original) language,COUNT(*) n FROM visible_vocabulary GROUP BY 1').all().map(row=>[row.language,row.n]));
 for(const sql of ['SELECT DISTINCT learning_text(original,text) language FROM visible_saved_sentences',`SELECT DISTINCT ${ofLookup()} language FROM visible_lookup_events`])
  for(const row of db.prepare(sql).all())if(!words.has(row.language))words.set(row.language,0);
 return [...words].map(([language,count])=>({language,words:count})).sort((a,b)=>b.words-a.words||(b.language==='ja')-(a.language==='ja'));
}
const valid=tag=>/^[a-z]{2,3}$/.test(tag||'')?tag:'';
module.exports={install,ofLookup,languages,valid,ofText,ofBook,recorded};
