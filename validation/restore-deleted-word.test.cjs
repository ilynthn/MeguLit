// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 回收站 → 还原 failed for good once another word was saved after the deletion: the new example had taken the id of the deleted one
   (UNIQUE constraint failed: examples.id). It failed the same way when the word itself had been saved again. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {openStore}=require('../services/store.cjs'),{deleteWord,restoreWord}=require('../services/bridge.cjs'),{saveWord}=require('../services/learning-insights.cjs');
const entry=(id,spelling,reading)=>({id,spellings:[spelling],readings:[reading],definitions:[reading]});
const SAKURA=entry(1,'桜','さくら'),UMI=entry(2,'海','うみ');
function store(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-restore-')),db=openStore(root);t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});return db;}
const examples=(db,id)=>db.prepare('SELECT text FROM examples WHERE word_id=? ORDER BY id').all(id).map(e=>e.text);
const restore=db=>restoreWord(db,db.prepare('SELECT id FROM word_trash').get().id);
const trash=db=>db.prepare('SELECT COUNT(*) n FROM word_trash').get().n;

test('a deleted word comes back after another word was saved',t=>{
 const db=store(t);
 saveWord(db,SAKURA,{text:'桜が咲く。',translation:'樱花开了。',start:0,end:1},{status:3});saveWord(db,SAKURA,{text:'桜の木。'});
 deleteWord(db,1);saveWord(db,UMI,{text:'海へ行く。'});
 assert.deepEqual(restore(db),{restored:1});
 assert.deepEqual(examples(db,1).sort(),['桜が咲く。','桜の木。'].sort());
 assert.deepEqual(examples(db,2),['海へ行く。']);
 assert.equal(db.prepare('SELECT status FROM vocabulary WHERE id=1').get().status,3);
 assert.deepEqual({...db.prepare("SELECT translation,highlight_end FROM examples WHERE text='桜が咲く。'").get()},{translation:'樱花开了。',highlight_end:1});
 assert.equal(trash(db),0);
});
test('the example keeps its id while nothing else has it',t=>{
 const db=store(t);saveWord(db,SAKURA,{text:'桜が咲く。'});saveWord(db,UMI,{text:'海へ行く。'});
 const id=()=>db.prepare('SELECT id FROM examples WHERE word_id=1').get().id,before=id();
 deleteWord(db,1);restore(db);assert.equal(id(),before);
});
test('a word saved again after its deletion gets back its level and its other examples',t=>{
 const db=store(t);
 saveWord(db,SAKURA,{text:'桜が咲く。'},{status:3});saveWord(db,SAKURA,{text:'夜の桜。',bookId:'b1',bookTitle:'本'});
 deleteWord(db,1);saveWord(db,SAKURA,{text:'桜が咲く。'});saveWord(db,SAKURA,{text:'夜の桜。'});
 assert.deepEqual(restore(db),{restored:1});
 assert.deepEqual(examples(db,1).sort(),['夜の桜。','夜の桜。','桜が咲く。'].sort(),'the line of the book is another example than the same line without one');
 assert.equal(db.prepare('SELECT status FROM vocabulary WHERE id=1').get().status,3);
 assert.equal(trash(db),0);
 // a higher level reached since then stays, and so does a picture
 const image=v=>db.prepare('UPDATE vocabulary SET image=? WHERE id=1').run(v),word=()=>({...db.prepare('SELECT status,image FROM vocabulary WHERE id=1').get()});
 image('old.png');deleteWord(db,1);saveWord(db,SAKURA,null,{status:4});restore(db);assert.deepEqual(word(),{status:4,image:'old.png'});
 deleteWord(db,1);saveWord(db,SAKURA,null);image('new.png');restore(db);assert.deepEqual(word(),{status:4,image:'new.png'});
});
test('every example comes back, also the same line twice, and a line saved again gets its translation back',t=>{
 const db=store(t),row=e=>db.prepare('INSERT INTO examples(word_id,game_id,text,translation,created_at,original) VALUES(1,?,?,?,77,?)').run(e.game||null,'桜だ。',e.translation||'',e.original||'{}');
 const all=()=>db.prepare('SELECT game_id,text,translation,created_at,original FROM examples WHERE word_id=1 ORDER BY id').all().map(e=>({...e}));
 saveWord(db,SAKURA,null);
 row({});row({translation:'是樱花',original:'{"game":"ゲームX"}'});row({game:'g1'});row({game:'g1',translation:'樱花'});row({game:'g2',original:'broken'});
 db.exec("UPDATE examples SET original='null' WHERE translation='樱花'");
 const before=all();deleteWord(db,1);restore(db);assert.deepEqual(all(),before);
 // saved again from the game this PC does not have, then from g1 without a translation
 deleteWord(db,1);saveWord(db,SAKURA,null);row({original:'{"game":"ゲームX"}'});row({game:'g3',translation:'新'});restore(db);
 assert.deepEqual(all().map(e=>[e.game_id,JSON.stringify(e.original).includes('ゲームX'),e.translation]),
  [[null,true,'是樱花'],['g3',false,'新'],[null,false,''],['g1',false,''],['g1',false,'樱花'],['g2',false,'']]);
 // a translation it has now is kept
 deleteWord(db,1);saveWord(db,SAKURA,null);row({game:'g3',translation:'更新'});restore(db);
 assert.deepEqual(all().filter(e=>e.game_id==='g3').map(e=>e.translation),['更新']);
 // another line of the same game is added; the same line of a game that was matched by its title after a sync is not
 const count=()=>all().length;deleteWord(db,1);saveWord(db,SAKURA,null);
 db.prepare("INSERT INTO examples(word_id,game_id,text,translation,original) VALUES(1,'g3','桜が散る。','','{}')").run();const own='{"game":"ゲームY"}';row({game:'g2',original:own});
 restore(db);assert.equal(count(),7);
 // two lines without a translation: the one it has now is not touched
 assert.deepEqual(all().filter(e=>e.game_id==='g2').map(e=>e.original),[own]);
});
test('a word whose id now belongs to another word comes back beside it',t=>{
 const db=store(t);saveWord(db,SAKURA,{text:'桜が咲く。'});deleteWord(db,1);saveWord(db,entry(1,'海','うみ'),{text:'海へ行く。'});
 const {restored}=restore(db);assert.notEqual(restored,1);
 assert.deepEqual(db.prepare('SELECT spelling FROM vocabulary ORDER BY spelling').all().map(w=>w.spelling),['桜','海']);
 assert.deepEqual([examples(db,1),examples(db,restored)],[['海へ行く。'],['桜が咲く。']]);assert.equal(trash(db),0);
 // the same kanji read another way is another word
 const other=store(t);saveWord(other,entry(3,'生','なま'),null);deleteWord(other,3);saveWord(other,entry(3,'生','き'),null);restore(other);
 saveWord(other,entry(9,'橋','はし'),null);const trashed=()=>other.prepare('SELECT id FROM word_trash ORDER BY id DESC').get().id;deleteWord(other,9);saveWord(other,entry(9,'端','はし'),null);restoreWord(other,trashed());
 assert.equal(other.prepare('SELECT COUNT(*) n FROM vocabulary').get().n,4);
});
