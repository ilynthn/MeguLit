// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 整理旧卡: cards made before every work had a deck of its own go to that deck, when the user asks for it.
   preview lists what would move, apply moves exactly that, undo puts every card back. Only the deck of a card changes (Anki's changeDeck):
   its schedule, its history, its fields and its tags stay as they are, and no deck is deleted.
   - Only MeguLit's own cards (tag megulit_megumin) are looked at, and only where MeguLit itself put them: the deck of the language or the
     deck of the card's own kind of source right below it. A card anywhere else was moved there by the user.
   - A card whose work is not certain stays.
   - One thing at a time (inLine), and every Anki profile has its own record: another profile's last move is neither offered nor undone.
   - Where each card was is on disk (data/anki-tidy.json) before the first one moves, so a move that broke off half way can be undone too. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const decks=require('../core/anki-deck.cjs'),{Anki}=require('../core/anki.cjs'),{cleanV4}=require('../core/v4-config.cjs');
const WORKS=['game','novel','manga','video'],PART=500;

/* a name inside an Anki search: quotes end it, * and _ stand for other letters */
const named=(field,name)=>'"'+field+':'+String(name).replace(/[\\"*_]/g,'\\$&')+'"';
const inDeck=name=>named('deck',name)+' -'+named('deck',name+'::').slice(0,-1)+'*"';
const plain=value=>String(value||'').replace(/<[^>]+>/g,'').replace(/&nbsp;/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&').trim();
const part=(list,size=PART)=>Array.from({length:Math.ceil(list.length/size)},(_,i)=>list.slice(i*size,(i+1)*size));

/* every request makes its own AnkiTidy, so the queue is out here */
let line=Promise.resolve();
const inLine=run=>{const mine=line.then(run);line=mine.catch(()=>{});return mine;};
/* the last move of this profile that can still be taken back. A run or a profile without a name matches anyone. */
const lastOf=(runs,profile)=>runs.findLast(run=>run.state!=='undone'&&(!run.profile||!profile||run.profile===profile));

class AnkiTidy{
 constructor({root,db,config={},locale='zh',anki=new Anki()}){
  /* the decks of the works, also for a user who has new cards sorted in another way */
  this.root=root;this.db=db;this.config={...cleanV4(config),ankiDeckSplit:'work'};this.locale=locale;this.anki=anki;this.file=path.join(root,'data','anki-tidy.json');
 }
 call(action,params){return this.anki.call(this.config,action,params);}
 runs(){
  let text;try{text=fs.readFileSync(this.file,'utf8');}catch(error){if(error.code==='ENOENT')return [];throw error;}
  let runs;try{runs=JSON.parse(text)?.runs;}catch{}if(!Array.isArray(runs))throw Error('ANKI_TIDY_RECORD');
  return runs;
 }
 write(runs){
  fs.mkdirSync(path.dirname(this.file),{recursive:true});
  const temporary=this.file+'.tmp',fd=fs.openSync(temporary,'w');
  try{fs.writeFileSync(fd,JSON.stringify({version:1,runs}));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  fs.renameSync(temporary,this.file);
 }
 profile(){return this.call('getActiveProfile').then(name=>String(name||''),()=>'');}
 /* what MeguLit knows of its works: title → the works of that name, and the note of a word → the game of its example line */
 library(){
  const byTitle=new Map(),books=require('./learning-books.cjs'),has=name=>this.db.prepare("SELECT 1 FROM sqlite_master WHERE name=?").get(name);
  const add=(title,source)=>{const key=plain(title);if(!key)return;const list=byTitle.get(key)||[];if(!list.some(s=>s.kind===source.kind&&s.workId===source.workId))list.push(source);byTitle.set(key,list);};
  for(const g of this.db.prepare('SELECT id,title,hidden_at FROM games').all())add(g.title,{kind:'game',workId:g.id,title:g.title,hidden:!!g.hidden_at});
  for(const b of this.db.prepare('SELECT id,title FROM novels').all())add(b.title,books.cardSource(this.db,this.root,b.id));
  if(has('video_works'))for(const v of this.db.prepare('SELECT id,title FROM video_works').all())add(v.title,{kind:'video',workId:v.id,title:v.title});
  return {byTitle,works:decks.knownNames(this.root).works};
 }
 sourceOf(note,library){
  const tags=note.tags||[],after=name=>tags.find(t=>t.startsWith(name))?.slice(name.length)||'';
  const from=after('megulit::from::'),work=after('megulit::work::'),title=plain(note.fields?.Game?.value);
  if(from&&!WORKS.includes(from))return null;
  let source=null;
  if(work){
   const known=Object.entries(library.works).find(([key,name])=>key.startsWith(from+':')&&decks.tagText(name)===work);
   if(known){
    const id=known[0].slice(from.length+1);
    /* a volume named by 1.4.49 belongs to its series now */
    source=(from==='novel'||from==='manga')&&require('./learning-books.cjs').cardSource(this.db,this.root,id)||{kind:from,workId:id,title:known[1]};
   }
  }
  if(!source){
   const list=(library.byTitle.get(title)||[]).filter(s=>!from||s.kind===from);
   /* two games of one name are one deck; a game and a novel of one name are not told apart */
   if(!list.length||new Set(list.map(s=>s.kind)).size>1)return null;
   source=list[0];
  }
  return source.hidden||source.kind==='game'&&this.db.prepare('SELECT 1 FROM games WHERE id=? AND hidden_at IS NOT NULL').get(source.workId)?null:source;
 }
 async plan(){
  const all=await this.call('deckNames'),library=this.library(),moves=new Map();let unknown=0;
  const names=kind=>new Set([...decks.KINDS[kind],decks.knownNames(this.root).sources[kind]].filter(Boolean));
  const codes=new Set(['ja',...Object.values(decks.deckLanguages(this.config,all))]);
  for(const code of codes){
   const parent=decks.parentOf(this.config,code),places=[[parent,''],...WORKS.flatMap(kind=>[...names(kind)].map(name=>[parent+'::'+name,kind]))],seen=new Set();
   for(const [deck,kind] of places){
    if(seen.has(deck)||!all.includes(deck))continue;seen.add(deck);
    const ids=await this.call('findNotes',{query:inDeck(deck)+' tag:megulit_megumin'});
    for(const some of part(ids))for(const note of await this.call('notesInfo',{notes:some})){
     const source=this.sourceOf(note,library);
     if(!source){unknown+=note.cards.length;continue;}
     /* 漫画 is one name in two languages and 小说 another: the deck's kind is any it stands for */
     if(kind&&!names(source.kind).has(deck.slice(parent.length+2)))continue;
     const to=decks.place({root:this.root,config:this.config,language:code,source,locale:this.locale,remember:false}).deck;
     if(to===deck)continue;
     const key=deck+'\n'+to;if(!moves.has(key))moves.set(key,{from:deck,to,parent,language:code,kind:source.kind,workId:source.workId,title:to.split('::').at(-1),cards:[]});
     moves.get(key).cards.push(...note.cards);
    }
   }
  }
  /* a note can have cards in several decks: only those that are in this one */
  for(const move of moves.values()){const here=new Set(await this.call('findCards',{query:inDeck(move.from)+' tag:megulit_megumin'}));move.cards=move.cards.filter(id=>here.has(id)).sort((a,b)=>a-b);}
  const list=[...moves.values()].filter(m=>m.cards.length);
  return {moves:list,unknown,token:crypto.createHash('sha256').update(JSON.stringify(list.map(m=>[m.from,m.to,m.cards]))).digest('hex')};
 }
 /* the same profile as when the cards were listed */
 async still(profile){const now=await this.profile();if(profile&&now&&now!==profile)throw Error('ANKI_TIDY_PROFILE');}
 describe({moves,unknown,token},profile){
  const works=new Map();
  for(const m of moves){const w=works.get(m.to)||{deck:m.to,kind:m.kind,workId:m.workId,title:m.title,language:m.language,cards:0};w.cards+=m.cards.length;works.set(m.to,w);}
  const last=lastOf(this.runs(),profile);
  return {works:[...works.values()].sort((a,b)=>b.cards-a.cards||a.deck.localeCompare(b.deck)),cards:moves.reduce((n,m)=>n+m.cards.length,0),unknown,token,
   undo:last?{id:last.id,at:last.at,cards:last.moves.reduce((n,m)=>n+m.cards.length,0)}:null};
 }
 async preview(){const profile=await this.profile();return this.describe(await this.plan(),profile);}
 /* token: of the list the user saw. Anything that changed since then is shown again instead of moved. */
 apply(token){return inLine(()=>this.move(token));}
 undo(id){return inLine(()=>this.putBack(id));}
 async move(token){
  const profile=await this.profile(),plan=await this.plan();
  if(plan.token!==token)return {...this.describe(plan,profile),changed:true};
  if(!plan.moves.length)return {...this.describe(plan,profile),moved:0};
  const runs=this.runs(),run={id:crypto.randomUUID(),at:Date.now(),state:'moving',profile,moves:plan.moves.map(({from,to,cards})=>({from,to,cards}))};
  this.write([...runs,run]);
  for(const move of plan.moves){
   await this.still(profile);
   decks.place({root:this.root,config:this.config,language:move.language,source:move,locale:this.locale});/* the name is this work's from now on */
   await this.anki.ensureDeck(this.config,move.to,move.parent);
   for(const cards of part(move.cards))await this.call('changeDeck',{cards,deck:move.to});
  }
  run.state='done';this.write([...runs,run]);
  return {...this.describe(await this.plan(),profile),moved:run.moves.reduce((n,m)=>n+m.cards.length,0)};
 }
 /* the last tidying goes back. A card the user has moved on since then stays where they put it. */
 async putBack(id){
  const runs=this.runs(),asked=runs.find(one=>one.id===id),profile=await this.profile();
  if(asked?.profile&&profile&&asked.profile!==profile)throw Error('ANKI_TIDY_PROFILE');
  const run=lastOf(runs,profile);if(!run||run!==asked)throw Error('ANKI_TIDY_UNDONE');
  let moved=0,kept=0;
  for(const {from,to,cards} of run.moves){
   await this.still(profile);
   const there=new Set(await this.call('findCards',{query:inDeck(to)})),back=cards.filter(card=>there.has(card));
   if(back.length)await this.anki.ensureDeck(this.config,from,from.split('::').slice(0,-1).join('::'));
   for(const some of part(back))await this.call('changeDeck',{cards:some,deck:from});
   moved+=back.length;kept+=cards.length-back.length;
  }
  run.state='undone';this.write(runs);
  return {...this.describe(await this.plan(),profile),back:moved,kept};
 }
}
/* was there a tidying within the last month that can still be taken back: then the page offers it */
function undoable(root,profile=''){try{const run=lastOf(JSON.parse(fs.readFileSync(path.join(root,'data','anki-tidy.json'),'utf8')).runs,profile);return !!run&&Date.now()-run.at<30*86400000;}catch{return false;}}
module.exports={undoable,AnkiTidy,named,inDeck};
