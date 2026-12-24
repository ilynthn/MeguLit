process.env.MEGULIT_RELAY_BASE??='off';/* tests never reach the real relay */
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A word goes to the cloud as one record and the newer record wins. Saving a sentence on one PC made its record the newer one, and the
   level it still had there replaced the level set on the other PC: a word marked as known went back to new on both. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{pathToFileURL}=require('node:url'),{DatabaseSync}=require('node:sqlite');
const account=require('../services/account.cjs'),{openStore}=require('../services/store.cjs'),{saveWord}=require('../services/learning-insights.cjs'),{deleteWord}=require('../services/bridge.cjs');
const relayDir=path.join(__dirname,'..','relay'),load=()=>import(pathToFileURL(path.join(relayDir,'src','accounts.js')).href);
function relay(){
 const db=new DatabaseSync(':memory:'),mails=[];db.exec(fs.readFileSync(path.join(relayDir,'migrations','0005_accounts.sql'),'utf8'));
 const stmt=(sql,args=[])=>({bind:(...a)=>stmt(sql,a),first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>({success:true,meta:{changes:Number(db.prepare(sql).run(...args).changes)}})});
 const env={DB:{prepare:sql=>stmt(sql),batch:async list=>{for(const s of list)await s.run();}},HASH_SALT:'salt',RESEND_API_KEY:'re_test',fetch:async(url,init)=>{mails.push(JSON.parse(init.body));return new Response('{"id":"x"}');}};
 return {env,code:()=>/(\d{6})/.exec(mails.at(-1).text)[1]};
}
const HON={id:7,spellings:['本'],readings:['ほん'],definitions:['book']};
/* two PCs of one account that both have 本 */
async function twoPcs(t,status=0){
 const r=relay(),clock={now:Date.parse('2026-11-10T04:00:00Z')},pcs=[];
 for(let i=0;i<2;i++){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-sync-status-'));const db=openStore(root);t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});
  let online=true,answer=null;const fetcher=async(url,init)=>{if(!online)throw Error('offline');
   const put=answer&&init?.method==='PUT';if(put&&answer.refused)return new Response('{"ok":false,"error":"RATE_LIMITED"}',{status:answer.refused});
   const said=await (await load()).handleAccounts(new Request(url,init),r.env,new Date(clock.now));if(!put)return said;
   if(!answer.body)throw Error('offline');return new Response(answer.body,{status:answer.status});};
  const a=new account.Account(root,{env:{MEGULIT_RELAY_BASE:'https://relay.test'},fetch:fetcher,vault:(action,value)=>value,now:()=>clock.now,openDb:()=>({exec:sql=>db.exec(sql),prepare:sql=>db.prepare(sql),close(){}})});
  const run=fn=>fn(db);
  const tick=()=>{clock.now+=1000;};
  pcs.push({a,run,sync:async()=>{tick();return a.sync({only:['words']});},
   /* notices what changed, but does not reach the cloud */
   offline:async()=>{tick();online=false;try{await assert.rejects(a.sync({only:['words']}));}finally{online=true;}},
   /* the upload fails: refused by the cloud, or taken by it while the answer does not arrive, is cut off, or is one of a proxy */
   failing:async how=>{tick();answer=how;try{await assert.rejects(a.sync({only:['words']}));}finally{answer=null;}},
   mark:n=>{tick();run(db=>saveWord(db,HON,null,{status:n}));},read:text=>{tick();run(db=>saveWord(db,HON,{text}));},drop:()=>{tick();run(db=>deleteWord(db,7));},
   status:()=>run(db=>db.prepare('SELECT status FROM vocabulary WHERE id=7').get()?.status),lines:()=>run(db=>db.prepare('SELECT text FROM examples ORDER BY text').all().map(e=>e.text))});
 }
 const [A,B]=pcs;A.mark(status);
 for(const pc of pcs){clock.now+=61000;await pc.a.requestCode('megumin@example.com');await pc.a.verify('megumin@example.com',r.code());}
 await A.sync();await B.sync();assert.equal(B.status(),status);
 return {A,B,settle:async(first,second)=>{for(let i=0;i<2;i++){await first.sync();await second.sync();}}};
}
const both=(A,B,status,lines)=>assert.deepEqual([A.status(),B.status(),A.lines(),B.lines()],[status,status,lines,lines]);

