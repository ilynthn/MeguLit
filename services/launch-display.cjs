// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 (owner: 「不如启动的时候给个选择是开遮盖框还是原文替换」) how a game's dialogue is shown, picked by the user when the
   game is first started with learning on, and changed later under 启动选项 on its page. The pick is the work's own cover-mode
   switch, the one Alt+T turns (game-style-profiles.json, entries[<exe key>].prefs.coverFrame), so a change in either place is the
   same setting; coverFrameSource 'user' only records that the user answered, so the question is not asked again. A frame the user
   turned on in Alt+T counts as answered too, and turning the switch there, on or off, marks it answered (gal.js currentForm).
   A display-only entry is not a placed one: the work still starts at the new-work place (game-profile.js capsuleOnly). The program never picks: nothing here runs without the user's click. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const floatingBox=require('../web/reader/modules/floating-box.js');
const DISPLAYS=['embed','cover'];
const file=root=>path.join(root,'data','config','game-style-profiles.json');
/* the whole document, untouched except for the one entry: an unreadable file is never overwritten */
function readDocument(root){
 try{
  const value=JSON.parse(fs.readFileSync(file(root),'utf8'));
  if(!value||typeof value!=='object'||Array.isArray(value)||value.entries!=null&&(typeof value.entries!=='object'||Array.isArray(value.entries)))throw Error();
  return value;
 }catch(error){
  if(error.code==='ENOENT')return {};
  throw Error('LAUNCH_DISPLAY_UNAVAILABLE');
 }
}
function writeDocument(root,value){
 const target=file(root),tmp=target+'.'+crypto.randomUUID()+'.tmp';
 fs.mkdirSync(path.dirname(target),{recursive:true});
 try{fs.writeFileSync(tmp,JSON.stringify(value,null,1),{flag:'wx',flush:true});fs.renameSync(tmp,target);}
 finally{fs.rmSync(tmp,{force:true});}
}
function game(db,id){
 const row=db.prepare('SELECT id,title,executable FROM games WHERE id=? AND removed_at IS NULL').get(id);
 if(!row)throw Error('GAME_NOT_FOUND');
 return row;
}
/* the work's key: the SHA-256 (core/auto-profile.cjs) of the program its start runs, the one the reader hashes when it binds
   (a language launcher such as fata_jp.exe hands off to fata.exe: krkr-lang.cjs gameProgram, the same answer the launch uses) */
const keyOf=(root,row)=>row.executable?require('../core/auto-profile.cjs').exeKey(root,require('./original-engines/krkr-lang.cjs').gameProgram(row.executable)):Promise.resolve('');
function displayOf(prefs){
 if(prefs?.coverFrame===true)return 'cover';
 return prefs?.coverFrameSource==='user'?'embed':'';
}
/* available: the work can hold the setting (its program file is there); ask: it has not been answered yet; value: '' until it is */
async function state(db,root,id){
 /* one way to show it: nothing to ask or to choose, whatever was answered before */
 if(!floatingBox.shown)return {available:false,ask:false,value:''};
 const key=await keyOf(root,game(db,id));
 if(!key)return {available:false,ask:false,value:''};
 const value=displayOf(readDocument(root).entries?.[key]?.prefs);
 return {available:true,ask:!value,value};
}
async function save(db,root,id,display,runtime){
 if(!DISPLAYS.includes(display))throw Error('LAUNCH_DISPLAY_INVALID');
 const row=game(db,id),key=await keyOf(root,row);
 if(!key)throw Error('LAUNCH_DISPLAY_UNAVAILABLE');
 const document=readDocument(root),entries={...(document.entries||{})};
 const entry=entries[key]||{name:String(row.title||'').slice(0,240),prefs:{},sizes:1,savedAt:0,textSavedAt:0,positionSavedAt:0};
 entries[key]={...entry,prefs:{...(entry.prefs||{}),coverFrame:display==='cover',coverFrameSource:'user'}};
 writeDocument(root,{...document,version:document.version||3,entries});
 /* the reader keeps the profiles in memory: its next save starts from the file (services/runtime.cjs settingsSaved does the same) */
 try{runtime?.reader?.gal?.styleSync?.reloadProfiles?.();}catch{}
 return {available:true,ask:false,value:display};
}
module.exports={DISPLAYS,state,save,displayOf};
