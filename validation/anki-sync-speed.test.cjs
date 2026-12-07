// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
process.env.MEGULIT_RELAY_BASE??='off';
/* Anki sync (docs/perf-baseline.md, anki.sync: 2.2-2.6 s for 5000 linked cards): every card ran the table setup again through
   link() -> schema(), prepared its statements again and asked anki_links on its own outside a transaction. The statements are
   now prepared once per sync and the links read in one query; statuses, reviews and links come out the same. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {AnkiSync,link}=require('../services/anki-sync.cjs');

test('a sync of many linked cards prepares a fixed number of statements and updates every card as before',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-anki-speed-'));process.env.MEGULIT_ROOT=root;
 const db=require('../services/store.cjs').openStore(root);t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});
 const add=db.prepare("INSERT INTO vocabulary(spelling,reading,definitions,status,created_at,original) VALUES(?,?,'[]',0,1,'{}')");
 const notes=[];for(let i=0;i<300;i++){const id=Number(add.run('語'+i,'ご'+i).lastInsertRowid);link(db,id,9000+i);notes.push({noteId:9000+i,word:'語'+i,reading:'ご'+i,status:i%5,reviews:[1700000000000+i,1700000000000+i]});}
 const real=db.prepare.bind(db);let prepared=0;db.prepare=sql=>{prepared++;return real(sql);};
 const result=await new AnkiSync({db,config:{},anki:{stats:async()=>notes}}).run();
 db.prepare=real;
 assert.deepEqual({linked:result.linked,reviews:result.reviews,status:result.status},{linked:300,reviews:300,status:240});
 assert.deepEqual(db.prepare('SELECT status,COUNT(*) n FROM vocabulary GROUP BY status ORDER BY status').all().map(r=>[r.status,r.n]),[[0,60],[1,60],[2,60],[3,60],[4,60]]);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM review_events').get().n,300,'one review event per new review id');
 assert.ok(prepared<=20,'statements prepared for 300 cards: '+prepared);
 /* a second sync finds every review already there */
 const again=await new AnkiSync({db,config:{},anki:{stats:async()=>notes}}).run();
 assert.deepEqual({linked:again.linked,reviews:again.reviews,status:again.status},{linked:300,reviews:0,status:0});
});
