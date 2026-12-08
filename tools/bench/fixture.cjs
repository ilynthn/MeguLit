// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Synthetic MeguLit installs for the benchmarks (tools/bench/run.cjs). Everything lives in a fresh temp folder that
   MEGULIT_ROOT points at; nothing reads or writes a real install. The program's own read-only runtime (python,
   reading, dictionaries) can be linked in with --runtime for the cases that need the tokenizer. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');

function makeRoot(label='bench'){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-'+label+'-'));
 for(const dir of ['data/config','cache','logs'])fs.mkdirSync(path.join(root,dir),{recursive:true});
 return root;
}

/* links the install's runtime folders read-only into the temp root (junctions on Windows need no admin) */
function linkRuntime(root,runtime){
 if(!runtime)return false;
 fs.mkdirSync(path.join(root,'runtime'),{recursive:true});
 for(const dir of ['python','reading','dictionaries']){
  const from=path.join(runtime,dir);if(!fs.existsSync(from))return false;
  fs.symlinkSync(from,path.join(root,'runtime',dir),'junction');
 }
 return true;
}

function removeRoot(root){
 /* junctions first, so rmSync never walks into the linked runtime */
 const linked=path.join(root,'runtime');
 if(fs.existsSync(linked))for(const name of fs.readdirSync(linked)){try{fs.unlinkSync(path.join(linked,name));}catch{try{fs.rmdirSync(path.join(linked,name));}catch{}}}
 try{fs.rmSync(root,{recursive:true,force:true,maxRetries:3});}catch{}
}

const KANJI='日本語学習言葉気持約束世界時間今日明日学校先生友達家族物語音楽季節空海山川花雨雪風夜朝夢心声手目耳口顔';
const KANA='あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん';
/* a fixed pseudo-random sequence, so every run seeds the same rows */
function rng(seed=12345){let s=seed>>>0;return ()=>((s=(s*1664525+1013904223)>>>0)/4294967296);}
function word(r,n=2){let w='';for(let i=0;i<n;i++)w+=KANJI[Math.floor(r()*KANJI.length)];return w;}
function kana(r,n=4){let w='';for(let i=0;i<n;i++)w+=KANA[Math.floor(r()*KANA.length)];return w;}
function line(r,n=30){let s='「';while(s.length<n)s+=r()<0.4?word(r,1+Math.floor(r()*2)):kana(r,1+Math.floor(r()*3));return s+'。」';}

/* games, reading sessions and events, vocabulary with examples and lookups: a long-time player's library */
/* exeRoot: each game's program is a real (tiny) file under it, as on a player's disk; without it the paths do not exist */
function seedLibrary(db,{games=2000,sessions=4000,events=20000,words=5000,lookups=8000,now=Math.floor(Date.now()/1000),exeRoot=''}={}){
 const r=rng();
 const exe=i=>{if(!exeRoot)return 'C:\\Games\\Bench'+i+'\\game'+i+'.exe';const dir=path.join(exeRoot,'Bench'+i);fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,'game'+i+'.exe');fs.writeFileSync(file,'MZ'+i);return file;};
 db.exec('BEGIN');
 try{
  const g=db.prepare('INSERT INTO games(id,title,executable,cover,source,status,last_launched_at,original) VALUES(?,?,?,?,?,?,?,?)');
  for(let i=1;i<=games;i++)g.run('game-'+i,'作品 '+word(r,3)+' '+i,exe(i),'','library','active',i%3?now-i*600:null,JSON.stringify({library:{engine:i%2?'KiriKiri':'Siglus',localeMode:'off'}}));
  const s=db.prepare('INSERT INTO reading_sessions(game_id,started_at,ended_at,active_seconds,characters,sentences) VALUES(?,?,?,?,?,?)');
  for(let i=0;i<sessions;i++){const start=now-Math.floor(r()*365*86400);s.run('game-'+(1+Math.floor(r()*games)),start,start+1800,1200,3000,120);}
  const e=db.prepare('INSERT INTO reading_events(session_id,game_id,text,read_at,active_seconds) VALUES(?,?,?,?,?)');
  for(let i=0;i<events;i++)e.run(1+Math.floor(r()*sessions),'game-'+(1+Math.floor(r()*games)),line(r),now-Math.floor(r()*365*86400),5);
  const v=db.prepare('INSERT INTO vocabulary(spelling,reading,definitions,status,created_at,original) VALUES(?,?,?,?,?,?)');
  const x=db.prepare('INSERT INTO examples(word_id,game_id,text,translation,created_at,original) VALUES(?,?,?,?,?,?)');
  const seen=new Set();
  for(let i=0;seen.size<words;i++){const w=word(r,2+(i%2));if(seen.has(w))continue;seen.add(w);const id=v.run(w,kana(r,4),JSON.stringify(['释义 '+i]),Math.floor(r()*5),now-i*60,'{}').lastInsertRowid;x.run(id,'game-'+(1+Math.floor(r()*games)),line(r),'译文',now-i*60,'{}');}
  const l=db.prepare('INSERT INTO lookup_events(game_id,surface,occurred_at,operation_id) VALUES(?,?,?,?)');
  const list=[...seen];for(let i=0;i<lookups;i++)l.run('game-'+(1+Math.floor(r()*games)),list[Math.floor(r()*list.length)],now-Math.floor(r()*90*86400),'bench-op-'+i);
  db.exec('COMMIT');
 }catch(error){db.exec('ROLLBACK');throw error;}
 return {words:[...new Set()]};
}

module.exports={makeRoot,linkRuntime,removeRoot,seedLibrary,rng,word,kana,line};
