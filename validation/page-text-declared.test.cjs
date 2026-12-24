// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* dcc4bf37 follow-up (#1450): the page rules of core/page-text.cjs were a guess for every engine: a stream became a page stream only
   once it sent a page again, and any ADV engine whose stream happened to resend old lines was taken for one (Ciel, #1450). Now a game
   whose text box is a page declares it (page.textPages true: CHAOS;CHILD, in its seed), an ADV engine declares the opposite (false: Ciel), and the
   guess is left to the ones that declare nothing. Replay: synthetic lines, one per click, no resend; core and the reader's page model
   (web/reader/modules/hook-reader.js) as shipped. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {HookNative}=require('../core/hook-native.cjs');
const Profiles=require('../core/profiles/index.cjs');
const READER=fs.readFileSync(path.join(__dirname,'../web/reader/modules/hook-reader.js'),'utf8');

const PAGE=['西暦二〇一五年、渋谷。','発生は、突然だった。','【拓留】「……またか」','けれど、今は違う。'];

function reader(clock){const timers=[];const bridge={galStatus(){}};
 const document={documentElement:{},body:{classList:{toggle(){}}},head:{append(){}},createElement:()=>({}),querySelectorAll:()=>[],querySelector:()=>null};
 vm.runInNewContext(READER,{window:{__megulitChinese:bridge},document,Date:{now:()=>clock.now},MutationObserver:class{observe(){}},requestAnimationFrame(){},
  setTimeout:(fn,ms)=>{const t={at:clock.now+(ms||0),fn};timers.push(t);return t;},clearTimeout:t=>{const i=timers.indexOf(t);if(i>=0)timers.splice(i,1);}});
 bridge.galStatus({hookActive:true});
 const run=()=>{for(;;){timers.sort((a,b)=>a.at-b.at);const t=timers[0];if(!t||t.at>clock.now)break;timers.shift();t.fn();}};
 return {bridge,run};}

/* what the reader keeps above each line of one page sent click by click */
function replay(profile){const clock={now:1e6};const r=reader(clock),seen=[];
 const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>{
   if(m.type==='hookPage')r.bridge.hookPage(m);
   else if(typeof m.hookSource==='string'&&m.hookSource)r.bridge.galStatus({...m,hookActive:true});
  },()=>{},()=>clock.now);
 h.trace=()=>{};h.send=()=>{};h.state={...h.state,hookActive:true,receivedText:true};h.setProfile(profile);
 for(const text of PAGE){clock.now+=4000;h.sourcePage({type:'hookSource',sourceName:'MAGES',sourceCode:'HQ@0:Game.exe',origin:'live',text},'MAGES');clock.now+=400;r.run();
  seen.push(Array.from(r.bridge.hookPageLines()));}
 return seen;}

test('a game that declares its text page (CHAOS;CHILD) keeps the page\'s lines from the first one, before any resend',()=>{
 const p=Profiles.profileFor({engine:'MAGES',title:'CHAOS;CHILD'});assert.equal(Profiles.get(p,'page.textPages',null),true);
 /* declared in its verified seed (The Seed/mages/chaos-child), whose other settings stay */
 assert.equal(p.seedStatus,'verified');assert.match(p.layers,/seed-game/);assert.equal(Profiles.get(p,'lang.ja.annotation',null),'ruby');
 const seen=replay(p);
 assert.deepEqual(seen[0],[]);
 assert.ok(seen.at(-1).length>=2,'the page keeps its earlier lines above the current one: '+JSON.stringify(seen.at(-1)));
});

test('an engine that declares nothing is still guessed: no resend, no page (STEINS;GATE, also MAGES., one message per click)',()=>{
 const p=Profiles.profileFor({engine:'MAGES',title:'STEINS;GATE'});assert.equal(Profiles.get(p,'page.textPages',null),null);
 for(const above of replay(p))assert.deepEqual(above,[]);
 for(const above of replay(Profiles.profileFor({})))assert.deepEqual(above,[]);
});

test('an engine that declares one sentence per box (Ciel) never keeps a page',()=>{
 for(const above of replay(Profiles.profileFor({engine:'Ciel'})))assert.deepEqual(above,[]);
});

test('a sentence left open with a comma goes on with the next line only while its first half is still in the game\'s box',()=>{
 const run=cleared=>{const clock={now:1e6},shown=[];
  const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>{if(typeof m.hookSource==='string'&&m.hookSource)shown.push(m.hookSource);},()=>{},()=>clock.now);
  h.trace=()=>{};h.send=()=>{};h.state={...h.state,hookActive:true,receivedText:true};h.setProfile(Profiles.profileFor({engine:'lightvn'}));
  for(const text of ['これは、いつもの朝の様子を、','さっぱりと描いた物語である。']){clock.now+=2000;
   h.sourcePage({type:'hookSource',sourceName:'MeguLitBody',sourceCode:'HQ@0:Game.exe',origin:'live',text},'lightvn');
   clock.now+=500;if(cleared)require('../core/engine-body.cjs').receive(h,'ToMe_DRAWRUN engine=lightvn cleared=1');}
  return shown.at(-1);};
 assert.equal(run(false),'これは、いつもの朝の様子を、さっぱりと描いた物語である。');
 assert.equal(run(true),'さっぱりと描いた物語である。','the box was emptied: the first half would be written where the game shows nothing');
});

test('a display command in front of a line (Luca System $A0) is taken off, and the line is shown',()=>{
 const clock={now:1e6},shown=[];
 const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>{if(typeof m.hookSource==='string'&&m.hookSource)shown.push(m.hookSource);},()=>{},()=>clock.now);
 h.trace=()=>{};h.send=()=>{};h.state={...h.state,hookActive:true,receivedText:true};h.setProfile(Profiles.profileFor({}));
 for(const text of ['「けれど、気をつけなくてはなりません」','$A0「そうして魔法の力で満たされたとき、宝物は」']){clock.now+=9000;h.sourcePage({type:'hookSource',sourceName:'Luca',sourceCode:'HQ@0:Game.exe',origin:'live',text},'Luca');}
 assert.equal(shown.at(-1),'「そうして魔法の力で満たされたとき、宝物は」');
});
