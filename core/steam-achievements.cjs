// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Steam achievements of one app, read from the Steam client's own files only (never written, Steam is never started, no Web API, no key):
     appcache/stats/UserGameStatsSchema_<appid>.bin   achievement names, display names and descriptions per language, hidden flag, icon hashes,
                                                      and which stat id + bit holds each one
     appcache/stats/UserGameStats_<account>_<appid>.bin  the unlock bits (stat "data") and unlock times (stat "AchievementTimes")
   Several accounts may have signed in on this PC (config/loginusers.vdf, userdata/): each app shows the account with the most unlocked,
   and of equals the one signed in last (MostRecent, then its timestamp). Both files are binary KeyValues (core/binary-kv.cjs). */
const fs=require('node:fs'),path=require('node:path'),kv=require('./binary-kv.cjs');
const STEAM_ID_BASE=76561197960265728n;
/* zh shows Simplified Chinese, then Traditional; every language ends at English (the schema's own default) */
const LANGUAGES={zh:['schinese','tchinese','english'],ja:['japanese','english'],en:['english']};
const parsed=new Map();
function readKv(file){
 let stat;try{stat=fs.statSync(file);}catch{return null;}
 const key=file.toLowerCase(),hit=parsed.get(key);if(hit&&hit.mtime===stat.mtimeMs&&hit.size===stat.size)return hit.value;
 const value=kv.parse(fs.readFileSync(file));parsed.set(key,{mtime:stat.mtimeMs,size:stat.size,value});
 if(parsed.size>256)parsed.delete(parsed.keys().next().value);
 return value;
}
/* account ids (the low 32 bits of the SteamID64) in the order to try */
function accounts(steam){return require('./request-cache.cjs').once('steam-accounts',String(steam).toLowerCase(),()=>accountsNow(steam));}
function accountsNow(steam){
 const order=[];
 try{const text=fs.readFileSync(path.join(steam,'config','loginusers.vdf'),'utf8'),users=[];
  for(const m of text.matchAll(/"(\d{17})"\s*\{([^{}]*)\}/g)){const field=name=>new RegExp('"'+name+'"\\s+"([^"]*)"','i').exec(m[2])?.[1]||'';
   users.push({id:String(BigInt(m[1])-STEAM_ID_BASE),recent:field('MostRecent')==='1',time:Number(field('Timestamp'))||0});}
  users.sort((a,b)=>(b.recent-a.recent)||(b.time-a.time));order.push(...users.map(u=>u.id));}catch{}
 try{for(const d of fs.readdirSync(path.join(steam,'userdata'),{withFileTypes:true}))if(d.isDirectory()&&/^\d+$/.test(d.name)&&d.name!=='0')order.push(d.name);}catch{}
 return [...new Set(order)];
}
const localized=(value,locale)=>{if(value==null)return '';if(typeof value!=='object')return String(value);
 for(const lang of LANGUAGES[locale]||LANGUAGES.en)if(typeof value[lang]==='string'&&value[lang])return value[lang];
 const any=Object.entries(value).find(([k,v])=>k!=='token'&&typeof v==='string'&&v);return any?any[1]:'';};
const isAchievementStat=stat=>stat&&typeof stat==='object'&&stat.bits&&typeof stat.bits==='object'&&/^(4|5|ACHIEVEMENTS|GROUPACHIEVEMENTS)$/i.test(String(stat.type??''));
/* the achievements of one user's stats file (cache: its "cache" object; {} when the user has none) in the schema's order */
function itemsOf(app,cache,locale){
 const items=[];
 for(const [statId,stat] of Object.entries(app.stats)){
  if(!isAchievementStat(stat))continue;
  const own=cache[statId]||{},data=Number(own.data)>>>0,times=own.AchievementTimes||{};
  for(const [bitKey,bit] of Object.entries(stat.bits)){
   const index=Number(bit?.bit??bitKey);if(!Number.isInteger(index)||index<0||index>31)continue;
   const display=bit.display||{},unlocked=((data>>>index)&1)===1,time=Number(times[index]??times[bitKey])||0;
   items.push({id:String(bit.name||statId+'.'+index),name:localized(display.name,locale)||String(bit.name||''),desc:localized(display.desc,locale),hidden:String(display.hidden??'0')==='1',
    unlocked,unlockedAt:unlocked&&time>0?time:null,icon:String(display.icon||''),iconGray:String(display.icon_gray||'')});
  }
 }
 return items;
}
/* {appid,total,unlocked,lastUnlockedAt,items:[{id,name,desc,hidden,unlocked,unlockedAt,icon,iconGray}]} or null when Steam has no schema with
   achievements for the app. Items keep the schema's order. Of the accounts with a stats file for the app, the one with the most unlocked wins;
   a tie goes to the one signed in more recently (accounts() order). */
function read(steam,appid,locale='zh'){
 appid=String(appid||'');if(!steam||!/^\d+$/.test(appid))return null;
 const stats=path.join(steam,'appcache','stats'),schema=readKv(path.join(stats,'UserGameStatsSchema_'+appid+'.bin'));
 const app=schema&&(schema[appid]||Object.values(schema)[0]);if(!app?.stats)return null;
 let items=itemsOf(app,{},locale),best=-1;
 /* each account's stats file stands alone: one Steam left half-written must not hide the others */
 for(const account of accounts(steam)){let user;try{user=readKv(path.join(stats,'UserGameStats_'+account+'_'+appid+'.bin'));}catch{continue;}if(!user)continue;
  const mine=itemsOf(app,user.cache||{},locale),count=mine.filter(item=>item.unlocked).length;if(count>best){best=count;items=mine;}}
 if(!items.length)return null;
 const done=items.filter(item=>item.unlocked);
 return {appid,total:items.length,unlocked:done.length,lastUnlockedAt:done.reduce((m,item)=>Math.max(m,item.unlockedAt||0),0)||null,items};
}
module.exports={read,accounts,_internal:{parsed}};
