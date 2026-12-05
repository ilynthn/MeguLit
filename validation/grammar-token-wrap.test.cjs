// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startEdge,startWeb}=require('./library-views-perf.cjs');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));

test("带注音的词干和送假名同行，窄概览在词块间折行",{skip:!hasEdge},async t=>{
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-view-'));
 const server=await startWeb();let browser;
 t.after(async()=>{try{await browser?.stop();}finally{server.close();fs.rmSync(profile,{recursive:true,force:true,maxRetries:10,retryDelay:100});}});
 browser=await startEdge(path.join(profile,'edge'));
 await browser.send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/i18n.js'});
 const result=await browser.evaluate(`(async()=>{
  document.body.replaceChildren();
  await Promise.all(["grammar.css","judge-r2.css","grammar-focus.css"].map(file=>new Promise((resolve,reject)=>{const link=document.createElement('link');link.rel='stylesheet';link.href='/'+file;link.onload=resolve;link.onerror=reject;document.head.append(link);})));
  const {sentenceHTML}=await import('/grammar.js'),{applySpans}=await import('/example-ruby.js');
  const pieces=[['図書館','地点','classes'],['で','助词','particles'],['本','名词','classes'],['を','宾语','particles'],['読み','动作','conjugation'],['たく','希望','auxiliary'],['なかっ','否定','auxiliary'],['た','过去','auxiliary']];
  const text=pieces.map(p=>p[0]).join(''),start=text.indexOf('読');
  document.body.innerHTML='<div class="gm-page" style="display:block;width:420px;background:#222126;padding:14px;color:#eee"><button class="gm-overview" style="width:100%;color:#eee;background:#26242a"><b>日语核心体系总览</b>'+sentenceHTML({pieces},String,{mini:true})+'</button></div>';
  const sentence=document.querySelector('.gm-sentence'),piece=sentence.children[4];
  applySpans(sentence,text,[{start,end:start+1,reading:'よ'}]);
  const box=node=>{const r=document.createRange();r.selectNodeContents(node);return r.getBoundingClientRect();};
  const onOneLine=()=>Math.abs(box(piece.querySelector('ruby').firstChild).bottom-box(piece.lastChild).bottom)<3;
  const wide=onOneLine();
  sentence.style.width='140px';
  const narrow=onOneLine(),wrapped=piece.offsetTop>sentence.firstElementChild.offsetTop;
  sentence.style.width='';
  return {wide,narrow,wrapped};
 })()`);
 assert.deepEqual(result,{wide:true,narrow:true,wrapped:true});
});
