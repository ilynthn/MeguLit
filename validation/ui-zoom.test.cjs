// SPDX-License-Identifier: GPL-3.0-or-later
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {startService}=require('./library-views-perf.cjs');

test('homeFontScale is saved and clamped by the preference bridge',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-ui-zoom-'));
 process.env.MEGULIT_WORK=root;
 process.env.MEGULIT_RELAY_BASE='off';
 const service=startService(root);
 try{
  for(const [value,expected] of [[1.15,1.15],[0.5,0.85],[2,1.3],['0.85',1.3]]){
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
