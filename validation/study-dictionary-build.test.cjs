// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {build,verify}=require('../tools/build-study-dictionaries.cjs');
const pins=require('../tools/study-dictionary-sources.json');
const {Dictionary,filename}=require('../core/study-dictionary.cjs');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'offline-dictionary-'));
test.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:4}));
test('offline dictionary builds reject changed inputs before staging or replacing a dictionary',async()=>{
  const valid=Buffer.from('pinned');
  const file=path.join(root,'sample');
  const source={sample:{size:valid.length,sha256:crypto.createHash('sha256').update(valid).digest('hex')}};
  fs.writeFileSync(file,valid);
  await verify(root,source);
  fs.writeFileSync(file,'edited');
  await assert.rejects(verify(root,source),/SHA-256/);
  fs.writeFileSync(file,'short');
  await assert.rejects(verify(root,source),/byte count/);
  const old=path.join(root,'installed'),destination=path.join(root,'proposed');
  fs.mkdirSync(old);
  fs.writeFileSync(path.join(old,filename),'previous');
  await assert.rejects(build(root,old),/not replaced/);
  assert.equal(fs.readFileSync(path.join(old,filename),'utf8'),'previous');
  await assert.rejects(build(root,destination),/ENOENT/);
  assert.deepEqual(fs.readdirSync(root).sort(),['installed','sample']);
});
test('every data and licence source is pinned with its publisher URL, length and checksum',()=>{
  for(const [name,pin] of Object.entries(pins)){
    assert.equal(path.basename(name),name);
    assert.equal(new URL(pin.url).protocol,'https:');
    assert.ok(Number.isSafeInteger(pin.size)&&pin.size>0);
    assert.match(pin.sha256,/^[a-f0-9]{64}$/);
  }
});
test('an absent or incompatible index is read-only and does not prevent personal dictionary lookup',()=>{
  const dict=new Dictionary(root);
  assert.deepEqual(dict.entries('en','word'),[]);
  assert.equal(fs.existsSync(dict.file),false);
  fs.mkdirSync(path.dirname(dict.file),{recursive:true});
  fs.writeFileSync(dict.file,'incompatible');
  const invalid=new Dictionary(root);
  assert.deepEqual(invalid.entries('ko','하늘'),[]);
  assert.equal(fs.readFileSync(dict.file,'utf8'),'incompatible');
  invalid.close();
  dict.close();
});
test('the supplied offline pack retains its notices and real English, Korean and Chinese senses',
  {skip:!process.env.MEGULIT_STUDY_TEST_PACK},t=>{
    const dict=new Dictionary(process.env.MEGULIT_STUDY_TEST_PACK);
    t.after(()=>dict.close());
    const folder=path.dirname(dict.file);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(folder,'sources.json'),'utf8')),pins);
    const notices=fs.readFileSync(path.join(folder,'NOTICES.txt'),'utf8');
    for(const name of ['Wordnet','CMUdict','Wiktionary','CC-CEDICT','Korean'])assert.ok(notices.includes(name),name);
    assert.ok(dict.forms('en','went').some(r=>r.lemma==='go'));
    assert.ok(dict.entries('en','went').some(r=>r.phones));
    assert.ok(dict.entries('en','run').some(r=>r.definitions?.some(s=>dict.equivalents(s.ili).includes('奔跑'))));
    assert.ok(dict.entries('ko','먹다').some(r=>r.source==='krdict'&&r.definitions?.length));
    assert.ok(dict.entries('zh','银行').some(r=>r.traditional==='銀行'));
  });
