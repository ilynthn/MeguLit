// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02, Fate/stay night REMASTERED（命运之夜 重制版）in a virtual machine, 1.4.49: Alt+H and on again on a page of several sentences, and the reader page
   answered no more until the watchdog loaded it anew. An earlier row got the readings it had before, was taken for one that lost its readings, and was
   made again without end. Every step has a limit: a page that hangs fails the test and its browser is closed. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict');
const {openReader}=require('./helpers/study-reader.cjs'),Profiles=require('../core/profiles/index.cjs');
const {OverlayPlacement}=require('../core/overlay-placement.cjs'),{parseChars}=require('../core/text-paths.cjs');

const source=(text,n)=>({hookActive:true,hookSource:text,hookSequence:n,hookSourceOrigin:'live'});
const row=(line,y,text,extra='')=>'ToMe_CHARS engine=gpu line='+line+' hidden=1 sw=1088 sh=640 vx=0 vy=0 vw=1088 vh=640 n='+[...text].length+
 ' rects='+[...text].map((c,i)=>[200+i*26,y,26,26].join()).join(';')+' em=26.0'+extra+' text='+text;
test('the page comes back with its readings after Alt+H and does not hang over a sentence the layer tells in two parts',async t=>{
 const reader=await openReader(t,()=>({replies:[]}));if(!reader)return;
 const {page}=reader,ONE='それは、稲妻のような切っ先だった。',HEAD='華やかさとは無縁であり、',TAIL='鎧は夜気そのものだ。',NEW='華美な響きなど有る筈がない。';
 /* a hanging page takes 10 GB a minute: its process is ended at once */
 const cdp=await page.context().browser().newBrowserCDPSession();
 const end=async()=>{for(const p of (await cdp.send('SystemInfo.getProcessInfo')).processInfo)if(p.type==='renderer')try{process.kill(p.id);}catch{}};
 const answers=p=>new Promise((ok,no)=>{const timer=setTimeout(()=>{end().catch(()=>{}).then(()=>no(Error('the reader page hangs')));},5000);p.then(v=>{clearTimeout(timer);ok(v);},e=>{clearTimeout(timer);no(e);});});
 await page.evaluate(()=>{const b=window.__megulitChinese;
  b.localTokenize=async text=>[...text].map(c=>({surface:c,reading:/\p{Script=Han}/u.test(c)?'よみ':c,pos:'名詞',source:'SudachiDict Full'}));
  b.applyGalPreferences({furigana:true},{persist:false});});
 const sent=[],placement=new OverlayPlacement({send:m=>sent.push(m)});placement.on=placement.hiding=true;placement.client=[1088,640];placement.profile=Profiles.profileFor({engine:'未知引擎',exe:'game.exe',layoutReady:true});
 const say=(...a)=>placement.hook(parseChars(row(...a))),play=async(...more)=>{for(const m of [...sent.splice(0),...more])await answers(page.evaluate(m=>window.playLine(m),m));await answers(page.waitForTimeout(500).then(()=>page.evaluate(()=>1)));};
 const readings=()=>answers(page.evaluate(()=>{const o={};for(const n of document.querySelectorAll('.sentence-window .sentence-text .megulit-ruby-base')){if(!n.checkVisibility({opacityProperty:true,visibilityProperty:true}))continue;const y=Math.round(n.getBoundingClientRect().top/50)*50;o[y]=(o[y]||0)+1;}return o;}));
 await play({gameProfile:placement.profile},{bound:true,hookActive:true,interfaceMode:'translation'});await page.evaluate(()=>window.__megulitChinese.textPlaceMode({on:true,game:'1'}));
 say(1,200,ONE,' page=1');await play(source(ONE,1));
 say(1,200,ONE,' page=1 old=1');say(2,250,HEAD,' page=1');say(3,300,TAIL,' page=1');await play(source(HEAD+TAIL,2));
 placement.sourceShown(NEW,true);await play(source(NEW,3));
 /* longer than the reader waits for a sentence to come on its page (text-place.js patience): the earlier rows go, what is known of their readings stays */
 await answers(page.waitForTimeout(2500).then(()=>page.evaluate(()=>1)));
 say(1,200,ONE,' page=1 old=1');say(2,250,HEAD,' page=1 old=1');say(3,300,TAIL,' page=1 old=1');say(4,350,NEW,' page=1');await play();await play();
 const han=s=>[...s].filter(c=>/\p{Script=Han}/u.test(c)).length;
 assert.deepEqual(await readings(),{200:han(ONE),250:han(HEAD),300:han(TAIL),350:han(NEW)});
});
