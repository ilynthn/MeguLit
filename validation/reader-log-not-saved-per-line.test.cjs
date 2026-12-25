// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 (20 minutes of fast-forward): every line wrote the reading log and the unchanged game settings into localStorage, and each time
   the reader sent its whole interface state to be written to ui-state.json, about 130 times and 12 MB a minute. Only a setting that really
   changed is worth that. A start also put the file's older copy of the log over the one the reader had kept. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const reader=path.join(__dirname,'..','web','reader');
function browser(){
 class Storage{#v=new Map();get length(){return this.#v.size;}key(i){return [...this.#v.keys()][i]??null;}getItem(k){return this.#v.has(String(k))?this.#v.get(String(k)):null;}
  setItem(k,v){this.#v.set(String(k),String(v));}removeItem(k){this.#v.delete(String(k));}clear(){this.#v.clear();}}
 return {Storage,localStorage:new Storage(),sessionStorage:new Storage()};
}
const line=n=>JSON.stringify(Array.from({length:n},(_,i)=>({src:'台詞'+i})));
/* a page with everything that listens to its storage, as the reader starts it: modules/ui-state.js, then the hook its bootstrap puts on */
async function page(boot){
 const w=browser(),timers=[],sent=[];w.localStorage.setItem('megulit-gal-settings','{"size":30}');w.localStorage.setItem('megulit-backlog-session',line(3));
 const context={...w,window:null,setTimeout:f=>timers.push(f),clearTimeout:id=>{if(id)timers[id-1]=null;},addEventListener(){},
  __megulitUiState:{'megulit-gal-settings':'{"size":30}','megulit-backlog-session':line(3)},__megulitTranslateRequest:()=>sent.push('state')};context.window=context;
 vm.runInNewContext(fs.readFileSync(path.join(reader,'modules','ui-state.js'),'utf8'),context);
 const source=fs.readFileSync(path.join(reader,boot),'utf8'),names=await import('../web/reader/storage-names.js');
 const hook=source.split('\n').map(l=>l.trim()).find(l=>l.includes('let timer;')&&l.includes('Storage.prototype'));assert.ok(hook,boot);
 vm.runInNewContext(hook,Object.assign(vm.createContext(context),names,{uiState:{},snapshot:()=>({}),preserve:()=>sent.push('state'),api:async()=>{sent.push('state');}}));
 const settle=()=>{for(const f of timers.splice(0))f?.();return sent.splice(0).length;};settle();
 return {store:w.localStorage,settle};
}
for(const boot of ['bootstrap.js','library-bootstrap.js'])test(boot+': reading on sends nothing, a changed setting does',async()=>{
 const p=await page(boot);
 for(let n=4;n<8;n++){p.store.setItem('megulit-backlog-session',line(n));p.store.setItem('megulit-gal-settings','{"size":30}');assert.equal(p.settle(),0,'line '+n);}
 p.store.setItem('megulit-gal-settings','{"size":31}');assert.ok(p.settle()>0,'the new size is kept');
 p.store.setItem('megulit-new-setting','1');assert.ok(p.settle()>0,'so is a setting made for the first time');
});
test('a start keeps the log this profile has, and takes the file\'s only when it has none',async()=>{
 const {restoreState}=await import('../web/reader/storage-names.js'),saved={'megulit-backlog-session':line(2),'megulit-gal-settings':'{"size":40}'};
 const {localStorage:used}=browser();used.setItem('megulit-backlog-session',line(9));used.setItem('megulit-gal-settings','{"size":30}');restoreState(saved,used);
 assert.equal(used.getItem('megulit-backlog-session'),line(9));assert.equal(used.getItem('megulit-gal-settings'),'{"size":40}');
 const {localStorage:lost}=browser();restoreState(saved,lost);assert.equal(lost.getItem('megulit-backlog-session'),line(2));
});
