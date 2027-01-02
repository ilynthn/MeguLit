// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02, サクラノ詩（樱之诗） and Fate/stay night REMASTERED（命运之夜 重制版）in a virtual machine: after Alt+T was closed or Alt+H pressed twice the
   sentence on screen looked different from before. The shipped reader page runs in headless Edge. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict');
const {openReader}=require('./helpers/study-reader.cjs'),Profiles=require('../core/profiles/index.cjs');
const {OverlayPlacement}=require('../core/overlay-placement.cjs'),{parseChars}=require('../core/text-paths.cjs');

const source=(text,n)=>({hookActive:true,hookSource:text,hookSequence:n,hookSourceOrigin:'live'});
const colour=page=>page.evaluate(()=>getComputedStyle(document.querySelector('.sentence-window .sentence-text:not(.megulit-old-line) .char-token')).color);
const token=text=>require('../core/island-source.js').token(text);

test('closing Alt+T without saving keeps the colour the game draws the sentence in; a sample of the discarded calibration goes',async t=>{
 const reader=await openReader(t,()=>({replies:[]}));if(!reader)return;
 const {page,errors}=reader,send=m=>page.evaluate(m=>window.playLine(m),m),wait=ms=>page.waitForTimeout(ms);
 const edit=(size)=>page.evaluate(size=>window.__megulitChinese.applyGalPreferences({japaneseSize:size},{preview:true}),size);
 const discard=()=>page.evaluate(()=>window.__megulitChinese.cancelGameSettings());
 await page.evaluate(()=>window.__megulitChinese.gameStyleStatus({gameStyleState:'profile',gameStyleKey:'a'.repeat(64),gameStyleIdentity:'1|1',gameStyleEffectivePrefs:{japaneseSize:30,translationSize:22,textColor:'#ffffff'}}));
 const LINE='紙の上に黒い字で書かれた文章です。';
 await send({type:'lineStyleSample',text:LINE,style:{fill:'#203040',alpha:1,own:true}});await send(source(LINE,1));await wait(200);
 const before=await colour(page);assert.equal(before,'rgb(32, 48, 64)');
 await edit(34);assert.equal(await page.evaluate(()=>window.__megulitChinese.calibrationState().preview),true);
 await discard();await wait(100);assert.equal(await colour(page),before,'the game still draws it in that colour');
 /* what was read off the picture while the settings were open goes with them */
 await edit(34);await send({type:'lineStyleSample',sourceToken:token(LINE),origin:'pixel',style:{fill:'#ffcc66',alpha:1}});await wait(50);
 assert.equal(await colour(page),'rgb(255, 204, 102)');
 await discard();await wait(100);assert.equal(await colour(page),before);
 const NEXT='何も分からない次の文章ですよ。';await send(source(NEXT,2));await wait(200);const plain=await colour(page);
 await edit(34);await send({type:'lineStyleSample',sourceToken:token(NEXT),origin:'pixel',style:{fill:'#ffcc66',alpha:1}});await wait(50);assert.equal(await colour(page),'rgb(255, 204, 102)');
 await discard();await wait(100);assert.equal(await colour(page),plain,'nothing else was known of it');
 /* saved ones (no calibration open) stay */
 await send({type:'lineStyleSample',sourceToken:token(NEXT),origin:'pixel',style:{fill:'#66ffcc',alpha:1}});await edit(36);await discard();await wait(100);assert.equal(await colour(page),'rgb(102, 255, 204)');
 assert.deepEqual(errors,[]);
});

test('the note in place of a translation stands in the size the user set, like the translation',async t=>{
 const reader=await openReader(t,m=>Number.isSafeInteger(m.id)&&typeof m.text==='string'?{replies:[{method:'deliver',args:[m.id,'',true,'TRANSLATION_UNAVAILABLE',{target:'zh',source:'mt'}]}]}:{replies:[]});if(!reader)return;
 const {page}=reader,size=()=>page.evaluate(()=>{const n=document.querySelector('.megulit-cn-output');return [n.dataset.state,getComputedStyle(n).fontSize,getComputedStyle(n).getPropertyValue('--megulit-gal-cn-size').trim()];});
 await page.evaluate(()=>{document.body.classList.add('megulit-game-style');window.__megulitChinese.applyGalPreferences({translationSize:31,autoScale:false},{persist:false});});
 await page.evaluate(m=>window.playLine(m),source('それは、稲妻のような切っ先だった。',1));
 await page.waitForFunction(()=>document.querySelector('.megulit-cn-output')?.dataset.state==='error',null,{timeout:20000});
 assert.deepEqual((await size()).slice(0,2),['error','31px']);
});

