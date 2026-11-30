// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {bits}=require('../core/text-paths-unity.cjs');
const app=process.env.MEGULIT_UNITY_TEST_PACKAGE;
test('packaged Unity Mono can load the reader plugin for 32-bit and 64-bit games',{skip:!app},()=>{
 const pack=path.join(app,'runtime','unity-text');
 assert.ok(fs.statSync(path.join(pack,'MeguLitUnityText.dll')).size>0);
 for(const [arch,width] of [['x86',32],['x64',64]]){
  const dir=path.join(pack,arch);
  assert.equal(bits(path.join(dir,'winhttp.dll')),width,arch+' native loader');
  for(const name of ['doorstop_config.ini','BepInEx/core/BepInEx.Preloader.dll','BepInEx/core/BepInEx.dll'])
   assert.ok(fs.statSync(path.join(dir,name)).size>0,name);
 }
});
