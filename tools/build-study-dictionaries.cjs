// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Usage: node tools/build-study-dictionaries.cjs <pinned sources> <new study folder>
   A local pack build. The installed reader never contacts any of the publishers.
   Place the resulting folder, including its notices, under runtime/dictionaries/. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {DatabaseSync} = require('node:sqlite');
const sources = require('./study-dictionary-sources.json');
const adapters = require('./study-dictionary-import.cjs');
const {writer,filename} = require('../core/study-dictionary.cjs');

async function verify(folder,manifest=sources) {
  for (const [name,pin] of Object.entries(manifest)) {
    const file = path.join(folder,name);
    const hash = crypto.createHash('sha256');
    if (fs.statSync(file).size!==pin.size) throw Error('Unexpected byte count for '+name);
    for await (const data of fs.createReadStream(file)) hash.update(data);
    if (hash.digest('hex')!==pin.sha256) throw Error('Unexpected SHA-256 for '+name);
  }
}
function notices(input,output) {
  const text=fs.readFileSync(path.resolve(__dirname,'../THIRD-PARTY.md'),'utf8');
  const from=text.indexOf('- Open English Wordnet 2026'), to=text.indexOf('- JMdict-derived data:',from);
  if (from<0||to<0) throw Error('Missing attribution');
  fs.copyFileSync(path.join(__dirname,'study-dictionary-sources.json'),path.join(output,'sources.json'));
  fs.writeFileSync(path.join(output,'NOTICES.txt'),[
    'MeguLit offline dictionaries · indexed text, modified for lookup and pronunciation',
    'Data retains the licenses of its respective contributors. Source URLs and SHA-256 digests are in sources.json.',
    text.slice(from,to).trim(),
    'Wiktionary contributors · use language en for enwiktionary and zh for zhwiktionary. For each entry see https://{language}.wiktionary.org/wiki/{word} and https://{language}.wiktionary.org/w/index.php?title={word}&action=history for its authors.',
    'CMUdict, Open English Wordnet, Princeton WordNet, Chinese Open Wordnet',
    ...['cmu-license.txt','oewn.md','princeton.txt','cow-license.txt'].map(name=>fs.readFileSync(path.join(input,name),'utf8'))
  ].join('\n\n')+'\n');
}
async function build(input,output) {
  if (fs.existsSync(output)) throw Error('Choose an empty destination name. Existing dictionaries are not replaced.');
  await verify(input);
  fs.mkdirSync(path.dirname(output),{recursive:true});
  const staging=fs.mkdtempSync(output+'.building-');
  let complete=false;
  try {
    notices(input,staging);
    const db=new DatabaseSync(path.join(staging,filename));
    let counts;
    try {
      db.exec('PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; PRAGMA temp_store=MEMORY; BEGIN');
      const index=writer(db);
      for (const [name,load] of [
        ['oewn.zip',adapters.englishNet],['cow.tar.xz',adapters.chineseNet],
        ['enwiktionary.jsonl',adapters.englishWiktionary],['en-zh.jsonl',adapters.wiktionary],['cmudict.dict',adapters.cmu],
        ['krdict.zip',adapters.korean],['cedict.gz',adapters.cedict]
      ]) await load(path.join(input,name),index);
      index.finish();
      db.exec('COMMIT');
      if (db.prepare('PRAGMA quick_check').get().quick_check!=='ok') throw Error('Incomplete index');
      counts=Object.fromEntries(db.prepare('SELECT source,count(DISTINCT term) AS words FROM entries GROUP BY source').all().map(r=>[r.source,r.words]));
      counts.cow=db.prepare('SELECT count(*) AS n FROM equivalents').get().n;
      for (const [name,min] of Object.entries({oewn:100000,cmudict:100000,zhwiktionary:8000,enwiktionary:8000,cedict:120000,krdict:40000,cow:10000}))
        if (!(counts[name]>=min)) throw Error('Incomplete '+name+' index ('+(counts[name]||0)+')');
    } finally { db.close(); }
    fs.renameSync(staging,output);
    complete=true;
    return counts;
  } finally {
    if (!complete) fs.rmSync(staging,{recursive:true,force:true});
  }
}
if (require.main===module) {
  const [, ,input,output]=process.argv;
  if (!input||!output) throw Error('Usage: node tools/build-study-dictionaries.cjs <sources> <new study folder>');
  build(path.resolve(input),path.resolve(output)).then(counts=>console.log(JSON.stringify(counts)),error=>{
    console.error(error.message);
    process.exitCode=1;
  });
}
module.exports={build,verify};
