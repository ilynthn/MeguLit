// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {DatabaseSync} = require('node:sqlite');

const version = 1;
const key = word => word.normalize('NFC').replace(/[‘’]/gu,"'").toLowerCase();
const filename = 'study.sqlite';

/* Only the offline pack builder writes a vocabulary. Keep different sources
   separate so an entry retains its own attribution, even after lemmatization. */
function writer(db) {
  db.exec('PRAGMA user_version='+version+';'+
    'CREATE TABLE entries(lang TEXT,term TEXT,source TEXT,data TEXT);'+
    'CREATE TABLE forms(lang TEXT,form TEXT,lemma TEXT,reading TEXT,pos TEXT,PRIMARY KEY(lang,form,lemma,pos)) WITHOUT ROWID;'+
    'CREATE TABLE equivalents(ili TEXT PRIMARY KEY,words TEXT NOT NULL) WITHOUT ROWID;');
  const add = db.prepare('INSERT INTO entries VALUES (?,?,?,?)');
  const form = db.prepare('INSERT OR IGNORE INTO forms VALUES (?,?,?,?,?)');
  const equivalent = db.prepare('INSERT INTO equivalents VALUES (?,?)');
  return {
    add(lang,source,item,spellings=[item.word]) {
      const json = JSON.stringify(item);
      for (const term of new Set(spellings.map(key))) if (term) add.run(lang,term,source,json);
    },
    form(lang,variant,lemma,reading='',pos='') {
      if (variant && key(variant)!==key(lemma)) form.run(lang,key(variant),lemma,reading,pos);
    },
    equivalent(ili,words) { equivalent.run(ili,JSON.stringify(words)); },
    finish() { db.exec('CREATE INDEX entry ON entries(lang,term); ANALYZE'); }
  };
}

class Dictionary {
  constructor(root) {
    this.file = path.join(root,'runtime','dictionaries','study',filename);
    this.rows = new Map();
  }
  open() {
    if (this.db) return true;
    if (this.unavailable || this.missingUntil>Date.now()) return false;
    if (!fs.existsSync(this.file)) { this.missingUntil=Date.now()+1000; return false; }
    try {
      const db = this.db = new DatabaseSync(this.file,{readOnly:true});
      db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;');
      if (db.prepare('PRAGMA user_version').get().user_version !== version) throw Error('STUDY_INDEX_VERSION');
      this.find = db.prepare('SELECT source,data FROM entries WHERE lang=? AND term=? ORDER BY rowid');
      this.exists = db.prepare('SELECT 1 FROM entries WHERE lang=? AND term=? LIMIT 1');
      this.inflections = db.prepare('SELECT lemma,reading,pos FROM forms WHERE lang=? AND form=?');
      this.chinese = db.prepare('SELECT words FROM equivalents WHERE ili=?');
      return true;
    } catch {
      this.close();
      this.unavailable = true;
      return false;
    }
  }
  close() {
    this.db?.close();
    this.db = null;
    this.rows.clear();
  }
  read(id,query,empty) {
    if (this.rows.has(id)) return this.rows.get(id);
    if (!this.open()) return empty;
    try {
      const value = query();
      if (this.rows.size >= 2048) this.rows.delete(this.rows.keys().next().value);
      this.rows.set(id,value);
      return value;
    } catch {
      this.close();
      this.unavailable = true;
      return empty;
    }
  }
  has(lang,word) {
    const term=key(word);
    return this.read('has:'+lang+':'+term,()=>!!this.exists.get(lang,term),false);
  }
  forms(lang,word) {
    const term=key(word);
    return this.read('form:'+lang+':'+term,()=>this.inflections.all(lang,term),[]);
  }
  entries(lang,word) {
    const term=key(word);
    return this.read('entry:'+lang+':'+term,()=>this.find.all(lang,term)
      .map(({source,data})=>({...JSON.parse(data),source})),[]);
  }
  equivalents(ili) {
    if (!ili) return [];
    return this.read('ili:'+ili,()=>JSON.parse(this.chinese.get(ili)?.words || '[]'),[]);
  }
}
const hash=value=>require('node:crypto').createHash('sha256').update(JSON.stringify(value)).digest('hex');
const studyRange=[2**48,2**49-1];
const localId=key=>studyRange[0]+Number.parseInt(key.slice(0,12),16);
function identity(tag,entry){
  const lang=require('./study-languages.cjs').base(tag);
  const senses=entry.senses?.map(s=>s.ili||s.ko||s.gloss).filter(Boolean);
  const key=hash([lang,entry.source,entry.dictionaryId||'',entry.sourcePage||'',entry.simplified||entry.spellings[0],
    entry.readings[0],entry.pos[0],senses?.length?senses:entry.source==='grammar'?'':entry.definitions]);
  // The word book and its Anki link use a safe integer. Check the whole key
  // again in the word-book transaction before touching any existing row.
  return {id:localId(key),studyKey:key,studyLanguage:tag};
}
module.exports = {Dictionary,writer,filename,key,identity,localId,studyRange};
