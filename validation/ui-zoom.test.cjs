// SPDX-License-Identifier: GPL-3.0-or-later
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {startEdge,startService,startWeb}=require('./library-views-perf.cjs');

test('homeFontScale is saved at a supported level by the preference bridge',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-ui-zoom-'));
 process.env.MEGULIT_WORK=root;
 process.env.MEGULIT_RELAY_BASE='off';
 const service=startService(root);
 try{
  for(const [value,expected] of [[1.15,1.15],[1.1,1.15],[0.9,0.85],[0.5,0.85],[2,1.3],['0.85',1.3]]){
   const saved=await service.call({action:'save_preferences',values:{homeFontScale:value}});
   assert.equal(saved.homeFontScale,expected);
   const disk=JSON.parse(fs.readFileSync(path.join(root,'data','preferences.json'),'utf8'));
   assert.equal(disk.homeFontScale,expected);
  }
  const home=await service.call({action:'home'});
  assert.equal(home.preferences.homeFontScale,1.3);
 }finally{
  await service.stop();
  fs.rmSync(root,{recursive:true,force:true});
 }
});

const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));
test('legacy homeFontScale keeps the settings number input valid',{skip:!hasEdge,timeout:120000},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-ui-zoom-page-'));
 process.env.MEGULIT_WORK=root;
 const service=startService(root);
 let server,browser;
 t.after(async()=>{
  await browser?.stop();
  server?.close();
  await service.stop();
  await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});
 });
 server=await startWeb(service);
 browser=await startEdge(path.join(root,'edge'));
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{
  source:"localStorage.setItem('megulit-settings-section','general')",
 });
 const cases=[[1,1],[1.1,1.15],[0.9,0.85]];
 const results=[];
 for(const [legacy] of cases){
  fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({homeFontScale:legacy}));
  await openAppPage(browser, 'home', `http://127.0.0.1:${server.address().port}/?scale=${legacy}`);
  const result=await browser.evaluate(`(async()=>{
   const deadline=Date.now()+30000;
   const wait=async(read,description)=>{
    let value;
    while(!(value=read())){
     if(Date.now()>deadline)throw Error('Timed out waiting for '+description);
     await new Promise(resolve=>setTimeout(resolve,50));
    }
    return value;
   };
   await window.__megulitTest.navigate('settings');
   const input=await wait(()=>document.querySelector('#settings-form [name="homeFontScale"]'),'the scale input');
   /* 2026-12-06 the size is a segmented switch over the same stored value */
   const chosen=document.querySelector('[data-ui-scale][aria-checked="true"]');
   return {value:input.valueAsNumber,stepMismatch:input.validity.stepMismatch,chosen:Number(chosen?.dataset.uiScale)};
  })()`);
  results.push({legacy,...result});
 }
 assert.deepEqual(results,cases.map(([legacy,value])=>({legacy,value,stepMismatch:false,chosen:value})));
});
