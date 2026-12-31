// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31 a card made while Anki is closed, syncing or gone half way used to be lost with an error line. It is kept here, whole (its
   words, voice and picture), one file per card under data/anki-queue, and goes to Anki in the order it was made once Anki answers. A
   card leaves the folder only after Anki was asked for the note again and has it. What Anki refuses (its note type is gone, a field is
   missing) stays with the reason until the user sends it again or deletes it.
   Sending a card twice makes no second note: Anki.sync finds the note by the word's tag, which is also what makes a card safe to
   keep when Anki went away before saying whether it had written it.
   The idea of a queue that lets go of a card only once it has arrived is Fushi's (THIRD-PARTY.md). */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {Anki,noteKey}=require('../core/anki.cjs');
const VERSION=1,CHECK_EVERY=15000,TRIES=5;
const clip=(value,max)=>String(value??'').slice(0,max);

class CardQueue{
 constructor(root,{fetcher=(...args)=>fetch(...args)}={}){
  this.root=root;this.dir=path.join(root,'data','anki-queue');this.anki=new Anki(fetcher,{mediaDir:require('../core/anki-media-cache.cjs').dirFor(root)});
  this.sending=new Map();this.arrived=new Map();this.tries=new Map();this.runtime=null;this.timer=null;
 }
 config(){return require('../core/v4-config.cjs').cleanV4(require('../core/json-file.cjs').readKept(path.join(this.root,'data','config','v4-preferences.json')));}
 log(line){try{require('../core/log-sink.cjs').append(path.join(this.root,'logs','anki-queue.log'),new Date().toISOString()+' '+line+'\n');}catch{}}
 file(id){return path.join(this.dir,id+'.json');}
 read(id){try{const card=JSON.parse(fs.readFileSync(this.file(id),'utf8'));return card?.version===VERSION&&card.word&&typeof card.word==='object'?card:null;}catch{return null;}}
 write(card){
  fs.mkdirSync(this.dir,{recursive:true});
  const file=this.file(card.id),temporary=file+'.tmp',fd=fs.openSync(temporary,'w');
  try{fs.writeFileSync(fd,JSON.stringify(card));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  fs.renameSync(temporary,file);
  this.cards.set(card.id,this.summary(card));
 }
 summary({id,key,word,state,code,reason}){return {id,key,word:clip(word.base||word.surface,80),sentence:clip(word.sentence,200),state:state==='refused'?'refused':'waiting',code:code||'',reason:reason||''};}
 /* id → summary, in the order the cards were made. A file that does not read is left where it is and not counted. */
 get cards(){
  if(this.kept)return this.kept;
  this.kept=new Map();
  let names=[];try{names=fs.readdirSync(this.dir).filter(name=>/^[\w-]+\.json$/.test(name)).sort();}catch{}
  for(const name of names){const card=this.read(name.slice(0,-5));if(card&&card.id===name.slice(0,-5))this.kept.set(card.id,this.summary(card));else this.log('unreadable '+name);}
  return this.kept;
 }
 /* what the pages show */
 status(){const list=[...this.cards.values()];return {waiting:list.filter(c=>c.state==='waiting').length,refused:list.filter(c=>c.state==='refused').map(({id,word,sentence,code,reason})=>({id,word,sentence,code,reason}))};}
 identity(word){return JSON.stringify(['',word.studyLanguage||'',word.studyKey||noteKey(word)]);}
 forget(id){fs.rmSync(this.file(id),{force:true});this.cards.delete(id);this.tries.delete(id);}
 /* the card now in Anki, or the newer one just kept, is the word's last one, as it is when both go to Anki at once */
 replace(key,except){for(const card of [...this.cards.values()])if(card.key===key&&card.id!==except)this.forget(card.id);}
 keep(card,error){
  const last=[...this.cards.keys()].at(-1),at=Math.max(Date.now(),last?Number(last.split('-')[0])+1:0);
  const id=String(at).padStart(14,'0')+'-'+crypto.randomBytes(4).toString('hex');
  this.write({version:VERSION,id,at,...card,...this.verdict(error)});this.replace(card.key,id);
  this.log('kept '+id+' '+error.message);this.watch();
  return id;
 }
 verdict(error){return error.code==='ANKI_UNREACHABLE'?{state:'waiting'}:{state:'refused',code:error.kind||'',reason:clip(error.message,300)};}
 /* One card to Anki. Answers what Anki.sync answers, or {queued} when Anki could not be reached; what Anki refuses is kept too and
    the reason thrown on. source: where the word was met, which decides the card's deck and tags once and for all (core/anki-deck.cjs). */
 async save(word,config,audio,extra={},{client=this.anki,before,source,context={}}={}){
  const key=this.identity(word);
  ({config,extra}=this.placed(word,config,extra,source));
  const done=await this.turn(key);
  try{return await this.saveNow(key,word,config,audio,extra,{client,before,source,context});}finally{done();}
 }
 placed(word,config,extra,source){
  const place=require('../core/anki-deck.cjs').place({root:this.root,config,language:word.studyLanguage,source,locale:require('./store.cjs').publicPreferences(this.root)?.language});
  return {config:word.studyLanguage?config:{...config,ankiDeck:place.parent},extra:{...extra,place}};
 }
 /* one note at a time for a word: two that look for the card at the same moment both find none and make one each */
 async turn(key){
  while(this.sending.has(key))await this.sending.get(key);
  let settle;this.sending.set(key,new Promise(resolve=>{settle=resolve;}));
  return ()=>{this.sending.delete(key);settle();};
 }
 async saveNow(key,word,config,audio,extra,{client,before,source,context}){
  let result;
  try{await before?.();result=await client.sync(word,config,audio,extra);}
  catch(error){
   if(!keepable(error))throw error;
   let id;try{id=this.keep({key,deck:config.ankiDeck,model:config.ankiModel,source,word,audio:audio||null,extra,context},error);}
   catch(failure){this.log('not kept: '+failure.message);throw error;}
   if(error.code!=='ANKI_UNREACHABLE'){error.kept=true;throw error;}
   return {queued:id,waiting:this.status().waiting,updated:false,screenshotAttached:!!extra.screenshot};
  }
  this.replace(key);
  if(this.status().waiting)this.flush().catch(()=>{});
  return result;
 }
 /* the word book's row of a kept card: its note is linked to it once it has one */
 bind(id,wordId){
  if(!Number.isSafeInteger(wordId))return;
  if(this.arrived.has(id))return this.link(wordId,this.arrived.get(id));
  const card=this.cards.has(id)&&this.read(id);if(card)this.write({...card,context:{...card.context,wordId}});
 }
 link(wordId,noteId){
  const db=require('./store.cjs').openStore(this.root);
  try{
   if(!db.prepare('SELECT 1 FROM vocabulary WHERE id=?').get(wordId))return;
   require('./anki-sync.cjs').schema(db);
   const other=db.prepare('SELECT word_id FROM anki_links WHERE note_id=?').get(noteId);
   if(other&&other.word_id!==wordId)return;
   require('./anki-sync.cjs').link(db,wordId,noteId);
   db.prepare("UPDATE vocabulary SET original=json_set(original,'$.noteId',?) WHERE id=? AND json_valid(original)").run(noteId,wordId);
  }finally{db.close();}
 }
 /* everything that waits, oldest first; stops at the first card Anki cannot be reached for */
 flush(){return this.flushing??=this.sendAll().finally(()=>{this.flushing=null;});}
 async sendAll(){
  const current=this.config();
  try{await this.anki.call(current,'version');}catch{return;}
  for(const {id,state} of [...this.cards.values()]){
   if(this.stopped)return;
   if(state!=='waiting'||!this.cards.has(id))continue;
   let card;
   const done=await this.turn(this.cards.get(id).key);
   try{
    if(this.cards.get(id)?.state!=='waiting')continue;/* the same word went in, or was deleted, while this one waited its turn */
    card=this.read(id);if(!card){this.cards.delete(id);continue;}
    const config={...current,ankiDeck:card.deck||card.extra?.place?.parent||current.ankiDeck,ankiModel:card.model||current.ankiModel};
    const {id:noteId}=await this.anki.sync(card.word,config,card.audio,card.extra);
    const [note]=await this.anki.call(config,'notesInfo',{notes:[noteId]});
    if(!note||note.noteId!==noteId)throw Object.assign(Error('Anki 没有确认收到这张卡'),{code:'ANKI_UNREACHABLE'});
    /* read again: bind() may have named the row while the card was on its way */
    const wordId=this.read(id)?.context?.wordId;
    this.arrived.set(id,noteId);this.forget(id);this.log('sent '+id);
    if(Number.isSafeInteger(wordId))try{this.link(wordId,noteId);}catch(error){this.log('link '+error.message);}
    require('./card-voice.cjs').isolate({root:this.root,runtime:this.runtime,config,extra:card.extra,...card.context?.voice});
   }catch(error){
    if(!this.cards.has(id))continue;/* deleted meanwhile */
    const again=error.code==='ANKI_UNREACHABLE'&&(error.busy||(this.tries.set(id,(this.tries.get(id)||0)+1),this.tries.get(id)<TRIES)||!await this.anki.call(current,'version').then(()=>true,()=>false));
    if(again)return;
    this.write({...this.read(id)||card,state:'refused',code:error.kind||'',reason:clip(error.message,300)});
    this.log('refused '+id+' '+error.message);
   }finally{done();}
  }
 }
 /* the refused ones go again, now into the deck and note type of the settings */
 async retry(id){
  for(const {id:one,state} of [...this.cards.values()]){
   if(state!=='refused'||id&&one!==id)continue;
   const card=this.read(one);if(!card)continue;
   this.tries.delete(one);this.write({...card,state:'waiting',code:'',reason:'',model:'',deck:'',extra:this.placed(card.word,this.config(),card.extra,card.source).extra});
  }
  await this.flushing;await this.flush();
  return this.status();
 }
 remove(id){if(this.cards.has(id))this.forget(id);return this.status();}
 /* Anki may be opened at any time, also by the user: while cards wait it is asked now and then */
 start(runtime){this.runtime=runtime;this.stopped=false;this.watching=true;this.watch();}
 watch(){
  if(!this.watching||this.stopped||this.timer||!this.status().waiting)return;
  this.timer=setTimeout(()=>{this.timer=null;this.flush().catch(error=>this.log('flush '+error.message)).finally(()=>this.watch());},CHECK_EVERY);
  this.timer.unref?.();
 }
 async stop(){this.stopped=true;clearTimeout(this.timer);this.timer=null;await this.flushing?.catch(()=>{});}
}
/* a failure that is about Anki, not about the word itself */
const keepable=error=>error?.code==='ANKI_UNREACHABLE'||error?.code==='ANKI_REFUSED'||/^STUDY_ANKI_(?:CONFLICT|SAVE)$/.test(error?.code||'')||/^ANKI_MODEL_/.test(error?.message||'');

const queues=new Map();
function of(root){const key=path.resolve(root);if(!queues.has(key))queues.set(key,new CardQueue(root));return queues.get(key);}
module.exports={CardQueue,of};
