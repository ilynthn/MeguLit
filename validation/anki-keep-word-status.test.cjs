// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A word the user marks as known has a card in Anki as well. Every Anki sync (the learning page, and the reader every ten minutes) wrote the
   card's level over the user's choice, so the word was new again a few minutes later. Anki's level counts when Anki has changed it. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {openStore}=require('../services/store.cjs'),{AnkiSync,link}=require('../services/anki-sync.cjs');
const ROOT=path.join(__dirname,'..');
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-anki-status-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const open=f=>{const db=openStore(root);try{return f(db);}finally{db.close();}};
 const add=(db,created=100)=>db.prepare("INSERT INTO vocabulary(id,spelling,reading,definitions,status,created_at,original) VALUES(1,'言葉','ことば','[]',0,?,'{}')").run(created);
 open(db=>{add(db);link(db,1,1000);});
 return {root,open,add,mark:status=>open(db=>db.prepare('UPDATE vocabulary SET status=? WHERE id=1').run(status)),status:()=>open(db=>db.prepare('SELECT status FROM vocabulary WHERE id=1').get().status)};
}
/* the learning page's sync, and the reader's: web/reader/modules/anki-sync.js through the SQL MeguLit translates for it */
const SYNCS={
 'the learning page':f=>notes=>{const db=openStore(f.root);return new AnkiSync({db,config:{},anki:{stats:async()=>notes}}).run().finally(()=>db.close());},
 'the reader':f=>{
  let notes=[];const window={__TAURI_INTERNALS__:{invoke:async(command,args)=>require('../services/legacy-reader-sql.cjs').request(f.root,command,args)},__megulitV4Request:async(action,{linked})=>notes.map(n=>linked.includes(n.noteId)?n:{...n,entry:{id:1,spellings:['言葉'],readings:['ことば']}})};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT,'web/reader/modules/anki-sync.js'),'utf8'),{window,history:{pushState(){},replaceState(){}},location:{hostname:'tauri.localhost',pathname:'/'},
   localStorage:{getItem:()=>null},document:{documentElement:{},body:{},head:{append(){}},createElement:()=>({})},addEventListener(){},setTimeout(){},clearTimeout(){},setInterval(){},console});
  return n=>{notes=n;return window.__megulitAnkiSyncNow();};
 }
};
const card=(status,noteId=1000)=>[{noteId,word:'言葉',reading:'ことば',status,reviews:[]}];
for(const [name,make] of Object.entries(SYNCS)){
 test('a status the user set stays until Anki changes the card: '+name,async t=>{
  const f=fixture(t),sync=make(f);
  f.mark(4);assert.equal((await sync(card(0))).status,0);assert.equal(f.status(),4,'a card never reviewed');
  assert.equal((await sync(card(0))).status,0);assert.equal(f.status(),4);
  assert.equal((await sync(card(1))).status,1);assert.equal(f.status(),1,'reviewed in Anki');
  f.mark(3);await sync(card(1));assert.equal(f.status(),3);
  await sync(card(2));assert.equal(f.status(),2);
  await sync(card(0));assert.equal(f.status(),0,'the card was reset in Anki');
 });
 test('a word takes the level its card already has: '+name,async t=>{
  const f=fixture(t),sync=make(f);
  assert.equal((await sync(card(3))).status,1);assert.equal(f.status(),3);
  // deleted, and saved again later: a new word with the same card
  f.open(db=>{db.exec('DELETE FROM vocabulary');f.add(db,200);link(db,1,1000);});
  await sync(card(3));assert.equal(f.status(),3);
  // another card made for the word
  f.open(db=>link(db,1,2000));await sync(card(2,2000));assert.equal(f.status(),2);
 });
 test('two notes of one word do not take turns: '+name,async t=>{
  for(const [a,b] of [[4,1],[1,4],[4,0]]){
   const f=fixture(t),sync=make(f),both=[...card(a),...card(b,2000)];
   await sync(both);const first=f.status();assert.equal(first,b);for(let i=0;i<3;i++){assert.equal((await sync(both)).status,0);assert.equal(f.status(),first);}
   f.mark(3);for(let i=0;i<3;i++){await sync(both);assert.equal(f.status(),3,a+'/'+b);}
  }
 });
 test('a card made later and not studied yet leaves the status alone: '+name,async t=>{
  const f=fixture(t),sync=make(f);await sync(card(2));f.mark(4);
  for(let i=0;i<2;i++){await sync([...card(2),...card(0,2000)]);assert.equal(f.status(),4,'a second note');}
  f.open(db=>link(db,1,3000));await sync(card(0,3000));assert.equal(f.status(),4,'the note was deleted and made again');
  await sync(card(1,3000));assert.equal(f.status(),1,'studied');
  await sync(card(0,3000));assert.equal(f.status(),0,'reset in Anki');
  // made again and at the same level before the next sync
  await sync(card(1,3000));f.open(db=>link(db,1,4000));await sync(card(1,4000));await sync(card(0,4000));assert.equal(f.status(),0);
 });
}
test('both syncs share what they know of a card',async t=>{
 const f=fixture(t),page=SYNCS['the learning page'](f),reader=SYNCS['the reader'](f);
 await page(card(2));f.mark(4);await reader(card(2));assert.equal(f.status(),4);
 await reader(card(3));f.mark(1);await page(card(3));assert.equal(f.status(),1);
});
test('a level that is not one of the five is ignored',async t=>{
 const f=fixture(t),sync=SYNCS['the learning page'](f);await sync(card(2));
 for(const bad of [-1,5,1.5,NaN]){assert.equal((await sync(card(bad))).status,0);assert.equal(f.status(),2);}
});
test('each word has its own last level',async t=>{
 const f=fixture(t),sync=SYNCS['the learning page'](f);
 f.open(db=>{db.exec("INSERT INTO vocabulary(id,spelling,reading,definitions,status,created_at,original) SELECT 2,'台詞','せりふ',definitions,0,created_at,original FROM vocabulary");link(db,2,3000);});
 const both=(a,b)=>[...card(a),{...card(b,3000)[0],word:'台詞',reading:'せりふ'}];
 await sync(both(1,2));assert.equal((await sync(both(2,2))).status,1);assert.equal(f.status(),2);
 await sync(both(2,1));assert.equal((await sync(both(2,2))).status,1);
});
