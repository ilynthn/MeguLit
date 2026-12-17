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
function provider(content,input=source,learnerLanguage='zh'){
 const service=createTranslationService(async()=>({ok:true,json:async()=>({choices:[{message:{content}}]})}));
 const baseUrl='https://api.example.com/v1';
 service.setKey(baseUrl,'test');
 return ()=>service.translate(input,{provider:'gpt',baseUrl,model:'example',detached:true,learnerLanguage});
}
test('模型自我纠正和思考块只留下最终译文，无法分离时不返回解释',async()=>{
 for(const [reply,want] of [[mixed,answer],['<think>draft</think>'+answer,answer],
  ['<think>unfinished',''],['I must output only the translation.',''],
  ['Analysis:\nChoose the tone.\nFinal translation: '+answer+'\nExplanation: informal',answer],
  ['Wait — I need you.\nPlease stay.','Wait — I need you.\nPlease stay.'],[answer,answer]]){
  const translate=provider(reply);
  assert.equal(await translate(),want);
  assert.equal(await translate(),want);
 }
});
test('原文自带的说明标题在 DeepL、聊天模型和收词中完整保留',async t=>{
 const {db}=fixture(t);
 const text='説明：これは謎だ。',translated='解释：这是一个谜题。';
 let calls=0;
 const service=createTranslationService(async()=>{
  calls++;
  return {ok:true,json:async()=>({translations:[{text:translated}]})};
 });
 service.setKey('https://api-free.deepl.com','test');
 assert.equal(await service.translate(text,{provider:'deepl',detached:true}),translated);
 assert.equal(calls,1);
 for(const value of [translated,'Puzzle\nExplanation: Look again.','Analysis: Wait.','Final answer: Yes.',
  '<think>draft</think>'+translated]){
  const expected=value.replace('<think>draft</think>','');
  assert.equal(await provider(value)(),expected);
  assert.equal(insights.pickTranslation({machine:expected}).translation,expected);
 }
 insights.saveWord(db,entry,{text,translation:translated,translationSource:'machine'});
 assert.equal(db.prepare('SELECT translation FROM examples').get().translation,translated);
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
test('空写法原词保留词典 ID，吸收同步副本的进度和独有字段，再收录不重复',t=>{
 const f=fixture(t);oldData(f.db);
 const add=f.db.prepare('INSERT INTO vocabulary VALUES(?,?,?,?,?,?,?,?)');
 add.run(20,'','ラジオ','[]',1,80,null,JSON.stringify({entry,from:'reading',noteId:51}));
 add.run(21,'ラジオ','ラジオ','["收音机"]',4,90,'image',JSON.stringify({sync:true,entry:{id:20,pos:['名词']},extra:'saved'}));
 require('../services/anki-sync.cjs').schema(f.db);
 f.db.exec("INSERT INTO anki_links VALUES(20,51);INSERT INTO review_events VALUES(1,21,7);INSERT INTO examples(word_id,text,original) VALUES(21,'音','{}')");
 const db=f.reopen();
 insights.saveWord(db,entry,{text:'再読'});
 const rows=db.prepare('SELECT * FROM vocabulary').all();
 assert.deepEqual(rows.map(w=>[w.id,w.spelling,w.status,w.created_at,w.definitions,w.image]),[[20,'ラジオ',4,80,'["收音机"]','image']]);
 assert.deepEqual(JSON.parse(rows[0].original),{entry:{...entry,pos:['名词']},from:'reading',noteId:51,extra:'saved'});
 assert.equal(db.prepare('SELECT word_id FROM anki_links WHERE note_id=51').get().word_id,20);
 assert.equal(db.prepare('SELECT word_id FROM review_events').get().word_id,20);
 assert.deepEqual(db.prepare('SELECT DISTINCT word_id FROM examples').all().map(r=>r.word_id),[20]);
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
 assert.equal(queue.some(r=>r.key==='\tラジオ'),false);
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
test('账号同步跨页先收到旧空键、再收到较新删除时，不复活或回传已删词',async t=>{
 const {db,dir}=fixture(t);
 const client=new account.Account(dir,{now:()=>10000});
 client.saveProfile({email:'test',webSync:true});
 client.token=()=>'test';
 const legacy={key:'\tラジオ',updated_at:100,data:{entryId:20,spelling:'',reading:'ラジオ',status:3}};
 const deleted={key:'ラジオ\tラジオ',updated_at:200,deleted:true};
 const pushed=[],requests=[];
 client.call=async(method,route,body)=>{
  if(method==='PUT'){
   pushed.push(...body.records);
   return {ok:true,kind:'words',accepted:body.records.length,newer:[]};
  }
  requests.push(route);
  const first=route.endsWith('since=0');
  return {ok:true,kind:'words',records:first?[legacy]:[deleted],cursor:first?1:2,more:first};
 };
 await client.sync({only:['words']});
 assert.deepEqual(requests,['/api/sync/words?since=0','/api/sync/words?since=1']);
 assert.equal(db.prepare('SELECT count(*) n FROM vocabulary').get().n,0);
 assert.equal(pushed.some(r=>r.key===deleted.key),false);
 assert.equal(pushed.some(r=>r.key===legacy.key),false);
 assert.equal(client.profile().cursors.words,2);
});
test('生词分页中断不提交半批数据或游标，重拉时保留较新的词条',async t=>{
 const {db,dir}=fixture(t);
 const client=new account.Account(dir,{now:()=>10000});
 client.saveProfile({email:'test',webSync:true});
 client.token=()=>'test';
 let interrupted=true;
 client.call=async(method,route,body)=>{
  if(method==='PUT')return {ok:true,kind:'words',accepted:body.records.length,newer:[]};
  const first=route.endsWith('since=0');
  if(!first&&interrupted)throw Error('interrupted');
  const record=first?{key:'\tラジオ',updated_at:300,data:{entryId:20,spelling:'',reading:'ラジオ',status:4}}:
   {key:'ラジオ\tラジオ',updated_at:200,deleted:true};
  return {ok:true,kind:'words',records:[record],cursor:first?1:2,more:first};
 };
 await assert.rejects(client.sync({only:['words']}),/interrupted/);
 assert.equal(client.profile().cursors?.words,undefined);
 assert.equal(db.prepare('SELECT count(*) n FROM vocabulary').get().n,0);
 interrupted=false;
 await client.sync({only:['words']});
 assert.equal(db.prepare('SELECT status FROM vocabulary WHERE id=20').get().status,4);
});
test('游戏原文的分析、正解和解释标题经过实时翻译、阅读历史和收词仍然完整',async t=>{
 const {dir,db}=fixture(t),stats=new ReadingStatistics(dir);
 for(const [text,value,lang] of [['分析：対象は敵だ。','Analysis: The target is an enemy.','en'],
  ['正解：東京。','Correct answer: Tokyo.','en'],['解釈：これが理由だ。','解释：这就是原因。','zh']]){
  assert.equal(await provider(value,text,lang)(),value);
  db.prepare("INSERT INTO reading_events(game_id,text,read_at) VALUES('g',?,1)").run(text);
  stats.translation('g',text,value);
  assert.equal(db.prepare("SELECT json_extract(original,'$.translation') t FROM reading_events WHERE text=?").get(text).t,value);
  const picked=insights.pickTranslation({machine:value});
  assert.equal(picked.translation,value);
  insights.saveWord(db,entry,{text,...picked});
  assert.equal(db.prepare('SELECT translation FROM examples WHERE text=?').get(text).translation,value);
 }
});
test('旧写法键只在本机退役，扫描和拉取都不向旧设备发送删除',t=>{
 const {dir,db}=fixture(t),key='\tラジオ';
 account.ensureState(db);
 insights.saveWord(db,entry,null,{status:3});
 db.prepare("INSERT INTO account_sync VALUES('words',?,'old',100,0)").run(key);
 const scan=()=>account.scan(db,'words',account.kinds.words.collect(db),10000);
 const queued=()=>account.pendingRecords(db,dir,'words',{}).map(r=>r.key);
 scan();
 assert.deepEqual(queued(),['ラジオ\tラジオ']);
 account.applyRemote(db,dir,'words',[{key,updated_at:200,data:{spelling:'',reading:'ラジオ',status:4}}],{now:()=>10000});
 scan();
 assert.equal(db.prepare('SELECT status FROM vocabulary WHERE id=20').get().status,4);
 assert.deepEqual(queued(),['ラジオ\tラジオ']);
 db.exec('DELETE FROM vocabulary');
 scan();
 assert.equal(account.pendingRecords(db,dir,'words',{}).find(r=>r.key==='ラジオ\tラジオ').deleted,true);
});
test('学习原句显示时按需重译，成功才回写原句和对应历史，失败保留待重译',async t=>{
 const f=fixture(t);oldData(f.db);
 insights.saveWord(f.db,entry,null);
 f.db.exec("UPDATE examples SET game_id='g' WHERE id=1;UPDATE reading_events SET id=8 WHERE id=1");
 const db=f.reopen(),detail=()=>require('../services/game-detail.cjs').studyWords(db,f.dir).words[0].first;
 const line=detail();
 assert.equal(line.pendingExampleId,1);
 const {HistoryTranslations}=require('../services/history-view.cjs');
 let calls=0;
 const history=new HistoryTranslations(f.dir,async text=>{calls++;assert.equal(text,source);return calls===1?'<think>draft':mixed;});
 const translate=()=>require('../services/bridge.cjs').dispatch({action:'history_translate',id:line.pendingExampleId,kind:'example'},{history:()=>history});
 await assert.rejects(translate(),/EMPTY_TRANSLATION/);
 assert.equal(detail().pendingExampleId,1);
 assert.equal((await translate()).text,answer);
 assert.equal(detail().translation,answer);
 assert.equal(detail().pendingExampleId,undefined);
 assert.equal((await history.ensure(8)).text,answer);
 assert.equal(calls,2);
 for(const table of ['examples','reading_events'])assert.equal(db.prepare("SELECT count(*) n FROM "+table+" WHERE json_extract(original,'$.translationPending')").get().n,0);
});
test('从历史页重译只回写相同游戏、时间和原文的待重译原句',async t=>{
 const f=fixture(t);oldData(f.db);
 f.db.exec("UPDATE examples SET game_id='g' WHERE id=1");
 for(const [game,at] of [['other',123],['g',124]])f.db.prepare('INSERT INTO examples(word_id,text,game_id,translation,original) VALUES(20,?,?,?,?)')
  .run(source,game,mixed,JSON.stringify({translationSource:'machine',readAt:at}));
 const db=f.reopen(),{HistoryTranslations}=require('../services/history-view.cjs');
 const service=new HistoryTranslations(f.dir,async()=>answer);
 assert.equal((await service.ensure(1)).text,answer);
 assert.equal(db.prepare('SELECT translation FROM examples WHERE id=1').get().translation,answer);
 assert.equal(db.prepare("SELECT count(*) n FROM examples WHERE json_extract(original,'$.translationPending')").get().n,2);
 assert.equal(JSON.parse(db.prepare('SELECT original FROM reading_events WHERE id=1').get().original).translationPending,undefined);
});
test('单词详情只为显示的原句重译，迟到的结果不会写到另一个词上',async t=>{
 let chromium;
 try{({chromium}=require('./helpers/playwright.cjs'));}catch{return t.skip('playwright-core unavailable');}
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({reducedMotion:'reduce'});
  await page.route('**/*',route=>{
   const file=new URL(route.request().url()).pathname.slice(1);
   if(!file)return route.fulfill({contentType:'text/html',body:'<main></main>'});
   if(!['detail-collect.js','example-ruby.js','gsap-loader.js'].includes(file))return route.abort();
   return route.fulfill({contentType:'text/javascript',path:path.join(__dirname,'..','web',file)});
  });
  await page.goto('https://learning.test/');
  const result=await page.evaluate(async()=>{
   const {mountWords}=await import('./detail-collect.js');
   const words=[{id:1,spelling:'昼',first:{text:'昼だ',translation:'白天'}},
    {id:2,spelling:'夜',first:{text:'夜だ',pendingExampleId:6}}];
   const calls=[];let finish;
   const stop=mountWords(document.querySelector('main'),{words,scope:'all',esc:String,state:{},
    translateExample:id=>{calls.push(id);return new Promise(resolve=>{finish=resolve;});}});
   const before=calls.length;
   const select=id=>document.querySelector('[data-id="'+id+'"]').click();
   const shown=()=>document.querySelector('.esr-tr:not([hidden])')?.textContent;
   select(2);select(1);
   finish?.({text:'夜晚'});await Promise.resolve();
   const other=shown();
   select(2);const current=shown();
   stop();return {before,calls,other,current};
  });
  assert.deepEqual(result,{before:0,calls:[6],other:'白天',current:'夜晚'});
 }finally{await browser.close();}
});
