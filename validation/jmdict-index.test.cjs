// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The dictionary index (core/jmdict-index.cjs; docs/perf-baseline.md, learn.first-line 3.5 s -> 0.4 s cold): with an index
   built from the dictionary on disk, the first line reads no JSON, and every answer — lookup keys, entries, English
   entries, reading lists, the tokens and cards made from them — is the one the JSON path gives. A stale, unreadable or
   failing index is never used: the JSON path answers instead. (tools/jmdict-index-check.cjs runs the same comparison over the
   real 68 MB dictionary: 0 differences in 463823 keys, 218057 entries, 218057 English entries, 225948 reading lists.) */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-jmdict-index-'));const previous=process.env.MEGULIT_ROOT;process.env.MEGULIT_ROOT=root;
const dir=path.join(root,'runtime','dictionaries');fs.mkdirSync(dir,{recursive:true});
test.after(()=>{try{require('../core/jmdict-index.cjs').close();}catch{}if(previous===undefined)delete process.env.MEGULIT_ROOT;else process.env.MEGULIT_ROOT=previous;fs.rmSync(root,{recursive:true,force:true,maxRetries:5});});
const E=(id,spellings,readings,extra={})=>({id,spellings,readings,definitions:['释义'+id],pos:['noun (common) (futsuumeishi)'],priority:[],re_restr:readings.map(()=>[]),re_nokanji:readings.map(()=>false),freq_rank:id,...extra});
const ZH=[E(1,['言葉'],['ことば']),E(2,['箱'],['はこ']),E(3,['上'],['うえ','かみ','じょう'],{re_restr:[[],['上'],['上']],re_nokanji:[false,true,false]}),
 E(4,['下る','降る'],['くだる']),E(5,['降る'],['ふる']),E(6,[],['ねえ']),E(7,['ねえ'],['ねえ']),E(8,['日'],['ひ','にち']),E(8,['日'],['か']),/* a repeated id: the last one wins */
 E(9,['明日'],['あした','あす'])];
const EN=ZH.map(e=>({...e,definitions:['def '+e.id]}));
fs.writeFileSync(path.join(dir,'jmdict.json'),JSON.stringify(ZH));fs.writeFileSync(path.join(dir,'jmdict.english.json'),JSON.stringify(EN));
const {LocalLearning}=require('../core/learning-native.cjs');
const TOKENS=[{surface:'言葉',base_form:'言葉',normalized:'言葉',reading:'コトバ',pos:'名詞',grammar:['名詞','普通名詞'],start:0,end:2},
 {surface:'の',base_form:'の',normalized:'の',reading:'ノ',pos:'助詞',grammar:['助詞','格助詞'],start:2,end:3},
 {surface:'箱',base_form:'箱',normalized:'箱',reading:'バコ',pos:'名詞',grammar:['名詞','普通名詞'],start:3,end:4}];
const fresh=()=>{const L=new LocalLearning(root,()=>{});L.ready=async()=>{};L.raw=async()=>TOKENS.map(x=>({...x}));L.readings=require('../core/reading.cjs').createReadingResolver();return L;};
async function answers(L){
 const tokens=await L.tokenize('言葉の箱');const zh=await L.request('lookup_at_position',{text:'言葉の箱',position:0},'zh'),en=await L.request('lookup_at_position',{text:'言葉の箱',position:3},'en');
 L.load();const keys=[...new Set(ZH.flatMap(e=>[...e.spellings,...e.readings])),'無い語'];
 return {tokens:tokens.map(t=>[t.surface,t.reading,t.readingSource]),zh,en,keys:keys.map(k=>L.index.get(k)),has:keys.map(k=>L.index.has(k)),entries:[1,3,8,99].map(id=>L.byId.get(id)),english:[1,8,99].map(id=>L.englishEntries().get(id))};
}
/* the JSON path: a read of jmdict(.english).json, or the parsed entries core/jmdict-file.cjs hands out (it keeps them a minute) */
function reads(t){const n={json:0},real=fs.readFileSync;t.mock.method(fs,'readFileSync',function(file,...rest){if(/jmdict(.english)?.json$/.test(String(file)))n.json++;return real.call(this,file,...rest);});
 try{const jf=require('../core/jmdict-file.cjs'),entries=jf.entries;t.mock.method(jf,'entries',function(...a){n.json++;return entries.apply(this,a);});}catch{}return n;}
const index=()=>{try{return require('../core/jmdict-index.cjs');}catch{return null;}};

test('with an index built from the dictionary, the first line reads no JSON and every answer is the JSON path\'s',async t=>{
 const old=await answers(fresh());/* no index yet: the JSON path */
 const J=index(),built=path.join(dir,'jmdict-index.sqlite');
 if(J)J.build(J.sourceFiles(dir),built);else fs.writeFileSync(built,'');
 const n=reads(t),L=fresh();
 await L.tokenize('言葉の箱');
 assert.equal(n.json,0,'the first line parsed no jmdict JSON');
 assert.deepEqual(await answers(L),old);
 /* the reading index too, for every spelling */
 const R=require('../core/reading.cjs'),viaJson=R.readingIndex(ZH),viaIndex=J.open().readings;
 for(const [s,list] of viaJson){const got=viaIndex.get(s);assert.deepEqual([[...got],[...got.headed],got.attested&&[...got.attested]],[[...list],[...list.headed],list.attested&&[...list.attested]],s);}
});

test('a stale, unreadable or failing index is not used: the JSON path answers',async t=>{
 const J=require('../core/jmdict-index.cjs'),files=J.sourceFiles(dir),built=path.join(dir,'jmdict-index.sqlite');
 J.close();fs.rmSync(built,{force:true});const want=await answers(fresh());
 /* the dictionary changed after the index was built */
 J.build(files,built);const changed=ZH.map(e=>e.id===2?{...e,definitions:['新释义']}:e);fs.writeFileSync(files.zh,JSON.stringify(changed));
 assert.equal(J.open(),null,'an index of another dictionary is not opened');
 const L=fresh();L.load();assert.deepEqual(L.byId.get(2).definitions,['新释义']);
 fs.writeFileSync(files.zh,JSON.stringify(ZH));J.close();
 /* a file that is no SQLite index */
 fs.rmSync(built);fs.writeFileSync(built,'not a database');assert.equal(J.open(),null);J.close();fs.rmSync(built);
 /* a query that fails after opening: the rest is answered from the JSON */
 const out=path.join(root,'manual-index.sqlite');J.build(files,out);const v=J.openFile(out,files);v.close();
 assert.deepEqual(v.keys.get('言葉'),[1]);assert.deepEqual(v.entries.get(3),ZH[2]);
 const R=require('../core/reading.cjs').readingIndex(ZH);assert.deepEqual([...v.readings.get('上')],[...R.get('上')]);
 assert.deepEqual(await answers(fresh()),want);
});

test('a missing index is built in a worker thread into the cache and used by the next load',async()=>{
 const J=require('../core/jmdict-index.cjs');J.close();fs.rmSync(path.join(dir,'jmdict-index.sqlite'),{force:true});
 assert.equal(J.open(),null);
 const file=await J.ensure();
 assert.ok(file&&fs.existsSync(file)&&file.startsWith(path.join(root,'cache')),String(file));
 assert.ok(J.open(),'the built index opens');
 assert.deepEqual(J.open().keys.get('降る'),[4,5]);
});