test('a level set on one PC stays when the other one only saves a sentence',async t=>{
 for(const [from,to] of [[0,4],[4,1]])await t.test(from+' → '+to,async t=>{
  // already in the cloud when the other PC saves the sentence
  {const {A,B,settle}=await twoPcs(t,from);A.mark(to);await A.sync();B.read('本を読む。');await settle(B,A);both(A,B,to,['本を読む。']);}
  // the sentence gets to the cloud first
  {const {A,B,settle}=await twoPcs(t,from);A.mark(to);B.read('本を読む。');await settle(B,A);both(A,B,to,['本を読む。']);}
 });
});
test('a level set on the other PC arrives when this one only saves a sentence',async t=>{
 const {A,B,settle}=await twoPcs(t);
 A.mark(4);await A.sync();await B.sync();B.mark(2);await B.sync();
 A.read('本を読む。');await settle(A,B);both(A,B,2,['本を読む。']);
});
test('a level set while offline stays when the other PC saves a sentence later',async t=>{
 const {A,B,settle}=await twoPcs(t);
 B.mark(4);await B.offline();A.read('本を読む。');await A.sync();await settle(B,A);both(A,B,4,['本を読む。']);
});
test('the newer level wins, as before, when a PC was offline',async t=>{
 const {A,B,settle}=await twoPcs(t);
 B.mark(2);await B.offline();A.mark(4);await A.sync();await settle(B,A);both(A,B,4,[]);
});
test('the PC that syncs last wins, as before, when both PCs set a level',async t=>{
 const {A,B,settle}=await twoPcs(t);
 A.mark(4);B.mark(2);await settle(A,B);both(A,B,2,[]);
 B.mark(1);A.mark(3);await settle(B,A);both(A,B,3,[]);
 // and one after the other
 A.mark(4);await settle(A,B);both(A,B,4,[]);B.mark(0);await settle(B,A);both(A,B,0,[]);
});
test('a word synced by an older version keeps its level too',async t=>{
 const {A,B,settle}=await twoPcs(t);
 for(const pc of [A,B])pc.run(db=>db.exec('DROP TABLE account_word_status'));
 await A.sync();await B.sync();A.mark(4);await A.sync();B.read('本を読む。');await settle(B,A);both(A,B,4,['本を読む。']);
});
test('a level set back after an upload without an answer is not lost',async t=>{
 for(const how of [{},{body:'{"ok":tr',status:200},{body:'bad gateway',status:502}]){
  const {A,B,settle}=await twoPcs(t);
  A.mark(4);await A.failing(how);A.mark(0);await settle(A,B);both(A,B,0,[]);
 }
});
test('a level the cloud refused to take is kept for the next sync',async t=>{
 const {A,B,settle}=await twoPcs(t);
 A.mark(4);await A.failing({refused:429});B.read('本を読む。');await settle(B,A);both(A,B,4,['本を読む。']);
});
test('two words with one spelling and reading do not bring an older level back',async t=>{
 const {A,B,settle}=await twoPcs(t,4);
 A.run(db=>saveWord(db,{...HON,id:8,definitions:['origin']},null,{status:4}));await settle(A,B);
 B.mark(1);await settle(B,A);B.read('本を読む。');await settle(B,A);
 assert.deepEqual([B.status(),B.lines()],[1,['本を読む。']]);
});
test('a level an older version could not send yet is not lost',async t=>{
 const {A,B,settle}=await twoPcs(t);
 B.read('本を読む。');await B.sync();A.mark(4);await A.offline();
 A.run(db=>db.exec('DROP TABLE account_word_status'));
 await settle(A,B);both(A,B,4,['本を読む。']);
});
test('only words are kept in the table of levels',async t=>{
 const {A}=await twoPcs(t);await A.a.sync();
 assert.deepEqual(A.run(db=>db.prepare('SELECT status FROM account_word_status').all().map(r=>r.status)),[0]);
 assert.ok(A.run(db=>db.prepare("SELECT COUNT(DISTINCT kind) n FROM account_sync WHERE hash!='' AND kind!='words'").get().n)>0);
});
test('a word deleted and saved again starts over',async t=>{
 const {A,B,settle}=await twoPcs(t,4);
 A.drop();await settle(A,B);assert.deepEqual([A.status(),B.status()],[undefined,undefined]);
 A.mark(0);await settle(A,B);both(A,B,0,[]);
 A.mark(3);await A.sync();B.read('本を読む。');await settle(B,A);both(A,B,3,['本を読む。']);
 // saved again on both PCs, on one of them at the level it had
 A.drop();await settle(A,B);A.mark(2);await A.sync();B.mark(3);await settle(B,A);both(A,B,3,[]);
 A.drop();await settle(A,B);B.mark(2);await B.sync();A.mark(3);await settle(A,B);both(A,B,3,[]);
 // deleted offline while the other PC sets a level
 A.drop();await settle(A,B);A.mark(0);await settle(A,B);B.mark(4);await B.sync();A.drop();await A.offline();A.mark(0);await settle(A,B);both(A,B,0,[]);
});
