// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// System-NNN's data tables and setup files are dependencies of the typed
// reader only. Never probe a custom filename taken from a game setting.
const fs=require('node:fs'),path=require('node:path'),kit=require('./kit.cjs');
function sources(dir){
 return [
  ...kit.files(dir,{subs:['spt'],name:/^(?:namecol|charaname)\.xtx$/i}),
  ...kit.files(dir,{subs:['init2'],name:/^(?:game|printmessage|messagewindow)\.fxf$/i}),
  ...kit.files(dir,{subs:['init'],name:/^(?:game|printmessage|messagewindow)\.xtx$/i}),
 ];
}
function tokens(file){
 if(!file||kit.size(file)>4<<20)return [];
 const data=fs.readFileSync(file);
 if(/\.fxf$/i.test(file))for(let i=0;i<data.length;i++)data[i]^=255;
 const text=kit.SJIS.decode(data);
 if(/[\0\ufffd]/.test(text))return [];
 // A missing value between commas must not shift the remaining pairs.
 return text.trim().split(/,[\t\r\n ]*|[\t\r\n ]+/);
}
function number(s){
 if(/^-?\d{1,10}$/.test(s)&&Number(s)>=-2147483648&&Number(s)<=2147483647)return Number(s);
}
function rgb(values){
 if(values.every(n=>n>=0&&n<=255))return '#'+values.map(n=>n.toString(16).padStart(2,'0')).join('');
}
// LoadInit prefers init2/*.fxf to init/*.xtx as a whole. SearchName2
// returns the first case-insensitive key in that particular file.
function setup(parts){
 const pairs=new Map();
 for(let i=0;i+1<parts.length;i+=2){
  const key=parts[i].toLowerCase();
  if(!pairs.has(key))pairs.set(key,parts[i+1]);
 }
 return {raw:key=>pairs.get(key),num:key=>number(pairs.get(key))};
}
function rectangle(table,prefix){
 const [x,y,w,h]=['printx','printy','sizex','sizey'].map(key=>table.num(prefix+key));
 if(x!=null&&y!=null&&w>0&&h>0)return {type:'adv',x,y,w,h};
}
function characters(parts){
 const names=new Map();
 for(let i=0;i+3<parts.length;i+=4){
  const color=rgb(parts.slice(i+1,i+4).map(number));
  if(color&&parts[i]&&!names.has(parts[i]))names.set(parts[i],color);
 }
 return names;
}
// VoiceToCharaNumber reserves pair zero. It compares the first two bytes
// of the raw VOICE argument, not the channel or the displayed name. Only
// resolve ASCII prefixes whose table identifies a single named character.
function owners(parts){
 const table=new Map();
 for(let i=2;i<parts.length;i+=2){
  if(!/^[a-z0-9]{2}/i.test(parts[i]))continue;
  const prefix=parts[i].slice(0,2).toLowerCase(),name=parts[i+1]||'';
  const named=/\p{L}/u.test(name)&&!/^(?:none|null|unknown)$/i.test(name);
  table.set(prefix,table.has(prefix)||!named?undefined:name);
 }
 return raw=>raw&&!/[\\/]/.test(raw)?table.get(raw.slice(0,2).toLowerCase()):undefined;
}
function read(dir){
 const tables=new Map();
 for(const file of sources(dir)){
  const key=path.parse(file).name.toLowerCase();
  if(!tables.has(key))tables.set(key,tokens(file));
 }
 const game=setup(tables.get('game')||[]),print=setup(tables.get('printmessage')||[]);
 const window=setup(tables.get('messagewindow')||[]);
 const mask=print.raw('namecolorfilename');
 const useNames=print.num('nameflag')!==0&&(!mask||/^spt[\\/]namecol\.xtx$/i.test(mask))
   &&(print.num('namecolorchangeflag')!==0||print.num('autonamewindowflag')===1);
 const names=characters(useNames&&tables.get('namecol')||[]);
 const color=print.num('colorcustomflag')===1&&rgb(['colorr','colorg','colorb'].map(print.num));
 const body=rectangle(window,''),plate=window.num('namewindowflag')===1&&rectangle(window,'name');
 const size=print.num('namefontsize'),align=['left','center','right'][print.num('namecenterflag')];
 const extra=print.num('fontsizetypenumber')??0,base=print.num('fontsize');
 function bodySize(preset){
  // A preset number indexes a table, never a pixel size. Saves can select
  // another entry, so multiple presets require an observed script choice.
  if(extra<0||extra>0&&preset==null)return;
  const index=Math.max(0,Math.min(extra,preset??0));
  const font=index?print.num('fontsizebyfontsizetype'+index)??base:base;
  if(font>0)return Math.min(font,72);
 }
 return {
  oneByte:game.num('codebyte')===1,names,owner:owners(tables.get('charaname')||[]),
  body,color,bodySize,
  nameStyle:{...(plate&&{window:plate}),...(size>0&&{size}),...(align&&{align})},
 };
}
module.exports={read,sources};
