// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Preloaded only in the fixture's service child. IPC controls when the network
   can answer and reports the scan count after all passes queued by a refresh. */
const gate=Promise.withResolvers();
let searches=0,pass=Promise.resolve();
const {Runtime}=require('../../services/runtime.cjs');
const networkPass=Runtime.prototype.libraryNetworkPass;
Runtime.prototype.libraryNetworkPass=function(...args){
 pass=networkPass.apply(this,args);
 return pass;
};
process.on('message',async message=>{
 if(message==='release')gate.resolve();
 if(message==='drain'){await pass;process.send({searches});}
});
const jpeg=Buffer.from([0xff,0xd8,0xff,0xe0,0,16,0x4a,0x46,0x49,0x46,0,1,1,0,0,1,0,1,0,0,0xff,0xd9]);
globalThis.fetch=async(url,init={})=>{
 const u=new URL(String(url));
 let body={};try{body=init.body?JSON.parse(init.body):{};}catch{}
 const f=body.filters||[],vndb=u.host==='api.vndb.org'&&u.pathname==='/kana/vn';
 if(vndb&&f[0]==='search'&&body.fields==='title,alttitle,titles.title,aliases,image.url,image.sexual'){
  if(++searches===1)process.send('first lookup');
 }
 await gate.promise;
 if(vndb){
  const m=f[0]==='search'?/作品(\d+)/.exec(String(f[2])):f[0]==='id'?/^v1(\d{3})$/.exec(String(f[2])):null;
  if(!m)return Response.json({results:[]});const n=Number(m[1]);
  return Response.json({results:[{id:'v'+(1000+n),title:'Work '+n,alttitle:'作品'+n,titles:[{title:'作品'+n,lang:'ja'}],aliases:[],image:{url:'https://t.vndb.org/cv/'+n+'.jpg',sexual:0},description:'A story.'}]});
 }
 if(u.host==='api.vndb.org')return Response.json({results:[]});
 if(u.host==='t.vndb.org')return new Response(jpeg,{headers:{'content-type':'image/jpeg'}});
 return new Response('',{status:404});
};
