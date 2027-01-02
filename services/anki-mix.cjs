// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 勾几副一起背: a review of any decks the user ticked. Anki's own reviewer can only open one deck (and what is below it), so here MeguLit
   decides which card comes next and hands the rating to Anki (answerCards): interval, due date, the sibling cards to put off and the
   review record are Anki's work alone. No card changes its deck, no filtered deck is made.
   With nothing ticked none of this runs: the review goes through Anki's reviewer as before (services/anki-review.cjs).
   The numbers on the page and the cards of the session come from one place, plan(), asked anew after every card: a card answered in Anki
   or on a phone meanwhile is simply no longer in it.
   - learning cards come back when their time is up; up to 20 minutes early when nothing else is left, as in Anki
   - then reviews, the longest overdue first, with the new cards spread between them, one work after the other
   - new cards and reviews a day are counted over the whole selection, with the limits of its top deck; a deck below it whose own limits
     are smaller keeps those. Learning steps of a day or more count as reviews, as in Anki */
const {named,inDeck}=require('./anki-tidy.cjs');
const AHEAD=1200,KEY='anki-mix';
/* 「X::」 is the cards lying in X itself, without the decks below it: no deck in Anki can have such a name */
const alone=deck=>deck.endsWith('::'),nameOf=deck=>alone(deck)?deck.slice(0,-2):deck;
const within=deck=>alone(deck)?'('+inDeck(nameOf(deck))+')':named('deck',deck);
/* the decks a review of the ticked ones goes through */
const under=(chosen,all)=>all.filter(deck=>chosen.some(top=>alone(top)?deck===nameOf(top):deck===top||deck.startsWith(top+'::')));
const OVERDUE=['prop:due<=-30','prop:due>-30 prop:due<=-7','prop:due>-7 prop:due<0','prop:due=0'];

/* the same order all day, another one tomorrow */
function shuffled(ids,day){
 const mix=id=>{let x=(id^Math.floor(id/4294967296)^Math.imul(day,2654435761))>>>0;x=Math.imul(x^x>>>16,0x45d9f3b)>>>0;x=Math.imul(x^x>>>16,0x45d9f3b)>>>0;return (x^x>>>16)>>>0;};
 return ids.map(id=>[mix(id),id]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]).map(pair=>pair[1]);
}

