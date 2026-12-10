// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 which text layers of an Artemis game are the speaker's name and the choice buttons, read from the game's own
   scripts (the entry "auto" of draw.layerRoles; core/hook-native.cjs engineDrawProfile). Nothing is guessed: a script that
   builds a layer id any other way than the shapes below gives no roles, and the game keeps drawing its names and choices.

   The IET ADV library (ピオフィオーレの晩鐘 -Ricordo- and the other ports built on it) numbers its windows in
   system/adv_gptran.lua and builds the text layers from them:
     adv_talk_name.lua    root_id = POSZ_NAME_WIN, the name is printed into  root_id..".1"
     adv_select_win.lua   root_id = POSZ_SELECT_WIN, one button per option at  "%d.%d" (root, index), its text in
                          "%s.1.%d" (button, 0 = normal / 1 = under the pointer)
   -> ["<name window>.1=name", "<select window>.*.1.*=choice"] */
const fs=require('node:fs'),path=require('node:path');
const LIMIT=512*1024;
const lua=text=>text.replace(/--\[(=*)\[[\s\S]*?\]\1\]/g,'').replace(/--[^\n]*/g,'');
/* the scripts as the engine reads them: a loose file before the archives, the archive read last before the earlier ones */
function scripts(dir,names){
 const {pfsList,pfsRead,decode}=require('../services/original-engines/scenes.cjs'),{archives}=require('./artemis-language.cjs')._internal;
 const found=new Map();
 for(const name of names){const file=path.join(dir,name);if(fs.existsSync(file)){if(fs.statSync(file).size>LIMIT)return null;found.set(name,decode(fs.readFileSync(file)));}}
 for(const bundle of archives(dir).flatMap(group=>group.files).reverse()){
  if(found.size===names.length)break;
  const file=path.join(dir,bundle),index=pfsList(file);if(!index)return null;
  for(const entry of index.files){
   const name=entry.name.replaceAll('\\','/').toLowerCase();
   if(!names.includes(name)||found.has(name))continue;
   if(entry.size>LIMIT)return null;
   found.set(name,decode(pfsRead(file,entry,index.key)));
  }
 }
 return found.size===names.length?found:null;
}
const constant=(text,name)=>{const m=new RegExp('^\\s*'+name+'\\s*=\\s*(\\d{1,6})\\s*$','m').exec(text);return m?Number(m[1]):null;};
const body=(text,fn)=>new RegExp('\\bfunction\\s+'+fn+'\\s*\\([^)]*\\)([\\s\\S]*?)^end\\b','m').exec(text)?.[1]||'';
function iet(files){
 const numbers=lua(files.get('system/adv_gptran.lua')),names=lua(files.get('system/adv_talk_name.lua')),selects=lua(files.get('system/adv_select_win.lua'));
 const name=constant(numbers,'POSZ_NAME_WIN'),select=constant(numbers,'POSZ_SELECT_WIN');
 if(name===null||select===null||name===select)return null;
 /* the name: every window frame prints it into root_id..".1", and the root is the name window */
 if(!/\blocal\s+root_id\s*=\s*POSZ_NAME_WIN\b/.test(body(names,'AD_AdvSpeakerApp')))return null;
 const frames=[...names.matchAll(/\bfunction\s+(AD_AdvSpeakerApp\d+)\s*\(/g)].map(m=>body(names,m[1]));
 if(!frames.length||!frames.every(f=>/\bid\s*=\s*root_id\s*\.\.\s*"\.1"\s*e:tag\s*\{\s*"chgmsg"\s*,\s*id\s*=\s*id\b/.test(f)))return null;
 /* the options: button "%d.%d", text layers "%s.1.%d" laid out by the font-frame function */
 const make=body(selects,'AD_SelectWinMake00'),font=body(selects,'AD_SelectWinFontFrame00');
 if(!/\blocal\s+root_id\s*=\s*POSZ_SELECT_WIN\b/.test(body(selects,'AD_SelectWinMake')))return null;
 if(!/\blocal\s+base_id\s*=\s*string\.format\(\s*"%d\.%d"\s*,\s*root_id\s*,\s*index\s*\)/.test(make))return null;
 if(!/\bid\s*=\s*string\.format\(\s*"%s\.1\.%d"\s*,\s*base_id\s*,\s*i\s*\)[\s\S]*?AD_SelectWinFontFrame00\(\s*e\s*,[^)]*\bid\s*,/.test(make))return null;
 if(!/\blocal\s+id\s*=\s*root_id\s*[\s\S]*?e:tag\s*\{\s*"chgmsg"\s*,\s*id\s*=\s*id\b/.test(font))return null;
 return [name+'.1=name',select+'.*.1.*=choice'];
}
const IET=['system/adv_gptran.lua','system/adv_talk_name.lua','system/adv_select_win.lua'];
module.exports=function layerRoles(dir){
 try{const files=scripts(dir,IET);return files?iet(files):null;}catch{return null;}
};
module.exports.iet=iet;
