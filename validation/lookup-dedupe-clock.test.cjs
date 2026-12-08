// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Clock assumption (docs/assumptions-audit.md「时钟与平台」): the 2-second window that keeps one lookup of a word in a book from
   being counted twice (#1909) took every event at or after now-2 s as recent, events stamped in the future included. When the
   wall clock is set back (a manual change, a large NTP correction), every
   lookup of that word in that book was dropped until the clock caught up with the old stamps: the reading statistics and the
   unknown-word list lost them. A window is now-2 s to now; the 2-second rule itself is unchanged. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {openStore}=require('../services/store.cjs');
const {recordLookupInStore}=require('../services/unknown-words.cjs');

function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-lookup-clock-'));const db=openStore(root);
 t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});
 db.prepare("INSERT INTO novels(id,title,local_path,languages,added_at) VALUES('novel-aaaaaaaaaaaaaaaa','図書館の本','book.epub','ja',1)").run();
 const rows=()=>db.prepare("SELECT COUNT(*) n FROM lookup_events WHERE surface='図書館'").get().n;
 const look=()=>recordLookupInStore(db,root,{bookId:'novel-aaaaaaaaaaaaaaaa',bookTitle:'図書館の本',surface:'図書館'});
 return {rows,look};
}

test('the clock set back an hour: lookups 3 s apart on the new clock still count', t => {
 const {rows,look}=fixture(t);let clock=1_800_000_000_000;t.mock.method(Date,'now',()=>clock);
 look();assert.equal(rows(),1);
 clock-=3600_000;look();assert.equal(rows(),2,'the first lookup after the clock went back');
 clock+=3000;look();assert.equal(rows(),3,'3 s later on the new clock');
 clock+=3000;look();assert.equal(rows(),4);
});

test('the 2-second window is unchanged on a steady clock (#1909)', t => {
 const {rows,look}=fixture(t);let clock=1000999;t.mock.method(Date,'now',()=>clock);
 look();assert.equal(rows(),1);
 clock=1002400;look();assert.equal(rows(),1,'1.4 s later, across two whole seconds: still one');
 clock=1003100;look();assert.equal(rows(),2,'after 2 s: a new lookup');
 for(let step=0;step<20;step++){const before=rows();clock+=500;look();clock+=2500;look();assert.equal(rows(),before+1,'a repeat within 0.5 s is dropped, one 2.5 s later counts... once per 3 s');}
});
