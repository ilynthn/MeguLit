// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 long context on the zero-latency path: lines translated ahead from the script (services/script-prefetch.cjs) carried
   at most 4 earlier script lines, numbered afresh for every line, so a long context and the provider's prefix cache never reached
   them. Now they carry the translation setting's count of earlier script lines, numbered by their place in the script, and the lines
   of one stretch open with the same context lines. A real KiriKiri script read by services/original-text.cjs; the chat endpoint is fake. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-long-context-prefetch-'));
process.env.MEGULIT_ROOT=path.join(tmp,'root');process.env.MEGULIT_WORK=path.join(tmp,'work');
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
const ot=require('../services/original-text.cjs');
const {createTranslationService}=require('../core/providers.cjs');

const KANA='あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん';
const line=i=>{let s='',x=i*7919+13;for(let k=0;k<14;k++){s+=KANA[x%KANA.length];x=Math.floor(x/3)+i*31+k*17;}return s+'。';};
function setup(count,name){
 const game=path.join(tmp,name,'game'),data=path.join(tmp,name,'data');fs.mkdirSync(game,{recursive:true});
 fs.writeFileSync(path.join(game,'first.ks'),'*start\r\n'+Array.from({length:count},(_,i)=>line(i)+'[p]\r\n').join('')+'@s\r\n');
 fs.writeFileSync(path.join(game,'game.exe'),'MZ');
 return {data,exe:path.join(game,'game.exe')};
}

test('script prefetch: up to the set count of earlier script lines, and the lines of one stretch open with the same context',async()=>{
 const {data,exe}=setup(80,'long');
 assert.equal(ot.scanRunning(data,'1',exe).status,'native-japanese');
 // The script index stores a nameplate separately from its dialogue at the same position.
 const file=ot.scriptIndexFile(data,exe,'1'),index=ot.readIndex(file);
 index.who=index.lines.map(text=>text===line(51)?'アカネ':'');
 fs.writeFileSync(file,JSON.stringify(index));
 const provider=ot.provider(data,exe);assert.ok(provider?.upcoming);
 const bodies=[];
 const service=createTranslationService(async(url,request)=>{bodies.push(JSON.parse(request.body));return {ok:true,json:async()=>({choices:[{message:{content:'译文'+bodies.length}}]})};},'k');
 const reader={gal:{hooks:{originalText:provider}},prefs:()=>({provider:'gpt',contextLines:40,contextChars:3000}),displayLanguage:()=>'',localReady:async()=>{},embedCached:()=>{},folder:data,root:data,
  gameMemoryView:()=>({characters:[{name:'朱音',reading:'あかね',zh:'茜'}]}),
  scriptPrefetch:{service,keysAt:Date.now(),running:false}};
 provider.resolve(line(50));/* the reading position */
 const done=await require('../services/script-prefetch.cjs').ahead(reader);
 assert.ok(done>=4,'lines translated ahead: '+done);
 const sent=bodies.map(b=>JSON.parse(b.messages.at(-1).content));
 assert.equal(sent[0].profile?.characters?.[0].zh,'茜','the script speaker reaches the prefetch request');
 assert.ok(sent.slice(1).every(s=>!s.profile),'the following lines have no nameplate');
 sent.forEach((s,k)=>{
  assert.equal(s.current,line(51+k));
  assert.ok(s.previous.length>=31&&s.previous.length<=40,'line '+(51+k)+' carries '+s.previous.length+' script lines');
  assert.equal(s.previous.at(-1).source,line(50+k),'ending with the line just before it');
 });
 /* lines 51..56 lie in one block (50..59): the same opening context line, so the request prefix stays */
 assert.equal(new Set(sent.map(s=>s.previous[0].source)).size,1,'opening lines: '+sent.map(s=>s.previous[0].source).join(' '));
});

test('script prefetch with the saver setting still carries its 8 lines at most',async()=>{
 const {data,exe}=setup(40,'saver');
 ot.scanRunning(data,'1',exe);const provider=ot.provider(data,exe);provider.resolve(line(20));
 const items=provider.upcoming(3,8);
 assert.ok(items.length>0);
 for(const item of items){assert.ok(item.context.length<=8);assert.equal(item.context.length,item.contextAt.length);assert.ok(item.contextAt.every(k=>k<item.at));}
});
