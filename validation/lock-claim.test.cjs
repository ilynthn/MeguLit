// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 core/lock-claim.cjs: a lock that another process made is removed only under the claim on that one lock instance, so two
   processes that both saw it dead (or stale) remove it once and never remove the lock made right after it. Checks the claim itself
   (dead claimers, live claimers, a later lock at the same path) and the two other locks that used the same read-then-unlink pattern
   as tools/game-copies.cjs: the card wall's storage lock (services/card-wall.cjs) and the embedded-text lock in a game folder
   (services/embedded-japanese.cjs), each raced by live processes over many rounds. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Claim=require('../core/lock-claim.cjs'),Race=require('./helpers/lock-race.cjs');
const tmp=()=>fs.mkdtempSync(path.join(process.env.MEGULIT_TMP||os.tmpdir(),'lock-claim-'));
const claims=dir=>fs.readdirSync(dir).filter(n=>n.endsWith('.claim')).sort();
const CARDS=path.join(__dirname,'..','services','card-wall.cjs'),EMBEDDED=path.join(__dirname,'..','services','embedded-japanese.cjs');

test('a lock is removed once by whoever holds the claim on it; a later lock at the same path is never removed by an old reading',()=>{const d=tmp();
 try{const file=path.join(d,'x.lock');Claim.createExclusive(file,'one');const first=Claim.snapshot(file);
  assert.throws(()=>Claim.createExclusive(file,'two'),{code:'EEXIST'},'a second create fails');assert.equal(fs.readFileSync(file,'utf8'),'one');
  assert.equal(Claim.removeIf(file,first.id),true,'removed');assert.equal(Claim.removeIf(file,first.id),false,'and only once');
  Claim.createExclusive(file,'one');/* same path, same content: still another lock */
  assert.notEqual(Claim.snapshot(file).id,first.id,'a new lock at the same path is another instance');
  assert.equal(Claim.removeIf(file,first.id),false,'a taker with the old reading does not remove it');assert.equal(fs.readFileSync(file,'utf8'),'one');
  assert.deepEqual(claims(d),[],'no claim files left');}
 finally{fs.rmSync(d,{recursive:true,force:true});}});

test('a claim whose maker died is taken one level deeper, a live maker\'s claim is waited for; claim files go once the lock is gone',()=>{const d=tmp();
 try{const file=path.join(d,'x.lock');Claim.createExclusive(file,'dead owner');const s=Claim.snapshot(file),claim=file+'.'+s.id+'.claim';
  fs.writeFileSync(claim,JSON.stringify({pid:process.ppid,host:os.hostname()}));
  assert.equal(Claim.removeIf(file,s.id),false,'someone alive is working under the claim: wait');assert.ok(fs.existsSync(file));
  fs.writeFileSync(claim,JSON.stringify({pid:Race.deadPid(),host:os.hostname()}));
  assert.equal(Claim.removeIf(file,s.id,()=>false),false,'the check inside the claim says no');
  assert.deepEqual(claims(d),[path.basename(claim)],'the dead maker\'s claim stays while the lock is there (deleting it would let two in)');
  assert.equal(Claim.removeIf(file,s.id),true,'its maker is dead: taken over through the deeper claim');assert.equal(fs.existsSync(file),false);
  assert.deepEqual(claims(d),[],'and the claim files are cleaned up');
  Claim.createExclusive(file,'x');const t=Claim.snapshot(file),c=file+'.'+t.id+'.claim';
  fs.writeFileSync(c,'');const old=(Date.now()-60e3)/1000;fs.utimesSync(c,old,old);
  assert.equal(Claim.removeIf(file,t.id),true,'a claim left empty long ago counts as dead');}
 finally{fs.rmSync(d,{recursive:true,force:true});}});

test('on a volume without hard links the lock is still created exclusively',()=>{const d=tmp(),link=fs.linkSync;
 try{fs.linkSync=()=>{const e=Error('EPERM');e.code='EPERM';throw e;};const file=path.join(d,'x.lock');
  Claim.createExclusive(file,'body');assert.equal(fs.readFileSync(file,'utf8'),'body');
  assert.throws(()=>Claim.createExclusive(file,'other'),{code:'EEXIST'});assert.deepEqual(fs.readdirSync(d),['x.lock'],'no temp files left');}
 finally{fs.linkSync=link;fs.rmSync(d,{recursive:true,force:true});}});

/* before: both waiters saw the stale lock, the first removed it and made its own, the second removed that one and made its own, and two
   writers were inside the card storage at once (the marker below is made exclusively inside, so a second writer inside finds it) */
test('card wall storage: waiters that all see a stale lock never have two writers inside, many rounds (MEGULIT_STRESS=1: 300)',async t=>{const d=tmp(),root=path.join(d,'root');
 const lock=path.join(root,'data','cards','.lock'),marker=path.join(d,'inside');fs.mkdirSync(path.dirname(lock),{recursive:true});
 const w=Race.workers(6,`a=>{const fs=require('node:fs');let both=false;require(${JSON.stringify(CARDS)})._withLock(a.root,()=>{
  try{fs.writeFileSync(a.marker,'',{flag:'wx'});}catch{both=true;return;}const u=process.hrtime.bigint()+3000000n;while(process.hrtime.bigint()<u);fs.unlinkSync(a.marker);});return both;}`);
 t.after(()=>{w.close();fs.rmSync(d,{recursive:true,force:true});});
 const bad=[];const old=(Date.now()-3600e3)/1000;
 for(let i=0,n=Race.rounds(60,300);i<n;i++){fs.rmSync(marker,{force:true});fs.rmSync(lock,{force:true});fs.writeFileSync(lock,'left by a writer that died');fs.utimesSync(lock,old,old);
  const outs=await w.round({root,marker});if(outs.some(o=>o!==false))bad.push(i+': '+JSON.stringify(outs));}
 assert.deepEqual(bad,[],'rounds with two writers inside (true) or an error');});

/* before: two undo calls that both saw the dead owner removed the lock twice: the second removed the first one's fresh lock and both went on */
test('embedded text in a game folder: undo calls that all see a dead owner\'s lock, exactly one gets it, many rounds (MEGULIT_STRESS=1: 300)',async t=>{const d=tmp(),dir=path.join(d,'game');
 const lock=path.join(dir,'.megulit-embedded-lock');fs.mkdirSync(dir);
 const w=Race.workers(6,`a=>{try{require(${JSON.stringify(EMBEDDED)})._internal.acquireLock(a.dir,true);return process.pid;}catch(e){return false;}}`);
 t.after(()=>{w.close();fs.rmSync(d,{recursive:true,force:true});});
 const bad=[];let dead=Race.deadPid();
 for(let i=0,n=Race.rounds(100,300);i<n;i++){if(Race.running(dead))dead=Race.deadPid();
  fs.rmSync(lock,{recursive:true,force:true});fs.mkdirSync(lock);fs.writeFileSync(path.join(lock,'owner.json'),JSON.stringify({pid:dead,token:'old'}));
  const outs=await w.round({dir}),won=outs.filter(Boolean);let owner=null;try{owner=JSON.parse(fs.readFileSync(path.join(lock,'owner.json'),'utf8')).pid;}catch{}
  if(won.length!==1||owner!==won[0])bad.push(i+': '+JSON.stringify(outs)+' owner '+owner);}
 assert.deepEqual(bad,[],'rounds without exactly one holder named in the lock');});
