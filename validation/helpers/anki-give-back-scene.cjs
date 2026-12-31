// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Runs on a private desktop (validation/anki-give-back.test.cjs). This process stands for Explorer: it starts MeguLit (this file
   again, as "megulit") and, when the user opens Anki, the second anki.exe. argv: role, fake anki.exe, scene. */
const {spawn,fork}=require('node:child_process'),fs=require('node:fs'),path=require('node:path');
const [,,role,exe,scene]=process.argv,folder=path.dirname(exe),pidFile=path.join(folder,'pid');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const alive=()=>{try{process.kill(Number(fs.readFileSync(pidFile,'utf8')),0);return true;}catch{return false;}};

if(role==='megulit'){
 const {AnkiProcess}=require('../../core/anki-process.cjs');
 const p=new AnkiProcess({config:()=>({ankiAutoClose:true,ankiHidden:true,ankiDeck:'MeguLit'}),running:async()=>alive(),
  anki:{call:async()=>{if(!alive())throw Error('ANKI_OFFLINE');return 6;}},onHandedOver:()=>process.send({event:'handedOver'})});
 p.find=async()=>exe;
 const watch=p.watchOwned.bind(p);
 p.watchOwned=(...args)=>{watch(...args);let text='';p.watcher.stdout.on('data',d=>{text+=d;if(/^ready/m.test(text)){text='';process.send({event:'ready'});}});};
 process.on('message',async({id,call,args=[]})=>{
  try{process.send({id,value:await(call==='startAnother'?new Promise(r=>spawn(exe,[],{windowsHide:true}).once('exit',r)):p[call](...args))??null});}
  catch(error){process.send({id,error:String(error?.message||error)});}});
}else(async()=>{
 const out={},log=()=>{try{return fs.readFileSync(path.join(folder,'visible.log'),'utf8').trim().split(/\s+/);}catch{return [];}};
 const megulit=fork(__filename,['megulit',exe,scene],{windowsHide:true,stdio:['ignore','ignore','inherit','ipc']});
 let ids=0,ready,handedOver=0;const isReady=new Promise(r=>{ready=r;}),waiting=new Map();
 megulit.on('message',m=>{if(m.event==='ready')ready();else if(m.event==='handedOver')handedOver++;else{waiting.get(m.id)(m.error?{error:m.error}:m.value);waiting.delete(m.id);}});
 const call=(name,...args)=>new Promise(r=>{waiting.set(++ids,r);megulit.send({id:ids,call:name,args});});
 /* the state the window settles in: unchanged for a second, far longer than the 50 ms between two looks of the watch */
 const settled=async()=>{let last='',since=Date.now();for(;;){const now=log().join();if(now!==last){last=now;since=Date.now();}else if(now&&Date.now()-since>1000)return log().at(-1);await sleep(20);}};
 const popup=async()=>{const file=path.join(folder,'popup');fs.writeFileSync(file,'');while(fs.existsSync(file))await sleep(20);};
 const userOpens=()=>new Promise(r=>spawn(exe,[],{windowsHide:true,env:process.env}).once('exit',r));
 await call('start');await isReady;
 out.started=await settled();
 if(scene==='hidden'){
  await popup();out.afterOwnPopup=await settled();
  await call('startAnother');out.afterMeguLitStart=await settled();out.handedOverByItself=handedOver;
 }else{
  await call('open','overview');out.opened=await settled();
  await call('hide');await popup();out.hiddenAgain=await settled();
  await call('open','overview');out.openedAgain=await settled();out.handedOverByOpen=handedOver;
 }
 await userOpens();out.userOpened=await settled();
 await call('rehide');await popup();out.later=await settled();out.handedOver=handedOver;
 out.stop=await call('stop');await sleep(300);out.stillOpen=alive();out.end=log().at(-1);
 fs.writeFileSync(path.join(folder,'result.json'),JSON.stringify(out));
 process.exit(0);
})().catch(error=>{console.error(error);process.exit(1);});