class AnkiMix{
 constructor(reviewer,{now=()=>Date.now()}={}){this.reviewer=reviewer;this.db=reviewer.db;this.now=now;}
 call(action,params){return this.reviewer.call(action,params);}
 async many(actions){
  if(!actions.length)return [];
  const answers=await this.call('multi',{actions:actions.map(([action,params])=>({action,version:6,params}))});
  return answers.map(answer=>{if(answer?.error)throw Error(/unsupported action/i.test(answer.error)?'ANKI_UNSUPPORTED':'ANKI_FAILED');return answer&&Object.hasOwn(answer,'result')?answer.result:answer;});
 }
 get(){try{return JSON.parse(this.db.prepare('SELECT value FROM meta WHERE key=?').get(KEY)?.value||'null')||{decks:[]};}catch{return {decks:[]};}}
 set(state){this.db.prepare('INSERT OR REPLACE INTO meta VALUES (?,?)').run(KEY,JSON.stringify(state));}
 get active(){return this.get().active===true;}
 /* the ticked decks that are still there; one below another ticked deck adds nothing */
 chosen(decks,all){const there=[...new Set(decks)].filter(deck=>all.includes(nameOf(deck)));return there.filter(deck=>!there.some(other=>other!==deck&&!alone(other)&&deck.startsWith(other+'::')));}
 choose(decks){
  const list=[...new Set((Array.isArray(decks)?decks:[]).filter(deck=>typeof deck==='string'&&deck))].slice(0,500),state=this.get();
  this.set({...state,decks:list});return list;
 }
 /* cards of works the user has hidden are neither shown nor counted */
 hidden(){
  const {html}=require('../core/anki.cjs'),out=[],table=name=>this.db.prepare('SELECT 1 FROM sqlite_master WHERE name=?').get(name);
  for(const game of this.db.prepare('SELECT title FROM games WHERE hidden_at IS NOT NULL').all())for(const title of new Set([game.title,html(game.title)]))if(title)out.push('-'+named('Game',title));
  const notes=table('anki_links')?this.db.prepare('SELECT l.note_id id FROM anki_links l JOIN vocabulary v ON v.id=l.word_id WHERE NOT EXISTS (SELECT 1 FROM visible_vocabulary w WHERE w.id=v.id)').all().map(row=>row.id):[];
  if(notes.length)out.push('-nid:'+notes.join(','));
  return out.length?' '+out.join(' '):'';
 }
 async plan(decks){
  const all=await this.call('deckNames'),chosen=this.chosen(decks,all);
  const empty={decks:chosen,learning:[],later:null,reviews:[],fresh:[],due:0,new:0};
  if(!chosen.length)return empty;
  const units=under(chosen,all),tops=[...new Set(chosen.map(deck=>deck.split('::')[0]))].filter(deck=>all.includes(deck));
  const scope='('+chosen.map(within).join(' OR ')+')',open=' -is:suspended -is:buried'+this.hidden(),find=query=>['findCards',{query}];
  const configs=await this.many([...tops,...units].map(deck=>['getDeckConfig',{deck}])),configOf=new Map(units.map((deck,i)=>[deck,configs[tops.length+i]||{}]));
  const limit=key=>Math.max(...configs.slice(0,tops.length).map(c=>Number(c?.[key]?.perDay)||0));
  const revOf=deck=>Number(configOf.get(deck).rev?.perDay)||0,small=units.filter(deck=>revOf(deck)<limit('rev')),smallAt=3+OVERDUE.length+units.length*2;
  const found=await this.many([
   find(scope+' is:learn'+open),find(scope+' introduced:1'),find(scope+' rated:1 -introduced:1'),
   ...OVERDUE.map(days=>find(scope+' is:review -is:learn '+days+open)),
   ...units.flatMap(deck=>[find(inDeck(deck)+' is:new'+open),find(inDeck(deck)+' introduced:1')]),
   ...small.flatMap(deck=>[find(inDeck(deck)+' is:due'+open),find(inDeck(deck)+' rated:1 -introduced:1')])]);
  const [learnIds,,reviewed]=found,firsts=await this.firsts([...new Set(found[1])]),introduced=found[1].filter(id=>firsts.has(id)),day=Math.floor(this.now()/86400000),seconds=this.now()/1000;
  const learn=(await this.infos(learnIds)).filter(card=>card.cardId);
  /* queue 1: due at a second. queue 3: a step of a day or more, due like a review */
  const timed=learn.filter(card=>card.queue===1).sort((a,b)=>a.due-b.due),ready=timed.filter(card=>card.due<=seconds+AHEAD);
  const dayDue=learn.some(card=>card.queue===3)?new Set(await this.call('findCards',{query:scope+' is:learn is:due'+open})):new Set();
  const dailyDue=learn.filter(card=>card.queue===3&&dayDue.has(card.cardId)).map(card=>card.cardId);
  const reviewsDue=found.slice(3,3+OVERDUE.length).flatMap(ids=>shuffled(ids,day));
  const freshIn=units.map((deck,i)=>({deck,ids:[...found[3+OVERDUE.length+i*2]].sort((a,b)=>a-b),done:found[4+OVERDUE.length+i*2].filter(id=>firsts.has(id)).length,perDay:Number(configOf.get(deck).new?.perDay)||0}));
  const take=await this.apart(timed,[...dailyDue,...reviewsDue,...freshIn.flatMap(unit=>unit.ids)],configOf,scope,open);
  const reviewsLeft=Math.max(0,limit('rev')-reviewed.length-(found[1].length-introduced.length));
  const smallOf=new Map(small.flatMap((deck,i)=>found[smallAt+i*2].map(id=>[id,deck]))),leftIn=new Map(small.map((deck,i)=>[deck,revOf(deck)-found[smallAt+1+i*2].length]));
  const gather=(ids,most,flag)=>{
   const out=[];
   for(const id of ids){
    if(out.length>=most)break;
    const deck=smallOf.get(id);if(deck&&leftIn.get(deck)<=0||!take(id,flag))continue;
    if(deck)leftIn.set(deck,leftIn.get(deck)-1);out.push(id);
   }
   return out;
  };
  const daily=gather(dailyDue,reviewsLeft,c=>c.buryInterdayLearning),reviews=gather(reviewsDue,reviewsLeft-daily.length,c=>c.rev?.bury);
  /* Anki gives no new card once the reviews of the day are used up */
  const room=Math.min(Math.max(0,limit('new')-introduced.length),reviewsLeft-daily.length-reviews.length);
  const next=[],queues=freshIn.map(unit=>({...unit,left:Math.min(unit.perDay-unit.done,leftIn.get(unit.deck)??Infinity)}));
  while(next.length<room){
   const unit=queues.filter(q=>q.ids.length&&q.left>0).sort((a,b)=>a.done-b.done)[0];if(!unit)break;
   const id=unit.ids.shift();if(!take(id,c=>c.new?.bury))continue;
   next.push(id);unit.done++;unit.left--;
  }
  return {decks:chosen,learning:ready,later:timed[ready.length]?{at:timed[ready.length].due*1000,count:timed.length-ready.length}:null,
   reviews:[...daily,...reviews],fresh:next,due:ready.length+daily.length+reviews.length,new:next.length};
 }
 /* introduced:1 also finds a card that came with a due date and no history: its first answer was a review, not a new card */
 async firsts(ids){
  const out=new Set();
  for(let i=0;i<ids.length;i+=500)for(const [id,reviews] of Object.entries(await this.call('getReviewsOfCards',{cards:ids.slice(i,i+500)}))){
   const first=reviews.filter(one=>one.ease>0).sort((a,b)=>a.id-b.id)[0];if(first?.type===0)out.add(Number(id));
  }
  return out;
 }
 async infos(ids){const out=[];for(let i=0;i<ids.length;i+=200)out.push(...await this.call('cardsInfo',{cards:ids.slice(i,i+200)}));return out;}
 /* Two cards of one note on one day: Anki puts the second off when the deck's options say so (new.bury, rev.bury), and only once the first
    is answered. Left out of the plan from the start, the number on the page is the number of cards that come.
    → take(id,flag): may this card come today; a card that does holds back the others of its note. Ask only for cards the day has room for. */
 async apart(timed,ids,configOf,scope,open){
  if(![...configOf.values()].some(c=>c.new?.bury||c.rev?.bury||c.buryInterdayLearning))return ()=>true;
  const notes=await this.call('findNotes',{query:scope+' (is:due OR is:learn OR is:new)'+open});
  const noteOf=new Map(),siblings=[];
  for(let i=0;i<notes.length;i+=500)for(const note of await this.call('notesInfo',{notes:notes.slice(i,i+500)}))if(note.cards?.length>1)siblings.push(note);
  for(const note of siblings)for(const card of note.cards)noteOf.set(card,note.noteId);
  if(!noteOf.size)return ()=>true;
  const seen=new Set(timed.map(card=>card.note)),mine=ids.filter(id=>noteOf.has(id)),deckOf=new Map();
  for(const card of await this.infos(mine))deckOf.set(card.cardId,card.deckName);
  return (id,flag)=>{
   const note=noteOf.get(id);if(!note)return true;
   if(seen.has(note)&&flag(configOf.get(deckOf.get(id))||{}))return false;
   seen.add(note);return true;
  };
 }
 /* for the page: the ticked decks and what a review of them holds right now */
 async counts(){
  const {decks}=this.get();if(!decks.length)return {decks:[],due:0,new:0};
  const plan=await this.plan(decks);return {decks:plan.decks,due:plan.due,new:plan.new,...(plan.later?{later:plan.later}:{})};
 }
 /* beside the start button: the cards already due on each of the next days as things stand, how many reviews today holds in all (done and
    to do, the same all day), and the options the daily numbers are kept in, with the decks outside the selection that use the same
    options (others, the topmost of each): a changed number changes those too. single: one deck nothing is ticked with, reviewed by Anki's own reviewer */
 async outlook(decks,{single=false}={}){
  const all=await this.call('deckNames'),chosen=this.chosen((Array.isArray(decks)?decks:[]).filter(deck=>typeof deck==='string'),all);
  if(!chosen.length)return {decks:[],days:[],today:0,limits:[]};
  const scope='('+chosen.map(within).join(' OR ')+')',open=' -is:suspended'+this.hidden(),find=query=>['findCards',{query:scope+query}];
  /* several decks share the numbers of their top decks (plan); a deck alone goes through Anki with its own */
  const keepers=!single?[...new Set(chosen.map(deck=>nameOf(deck).split('::')[0]))].filter(deck=>all.includes(deck)):chosen.map(nameOf);
  const answers=await this.many([...[1,2,3,4,5,6].map(day=>find(' prop:due='+day+open)),find(' is:review -is:learn prop:due<=0 -is:buried'+open),find(' rated:1 -introduced:1'),...[...keepers,...all].map(deck=>['getDeckConfig',{deck}])]);
  const mine=new Set(under(chosen,all)),presets=answers.slice(8+keepers.length);
  const sharing=id=>{const decks=all.filter((deck,i)=>!mine.has(deck)&&presets[i]?.id===id);return decks.filter(deck=>!decks.some(top=>deck.startsWith(top+'::')));};
  const limits=new Map();
  for(const [i,deck] of keepers.entries()){const c=answers[8+i];if(c&&!limits.has(c.id))limits.set(c.id,{deck,preset:String(c.name||''),presetId:c.id,others:sharing(c.id),newPerDay:Number(c.new?.perDay)||0,revPerDay:Number(c.rev?.perDay)||0});}
  return {decks:chosen,days:answers.slice(0,6).map(ids=>ids.length),today:new Set([...answers[6],...answers[7]]).size,limits:[...limits.values()]};
 }
 async start(decks){
  if(decks)this.choose(decks);
  const state=this.get();
  await this.settle();
  /* Anki's own reviewer would keep showing a card that is answered here */
  await this.call('guiDeckBrowser').catch(()=>{});
  this.reviewer.saveSession(null);this.set({decks:state.decks,active:true,share:0});
  return this.next();
 }
 stop(){const {decks}=this.get();this.set({decks});}
 async next(){
  const state=this.get(),plan=await this.plan(state.decks),seconds=this.now()/1000;
  if(!plan.decks.length){this.stop();throw Error('ANKI_DECK_MISSING');}
  const {reviews,fresh}=plan,waiting=plan.learning.filter(card=>card.due<=seconds);
  let id,share=Number(state.share)||0;
  if(waiting.length)id=waiting[0].cardId;
  else if(reviews.length||fresh.length){
   share+=fresh.length/(reviews.length+fresh.length);
   const isNew=!reviews.length||fresh.length>0&&share>=1-1e-9;
   if(isNew)share=Math.max(0,share-1);
   id=isNew?fresh[0]:reviews[0];
  }else id=plan.learning[0]?.cardId;
  if(!id){this.reviewer.saveSession(null);this.set({decks:state.decks});return this.finished(plan);}
  this.set({...state,share});
  return this.show(id,plan);
 }
 async finished(plan){
  const out={done:true,finished:true,mix:true,decks:plan.decks,deck:plan.decks.length===1?plan.decks[0]:''};
  if(plan.later)out.later=plan.later;
  try{out.reviewedToday=Number(await this.call('getNumCardsReviewedToday'))||0;}catch{}
  return out;
 }
 stamp(card){return [card.reps,card.queue,card.due,card.interval].join();}
 async show(id,plan,shown=false){
  const [card]=await this.call('cardsInfo',{cards:[id]});if(!card?.cardId)throw Error('ANKI_CARD_CHANGED');
  const buttons=[1,2,3,4];
  this.reviewer.saveSession({mix:true,cardId:card.cardId,answerShown:shown,buttons,stamp:this.stamp(card),reps:card.reps});
  return {...await this.reviewer.face({...card,buttons},shown),mix:true,...(plan?{left:{due:plan.due,new:plan.new}}:{})};
 }
 /* the card that was on the page, or the next one when it was answered elsewhere meanwhile */
 async current(){
  await this.settle();
  const at=this.reviewer.session();
  if(at?.mix){const [card]=await this.call('cardsInfo',{cards:[at.cardId]});if(card?.cardId&&this.stamp(card)===at.stamp&&card.queue>=0)return this.show(at.cardId,await this.plan(this.get().decks),at.answerShown);}
  return this.next();
 }
 async showAnswer(id){
  const at=this.reviewer.session();if(!at?.mix||at.cardId!==id)throw Error('ANKI_CARD_CHANGED');
  const [card]=await this.call('cardsInfo',{cards:[id]});if(!card?.cardId||this.stamp(card)!==at.stamp)throw Error('ANKI_CARD_CHANGED');
  return this.show(id,null,true);
 }
 /* A rating that was on its way when MeguLit or the connection stopped: the card itself says whether Anki took it. Nothing is sent again. */
 async settle(){
  const at=this.reviewer.session();
  for(const action of this.db.prepare("SELECT * FROM anki_actions WHERE status='pending'").all()){
   if(this.reviewer.rating(action.operation_id)||!at?.mix||at.cardId!==action.card_id)continue;
   const [card]=await this.call('cardsInfo',{cards:[action.card_id]});
   if(card?.cardId&&card.reps>at.reps){this.record(action.operation_id,action.card_id,action.ease,action.created_at);this.done(action.operation_id,{done:false,settled:true});this.reviewer.saveSession(null);}
   else this.db.prepare("UPDATE anki_actions SET status='abandoned' WHERE operation_id=? AND status='pending'").run(action.operation_id);
  }
 }
 record(operationId,cardId,ease,at){this.db.prepare('INSERT OR IGNORE INTO anki_review_events VALUES (?,?,?,?)').run(operationId,cardId,ease,at);}
 done(operationId,result){this.db.prepare("UPDATE anki_actions SET status='done',result=? WHERE operation_id=?").run(JSON.stringify(result),operationId);}
 /* called by AnkiReviewer.grade, which has checked and written down the rating */
 async send({cardId,ease,operationId}){
  const at=this.reviewer.session(),[card]=await this.call('cardsInfo',{cards:[cardId]});
  if(!card?.cardId||card.queue<0||this.stamp(card)!==at.stamp){
   this.db.prepare("UPDATE anki_actions SET status='abandoned' WHERE operation_id=?").run(operationId);
   throw Error('ANKI_CARD_CHANGED');
  }
  const answer=await this.call('answerCards',{answers:[{cardId,ease}]});
  if(answer?.[0]!==true)throw Error('ANKI_FAILED');
  this.record(operationId,cardId,ease,Math.floor(this.now()/1000));
  this.reviewer.saveSession(null);
  return this.next();
 }
}
module.exports={AnkiMix};
