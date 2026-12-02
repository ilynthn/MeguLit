// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {openStore}=require('../services/store.cjs');
const {Runtime}=require('../services/runtime.cjs');

for(const stage of ['VNDB','Moegirl','Bangumi','free translation','configured translation','shared model startup']){
 test('stopping enrichment cancels an active synopsis request: '+stage,async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-synopsis-stop-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const db=openStore(root);
  try{db.prepare("INSERT INTO games(id,title,cover,source,original) VALUES('g','Game','cover.jpg','folder',?)")
   .run(JSON.stringify({vndbManual:'v1'}));}finally{db.close();}
  const covers=path.join(root,'data','assets','covers'),config=path.join(root,'data','config');
  fs.mkdirSync(covers,{recursive:true});fs.writeFileSync(path.join(covers,'cover.jpg'),Buffer.from([255,216,255]));
  fs.mkdirSync(config,{recursive:true});
  fs.writeFileSync(path.join(config,'preferences.json'),JSON.stringify({provider:'sakura'}));
  fs.writeFileSync(path.join(config,'game-reception.json'),JSON.stringify({g:{matchedVnid:'v1',at:Date.now(),reviews:{zh:[]}}}));
  const started=Promise.withResolvers(),release=Promise.withResolvers();
  t.mock.method(globalThis,'fetch',async(url,{signal})=>{
   const host=new URL(url).hostname;
   const name=host==='api.vndb.org'?'VNDB':host==='zh.moegirl.org.cn'?'Moegirl':
    host==='api.bgm.tv'?'Bangumi':host==='127.0.0.1'?'configured translation':'free translation';
   if(name===stage){
    started.resolve(signal);
    signal.throwIfAborted();
    await new Promise(resolve=>{signal.addEventListener('abort',resolve,{once:true});release.promise.then(resolve);});
    signal.throwIfAborted();
   }
   if(name==='Bangumi')return Response.json({list:[]});
   if(name==='VNDB')return Response.json({results:[{description:'Fixture story.',alttitle:'Game'}]});
   return new Response(null,{status:404});
  });
  const runtime=new Runtime(root);
  runtime.local=()=>({ensure:async()=>{
   if(stage==='shared model startup'){started.resolve();await release.promise;}
  }});
  const meta=runtime.metadata();
  const work=meta.ensure('g','zh');
  const signal=await Promise.race([started.promise,work.then(()=>assert.fail('request never started'))]);
  const stopping=meta.stop();
  try{
   if(stage!=='shared model startup')assert.equal(signal.aborted,true,stage+' request still active after stop');
   await Promise.all([stopping,assert.rejects(work)]);
  }
  finally{release.resolve();await Promise.allSettled([work,stopping]);}
  assert.equal(fs.existsSync(path.join(config,'synopsis.json')),false,'cancelled synopsis must not replace the cache');
 });
}
