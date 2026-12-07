// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Furigana for a novel chapter (docs/perf-baseline.md, novel.annotate: ~0.95 s for 20000 characters): the paragraphs were sent
   to the tokenizer one after another, each waiting for the last, and every one also asked the disk whether the dictionary is
   installed. Eight paragraphs are now in flight at once and a running tokenizer is not asked about its files again; every
   paragraph gets the same ruby and words in its own place. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const annotate=require('../services/novel/annotate.cjs');

function chapterFixture(t,paragraphs){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-annotate-par-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'data','novel-cache','book');fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(dir,'0.json'),JSON.stringify({idx:0,title:'一',paragraphs}));return root;
}
/* a tokenizer that answers after a delay that differs per paragraph: 漢字 + かな tokens with readings */
function slowLearning(){
 let inFlight=0,most=0;
 return {stats:()=>most,installed:()=>true,readings:{resolve:t=>t},
  async tokenize(text){inFlight++;most=Math.max(most,inFlight);await new Promise(r=>setTimeout(r,(text.length*7)%23));inFlight--;
   const chars=[...text],out=[];let i=0;
   while(i<chars.length){const kanji=/\p{Script=Han}/u.test(chars[i]);let j=i;while(j<chars.length&&/\p{Script=Han}/u.test(chars[j])===kanji)j++;
    const surface=chars.slice(i,j).join('');out.push({surface,base_form:surface,reading:kanji?'カ'.repeat(j-i):surface,readingSource:kanji?'dictionary':'tokenizer',pos:'名詞',start:i,end:j});i=j;}
   return out;}};
}

test('a chapter keeps eight paragraphs in flight and gives each its own ruby and words',async t=>{
 const paragraphs=Array.from({length:40},(_,i)=>'第'+'一二三四五'[i%5]+'章の言葉'+'あ'.repeat(i%7)+'です。');
 const root=chapterFixture(t,paragraphs);
 const one=slowLearning(),r=await annotate.chapter(root,{learning:()=>one},'book',0,null);
 assert.equal(r.available,true);assert.equal(r.paragraphs.length,40);
 /* each paragraph on its own, one at a time: the answers the chapter must match */
 const alone=[];for(const p of paragraphs){const rt=chapterFixture(t,[p]),x=await annotate.chapter(rt,{learning:()=>slowLearning()},'book',0,null);alone.push([x.paragraphs[0],x.words[0]]);}
 assert.deepEqual(r.paragraphs.map((p,i)=>[p,r.words[i]]),alone);
 assert.equal(one.stats(),8,'paragraphs in flight at once');
});

test('a running tokenizer is not asked about its dictionary files for every paragraph',async t=>{
 const {LocalLearning}=require('../core/learning-native.cjs');
 const L=new LocalLearning(fs.mkdtempSync(path.join(os.tmpdir(),'megulit-ready-')),()=>{});
 let asked=0;L.installed=()=>{asked++;return true;};L.spawnWorker=function(){this.worker={};return this.starting=Promise.resolve();};
 for(let i=0;i<20;i++)await L.ready();
 assert.equal(asked,1,'asked once, before the worker started');
});
