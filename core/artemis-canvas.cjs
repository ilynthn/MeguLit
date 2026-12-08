// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 the canvas of an Artemis game: [WINDOWS] WIDTH / HEIGHT of its system.ini, the loose file first (the engine reads loose
   files before its archives), else the archive the engine reads last. The Artemis hook says where a name or a choice row stands in
   canvas pixels but not the canvas itself; core/engine-text-rows.cjs scales the rows with this (registered as the engine profile's
   `canvas`, core/hook-native.cjs setProfile). null = not read: no row is placed. */
const fs=require('node:fs'),path=require('node:path');
const LIMIT=512*1024;
function canvasOf(ini){
 const windows=String(ini||'').split(/^\s*\[WINDOWS\]\s*$/im)[1]?.split(/^\s*\[/m)[0];if(!windows)return null;
 const value=key=>Number(new RegExp('^\\s*'+key+'\\s*=\\s*(\\d{3,5})\\s*(?:;[^\\n]*)?$','im').exec(windows)?.[1]);
 const w=value('WIDTH'),h=value('HEIGHT');
 return w>=320&&w<=8192&&h>=240&&h<=8192?[w,h]:null;
}
function canvas(dir){
 try{
  const {pfsList,pfsRead,decode}=require('../services/original-engines/scenes.cjs'),{archives}=require('./artemis-language.cjs')._internal;
  const loose=path.join(dir,'system.ini');
  if(fs.existsSync(loose)&&fs.statSync(loose).size<=LIMIT){const c=canvasOf(decode(fs.readFileSync(loose)));if(c)return c;}
  for(const bundle of archives(dir).flatMap(group=>group.files).reverse()){
   const file=path.join(dir,bundle),index=pfsList(file);if(!index)continue;
   const entry=index.files.find(e=>e.name.replaceAll('\\','/').toLowerCase()==='system.ini');
   if(!entry||entry.size>LIMIT)continue;
   const c=canvasOf(decode(pfsRead(file,entry,index.key)));if(c)return c;
  }
 }catch{}
 return null;
}
module.exports=canvas;
module.exports.canvasOf=canvasOf;
