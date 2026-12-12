'use strict';
/* README screenshots: 学习 area (五十音 / 语法 / 复习). Usage: node tools/readme-shots/shots-learning.cjs [kana|grammar|review ...] */
const {openDemo}=require('./lib.cjs');
const want=process.argv.slice(2).filter(a=>!a.startsWith('-')&&!/^\d+x\d+$/.test(a));
/* entrance animations can sit at opacity 0 in headless capture: switch them off */
const calm=d=>d.evaluate(`(()=>{if(!document.getElementById('readme-calm')){const s=document.createElement('style');s.id='readme-calm';s.textContent='*{animation:none!important;transition:none!important}';document.head.append(s);}return 1})()`);
const run=n=>!want.length||want.includes(n);

/* answers the first-visit pickers (level, goal) so no dialog covers the page */
const GOAL=require('../../services/learning-goal.cjs');
const baseFx=()=>{const goal=GOAL.normalize({goals:['jlpt','fun'],jlpt:{level:'N3',score:120,month:12,year:new Date().getFullYear()+1},fun:{focus:['story','voice']},savedAt:1});
 return {learning_level:async()=>({level:'N5',setAt:1}),learning_goal:async()=>({goal,countdown:GOAL.countdown(goal),plan:GOAL.plan(goal)})};};
async function kana(){
 const L='あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん'.split('');
 const lv=(i)=>[3,3,3,2,3,3,3,2,3,2,3,2,3,3,2,2,1,2,3,2,1,1,2,1,1,1,1,0,1,0,0,1,0,0,0,1,0,0,0,0,0,0,0,0,0,0][i]||0;
 const mastery={};L.forEach((k,i)=>{const v=lv(i);if(v){mastery[k]=v;}});
 /* katakana row a few, plus yoon (hiragana) */
 'アイウエオカキクケコ'.split('').forEach((k,i)=>mastery[k]=i<6?2:1);
 const yo=['きゃ','きゅ','きょ','しゃ','しゅ','しょ','ちゃ','ちゅ','ちょ','にゃ','にゅ','にょ','ひゃ','みゃ','りゃ','りゅ','りょ'];
 yo.forEach((k,i)=>mastery[k]=i<6?3:i<11?2:1);
 const d=await openDemo({fixtures:{...baseFx(),
  kana_progress:async()=>({mastery,boxes:{},runs:[],applied:[],lessons:{},prefs:{volume:0.4,voice:'female',romaji:true}}),
  kana_progress_save:async()=>({ok:true}),kana_game_words:async()=>({words:{}}),kana_speak:async()=>{throw new Error('demo');}}});
 try{
  await d.go('learning','kana',3000);
  const click=(sel)=>d.evaluate(`(()=>{const r=document.querySelector('.kana-host').shadowRoot;const e=r.querySelector(${JSON.stringify(sel)});if(!e)return 'missing '+${JSON.stringify(sel)};e.click();return 'ok';})()`);
  console.log(await click('[data-go="gojuon.html"]'));await d.sleep(1500);
  console.log(await click('#cat [data-v="yoon"]'));await d.sleep(800);
  console.log(await click('.cell[data-r="1"][data-c="1"]'));await d.sleep(800);
  await d.clean();await calm(d);await d.sleep(300);
  console.log(await d.shot('learning-kana'));
 }finally{await d.close();}
}
async function grammar(){
 const prog={};
 const d=await openDemo({fixtures:{...baseFx(),
  grammar_report:async(rq,real)=>{const r=await real();return {...r,progress:{...r.progress,...prog},completion:{learned:Object.values(prog).filter(x=>x.learned&&x.n5).length,total:r.points.length,share:0,accuracy:null}};},
  learning_rewards:async()=>({level:8,into:342,need:600,total:1342,element:'',today:46,todayBy:{grammar:18},section:{id:'grammar',today:18},album:14}),learning_album:async()=>({total:0,items:[]})}});
 try{
  /* demo progress: N5 finished, part of N4 learned, with answer counts */
  const ids=await d.evaluate(`import('/grammar.js').then(m=>m.ALL_POINTS.map(p=>[p.id,m.levelOf(p)]))`);
  const seen={};let seed=7;const rnd=()=>(seed=(seed*9301+49297)%233280)/233280;
  for(const [id,lv] of ids){seen[lv]=(seen[lv]||0)+1;const n=seen[lv];
   if(lv==='N5'||(lv==='N4'&&n<=41)){const at=6+Math.floor(rnd()*8);prog[id]={learned:true,attempts:at,correct:Math.round(at*(0.72+rnd()*0.25)),n5:lv==='N5'};}
   else if(lv==='N4'&&n<=48)prog[id]={learned:false,attempts:3,correct:1};}
  await d.go('learning','grammar',6000);await d.clean();await calm(d);await d.sleep(500);console.log(await d.shot('learning-grammar'));
 }finally{await d.close();}
}
async function review(){
 const DECK='日语词汇::星降る丘 (demo)';
 const html=`<div style="text-align:center;font-family:'Yu Mincho','Noto Serif JP',serif">
  <div style="font-size:84px;letter-spacing:.06em;margin:6px 0 4px;color:#fff">約束</div>
  <div style="font-size:26px;color:#e5b3c0;margin-bottom:18px">やくそく</div>
  <hr style="border:0;border-top:1px solid #ffffff2e;margin:10px 40px 18px">
  <div style="font-size:30px;margin-bottom:14px;color:#f1eaee">约定；承诺</div>
  <div style="font-size:26px;line-height:1.7;color:#d9d2d8;margin-bottom:8px">星降る丘で、また会おうって<span style="color:#ef9cb1;font-weight:700">約束</span>したよね。</div>
  <div style="font-size:20px;color:#9d96a0">说好了要在星落的山丘上再见的，对吧。</div></div>`;
 const card={cardId:1001,deck:DECK,html,answerShown:true,when:'flip',buttons:[1,2,3,4],intervals:['<1 分钟','6 分钟','2 天','5 天'],hasAudio:false,total:60};
 const d=await openDemo({fixtures:{...baseFx(),
  anki_status:async()=>({connected:true,decks:[DECK,'日语词汇::白鷺と硝子の街 (demo)'],defaultDeck:DECK,version:6}),
  anki_current:async()=>card,anki_practice:async()=>({done:true}),anki_sync:async()=>({imported:0,reviews:0})}});
 try{await d.go('learning','review',6000);await d.clean();await calm(d);await d.sleep(800);console.log(await d.shot('learning-review'));}finally{await d.close();}
}
(async()=>{if(run('kana'))await kana();if(run('grammar'))await grammar();if(run('review'))await review();})().catch(e=>{console.error(e);process.exit(1);});
