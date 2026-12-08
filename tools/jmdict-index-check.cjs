// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Builds the dictionary index (core/jmdict-index.cjs) of a dictionaries folder into a temp file and checks that every answer
   it gives is the one the JSON path gives: every lookup key, every entry, every English entry, every reading list.
     node tools/jmdict-index-check.cjs <folder with jmdict.json [and jmdict.english.json]> */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const dir=path.resolve(process.argv[2]||'');if(!fs.existsSync(path.join(dir,'jmdict.json')))throw Error('usage: node tools/jmdict-index-check.cjs <dictionaries folder>');
const J=require('../core/jmdict-index.cjs'),{readingIndex}=require('../core/reading.cjs');
const files=J.sourceFiles(dir),out=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'megulit-jmdict-check-')),'index.sqlite');
let t=performance.now();J.build(files,out);const buildMs=performance.now()-t;
const v=J.openFile(out,files);
const zh=JSON.parse(fs.readFileSync(files.zh,'utf8')),keys=new Map(),byId=new Map();
for(const e of zh){byId.set(e.id,e);for(const k of J.lookupKeys(e)){const l=keys.get(k)||[];l.push(e.id);keys.set(k,l);}}
const bad={keys:0,entries:0,english:0,readings:0};const same=(a,b)=>{try{assert.deepStrictEqual(a,b);return true;}catch{return false;}};
for(const [k,ids] of keys)if(!same(v.keys.get(k),ids))bad.keys++;
for(const [id,e] of byId)if(!same(v.entries.get(id),e))bad.entries++;
let en=0;if(fs.existsSync(files.en)){const m=new Map();for(const e of JSON.parse(fs.readFileSync(files.en,'utf8')))m.set(e.id,e);en=m.size;for(const [id,e] of m)if(!same(v.english.get(id),e))bad.english++;}
const r=readingIndex(zh);for(const [s,list] of r){const got=v.readings.get(s);if(!got||!same([...got],[...list])||!same([...got.headed],[...list.headed])||!same(got.attested&&[...got.attested],list.attested&&[...list.attested]))bad.readings++;}
for(const probe of ['存在しない語','',null,123])if(v.keys.get(probe)!==keys.get(probe))bad.keys++;
console.log(JSON.stringify({buildMs:Math.round(buildMs),sizeMB:+(fs.statSync(out).size/1e6).toFixed(1),keys:keys.size,entries:byId.size,english:en,readings:r.size,mismatches:bad}));
v.close();fs.rmSync(path.dirname(out),{recursive:true,force:true});
if(Object.values(bad).some(Boolean))process.exitCode=1;
