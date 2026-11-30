'use strict';
// Issues 127-129 (v1.4.4).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');

test('129: a translator that never answers does not hold the daily page; glosses are left out',async()=>{
 const daily=require('../services/daily.cjs');
 const f=async url=>({ok:true,json:async()=>url.includes('/api/news')?{items:[{title:'t',link:'https://moepedia.net/n'}]}:{day:'2026-11-12',words:[{term:'推し活'},{term:'線状降水帯'}]}});
 const hang=()=>new Promise(()=>{});
 const started=Date.now();
 const v=await daily.view('',null,{env:{MEGULIT_RELAY_BASE:'https://relay.test'},fetch:f,glossBudget:150,runtime:{reviews:()=>({translate:hang})},translateFree:hang});
 assert.ok(Date.now()-started<2000,'answers within the gloss budget');
 assert.equal(v.state,'ok');assert.equal(v.words.words.length,2);assert.ok(v.words.words.every(w=>!w.gloss));
});

test('129: the page has its own deadline, shows the error card past it and reloads when the connection returns',()=>{
 const src=read('web/daily-view.js');
 assert.match(src,/const LOAD_LIMIT=25000;/);
 assert.match(src,/Promise\.race\(\[api\('daily_view'/);
 assert.match(src,/data=\{state:'error',error:/);
 assert.match(src,/addEventListener\('online'/);
});

const {Immersion}=require('../core/immersion.cjs');
test('127: the pointer on MeguLit\'s text keeps the layer up while the marker is gone, and lifts a marker hide',()=>{
 let now=0;const events=[];const im=new Immersion(e=>events.push(e.dialogVisible),()=>now);
 im.configure({immersion:true,dialogDetection:'marker'});im.bind('g');im.source('「テスト」','bgi');
 now=500;im.marker(true);im.tick();now=2000;im.marker(false);
 for(let t=2500;t<=14000;t+=500){now=t;if(t%1000===0)im.reading();im.tick();}
 assert.notEqual(events.at(-1),false,'hovering the subtitles for 12 s with the marker gone: still shown');
 now=14000+3500;im.tick();assert.equal(events.at(-1),false,'once the pointer has left, the usual marker rule applies');
 now=18000;im.reading();assert.equal(events.at(-1),true,'pointing at the subtitles again brings a marker-hidden layer back');
});
test('127: a scene or skip hide is not lifted by the pointer',()=>{
 let now=0;const events=[];const im=new Immersion(e=>events.push(e.dialogVisible),()=>now);
 im.configure({immersion:true,dialogDetection:'marker'});im.bind('g');im.source('「テスト」','bgi');im.scene(false,'scene changed');
 now=100;im.reading();assert.equal(events.at(-1),false);
});
test('127: the page reports pointer activity over its text, the service passes it on, and cover toggles are logged',()=>{
 assert.match(read('web/reader/modules/gal.js'),/type:'readerReading'/);
 assert.match(read('services/reader.cjs'),/case 'readerReading':this\.immersion\?\.reading\?\.\(\);break;/);
 assert.match(read('services/reader.cjs'),/logVisibility\(\{type:'cover',enabled:message\.coverEnabled\}\)/);
 assert.match(read('core/immersion.cjs'),/if\(this\.readingAt!=null&&this\.now\(\)-this\.readingAt<3000\)return;/);
});

test('128: the Anki card panel fills the review column even though the landing card is centred',()=>{
 assert.match(read('web/unify.css'),/html:not\(#u\):not\(#v\) body \.review-page #review-content>\.anki-review-panel\{align-self:stretch;width:100%;box-sizing:border-box\}/);
});

const {reader,hasEdge}=require('./helpers/cover-reader.cjs');
test('127: Alt+H explains the active renderer and points to Alt+T in each language',{skip:!hasEdge&&'Edge not installed'},async t=>{
 const temp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'cover-hint-'));
 const page=await reader(t,temp);
 for(const [lang,expected] of Object.entries({
  zh:['原文从下一句恢复','当前这句已切回游戏显示','当前这句已切到 MeguLit 字幕','只想看原文或只看译文'],
  en:['from the next line','game is displaying the current line','MeguLit subtitles are displaying the current line','only the original or only the translation'],
  ja:['次の台詞から','現在の台詞をゲームの表示','現在の台詞を MeguLit の字幕','原文だけ、または訳文だけ']
 })){
  const frames=await page.evaluate(`(()=>{
   window.__megulitI18n={get:()=>${JSON.stringify(lang)}};
   const status=message=>__megulitChinese.galStatus(message);
   const tip=()=>document.querySelector('.megulit-cover-hint');
   const snapshot=()=>[tip()?.textContent,tip()&&getComputedStyle(tip()).pointerEvents];
   status({lineDisplayChannel:null,coverEnabled:true});status({coverEnabled:false});
   const legacy=snapshot();
   status({coverEnabled:true});status({lineDisplayChannel:'B'});status({coverEnabled:false});status({lineDisplayChannel:'A'});
   const a=snapshot(),first=tip();status({coverEnabled:false,lineDisplayChannel:'A'});
   const stable=first===tip();status({lineDisplayChannel:'B'});status({coverEnabled:true});
   return [legacy,a,snapshot(),stable];
  })()`);
  assert.equal(frames[3],true,'a repeated status keeps the same hint');
  for(let i=0;i<3;i++){
   const [words,pointer]=frames[i];
   assert.ok(words?.includes(expected[i]),lang+' '+words);
   assert.ok(words.includes(expected[3])&&words.includes('Alt+T'),words);
   assert.equal(pointer,'none');
  }
 }
});

test('134: an open look-up or selection card keeps the reader reading, so the marker rule cannot hide the subtitles under it',()=>{
 const gal=read('web/reader/modules/gal.js');
 assert.match(gal,/querySelectorAll\('\.megulit-selection-card,\.tooltip-entries'\)[\s\S]{0,260}type:'readerReading'/);
 let now=0;const events=[];const im=new Immersion(e=>events.push(e.dialogVisible),()=>now);
 im.configure({immersion:true,dialogDetection:'marker'});im.bind('g');im.source('「長い台詞」','pal');
 now=500;im.marker(true);im.tick();now=2000;im.marker(false);
 for(let t=2500;t<=30000;t+=500){now=t;if(t%1000===0)im.reading();im.tick();}
 assert.notEqual(events.at(-1),false,'30 s on the context explanation with the marker out of sight: still shown');
});
