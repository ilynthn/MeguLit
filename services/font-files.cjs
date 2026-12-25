// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 (cloud runs: S49, S52, S60) the reader page stood still for 0.5 to 10 s in the middle of a game: the first sentence, or any later one
   with characters not seen yet. The browser maps a Windows font file into memory and reads it from the disk only where it needs a character, one small
   piece after another, on the page's main thread, inside the layout of the line (a 3.6 s layout used 0.1 s of processor time). Once the files are in
   Windows' file cache the same lines take no such time, and they stay there until memory runs short or the PC restarts.
   So the files the reader draws with are read once, in the background, when MeguLit starts: from front to back, one at a time, nothing is kept.
   web/reader/font-warmup.js loads the faces in the page itself; it reads a dozen characters of each, not the rest of the file. */
const fs=require('node:fs'),path=require('node:path');
/* what the interface is written in (web/*.css, web/reader): the first picture needs these */
const INTERFACE=['msyh.ttc','msyhbd.ttc','YuGothR.ttc','YuGothM.ttc','YuGothB.ttc','SegUIVar.ttf','segoeui.ttf','segoeuib.ttf','seguisym.ttf','CascadiaMono.ttf','consola.ttf'];
/* what a line falls back to when the font the game names is not installed or lacks a character (core/game-style.js, gal.js 'engine:') */
const FALLBACK=['msgothic.ttc','msmincho.ttc','simsun.ttc','times.ttf','arial.ttf'];
/* the fonts to choose from in the settings (core/game-style.js fontOptions) that come with Windows and are not in the lists above */
const CHOICES={meiryo:['meiryo.ttc','meiryob.ttc'],round:['meiryo.ttc','meiryob.ttc'],meiryoUI:['meiryo.ttc','meiryob.ttc'],yuMincho:['yumin.ttf','yumindb.ttf'],
 bizUDGothic:['BIZ-UDGothicR.ttc','BIZ-UDGothicB.ttc'],bizUDPGothic:['BIZ-UDGothicR.ttc','BIZ-UDGothicB.ttc'],bizUDMincho:['BIZ-UDMinchoM.ttc'],bizUDPMincho:['BIZ-UDMinchoM.ttc'],
 simhei:['simhei.ttf'],patch:['simhei.ttf'],kaiti:['simkai.ttf'],fangsong:['simfang.ttf'],dengxian:['Deng.ttf','Dengb.ttf'],jhenghei:['msjh.ttc','msjhbd.ttc'],jhengheiUI:['msjh.ttc','msjhbd.ttc'],
 mingliu:['mingliub.ttc'],pmingliu:['mingliub.ttc']};
const json=file=>{try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch{return null;}};
/* the fonts picked for every game and for single games */
function picked(root){const folder=path.join(root,'data','config'),out=[];
 for(const prefs of [json(path.join(folder,'gal-preferences.json')),...Object.values(json(path.join(folder,'game-style-profiles.json'))?.entries||{}).map(e=>e?.prefs)])
  for(const key of ['japaneseFont','chineseFont','rubyFont'])for(const file of Object.hasOwn(CHOICES,prefs?.[key])?CHOICES[prefs[key]]:[])out.push(file);
 return out;}
const files=root=>[...new Set([...INTERFACE,...FALLBACK,...picked(root)])];
/* a file that is not on this PC is passed over -> {files, bytes, ms} */
async function read(root,{folder=path.join(process.env.WINDIR||'C:\\Windows','Fonts'),stopped=()=>false}={}){
 const started=Date.now(),piece=Buffer.allocUnsafe(1<<20);let count=0,bytes=0;
 for(const name of files(root)){if(stopped())break;let file;try{file=await fs.promises.open(path.join(folder,name),'r');}catch{continue;}
  try{for(let n;!stopped()&&(n=(await file.read(piece,0,piece.length,null)).bytesRead);)bytes+=n;count++;}catch{}finally{await file.close().catch(()=>{});}}
 return {files:count,bytes,ms:Date.now()-started};}
module.exports={files,read,CHOICES};