const row=(line,y,text,extra='')=>'ToMe_CHARS engine=gpu line='+line+' hidden=1 sw=1088 sh=640 vx=0 vy=0 vw=1088 vh=640 n='+[...text].length+
 ' rects='+[...text].map((c,i)=>[200+i*26,y,26,26].join()).join(';')+' em=26.0'+extra+' text='+text;
test('Alt+H and on again on a page of several sentences: the sentence that came meanwhile is drawn on its place or not at all',async t=>{
 const reader=await openReader(t,()=>({replies:[]}));if(!reader)return;
 const {page}=reader,ONE='それは、稲妻のような切っ先だった。',TWO='躱そうとする試みは無意味だろう。',NEW='この身を貫こうとする稲妻は、';
 const sent=[],placement=new OverlayPlacement({send:m=>sent.push(m)});placement.on=placement.hiding=true;placement.client=[1088,640];placement.profile=Profiles.profileFor({engine:'未知引擎',exe:'game.exe',layoutReady:true});
 const say=(...a)=>placement.hook(parseChars(row(...a))),play=async(...more)=>{for(const m of [...sent.splice(0),...more])await page.evaluate(m=>window.playLine(m),m);};
 const painted=()=>page.evaluate(()=>[...document.querySelectorAll('.sentence-window .sentence-text .char-token')].filter(n=>n.textContent.trim()&&n.checkVisibility({opacityProperty:true,visibilityProperty:true})).map(n=>{const r=n.getBoundingClientRect();return [n.textContent,Math.round(r.top/50)*50];}));
 const rows=async()=>{const o={};for(const [c,y] of await painted())o[y]=(o[y]||'')+c;return o;};
 await play({gameProfile:placement.profile},{bound:true,hookActive:true,interfaceMode:'translation'});await page.evaluate(()=>window.__megulitChinese.textPlaceMode({on:true,game:'1'}));
 say(1,200,ONE);await play(source(ONE,1));say(1,200,ONE,' page=1 old=1');say(2,250,TWO,' page=1');await play(source(TWO,2));await page.waitForTimeout(600);
 assert.deepEqual(await rows(),{200:ONE,250:TWO});
 /* Alt+H: the layer lets go, the next sentence is the game's own */
 placement.sourceShown(NEW,true);await play(source(NEW,3));await page.waitForTimeout(2500);
 assert.deepEqual(await rows(),{},'nothing of the reader lies over the game while the game draws it');
 /* on again: the layer tells the page anew */
 say(1,200,ONE,' page=1 old=1');say(2,250,TWO,' page=1 old=1');say(3,300,NEW,' page=1');await play();await page.waitForTimeout(900);
 assert.deepEqual(await rows(),{200:ONE,250:TWO,300:NEW});
});
test('the page comes back with its readings after Alt+H and does not hang over a sentence the layer tells in two parts',async t=>{
 const reader=await openReader(t,()=>({replies:[]}));if(!reader)return;
 const {page}=reader,ONE='それは、稲妻のような切っ先だった。',HEAD='華やかさとは無縁であり、',TAIL='鎧は夜気そのものだ。',NEW='華美な響きなど有る筈がない。';
 const answers=p=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no(Error('the reader page hangs')),8000))]);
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
 say(1,200,ONE,' page=1 old=1');say(2,250,HEAD,' page=1 old=1');say(3,300,TAIL,' page=1 old=1');say(4,350,NEW,' page=1');await play();await play();
 const han=s=>[...s].filter(c=>/\p{Script=Han}/u.test(c)).length;
 assert.deepEqual(await readings(),{200:han(ONE),250:han(HEAD),300:han(TAIL),350:han(NEW)});
});
