// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {DatabaseSync} = require('node:sqlite');

const version = 2;
const languages = ['en','ko','zh'];
const key = word => word.normalize('NFC').replace(/[‘’]/gu,"'").toLowerCase();
const filename = 'study.sqlite';
const folder = (root,lang) => path.join(root,'runtime','dictionaries','study',...(lang?[lang]:[]));

/* Only the offline pack builder writes a vocabulary. Keep different sources
   separate so an entry retains its own attribution, even after lemmatization.
   An entry spelled in two ways (traditional and simplified) is stored once. */
function writer(db) {
  db.exec('PRAGMA user_version='+version+';'+
    'CREATE TABLE entries(id INTEGER PRIMARY KEY,source TEXT,data TEXT);'+
    'CREATE TABLE terms(lang TEXT,term TEXT,entry INTEGER,PRIMARY KEY(lang,term,entry)) WITHOUT ROWID;'+
    'CREATE TABLE forms(lang TEXT,form TEXT,lemma TEXT,reading TEXT,pos TEXT,PRIMARY KEY(lang,form,lemma,pos)) WITHOUT ROWID;'+
    'CREATE TABLE equivalents(ili TEXT PRIMARY KEY,words TEXT NOT NULL) WITHOUT ROWID;');
  const add = db.prepare('INSERT INTO entries VALUES (?,?,?)');
  const term = db.prepare('INSERT INTO terms VALUES (?,?,?)');
  const form = db.prepare('INSERT OR IGNORE INTO forms VALUES (?,?,?,?,?)');
  const equivalent = db.prepare('INSERT INTO equivalents VALUES (?,?)');
  let id=0;
  return {
    add(lang,source,item,spellings=[item.word]) {
      const words=[...new Set(spellings.map(key))].filter(Boolean);
      if (!words.length) return;
      add.run(++id,source,JSON.stringify(item));
      for (const word of words) term.run(lang,word,id);
    },
    form(lang,variant,lemma,reading='',pos='') {
      if (variant && key(variant)!==key(lemma)) form.run(lang,key(variant),lemma,reading,pos);
    },
    equivalent(ili,words) { equivalent.run(ili,JSON.stringify(words)); },
    finish() { db.exec('ANALYZE'); }
  };
}

/* Whether a file is a whole index of this version, read from the SQLite header only. A cut or overwritten file
   fails here, so it is offered for download again instead of answering every word with nothing. */
function usable(file) {
  let fd;
  try {
    fd=fs.openSync(file,'r');
    const head=Buffer.alloc(100);
    if (fs.readSync(fd,head,0,100,0)!==100 || head.toString('latin1',0,16)!=='SQLite format 3\0') return false;
    const page=head.readUInt16BE(16)===1?65536:head.readUInt16BE(16);
    return head.readUInt32BE(60)===version && page*head.readUInt32BE(28)===fs.fstatSync(fd).size;
  } catch { return false; }
  finally { if (fd!==undefined) fs.closeSync(fd); }
}

/* Every open reader of this process. Windows cannot replace or delete a file that is still open. */
const readers = new Set();
function release(root,lang) {
  for (const dict of readers) if (path.resolve(dict.root).toLowerCase()===path.resolve(root).toLowerCase()) dict.closeLanguage(lang);
}

class Dictionary {
  constructor(root) {
    this.root = root;
    this.packs = new Map();
    this.retry = new Map();
    this.rows = new Map();
  }
  /* A language's own pack, or one local build that holds several languages (tests and development). */
  fileFor(lang) {
    const own=path.join(folder(this.root,lang),filename);
    return fs.existsSync(own) ? own : path.join(folder(this.root),filename);
  }
  open(lang) {
    if (this.packs.has(lang)) return this.packs.get(lang);
    if (this.retry.get(lang)>Date.now()) return null;
    readers.add(this);
    const file=this.fileFor(lang);
    let db;
    try {
      if (!usable(file)) throw Error('STUDY_INDEX_UNAVAILABLE');
      db = new DatabaseSync(file,{readOnly:true});
      db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;');
      const pack = {db,
        find:db.prepare('SELECT source,data FROM terms JOIN entries ON entries.id=terms.entry WHERE lang=? AND term=? ORDER BY entry'),
        exists:db.prepare('SELECT 1 FROM terms WHERE lang=? AND term=? LIMIT 1'),
        inflections:db.prepare('SELECT lemma,reading,pos FROM forms WHERE lang=? AND form=?'),
        chinese:db.prepare('SELECT words FROM equivalents WHERE ili=?')};
      this.packs.set(lang,pack);
      this.retry.delete(lang);
      return pack;
    } catch {
      db?.close();
      this.retry.set(lang,Date.now()+1000);
      return null;
    }
  }
  closeLanguage(lang) {
    this.packs.get(lang)?.db.close();
    this.packs.delete(lang);
    this.retry.delete(lang);
    this.rows.clear();
  }
  close() {
    for (const lang of [...this.packs.keys()]) this.closeLanguage(lang);
    readers.delete(this);
  }
  read(lang,id,query,empty) {
    if (this.rows.has(id)) return this.rows.get(id);
    const pack=this.open(lang);
    if (!pack) return empty;
    try {
      const value = query(pack);
      if (this.rows.size >= 2048) this.rows.delete(this.rows.keys().next().value);
      this.rows.set(id,value);
      return value;
    } catch {
      this.closeLanguage(lang);
      this.retry.set(lang,Date.now()+1000);
      return empty;
    }
  }
  has(lang,word) {
    const term=key(word);
    return this.read(lang,'has:'+lang+':'+term,p=>!!p.exists.get(lang,term),false);
  }
  forms(lang,word) {
    const term=key(word);
    return this.read(lang,'form:'+lang+':'+term,p=>p.inflections.all(lang,term),[]);
  }
  entries(lang,word) {
    const term=key(word);
    return this.read(lang,'entry:'+lang+':'+term,p=>p.find.all(lang,term)
      .map(({source,data})=>({...JSON.parse(data),source})),[]);
  }
  /* Chinese words for an Open English Wordnet concept. They ship in the English pack. */
  equivalents(ili) {
    if (!ili) return [];
    return this.read('en','ili:'+ili,p=>JSON.parse(p.chinese.get(ili)?.words || '[]'),[]);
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
module.exports = {Dictionary,writer,usable,release,languages,folder,version,filename,key,identity,localId,studyRange};
