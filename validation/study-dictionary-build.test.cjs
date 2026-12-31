// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {build,verify}=require('../tools/build-study-dictionaries.cjs');
const pins=require('../tools/study-dictionary-sources.json');
const {Dictionary,filename,folder}=require('../core/study-dictionary.cjs');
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
  const dict=new Dictionary(root),file=path.join(folder(root,'ko'),filename);
  assert.deepEqual(dict.entries('ko','하늘'),[]);
  assert.equal(fs.existsSync(folder(root)),false);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,'incompatible');
  const invalid=new Dictionary(root);
  assert.deepEqual(invalid.entries('ko','하늘'),[]);
  assert.equal(fs.readFileSync(file,'utf8'),'incompatible');
  invalid.close();
  dict.close();
});
test('the supplied offline packs each keep their own sources, notices and real English, Korean and Chinese senses',
  {skip:!process.env.MEGULIT_STUDY_TEST_PACK},t=>{
    const dict=new Dictionary(process.env.MEGULIT_STUDY_TEST_PACK);
    t.after(()=>dict.close());
    const credits={en:['Open English Wordnet','CMUdict','Chinese Open Wordnet','Wiktionary','Princeton','creativecommons.org/licenses/by-sa/4.0'],
      ko:['National Institute of Korean Language','creativecommons.org/licenses/by-sa/2.0/kr'],zh:['CC-CEDICT','creativecommons.org/licenses/by-sa/4.0']};
    const seen={};
    for(const [lang,names] of Object.entries(credits)){
      const dir=folder(process.env.MEGULIT_STUDY_TEST_PACK,lang),notices=fs.readFileSync(path.join(dir,'NOTICES.txt'),'utf8');
      for(const name of names)assert.ok(notices.includes(name),lang+' '+name);
      Object.assign(seen,JSON.parse(fs.readFileSync(path.join(dir,'sources.json'),'utf8')));
    }
    assert.deepEqual(Object.keys(seen).sort(),Object.keys(pins).sort());
    for(const [name,pin] of Object.entries(seen))assert.deepEqual(pin,pins[name]);
    assert.ok(dict.forms('en','went').some(r=>r.lemma==='go'));
    assert.ok(dict.entries('en','went').some(r=>r.phones));
    assert.ok(dict.entries('en','run').some(r=>r.definitions?.some(s=>dict.equivalents(s.ili).includes('奔跑'))));
    assert.ok(dict.entries('ko','먹다').some(r=>r.source==='krdict'&&r.definitions?.length));
    assert.ok(dict.entries('zh','银行').some(r=>r.traditional==='銀行'));
  });
