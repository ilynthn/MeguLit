// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* E394 in-app feedback and game requests: the same relay form as megulit.com (POST /api/feedback), never a GitHub link,
   since GitHub does not open for many users in mainland China. The relay stores each entry first and opens the issue
   itself. send() resolves {ok:true,url} or {ok:false,error}. */
const {endpoints}=require('./relay-config.cjs');
const KINDS=new Set(['feedback','game']),LANGS=new Set(['zh','ja','en']);
async function send(root,{kind,text,contact='',lang='zh',version=''}={},{fetcher=globalThis.fetch,env=process.env}={}){
 if(!KINDS.has(kind))return {ok:false,error:'INVALID_KIND'};
 const body=String(text||'').trim();if(!body)return {ok:false,error:'EMPTY'};
 const urls=endpoints(root,'/api/feedback',env);if(!urls.length)return {ok:false,error:'RELAY_NOT_CONFIGURED'};
 const page=('app/'+String(version||'').replace(/[^\w.-]/g,'')).slice(0,40).replace(/\/$/,'');
 /* 2026-11-15 both relays, cn-api first; the next one only when this one is unreachable, rate limited or 5xx */
 const payload=JSON.stringify({kind,text:body.slice(0,kind==='game'?256:2000),contact:String(contact||'').slice(0,120),lang:LANGS.has(lang)?lang:'zh',page});
 let last={ok:false,error:'NETWORK'};
 for(const url of urls){
  try{
   const response=await fetcher(url,{method:'POST',headers:{'content-type':'application/json'},body:payload,signal:AbortSignal.timeout(20000)});
   let data={};try{data=await response.json();}catch{}
   if(!response.ok||data.ok===false){last={ok:false,error:String(data.error||('HTTP_'+response.status)).slice(0,60)};if(response.status===429||response.status>=500)continue;return last;}
   return {ok:true,url:/^https:\/\//.test(String(data.url||''))?String(data.url):''};
  }catch(error){last={ok:false,error:error?.name==='TimeoutError'?'TIMEOUT':'NETWORK'};}
 }
 return last;
}
module.exports={send};
/* 2026-12-12 screenshots attached in the feedback window (pasted or dropped): data: URLs of PNG, JPEG or WebP, checked by their
   first bytes, at most MAX_IMAGES, each at most IMAGE_BYTES, together at most IMAGES_BYTES (the package limit is 10 MB) */
const MAX_IMAGES=3,IMAGE_BYTES=2.5*1024*1024,IMAGES_BYTES=6*1024*1024;
function images(list){
 const out=[];let total=0;
 for(const item of Array.isArray(list)?list.slice(0,MAX_IMAGES):[]){
  const m=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(item?.data||''));if(!m)throw Error('FEEDBACK_IMAGE_TYPE');
  const data=Buffer.from(m[2],'base64'),kind=data.subarray(0,4).toString('hex')==='89504e47'?'png':data.subarray(0,3).toString('hex')==='ffd8ff'?'jpeg':data.subarray(0,4).toString('latin1')==='RIFF'&&data.subarray(8,12).toString('latin1')==='WEBP'?'webp':'';
  if(!kind||kind!==m[1])throw Error('FEEDBACK_IMAGE_TYPE');
  if(data.length>IMAGE_BYTES||(total+=data.length)>IMAGES_BYTES)throw Error('FEEDBACK_IMAGE_TOO_LARGE');
  out.push({name:`screenshot-${out.length+1}.${kind==='jpeg'?'jpg':kind}`,data});
 }
 return out;
}
module.exports.images=images;module.exports.MAX_IMAGES=MAX_IMAGES;module.exports.IMAGES_BYTES=IMAGES_BYTES;
/* the feedback window's opening state: the game being played (the one the reader is bound to, else the one launched last
   within 12 hours), the recent games to pick another, and Yui's switch and latest fault */
function context(root,db,{current=null,now=new Date()}={}){
 const games=[];
 try{for(const row of db.prepare('SELECT id,title,library,last_launched_at FROM games WHERE removed_at IS NULL ORDER BY last_launched_at IS NULL,last_launched_at DESC,title LIMIT 60').all()){
  let engine='';try{engine=String(JSON.parse(row.library||'{}').engine||'');}catch{}
  games.push({id:String(row.id),title:String(row.title||''),engine});}}catch{}
 let game=current?games.find(g=>g.id===String(current))||null:null;
 if(!game){const recent=require('./log-export.cjs').recentGame(db,now);if(recent)game=games.find(g=>g.title===recent.title)||{id:'',title:recent.title,engine:recent.engine};}
 let yui={enabled:true,choice:'default',latest:null};try{yui=require('./yui.cjs').status(root);}catch{}
 return {game,games,yui};
}
module.exports.context=context;
