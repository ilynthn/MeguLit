// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'learning-clean-'));
process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));
const {openStore}=require('../services/store.cjs');
const {createTranslationService}=require('../core/providers.cjs');
const {ReadingStatistics}=require('../services/reading-statistics.cjs');
const insights=require('../services/learning-insights.cjs');
const account=require('../services/account.cjs');
const source='朝だ。',answer='天亮了。';
const mixed=source+'\n\nWait — I must output only the translation, not the source. Correct output:\n\n'+answer;
const entry={id:20,spellings:[],readings:['ラジオ'],definitions:['收音机']};
function fixture(t){
 const dir=fs.mkdtempSync(path.join(root,'db-'));
 let db=openStore(dir);
 t.after(()=>db.close());
 return {dir,db,reopen(){db.close();db=openStore(dir);return db;}};
}
function provider(content){
 const service=createTranslationService(async()=>({ok:true,json:async()=>({choices:[{message:{content}}]})}));
 const baseUrl='https://api.example.com/v1';
 service.setKey(baseUrl,'test');
 return ()=>service.translate(source,{provider:'gpt',baseUrl,model:'example',detached:true});
}
test('模型自我纠正和思考块只留下最终译文，无法分离时不返回解释',async()=>{
 for(const [reply,want] of [[mixed,answer],['<think>draft</think>'+answer,answer],
  ['<think>unfinished',''],['I must output only the translation.',''],['Explanation: this is a draft',''],
  ['Analysis:\nChoose the tone.\nFinal translation: '+answer+'\nExplanation: informal',answer],
  ['Wait — I need you.\nPlease stay.','Wait — I need you.\nPlease stay.'],[answer,answer]]){
  const translate=provider(reply);
  assert.equal(await translate(),want);
  assert.equal(await translate(),want);
 }
});
function history(db){
 db.prepare("INSERT INTO reading_events(id,game_id,text,read_at,original) VALUES(1,'g',?,123,?)")
  .run(source,JSON.stringify({translation:mixed,translationSource:'machine',extra:1}));
 insights.ensure(db);
 db.prepare("INSERT INTO line_words VALUES(1,'g',123,?)").run(JSON.stringify([['朝','朝',0,1]]));
}
test('阅读历史到学习原句只传递最终译文，保留人工译文',t=>{
 const {db,dir}=fixture(t);
 history(db);
 assert.equal(insights.exampleLine(db,'朝').translation,answer);
 const stats=new ReadingStatistics(dir);
 stats.translation('g',source,mixed);
 assert.equal(JSON.parse(db.prepare('SELECT original FROM reading_events').get().original).translation,answer);
 const example=insights.exampleLine(db,'朝');
 insights.saveWord(db,entry,example);
 assert.equal(db.prepare('SELECT translation FROM examples').get().translation,answer);
 stats.translation('g',source,'Wait — I need you.','official');
 assert.equal(insights.exampleLine(db,'朝').translation,'Wait — I need you.');
 insights.saveWord(db,entry,{text:'別',translation:mixed,translationSource:'machine'});
 assert.equal(db.prepare("SELECT translation FROM examples WHERE text='別'").get().translation,answer);
});
function oldData(db){
 db.exec("DELETE FROM meta WHERE key='learning-data-cleanup-v1'");
 history(db);
 db.prepare("INSERT INTO examples(id,word_id,text,translation,created_at,original) VALUES(1,20,?,?,1,?)")
  .run(source,mixed,JSON.stringify({translationSource:'machine',from:'reading',readAt:123}));
 db.prepare("INSERT INTO examples(id,word_id,text,translation,created_at,original) VALUES(2,20,'別',?,1,?)")
  .run('Final answer: Wait — I am here.',JSON.stringify({translationSource:'machine'}));
}
test('升级清空确定污染的原句与历史，保留定位信息和正常英文，只执行一次',t=>{
 const f=fixture(t);oldData(f.db);
 const db=f.reopen(),rows=db.prepare('SELECT * FROM visible_examples ORDER BY id').all();
 assert.equal(rows[0].translation,'');
 assert.equal(rows[0].text,source);
 assert.equal(JSON.parse(rows[0].original).translationPending,true);
 assert.equal(JSON.parse(rows[0].original).readAt,123);
 assert.equal(rows[1].translation,'Final answer: Wait — I am here.');
 const event=JSON.parse(db.prepare('SELECT original FROM reading_events').get().original);
 assert.equal(event.translation,'');assert.equal(event.translationPending,true);assert.equal(event.extra,1);
 assert.equal(insights.exampleLine(db,'朝').translation,'');
 db.prepare('UPDATE examples SET translation=? WHERE id=1').run(answer);
 assert.equal(f.reopen().prepare('SELECT translation FROM examples WHERE id=1').get().translation,answer);
});
function words(db){
 const add=db.prepare('INSERT INTO vocabulary VALUES(?,?,?,?,?,?,?,?)');
 add.run(20,'ラジオ','ラジオ','[]',1,100,null,JSON.stringify({entry}));
 add.run(30,'','ラジオ','[]',4,90,'pic',JSON.stringify({sync:true,entry}));
 add.run(40,'','バス','[]',2,110,null,'{}');
 db.exec("INSERT INTO review_events VALUES(1,30,7),(2,20,8);INSERT INTO lookup_events(word_id,surface,occurred_at) VALUES(30,'ラジオ',1)");
 db.exec("INSERT INTO examples(word_id,text,original) VALUES(30,'音','{}')");
 db.exec("INSERT INTO examples(word_id,game_id,text,original,created_at) VALUES(20,'g','同','{}',5),(30,'g','同','{\"sync\":true}',5)");
 require('../services/anki-sync.cjs').schema(db);
 db.exec('INSERT INTO anki_links VALUES(30,51);INSERT INTO anki_synced_reviews VALUES(52,30)');
}
test('旧补写法迁移之后的重复词合并，复习、查词、原句和 Anki 关联跟随词典 ID',t=>{
 const f=fixture(t);oldData(f.db);words(f.db);
 const db=f.reopen();
 assert.deepEqual(db.prepare('SELECT * FROM visible_vocabulary ORDER BY id').all().map(w=>[w.id,w.spelling,w.status,w.created_at,w.image]),
  [[20,'ラジオ',4,90,'pic'],[40,'バス',2,110,null]]);
 for(const table of ['review_events','lookup_events','examples','anki_links','anki_synced_reviews']){
  assert.deepEqual(db.prepare('SELECT DISTINCT word_id FROM '+table).all().map(x=>x.word_id),[20],table);
 }
 assert.equal(db.prepare('SELECT count(*) n FROM review_events').get().n,2);
 assert.equal(db.prepare("SELECT count(*) n FROM examples WHERE text='同'").get().n,1);
 assert.equal(db.prepare('SELECT note_id FROM anki_links').get().note_id,51);
});
test('同读音不同词典项、分别绑定两张 Anki 卡的词保留各自 ID 并补全写法',t=>{
 const f=fixture(t);oldData(f.db);words(f.db);
 f.db.exec(`INSERT INTO anki_links VALUES(20,53);
  INSERT INTO vocabulary VALUES(50,'バス','バス','[]',3,10,null,'{"entry":{"id":50}}');
  UPDATE vocabulary SET original='{"entry":{"id":40}}' WHERE id=40`);
 const db=f.reopen();
 assert.deepEqual(db.prepare('SELECT id,spelling FROM vocabulary ORDER BY id').all().map(w=>[w.id,w.spelling]),
  [[20,'ラジオ'],[30,'ラジオ'],[40,'バス'],[50,'バス']]);
 assert.deepEqual(db.prepare('SELECT * FROM anki_links ORDER BY word_id').all().map(w=>[w.word_id,w.note_id]),[[20,53],[30,51]]);
});
test('迁移中断时所有改动回滚，下次打开可重试',t=>{
 const f=fixture(t);oldData(f.db);words(f.db);
 f.db.exec("CREATE TRIGGER block_merge BEFORE DELETE ON vocabulary BEGIN SELECT RAISE(ABORT,'test interruption'); END");
 const db=f.reopen();
 assert.equal(db.prepare('SELECT translation FROM examples WHERE id=1').get().translation,mixed);
 assert.equal(db.prepare('SELECT status FROM vocabulary WHERE id=20').get().status,1);
 assert.equal(db.prepare('SELECT word_id FROM anki_links').get().word_id,30);
 assert.equal(db.prepare("SELECT value FROM meta WHERE key='learning-data-cleanup-v1'").get(),undefined);
 db.exec('DROP TRIGGER block_merge');
 assert.equal(f.reopen().prepare('SELECT status FROM vocabulary WHERE id=20').get().status,4);
});
test('同步旧空写法键不能重建副本、降低进度或用删除标记删掉正常词',t=>{
 const {db,dir}=fixture(t),ctx={now:()=>10000};
 account.ensureState(db);
 insights.saveWord(db,entry,null,{status:3});
 const key='\tラジオ',data={entryId:20,entry,spelling:'',reading:'ラジオ',status:1,examples:[{text:source,translation:mixed}]};
 const apply=records=>account.applyRemote(db,dir,'words',records,ctx);
 apply([{key,updated_at:1,data}]);
 assert.deepEqual(db.prepare('SELECT * FROM vocabulary').all().map(w=>[w.id,w.spelling,w.status]),[[20,'ラジオ',3]]);
 assert.equal(db.prepare('SELECT translation FROM examples').get().translation,answer);
 apply([{key,updated_at:10001,data:{...data,status:4}}]);
 apply([{key,updated_at:10003,deleted:true}]);
 assert.equal(db.prepare('SELECT status FROM vocabulary WHERE id=20').get().status,4);
 apply([{key:'\tバス',updated_at:4,data:{spelling:'',reading:'バス'}}]);
 assert.deepEqual([...account.kinds.words.collect(db).keys()],['ラジオ\tラジオ','バス\tバス']);
});
test('同批同步的新旧键不依赖到达顺序，保留较高熟练度',t=>{
 const {db,dir}=fixture(t);
 account.ensureState(db);
 account.applyRemote(db,dir,'words',[
  {key:'\tラジオ',updated_at:1,data:{spelling:'',reading:'ラジオ',status:4}},
  {key:'ラジオ\tラジオ',updated_at:2,data:{entryId:20,spelling:'ラジオ',reading:'ラジオ',status:2}}
 ],{now:()=>10000});
 assert.deepEqual(db.prepare('SELECT * FROM vocabulary').all().map(w=>[w.id,w.spelling,w.status]),[[20,'ラジオ',4]]);
 const queue=account.pendingRecords(db,dir,'words',{});
 assert.equal(queue.find(r=>r.key==='ラジオ\tラジオ').data.status,4);
 assert.equal(queue.find(r=>r.key==='\tラジオ').deleted,true);
 account.applyRemote(db,dir,'words',[
  {key:'ラジオ\tラジオ',updated_at:20000,deleted:true},
  {key:'\tラジオ',updated_at:15000,data:{spelling:'',reading:'ラジオ',status:3}}
 ],{now:()=>30000});
 assert.equal(db.prepare('SELECT count(*) n FROM vocabulary').get().n,0);
});
test('阅读层旧 Anki 收录只带读音时也存成同一个同步键',t=>{
 const {db,dir}=fixture(t);
 require('../services/legacy-reader-sql.cjs').request(dir,'plugin:sql|execute',{
  db:'sqlite:immersion.db',query:'INSERT INTO words (id, spelling, reading, definitions, word_type) VALUES ($1, $2, $3, $4, $5)',
  values:[20,'','ラジオ','[]','n']
 });
 assert.deepEqual([...account.kinds.words.collect(db).keys()],['ラジオ\tラジオ']);
});
