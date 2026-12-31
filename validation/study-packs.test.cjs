// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The downloadable study dictionaries, over a real local server and the shipped download, unpack and lookup code. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {root,study,packsLib,RuntimePacks,privateKey,keys,english,korean,chinese,rig}=require('./helpers/study-packs.cjs');
const tool=require('../tools/study-dictionary-pack.cjs');

test('nothing downloads by itself; after one download issue, running, 먹었어요 and 銀行 are looked up without a restart',async t=>{
  const r=await rig(t,{en:english(),ko:korean(),zh:chinese()});
  const before=r.word('issue','en');
  assert.equal(before.dictionaryMissing,true);assert.deepEqual(before.entries,[]);
  assert.deepEqual([r.state('en').state,r.state('en').ready,r.serve.ranges.length],['missing',false,0]);
  assert.ok(r.state('en').size>0);
  assert.equal(packsLib.download(r.packs,'en-US').dictionaries[0].state,'downloading');
  packsLib.download(r.packs,'ko');packsLib.download(r.packs,'zh-Hant');
  assert.equal(r.state('zh').stage,'queued','asked for while another one downloads: it waits, it is not forgotten');
  await r.settle();
  assert.deepEqual(['en','ko','zh'].map(l=>[r.state(l).state,r.state(l).version]),Array(3).fill(['installed','1.0.0']));
  const issue=r.word('issue','en');
  assert.equal(issue.dictionaryMissing,undefined);assert.match(issue.entries[0].definitions[0],/问题 · an important question/);
  const running=r.word('running','en');
  assert.deepEqual([running.morphology.base,running.entries[0].definitions[0]],['run','move fast']);
  assert.deepEqual([r.word('먹었어요','ko').morphology.base,r.word('먹었어요','ko').entries[0].definitions[0]],['먹다','吃']);
  assert.deepEqual([r.word('銀行','zh').reading,r.word('银行','zh').entries[0].definitions[0]],['yín háng','bank']);
  assert.ok(fs.existsSync(path.join(study.folder(r.home,'zh'),'NOTICES.txt')),'the licences are kept beside the data');
});
test('a word the installed dictionary does not have is not reported as a missing dictionary',async t=>{
  const r=await rig(t,{en:english()});packsLib.download(r.packs,'en');await r.settle();
  assert.equal(r.word('qwertyuiop','en').dictionaryMissing,undefined);
  assert.equal(r.word('먹다','ko').dictionaryMissing,true);
});
test('a download cut half way says so, keeps what arrived and carries on from there',async t=>{
  const r=await rig(t,{en:english()}),size=r.state('en').size;r.serve.cut=Math.floor(size/2);
  packsLib.download(r.packs,'en');await r.settle();
  assert.deepEqual([r.state('en').state,r.state('en').reason],['failed','network']);
  assert.ok(fs.existsSync(path.join(r.home,'runtime-study-en.zip.part')));
  r.serve.cut=Infinity;r.serve.ranges.length=0;
  /* a new process: only what is on disk is left */
  const again=new RuntimePacks(r.home);again.studyKeys=keys;packsLib.download(again,'en');while(again.running)await again.running;
  assert.equal(packsLib.describe(again,'en').state,'installed');
  assert.ok(r.serve.ranges.length&&r.serve.ranges.every(from=>from>0),'the finished half is not asked for again: '+r.serve.ranges);
  assert.ok(r.word('issue','en').entries.length);
});
test('a wrong signature, a foreign key and changed bytes are refused, and the dictionary already there keeps answering',async t=>{
  const r=await rig(t,{en:english()});packsLib.download(r.packs,'en');await r.settle();
  const kept=()=>{assert.match(r.word('issue','en').entries[0].definitions[0],/an important question/);assert.equal(r.state('en').ready,true);assert.equal(r.state('en').version,'1.0.0');};
  kept();
  const next=english('1.1.0','a newer meaning'),entries=r.publish({en:next});
  const save=change=>{const e=structuredClone(entries);change(e['study-en']);fs.writeFileSync(r.manifest,JSON.stringify({packs:e,mirrors:[]}));fs.utimesSync(r.manifest,new Date(),new Date(Date.now()+Math.random()*1e6));};
  assert.equal(r.state('en').update,true);
  r.serve.ranges.length=0;
  save(e=>{e.signature.value=Buffer.alloc(64,1).toString('base64');});packsLib.download(r.packs,'en');await r.settle();
  assert.deepEqual([r.state('en').state,r.state('en').reason],['installed','signature']);kept();
  save(e=>{e.size++;});packsLib.download(r.packs,'en');await r.settle();assert.equal(r.state('en').reason,'signature');kept();
  save(e=>{e.signature=require('../services/adapter-packs.cjs').sign(packsLib.signed('study-en',e),crypto.generateKeyPairSync('ed25519').privateKey,'m1').signature;});
  packsLib.download(r.packs,'en');await r.settle();assert.equal(r.state('en').reason,'signature');kept();
  assert.equal(r.serve.ranges.length,0,'an entry that does not verify is never requested');
  save(()=>{});
  const bad=Buffer.from(next.data);bad[bad.length>>1]^=255;r.serve.files.set('/en-1.1.0.zip',bad);
  packsLib.download(r.packs,'en');await r.settle();assert.equal(r.state('en').reason,'damaged');kept();
  r.serve.files.set('/en-1.1.0.zip',next.data);packsLib.download(r.packs,'en');await r.settle();
  assert.deepEqual([r.state('en').version,r.state('en').update,r.state('en').reason],['1.1.0',false,'']);
  assert.match(r.word('issue','en').entries[0].definitions[0],/a newer meaning/,'replaced while the old one was open');
});
test('an installed file that was cut short is offered again instead of answering nothing for good',async t=>{
  const r=await rig(t,{en:english()});packsLib.download(r.packs,'en');await r.settle();
  const file=path.join(study.folder(r.home,'en'),study.filename);fs.truncateSync(file,fs.statSync(file).size-4096);
  assert.equal(r.state('en').state,'missing');assert.equal(r.word('issue','en').dictionaryMissing,true);
  packsLib.download(r.packs,'en');await r.settle();assert.ok(r.word('issue','en').entries.length);
});
test('cancel stops one language only; delete removes an open dictionary; Japanese and unknown languages are refused',async t=>{
  const r=await rig(t,{en:english(),zh:chinese()});r.serve.slow=1;
  packsLib.download(r.packs,'en');await new Promise(done=>setTimeout(done,150));packsLib.download(r.packs,'zh');packsLib.cancel(r.packs,'en');
  assert.deepEqual([r.state('en').state,r.state('zh').state],['missing','downloading']);
  r.serve.slow=0;await r.settle();
  assert.deepEqual([r.state('en').state,r.state('zh').state],['missing','installed']);
  assert.ok(r.word('银行','zh').entries.length);packsLib.remove(r.packs,'zh');
  assert.equal(r.state('zh').state,'missing');assert.equal(fs.existsSync(study.folder(r.home,'zh')),false);assert.equal(r.word('银行','zh').dictionaryMissing,true);
  assert.throws(()=>packsLib.download(r.packs,'ja'),/STUDY_DICTIONARY_LANGUAGE/);assert.throws(()=>packsLib.remove(r.packs,'../..'),/STUDY_DICTIONARY_LANGUAGE/);
});
test('an entry without a signature is not offered, and the study packs stay out of the general component list',async t=>{
  const r=await rig(t,{});r.publish({en:english()},{signed:false});
  assert.equal(r.state('en').state,'unavailable');packsLib.download(r.packs,'en');assert.equal(r.packs.running??null,null);
  assert.deepEqual(r.packs.status().packs,[]);
});
test('the signing tool writes entries the program accepts and leaves the rest of runtime.json alone',()=>{
  const from=fs.mkdtempSync(path.join(root,'out-')),file=path.join(from,'runtime.json'),source=path.join(__dirname,'../setup/runtime.json');
  const built={};for(const [lang,p] of Object.entries({en:korean(),ko:korean(),zh:chinese()})){const name=`MeguLit-study-${lang}-v1.0.0.zip`;fs.writeFileSync(path.join(from,name),p.data);built['study-'+lang]={file:name,...p.entry};}
  fs.writeFileSync(path.join(from,'packs.json'),JSON.stringify(built));fs.copyFileSync(source,file);
  tool.entries(file,from);const wrong=crypto.generateKeyPairSync('ed25519').privateKey;
  assert.throws(()=>tool.sign(file,wrong,'m1',keys),/签名/);
  tool.sign(file,privateKey,'m1',keys);
  const now=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')),then=JSON.parse(fs.readFileSync(source,'utf8').replace(/^\uFEFF/,''));
  for(const lang of study.languages){packsLib.check('study-'+lang,now.packs['study-'+lang],keys);delete now.packs['study-'+lang];delete then.packs['study-'+lang];}
  assert.deepEqual(now,then);
});
test('every study entry shipped in setup/runtime.json is complete, and verifies once it is signed',()=>{
  const all=JSON.parse(fs.readFileSync(path.join(__dirname,'../setup/runtime.json'),'utf8').replace(/^\uFEFF/,'')).packs;
  for(const lang of study.languages){const entry=all['study-'+lang];if(!entry)continue;
    assert.match(entry.urls[0],new RegExp(`/study-dictionaries-v${entry.version}/MeguLit-study-${lang}-v${entry.version}\\.zip$`));
    if(entry.signature)packsLib.check('study-'+lang,entry);else assert.throws(()=>packsLib.check('study-'+lang,entry),/签名/);}
});
