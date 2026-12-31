// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Usage: node tools/build-study-dictionaries.cjs <pinned sources> <new study folder> [version]
   Builds one pack per language: <new study folder>/<en|ko|zh>/ with the index, the sources and licences it was made
   from, and pack.json. Runs in the cloud (docs/study-dictionaries.md); the installed reader never contacts any of the
   publishers. The result can be placed as it is under runtime/dictionaries/study/. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {DatabaseSync} = require('node:sqlite');
const sources = require('./study-dictionary-sources.json');
const adapters = require('./study-dictionary-import.cjs');
const {writer,filename,version:contract} = require('../core/study-dictionary.cjs');

async function verify(folder,manifest=sources) {
  for (const [name,pin] of Object.entries(manifest)) {
    const file = path.join(folder,name);
    const hash = crypto.createHash('sha256');
    if (fs.statSync(file).size!==pin.size) throw Error('Unexpected byte count for '+name);
    for await (const data of fs.createReadStream(file)) hash.update(data);
    if (hash.digest('hex')!==pin.sha256) throw Error('Unexpected SHA-256 for '+name);
  }
}
/* What goes into each pack: its inputs, the THIRD-PARTY.md entries it needs, its licence texts, and the fewest
   words per source that still make a complete index. */
const packs = {
  en:{name:'English',load:[['oewn.zip','englishNet'],['cow.tar.xz','chineseNet'],['enwiktionary.jsonl','englishWiktionary'],
      ['en-zh.jsonl','wiktionary'],['cmudict.dict','cmu']],
    credits:['Open English Wordnet','CMUdict','Chinese Open Wordnet','Chinese Wiktionary'],
    licenses:['oewn.md','princeton.txt','cow-license.txt','cmu-license.txt'],
    least:{common:2500,oewn:100000,cmudict:100000,zhwiktionary:8000,enwiktionary:8000,cow:10000}},
  ko:{name:'Korean',load:[['krdict.zip','korean']],credits:['Korean Basic Dictionary'],licenses:[],least:{krdict:40000}},
  zh:{name:'Chinese',load:[['cedict.gz','cedict']],credits:['CC-CEDICT'],licenses:[],least:{cedict:120000}}
};
function credit(text,name) {
  const line=text.split(/\r?\n/).find(row=>row.startsWith('- '+name));
  if (!line) throw Error('Missing attribution for '+name);
  return line;
}
/* CC BY-SA asks for the licence itself or its address with every copy, so each pack is complete on its own. */
function notices(lang,input,output) {
  const text=fs.readFileSync(path.resolve(__dirname,'../THIRD-PARTY.md'),'utf8'),pack=packs[lang];
  const own=[...pack.load.map(([name])=>name),...pack.licenses];
  fs.writeFileSync(path.join(output,'sources.json'),
    JSON.stringify(Object.fromEntries(own.map(name=>[name,sources[name]])),null,2)+'\n');
  fs.writeFileSync(path.join(output,'NOTICES.txt'),[
    'MeguLit '+pack.name+' dictionary · indexed text, modified for lookup and pronunciation',
    'Data retains the licenses of its respective contributors. Source URLs and SHA-256 digests are in sources.json.',
    'The index is adapted material: headwords, senses and readings were selected, converted and joined by MeguLit. '+
      'Parts taken from CC BY-SA sources stay under CC BY-SA, and so does any adaptation of them. '+
      'The data comes without any warranty from its contributors or from MeguLit.',
    ...pack.credits.map(name=>credit(text,name)),
    ...(lang==='en'?['MeguLit common word list · short Chinese and Japanese glosses written by the MeguLit contributors, GPL-3.0-or-later. Lookup source "common". Which words count as common was read from FrequencyWords by Hermit Dave (https://github.com/hermitdave/FrequencyWords, CC BY-SA 4.0, counted from OpenSubtitles 2018); none of its text or numbers are included.']:[]),
    ...(lang==='zh'?[]:['Chinese glosses were converted to simplified characters with '+credit(text,'[opencc-js').slice(2)]),
    ...(lang==='en'?['Wiktionary contributors · use language en for enwiktionary and zh for zhwiktionary. For each entry see https://{language}.wiktionary.org/wiki/{word} and https://{language}.wiktionary.org/w/index.php?title={word}&action=history for its authors.']:[]),
    ...pack.licenses.map(name=>'==== '+name+' ====\n\n'+fs.readFileSync(path.join(input,name),'utf8').trim())
  ].join('\n\n')+'\n');
}
const own = name => fs.readFileSync(path.join(__dirname,name),'utf8');
async function index(lang,input,output) {
  const pack=packs[lang],db=new DatabaseSync(path.join(output,filename));
  try {
    db.exec('PRAGMA page_size=4096; PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; PRAGMA temp_store=MEMORY; BEGIN');
    const rows=writer(db);
    for (const [name,adapter] of pack.load) await adapters[adapter](path.join(input,name),rows);
    if (lang==='en') adapters.common(rows,own('study-common-en.jsonl'),own('study-common-en-forms.jsonl'));
    rows.finish();
    db.exec('COMMIT; VACUUM');
    if (db.prepare('PRAGMA quick_check').get().quick_check!=='ok') throw Error('Incomplete index');
    const counts=Object.fromEntries(db.prepare('SELECT source,count(DISTINCT term) AS words FROM terms JOIN entries ON entries.id=terms.entry GROUP BY source').all().map(r=>[r.source,r.words]));
    if (lang==='en') counts.cow=db.prepare('SELECT count(*) AS n FROM equivalents').get().n;
    for (const [name,min] of Object.entries(pack.least))
      if (!(counts[name]>=min)) throw Error('Incomplete '+name+' index ('+(counts[name]||0)+')');
    return counts;
  } finally { db.close(); }
}
async function build(input,output,version='1.0.0') {
  if (fs.existsSync(output)) throw Error('Choose an empty destination name. Existing dictionaries are not replaced.');
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Version is x.y.z');
  await verify(input);
  fs.mkdirSync(path.dirname(output),{recursive:true});
  const staging=fs.mkdtempSync(output+'.building-');
  let complete=false;
  try {
    const counts={};
    for (const lang of Object.keys(packs)) {
      const folder=path.join(staging,lang);
      fs.mkdirSync(folder);
      notices(lang,input,folder);
      counts[lang]=await index(lang,input,folder);
      fs.writeFileSync(path.join(folder,'pack.json'),JSON.stringify({pack:'study-'+lang,version,contract,words:counts[lang]})+'\n');
    }
    fs.renameSync(staging,output);
    complete=true;
    return counts;
  } finally {
    if (!complete) fs.rmSync(staging,{recursive:true,force:true});
  }
}
if (require.main===module) {
  const [, ,input,output,version]=process.argv;
  if (!input||!output) throw Error('Usage: node tools/build-study-dictionaries.cjs <sources> <new study folder> [version]');
  build(path.resolve(input),path.resolve(output),version).then(counts=>console.log(JSON.stringify(counts)),error=>{
    console.error(error.message);
    process.exitCode=1;
  });
}
module.exports={build,verify,packs};
