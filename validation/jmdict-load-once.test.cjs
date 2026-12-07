// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The first line in the reader (docs/perf-baseline.md, learn.first-line: 9-15 s cold, the dictionary page's first search
   9-14 s): jmdict.json (68 MB) was parsed twice, once for the lookup index and once for the reading index, and the
   English senses (76 MB) were parsed too for a Chinese learner; all after the tokenizer's Python had started. Now the
   file is parsed once for both indexes (core/jmdict-file.cjs), the English senses only when an English card needs them,
   and the indexes are built while Python starts. Readings and cards stay what they were. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-jmdict-once-'));const previous=process.env.MEGULIT_ROOT;process.env.MEGULIT_ROOT=root;
const dir=path.join(root,'runtime','dictionaries');fs.mkdirSync(dir,{recursive:true});
const ZH=[{id:1,spellings:['言葉'],readings:['ことば'],definitions:['语言'],pos:['noun (common) (futsuumeishi)'],priority:[],re_restr:[[]],re_nokanji:[false]},
 {id:2,spellings:['箱'],readings:['はこ'],definitions:['箱子'],pos:['noun (common) (futsuumeishi)'],priority:[],re_restr:[[]],re_nokanji:[false]}];
const EN=ZH.map(e=>({...e,definitions:[e.id===1?'word':'box']}));
fs.writeFileSync(path.join(dir,'jmdict.json'),JSON.stringify(ZH));fs.writeFileSync(path.join(dir,'jmdict.english.json'),JSON.stringify(EN));
const {LocalLearning}=require('../core/learning-native.cjs');
test.after(()=>{if(previous===undefined)delete process.env.MEGULIT_ROOT;else process.env.MEGULIT_ROOT=previous;fs.rmSync(root,{recursive:true,force:true});});

/* SudachiDict's tokens for 言葉の箱 (the worker is not started) */
const TOKENS=[{surface:'言葉',base_form:'言葉',normalized:'言葉',reading:'コトバ',pos:'名詞',grammar:['名詞','普通名詞'],start:0,end:2},
 {surface:'の',base_form:'の',normalized:'の',reading:'ノ',pos:'助詞',grammar:['助詞','格助詞'],start:2,end:3},
 {surface:'箱',base_form:'箱',normalized:'箱',reading:'バコ',pos:'名詞',grammar:['名詞','普通名詞'],start:3,end:4}];
function reads(t){const counts={zh:0,en:0},real=fs.readFileSync;
 t.mock.method(fs,'readFileSync',function(file,...rest){const name=path.basename(String(file));if(name==='jmdict.json')counts.zh++;if(name==='jmdict.english.json')counts.en++;return real.call(this,file,...rest);});
 return counts;}

test('the first line parses jmdict.json once for both indexes and never the English senses for a Chinese learner',async t=>{
 const counts=reads(t);const L=new LocalLearning(root,()=>{});L.ready=async()=>{};L.raw=async()=>TOKENS.map(x=>({...x}));
 const tokens=await L.tokenize('言葉の箱');
 assert.deepEqual(counts,{zh:1,en:0});
 /* 箱 read バコ after の: the reading index (JMdict's only reading) settles it, as before */
 assert.deepEqual(tokens.map(x=>[x.surface,x.reading]),[['言葉','コトバ'],['の','ノ'],['箱','はこ']]);
 const card=await L.request('lookup_at_position',{text:'言葉の箱',position:0},'zh');
 assert.deepEqual(card.entries.map(e=>e.definitions),[['语言']]);
 assert.deepEqual(counts,{zh:1,en:0},'a Chinese card reads no English senses');
 const english=await L.request('lookup_at_position',{text:'言葉の箱',position:3},'en');
 assert.deepEqual(english.entries.map(e=>e.definitions),[['box']]);
 await L.request('lookup_at_position',{text:'言葉の箱',position:0},'en');
 assert.deepEqual(counts,{zh:1,en:1},'the English senses are read once, when an English card first needs them');
});

test('the indexes are built while the tokenizer starts, and a missing dictionary still lets it start',async t=>{
 const L=new LocalLearning(root,()=>{});L.installed=()=>true;let release;
 L.spawnWorker=function(){this.worker={};this.starting=new Promise(r=>{release=r;});return this.starting;};
 const ready=L.ready();await new Promise(r=>setImmediate(r));
 assert.ok(L.index?.has('言葉'),'the lookup index is there before the worker reports ready');
 release();await ready;
 const empty=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-jmdict-none-'));t.after(()=>fs.rmSync(empty,{recursive:true,force:true}));
 const M=new LocalLearning(empty,()=>{});M.installed=()=>true;M.load=()=>{throw Object.assign(Error('missing'),{code:'ENOENT'});};
 M.spawnWorker=function(){this.worker={};return this.starting=Promise.resolve();};
 await M.ready();
});
