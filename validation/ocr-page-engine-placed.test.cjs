// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A KiriKiri game that puts several paragraphs on one page (live 2026-12-25, times from the recorded log): the picture showed a full-screen
   page at the first line, before the hide was on, so hook lines waited 5 s to be found on the picture. From the second line on the game
   drew hidden and told each line's place itself. The reader had the new line 0.65 s after the click, and 0.3 to 0.9 s later the line
   before it came again as a new line: the new one went away and nothing stood there until the next click. */
const test=require('node:test'),assert=require('node:assert/strict');
const {replay}=require('./helpers/hook-replay.cjs');
const Profiles=require('../core/profiles/index.cjs');
const LINES=['そこは熱気に満たされていた。','あの瞬間のことは、あやふやにしか思い出せない。','押し寄せる熱に呑み込まれて、身体も火照っていたんだと思う。','頭の中が真っ白で、何かを考えるような余裕もなかった。','それでも、あの瞬間を忘れられない。'];
const T=Date.UTC(2026,11,25,1,43,6),CODE='ENHVXN-8@2188:game.exe';
const hook=(at,text)=>({t:T+at,m:{type:'hookSource',text:'%n;'+text,sourceName:'EmbedKrkrZ',sourceCode:CODE}});
const placed=(at,text)=>({t:T+at,m:{type:'placedHidden',text,id:'krkr:1',rects:null}});
const ocr=(at,line,text)=>['begin','end'].map(phase=>({t:T+at,m:{type:'hookEngineLine',engine:'ocr',line,same:line>1,nvl:true,x0:100,y0:100,x1:900,y1:100,size:28,sw:1920,sh:1080,phase,count:phase==='end'?[...text].length:0,text:phase==='end'?text:''}}));
/* ms after the first line: the game draws the line hidden, the hook gives it */
const CLICKS=[[111860,112000],[115920,116062],[119890,120025],[123950,124094]];
const run=(rows,[profile,model])=>{const r=replay(rows,{name:'game.exe',profile,model});
 return r.events.map((e,i)=>({text:e?.hookSource,at:r.times[i]-T})).filter(e=>typeof e.text==='string'&&e.text&&e.at>100000);};
/* a line the script holds goes past the page's own repeat check (core/page-text.cjs): that is how the old line came back */
const own=()=>[{name:'a.ks',active:true,lines:LINES.map((text,index)=>({index,id:'a.ks#'+index,kind:'narration',text,page:true}))}].map(require('../services/original-engines/rust-reader.cjs').sceneRecords);
const recorded=()=>JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname,'fixtures','games','limelight-lemonade-jam','fanza110-script.json'),'utf8'));
const GAMES={'a KiriKiri game nobody calibrated':()=>[Profiles.profileFor({engine:'kirikiri'}),null],
 'the same with its script read':()=>[Profiles.profileFor({engine:'kirikiri'}),own()],
 'the recorded game, with its seed':()=>[Profiles.profileFor({engine:'kirikiri',exe:'H:/games/lllj/limelight_lj_Crack.exe',title:'ライムライト・レモネードジャム'}),recorded()]};

for(const [name,profile] of Object.entries(GAMES)){
 const start=()=>[hook(0,LINES[0]),...ocr(780,1,LINES[0])];
 test(name+': every line is read once, in order, as soon as the hook gives it',()=>{
  const got=run([...start(),...CLICKS.flatMap(([drawn,given],i)=>[placed(drawn,LINES[i+1]),hook(given,LINES[i+1])])],profile());
  assert.deepEqual(got.map(e=>e.text),LINES.slice(1),'no earlier line comes back over the new one');
  got.forEach((e,i)=>assert.ok(e.at-CLICKS[i][1]<=50,LINES[i+1]+' read '+(e.at-CLICKS[i][1])+' ms after the hook gave it'));
 });
 test(name+': the hook before the draw, and the hook long after it',()=>{
  const got=run([...start(),hook(112000,LINES[1]),placed(112100,LINES[1]),placed(116000,LINES[2]),hook(117000,LINES[2]),placed(119900,LINES[3]),hook(120000,LINES[3])],profile());
  assert.deepEqual(got.map(e=>e.text),LINES.slice(1,4));
  assert.ok(got[0].at<=112150,'the draw releases the hook line that waited');
 });
 test(name+': a line the engine does not place still waits for the picture, and is read when it never shows',()=>{
  const got=run([...start(),hook(112000,LINES[1])],profile());
  assert.deepEqual(got.map(e=>e.text),[LINES[1]]);assert.equal(got[0].at,117000);
 });
}
