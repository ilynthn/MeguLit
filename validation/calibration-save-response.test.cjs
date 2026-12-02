// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Reader}=require('../services/reader.cjs');

test('a calibration save sent while the reader changes work receives a failure for that save',async()=>{
 const key='a'.repeat(64),reader=Object.assign(Object.create(Reader.prototype),{active:()=>true,gal:null});
 for(const gal of [null,{styleSync:{profileKey:'b'.repeat(64),saveProfile:()=>assert.fail('wrote to the new work')}}]){
  reader.gal=gal;
  const {replies}=await reader.message({type:'gameStyleConfirm',key,prefs:{gap:22},saveId:'reader:1'});
  assert.deepEqual(replies,[{method:'gameStyleStatus',args:[{gameStyleState:'saveFailed',gameStyleKey:key,gameStyleSaveId:'reader:1'}]}]);
 }
});
