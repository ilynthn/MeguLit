'use strict';
/* README: the 复习 page on a real MeguLit card. Read only: a copy of the Anki collection file (README_ANKI_COLLECTION) and of one media file
   (README_ANKI_MEDIA) are read here, nothing is written back, Anki itself is never contacted, graded or brought to the front.
   Run it without README_REAL_FROM (the page chrome is the plain demo root); anki_* always uses the fixtures below.  node tools/readme-shots/shots-anki.cjs <noteId> */
const fs=require('node:fs'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {openDemo,sleep}=require('./lib.cjs');
const ANKI=require('../../core/anki.cjs');
const COLLECTION=process.env.README_ANKI_COLLECTION,MEDIA=process.env.README_ANKI_MEDIA;
const noteId=Number(process.argv.find(a=>/^\d{10,}$/.test(a)));
if(!COLLECTION||!MEDIA||!noteId){console.error('need README_ANKI_COLLECTION, README_ANKI_MEDIA and a note id');process.exit(1);}
const db=new DatabaseSync(COLLECTION,{readOnly:true});
const nt={id:1793895133215};
const names=db.prepare('SELECT name FROM fields WHERE ntid=? ORDER BY ord').all(nt.id).map(r=>r.name);
const note=db.prepare('SELECT flds FROM notes WHERE id=? AND mid=?').get(noteId,nt.id);
const values=Object.fromEntries(note.flds.split('\x1f').map((v,i)=>[names[i],v]));
/* audio is not played in a screenshot; the screenshot becomes a data: URL so the sandboxed card can show it */
values.Audio=values.SentenceAudio='';
values.Screenshot=values.Screenshot.replace(/src="([^"]+)"/,(m,f)=>`src="data:image/jpeg;base64,${fs.readFileSync(path.join(MEDIA,f)).toString('base64')}"`);
const render=(tpl)=>{
 const esc=s=>String(s||'');
 let out=tpl;
 for(let i=0;i<6;i++){out=out.replace(/\{\{([#^])(\w+)\}\}([\s\S]*?)\{\{\/\2\}\}/g,(m,kind,k,body)=>((values[k]||'').trim()!=='')===(kind==='#')?body:'');}
 return out.replace(/\{\{text:(\w+)\}\}/g,(m,k)=>esc(values[k]).replace(/<[^>]*>/g,'')).replace(/\{\{(\w+)\}\}/g,(m,k)=>esc(values[k]));
};
const card={cardId:1,deck:'MeguLit',answerShown:true,when:'flip',buttons:[1,2,3,4],intervals:['<1 分钟','6 分钟','1 天','4 天'],hasAudio:false,total:20,
 html:'<style>'+ANKI.CSS+'</style>'+render(ANKI.BACK)};
const GOAL=require('../../services/learning-goal.cjs');
const goal=GOAL.normalize({goals:['fun'],fun:{focus:['story','voice']},savedAt:1});
(async()=>{
 const d=await openDemo({fixtures:{
  learning_level:async()=>({level:'N3',setAt:1}),learning_goal:async()=>({goal,countdown:GOAL.countdown(goal),plan:GOAL.plan(goal)}),
  anki_status:async()=>({connected:true,decks:['MeguLit'],defaultDeck:'MeguLit',version:6}),
  anki_current:async()=>card,anki_practice:async()=>({done:true}),anki_sync:async()=>({imported:0,reviews:0})}});
 try{await d.go('learning','review',7000);await d.clean();await d.evaluate(`(()=>{const s=document.createElement('style');s.textContent='*{animation:none!important;transition:none!important}';document.head.append(s);return 1})()`);await sleep(2500);console.log(await d.evaluate(`document.querySelector('#main').innerText.slice(0,200)+' | '+!!document.querySelector('iframe')`));console.log(await d.shot('learning-review'));}finally{await d.close();}
})().catch(e=>{console.error(e);process.exit(1);});
