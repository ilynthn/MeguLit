// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The "study-en", "study-ko" and "study-zh" entries of setup/runtime.json (docs/study-dictionaries.md).
     node tools/study-dictionary-pack.cjs entries <folder with packs.json and the zips>   write the entries, unsigned
     node tools/study-dictionary-pack.cjs sign                                            sign them, in place
     node tools/study-dictionary-pack.cjs check                                           verify what is there
   sign reads the private key from the file named by MEGULIT_COMPONENT_KEY (key id MEGULIT_COMPONENT_KEY_ID, m1 by default)
   and refuses a key that does not match the public key MeguLit ships. The zips do not change when they are signed.
   Nothing is uploaded here. Until an entry is signed, MeguLit does not offer that dictionary. */
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const packs = require('../core/study-packs.cjs'), {languages,folder} = require('../core/study-dictionary.cjs');
const release = 'https://github.com/ilynthn/MeguLit/releases/download/study-dictionaries-v';
const licences = {en:'Open English Wordnet (CC BY 4.0), Princeton WordNet, Chinese Open Wordnet, CMUdict, Wiktionary (CC BY-SA 4.0)',
  ko:'Korean Basic Dictionary, National Institute of Korean Language (CC BY-SA 2.0 KR)',zh:'CC-CEDICT (CC BY-SA 4.0)'};

/* The file is kept by hand, so only these lines change: one line per pack, after "runtime-dump". */
function write(file,entries) {
  const raw=fs.readFileSync(file,'utf8'),bom=raw.charCodeAt(0)===0xfeff?raw[0]:'',eol=raw.includes('\r\n')?'\r\n':'\n';
  const lines=raw.slice(bom.length).split(/\r?\n/);
  for (const [id,entry] of Object.entries(entries).reverse()) {
    const text='                  '+JSON.stringify(id)+':  '+JSON.stringify(entry),old=lines.findIndex(l=>l.trimStart().startsWith(JSON.stringify(id)+':'));
    if (old>=0) lines[old]=text+(/,\s*$/.test(lines[old])?',':'');
    else {
      const at=lines.findIndex(l=>/^\s*"runtime-dump":/.test(l));
      if (at<0) throw Error('no "runtime-dump" line to put the entries after');
      const last=!/,\s*$/.test(lines[at]);
      if (last) lines[at]+=',';
      lines.splice(at+1,0,text+(last?'':','));
    }
  }
  const out=lines.join(eol);
  JSON.parse(out);
  fs.writeFileSync(file,bom+out);
}
const read = file => JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')).packs;
function entries(file,from) {
  const built=JSON.parse(fs.readFileSync(path.join(from,'packs.json'),'utf8')),out={};
  for (const lang of languages) {
    const id=packs.idOf(lang),p=built[id],zip=fs.readFileSync(path.join(from,p.file));
    if (zip.length!==p.size || crypto.createHash('sha256').update(zip).digest('hex').toUpperCase()!==p.sha256) throw Error(p.file+' is not the file packs.json describes');
    out[id]={size:p.size,unpacked:p.unpacked,contract:p.contract,version:p.version,sha256:p.sha256,onDemand:true,hidden:true,
      dest:path.relative('.',folder('.',lang)).split(path.sep).join('/'),files:packs.files,license:licences[lang],urls:[release+p.version+'/'+p.file]};
  }
  write(file,out);
  return out;
}
function sign(file,privateKey,keyId='m1',keys) {
  const all=read(file),out={};
  for (const lang of languages) {
    const id=packs.idOf(lang),entry=all[id];
    if (!entry) throw Error('no entry for '+id);
    const {signature}=require('../services/adapter-packs.cjs').sign(packs.signed(id,entry),privateKey,keyId);
    out[id]={...entry,signature};
    packs.check(id,out[id],keys);
  }
  write(file,out);
  return out;
}
if (require.main===module) {
  const file=path.join(__dirname,'../setup/runtime.json'),[, ,command,from]=process.argv;
  if (command==='entries'&&from) entries(file,from);
  else if (command==='sign') {
    const key=process.env.MEGULIT_COMPONENT_KEY;
    if (!key) throw Error('MEGULIT_COMPONENT_KEY (path of the private key PEM) is not set');
    sign(file,crypto.createPrivateKey(fs.readFileSync(key)),process.env.MEGULIT_COMPONENT_KEY_ID||'m1');
  } else if (command!=='check') throw Error('Usage: node tools/study-dictionary-pack.cjs entries <folder> | sign | check');
  const all=read(file);
  for (const lang of languages) {
    const id=packs.idOf(lang);let state='signed';
    try { if (all[id]&&!all[id].signature) throw Error('还没签名'); packs.check(id,all[id]); } catch (error) { state=error.message; if (command!=='entries') process.exitCode=1; }
    console.log(id,all[id]?.version,all[id]?.size,state);
  }
}
module.exports={entries,sign,write};
