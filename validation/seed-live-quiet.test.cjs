'use strict';
/* 2026-11-29 The Seed live sync was ~18% of the relay's free daily quota: the change-log cursor now survives a restart,
   so a new process asks only for what is new. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {subscribe}=require('../services/seed-live.cjs');
const KEY='f'.repeat(64);
async function run(root,seqs){
 const asked=[];
 const fetcher=async url=>{const after=Number(new URL(url).searchParams.get('after'));asked.push(after);
  return new Response(JSON.stringify({changes:seqs.filter(s=>s>after).map(seq=>({seq,game_key:KEY}))}),{headers:{'content-type':'application/json'}});};
 class Socket{constructor(){setImmediate(()=>this.onopen?.());}close(){}}
 const stop=subscribe(root,{base:'https://relay.test',Socket,fetcher,apply:async()=>{}});
 for(let i=0;i<100&&!asked.length;i++)await new Promise(r=>setTimeout(r,10));
 await new Promise(r=>setTimeout(r,30));await stop();return asked;
}
test('the change-log cursor is kept on disk across restarts',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-seedlive-'));
 try{
  assert.deepEqual(await run(root,[3,7]),[0]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root,'data','cache','seed-live.json'),'utf8')).cursor,7);
  assert.deepEqual(await run(root,[3,7,9]),[7],'a restart starts after the last change it saw');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('component maintenance shares startup and idle renewal, independently of Seed change broadcasts', {timeout:20000}, async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-seed-renew-'));
 const clock=Date.now(); t.mock.timers.enable({apis:['Date'],now:clock});
 let socket, count=0, replay=Promise.withResolvers(), second=Promise.withResolvers();
 class Socket{constructor(){socket=this;this.open=setImmediate(()=>this.onopen?.());}close(){clearImmediate(this.open);}}
 const stop=subscribe(root,{base:'https://relay.test',Socket,
  fetcher:async()=>new Response(JSON.stringify({changes:[]})),onReplay:()=>replay.resolve(),
  onRenew:()=>{if(++count===2)second.resolve();}});
 // Production sockets keep the loop alive. Give each fake socket event a real deadline, including reconnect backoff.
 const until=promise=>{let timer;return Promise.race([promise,new Promise((_,reject)=>{
  timer=setTimeout(()=>reject(Error('Seed event did not arrive')),6000);
 })]).finally(()=>clearTimeout(timer));};
 try{
  await until(replay.promise);assert.equal(count,1);
  replay=Promise.withResolvers();socket.onmessage({data:'changed'});await until(replay.promise);
  assert.equal(count,1);
  replay=Promise.withResolvers();socket.onclose();await until(replay.promise);
  assert.equal(count,1,'a reconnect during the renewal window is quiet');
  t.mock.timers.setTime(clock+4*3600000);socket.onclose();await until(second.promise);
  assert.equal(count,2);
 }finally{await stop();fs.rmSync(root,{recursive:true,force:true});}
});
