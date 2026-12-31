// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The downloadable English, Korean and Chinese dictionaries: runtime packs "study-en", "study-ko" and "study-zh" of
   setup/runtime.json, fetched by core/runtime-packs.cjs like every other component. What is particular to them:
   - the entry carries a maintainer signature over its hash, size and place, checked before a byte is downloaded and
     again before the files are put in place. The list of public keys is the one adapt components use (key m1).
   - they are asked for by language, and every surface (word card, dictionary page, Settings, video) reads one state. */
const fs = require('node:fs');
const path = require('node:path');
const study = require('./study-dictionary.cjs');

const schema = 'megulit.study-dictionary';
const files = [study.filename,'sources.json','NOTICES.txt','pack.json'];
const idOf = lang => 'study-'+lang;
const languageOf = id => study.languages.find(lang => idOf(lang)===id) || null;
const failure = (code,message) => Object.assign(Error(message),{code});

/* Addresses are left out: the mirrors change, the file does not. */
function signed(id,entry) {
  return {schema,id,version:entry.version,contract:entry.contract,size:entry.size,unpacked:entry.unpacked,
    sha256:entry.sha256,dest:entry.dest,files:entry.files,signature:entry.signature};
}
function check(id,entry,keys) {
  const lang=languageOf(id);
  if (!lang || entry?.dest!=='runtime/dictionaries/study/'+lang || entry.contract!==study.version ||
      !/^[A-Fa-f0-9]{64}$/.test(entry.sha256||'') || !Number.isSafeInteger(entry.size) || entry.size<=0 ||
      JSON.stringify(entry.files)!==JSON.stringify(files)) throw failure('SIGNATURE','词典清单不对');
  const packs=require('../services/adapter-packs.cjs');
  const trusted=(keys||require('../services/adapt-component-keys.json').keys).filter(k=>k.alg==='ed25519'&&!k.revoked);
  if (!packs.verifySignature(signed(id,entry),trusted).ok) throw failure('SIGNATURE','词典签名不对');
}
const installed = (root,id) => study.usable(path.join(study.folder(root,languageOf(id)),study.filename));
function installedVersion(root,id) {
  try { return String(JSON.parse(fs.readFileSync(path.join(study.folder(root,languageOf(id)),'pack.json'),'utf8')).version||''); }
  catch { return ''; }
}

const reasons = {SIGNATURE:'signature',HASH_MISMATCH:'damaged',SIZE_MISMATCH:'damaged',UNPACK:'damaged',ENOSPC:'disk',EPERM:'write',EACCES:'write',EBUSY:'write',EROFS:'write'};
/* One language as every surface shows it. */
function describe(packs,lang) {
  const id=idOf(lang),entry=packs.manifest().packs?.[id],job=packs.jobs[id],ready=packs.installed(id);
  const busy=['queued','downloading'].includes(job?.state),version=ready?installedVersion(packs.root,id):'';
  const failed=job?.state==='error';
  const state=busy?'downloading':ready?'installed':failed?'failed':entry?.signature?'missing':'unavailable';
  const total=busy&&job.total||entry?.size||0,received=busy?Math.min(job.received,total):0;
  return {language:lang,state,ready,size:entry?.size||0,unpacked:entry?.unpacked||0,version,
    update:ready&&!!entry?.signature&&!!version&&version!==entry.version,
    stage:busy?(job.state==='queued'?'queued':job.stage==='unpack'?'unpack':'download'):'',
    received,total,percent:total?Math.floor(received/total*100):0,
    reason:failed?reasons[job.code]||'network':''};
}
const known = tag => {
  const lang=require('./study-languages.cjs').base(String(tag||''));
  if (!study.languages.includes(lang)) throw Error('STUDY_DICTIONARY_LANGUAGE');
  return lang;
};
function status(packs) { return {dictionaries:study.languages.map(lang=>describe(packs,lang))}; }
function download(packs,tag) {
  const lang=known(tag);
  if (describe(packs,lang).state!=='unavailable') packs.download([idOf(lang)],{update:true});
  return status(packs);
}
function cancel(packs,tag) { packs.cancel([idOf(known(tag))]); return status(packs); }
function remove(packs,tag) { packs.uninstall(idOf(known(tag))); return status(packs); }

module.exports={schema,files,idOf,languageOf,signed,check,installed,installedVersion,describe,status,download,cancel,remove};
